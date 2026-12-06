import { Router } from 'express';
import { z } from 'zod';
import {
  assignPhysicalTicketsController,
  generatePhysicalInventoryController,
  listPhysicalInventory,
  markPhysicalDamagedController,
  recordPhysicalPrintsController,
  reissueCancelledPhysicalController,
} from '../controllers/inventoryController.js';
import { authenticateStaff, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

router.use(authenticateStaff, requireRole('SUPER_ADMIN', 'MANAGER'));

router.get('/', listPhysicalInventory);

router.post(
  '/generate',
  validateBody(z.object({ event_id: z.string().min(1) })),
  generatePhysicalInventoryController
);

router.post(
  '/prints',
  validateBody(z.object({ ticket_codes: z.array(z.string().min(1)).min(1) })),
  recordPhysicalPrintsController
);

router.post(
  '/assign',
  validateBody(
    z.object({
      event_id: z.string().min(1),
      ticket_codes: z.array(z.string().min(1)).min(1),
      full_name: z.string().trim().min(2),
      mobile: z.string().trim().min(10),
      email: z.string().email().nullable().optional().or(z.literal('')),
      payment_method: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER']),
      transaction_reference: z.string().nullable().optional(),
      mark_paid: z.boolean(),
    })
  ),
  assignPhysicalTicketsController
);

router.post(
  '/damaged',
  validateBody(z.object({ ticket_code: z.string().min(1), reason: z.string().nullable().optional() })),
  markPhysicalDamagedController
);

router.post(
  '/reissue',
  validateBody(z.object({ ticket_code: z.string().min(1) })),
  reissueCancelledPhysicalController
);

export default router;
