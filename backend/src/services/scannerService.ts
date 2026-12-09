import { HttpError } from '../middleware/errorHandler.js';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { EntryLog } from '../models/EntryLog.js';
import { Event } from '../models/Event.js';
import { Ticket } from '../models/Ticket.js';

function normalizeQrTokenInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  const match = trimmed.match(/\/ticket\/([a-zA-Z0-9_-]+)/);
  if (match?.[1]) {
    return decodeURIComponent(match[1]);
  }
  return trimmed;
}

export async function verifyOrAdmitQr(params: {
  qrToken: string;
  mode: 'INSPECT' | 'ADMIT';
  admitCount: number;
  staffId: string;
}) {
  const token = normalizeQrTokenInput(params.qrToken);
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

  const guestName = ticket.guestName?.trim() || customer?.fullName || 'Guest';

  // Independent per-ticket validation: one scan strictly validates ONLY this ticket (never sibling tickets)
  if (ticket.status === 'CHECKED_IN' || ticket.admittedCount >= 1) {
    await EntryLog.create({
      eventId: ticket.eventId,
      ticketId: ticket._id,
      bookingId: booking._id,
      staffId: params.staffId,
      guestsAdmitted: 0,
      scanResult: 'ALREADY_USED',
      notes: `Ticket ${ticket.ticketNumber} (${guestName}) already checked in`,
    });
    return {
      status_code: 'ALREADY_USED' as const,
      color: 'RED' as const,
      headline: 'TICKET ALREADY USED',
      message: `Ticket ${ticket.ticketNumber} for ${guestName} (${booking.bookingReference}) has already been checked in.`,
      ticket_number: ticket.ticketNumber,
      ticket_kind: ticket.ticketKind,
      booking_id: booking._id.toString(),
      booking_reference: booking.bookingReference,
      customer_name: guestName,
      guest_name: guestName,
      booking_quantity: booking.quantity,
      paid_quantity: 1,
      admitted_total: 1,
      remaining_guests: 0,
    };
  }

  if (params.mode === 'INSPECT') {
    return {
      status_code: 'VALID_READY' as const,
      color: 'GREEN' as const,
      headline: 'VALID TICKET - ENTRY APPROVED',
      message: `Valid pass for ${guestName} (${ticket.ticketNumber}). Ready for individual check-in.`,
      ticket_number: ticket.ticketNumber,
      ticket_kind: ticket.ticketKind,
      booking_id: booking._id.toString(),
      booking_reference: booking.bookingReference,
      customer_name: guestName,
      guest_name: guestName,
      customer_mobile: customer?.mobile,
      booking_quantity: booking.quantity,
      paid_quantity: 1,
      admitted_total: 0,
      remaining_guests: 1,
    };
  }

  if (params.admitCount > 1) {
    return {
      status_code: 'EXCEEDS_REMAINING' as const,
      color: 'ORANGE' as const,
      headline: 'INDIVIDUAL TICKET SCAN REQUIRED',
      message: `Ticket ${ticket.ticketNumber} admits 1 guest (${guestName}) only. Scan each guest's QR code separately.`,
      ticket_number: ticket.ticketNumber,
      booking_reference: booking.bookingReference,
      customer_name: guestName,
      guest_name: guestName,
      booking_quantity: booking.quantity,
      paid_quantity: 1,
      admitted_total: 0,
      remaining_guests: 1,
    };
  }

  // Atomic conditional check-in strictly for this single ticket (never modifies sibling tickets)
  const now = new Date();
  const claimed = await Ticket.findOneAndUpdate(
    { _id: ticket._id, status: 'ACTIVE', admittedCount: 0 },
    { $set: { status: 'CHECKED_IN', admittedCount: 1, checkedInAt: now } },
    { new: true }
  );

  if (!claimed) {
    await EntryLog.create({
      eventId: ticket.eventId,
      ticketId: ticket._id,
      bookingId: booking._id,
      staffId: params.staffId,
      guestsAdmitted: 0,
      scanResult: 'ALREADY_USED',
      notes: `Concurrent duplicate scan rejected for ${ticket.ticketNumber}`,
    });

    return {
      status_code: 'ALREADY_USED' as const,
      color: 'RED' as const,
      headline: 'TICKET ALREADY USED',
      message: `Ticket ${ticket.ticketNumber} (${guestName}) was just checked in by another scanner.`,
      ticket_number: ticket.ticketNumber,
      booking_reference: booking.bookingReference,
      customer_name: guestName,
      guest_name: guestName,
      booking_quantity: booking.quantity,
      paid_quantity: 1,
      admitted_total: 1,
      remaining_guests: 0,
    };
  }

  await EntryLog.create({
    eventId: ticket.eventId,
    ticketId: ticket._id,
    bookingId: booking._id,
    staffId: params.staffId,
    guestsAdmitted: 1,
    scanResult: 'APPROVED',
    notes: `Admitted ${guestName} (${ticket.ticketNumber})`,
  });

  return {
    status_code: 'APPROVED' as const,
    color: 'GREEN' as const,
    headline: 'VALID TICKET - ENTRY APPROVED',
    message: `Admitted ${guestName} (${ticket.ticketNumber}).`,
    ticket_number: ticket.ticketNumber,
    ticket_kind: ticket.ticketKind,
    booking_id: booking._id.toString(),
    booking_reference: booking.bookingReference,
    customer_name: guestName,
    guest_name: guestName,
    booking_quantity: booking.quantity,
    guests_admitted_now: 1,
    paid_quantity: 1,
    admitted_total: 1,
    remaining_guests: 0,
  };
}
