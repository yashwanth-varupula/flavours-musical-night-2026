import { Router } from 'express';
import { z } from 'zod';
import {
  confirmBookingController,
  createBooking,
  getPublicBooking,
  listBookings,
  rejectOrCancelBookingController,
  sendTicketEmailController,
} from '../controllers/bookingController.js';
import { authenticateStaff, requireRole } from '../middleware/auth.js';
import { bookingLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

router.post(
  '/',
  bookingLimiter,
  validateBody(
    z.object({
      event_id: z.string().min(1),
      full_name: z.string().trim().min(2),
      mobile: z.string().trim().min(10),
      email: z.string().email().nullable().optional().or(z.literal('')),
      quantity: z.number().int().min(1).max(50),
      payment_method: z.enum(['UPI', 'RAZORPAY', 'CASH']),
      transaction_reference: z.string().nullable().optional(),
      idempotency_key: z.string().nullable().optional(),
    })
  ),
  createBooking
);

router.get('/public', getPublicBooking);

router.post(
  '/send-email',
  bookingLimiter,
  validateBody(
    z.object({
      booking_reference: z.string().min(1),
      public_access_token: z.string().min(1),
      app_origin: z.string().optional(),
      recipient_email: z.string().email().optional(),
    })
  ),
  sendTicketEmailController
);

router.get('/', authenticateStaff, requireRole('SUPER_ADMIN', 'MANAGER'), listBookings);

router.post(
  '/:id/confirm',
  authenticateStaff,
  requireRole('SUPER_ADMIN', 'MANAGER'),
  validateBody(
    z.object({
      payment_method: z.enum(['UPI', 'RAZORPAY', 'CASH', 'CARD', 'BANK_TRANSFER']).nullable().optional(),
      transaction_reference: z.string().nullable().optional(),
    })
  ),
  confirmBookingController
);

router.post(
  '/:id/reject-or-cancel',
  authenticateStaff,
  requireRole('SUPER_ADMIN', 'MANAGER'),
  validateBody(
    z.object({
      action: z.enum(['REJECT_PAYMENT', 'CANCEL_BOOKING']),
      reason: z.string().nullable().optional(),
    })
  ),
  rejectOrCancelBookingController
);

export default router;
