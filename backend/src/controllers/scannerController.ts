import type { Request, Response, NextFunction } from 'express';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { EntryLog } from '../models/EntryLog.js';
import { Staff } from '../models/Staff.js';
import { Ticket } from '../models/Ticket.js';
import { User } from '../models/User.js';
import { verifyOrAdmitQr } from '../services/scannerService.js';

export async function verifyQrController(req: Request, res: Response, next: NextFunction) {
  try {
    const { qr_token, mode, admit_count } = req.body;
    const result = await verifyOrAdmitQr({
      qrToken: qr_token,
      mode: mode ?? 'INSPECT',
      admitCount: admit_count ?? 1,
      staffId: req.auth!.staffId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function listEntryLogs(_req: Request, res: Response, next: NextFunction) {
  try {
    const logs = await EntryLog.find().sort({ scannedAt: -1 }).limit(200).lean();

    const ticketIds = logs.map((l) => l.ticketId).filter(Boolean);
    const bookingIds = logs.map((l) => l.bookingId).filter(Boolean);
    const staffIds = logs.map((l) => l.staffId);

    const [tickets, bookings, staffRows] = await Promise.all([
      Ticket.find({ _id: { $in: ticketIds } }).lean(),
      Booking.find({ _id: { $in: bookingIds } }).lean(),
      Staff.find({ _id: { $in: staffIds } }).lean(),
    ]);

    const customerIds = bookings.map((b) => b.customerId);
    const userIds = staffRows.map((s) => s.userId);
    const [customers, users] = await Promise.all([
      Customer.find({ _id: { $in: customerIds } }).lean(),
      User.find({ _id: { $in: userIds } }).lean(),
    ]);

    const tMap = new Map(tickets.map((t) => [t._id.toString(), t]));
    const bMap = new Map(bookings.map((b) => [b._id.toString(), b]));
    const cMap = new Map(customers.map((c) => [c._id.toString(), c]));
    const sMap = new Map(staffRows.map((s) => [s._id.toString(), s]));
    const uMap = new Map(users.map((u) => [u._id.toString(), u]));

    res.json({
      logs: logs.map((l) => {
        const t = l.ticketId ? tMap.get(l.ticketId.toString()) : null;
        const b = l.bookingId ? bMap.get(l.bookingId.toString()) : null;
        const c = b ? cMap.get(b.customerId.toString()) : null;
        const s = sMap.get(l.staffId.toString());
        const u = s ? uMap.get(s.userId.toString()) : null;

        return {
          id: l._id.toString(),
          event_id: l.eventId.toString(),
          ticket_id: l.ticketId?.toString() ?? null,
          booking_id: l.bookingId?.toString() ?? null,
          staff_id: l.staffId.toString(),
          scanned_qr_token: l.scannedQrToken,
          guests_admitted: l.guestsAdmitted,
          scan_result: l.scanResult,
          notes: l.notes,
          scanned_at: l.scannedAt.toISOString(),
          ticket: t ? { ticket_number: t.ticketNumber, ticket_kind: t.ticketKind } : null,
          booking: b
            ? {
                booking_reference: b.bookingReference,
                customer: c ? { full_name: c.fullName, mobile: c.mobile } : null,
              }
            : null,
          staff: s
            ? {
                employee_code: s.employeeCode,
                profile: u ? { full_name: u.fullName } : null,
              }
            : null,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
}
