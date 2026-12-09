import { Router } from 'express';
import { z } from 'zod';
import {
  confirmBookingController,
  createBooking,
  createDeskBookingController,
  downloadBookingTicketsPdfController,
  getPublicBooking,
  handoverBookingController,
  listBookings,
  rejectOrCancelBookingController,
  resendBookingEmailController,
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
      email: z.string().trim().email('Please enter a valid email address.'),
      quantity: z.number().int().min(1).max(50),
      guest_names: z.array(z.string().trim().min(2)).min(1).max(50).optional(),
      payment_method: z.enum(['UPI', 'RAZORPAY', 'CASH', 'PAY_AT_RESTAURANT']),
      preferred_sub_method: z.enum(['upi', 'card', 'netbanking']).nullable().optional(),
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
  '/desk',
  authenticateStaff,
  requireRole('SUPER_ADMIN', 'MANAGER'),
  validateBody(
    z.object({
      event_id: z.string().min(1),
      source: z.enum(['PHONE', 'WALK_IN']),
      full_name: z.string().trim().min(2),
      mobile: z.string().trim().min(10),
      email: z.string().email().nullable().optional().or(z.literal('')),
      quantity: z.number().int().min(1).max(50),
      guest_names: z.array(z.string().trim().min(2)).min(1).max(50).optional(),
      collect_payment_now: z.boolean(),
      payment_method: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER']).optional(),
      transaction_reference: z.string().nullable().optional(),
      ticket_codes: z.array(z.string().min(1)).optional(),
      mark_handed_over: z.boolean().optional(),
      notes: z.string().nullable().optional(),
    })
  ),
  createDeskBookingController
);

router.post(
  '/:id/confirm',
  authenticateStaff,
  requireRole('SUPER_ADMIN', 'MANAGER'),
  validateBody(
    z.object({
      payment_method: z
        .enum(['UPI', 'RAZORPAY', 'CASH', 'CARD', 'BANK_TRANSFER', 'PAY_AT_RESTAURANT'])
        .nullable()
        .optional(),
      transaction_reference: z.string().nullable().optional(),
      ticket_codes: z.array(z.string().min(1)).optional(),
      mark_handed_over: z.boolean().optional(),
      handed_over_notes: z.string().nullable().optional(),
    })
  ),
  confirmBookingController
);

router.post(
  '/:id/handover',
  authenticateStaff,
  requireRole('SUPER_ADMIN', 'MANAGER'),
  validateBody(
    z.object({
      ticket_ids: z.array(z.string().min(1)).optional(),
      notes: z.string().nullable().optional(),
    })
  ),
  handoverBookingController
);

router.post(
  '/:id/resend-email',
  authenticateStaff,
  requireRole('SUPER_ADMIN', 'MANAGER'),
  validateBody(
    z.object({
      recipient_email: z.string().trim().email().optional(),
      app_origin: z.string().optional(),
    })
  ),
  resendBookingEmailController
);

router.get(
  '/:id/tickets-pdf',
  authenticateStaff,
  requireRole('SUPER_ADMIN', 'MANAGER'),
  downloadBookingTicketsPdfController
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
