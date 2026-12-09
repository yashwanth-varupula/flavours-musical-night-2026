import { HttpError } from '../middleware/errorHandler.js';
import { AuditLog } from '../models/AuditLog.js';
import { Booking } from '../models/Booking.js';
import { Counter, nextSequence } from '../models/Counter.js';
import { Customer } from '../models/Customer.js';
import { Event } from '../models/Event.js';
import { Payment, type PaymentMethod } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';
import { generateSecureToken, normalizeMobile } from '../utils/crypto.js';
import {
  allocateBookingReference,
  formatTicketNumber,
  normalizeGuestNames,
  PHYSICAL_TICKET_MAX,
} from '../utils/numbering.js';
import { assertCapacityAvailable, withEventLock } from './capacityService.js';
import { confirmBookingPayment } from './paymentService.js';

export async function generatePhysicalTickets(
  eventId: string,
  staffId: string,
  userId: string
) {
  const event = await Event.findById(eventId);
  if (!event) throw new HttpError(404, 'Event not found.');

  const targetQuota = Math.min(event.physicalTicketQuota ?? PHYSICAL_TICKET_MAX, PHYSICAL_TICKET_MAX);
  const existing = await Ticket.find({
    eventId: event._id,
    ticketKind: 'PHYSICAL',
    inventoryStatus: { $ne: 'ARCHIVED' },
  })
    .select('serialNumber')
    .lean();
  const existingSet = new Set(existing.map((e) => e.serialNumber));

  const toCreate = [];
  for (let serial = 1; serial <= targetQuota; serial++) {
    if (!existingSet.has(serial)) {
      const code = formatTicketNumber(serial);
      toCreate.push({
        ticketNumber: code,
        eventId: event._id,
        ticketKind: 'PHYSICAL' as const,
        qrToken: generateSecureToken(24),
        unitPriceInr: event.ticketPriceInr,
        status: 'UNISSUED' as const,
        admittedCount: 0,
        serialNumber: serial,
        inventoryStatus: 'AVAILABLE' as const,
        printedCount: 0,
        handedOver: false,
      });
    }
  }

  if (toCreate.length > 0) {
    await Ticket.insertMany(toCreate, { ordered: false });
  }

  await Counter.findByIdAndUpdate(
    'physical_ticket',
    { $max: { seq: targetQuota } },
    { upsert: true }
  );

  await AuditLog.create({
    actorUserId: userId,
    actorStaffId: staffId,
    action: 'GENERATE_PHYSICAL_INVENTORY',
    entityType: 'events',
    entityId: eventId,
    metadata: { createdCount: toCreate.length, existingCount: existing.length, targetQuota },
  });

  return { created: toCreate.length, total_inventory: existing.length + toCreate.length };
}

/**
 * Records physical ticket print audit WITHOUT ever changing status or marking as SOLD.
 */
export async function recordPhysicalPrints(
  ticketCodes: string[],
  staffId: string,
  userId: string
) {
  if (!ticketCodes.length) return 0;

  const res = await Ticket.updateMany(
    { ticketNumber: { $in: ticketCodes }, ticketKind: 'PHYSICAL' },
    { $inc: { printedCount: 1 }, $set: { lastPrintedAt: new Date() } }
  );

  await AuditLog.create({
    actorUserId: userId,
    actorStaffId: staffId,
    action: 'PRINT_PHYSICAL_TICKETS',
    entityType: 'ticket_inventory',
    metadata: { ticketCount: res.modifiedCount },
  });

  return res.modifiedCount;
}

