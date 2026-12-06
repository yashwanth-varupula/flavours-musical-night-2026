import { Router } from 'express';
import { z } from 'zod';
import {
  createRazorpayOrder,
  listPayments,
  razorpayWebhook,
  verifyRazorpayPayment,
} from '../controllers/paymentController.js';
import { authenticateStaff, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

router.post(
  '/razorpay/create-order',
  validateBody(
    z.object({
      booking_reference: z.string().min(1),
      public_access_token: z.string().min(1),
    })
  ),
  createRazorpayOrder
);

router.post(
  '/razorpay/verify',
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

router.post('/razorpay/webhook', razorpayWebhook);

router.get('/', authenticateStaff, requireRole('SUPER_ADMIN', 'MANAGER'), listPayments);

export default router;
