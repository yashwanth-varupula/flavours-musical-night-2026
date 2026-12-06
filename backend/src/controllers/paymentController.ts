import type { Request, Response, NextFunction } from 'express';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Payment } from '../models/Payment.js';
import {
  createRazorpayOrderForBooking,
  processRazorpayWebhook,
  verifyRazorpayCheckoutSignature,
} from '../services/paymentService.js';

export async function createRazorpayOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const { booking_reference, public_access_token } = req.body;
    const data = await createRazorpayOrderForBooking(booking_reference, public_access_token);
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

export async function razorpayWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    const signature = String(req.headers['x-razorpay-signature'] ?? '');
    const rawBody = req.rawBody ?? JSON.stringify(req.body);
    const result = await processRazorpayWebhook(rawBody, signature);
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
          payment_method: p.paymentMethod,
          amount_inr: p.amountInr,
          status: p.status,
          transaction_reference: p.transactionReference,
          razorpay_payment_id: p.razorpayPaymentId,
          verified_at: p.verifiedAt ? p.verifiedAt.toISOString() : null,
          created_at: p.createdAt.toISOString(),
          booking: b
            ? {
                id: b._id.toString(),
                booking_reference: b.bookingReference,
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
