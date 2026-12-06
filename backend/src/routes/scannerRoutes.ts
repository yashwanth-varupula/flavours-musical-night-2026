import { Router } from 'express';
import { z } from 'zod';
import { listEntryLogs, verifyQrController } from '../controllers/scannerController.js';
import { authenticateStaff, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

router.use(authenticateStaff, requireRole('SUPER_ADMIN', 'MANAGER', 'ENTRY_STAFF'));

router.post(
  '/verify',
  validateBody(
    z.object({
      qr_token: z.string().min(1),
      mode: z.enum(['INSPECT', 'ADMIT']).default('INSPECT'),
      admit_count: z.number().int().min(1).max(50).default(1),
    })
  ),
  verifyQrController
);

router.get('/logs', listEntryLogs);

export default router;
