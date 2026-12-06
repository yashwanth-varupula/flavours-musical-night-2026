import { HttpError } from '../middleware/errorHandler.js';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { EntryLog } from '../models/EntryLog.js';
import { Event } from '../models/Event.js';
import { Ticket } from '../models/Ticket.js';

export async function verifyOrAdmitQr(params: {
  qrToken: string;
  mode: 'INSPECT' | 'ADMIT';
  admitCount: number;
  staffId: string;
}) {
  const token = params.qrToken.trim();
  if (!token) {
    throw new HttpError(400, 'QR token is required.');
  }
  if (!Number.isInteger(params.admitCount) || params.admitCount < 1) {
    throw new HttpError(400, 'Guests to admit must be at least 1.');
  }

  const ticket = await Ticket.findOne({ qrToken: token });
  if (!ticket) {
    const ev = await Event.findOne().select('_id').lean();
    if (ev) {
      await EntryLog.create({
        eventId: ev._id,
        staffId: params.staffId,
        scannedQrToken: token.slice(0, 64),
        guestsAdmitted: 0,
        scanResult: 'INVALID_TICKET',
        notes: 'Unknown QR token',
      });
    }
    return {
      status_code: 'INVALID_TICKET' as const,
      color: 'RED' as const,
      headline: 'INVALID TICKET',
      message: 'QR code is not recognized in the Flavours Musical Night 2026 registry.',
    };
  }

  if (ticket.status === 'CANCELLED' || ticket.status === 'VOID') {
    await EntryLog.create({
      eventId: ticket.eventId,
      ticketId: ticket._id,
      bookingId: ticket.bookingId,
      staffId: params.staffId,
      guestsAdmitted: 0,
      scanResult: 'CANCELLED_OR_VOID',
      notes: 'Cancelled or damaged ticket',
    });
    return {
      status_code: 'CANCELLED_OR_VOID' as const,
      color: 'RED' as const,
      headline: 'INVALID TICKET',
      message: 'This ticket has been cancelled or marked void/damaged.',
      ticket_number: ticket.ticketNumber,
    };
  }

  if (!ticket.bookingId || ticket.status === 'UNISSUED') {
    await EntryLog.create({
      eventId: ticket.eventId,
      ticketId: ticket._id,
      bookingId: ticket.bookingId,
      staffId: params.staffId,
      guestsAdmitted: 0,
      scanResult: 'PAYMENT_NOT_VERIFIED',
      notes: 'Ticket not activated by verified payment',
    });
    return {
      status_code: 'PAYMENT_NOT_VERIFIED' as const,
      color: 'ORANGE' as const,
      headline: 'PAYMENT NOT VERIFIED',
      message: 'Ticket has not been activated by a verified payment.',
      ticket_number: ticket.ticketNumber,
    };
  }

  const booking = await Booking.findById(ticket.bookingId).lean();
  const customer = booking ? await Customer.findById(booking.customerId).lean() : null;

  if (!booking || booking.status !== 'CONFIRMED' || booking.paymentStatus !== 'PAID') {
    await EntryLog.create({
      eventId: ticket.eventId,
      ticketId: ticket._id,
      bookingId: ticket.bookingId,
      staffId: params.staffId,
      guestsAdmitted: 0,
      scanResult: 'PAYMENT_NOT_VERIFIED',
      notes: `Booking payment status: ${booking?.paymentStatus ?? 'UNKNOWN'}`,
    });
    return {
      status_code: 'PAYMENT_NOT_VERIFIED' as const,
      color: 'ORANGE' as const,
      headline: 'PAYMENT NOT VERIFIED',
      message: `Booking ${booking?.bookingReference ?? ''} payment status is ${booking?.paymentStatus ?? 'UNVERIFIED'}.`,
      ticket_number: ticket.ticketNumber,
      booking_reference: booking?.bookingReference,
      customer_name: customer?.fullName,
    };
  }

  const bookingTickets = await Ticket.find({
    bookingId: booking._id,
    status: { $in: ['ACTIVE', 'CHECKED_IN'] },
  }).lean();

  const paidQty = bookingTickets.length;
  const alreadyAdmitted = bookingTickets.reduce((acc, t) => acc + t.admittedCount, 0);
  const remaining = Math.max(paidQty - alreadyAdmitted, 0);

  if (remaining === 0 || (paidQty === 1 && ticket.admittedCount >= 1)) {
    await EntryLog.create({
      eventId: ticket.eventId,
      ticketId: ticket._id,
      bookingId: booking._id,
      staffId: params.staffId,
      guestsAdmitted: 0,
      scanResult: 'ALREADY_USED',
      notes: 'All paid guests already checked in',
    });
    return {
      status_code: 'ALREADY_USED' as const,
      color: 'RED' as const,
      headline: 'TICKET ALREADY USED',
      message: `All ${paidQty} guest(s) for booking ${booking.bookingReference} have already entered.`,
      ticket_number: ticket.ticketNumber,
      booking_reference: booking.bookingReference,
      customer_name: customer?.fullName,
      paid_quantity: paidQty,
      admitted_total: alreadyAdmitted,
      remaining_guests: 0,
    };
  }

  if (params.mode === 'INSPECT') {
    return {
      status_code: 'VALID_READY' as const,
      color: 'GREEN' as const,
      headline: 'VALID TICKET - ENTRY APPROVED',
      message: `${remaining} of ${paidQty} guest(s) remaining for entry.`,
      ticket_number: ticket.ticketNumber,
      ticket_kind: ticket.ticketKind,
      booking_id: booking._id.toString(),
      booking_reference: booking.bookingReference,
      customer_name: customer?.fullName,
      customer_mobile: customer?.mobile,
      paid_quantity: paidQty,
      admitted_total: alreadyAdmitted,
      remaining_guests: remaining,
    };
  }

  if (params.admitCount > remaining) {
    return {
      status_code: 'EXCEEDS_REMAINING' as const,
      color: 'ORANGE' as const,
      headline: 'EXCEEDS REMAINING GUESTS',
      message: `Requested ${params.admitCount} guest(s), but only ${remaining} remaining.`,
      ticket_number: ticket.ticketNumber,
      booking_reference: booking.bookingReference,
      customer_name: customer?.fullName,
      paid_quantity: paidQty,
      admitted_total: alreadyAdmitted,
      remaining_guests: remaining,
    };
  }

  // Atomic conditional check-in preventing concurrent duplicate scans
  const now = new Date();
  const claimedTicketIds: string[] = [];

  // 1. Try claiming the scanned ticket itself first
  const primaryClaim = await Ticket.findOneAndUpdate(
    { _id: ticket._id, status: 'ACTIVE', admittedCount: 0 },
    { $set: { status: 'CHECKED_IN', admittedCount: 1, checkedInAt: now } },
    { new: true }
  );
  if (primaryClaim) {
    claimedTicketIds.push(primaryClaim._id.toString());
  }

  // 2. Claim any additional sibling ACTIVE tickets in the same booking up to admitCount
  while (claimedTicketIds.length < params.admitCount) {
    const siblingClaim = await Ticket.findOneAndUpdate(
      { bookingId: booking._id, status: 'ACTIVE', admittedCount: 0 },
      { $set: { status: 'CHECKED_IN', admittedCount: 1, checkedInAt: now } },
      { new: true, sort: { ticketNumber: 1 } }
    );
    if (!siblingClaim) break;
    claimedTicketIds.push(siblingClaim._id.toString());
  }

  // 3. If a concurrent scan raced and fewer tickets than requested remained, rollback cleanly
  if (claimedTicketIds.length < params.admitCount) {
    if (claimedTicketIds.length > 0) {
      await Ticket.updateMany(
        { _id: { $in: claimedTicketIds } },
        { $set: { status: 'ACTIVE', admittedCount: 0, checkedInAt: null } }
      );
    }

    await EntryLog.create({
      eventId: ticket.eventId,
      ticketId: ticket._id,
      bookingId: booking._id,
      staffId: params.staffId,
      guestsAdmitted: 0,
      scanResult: 'ALREADY_USED',
      notes: 'Concurrent duplicate scan rejected',
    });

    return {
      status_code: 'ALREADY_USED' as const,
      color: 'RED' as const,
      headline: 'TICKET ALREADY USED',
      message: 'This ticket or remaining group allowance was just checked in by another scanner.',
      ticket_number: ticket.ticketNumber,
      booking_reference: booking.bookingReference,
      customer_name: customer?.fullName,
      paid_quantity: paidQty,
      admitted_total: paidQty,
      remaining_guests: 0,
    };
  }

  const admitNow = claimedTicketIds.length;
  const newAdmittedTotal = alreadyAdmitted + admitNow;
  const newRemaining = Math.max(paidQty - newAdmittedTotal, 0);

  await EntryLog.create({
    eventId: ticket.eventId,
    ticketId: ticket._id,
    bookingId: booking._id,
    staffId: params.staffId,
    guestsAdmitted: admitNow,
    scanResult: 'APPROVED',
    notes: `Admitted ${admitNow} guest(s); total ${newAdmittedTotal}/${paidQty}`,
  });

  return {
    status_code: 'APPROVED' as const,
    color: 'GREEN' as const,
    headline: 'VALID TICKET - ENTRY APPROVED',
    message: `Admitted ${admitNow} guest(s). Remaining in booking: ${newRemaining}.`,
    ticket_number: ticket.ticketNumber,
    booking_reference: booking.bookingReference,
    customer_name: customer?.fullName,
    guests_admitted_now: admitNow,
    paid_quantity: paidQty,
    admitted_total: newAdmittedTotal,
    remaining_guests: newRemaining,
  };
}
