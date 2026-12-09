import type { Request, Response, NextFunction } from 'express';
import { HttpError } from '../middleware/errorHandler.js';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Payment } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';
import {
  createPublicBooking,
  getPublicBookingByToken,
} from '../services/bookingService.js';
import {
  deliverTicketsEmailForBooking,
  sendBookingTicketsEmail,
} from '../services/emailService.js';
import { generatePersonalizedTicketsPdfBuffer } from '../services/ticketPdfService.js';
import {
  createDeskBooking,
  markPhysicalPassHandedOver,
} from '../services/inventoryService.js';
import {
  confirmBookingPayment,
  rejectOrCancelBooking,
} from '../services/paymentService.js';

export async function createBooking(req: Request, res: Response, next: NextFunction) {
  try {
    const body = req.body;
    const result = await createPublicBooking({
      eventId: body.event_id,
      fullName: body.full_name,
      mobile: body.mobile,
      email: body.email ?? null,
      quantity: body.quantity,
      guestNames: body.guest_names ?? null,
      paymentMethod: body.payment_method,
      preferredSubMethod: body.preferred_sub_method ?? null,
      transactionReference: body.transaction_reference ?? null,
      idempotencyKey: body.idempotency_key ?? null,
    });

    res.status(result.idempotentReplay ? 200 : 201).json({
      booking_id: result.bookingId,
      booking_reference: result.bookingReference,
      public_access_token: result.publicAccessToken,
      payment_id: result.paymentId,
      ticket_type: result.ticketType,
      payment_method: result.paymentMethod,
      unit_price_inr: result.unitPriceInr,
      quantity: result.quantity,
      total_amount_inr: result.totalAmountInr,
      idempotent_replay: result.idempotentReplay,
    });
  } catch (err) {
    next(err);
  }
}

export async function createDeskBookingController(req: Request, res: Response, next: NextFunction) {
  try {
    const body = req.body;
    const result = await createDeskBooking({
      eventId: body.event_id,
      source: body.source,
      fullName: body.full_name,
      mobile: body.mobile,
      email: body.email ?? null,
      quantity: body.quantity,
      guestNames: body.guest_names ?? null,
      collectPaymentNow: body.collect_payment_now,
      paymentMethod: body.payment_method,
      transactionReference: body.transaction_reference ?? null,
      ticketCodes: body.ticket_codes,
      markHandedOver: body.mark_handed_over,
      notes: body.notes ?? null,
      staffId: req.auth!.staffId,
      userId: req.auth!.userId,
    });

    res.status(201).json({
      booking_id: result.bookingId,
      booking_reference: result.bookingReference,
      public_access_token: result.publicAccessToken,
      status: result.status,
      ticket_numbers: result.ticketNumbers,
      receipt_number: result.receiptNumber,
      handed_over: Boolean(result.handedOver),
    });
  } catch (err) {
    next(err);
  }
}

export async function getPublicBooking(req: Request, res: Response, next: NextFunction) {
  try {
    const ref = String(req.query.ref ?? '');
    const token = String(req.query.token ?? '');
    if (!ref || !token) {
      throw new HttpError(400, 'Booking reference and access token are required.');
    }
    const bundle = await getPublicBookingByToken(ref, token);
    if (!bundle) {
      throw new HttpError(404, 'Booking not found or access token is invalid.');
    }
    res.json(bundle);
  } catch (err) {
    next(err);
  }
}

