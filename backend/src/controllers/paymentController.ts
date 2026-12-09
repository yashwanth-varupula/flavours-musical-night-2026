import type { Request, Response, NextFunction } from 'express';
import { HttpError } from '../middleware/errorHandler.js';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Payment } from '../models/Payment.js';
import { getPublicBookingByToken } from '../services/bookingService.js';
import {
  createRazorpayOrderForBooking,
  processRazorpayWebhook,
  recordRazorpayClientFailureOrCancel,
  verifyRazorpayCheckoutSignature,
} from '../services/paymentService.js';

export async function createRazorpayOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const { booking_reference, public_access_token, preferred_method } = req.body;
    const data = await createRazorpayOrderForBooking(
      booking_reference,
      public_access_token,
      preferred_method ?? null
    );
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function verifyRazorpayPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const {
      booking_reference,
      public_access_token,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body;

    const data = await verifyRazorpayCheckoutSignature({
      bookingReference: booking_reference,
      publicAccessToken: public_access_token,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function failOrCancelRazorpayPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const {
      booking_reference,
      public_access_token,
      outcome,
      razorpay_order_id,
      error_code,
      error_description,
    } = req.body;

    const data = await recordRazorpayClientFailureOrCancel({
      bookingReference: booking_reference,
      publicAccessToken: public_access_token,
      outcome,
      razorpayOrderId: razorpay_order_id ?? null,
      errorCode: error_code ?? null,
      errorDescription: error_description ?? null,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function getPublicPaymentStatus(req: Request, res: Response, next: NextFunction) {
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
    res.json({
      booking_reference: bundle.booking.booking_reference,
      booking_status: bundle.booking.status,
      payment_status: bundle.booking.payment_status,
      receipt_number: bundle.booking.receipt_number,
      razorpay_payment_id: bundle.booking.razorpay_payment_id,
      tickets_count: bundle.tickets.length,
    });
  } catch (err) {
    next(err);
  }
}

export async function razorpayWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    const signature = String(req.headers['x-razorpay-signature'] ?? '');
    const headerEventId = req.headers['x-razorpay-event-id']
      ? String(req.headers['x-razorpay-event-id'])
      : null;
    if (!req.rawBody) {
      throw new HttpError(400, 'Raw request body is required for webhook signature verification.');
    }
    const result = await processRazorpayWebhook(req.rawBody, signature, headerEventId);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function listPayments(_req: Request, res: Response, next: NextFunction) {
  try {
    const payments = await Payment.find().sort({ createdAt: -1 }).lean();
    const bookingIds = payments.map((p) => p.bookingId);
    const bookings = await Booking.find({ _id: { $in: bookingIds } }).lean();
    const customerIds = bookings.map((b) => b.customerId);
    const customers = await Customer.find({ _id: { $in: customerIds } }).lean();

    const bMap = new Map(bookings.map((b) => [b._id.toString(), b]));
    const cMap = new Map(customers.map((c) => [c._id.toString(), c]));

    res.json({
      payments: payments.map((p) => {
        const b = bMap.get(p.bookingId.toString());
        const c = b ? cMap.get(b.customerId.toString()) : null;
        return {
          id: p._id.toString(),
          booking_id: p.bookingId.toString(),
          idempotency_key: p.idempotencyKey,
          receipt_number: p.receiptNumber ?? null,
          payment_method: p.paymentMethod,
          payment_sub_method: p.paymentSubMethod ?? null,
          payment_instrument_summary: p.paymentInstrumentSummary ?? null,
          amount_inr: p.amountInr,
          status: p.status,
          transaction_reference: p.transactionReference,
          razorpay_order_id: p.razorpayOrderId,
          razorpay_payment_id: p.razorpayPaymentId,
          failure_description: p.failureDescription ?? p.rejectionReason ?? null,
          verified_at: p.verifiedAt ? p.verifiedAt.toISOString() : null,
          created_at: p.createdAt.toISOString(),
          booking: b
            ? {
                id: b._id.toString(),
                booking_reference: b.bookingReference,
                source: b.source,
                ticket_type: b.ticketType,
                quantity: b.quantity,
                status: b.status,
                customer: c ? { full_name: c.fullName, mobile: c.mobile } : null,
              }
            : null,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
}
