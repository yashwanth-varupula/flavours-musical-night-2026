import { Router } from 'express';
import { getPublicTicket, listDigitalTickets } from '../controllers/ticketController.js';
import { authenticateStaff, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/public/:qrToken', getPublicTicket);
router.get('/digital', authenticateStaff, requireRole('SUPER_ADMIN', 'MANAGER'), listDigitalTickets);

export default router;
