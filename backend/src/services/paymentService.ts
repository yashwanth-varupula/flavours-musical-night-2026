import { env } from '../config/env.js';
import { HttpError } from '../middleware/errorHandler.js';
import { AuditLog } from '../models/AuditLog.js';
import { Booking } from '../models/Booking.js';
import { nextSequence } from '../models/Counter.js';
import { Payment, type PaymentMethod } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';
import { generateSecureToken, verifyHmacSha256Hex } from '../utils/crypto.js';

export async function confirmBookingPayment(params: {
  bookingId: string;
  paymentMethod?: PaymentMethod | null;
  transactionReference?: string | null;
  staffId?: string | null;
  userId?: string | null;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  razorpaySignature?: string | null;
  gatewayPayload?: Record<string, unknown> | null;
}) {
  const booking = await Booking.findById(params.bookingId);
  if (!booking) {
    throw new HttpError(404, 'Booking not found.');
  }
  if (booking.status === 'CANCELLED') {
    throw new HttpError(409, 'Cannot confirm payment for a cancelled booking.');
  }

  // Idempotency guard
  if (params.razorpayPaymentId) {
    const dupPayment = await Payment.findOne({
      razorpayPaymentId: params.razorpayPaymentId,
      status: 'PAID',
    });
    if (dupPayment) {
      const existingCount = await Ticket.countDocuments({
        bookingId: booking._id,
        status: { $in: ['ACTIVE', 'CHECKED_IN'] },
      });
      return { alreadyConfirmed: true, ticketsCount: existingCount };
    }
  }

  if (booking.paymentStatus === 'PAID' && booking.status === 'CONFIRMED') {
    const existingCount = await Ticket.countDocuments({
      bookingId: booking._id,
      status: { $in: ['ACTIVE', 'CHECKED_IN'] },
    });
    return { alreadyConfirmed: true, ticketsCount: existingCount };
  }

  // Atomically transition booking from non-paid to confirmed
  const updatedBooking = await Booking.findOneAndUpdate(
    { _id: booking._id, status: { $ne: 'CANCELLED' }, paymentStatus: { $ne: 'PAID' } },
    {
      $set: {
        status: 'CONFIRMED',
        paymentStatus: 'PAID',
        confirmedAt: new Date(),
      },
    },
    { new: true }
  );

  if (!updatedBooking) {
    const existingCount = await Ticket.countDocuments({
      bookingId: booking._id,
      status: { $in: ['ACTIVE', 'CHECKED_IN'] },
    });
    return { alreadyConfirmed: true, ticketsCount: existingCount };
  }

  await Payment.updateMany(
    { bookingId: booking._id, status: { $in: ['PENDING', 'FAILED'] } },
    {
      $set: {
        status: 'PAID',
        ...(params.paymentMethod ? { paymentMethod: params.paymentMethod } : {}),
        ...(params.transactionReference ? { transactionReference: params.transactionReference } : {}),
        ...(params.razorpayOrderId ? { razorpayOrderId: params.razorpayOrderId } : {}),
        ...(params.razorpayPaymentId ? { razorpayPaymentId: params.razorpayPaymentId } : {}),
        ...(params.razorpaySignature ? { razorpaySignature: params.razorpaySignature } : {}),
        ...(params.gatewayPayload ? { gatewayPayload: params.gatewayPayload } : {}),
        verifiedByStaffId: params.staffId ?? null,
        verifiedAt: new Date(),
      },
    }
  );

  let issuedCount = 0;
  if (updatedBooking.ticketType === 'DIGITAL') {
    const existingTickets = await Ticket.countDocuments({ bookingId: updatedBooking._id });
    if (existingTickets === 0) {
      const docs = [];
      const now = new Date();
      for (let i = 0; i < updatedBooking.quantity; i++) {
        const seq = await nextSequence('digital_ticket', 1);
        docs.push({
          ticketNumber: `FLV-D-2026-${String(seq).padStart(4, '0')}`,
          eventId: updatedBooking.eventId,
          bookingId: updatedBooking._id,
          customerId: updatedBooking.customerId,
          ticketKind: 'DIGITAL' as const,
          qrToken: generateSecureToken(24),
          unitPriceInr: updatedBooking.unitPriceInr,
          status: 'ACTIVE' as const,
          admittedCount: 0,
          issuedAt: now,
        });
      }
      await Ticket.insertMany(docs);
      issuedCount = docs.length;
    }
  } else {
    // Activate reserved physical tickets linked to this booking
    const now = new Date();
    const res = await Ticket.updateMany(
      { bookingId: updatedBooking._id, ticketKind: 'PHYSICAL', status: 'UNISSUED' },
      {
        $set: {
          status: 'ACTIVE',
          inventoryStatus: 'SOLD',
          issuedAt: now,
          soldAt: now,
        },
      }
    );
    issuedCount = res.modifiedCount;
  }

  await AuditLog.create({
    actorUserId: params.userId ?? null,
    actorStaffId: params.staffId ?? null,
    action: params.razorpayPaymentId ? 'RAZORPAY_PAYMENT_VERIFIED' : 'CONFIRM_PAYMENT',
    entityType: 'bookings',
    entityId: updatedBooking._id.toString(),
    metadata: {
      bookingReference: updatedBooking.bookingReference,
      quantity: updatedBooking.quantity,
      amountInr: updatedBooking.totalAmountInr,
      razorpayPaymentId: params.razorpayPaymentId ?? null,
    },
  });

  return { alreadyConfirmed: false, ticketsIssued: issuedCount || updatedBooking.quantity };
}

