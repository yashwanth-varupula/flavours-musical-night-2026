import { HttpError } from '../middleware/errorHandler.js';
import { Booking } from '../models/Booking.js';
import { nextSequence } from '../models/Counter.js';
import { Customer } from '../models/Customer.js';
import { Event } from '../models/Event.js';
import { Payment, type PaymentMethod } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';
import { generateSecureToken, normalizeMobile } from '../utils/crypto.js';

export async function createPublicBooking(input: {
  eventId: string;
  fullName: string;
  mobile: string;
  email?: string | null;
  quantity: number;
  paymentMethod: PaymentMethod;
  transactionReference?: string | null;
  idempotencyKey?: string | null;
}) {
  const trimmedName = input.fullName.trim();
  if (trimmedName.length < 2) {
    throw new HttpError(400, 'Full name must be at least 2 characters.');
  }

  const mobileNorm = normalizeMobile(input.mobile);
  if (mobileNorm.length < 10) {
    throw new HttpError(400, 'Please enter a valid 10-digit mobile number.');
  }

  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 50) {
    throw new HttpError(400, 'Ticket quantity must be between 1 and 50.');
  }

  if (!['UPI', 'RAZORPAY', 'CASH'].includes(input.paymentMethod)) {
    throw new HttpError(400, 'Unsupported public payment method.');
  }

  const idempKey = input.idempotencyKey?.trim() || generateSecureToken(16);

  // Idempotency replay check
  const existingPayment = await Payment.findOne({ idempotencyKey: idempKey });
  if (existingPayment) {
    const existingBooking = await Booking.findById(existingPayment.bookingId);
    if (existingBooking) {
      return {
        bookingId: existingBooking._id.toString(),
        bookingReference: existingBooking.bookingReference,
        publicAccessToken: existingBooking.publicAccessToken,
        paymentId: existingPayment._id.toString(),
        unitPriceInr: existingBooking.unitPriceInr,
        quantity: existingBooking.quantity,
        totalAmountInr: existingBooking.totalAmountInr,
        idempotentReplay: true,
      };
    }
  }

  const event = await Event.findById(input.eventId);
  if (!event) {
    throw new HttpError(404, 'Event not found.');
  }
  if (!event.isBookingOpen) {
    throw new HttpError(409, 'Ticket bookings are currently closed.');
  }

  // Check digital capacity
  const digitalAgg = await Booking.aggregate<{ total: number }>([
    {
      $match: {
        eventId: event._id,
        ticketType: 'DIGITAL',
        status: { $in: ['CONFIRMED', 'PENDING_PAYMENT'] },
      },
    },
    { $group: { _id: null, total: { $sum: '$quantity' } } },
  ]);
  const digitalReserved = digitalAgg[0]?.total ?? 0;

  if (
    event.digitalTicketCapacity > 0 &&
    digitalReserved + input.quantity > event.digitalTicketCapacity
  ) {
    throw new HttpError(409, 'Insufficient digital ticket capacity remaining.');
  }

  // Upsert customer by normalized mobile
  const cleanEmail = input.email?.trim() ? input.email.trim().toLowerCase() : null;
  const customer = await Customer.findOneAndUpdate(
    { mobileNormalized: mobileNorm },
    {
      $set: {
        fullName: trimmedName,
        mobile: input.mobile.trim(),
        ...(cleanEmail ? { email: cleanEmail } : {}),
      },
      $setOnInsert: { mobileNormalized: mobileNorm },
    },
    { upsert: true, new: true }
  );

  const seqNum = await nextSequence('booking_ref', 1001);
  const bookingReference = `FMN-2026-${String(seqNum).padStart(5, '0')}`;
  const publicAccessToken = generateSecureToken(24);
  const totalAmountInr = input.quantity * event.ticketPriceInr;

  const booking = await Booking.create({
    bookingReference,
    publicAccessToken,
    eventId: event._id,
    customerId: customer._id,
    source: 'ONLINE',
    ticketType: 'DIGITAL',
    quantity: input.quantity,
    unitPriceInr: event.ticketPriceInr,
    totalAmountInr,
    status: 'PENDING_PAYMENT',
    paymentStatus: 'PENDING',
  });

  const payment = await Payment.create({
    bookingId: booking._id,
    idempotencyKey: idempKey,
    paymentMethod: input.paymentMethod,
    amountInr: totalAmountInr,
    currency: 'INR',
    status: 'PENDING',
    transactionReference: input.transactionReference?.trim() || null,
  });

  return {
    bookingId: booking._id.toString(),
    bookingReference,
    publicAccessToken,
    paymentId: payment._id.toString(),
    unitPriceInr: event.ticketPriceInr,
    quantity: input.quantity,
    totalAmountInr,
    idempotentReplay: false,
  };
}

