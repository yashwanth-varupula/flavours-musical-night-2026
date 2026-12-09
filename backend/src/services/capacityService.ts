import { HttpError } from '../middleware/errorHandler.js';
import { Booking } from '../models/Booking.js';
import { Counter } from '../models/Counter.js';
import { Event, type IEvent } from '../models/Event.js';
import { Payment } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';
import {
  DIGITAL_TICKET_COUNTER,
  DIGITAL_TICKET_MAX,
  DIGITAL_TICKET_START,
  ONLINE_BOOKING_REF_COUNTER,
  ONLINE_BOOKING_REF_MAX,
  ONLINE_BOOKING_REF_START,
  PHYSICAL_BOOKING_REF_COUNTER,
  PHYSICAL_BOOKING_REF_MAX,
  PHYSICAL_BOOKING_REF_START,
} from '../utils/numbering.js';

const eventLocks = new Map<string, Promise<unknown>>();

/**
 * Serializes capacity-critical operations per event to prevent TOCTOU overselling races.
 */
export async function withEventLock<T>(eventId: string, fn: () => Promise<T>): Promise<T> {
  const prev = eventLocks.get(eventId) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  eventLocks.set(eventId, chained);

  try {
    await prev;
    return await fn();
  } finally {
    release();
    if (eventLocks.get(eventId) === chained) {
      eventLocks.delete(eventId);
    }
  }
}

/**
 * Expires abandoned online checkout reservations whose TTL has elapsed so they do not hold capacity.
 */
export async function expireStaleOnlineBookings(eventId: string): Promise<number> {
  const now = new Date();
  const stale = await Booking.find({
    eventId,
    status: 'PENDING_PAYMENT',
    expiresAt: { $ne: null, $lte: now },
  }).select('_id');

  if (stale.length === 0) return 0;
  const ids = stale.map((b) => b._id);

  const res = await Booking.updateMany(
    { _id: { $in: ids }, status: 'PENDING_PAYMENT' },
    { $set: { status: 'EXPIRED', paymentStatus: 'CANCELLED', cancelledAt: now } }
  );

  await Payment.updateMany(
    { bookingId: { $in: ids }, status: 'PENDING' },
    {
      $set: {
        status: 'CANCELLED',
        cancelledAt: now,
        rejectionReason: 'Online payment window expired',
      },
    }
  );

  return res.modifiedCount;
}

export interface EventCapacitySnapshot {
  physical_quota: number;
  physical_available: number;
  physical_sold: number;
  physical_reserved: number;
  physical_damaged: number;
  physical_cancelled: number;
  physical_handed_over: number;
  physical_pending_unassigned_qty: number;
  physical_remaining_bookable: number;

  digital_allocation: number;
  digital_sequence_used: number;
  digital_active: number;
  digital_checked_in: number;
  digital_cancelled: number;
  digital_pending_qty: number;
  digital_remaining_bookable: number;

  overall_capacity: number | null;
  total_committed_attendance: number;
  overall_remaining: number | null;
}

