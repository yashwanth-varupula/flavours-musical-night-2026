import type { Request, Response, NextFunction } from 'express';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Ticket } from '../models/Ticket.js';
import {
  assignPhysicalTickets,
  generatePhysicalTickets,
  markPhysicalDamaged,
  recordPhysicalPrints,
  reissueCancelledPhysicalTicket,
} from '../services/inventoryService.js';

export async function listPhysicalInventory(_req: Request, res: Response, next: NextFunction) {
  try {
    const [tickets, archivedCount] = await Promise.all([
      Ticket.find({
        ticketKind: 'PHYSICAL',
        inventoryStatus: { $ne: 'ARCHIVED' },
      })
        .sort({ serialNumber: 1, ticketNumber: 1 })
        .lean(),
      Ticket.countDocuments({ ticketKind: 'PHYSICAL', inventoryStatus: 'ARCHIVED' }),
    ]);
    const customerIds = tickets.map((t) => t.customerId).filter(Boolean);
    const bookingIds = tickets.map((t) => t.bookingId).filter(Boolean);

    const [customers, bookings] = await Promise.all([
      Customer.find({ _id: { $in: customerIds } }).lean(),
      Booking.find({ _id: { $in: bookingIds } }).lean(),
    ]);

    const cMap = new Map(customers.map((c) => [c._id.toString(), c]));
    const bMap = new Map(bookings.map((b) => [b._id.toString(), b]));

    res.json({
      archived_legacy_count: archivedCount,
      items: tickets.map((t) => {
        const c = t.customerId ? cMap.get(t.customerId.toString()) : null;
        const b = t.bookingId ? bMap.get(t.bookingId.toString()) : null;
        return {
          id: t._id.toString(),
          event_id: t.eventId.toString(),
          ticket_id: t._id.toString(),
          serial_number: t.serialNumber,
          ticket_code: t.ticketNumber,
          status: t.inventoryStatus ?? 'AVAILABLE',
          printed_count: t.printedCount,
          last_printed_at: t.lastPrintedAt ? t.lastPrintedAt.toISOString() : null,
          assigned_customer_id: t.customerId?.toString() ?? null,
          assigned_booking_id: t.bookingId?.toString() ?? null,
          sold_at: t.soldAt ? t.soldAt.toISOString() : null,
          handed_over: Boolean(t.handedOver),
          handed_over_at: t.handedOverAt ? t.handedOverAt.toISOString() : null,
          handed_over_notes: t.handedOverNotes ?? null,
          damaged_reason: t.damagedReason,
          cancelled_reason: t.cancelledReason,
          reissue_count: t.reissueCount,
          last_reissued_at: t.lastReissuedAt ? t.lastReissuedAt.toISOString() : null,
          is_legacy: Boolean(t.isLegacy),
          ticket: {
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
            admitted_count: t.admittedCount,
            issued_at: t.issuedAt ? t.issuedAt.toISOString() : null,
            checked_in_at: t.checkedInAt ? t.checkedInAt.toISOString() : null,
            created_at: t.createdAt.toISOString(),
          },
          customer: c
            ? {
                id: c._id.toString(),
                full_name: c.fullName,
                mobile: c.mobile,
                email: c.email,
                notes: c.notes,
                created_at: c.createdAt.toISOString(),
              }
            : null,
          booking: b
            ? {
                id: b._id.toString(),
                booking_reference: b.bookingReference,
                payment_status: b.paymentStatus,
              }
            : null,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
}

export async function generatePhysicalInventoryController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const result = await generatePhysicalTickets(
      req.body.event_id,
      req.auth!.staffId,
      req.auth!.userId
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function recordPhysicalPrintsController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const updated = await recordPhysicalPrints(
      req.body.ticket_codes,
      req.auth!.staffId,
      req.auth!.userId
    );
    res.json({ updated });
  } catch (err) {
    next(err);
  }
}

export async function assignPhysicalTicketsController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const body = req.body;
    const result = await assignPhysicalTickets({
      eventId: body.event_id,
      ticketCodes: body.ticket_codes,
      fullName: body.full_name,
      mobile: body.mobile,
      email: body.email ?? null,
      guestNames: body.guest_names ?? null,
      paymentMethod: body.payment_method,
      transactionReference: body.transaction_reference ?? null,
      markPaid: body.mark_paid,
      markHandedOver: Boolean(body.mark_handed_over),
      staffId: req.auth!.staffId,
      userId: req.auth!.userId,
    });
    res.status(201).json({
      booking_id: result.bookingId,
      booking_reference: result.bookingReference,
      public_access_token: result.publicAccessToken,
      assigned_count: result.assignedCount,
      receipt_number: result.receiptNumber ?? null,
    });
  } catch (err) {
    next(err);
  }
}

export async function markPhysicalDamagedController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const result = await markPhysicalDamaged(
      req.body.ticket_code,
      req.body.reason ?? null,
      req.auth!.staffId,
      req.auth!.userId
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function reissueCancelledPhysicalController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const result = await reissueCancelledPhysicalTicket(
      req.body.ticket_code,
      req.auth!.staffId,
      req.auth!.userId
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
}