export async function assignPhysicalTickets(input: {
  eventId: string;
  ticketCodes: string[];
  fullName: string;
  mobile: string;
  email?: string | null;
  guestNames?: string[] | null;
  paymentMethod: PaymentMethod;
  transactionReference?: string | null;
  markPaid: boolean;
  markHandedOver?: boolean;
  staffId: string;
  userId: string;
}) {
  if (!input.ticketCodes.length) {
    throw new HttpError(400, 'Select at least one available physical ticket.');
  }

  const event = await Event.findById(input.eventId);
  if (!event) throw new HttpError(404, 'Event not found.');

  const mobileNorm = normalizeMobile(input.mobile);
  if (mobileNorm.length < 10) {
    throw new HttpError(400, 'Valid 10-digit mobile number is required.');
  }
  const normalizedGuests = normalizeGuestNames(
    input.fullName,
    input.ticketCodes.length,
    input.guestNames
  );

  return withEventLock(event._id.toString(), async () => {
    const qty = input.ticketCodes.length;
    await assertCapacityAvailable(event, 'PHYSICAL', qty);

    const claimedIds: string[] = [];
    const targetInvStatus = input.markPaid ? 'SOLD' : 'RESERVED';
    const targetTicketStatus = input.markPaid ? 'ACTIVE' : 'UNISSUED';
    const handedOver = Boolean(input.markPaid && input.markHandedOver);
    const now = new Date();

    for (const code of input.ticketCodes) {
      const claimed = await Ticket.findOneAndUpdate(
        {
          eventId: event._id,
          ticketNumber: code,
          ticketKind: 'PHYSICAL',
          inventoryStatus: 'AVAILABLE',
        },
        {
          $set: {
            inventoryStatus: targetInvStatus,
            status: targetTicketStatus,
            assignedByStaffId: input.staffId,
            ...(input.markPaid ? { issuedAt: now, soldAt: now } : {}),
            ...(handedOver ? { handedOver: true, handedOverAt: now, handedOverByStaffId: input.staffId } : {}),
          },
        },
        { new: true }
      );

      if (!claimed) {
        if (claimedIds.length > 0) {
          await Ticket.updateMany(
            { _id: { $in: claimedIds } },
            {
              $set: {
                inventoryStatus: 'AVAILABLE',
                status: 'UNISSUED',
                assignedByStaffId: null,
                issuedAt: null,
                soldAt: null,
                handedOver: false,
                handedOverAt: null,
                handedOverByStaffId: null,
              },
            }
          );
        }
        throw new HttpError(409, `Physical ticket ${code} is no longer AVAILABLE.`);
      }
      claimedIds.push(claimed._id.toString());
    }

    const cleanEmail = input.email?.trim() ? input.email.trim().toLowerCase() : null;
    const customer = await Customer.findOneAndUpdate(
      { mobileNormalized: mobileNorm },
      {
        $set: {
          fullName: input.fullName.trim(),
          mobile: input.mobile.trim(),
          ...(cleanEmail ? { email: cleanEmail } : {}),
        },
        $setOnInsert: { mobileNormalized: mobileNorm },
      },
      { upsert: true, new: true }
    );

    const totalAmountInr = qty * event.ticketPriceInr;
    const bookingReference = await allocateBookingReference('PHYSICAL');
    const publicAccessToken = generateSecureToken(24);

    const booking = await Booking.create({
      bookingReference,
      publicAccessToken,
      eventId: event._id,
      customerId: customer._id,
      source: 'PHYSICAL_ASSIGNMENT',
      ticketType: 'PHYSICAL',
      quantity: qty,
      guestNames: normalizedGuests,
      unitPriceInr: event.ticketPriceInr,
      totalAmountInr,
      status: input.markPaid ? 'CONFIRMED' : 'PENDING_PAYMENT',
      paymentStatus: input.markPaid ? 'PAID' : 'PENDING',
      createdByStaffId: input.staffId,
      confirmedAt: input.markPaid ? now : null,
    });

    const receiptSeq = input.markPaid ? await nextSequence('payment_receipt', 1001) : null;
    const receiptNumber = receiptSeq ? `RCPT-FMN-2026-${String(receiptSeq).padStart(5, '0')}` : null;

    await Payment.create({
      bookingId: booking._id,
      idempotencyKey: `phys-${booking._id.toString()}`,
      receiptNumber,
      paymentMethod: input.paymentMethod,
      paymentSubMethod: input.paymentMethod.toLowerCase(),
      paymentInstrumentSummary:
        input.paymentMethod === 'CASH'
          ? 'Cash at Restaurant Counter'
          : `${input.paymentMethod} at Counter`,
      amountInr: totalAmountInr,
      currency: 'INR',
      status: input.markPaid ? 'PAID' : 'PENDING',
      transactionReference: input.transactionReference?.trim() || null,
      verifiedByStaffId: input.markPaid ? input.staffId : null,
      verifiedAt: input.markPaid ? now : null,
    });

    await Promise.all(
      claimedIds.map((ticketId, idx) =>
        Ticket.updateOne(
          { _id: ticketId },
          {
            $set: {
              bookingId: booking._id,
              customerId: customer._id,
              guestName: normalizedGuests[idx] || input.fullName.trim(),
              unitPriceInr: event.ticketPriceInr,
            },
          }
        )
      )
    );

    await AuditLog.create({
      actorUserId: input.userId,
      actorStaffId: input.staffId,
      action: 'ASSIGN_PHYSICAL_TICKETS',
      entityType: 'bookings',
      entityId: booking._id.toString(),
      metadata: { ticketCodes: input.ticketCodes, markPaid: input.markPaid, handedOver },
    });

    return {
      bookingId: booking._id.toString(),
      bookingReference,
      publicAccessToken,
      assignedCount: qty,
      receiptNumber,
    };
  });
}

