import { HttpError } from '../middleware/errorHandler.js';
import { AuditLog } from '../models/AuditLog.js';
import { Booking } from '../models/Booking.js';
import { nextSequence } from '../models/Counter.js';
import { Customer } from '../models/Customer.js';
import { Event } from '../models/Event.js';
import { Payment, type PaymentMethod } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';
import { generateSecureToken, normalizeMobile } from '../utils/crypto.js';

export async function generatePhysicalTickets(
  eventId: string,
  staffId: string,
  userId: string
) {
  const event = await Event.findById(eventId);
  if (!event) throw new HttpError(404, 'Event not found.');

  const existing = await Ticket.find({ eventId: event._id, ticketKind: 'PHYSICAL' })
    .select('serialNumber')
    .lean();
  const existingSet = new Set(existing.map((e) => e.serialNumber));

  const toCreate = [];
  for (let serial = 1; serial <= 200; serial++) {
    if (!existingSet.has(serial)) {
      const code = `FLV-2026-${String(serial).padStart(4, '0')}`;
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
      });
    }
  }

  if (toCreate.length > 0) {
    await Ticket.insertMany(toCreate, { ordered: false });
  }

  await AuditLog.create({
    actorUserId: userId,
    actorStaffId: staffId,
    action: 'GENERATE_PHYSICAL_INVENTORY',
    entityType: 'events',
    entityId: eventId,
    metadata: { createdCount: toCreate.length, existingCount: existing.length },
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
  paymentMethod: PaymentMethod;
  transactionReference?: string | null;
  markPaid: boolean;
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

  // Atomically claim all requested AVAILABLE physical tickets one by one
  const claimedIds: string[] = [];
  const targetInvStatus = input.markPaid ? 'SOLD' : 'RESERVED';
  const targetTicketStatus = input.markPaid ? 'ACTIVE' : 'UNISSUED';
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
        },
      },
      { new: true }
    );

    if (!claimed) {
      // Revert any claimed tickets in this batch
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

  const qty = input.ticketCodes.length;
  const totalAmountInr = qty * event.ticketPriceInr;
  const seqNum = await nextSequence('booking_ref', 1001);
  const bookingReference = `FMN-2026-${String(seqNum).padStart(5, '0')}`;
  const publicAccessToken = generateSecureToken(24);

  const booking = await Booking.create({
    bookingReference,
    publicAccessToken,
    eventId: event._id,
    customerId: customer._id,
    source: 'PHYSICAL_ASSIGNMENT',
    ticketType: 'PHYSICAL',
    quantity: qty,
    unitPriceInr: event.ticketPriceInr,
    totalAmountInr,
    status: input.markPaid ? 'CONFIRMED' : 'PENDING_PAYMENT',
    paymentStatus: input.markPaid ? 'PAID' : 'PENDING',
    createdByStaffId: input.staffId,
    confirmedAt: input.markPaid ? now : null,
  });

  await Payment.create({
    bookingId: booking._id,
    idempotencyKey: `phys-${booking._id.toString()}`,
    paymentMethod: input.paymentMethod,
    amountInr: totalAmountInr,
    currency: 'INR',
    status: input.markPaid ? 'PAID' : 'PENDING',
    transactionReference: input.transactionReference?.trim() || null,
    verifiedByStaffId: input.markPaid ? input.staffId : null,
    verifiedAt: input.markPaid ? now : null,
  });

  await Ticket.updateMany(
    { _id: { $in: claimedIds } },
    { $set: { bookingId: booking._id, customerId: customer._id } }
  );

  await AuditLog.create({
    actorUserId: input.userId,
    actorStaffId: input.staffId,
    action: 'ASSIGN_PHYSICAL_TICKETS',
    entityType: 'bookings',
    entityId: booking._id.toString(),
    metadata: { ticketCodes: input.ticketCodes, markPaid: input.markPaid },
  });

  return {
    bookingId: booking._id.toString(),
    bookingReference,
    publicAccessToken,
    assignedCount: qty,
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
 * Safely reissues a CANCELLED physical ticket: rotates qrToken so old cards/photos cannot be scanned!
 */
export async function reissueCancelledPhysicalTicket(
  ticketCode: string,
  staffId: string,
  userId: string
) {
  const ticket = await Ticket.findOne({ ticketNumber: ticketCode, ticketKind: 'PHYSICAL' });
  if (!ticket) throw new HttpError(404, 'Physical ticket code not found.');
  if (ticket.inventoryStatus !== 'CANCELLED') {
    throw new HttpError(409, 'Only CANCELLED physical tickets can be reissued.');
  }

  const newQrToken = generateSecureToken(24);
  ticket.bookingId = null;
  ticket.customerId = null;
  ticket.qrToken = newQrToken;
  ticket.status = 'UNISSUED';
  ticket.admittedCount = 0;
  ticket.issuedAt = null;
  ticket.checkedInAt = null;
  ticket.inventoryStatus = 'AVAILABLE';
  ticket.assignedByStaffId = null;
  ticket.soldAt = null;
  ticket.cancelledReason = null;
  ticket.reissueCount = (ticket.reissueCount || 0) + 1;
  ticket.lastReissuedAt = new Date();
  await ticket.save();

  await AuditLog.create({
    actorUserId: userId,
    actorStaffId: staffId,
    action: 'REISSUE_CANCELLED_PHYSICAL_TICKET',
    entityType: 'ticket_inventory',
    entityId: ticketCode,
    metadata: { reissueCount: ticket.reissueCount },
  });

  return { success: true, ticketCode, newQrRotated: true };
}
