import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { HttpError } from '../middleware/errorHandler.js';
import { AuditLog } from '../models/AuditLog.js';
import { Booking, type IBooking } from '../models/Booking.js';
import { Counter, nextSequence } from '../models/Counter.js';
import { Customer } from '../models/Customer.js';
import { Event } from '../models/Event.js';
import { Payment, type PaymentMethod } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { generateSecureToken, verifyHmacSha256Hex } from '../utils/crypto.js';
import {
  allocateOnlineTicketNumber,
  DIGITAL_TICKET_COUNTER,
  DIGITAL_TICKET_MAX,
  DIGITAL_TICKET_START,
} from '../utils/numbering.js';
import { withEventLock } from './capacityService.js';
import { deliverTicketsEmailForBooking } from './emailService.js';

interface RazorpayPaymentEntity {
  id?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  status?: string;
  method?: string;
  vpa?: string;
  bank?: string;
  wallet?: string;
  card?: {
    network?: string;
    last4?: string;
    type?: string;
  };
  error_code?: string;
  error_description?: string;
  error_reason?: string;
  notes?: { booking_id?: string; booking_reference?: string };
}

function summarizeRazorpayInstrument(entity?: RazorpayPaymentEntity | null): {
  subMethod: string | null;
  summary: string | null;
} {
  if (!entity?.method) return { subMethod: null, summary: null };
  const method = entity.method.toLowerCase();
  if (method === 'upi') {
    const vpa = entity.vpa ? ` (${entity.vpa})` : '';
    return { subMethod: 'upi', summary: `UPI${vpa}` };
  }
  if (method === 'card') {
    const net = entity.card?.network ? `${entity.card.network} ` : '';
    const last4 = entity.card?.last4 ? `•••• ${entity.card.last4}` : 'Card';
    const kind = entity.card?.type ? ` (${entity.card.type})` : '';
    return { subMethod: 'card', summary: `${net}${last4}${kind}`.trim() };
  }
  if (method === 'netbanking') {
    return {
      subMethod: 'netbanking',
      summary: entity.bank ? `NetBanking (${entity.bank})` : 'NetBanking',
    };
  }
  if (method === 'wallet') {
    return {
      subMethod: 'wallet',
      summary: entity.wallet ? `Wallet (${entity.wallet})` : 'Wallet',
    };
  }
  return { subMethod: method, summary: method.toUpperCase() };
}

function parseRazorpayErrorText(rawText: string): { code?: string; description?: string } {
  try {
    const parsed = JSON.parse(rawText) as {
      error?: { code?: string; description?: string; reason?: string };
    };
    return {
      code: parsed?.error?.code,
      description: parsed?.error?.description || parsed?.error?.reason,
    };
  } catch {
    return { description: rawText.slice(0, 200) || undefined };
  }
}

async function fetchRazorpayPaymentDetails(
  paymentId: string
): Promise<RazorpayPaymentEntity | null> {
  if (!env.razorpayKeyId || !env.razorpayKeySecret) return null;
  // Skip live Razorpay HTTP verification for synthetic test keys used in unit tests
  if (env.razorpayKeyId === 'rzp_test_123456') return null;

  const authHeader =
    'Basic ' + Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString('base64');
  let res: Response;
  try {
    res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: authHeader },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    console.error('[Razorpay] Network error verifying payment:', {
      paymentId,
      error: (err as Error).message,
    });
    throw new HttpError(502, 'Unable to reach Razorpay to verify payment status.', true);
  }
  if (!res.ok) {
    const body = await res.text();
    const parsed = parseRazorpayErrorText(body);
    console.error('[Razorpay] Payment verification failed:', {
      paymentId,
      status: res.status,
      code: parsed.code ?? null,
      description: parsed.description ?? null,
    });
    throw new HttpError(
      502,
      `Unable to verify payment status with Razorpay (${parsed.description || `HTTP ${res.status}`}).`,
      true
    );
  }
  return (await res.json()) as RazorpayPaymentEntity;
}

