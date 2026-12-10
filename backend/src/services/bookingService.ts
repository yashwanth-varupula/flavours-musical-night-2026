import mongoose from 'mongoose';
import { HttpError } from '../middleware/errorHandler.js';
import { AuditLog } from '../models/AuditLog.js';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Event } from '../models/Event.js';
import { Payment, type PaymentMethod } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';
import { generateSecureToken, normalizeMobile } from '../utils/crypto.js';
import { allocateBookingReference, normalizeGuestNames } from '../utils/numbering.js';
import {
  assertCapacityAvailable,
  expireStaleOnlineBookings,
  withEventLock,
} from './capacityService.js';

export async function createPublicBooking(input: {
  eventId: string;
  fullName: string;
  mobile: string;
  email?: string | null;
  quantity: number;
  guestNames?: string[] | null;
  paymentMethod: PaymentMethod;
  preferredSubMethod?: string | null;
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

  const cleanEmail = input.email?.trim().toLowerCase() ?? '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
    throw new HttpError(400, 'Please enter a valid email address.');
  }

  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 50) {
    throw new HttpError(400, 'Ticket quantity must be between 1 and 50.');
  }

  const normalizedGuestNames = normalizeGuestNames(trimmedName, input.quantity, input.guestNames);

  if (!['UPI', 'RAZORPAY', 'CASH', 'PAY_AT_RESTAURANT'].includes(input.paymentMethod)) {
    throw new HttpError(400, 'Unsupported public payment method.');
  }

  const idempKey = input.idempotencyKey?.trim() || generateSecureToken(16);

  // Fast idempotency replay check before locking
  const existingPayment = await Payment.findOne({ idempotencyKey: idempKey });
  if (existingPayment) {
    const existingBooking = await Booking.findById(existingPayment.bookingId);
    if (existingBooking) {
      return {
        bookingId: existingBooking._id.toString(),
        bookingReference: existingBooking.bookingReference,
        publicAccessToken: existingBooking.publicAccessToken,
        paymentId: existingPayment._id.toString(),
        ticketType: existingBooking.ticketType,
        paymentMethod: existingPayment.paymentMethod,
        unitPriceInr: existingBooking.unitPriceInr,
        quantity: existingBooking.quantity,
        totalAmountInr: existingBooking.totalAmountInr,
        idempotentReplay: true,
      };
    }
  }

  if (!mongoose.isValidObjectId(input.eventId)) {
    throw new HttpError(400, 'Invalid event identifier.');
  }

  const event = await Event.findById(input.eventId);
  if (!event) {
    throw new HttpError(404, 'Event not found.');
  }
  if (!event.isBookingOpen) {
    throw new HttpError(409, 'Ticket bookings are currently closed.');
  }

  const isPayAtRestaurant =
    input.paymentMethod === 'CASH' || input.paymentMethod === 'PAY_AT_RESTAURANT';
  const normalizedMethod: PaymentMethod = isPayAtRestaurant
    ? 'PAY_AT_RESTAURANT'
    : input.paymentMethod;
  const ticketType = isPayAtRestaurant ? ('PHYSICAL' as const) : ('DIGITAL' as const);

  return withEventLock(event._id.toString(), async () => {
    await expireStaleOnlineBookings(event._id.toString());

    // Re-check idempotency inside lock
    const lockedReplayPay = await Payment.findOne({ idempotencyKey: idempKey });
    if (lockedReplayPay) {
      const replayBooking = await Booking.findById(lockedReplayPay.bookingId);
      if (replayBooking) {
        return {
          bookingId: replayBooking._id.toString(),
          bookingReference: replayBooking.bookingReference,
          publicAccessToken: replayBooking.publicAccessToken,
          paymentId: lockedReplayPay._id.toString(),
          ticketType: replayBooking.ticketType,
          paymentMethod: lockedReplayPay.paymentMethod,
          unitPriceInr: replayBooking.unitPriceInr,
          quantity: replayBooking.quantity,
          totalAmountInr: replayBooking.totalAmountInr,
          idempotentReplay: true,
        };
      }
    }

    // Upsert customer by normalized mobile (retry safely on concurrent first-time insert race)
    let customer;
    try {
      customer = await Customer.findOneAndUpdate(
        { mobileNormalized: mobileNorm },
        {
          $set: {
            fullName: trimmedName,
            mobile: input.mobile.trim(),
            email: cleanEmail,
          },
          $setOnInsert: { mobileNormalized: mobileNorm },
        },
        { upsert: true, new: true }
      );
    } catch (err) {
      const code = (err as { code?: number }).code;
      if (code !== 11000) throw err;
      customer = await Customer.findOneAndUpdate(
        { mobileNormalized: mobileNorm },
        {
          $set: {
            fullName: trimmedName,
            mobile: input.mobile.trim(),
            email: cleanEmail,
          },
        },
        { new: true }
      );
    }
    if (!customer) {
      throw new HttpError(500, 'Unable to save customer record.');
    }

    // Prevent duplicate active pending reservation on accidental double-submit / page refresh
    const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000);
    const duplicatePending = await Booking.findOne({
      eventId: event._id,
      customerId: customer._id,
      source: 'ONLINE',
      ticketType,
      quantity: input.quantity,
      status: 'PENDING_PAYMENT',
      createdAt: { $gte: tenMinsAgo },
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    }).sort({ createdAt: -1 });

    if (duplicatePending) {
      const dupPay = await Payment.findOne({ bookingId: duplicatePending._id }).sort({
        createdAt: -1,
      });
      if (dupPay && dupPay.paymentMethod === normalizedMethod) {
        return {
          bookingId: duplicatePending._id.toString(),
          bookingReference: duplicatePending.bookingReference,
          publicAccessToken: duplicatePending.publicAccessToken,
          paymentId: dupPay._id.toString(),
          ticketType: duplicatePending.ticketType,
          paymentMethod: dupPay.paymentMethod,
          unitPriceInr: duplicatePending.unitPriceInr,
          quantity: duplicatePending.quantity,
          totalAmountInr: duplicatePending.totalAmountInr,
          idempotentReplay: true,
        };
      }
    }

    // Enforce independent physical/digital allocation + optional overall capacity atomically
    await assertCapacityAvailable(event, ticketType, input.quantity);

    const bookingReference = await allocateBookingReference(ticketType);
    const publicAccessToken = generateSecureToken(24);
    const totalAmountInr = input.quantity * event.ticketPriceInr;
    const expiresAt = isPayAtRestaurant ? null : new Date(Date.now() + 15 * 60 * 1000);

    const booking = await Booking.create({
      bookingReference,
      publicAccessToken,
      eventId: event._id,
      customerId: customer._id,
      customerEmail: cleanEmail,
      source: 'ONLINE',
      ticketType,
      quantity: input.quantity,
      guestNames: normalizedGuestNames,
      unitPriceInr: event.ticketPriceInr,
      totalAmountInr,
      status: 'PENDING_PAYMENT',
      paymentStatus: 'PENDING',
      emailDeliveryStatus: 'PENDING',
      expiresAt,
      notes: isPayAtRestaurant
        ? 'Website Pay-at-Restaurant reservation (physical passes assigned upon payment)'
        : null,
    });

    const payment = await Payment.create({
      bookingId: booking._id,
      idempotencyKey: idempKey,
      paymentMethod: normalizedMethod,
      paymentSubMethod: input.preferredSubMethod?.trim() || null,
      amountInr: totalAmountInr,
      currency: 'INR',
      status: 'PENDING',
      transactionReference: input.transactionReference?.trim() || null,
    });

    await AuditLog.create({
      action: isPayAtRestaurant ? 'CREATE_PAY_AT_RESTAURANT_RESERVATION' : 'CREATE_ONLINE_BOOKING',
      entityType: 'bookings',
      entityId: booking._id.toString(),
      metadata: {
        bookingReference,
        ticketType,
        paymentMethod: normalizedMethod,
        quantity: input.quantity,
        amountInr: totalAmountInr,
      },
    });

    return {
      bookingId: booking._id.toString(),
      bookingReference,
      publicAccessToken,
      paymentId: payment._id.toString(),
      ticketType,
      paymentMethod: normalizedMethod,
      unitPriceInr: event.ticketPriceInr,
      quantity: input.quantity,
      totalAmountInr,
      idempotentReplay: false,
    };
  });
}