export async function getEventCapacitySnapshot(eventId: string): Promise<EventCapacitySnapshot> {
  await expireStaleOnlineBookings(eventId);
  const event = await Event.findById(eventId).lean();
  if (!event) {
    throw new HttpError(404, 'Event not found.');
  }

  const now = new Date();
  const [physicalTickets, digitalTickets, pendingBookings, digCounter] = await Promise.all([
    Ticket.find({
      eventId: event._id,
      ticketKind: 'PHYSICAL',
      inventoryStatus: { $ne: 'ARCHIVED' },
    })
      .select('inventoryStatus status handedOver')
      .lean(),
    Ticket.find({ eventId: event._id, ticketKind: 'DIGITAL' })
      .select('status ticketNumber')
      .lean(),
    Booking.find({
      eventId: event._id,
      status: 'PENDING_PAYMENT',
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    })
      .select('_id ticketType quantity')
      .lean(),
    Counter.findById(DIGITAL_TICKET_COUNTER).lean(),
  ]);

  const physAvailable = physicalTickets.filter((t) => t.inventoryStatus === 'AVAILABLE').length;
  const physSold = physicalTickets.filter((t) => t.inventoryStatus === 'SOLD').length;
  const physReserved = physicalTickets.filter((t) => t.inventoryStatus === 'RESERVED').length;
  const physDamaged = physicalTickets.filter((t) => t.inventoryStatus === 'DAMAGED').length;
  const physCancelled = physicalTickets.filter((t) => t.inventoryStatus === 'CANCELLED').length;
  const physHandedOver = physicalTickets.filter(
    (t) => t.inventoryStatus === 'SOLD' && Boolean(t.handedOver)
  ).length;

  const pendingPhysicalIds = pendingBookings
    .filter((b) => b.ticketType === 'PHYSICAL')
    .map((b) => b._id);
  const preAssignedCounts = new Map<string, number>();
  if (pendingPhysicalIds.length > 0) {
    const linked = await Ticket.aggregate<{ _id: string; count: number }>([
      { $match: { bookingId: { $in: pendingPhysicalIds } } },
      { $group: { _id: { $toString: '$bookingId' }, count: { $sum: 1 } } },
    ]);
    for (const row of linked) {
      preAssignedCounts.set(row._id, row.count);
    }
  }

  let physPendingUnassignedQty = 0;
  let digitalPendingQty = 0;
  for (const b of pendingBookings) {
    if (b.ticketType === 'DIGITAL') {
      digitalPendingQty += b.quantity;
    } else {
      const preLinked = preAssignedCounts.get(b._id.toString()) ?? 0;
      physPendingUnassignedQty += Math.max(b.quantity - preLinked, 0);
    }
  }

  const digitalActive = digitalTickets.filter((t) => t.status === 'ACTIVE').length;
  const digitalCheckedIn = digitalTickets.filter((t) => t.status === 'CHECKED_IN').length;
  const digitalCancelled = digitalTickets.filter((t) => t.status === 'CANCELLED').length;

  const digitalFloor = DIGITAL_TICKET_START - 1; // 99 -> FLV-0100..FLV-0250 (151 slots)
  const rawDigSeq = digCounter?.seq ?? 0;
  const effectiveDigSeq = Math.max(rawDigSeq, digitalFloor);
  const seqUsedInRange = Math.max(effectiveDigSeq - digitalFloor, 0);
  const legacyDigitalCount = digitalTickets.filter((t) => t.ticketNumber.startsWith('FLV-D-')).length;
  const digitalSequenceUsed = Math.max(seqUsedInRange + legacyDigitalCount, digitalTickets.length);
  const rangeRemaining = Math.max(DIGITAL_TICKET_MAX - effectiveDigSeq, 0);

  const physRemainingBookable = Math.max(physAvailable - physPendingUnassignedQty, 0);
  const digitalRemainingBookable = Math.max(
    Math.min(event.digitalTicketCapacity - digitalSequenceUsed, rangeRemaining) - digitalPendingQty,
    0
  );

  const totalCommittedAttendance =
    digitalActive +
    digitalCheckedIn +
    digitalPendingQty +
    physSold +
    physReserved +
    physPendingUnassignedQty;

  const overallCap = event.overallCapacity ?? null;
  const overallRemaining =
    overallCap !== null && overallCap > 0
      ? Math.max(overallCap - totalCommittedAttendance, 0)
      : null;

  return {
    physical_quota: event.physicalTicketQuota,
    physical_available: physAvailable,
    physical_sold: physSold,
    physical_reserved: physReserved,
    physical_damaged: physDamaged,
    physical_cancelled: physCancelled,
    physical_handed_over: physHandedOver,
    physical_pending_unassigned_qty: physPendingUnassignedQty,
    physical_remaining_bookable: physRemainingBookable,

    digital_allocation: event.digitalTicketCapacity,
    digital_sequence_used: digitalSequenceUsed,
    digital_active: digitalActive,
    digital_checked_in: digitalCheckedIn,
    digital_cancelled: digitalCancelled,
    digital_pending_qty: digitalPendingQty,
    digital_remaining_bookable: digitalRemainingBookable,

    overall_capacity: overallCap,
    total_committed_attendance: totalCommittedAttendance,
    overall_remaining: overallRemaining,
  };
}

export async function assertCapacityAvailable(
  event: IEvent,
  ticketType: 'DIGITAL' | 'PHYSICAL',
  quantity: number
): Promise<EventCapacitySnapshot> {
  const snap = await getEventCapacitySnapshot(event._id.toString());

  if (ticketType === 'DIGITAL') {
    const onlineRefCounter = await Counter.findById(ONLINE_BOOKING_REF_COUNTER).lean();
    const onlineRefSeq = Math.max(onlineRefCounter?.seq ?? ONLINE_BOOKING_REF_START - 1, ONLINE_BOOKING_REF_START - 1);
    if (onlineRefSeq >= ONLINE_BOOKING_REF_MAX) {
      throw new HttpError(409, 'Online booking reference range (FMN-0100 to FMN-0250) is exhausted.');
    }
    if (quantity > snap.digital_remaining_bookable) {
      throw new HttpError(
        409,
        snap.digital_remaining_bookable === 0
          ? 'Online digital ticket allocation is sold out.'
          : `Only ${snap.digital_remaining_bookable} digital ticket(s) remaining.`
      );
    }
  } else {
    const physRefCounter = await Counter.findById(PHYSICAL_BOOKING_REF_COUNTER).lean();
    const physRefSeq = Math.max(physRefCounter?.seq ?? PHYSICAL_BOOKING_REF_START - 1, PHYSICAL_BOOKING_REF_START - 1);
    if (physRefSeq >= PHYSICAL_BOOKING_REF_MAX) {
      throw new HttpError(409, 'Physical booking reference range (FMN-0001 to FMN-0099) is exhausted.');
    }
    if (quantity > snap.physical_remaining_bookable) {
      throw new HttpError(
        409,
        snap.physical_remaining_bookable === 0
          ? 'Physical ticket inventory is currently exhausted.'
          : `Only ${snap.physical_remaining_bookable} physical ticket(s) remaining.`
      );
    }
  }

  if (snap.overall_remaining !== null && quantity > snap.overall_remaining) {
    throw new HttpError(
      409,
      snap.overall_remaining === 0
        ? 'Event capacity has been reached.'
        : `Only ${snap.overall_remaining} overall event seat(s) remaining.`
    );
  }

  return snap;
}