export async function sendTicketEmailController(req: Request, res: Response, next: NextFunction) {
  try {
    const { booking_reference, public_access_token, app_origin, recipient_email } = req.body;
    const result = await sendBookingTicketsEmail({
      bookingReference: booking_reference,
      publicAccessToken: public_access_token,
      appOrigin: app_origin,
      recipientEmail: recipient_email,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function listBookings(_req: Request, res: Response, next: NextFunction) {
  try {
    const bookings = await Booking.find().sort({ createdAt: -1 }).lean();
    const bookingIds = bookings.map((b) => b._id);
    const customerIds = bookings.map((b) => b.customerId);

    const [customers, payments, tickets] = await Promise.all([
      Customer.find({ _id: { $in: customerIds } }).lean(),
      Payment.find({ bookingId: { $in: bookingIds } }).sort({ createdAt: -1 }).lean(),
      Ticket.find({ bookingId: { $in: bookingIds } }).sort({ ticketNumber: 1 }).lean(),
    ]);

    const customerMap = new Map(customers.map((c) => [c._id.toString(), c]));
    const paymentMap = new Map<string, typeof payments>();
    for (const p of payments) {
      const k = p.bookingId.toString();
      paymentMap.set(k, [...(paymentMap.get(k) ?? []), p]);
    }
    const ticketMap = new Map<string, typeof tickets>();
    for (const t of tickets) {
      if (!t.bookingId) continue;
      const k = t.bookingId.toString();
      ticketMap.set(k, [...(ticketMap.get(k) ?? []), t]);
    }

    const serialized = bookings.map((b) => {
      const c = customerMap.get(b.customerId.toString());
      const ps = paymentMap.get(b._id.toString()) ?? [];
      const ts = ticketMap.get(b._id.toString()) ?? [];
      return {
        id: b._id.toString(),
        booking_reference: b.bookingReference,
        public_access_token: b.publicAccessToken,
        event_id: b.eventId.toString(),
        customer_id: b.customerId.toString(),
        source: b.source,
        ticket_type: b.ticketType,
        quantity: b.quantity,
        guest_names: b.guestNames ?? [],
        unit_price_inr: b.unitPriceInr,
        total_amount_inr: b.totalAmountInr,
        status: b.status,
        payment_status: b.paymentStatus,
        customer_email: b.customerEmail ?? c?.email ?? null,
        email_delivery_status: b.emailDeliveryStatus ?? 'PENDING',
        email_sent_at: b.emailSentAt ? b.emailSentAt.toISOString() : null,
        email_last_attempt_at: b.emailLastAttemptAt ? b.emailLastAttemptAt.toISOString() : null,
        email_error: b.emailError ?? null,
        email_send_count: b.emailSendCount ?? 0,
        notes: b.notes,
        expires_at: b.expiresAt ? b.expiresAt.toISOString() : null,
        confirmed_at: b.confirmedAt ? b.confirmedAt.toISOString() : null,
        cancelled_at: b.cancelledAt ? b.cancelledAt.toISOString() : null,
        created_at: b.createdAt.toISOString(),
        customer: c
          ? {
              id: c._id.toString(),
              full_name: c.fullName,
              mobile: c.mobile,
              email: c.email,
              notes: c.notes,
              created_at: c.createdAt.toISOString(),
            }
          : undefined,
        payments: ps.map((p) => ({
          id: p._id.toString(),
          booking_id: p.bookingId.toString(),
          idempotency_key: p.idempotencyKey,
          receipt_number: p.receiptNumber ?? null,
          payment_method: p.paymentMethod,
          payment_sub_method: p.paymentSubMethod ?? null,
          payment_instrument_summary: p.paymentInstrumentSummary ?? null,
          amount_inr: p.amountInr,
          currency: p.currency,
          status: p.status,
          transaction_reference: p.transactionReference,
          razorpay_order_id: p.razorpayOrderId,
          razorpay_payment_id: p.razorpayPaymentId,
          verified_at: p.verifiedAt ? p.verifiedAt.toISOString() : null,
          rejection_reason: p.rejectionReason,
          created_at: p.createdAt.toISOString(),
        })),
        tickets: ts.map((t) => ({
          id: t._id.toString(),
          ticket_number: t.ticketNumber,
          event_id: t.eventId.toString(),
          booking_id: t.bookingId?.toString() ?? null,
          customer_id: t.customerId?.toString() ?? null,
          guest_name: t.guestName ?? c?.fullName ?? null,
          ticket_kind: t.ticketKind,
          qr_token: t.qrToken,
          unit_price_inr: t.unitPriceInr,
          status: t.status,
          inventory_status: t.inventoryStatus ?? null,
          admitted_count: t.admittedCount,
          handed_over: Boolean(t.handedOver),
          handed_over_at: t.handedOverAt ? t.handedOverAt.toISOString() : null,
          handed_over_notes: t.handedOverNotes ?? null,
          issued_at: t.issuedAt ? t.issuedAt.toISOString() : null,
          checked_in_at: t.checkedInAt ? t.checkedInAt.toISOString() : null,
          created_at: t.createdAt.toISOString(),
        })),
      };
    });

    res.json({ bookings: serialized });
  } catch (err) {
    next(err);
  }
}

export async function confirmBookingController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const {
      payment_method,
      transaction_reference,
      ticket_codes,
      mark_handed_over,
      handed_over_notes,
    } = req.body;
    const result = await confirmBookingPayment({
      bookingId: id,
      paymentMethod: payment_method ?? null,
      transactionReference: transaction_reference ?? null,
      ticketCodes: ticket_codes,
      markHandedOver: Boolean(mark_handed_over),
      handedOverNotes: handed_over_notes ?? null,
      staffId: req.auth?.staffId ?? null,
      userId: req.auth?.userId ?? null,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function handoverBookingController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const { ticket_ids, notes } = req.body;
    const result = await markPhysicalPassHandedOver({
      bookingId: id,
      ticketIds: ticket_ids,
      notes: notes ?? null,
      staffId: req.auth!.staffId,
      userId: req.auth!.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function rejectOrCancelBookingController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const id = String(req.params.id);
    const { action, reason } = req.body;
    const result = await rejectOrCancelBooking({
      bookingId: id,
      action,
      reason: reason ?? null,
      staffId: req.auth!.staffId,
      userId: req.auth!.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function resendBookingEmailController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const id = String(req.params.id);
    const { recipient_email, app_origin } = req.body ?? {};
    const result = await deliverTicketsEmailForBooking({
      bookingId: id,
      recipientEmail: recipient_email,
      appOrigin: app_origin,
      forceResend: true,
      throwOnFailure: true,
      staffId: req.auth?.staffId ?? null,
      userId: req.auth?.userId ?? null,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function downloadBookingTicketsPdfController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const id = String(req.params.id);
    const booking = await Booking.findById(id).lean();
    if (!booking) {
      throw new HttpError(404, 'Booking not found.');
    }
    if (booking.paymentStatus !== 'PAID' || booking.status !== 'CONFIRMED') {
      throw new HttpError(409, 'Ticket PDF is only available after payment is verified.');
    }

    const requestedTicketId = req.query.ticketId ? String(req.query.ticketId) : null;
    const [customer, tickets] = await Promise.all([
      Customer.findById(booking.customerId).lean(),
      Ticket.find({
        bookingId: booking._id,
        ...(requestedTicketId ? { _id: requestedTicketId } : {}),
        status: { $in: ['ACTIVE', 'CHECKED_IN'] },
      })
        .sort({ ticketNumber: 1 })
        .lean(),
    ]);

    if (tickets.length === 0) {
      throw new HttpError(404, 'No active tickets found for this booking.');
    }

    const pdfBuffer = await generatePersonalizedTicketsPdfBuffer(
      tickets.map((t) => ({
        ticketNumber: t.ticketNumber,
        qrToken: t.qrToken,
        customerName: t.guestName?.trim() || customer?.fullName || 'Guest',
        bookingReference: booking.bookingReference,
      }))
    );

    const filename =
      tickets.length === 1 && requestedTicketId
        ? `${tickets[0].ticketNumber}.pdf`
        : `${booking.bookingReference}-Tickets.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`
    );
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}