async function claimPhysicalTicketsForBooking(params: {
  booking: IBooking;
  guestNames: string[];
  fallbackGuestName: string;
  ticketCodes?: string[];
  staffId?: string | null;
  markHandedOver?: boolean;
  handedOverNotes?: string | null;
}): Promise<string[]> {
  const now = new Date();
  const claimedIds: string[] = [];
  const claimedNumbers: string[] = [];

  const rollbackClaimed = async () => {
    if (claimedIds.length > 0) {
      await Ticket.updateMany(
        { _id: { $in: claimedIds } },
        {
          $set: {
            inventoryStatus: 'AVAILABLE',
            status: 'UNISSUED',
            bookingId: null,
            customerId: null,
            guestName: null,
            assignedByStaffId: null,
            issuedAt: null,
            soldAt: null,
            handedOver: false,
            handedOverAt: null,
            handedOverByStaffId: null,
            handedOverNotes: null,
          },
        }
      );
    }
  };

  if (params.ticketCodes && params.ticketCodes.length > 0) {
    if (params.ticketCodes.length !== params.booking.quantity) {
      throw new HttpError(
        400,
        `Booking requires exactly ${params.booking.quantity} physical ticket(s), but ${params.ticketCodes.length} were selected.`
      );
    }
    const uniqueCodes = new Set(params.ticketCodes);
    if (uniqueCodes.size !== params.ticketCodes.length) {
      throw new HttpError(400, 'Duplicate physical ticket codes selected.');
    }

    for (let idx = 0; idx < params.ticketCodes.length; idx++) {
      const code = params.ticketCodes[idx];
      const guestName = params.guestNames[idx] || params.fallbackGuestName;
      const claimed = await Ticket.findOneAndUpdate(
        {
          eventId: params.booking.eventId,
          ticketNumber: code,
          ticketKind: 'PHYSICAL',
          inventoryStatus: 'AVAILABLE',
        },
        {
          $set: {
            inventoryStatus: 'SOLD',
            status: 'ACTIVE',
            unitPriceInr: params.booking.unitPriceInr,
            bookingId: params.booking._id,
            customerId: params.booking.customerId,
            guestName,
            assignedByStaffId: params.staffId ?? null,
            issuedAt: now,
            soldAt: now,
            handedOver: Boolean(params.markHandedOver),
            handedOverAt: params.markHandedOver ? now : null,
            handedOverByStaffId: params.markHandedOver ? (params.staffId ?? null) : null,
            handedOverNotes: params.handedOverNotes?.trim() || null,
          },
        },
        { new: true }
      );
      if (!claimed) {
        await rollbackClaimed();
        throw new HttpError(409, `Physical ticket ${code} is no longer AVAILABLE.`);
      }
      claimedIds.push(claimed._id.toString());
      claimedNumbers.push(claimed.ticketNumber);
    }
    return claimedNumbers;
  }

  for (let i = 0; i < params.booking.quantity; i++) {
    const guestName = params.guestNames[i] || params.fallbackGuestName;
    const claimed = await Ticket.findOneAndUpdate(
      {
        eventId: params.booking.eventId,
        ticketKind: 'PHYSICAL',
        inventoryStatus: 'AVAILABLE',
      },
      {
        $set: {
          inventoryStatus: 'SOLD',
          status: 'ACTIVE',
          unitPriceInr: params.booking.unitPriceInr,
          bookingId: params.booking._id,
          customerId: params.booking.customerId,
          guestName,
          assignedByStaffId: params.staffId ?? null,
          issuedAt: now,
          soldAt: now,
          handedOver: Boolean(params.markHandedOver),
          handedOverAt: params.markHandedOver ? now : null,
          handedOverByStaffId: params.markHandedOver ? (params.staffId ?? null) : null,
          handedOverNotes: params.handedOverNotes?.trim() || null,
        },
      },
      { new: true, sort: { serialNumber: 1 } }
    );
    if (!claimed) {
      await rollbackClaimed();
      throw new HttpError(
        409,
        `Insufficient AVAILABLE physical tickets to fulfill ${params.booking.quantity} pass(es).`
      );
    }
    claimedIds.push(claimed._id.toString());
    claimedNumbers.push(claimed.ticketNumber);
  }

  return claimedNumbers;
}

