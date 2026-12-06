import type { Request, Response, NextFunction } from 'express';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';

export async function listCustomers(_req: Request, res: Response, next: NextFunction) {
  try {
    const customers = await Customer.find().sort({ createdAt: -1 }).lean();
    const customerIds = customers.map((c) => c._id);
    const bookings = await Booking.find({ customerId: { $in: customerIds } }).lean();

    const bMap = new Map<string, typeof bookings>();
    for (const b of bookings) {
      const k = b.customerId.toString();
      bMap.set(k, [...(bMap.get(k) ?? []), b]);
    }

    res.json({
      customers: customers.map((c) => ({
        id: c._id.toString(),
        full_name: c.fullName,
        mobile: c.mobile,
        email: c.email,
        created_at: c.createdAt.toISOString(),
        bookings: (bMap.get(c._id.toString()) ?? []).map((b) => ({
          id: b._id.toString(),
          booking_reference: b.bookingReference,
          quantity: b.quantity,
          total_amount_inr: b.totalAmountInr,
          payment_status: b.paymentStatus,
          status: b.status,
        })),
      })),
    });
  } catch (err) {
    next(err);
  }
}
