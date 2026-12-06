import { Router } from 'express';
import { z } from 'zod';
import { login, me } from '../controllers/authController.js';
import { authenticateStaff } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

router.post(
  '/login',
  authLimiter,
  validateBody(
    z.object({
      email: z.string().email(),
      password: z.string().min(1),
    })
  ),
  login
);

router.get('/me', authenticateStaff, me);

export default router;