/**
 * Creates a Telephone or Walk-in booking via Admin Dashboard (Rules C & D).
 * Never assigns physical ticket IDs unless payment is recorded & confirmed.
 * For Walk-in bookings, records payment, assigns physical ticket IDs, and marks handed over.
 */
export async function createDeskBooking(input: {
  eventId: string;
  source: 'PHONE' | 'WALK_IN';
  fullName: string;
  mobile: string;
  email?: string | null;
  quantity: number;
  guestNames?: string[] | null;
  collectPaymentNow: boolean;
  paymentMethod?: PaymentMethod;
  transactionReference?: string | null;
  ticketCodes?: string[];
  markHandedOver?: boolean;
  notes?: string | null;
  staffId: string;
  userId: string;
}) {
  const trimmedName = input.fullName.trim();
  if (trimmedName.length < 2) {
    throw new HttpError(400, 'Customer full name must be at least 2 characters.');
  }
  const mobileNorm = normalizeMobile(input.mobile);
  if (mobileNorm.length < 10) {
    throw new HttpError(400, 'Valid 10-digit mobile number is required.');
  }
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 50) {
    throw new HttpError(400, 'Ticket quantity must be between 1 and 50.');
  }
  const normalizedGuests = normalizeGuestNames(trimmedName, input.quantity, input.guestNames);
  if (input.source === 'WALK_IN' && !input.collectPaymentNow) {
    throw new HttpError(400, 'Walk-in bookings require immediate payment confirmation.');
  }

  const event = await Event.findById(input.eventId);
  if (!event) throw new HttpError(404, 'Event not found.');

  return withEventLock(event._id.toString(), async () => {
    await assertCapacityAvailable(event, 'PHYSICAL', input.quantity);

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

    const bookingReference = await allocateBookingReference('PHYSICAL');
    const publicAccessToken = generateSecureToken(24);
    const totalAmountInr = input.quantity * event.ticketPriceInr;
    const payMethod: PaymentMethod = input.paymentMethod ?? 'CASH';

    const booking = await Booking.create({
      bookingReference,
      publicAccessToken,
      eventId: event._id,
      customerId: customer._id,
      customerEmail: cleanEmail,
      source: input.source,
      ticketType: 'PHYSICAL',
      quantity: input.quantity,
      guestNames: normalizedGuests,
      unitPriceInr: event.ticketPriceInr,
      totalAmountInr,
      status: 'PENDING_PAYMENT',
      paymentStatus: 'PENDING',
      notes: input.notes?.trim() || null,
      createdByStaffId: input.staffId,
    });

    await Payment.create({
      bookingId: booking._id,
      idempotencyKey: `desk-${booking._id.toString()}`,
      paymentMethod: payMethod,
      amountInr: totalAmountInr,
      currency: 'INR',
      status: 'PENDING',
      transactionReference: input.transactionReference?.trim() || null,
    });

    if (!input.collectPaymentNow) {
      await AuditLog.create({
        actorUserId: input.userId,
        actorStaffId: input.staffId,
        action: 'CREATE_PHONE_RESERVATION',
        entityType: 'bookings',
        entityId: booking._id.toString(),
        metadata: { bookingReference, quantity: input.quantity, amountInr: totalAmountInr },
      });

      return {
        bookingId: booking._id.toString(),
        bookingReference,
        publicAccessToken,
        status: 'PENDING_PAYMENT' as const,
        ticketNumbers: [] as string[],
        receiptNumber: null,
      };
    }

    const markHandedOver = input.markHandedOver ?? input.source === 'WALK_IN';
    try {
      const confirmRes = await confirmBookingPayment({
        bookingId: booking._id.toString(),
        paymentMethod: payMethod,
        paymentSubMethod: payMethod.toLowerCase(),
        paymentInstrumentSummary:
          payMethod === 'CASH'
            ? `Cash (${input.source === 'WALK_IN' ? 'Walk-in Counter' : 'Phone Settlement'})`
            : `${payMethod} (${input.source === 'WALK_IN' ? 'Walk-in' : 'Phone'})`,
        transactionReference: input.transactionReference?.trim() || null,
        staffId: input.staffId,
        userId: input.userId,
        ticketCodes: input.ticketCodes,
        markHandedOver,
        handedOverNotes: markHandedOver ? `${input.source} immediate handover` : null,
        skipLock: true,
      });

      return {
        bookingId: booking._id.toString(),
        bookingReference,
        publicAccessToken,
        status: 'CONFIRMED' as const,
        ticketNumbers: confirmRes.ticketNumbers ?? [],
        receiptNumber: confirmRes.receiptNumber ?? null,
        handedOver: markHandedOver,
      };
    } catch (err) {
      // Clean up unconfirmed desk booking/payment if ticket claim fails
      await Payment.deleteMany({ bookingId: booking._id });
      await Booking.deleteOne({ _id: booking._id });
      throw err;
    }
  });
}