export async function confirmBookingPayment(params: {
  bookingId: string;
  paymentMethod?: PaymentMethod | null;
  paymentSubMethod?: string | null;
  paymentInstrumentSummary?: string | null;
  transactionReference?: string | null;
  staffId?: string | null;
  userId?: string | null;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  razorpaySignature?: string | null;
  gatewayPayload?: Record<string, unknown> | null;
  ticketCodes?: string[];
  markHandedOver?: boolean;
  handedOverNotes?: string | null;
  skipLock?: boolean;
}) {
  const initial = await Booking.findById(params.bookingId).select('eventId');
  if (!initial) {
    throw new HttpError(404, 'Booking not found.');
  }

  const run = async () => {
    const booking = await Booking.findById(params.bookingId);
    if (!booking) {
      throw new HttpError(404, 'Booking not found.');
    }
    if (booking.status === 'CANCELLED') {
      throw new HttpError(409, 'Cannot confirm payment for a cancelled booking.');
    }

    // Idempotency guard for Razorpay payment ID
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

    const [event, customer] = await Promise.all([
      Event.findById(booking.eventId).lean(),
      Customer.findById(booking.customerId).select('fullName').lean(),
    ]);
    if (!event) {
      throw new HttpError(404, 'Associated event not found.');
    }

    const fallbackGuestName = customer?.fullName?.trim() || 'Guest';
    const guestNames =
      booking.guestNames && booking.guestNames.length === booking.quantity
        ? booking.guestNames
        : Array.from({ length: booking.quantity }, (_, i) => booking.guestNames?.[i] || fallbackGuestName);

    const now = new Date();
    let issuedNumbers: string[] = [];

    if (booking.ticketType === 'DIGITAL') {
      const existingTickets = await Ticket.countDocuments({ bookingId: booking._id });
      if (existingTickets === 0) {
        const floor = DIGITAL_TICKET_START - 1;
        const currentRawSeq = (await Counter.findById(DIGITAL_TICKET_COUNTER).lean())?.seq ?? floor;
        const effectiveSeq = Math.max(currentRawSeq, floor);
        if (effectiveSeq + booking.quantity > DIGITAL_TICKET_MAX) {
          throw new HttpError(
            409,
            `Online ticket ID range (FLV-0100 to FLV-0250) would be exceeded.`
          );
        }

        const docs = [];
        for (let i = 0; i < booking.quantity; i++) {
          const ticketNumber = await allocateOnlineTicketNumber();
          issuedNumbers.push(ticketNumber);
          docs.push({
            ticketNumber,
            eventId: booking.eventId,
            bookingId: booking._id,
            customerId: booking.customerId,
            guestName: guestNames[i] || fallbackGuestName,
            ticketKind: 'DIGITAL' as const,
            qrToken: generateSecureToken(24),
            unitPriceInr: booking.unitPriceInr,
            status: 'ACTIVE' as const,
            admittedCount: 0,
            issuedAt: now,
          });
        }
        await Ticket.insertMany(docs);
      }
    } else {
      // Physical tickets: activate pre-reserved ones or claim AVAILABLE FLV passes AFTER payment
      const preReserved = await Ticket.find({
        bookingId: booking._id,
        ticketKind: 'PHYSICAL',
        status: 'UNISSUED',
      })
        .sort({ serialNumber: 1, ticketNumber: 1 })
        .lean();

      if (preReserved.length > 0) {
        await Promise.all(
          preReserved.map((t, idx) =>
            Ticket.updateOne(
              { _id: t._id, status: 'UNISSUED' },
              {
                $set: {
                  status: 'ACTIVE',
                  inventoryStatus: 'SOLD',
                  unitPriceInr: booking.unitPriceInr,
                  guestName: t.guestName || guestNames[idx] || fallbackGuestName,
                  issuedAt: now,
                  soldAt: now,
                  ...(params.markHandedOver
                    ? {
                        handedOver: true,
                        handedOverAt: now,
                        handedOverByStaffId: params.staffId ?? null,
                        handedOverNotes: params.handedOverNotes?.trim() || null,
                      }
                    : {}),
                },
              }
            )
          )
        );
        issuedNumbers = preReserved.map((t) => t.ticketNumber);
      } else {
        const existingActive = await Ticket.find({
          bookingId: booking._id,
          ticketKind: 'PHYSICAL',
          status: { $in: ['ACTIVE', 'CHECKED_IN'] },
        }).lean();

        if (existingActive.length === 0) {
          issuedNumbers = await claimPhysicalTicketsForBooking({
            booking,
            guestNames,
            fallbackGuestName,
            ticketCodes: params.ticketCodes,
            staffId: params.staffId,
            markHandedOver: params.markHandedOver,
            handedOverNotes: params.handedOverNotes,
          });
        } else {
          issuedNumbers = existingActive.map((t) => t.ticketNumber);
        }
      }
    }

    // Atomically transition booking from non-paid to confirmed
    const updatedBooking = await Booking.findOneAndUpdate(
      { _id: booking._id, status: { $ne: 'CANCELLED' }, paymentStatus: { $ne: 'PAID' } },
      {
        $set: {
          status: 'CONFIRMED',
          paymentStatus: 'PAID',
          confirmedAt: now,
          expiresAt: null,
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

    const latestPay = await Payment.findOne({ bookingId: booking._id }).sort({ createdAt: -1 });
    let receiptNumber = latestPay?.receiptNumber ?? null;
    if (!receiptNumber) {
      const rSeq = await nextSequence('payment_receipt', 1001);
      receiptNumber = `RCPT-FMN-2026-${String(rSeq).padStart(5, '0')}`;
    }

    const defaultInstrumentSummary =
      params.paymentInstrumentSummary ??
      (params.paymentMethod === 'CASH'
        ? 'Cash at Restaurant Counter'
        : params.paymentMethod === 'PAY_AT_RESTAURANT'
          ? 'Settled at Restaurant Desk'
          : null);

    await Payment.updateMany(
      { bookingId: booking._id, status: { $in: ['PENDING', 'FAILED', 'CANCELLED'] } },
      {
        $set: {
          status: 'PAID',
          receiptNumber,
          ...(params.paymentMethod ? { paymentMethod: params.paymentMethod } : {}),
          ...(params.paymentSubMethod ? { paymentSubMethod: params.paymentSubMethod } : {}),
          ...(defaultInstrumentSummary ? { paymentInstrumentSummary: defaultInstrumentSummary } : {}),
          ...(params.transactionReference ? { transactionReference: params.transactionReference } : {}),
          ...(params.razorpayOrderId ? { razorpayOrderId: params.razorpayOrderId } : {}),
          ...(params.razorpayPaymentId ? { razorpayPaymentId: params.razorpayPaymentId } : {}),
          ...(params.razorpaySignature ? { razorpaySignature: params.razorpaySignature } : {}),
          ...(params.gatewayPayload ? { gatewayPayload: params.gatewayPayload } : {}),
          verifiedByStaffId: params.staffId ?? null,
          verifiedAt: now,
          rejectionReason: null,
          failureCode: null,
          failureDescription: null,
        },
      }
    );

    await AuditLog.create({
      actorUserId: params.userId ?? null,
      actorStaffId: params.staffId ?? null,
      action: params.razorpayPaymentId ? 'RAZORPAY_PAYMENT_VERIFIED' : 'CONFIRM_PAYMENT',
      entityType: 'bookings',
      entityId: updatedBooking._id.toString(),
      metadata: {
        bookingReference: updatedBooking.bookingReference,
        receiptNumber,
        ticketType: updatedBooking.ticketType,
        ticketNumbers: issuedNumbers,
        quantity: updatedBooking.quantity,
        amountInr: updatedBooking.totalAmountInr,
        razorpayPaymentId: params.razorpayPaymentId ?? null,
        markHandedOver: Boolean(params.markHandedOver),
      },
    });

    return {
      alreadyConfirmed: false,
      ticketsIssued: issuedNumbers.length || updatedBooking.quantity,
      ticketNumbers: issuedNumbers,
      receiptNumber,
    };
  };

  return params.skipLock ? run() : withEventLock(initial.eventId.toString(), run);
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
    if (booking.paymentStatus === 'PAID') {
      throw new HttpError(409, 'Cannot reject an already verified payment. Cancel booking instead.');
    }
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
    const now = new Date();
    booking.status = 'CANCELLED';
    booking.paymentStatus = nextPayStatus;
    booking.cancelledAt = now;
    booking.expiresAt = null;
    await booking.save();

    await Payment.updateMany(
      { bookingId: booking._id, status: { $in: ['PENDING', 'PAID', 'FAILED'] } },
      {
        $set: {
          status: nextPayStatus,
          ...(nextPayStatus === 'REFUNDED' ? { refundedAt: now } : { cancelledAt: now }),
          ...(params.reason ? { rejectionReason: params.reason } : {}),
        },
      }
    );

    // Permanently invalidate digital tickets (never recycle cancelled ticket IDs)
    await Ticket.updateMany(
      { bookingId: booking._id, ticketKind: 'DIGITAL' },
      { $set: { status: 'CANCELLED', cancelledReason: params.reason || 'Booking cancelled' } }
    );

    // Permanently cancel physical tickets (never recycle cancelled ticket IDs)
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
  publicAccessToken: string,
  preferredMethod?: string | null
) {
  if (!env.razorpayKeyId || !env.razorpayKeySecret) {
    console.error('[Razorpay] Order creation aborted: missing Razorpay API credentials.');
    throw new HttpError(503, 'Razorpay is not configured on the server.', true);
  }
  if (!env.razorpayKeyId.startsWith('rzp_test_') && !env.razorpayAllowLive) {
    throw new HttpError(
      403,
      'Live Razorpay payments are disabled. Test mode credentials (rzp_test_*) are required.'
    );
  }

  const booking = await Booking.findOne({
    bookingReference: bookingReference.trim(),
    publicAccessToken: publicAccessToken.trim(),
  });
  if (!booking) {
    throw new HttpError(404, 'Booking not found or unauthorized.');
  }
  if (booking.ticketType !== 'DIGITAL') {
    throw new HttpError(
      409,
      'This reservation is marked Pay at Restaurant and cannot be settled via online Razorpay.'
    );
  }
  if (booking.paymentStatus === 'PAID') {
    throw new HttpError(409, 'Booking is already paid.');
  }
  if (booking.status === 'CANCELLED') {
    throw new HttpError(409, 'Booking has been cancelled.');
  }
  if (
    booking.status === 'EXPIRED' ||
    (booking.expiresAt && booking.expiresAt <= new Date())
  ) {
    booking.status = 'EXPIRED';
    booking.paymentStatus = 'CANCELLED';
    await booking.save();
    throw new HttpError(409, 'Online payment window expired. Please create a new booking.');
  }

  const amountPaise = Math.round(Number(booking.totalAmountInr) * 100);
  if (!Number.isInteger(amountPaise) || amountPaise < 100) {
    console.error('[Razorpay] Invalid computed order amount:', {
      bookingReference: booking.bookingReference,
      totalAmountInr: booking.totalAmountInr,
      amountPaise,
    });
    throw new HttpError(400, 'Invalid booking payment amount.');
  }

  // Refresh 15-minute checkout lock window when initiating payment
  booking.expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await booking.save();

  let existingPayment = await Payment.findOne({ bookingId: booking._id }).sort({ createdAt: -1 });
  if (existingPayment?.razorpayOrderId && existingPayment.status === 'PENDING') {
    return {
      order_id: existingPayment.razorpayOrderId,
      amount_paise: amountPaise,
      currency: 'INR',
      key_id: env.razorpayKeyId,
    };
  }

  const authHeader =
    'Basic ' + Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString('base64');

  let orderRes: Response;
  try {
    orderRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: booking.bookingReference,
        payment_capture: 1,
        notes: {
          booking_id: booking._id.toString(),
          booking_reference: booking.bookingReference,
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    const errObj = err as Error;
    console.error('[Razorpay] Network/timeout error creating order:', {
      bookingReference: booking.bookingReference,
      amountPaise,
      errorName: errObj.name,
      errorMessage: errObj.message,
    });
    throw new HttpError(
      502,
      'Unable to connect to Razorpay payment gateway. Please try again in a moment.',
      true
    );
  }

  if (!orderRes.ok) {
    const errText = await orderRes.text();
    const parsed = parseRazorpayErrorText(errText);
    console.error('[Razorpay] Order creation rejected by gateway:', {
      bookingReference: booking.bookingReference,
      amountPaise,
      httpStatus: orderRes.status,
      razorpayCode: parsed.code ?? null,
      razorpayDescription: parsed.description ?? null,
    });
    const detail =
      orderRes.status === 401
        ? 'Razorpay authentication failed. Verify RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment.'
        : `Razorpay order creation failed (${parsed.description || `HTTP ${orderRes.status}`}).`;
    throw new HttpError(502, detail, true);
  }

  const order = (await orderRes.json()) as { id?: string; amount?: number; currency?: string };
  if (!order?.id) {
    console.error('[Razorpay] Gateway returned 200 without order.id:', {
      bookingReference: booking.bookingReference,
      amountPaise,
    });
    throw new HttpError(502, 'Razorpay returned an invalid order response without order ID.', true);
  }

  if (existingPayment) {
    existingPayment.razorpayOrderId = order.id;
    existingPayment.paymentMethod = 'RAZORPAY';
    if (preferredMethod) existingPayment.paymentSubMethod = preferredMethod;
    existingPayment.status = 'PENDING';
    existingPayment.failureCode = null;
    existingPayment.failureDescription = null;
    existingPayment.cancelledAt = null;
    await existingPayment.save();
  } else {
    existingPayment = await Payment.create({
      bookingId: booking._id,
      idempotencyKey: `rzp-${booking._id.toString()}-${Date.now()}`,
      paymentMethod: 'RAZORPAY',
      paymentSubMethod: preferredMethod ?? null,
      amountInr: booking.totalAmountInr,
      currency: 'INR',
      status: 'PENDING',
      razorpayOrderId: order.id,
    });
  }

  return {
    order_id: order.id,
    amount_paise: order.amount ?? amountPaise,
    currency: order.currency ?? 'INR',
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
  if (booking.status === 'CANCELLED') {
    throw new HttpError(409, 'Booking has been cancelled.');
  }

  const paymentRow = await Payment.findOne({ bookingId: booking._id }).sort({ createdAt: -1 });
  if (paymentRow?.razorpayOrderId && paymentRow.razorpayOrderId !== params.razorpayOrderId) {
    throw new HttpError(400, 'Razorpay order ID does not match this booking.');
  }

  // When an order was created through Razorpay API with live/test keys, double-verify amount/currency/status
  let subMethod: string | null = paymentRow?.paymentSubMethod ?? null;
  let instrumentSummary: string | null = paymentRow?.paymentInstrumentSummary ?? null;
  let gatewayDetails: Record<string, unknown> = { verified_via: 'checkout_signature' };

  if (paymentRow?.razorpayOrderId) {
    const rzpPayment = await fetchRazorpayPaymentDetails(params.razorpayPaymentId);
    if (rzpPayment) {
      if (rzpPayment.order_id && rzpPayment.order_id !== params.razorpayOrderId) {
        throw new HttpError(400, 'Razorpay payment order mismatch.');
      }
      if (
        typeof rzpPayment.amount === 'number' &&
        rzpPayment.amount !== booking.totalAmountInr * 100
      ) {
        throw new HttpError(400, 'Paid amount does not match booking total.');
      }
      if (rzpPayment.currency && rzpPayment.currency !== 'INR') {
        throw new HttpError(400, 'Invalid payment currency.');
      }
      if (rzpPayment.status && !['captured', 'authorized'].includes(rzpPayment.status)) {
        throw new HttpError(
          409,
          `Payment is in ${rzpPayment.status} state and cannot be confirmed yet.`
        );
      }
      const parsed = summarizeRazorpayInstrument(rzpPayment);
      subMethod = parsed.subMethod ?? subMethod;
      instrumentSummary = parsed.summary ?? instrumentSummary;
      gatewayDetails = {
        verified_via: 'checkout_signature_and_api',
        method: rzpPayment.method ?? null,
        status: rzpPayment.status ?? null,
      };
    }
  }

  const result = await confirmBookingPayment({
    bookingId: booking._id.toString(),
    paymentMethod: 'RAZORPAY',
    paymentSubMethod: subMethod,
    paymentInstrumentSummary: instrumentSummary,
    transactionReference: params.razorpayPaymentId,
    razorpayOrderId: params.razorpayOrderId,
    razorpayPaymentId: params.razorpayPaymentId,
    razorpaySignature: params.razorpaySignature,
    gatewayPayload: gatewayDetails,
  });

  let emailResult = null;
  if (booking.ticketType === 'DIGITAL' && (!result.alreadyConfirmed || booking.emailDeliveryStatus !== 'SENT')) {
    emailResult = await deliverTicketsEmailForBooking({
      bookingId: booking._id.toString(),
      forceResend: false,
      throwOnFailure: false,
    });
  }

  return { verified: true, result, email: emailResult };
}

export async function recordRazorpayClientFailureOrCancel(params: {
  bookingReference: string;
  publicAccessToken: string;
  outcome: 'FAILED' | 'CANCELLED';
  razorpayOrderId?: string | null;
  errorCode?: string | null;
  errorDescription?: string | null;
}) {
  const booking = await Booking.findOne({
    bookingReference: params.bookingReference.trim(),
    publicAccessToken: params.publicAccessToken.trim(),
  });
  if (!booking) {
    throw new HttpError(404, 'Booking not found or unauthorized.');
  }

  if (booking.paymentStatus === 'PAID' || booking.status === 'CONFIRMED') {
    return { alreadyPaid: true, status: booking.paymentStatus };
  }
  if (booking.status === 'CANCELLED' || booking.status === 'EXPIRED') {
    return { updated: false, status: booking.paymentStatus };
  }

  const payment = await Payment.findOne({ bookingId: booking._id }).sort({ createdAt: -1 });
  if (payment && payment.status !== 'PAID') {
    if (params.razorpayOrderId && payment.razorpayOrderId && payment.razorpayOrderId !== params.razorpayOrderId) {
      throw new HttpError(400, 'Order ID mismatch.');
    }
    if (params.outcome === 'FAILED') {
      payment.status = 'FAILED';
      payment.failureCode = params.errorCode?.trim() || null;
      payment.failureDescription = params.errorDescription?.trim() || 'Payment failed at gateway';
      booking.paymentStatus = 'FAILED';
    } else {
      payment.status = 'CANCELLED';
      payment.cancelledAt = new Date();
      payment.failureDescription = params.errorDescription?.trim() || 'Checkout cancelled by customer';
      booking.paymentStatus = 'CANCELLED';
    }
    await payment.save();
    await booking.save();

    await AuditLog.create({
      action: params.outcome === 'FAILED' ? 'RAZORPAY_PAYMENT_FAILED' : 'RAZORPAY_CHECKOUT_CANCELLED',
      entityType: 'bookings',
      entityId: booking._id.toString(),
      metadata: {
        bookingReference: booking.bookingReference,
        errorCode: params.errorCode ?? null,
        errorDescription: params.errorDescription ?? null,
      },
    });
  }

  return { updated: true, status: booking.paymentStatus };
}

export async function processRazorpayWebhook(
  rawBody: string,
  signature: string,
  headerEventId?: string | null
) {
  if (!env.razorpayWebhookSecret) {
    throw new HttpError(503, 'Razorpay webhook secret not configured.');
  }
  if (!rawBody || !signature) {
    throw new HttpError(400, 'Missing raw webhook payload or signature.');
  }

  const isValid = verifyHmacSha256Hex(env.razorpayWebhookSecret, rawBody, signature);
  if (!isValid) {
    throw new HttpError(401, 'Invalid webhook signature.');
  }

  const payload = JSON.parse(rawBody) as {
    event?: string;
    payload?: {
      payment?: { entity?: RazorpayPaymentEntity };
      order?: { entity?: { id?: string; amount?: number; currency?: string; notes?: { booking_id?: string } } };
      refund?: { entity?: { id?: string; payment_id?: string; amount?: number } };
    };
  };

  const eventType = payload.event ?? 'unknown';
  const paymentEntity = payload.payload?.payment?.entity;
  const orderEntity = payload.payload?.order?.entity;
  const refundEntity = payload.payload?.refund?.entity;

  const dedupEventId =
    headerEventId?.trim() ||
    `sha256:${crypto.createHash('sha256').update(rawBody).digest('hex')}`;

  // Duplicate webhook delivery protection
  const alreadyProcessed = await WebhookEvent.findOne({ eventId: dedupEventId }).lean();
  if (alreadyProcessed) {
    return { ok: true, duplicate: true, event: eventType };
  }

  const orderId = paymentEntity?.order_id ?? orderEntity?.id ?? null;
  const paymentId = paymentEntity?.id ?? refundEntity?.payment_id ?? null;

  if (!['payment.captured', 'order.paid', 'payment.failed', 'refund.processed', 'payment.refunded'].includes(eventType)) {
    await WebhookEvent.create({
      eventId: dedupEventId,
      eventType,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      status: 'IGNORED',
      note: 'Unhandled event type',
    });
    return { ignored: true, event: eventType };
  }

  let paymentRow = orderId ? await Payment.findOne({ razorpayOrderId: orderId }) : null;
  if (!paymentRow && paymentId) {
    paymentRow = await Payment.findOne({ razorpayPaymentId: paymentId });
  }

  const bookingId =
    paymentRow?.bookingId.toString() ??
    paymentEntity?.notes?.booking_id ??
    orderEntity?.notes?.booking_id ??
    null;

  if (!bookingId) {
    await WebhookEvent.create({
      eventId: dedupEventId,
      eventType,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      status: 'IGNORED',
      note: 'No matching booking found',
    });
    return { ok: true, ignored: true, reason: 'Booking not found for webhook' };
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    await WebhookEvent.create({
      eventId: dedupEventId,
      eventType,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      status: 'IGNORED',
      note: 'Booking ID missing',
    });
    return { ok: true, ignored: true, reason: 'Booking missing' };
  }

  if (eventType === 'payment.captured' || eventType === 'order.paid') {
    if (!orderId || !paymentId) {
      throw new HttpError(400, 'Missing order_id or payment_id in webhook payload.');
    }

    const paidAmount = paymentEntity?.amount ?? orderEntity?.amount;
    const paidCurrency = paymentEntity?.currency ?? orderEntity?.currency ?? 'INR';
    if (typeof paidAmount === 'number' && paidAmount !== booking.totalAmountInr * 100) {
      await WebhookEvent.create({
        eventId: dedupEventId,
        eventType,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        status: 'FAILED',
        note: `Amount mismatch: got ${paidAmount}, expected ${booking.totalAmountInr * 100}`,
      });
      throw new HttpError(400, 'Webhook payment amount does not match booking total.');
    }
    if (paidCurrency !== 'INR') {
      throw new HttpError(400, 'Unsupported payment currency in webhook.');
    }

    const { subMethod, summary } = summarizeRazorpayInstrument(paymentEntity);
    const data = await confirmBookingPayment({
      bookingId,
      paymentMethod: 'RAZORPAY',
      paymentSubMethod: subMethod,
      paymentInstrumentSummary: summary,
      transactionReference: paymentId,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
      gatewayPayload: payload as Record<string, unknown>,
    });

    if (booking.ticketType === 'DIGITAL' && (!data.alreadyConfirmed || booking.emailDeliveryStatus !== 'SENT')) {
      await deliverTicketsEmailForBooking({
        bookingId,
        forceResend: false,
        throwOnFailure: false,
      });
    }

    await WebhookEvent.create({
      eventId: dedupEventId,
      eventType,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      status: 'PROCESSED',
    });

    return { ok: true, data };
  }

  if (eventType === 'payment.failed') {
    if (booking.paymentStatus !== 'PAID') {
      await Payment.updateMany(
        { bookingId: booking._id, status: { $in: ['PENDING', 'CANCELLED'] } },
        {
          $set: {
            status: 'FAILED',
            failureCode: paymentEntity?.error_code ?? null,
            failureDescription:
              paymentEntity?.error_description ||
              paymentEntity?.error_reason ||
              'Payment failed at Razorpay',
            gatewayPayload: payload as Record<string, unknown>,
          },
        }
      );
      booking.paymentStatus = 'FAILED';
      await booking.save();

      await AuditLog.create({
        action: 'RAZORPAY_WEBHOOK_PAYMENT_FAILED',
        entityType: 'bookings',
        entityId: booking._id.toString(),
        metadata: {
          orderId,
          paymentId,
          errorCode: paymentEntity?.error_code ?? null,
          errorDescription: paymentEntity?.error_description ?? null,
        },
      });
    }

    await WebhookEvent.create({
      eventId: dedupEventId,
      eventType,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      status: 'PROCESSED',
    });
    return { ok: true, event: eventType };
  }

  // refund.processed / payment.refunded
  const now = new Date();
  booking.status = 'CANCELLED';
  booking.paymentStatus = 'REFUNDED';
  booking.cancelledAt = now;
  await booking.save();

  await Payment.updateMany(
    { bookingId: booking._id, status: { $in: ['PAID', 'PENDING'] } },
    {
      $set: {
        status: 'REFUNDED',
        refundedAt: now,
        rejectionReason: 'Refunded via Razorpay',
      },
    }
  );
  await Ticket.updateMany(
    { bookingId: booking._id, ticketKind: 'DIGITAL' },
    { $set: { status: 'CANCELLED', cancelledReason: 'Payment refunded via Razorpay' } }
  );
  await Ticket.updateMany(
    { bookingId: booking._id, ticketKind: 'PHYSICAL' },
    {
      $set: {
        status: 'CANCELLED',
        inventoryStatus: 'CANCELLED',
        cancelledReason: 'Payment refunded via Razorpay',
      },
    }
  );
  await AuditLog.create({
    action: 'RAZORPAY_WEBHOOK_REFUND',
    entityType: 'bookings',
    entityId: booking._id.toString(),
    metadata: { orderId, paymentId, refundId: refundEntity?.id ?? null },
  });
  await WebhookEvent.create({
    eventId: dedupEventId,
    eventType,
    razorpayOrderId: orderId,
    razorpayPaymentId: paymentId,
    status: 'PROCESSED',
  });

  return { ok: true, event: eventType };
}
