import type { Request, Response, NextFunction } from 'express';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Event } from '../models/Event.js';
import { Payment } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';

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
          digital_sold: 0,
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

    const [
      physicalTickets,
      digitalSold,
      totalTicketsSold,
      admittedAgg,
      bookings,
      paidPaymentsAgg,
    ] = await Promise.all([
      Ticket.find({ eventId, ticketKind: 'PHYSICAL' }).select('inventoryStatus printedCount').lean(),
      Ticket.countDocuments({
        eventId,
        ticketKind: 'DIGITAL',
        status: { $in: ['ACTIVE', 'CHECKED_IN'] },
      }),
      Ticket.countDocuments({
        eventId,
        status: { $in: ['ACTIVE', 'CHECKED_IN'] },
      }),
      Ticket.aggregate<{ total: number }>([
        { $match: { eventId: (await Event.findById(eventId).select('_id').lean())?._id } },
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
        digital_sold: digitalSold,
        total_tickets_sold: totalTicketsSold,
        total_bookings: bookings.length,
        confirmed_bookings: bookings.filter((b) => b.status === 'CONFIRMED').length,
        pending_payments: bookings.filter(
          (b) => b.paymentStatus === 'PENDING' && b.status !== 'CANCELLED'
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
      Ticket.find().sort({ ticketNumber: 1 }).lean(),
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