export async function rejectOrCancelBooking(params: {
  bookingId: string;
  action: 'REJECT_PAYMENT' | 'CANCEL_BOOKING';
  reason?: string | null;
  staffId: string;
  userId: string;
}) {
  const booking = await Booking.findById(params.bookingId);
  if (!booking) {
    throw new HttpError(404, 'Booking not found.');
  }

  if (params.action === 'REJECT_PAYMENT') {
    await Payment.updateMany(
      { bookingId: booking._id, status: 'PENDING' },
      {
        $set: {
          status: 'FAILED',
          rejectionReason: params.reason ?? 'Payment rejected by staff',
          verifiedByStaffId: params.staffId,
          verifiedAt: new Date(),
        },
      }
    );
    booking.paymentStatus = 'FAILED';
    await booking.save();
  } else {
    const nextPayStatus = booking.paymentStatus === 'PAID' ? 'REFUNDED' : 'CANCELLED';
    booking.status = 'CANCELLED';
    booking.paymentStatus = nextPayStatus;
    booking.cancelledAt = new Date();
    await booking.save();

    await Payment.updateMany(
      { bookingId: booking._id, status: { $in: ['PENDING', 'PAID'] } },
      {
        $set: {
          status: nextPayStatus,
          ...(params.reason ? { rejectionReason: params.reason } : {}),
        },
      }
    );

    // Invalidate digital tickets
    await Ticket.updateMany(
      { bookingId: booking._id, ticketKind: 'DIGITAL' },
      { $set: { status: 'CANCELLED' } }
    );

    // Cancel physical tickets in inventory so they must be safely reissued (with QR rotation)
    await Ticket.updateMany(
      { bookingId: booking._id, ticketKind: 'PHYSICAL' },
      {
        $set: {
          status: 'CANCELLED',
          inventoryStatus: 'CANCELLED',
          cancelledReason: params.reason || 'Booking cancelled',
        },
      }
    );
  }

  await AuditLog.create({
    actorUserId: params.userId,
    actorStaffId: params.staffId,
    action: params.action,
    entityType: 'bookings',
    entityId: booking._id.toString(),
    metadata: { reason: params.reason ?? null },
  });

  return { success: true };
}

