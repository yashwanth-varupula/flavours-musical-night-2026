import { Router } from 'express';
import { z } from 'zod';
import { getPublicEvent, updateEventSettings } from '../controllers/eventController.js';
import { authenticateStaff, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

router.get('/public', getPublicEvent);

router.patch(
  '/:id',
  authenticateStaff,
  requireRole('SUPER_ADMIN'),
  validateBody(
    z.object({
      ticket_price_inr: z.number().int().positive().optional(),
      physical_ticket_quota: z.number().int().min(0).optional(),
      digital_ticket_capacity: z.number().int().min(0).optional(),
      overall_capacity: z.number().int().min(1).nullable().optional(),
      is_booking_open: z.boolean().optional(),
      venue_name: z.string().min(2).optional(),
      venue_address: z.string().min(2).optional(),
      contact_phone: z.string().min(5).optional(),
      contact_email: z.string().email().optional(),
      upi_id: z.string().optional(),
      upi_merchant_name: z.string().optional(),
      razorpay_enabled: z.boolean().optional(),
      razorpay_key_id: z.string().optional(),
      food_menu: z
        .array(z.object({ category: z.string().min(1), items: z.array(z.string()) }))
        .optional(),
    })
  ),
  updateEventSettings
);

export default router;
