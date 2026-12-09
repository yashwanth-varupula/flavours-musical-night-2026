import type { Request, Response, NextFunction } from 'express';
import { AuditLog } from '../models/AuditLog.js';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Event } from '../models/Event.js';
import { Payment } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';
import { getEventCapacitySnapshot } from '../services/capacityService.js';

export async function getDashboardStats(req: Request, res: Response, next: NextFunction) {
  try {
    const eventId = req.query.event_id
      ? String(req.query.event_id)
      : (await Event.findOne({ slug: 'flavours-musical-night-2026' }).select('_id').lean())?._id?.toString();

    if (!eventId) {
      res.json({
        stats: {
          physical_printed_tickets: 0,
          physical_total_inventory: 0,
          physical_available: 0,
          physical_sold: 0,
          physical_damaged: 0,
          physical_cancelled: 0,
          physical_handed_over: 0,
          digital_allocation: 250,
          digital_sold: 0,
          overall_capacity: null,
          total_tickets_sold: 0,
          total_bookings: 0,
          confirmed_bookings: 0,
          pending_payments: 0,
          cancelled_bookings: 0,
          total_revenue_inr: 0,
          guests_checked_in: 0,
        },
      });
      return;
    }

    const evDoc = await Event.findById(eventId).select('_id digitalTicketCapacity overallCapacity').lean();

    const [
      physicalTickets,
      digitalSold,
      totalTicketsSold,
      admittedAgg,
      bookings,
      paidPaymentsAgg,
    ] = await Promise.all([
      Ticket.find({
        eventId,
        ticketKind: 'PHYSICAL',
        inventoryStatus: { $ne: 'ARCHIVED' },
      })
        .select('inventoryStatus printedCount handedOver')
        .lean(),
      Ticket.countDocuments({
        eventId,
        ticketKind: 'DIGITAL',
        status: { $in: ['ACTIVE', 'CHECKED_IN'] },
      }),
      Ticket.countDocuments({
        eventId,
        inventoryStatus: { $ne: 'ARCHIVED' },
        status: { $in: ['ACTIVE', 'CHECKED_IN'] },
      }),
      Ticket.aggregate<{ total: number }>([
        { $match: { eventId: evDoc?._id } },
        { $group: { _id: null, total: { $sum: '$admittedCount' } } },
      ]),
      Booking.find({ eventId }).select('_id status paymentStatus').lean(),
      Payment.aggregate<{ total: number }>([
        { $match: { status: 'PAID' } },
        { $group: { _id: null, total: { $sum: '$amountInr' } } },
      ]),
    ]);

    res.json({
      stats: {
        physical_printed_tickets: physicalTickets.filter((t) => t.printedCount > 0).length,
        physical_total_inventory: physicalTickets.length,
        physical_available: physicalTickets.filter((t) => t.inventoryStatus === 'AVAILABLE').length,
        physical_sold: physicalTickets.filter((t) => t.inventoryStatus === 'SOLD').length,
        physical_damaged: physicalTickets.filter((t) => t.inventoryStatus === 'DAMAGED').length,
        physical_cancelled: physicalTickets.filter((t) => t.inventoryStatus === 'CANCELLED').length,
        physical_handed_over: physicalTickets.filter(
          (t) => t.inventoryStatus === 'SOLD' && Boolean(t.handedOver)
        ).length,
        digital_allocation: evDoc?.digitalTicketCapacity ?? 250,
        digital_sold: digitalSold,
        overall_capacity: evDoc?.overallCapacity ?? null,
        total_tickets_sold: totalTicketsSold,
        total_bookings: bookings.length,
        confirmed_bookings: bookings.filter((b) => b.status === 'CONFIRMED').length,
        pending_payments: bookings.filter(
          (b) => b.paymentStatus === 'PENDING' && b.status !== 'CANCELLED' && b.status !== 'EXPIRED'
        ).length,
        cancelled_bookings: bookings.filter((b) => b.status === 'CANCELLED').length,
        total_revenue_inr: paidPaymentsAgg[0]?.total ?? 0,
        guests_checked_in: admittedAgg[0]?.total ?? 0,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getReportsBundle(_req: Request, res: Response, next: NextFunction) {
  try {
    const [bookings, tickets, customers, payments] = await Promise.all([
      Booking.find().sort({ createdAt: -1 }).lean(),
      Ticket.find({ inventoryStatus: { $ne: 'ARCHIVED' } }).sort({ ticketNumber: 1 }).lean(),
      Customer.find().sort({ createdAt: -1 }).lean(),
      Payment.find().sort({ createdAt: -1 }).lean(),
    ]);

    const cMap = new Map(customers.map((c) => [c._id.toString(), c]));
    const pMap = new Map<string, typeof payments>();
    for (const p of payments) {
      const k = p.bookingId.toString();
      pMap.set(k, [...(pMap.get(k) ?? []), p]);
    }

    res.json({
      bookings: bookings.map((b) => {
        const c = cMap.get(b.customerId.toString());
        const ps = pMap.get(b._id.toString()) ?? [];
        return {
          id: b._id.toString(),
          booking_reference: b.bookingReference,
          source: b.source,
          ticket_type: b.ticketType,
          quantity: b.quantity,
          total_amount_inr: b.totalAmountInr,
          status: b.status,
          payment_status: b.paymentStatus,
          confirmed_at: b.confirmedAt ? b.confirmedAt.toISOString() : null,
          created_at: b.createdAt.toISOString(),
          customer: c ? { full_name: c.fullName, mobile: c.mobile } : undefined,
          payments: ps.map((p) => ({ payment_method: p.paymentMethod })),
        };
      }),
      tickets: tickets.map((t) => ({
        id: t._id.toString(),
        ticket_number: t.ticketNumber,
        ticket_kind: t.ticketKind,
        status: t.status,
        admitted_count: t.admittedCount,
        handed_over: Boolean(t.handedOver),
        checked_in_at: t.checkedInAt ? t.checkedInAt.toISOString() : null,
      })),
      customers: customers.map((c) => ({
        id: c._id.toString(),
        full_name: c.fullName,
        mobile: c.mobile,
        email: c.email,
        created_at: c.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function getReconciliationReport(req: Request, res: Response, next: NextFunction) {
  try {
    const eventId = req.query.event_id
      ? String(req.query.event_id)
      : (await Event.findOne({ slug: 'flavours-musical-night-2026' }).select('_id').lean())?._id?.toString();

    if (!eventId) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }

    const [capacity, bookings, tickets, payments, auditLogs] = await Promise.all([
      getEventCapacitySnapshot(eventId),
      Booking.find({ eventId }).lean(),
      Ticket.find({ eventId, inventoryStatus: { $ne: 'ARCHIVED' } }).lean(),
      Payment.find().lean(),
      AuditLog.find().sort({ createdAt: -1 }).limit(50).lean(),
    ]);

    const bookingMap = new Map(bookings.map((b) => [b._id.toString(), b]));
    const ticketsByBooking = new Map<string, typeof tickets>();
    for (const t of tickets) {
      if (!t.bookingId) continue;
      const k = t.bookingId.toString();
      ticketsByBooking.set(k, [...(ticketsByBooking.get(k) ?? []), t]);
    }

    const paymentBreakdown: Record<
      string,
      { method: string; paid_count: number; paid_inr: number; pending_count: number; pending_inr: number }
    > = {};

    for (const p of payments) {
      if (!bookingMap.has(p.bookingId.toString())) continue;
      const key = p.paymentMethod;
      if (!paymentBreakdown[key]) {
        paymentBreakdown[key] = {
          method: key,
          paid_count: 0,
          paid_inr: 0,
          pending_count: 0,
          pending_inr: 0,
        };
      }
      if (p.status === 'PAID') {
        paymentBreakdown[key].paid_count += 1;
        paymentBreakdown[key].paid_inr += p.amountInr;
      } else if (p.status === 'PENDING') {
        paymentBreakdown[key].pending_count += 1;
        paymentBreakdown[key].pending_inr += p.amountInr;
      }
    }

    const paidBookingsWithoutTickets = bookings
      .filter((b) => {
        if (b.paymentStatus !== 'PAID' || b.status !== 'CONFIRMED') return false;
        const ts = (ticketsByBooking.get(b._id.toString()) ?? []).filter(
          (t) => t.status === 'ACTIVE' || t.status === 'CHECKED_IN'
        );
        return ts.length !== b.quantity;
      })
      .map((b) => ({
        booking_reference: b.bookingReference,
        expected: b.quantity,
        actual: (ticketsByBooking.get(b._id.toString()) ?? []).length,
      }));

    const activeTicketsWithoutPaidBooking = tickets
      .filter((t) => {
        if (t.status !== 'ACTIVE' && t.status !== 'CHECKED_IN') return false;
        const b = t.bookingId ? bookingMap.get(t.bookingId.toString()) : null;
        return !b || b.paymentStatus !== 'PAID' || b.status !== 'CONFIRMED';
      })
      .map((t) => t.ticketNumber);

    const awaitingHandover = bookings
      .filter((b) => {
        if (b.ticketType !== 'PHYSICAL' || b.paymentStatus !== 'PAID' || b.status !== 'CONFIRMED') {
          return false;
        }
        const ts = ticketsByBooking.get(b._id.toString()) ?? [];
        return ts.some((t) => (t.status === 'ACTIVE' || t.status === 'CHECKED_IN') && !t.handedOver);
      })
      .map((b) => b.bookingReference);

    const uniqueTicketNumbers = new Set(tickets.map((t) => t.ticketNumber)).size;
    const uniqueQrTokens = new Set(tickets.map((t) => t.qrToken)).size;

    const totalPaidInr = Object.values(paymentBreakdown).reduce((s, r) => s + r.paid_inr, 0);

    res.json({
      reconciliation: {
        capacity,
        total_paid_inr: totalPaidInr,
        payment_breakdown: Object.values(paymentBreakdown),
        integrity: {
          paid_bookings_without_matching_tickets: paidBookingsWithoutTickets,
          active_tickets_without_paid_booking: activeTicketsWithoutPaidBooking,
          duplicate_ticket_numbers: tickets.length - uniqueTicketNumbers,
          duplicate_qr_tokens: tickets.length - uniqueQrTokens,
          paid_physical_awaiting_handover: awaitingHandover,
        },
        recent_audit_logs: auditLogs.map((l) => ({
          id: l._id.toString(),
          action: l.action,
          entity_type: l.entityType,
          entity_id: l.entityId,
          metadata: l.metadata,
          created_at: l.createdAt.toISOString(),
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}