export async function getPublicBookingByToken(bookingReference: string, accessToken: string) {
  const booking = await Booking.findOne({
    bookingReference: bookingReference.trim(),
    publicAccessToken: accessToken.trim(),
  }).lean();

  if (!booking) return null;

  const [customer, event, payment, tickets] = await Promise.all([
    Customer.findById(booking.customerId).lean(),
    Event.findById(booking.eventId).lean(),
    Payment.findOne({ bookingId: booking._id }).sort({ createdAt: -1 }).lean(),
    Ticket.find({
      bookingId: booking._id,
      status: { $in: ['ACTIVE', 'CHECKED_IN'] },
    })
      .sort({ ticketNumber: 1 })
      .lean(),
  ]);

  if (!customer || !event) return null;

  return {
    booking: {
      id: booking._id.toString(),
      booking_reference: booking.bookingReference,
      quantity: booking.quantity,
      unit_price_inr: booking.unitPriceInr,
      total_amount_inr: booking.totalAmountInr,
      status: booking.status,
      payment_status: booking.paymentStatus,
      ticket_type: booking.ticketType,
      created_at: booking.createdAt.toISOString(),
      confirmed_at: booking.confirmedAt ? booking.confirmedAt.toISOString() : null,
      customer_name: customer.fullName,
      customer_mobile: customer.mobile,
      customer_email: customer.email,
      restaurant_name: event.restaurantName,
      event_title: event.eventTitle,
      event_date: event.eventDate,
      venue_name: event.venueName,
      venue_address: event.venueAddress,
      doors_open_time: event.doorsOpenTime,
      event_start_time: event.eventStartTime,
      contact_phone: event.contactPhone,
      contact_email: event.contactEmail,
      upi_id: event.upiId,
      upi_merchant_name: event.upiMerchantName,
      payment_id: payment ? payment._id.toString() : null,
      payment_method: payment ? payment.paymentMethod : null,
      transaction_reference: payment ? payment.transactionReference : null,
      payment_record_status: payment ? payment.status : null,
    },
    tickets: tickets.map((t) => ({
      id: t._id.toString(),
      ticket_number: t.ticketNumber,
      ticket_kind: t.ticketKind,
      qr_token: t.qrToken,
      unit_price_inr: t.unitPriceInr,
      status: t.status,
      admitted_count: t.admittedCount,
      issued_at: t.issuedAt ? t.issuedAt.toISOString() : null,
    })),
  };
}

export async function getPublicTicketByQrToken(qrToken: string) {
  const ticket = await Ticket.findOne({ qrToken: qrToken.trim() }).lean();
  if (!ticket) return null;

  const [event, booking, customer] = await Promise.all([
    Event.findById(ticket.eventId).lean(),
    ticket.bookingId ? Booking.findById(ticket.bookingId).lean() : null,
    ticket.customerId ? Customer.findById(ticket.customerId).lean() : null,
  ]);

  if (!event) return null;

  return {
    id: ticket._id.toString(),
    ticket_number: ticket.ticketNumber,
    ticket_kind: ticket.ticketKind,
    qr_token: ticket.qrToken,
    unit_price_inr: ticket.unitPriceInr,
    status: ticket.status,
    admitted_count: ticket.admittedCount,
    issued_at: ticket.issuedAt ? ticket.issuedAt.toISOString() : null,
    checked_in_at: ticket.checkedInAt ? ticket.checkedInAt.toISOString() : null,
    booking_reference: booking?.bookingReference ?? null,
    booking_quantity: booking?.quantity ?? 1,
    payment_status: booking?.paymentStatus ?? null,
    customer_name: customer?.fullName ?? null,
    restaurant_name: event.restaurantName,
    event_title: event.eventTitle,
    event_date: event.eventDate,
    venue_name: event.venueName,
    venue_address: event.venueAddress,
    doors_open_time: event.doorsOpenTime,
    event_start_time: event.eventStartTime,
    contact_phone: event.contactPhone,
    entry_instructions: event.entryInstructions,
    terms_and_conditions: event.termsAndConditions,
  };
}
