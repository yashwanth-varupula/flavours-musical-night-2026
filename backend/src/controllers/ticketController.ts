import type { Request, Response, NextFunction } from 'express';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Ticket } from '../models/Ticket.js';
import { getPublicTicketByQrToken } from '../services/bookingService.js';

export async function getPublicTicket(req: Request, res: Response, next: NextFunction) {
  try {
    const qrToken = String(req.params.qrToken);
    const ticket = await getPublicTicketByQrToken(qrToken);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    res.json({ ticket });
  } catch (err) {
    next(err);
  }
}

export async function listDigitalTickets(_req: Request, res: Response, next: NextFunction) {
  try {
    const tickets = await Ticket.find({ ticketKind: 'DIGITAL' }).sort({ createdAt: -1 }).lean();
    const customerIds = tickets.map((t) => t.customerId).filter(Boolean);
    const bookingIds = tickets.map((t) => t.bookingId).filter(Boolean);

    const [customers, bookings] = await Promise.all([
      Customer.find({ _id: { $in: customerIds } }).lean(),
      Booking.find({ _id: { $in: bookingIds } }).lean(),
    ]);

    const cMap = new Map(customers.map((c) => [c._id.toString(), c]));
    const bMap = new Map(bookings.map((b) => [b._id.toString(), b]));

    res.json({
      tickets: tickets.map((t) => {
        const c = t.customerId ? cMap.get(t.customerId.toString()) : null;
        const b = t.bookingId ? bMap.get(t.bookingId.toString()) : null;
        return {
          id: t._id.toString(),
          ticket_number: t.ticketNumber,
          qr_token: t.qrToken,
          unit_price_inr: t.unitPriceInr,
          status: t.status,
          admitted_count: t.admittedCount,
          issued_at: t.issuedAt ? t.issuedAt.toISOString() : null,
          checked_in_at: t.checkedInAt ? t.checkedInAt.toISOString() : null,
          customer: c ? { full_name: c.fullName, mobile: c.mobile } : null,
          booking: b ? { booking_reference: b.bookingReference } : null,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
}