export async function markPhysicalPassHandedOver(params: {
  bookingId: string;
  ticketIds?: string[];
  notes?: string | null;
  staffId: string;
  userId: string;
}) {
  const booking = await Booking.findById(params.bookingId);
  if (!booking) throw new HttpError(404, 'Booking not found.');
  if (booking.paymentStatus !== 'PAID' || booking.status !== 'CONFIRMED') {
    throw new HttpError(409, 'Physical passes can only be handed over after payment confirmation.');
  }
  if (booking.ticketType !== 'PHYSICAL') {
    throw new HttpError(400, 'Only physical ticket bookings support physical handover.');
  }

  const now = new Date();
  const filter: Record<string, unknown> = {
    bookingId: booking._id,
    ticketKind: 'PHYSICAL',
    status: { $in: ['ACTIVE', 'CHECKED_IN'] },
    handedOver: { $ne: true },
  };
  if (params.ticketIds && params.ticketIds.length > 0) {
    filter._id = { $in: params.ticketIds };
  }

  const toHandover = await Ticket.find(filter).select('ticketNumber').lean();
  if (toHandover.length === 0) {
    throw new HttpError(409, 'No pending physical passes found for handover on this booking.');
  }

  await Ticket.updateMany(filter, {
    $set: {
      handedOver: true,
      handedOverAt: now,
      handedOverByStaffId: params.staffId,
      handedOverNotes: params.notes?.trim() || null,
    },
  });

  await AuditLog.create({
    actorUserId: params.userId,
    actorStaffId: params.staffId,
    action: 'PHYSICAL_PASS_HANDOVER',
    entityType: 'bookings',
    entityId: booking._id.toString(),
    metadata: {
      bookingReference: booking.bookingReference,
      ticketNumbers: toHandover.map((t) => t.ticketNumber),
      notes: params.notes?.trim() || null,
    },
  });

  return {
    handedOverCount: toHandover.length,
    ticketNumbers: toHandover.map((t) => t.ticketNumber),
  };
}

export async function markPhysicalDamaged(
  ticketCode: string,
  reason: string | null,
  staffId: string,
  userId: string
) {
  const ticket = await Ticket.findOne({ ticketNumber: ticketCode, ticketKind: 'PHYSICAL' });
  if (!ticket) throw new HttpError(404, 'Physical ticket code not found.');
  if (ticket.inventoryStatus === 'SOLD') {
    throw new HttpError(
      409,
      'Cannot mark a SOLD ticket directly as DAMAGED without cancelling its booking first.'
    );
  }

  ticket.inventoryStatus = 'DAMAGED';
  ticket.status = 'VOID';
  ticket.damagedReason = reason?.trim() || 'Marked damaged by admin';
  await ticket.save();

  await AuditLog.create({
    actorUserId: userId,
    actorStaffId: staffId,
    action: 'MARK_PHYSICAL_DAMAGED',
    entityType: 'ticket_inventory',
    entityId: ticketCode,
    metadata: { reason: ticket.damagedReason },
  });

  return { success: true, ticketCode };
}

/**
 * Security rule: Cancelled ticket IDs are permanently retired and NEVER recycled.
 */
export async function reissueCancelledPhysicalTicket(
  ticketCode: string,
  _staffId: string,
  _userId: string
): Promise<never> {
  throw new HttpError(
    409,
    `Ticket ${ticketCode} is permanently cancelled. Cancelled ticket IDs cannot be recycled; assign a new available FLV-0001..FLV-0099 ticket instead.`
  );
}
