import { Router } from 'express';
import { listCustomers } from '../controllers/customerController.js';
import { authenticateStaff, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/', authenticateStaff, requireRole('SUPER_ADMIN', 'MANAGER'), listCustomers);

export default router;
