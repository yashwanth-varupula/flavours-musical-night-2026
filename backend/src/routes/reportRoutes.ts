import { Router } from 'express';
import {
  getDashboardStats,
  getReconciliationReport,
  getReportsBundle,
} from '../controllers/reportController.js';
import { authenticateStaff, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(authenticateStaff, requireRole('SUPER_ADMIN', 'MANAGER'));

router.get('/stats', getDashboardStats);
router.get('/bundle', getReportsBundle);
router.get('/reconciliation', getReconciliationReport);

export default router;