export async function createRazorpayOrderForBooking(
  bookingReference: string,
  publicAccessToken: string
) {
  if (!env.razorpayKeyId || !env.razorpayKeySecret) {
    throw new HttpError(503, 'Razorpay is not configured on the server.');
  }

  const booking = await Booking.findOne({
    bookingReference: bookingReference.trim(),
    publicAccessToken: publicAccessToken.trim(),
  });
  if (!booking) {
    throw new HttpError(404, 'Booking not found or unauthorized.');
  }
  if (booking.paymentStatus === 'PAID') {
    throw new HttpError(409, 'Booking is already paid.');
  }
  if (booking.status === 'CANCELLED') {
    throw new HttpError(409, 'Booking has been cancelled.');
  }

  const existingPayment = await Payment.findOne({ bookingId: booking._id }).sort({ createdAt: -1 });
  if (existingPayment?.razorpayOrderId) {
    return {
      order_id: existingPayment.razorpayOrderId,
      amount_paise: booking.totalAmountInr * 100,
      currency: 'INR',
      key_id: env.razorpayKeyId,
    };
  }

  const authHeader =
    'Basic ' + Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString('base64');

  const orderRes = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: booking.totalAmountInr * 100,
      currency: 'INR',
      receipt: booking.bookingReference,
      notes: {
        booking_id: booking._id.toString(),
        booking_reference: booking.bookingReference,
      },
    }),
  });

  if (!orderRes.ok) {
    const errText = await orderRes.text();
    throw new HttpError(502, `Razorpay order creation failed: ${errText}`);
  }

  const order = (await orderRes.json()) as { id: string; amount: number; currency: string };

  if (existingPayment) {
    existingPayment.razorpayOrderId = order.id;
    existingPayment.paymentMethod = 'RAZORPAY';
    await existingPayment.save();
  }

  return {
    order_id: order.id,
    amount_paise: order.amount,
    currency: order.currency,
    key_id: env.razorpayKeyId,
  };
}

export async function verifyRazorpayCheckoutSignature(params: {
  bookingReference: string;
  publicAccessToken: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}) {
  if (!env.razorpayKeySecret) {
    throw new HttpError(503, 'Razorpay secret not configured.');
  }

  const isValid = verifyHmacSha256Hex(
    env.razorpayKeySecret,
    `${params.razorpayOrderId}|${params.razorpayPaymentId}`,
    params.razorpaySignature
  );

  if (!isValid) {
    throw new HttpError(400, 'Invalid Razorpay payment signature.');
  }

  const booking = await Booking.findOne({
    bookingReference: params.bookingReference.trim(),
    publicAccessToken: params.publicAccessToken.trim(),
  });
  if (!booking) {
    throw new HttpError(404, 'Booking not found or unauthorized.');
  }

  const result = await confirmBookingPayment({
    bookingId: booking._id.toString(),
    paymentMethod: 'RAZORPAY',
    transactionReference: params.razorpayPaymentId,
    razorpayOrderId: params.razorpayOrderId,
    razorpayPaymentId: params.razorpayPaymentId,
    razorpaySignature: params.razorpaySignature,
    gatewayPayload: { verified_via: 'checkout_signature' },
  });

  return { verified: true, result };
}

export async function processRazorpayWebhook(rawBody: string, signature: string) {
  if (!env.razorpayWebhookSecret) {
    throw new HttpError(503, 'Razorpay webhook secret not configured.');
  }

  const isValid = verifyHmacSha256Hex(env.razorpayWebhookSecret, rawBody, signature);
  if (!isValid) {
    throw new HttpError(401, 'Invalid webhook signature.');
  }

  const payload = JSON.parse(rawBody) as {
    event?: string;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          order_id?: string;
          notes?: { booking_id?: string };
        };
      };
    };
  };

  if (payload.event !== 'payment.captured' && payload.event !== 'order.paid') {
    return { ignored: true, event: payload.event };
  }

  const entity = payload.payload?.payment?.entity;
  const orderId = entity?.order_id;
  const paymentId = entity?.id;
  if (!orderId || !paymentId) {
    throw new HttpError(400, 'Missing order_id or payment_id in webhook payload.');
  }

  const paymentRow = await Payment.findOne({ razorpayOrderId: orderId });
  const bookingId = paymentRow?.bookingId.toString() ?? entity?.notes?.booking_id;
  if (!bookingId) {
    throw new HttpError(404, 'Matching booking not found for webhook order.');
  }

  const data = await confirmBookingPayment({
    bookingId,
    paymentMethod: 'RAZORPAY',
    transactionReference: paymentId,
    razorpayOrderId: orderId,
    razorpayPaymentId: paymentId,
    razorpaySignature: signature,
    gatewayPayload: payload as Record<string, unknown>,
  });

  return { ok: true, data };
}
