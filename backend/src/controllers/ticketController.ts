import type { Request, Response, NextFunction } from 'express';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Event } from '../models/Event.js';
import { Payment } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';
import { getPublicTicketByQrToken } from '../services/bookingService.js';
import { getEventCapacitySnapshot } from '../services/capacityService.js';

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
    const [tickets, event] = await Promise.all([
      Ticket.find({ ticketKind: 'DIGITAL' }).sort({ createdAt: -1 }).lean(),
      Event.findOne({ slug: 'flavours-musical-night-2026' }).select('_id').lean(),
    ]);

    const customerIds = tickets.map((t) => t.customerId).filter(Boolean);
    const bookingIds = tickets.map((t) => t.bookingId).filter(Boolean);

    const [customers, bookings, payments, capacity] = await Promise.all([
      Customer.find({ _id: { $in: customerIds } }).lean(),
      Booking.find({ _id: { $in: bookingIds } }).lean(),
      Payment.find({ bookingId: { $in: bookingIds }, status: 'PAID' }).lean(),
      event ? getEventCapacitySnapshot(event._id.toString()) : null,
    ]);

    const cMap = new Map(customers.map((c) => [c._id.toString(), c]));
    const bMap = new Map(bookings.map((b) => [b._id.toString(), b]));
    const pMap = new Map(payments.map((p) => [p.bookingId.toString(), p]));

    res.json({
      allocation: capacity
        ? {
            digital_allocation: capacity.digital_allocation,
            digital_sequence_used: capacity.digital_sequence_used,
            digital_active: capacity.digital_active,
            digital_checked_in: capacity.digital_checked_in,
            digital_cancelled: capacity.digital_cancelled,
            digital_pending_qty: capacity.digital_pending_qty,
            digital_remaining_bookable: capacity.digital_remaining_bookable,
          }
        : null,
      tickets: tickets.map((t) => {
        const c = t.customerId ? cMap.get(t.customerId.toString()) : null;
        const b = t.bookingId ? bMap.get(t.bookingId.toString()) : null;
        const p = t.bookingId ? pMap.get(t.bookingId.toString()) : null;
        return {
          id: t._id.toString(),
          ticket_number: t.ticketNumber,
          qr_token: t.qrToken,
          guest_name: t.guestName ?? c?.fullName ?? null,
          unit_price_inr: t.unitPriceInr,
          status: t.status,
          admitted_count: t.admittedCount,
          issued_at: t.issuedAt ? t.issuedAt.toISOString() : null,
          checked_in_at: t.checkedInAt ? t.checkedInAt.toISOString() : null,
          customer: c ? { full_name: c.fullName, mobile: c.mobile, email: c.email } : null,
          booking: b
            ? {
                booking_reference: b.bookingReference,
                source: b.source,
                payment_status: b.paymentStatus,
              }
            : null,
          payment: p
            ? {
                payment_method: p.paymentMethod,
                payment_sub_method: p.paymentSubMethod ?? null,
                receipt_number: p.receiptNumber ?? null,
                razorpay_payment_id: p.razorpayPaymentId ?? null,
              }
            : null,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
}

export async function searchTicketTracking(req: Request, res: Response, next: NextFunction) {
  try {
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const kindFilter = String(req.query.kind ?? 'ALL').toUpperCase();
    const statusFilter = String(req.query.status ?? 'ALL').toUpperCase();

    const ticketQuery: Record<string, unknown> = {
      inventoryStatus: { $ne: 'ARCHIVED' },
    };
    if (kindFilter === 'PHYSICAL' || kindFilter === 'DIGITAL') {
      ticketQuery.ticketKind = kindFilter;
    }

    const tickets = await Ticket.find(ticketQuery)
      .sort({ ticketKind: 1, serialNumber: 1, createdAt: -1 })
      .lean();

    const customerIds = tickets.map((t) => t.customerId).filter(Boolean);
    const bookingIds = tickets.map((t) => t.bookingId).filter(Boolean);

    const [customers, bookings, payments] = await Promise.all([
      Customer.find({ _id: { $in: customerIds } }).lean(),
      Booking.find({ _id: { $in: bookingIds } }).lean(),
      Payment.find({ bookingId: { $in: bookingIds } }).sort({ createdAt: -1 }).lean(),
    ]);

    const cMap = new Map(customers.map((c) => [c._id.toString(), c]));
    const bMap = new Map(bookings.map((b) => [b._id.toString(), b]));
    const pMap = new Map<string, (typeof payments)[number]>();
    for (const p of payments) {
      const key = p.bookingId.toString();
      if (!pMap.has(key)) pMap.set(key, p);
    }

    const rows = tickets
      .map((t) => {
        const c = t.customerId ? cMap.get(t.customerId.toString()) : null;
        const b = t.bookingId ? bMap.get(t.bookingId.toString()) : null;
        const p = t.bookingId ? pMap.get(t.bookingId.toString()) : null;

        return {
          id: t._id.toString(),
          ticket_number: t.ticketNumber,
          ticket_kind: t.ticketKind,
          qr_token: t.qrToken,
          unit_price_inr: t.unitPriceInr,
          status: t.status,
          inventory_status: t.inventoryStatus ?? null,
          admitted_count: t.admittedCount,
          handed_over: Boolean(t.handedOver),
          handed_over_at: t.handedOverAt ? t.handedOverAt.toISOString() : null,
          printed_count: t.printedCount ?? 0,
          issued_at: t.issuedAt ? t.issuedAt.toISOString() : null,
          checked_in_at: t.checkedInAt ? t.checkedInAt.toISOString() : null,
          booking_id: b?._id.toString() ?? null,
          booking_reference: b?.bookingReference ?? null,
          booking_source: b?.source ?? null,
          booking_status: b?.status ?? null,
          payment_status: b?.paymentStatus ?? null,
          payment_method: p?.paymentMethod ?? null,
          receipt_number: p?.receiptNumber ?? null,
          razorpay_payment_id: p?.razorpayPaymentId ?? null,
          customer_name: c?.fullName ?? null,
          guest_name: t.guestName ?? c?.fullName ?? null,
          customer_mobile: c?.mobile ?? null,
          customer_email: c?.email ?? null,
        };
      })
      .filter((r) => {
        if (statusFilter !== 'ALL' && r.status !== statusFilter && r.inventory_status !== statusFilter) {
          return false;
        }
        if (!q) return true;
        return (
          r.ticket_number.toLowerCase().includes(q) ||
          (r.booking_reference ?? '').toLowerCase().includes(q) ||
          (r.customer_name ?? '').toLowerCase().includes(q) ||
          (r.customer_mobile ?? '').toLowerCase().includes(q) ||
          (r.receipt_number ?? '').toLowerCase().includes(q) ||
          (r.razorpay_payment_id ?? '').toLowerCase().includes(q) ||
          r.qr_token.toLowerCase().startsWith(q)
        );
      });

    res.json({ tickets: rows });
  } catch (err) {
    next(err);
  }
}