export async function getPublicBookingByToken(bookingReference: string, accessToken: string) {
  const booking = await Booking.findOne({
    bookingReference: bookingReference.trim(),
    publicAccessToken: accessToken.trim(),
  });

  if (!booking) return null;

  // Lazily expire stale online booking if TTL elapsed
  if (
    booking.status === 'PENDING_PAYMENT' &&
    booking.expiresAt &&
    booking.expiresAt <= new Date()
  ) {
    booking.status = 'EXPIRED';
    booking.paymentStatus = 'CANCELLED';
    booking.cancelledAt = new Date();
    await booking.save();
    await Payment.updateMany(
      { bookingId: booking._id, status: 'PENDING' },
      { $set: { status: 'CANCELLED', cancelledAt: new Date() } }
    );
  }

  const bookingLean = booking.toObject();

  const [customer, event, payment, tickets] = await Promise.all([
    Customer.findById(bookingLean.customerId).lean(),
    Event.findById(bookingLean.eventId).lean(),
    Payment.findOne({ bookingId: bookingLean._id }).sort({ createdAt: -1 }).lean(),
    Ticket.find({
      bookingId: bookingLean._id,
      status: { $in: ['ACTIVE', 'CHECKED_IN'] },
    })
      .sort({ ticketNumber: 1 })
      .lean(),
  ]);

  if (!customer || !event) return null;

  return {
    booking: {
      id: bookingLean._id.toString(),
      booking_reference: bookingLean.bookingReference,
      source: bookingLean.source,
      quantity: bookingLean.quantity,
      guest_names: bookingLean.guestNames ?? [],
      unit_price_inr: bookingLean.unitPriceInr,
      total_amount_inr: bookingLean.totalAmountInr,
      status: bookingLean.status,
      payment_status: bookingLean.paymentStatus,
      ticket_type: bookingLean.ticketType,
      expires_at: bookingLean.expiresAt ? bookingLean.expiresAt.toISOString() : null,
      created_at: bookingLean.createdAt.toISOString(),
      confirmed_at: bookingLean.confirmedAt ? bookingLean.confirmedAt.toISOString() : null,
      customer_name: customer.fullName,
      customer_mobile: customer.mobile,
      customer_email: bookingLean.customerEmail ?? customer.email,
      email_delivery_status: bookingLean.emailDeliveryStatus ?? 'PENDING',
      email_sent_at: bookingLean.emailSentAt ? bookingLean.emailSentAt.toISOString() : null,
      email_error: bookingLean.emailError ?? null,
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
      receipt_number: payment ? payment.receiptNumber : null,
      payment_method: payment ? payment.paymentMethod : null,
      payment_sub_method: payment ? payment.paymentSubMethod : null,
      payment_instrument_summary: payment ? payment.paymentInstrumentSummary : null,
      transaction_reference: payment ? payment.transactionReference : null,
      razorpay_order_id: payment ? payment.razorpayOrderId : null,
      razorpay_payment_id: payment ? payment.razorpayPaymentId : null,
      verified_at: payment?.verifiedAt ? payment.verifiedAt.toISOString() : null,
      failure_description: payment ? payment.failureDescription || payment.rejectionReason : null,
      payment_record_status: payment ? payment.status : null,
    },
    tickets: tickets.map((t) => ({
      id: t._id.toString(),
      ticket_number: t.ticketNumber,
      ticket_kind: t.ticketKind,
      guest_name: t.guestName ?? customer.fullName,
      qr_token: t.qrToken,
      unit_price_inr: t.unitPriceInr,
      status: t.status,
      admitted_count: t.admittedCount,
      handed_over: Boolean(t.handedOver),
      handed_over_at: t.handedOverAt ? t.handedOverAt.toISOString() : null,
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
    customer_name: ticket.guestName ?? customer?.fullName ?? null,
    guest_name: ticket.guestName ?? customer?.fullName ?? null,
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
