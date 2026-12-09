import { Router } from 'express';
import { z } from 'zod';
import {
  createRazorpayOrder,
  failOrCancelRazorpayPayment,
  getPublicPaymentStatus,
  listPayments,
  razorpayWebhook,
  verifyRazorpayPayment,
} from '../controllers/paymentController.js';
import { authenticateStaff, requireRole } from '../middleware/auth.js';
import { paymentLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

router.post(
  '/razorpay/create-order',
  paymentLimiter,
  validateBody(
    z.object({
      booking_reference: z.string().min(1),
      public_access_token: z.string().min(1),
      preferred_method: z.enum(['upi', 'card', 'netbanking']).nullable().optional(),
    })
  ),
  createRazorpayOrder
);

router.post(
  '/razorpay/verify',
  paymentLimiter,
  validateBody(
    z.object({
      booking_reference: z.string().min(1),
      public_access_token: z.string().min(1),
      razorpay_order_id: z.string().min(1),
      razorpay_payment_id: z.string().min(1),
      razorpay_signature: z.string().min(1),
    })
  ),
  verifyRazorpayPayment
);

router.post(
  '/razorpay/outcome',
  paymentLimiter,
  validateBody(
    z.object({
      booking_reference: z.string().min(1),
      public_access_token: z.string().min(1),
      outcome: z.enum(['FAILED', 'CANCELLED']),
      razorpay_order_id: z.string().nullable().optional(),
      error_code: z.string().nullable().optional(),
      error_description: z.string().nullable().optional(),
    })
  ),
  failOrCancelRazorpayPayment
);

router.get('/razorpay/status', paymentLimiter, getPublicPaymentStatus);

router.post('/razorpay/webhook', razorpayWebhook);

router.get('/', authenticateStaff, requireRole('SUPER_ADMIN', 'MANAGER'), listPayments);

export default router;
