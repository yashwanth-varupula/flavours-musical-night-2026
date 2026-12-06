import { Router } from 'express';
import { z } from 'zod';
import {
  createStaffMember,
  listStaff,
  updateStaffMember,
} from '../controllers/staffController.js';
import { authenticateStaff, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

router.use(authenticateStaff, requireRole('SUPER_ADMIN'));

router.get('/', listStaff);

router.post(
  '/',
  validateBody(
    z.object({
      email: z.string().email(),
      password: z.string().min(8),
      full_name: z.string().trim().min(2),
      phone: z.string().nullable().optional(),
      role_id: z.enum(['SUPER_ADMIN', 'MANAGER', 'ENTRY_STAFF']),
      employee_code: z.string().trim().min(2),
    })
  ),
  createStaffMember
);

router.patch(
  '/:id',
  validateBody(
    z.object({
      role_id: z.enum(['SUPER_ADMIN', 'MANAGER', 'ENTRY_STAFF']).optional(),
      is_active: z.boolean().optional(),
    })
  ),
  updateStaffMember
);

export default router;
