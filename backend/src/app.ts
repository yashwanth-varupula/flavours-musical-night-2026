import cors from 'cors';
import express, { type Request } from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { errorHandler, HttpError } from './middleware/errorHandler.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import authRoutes from './routes/authRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import eventRoutes from './routes/eventRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import scannerRoutes from './routes/scannerRoutes.js';
import staffRoutes from './routes/staffRoutes.js';
import ticketRoutes from './routes/ticketRoutes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());

  const isOriginAllowed = (origin: string): boolean => {
    const normalizedOrigin = origin.trim().replace(/\/+$/, '');
    const allowedOrigins = env.frontendUrl
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean);

    if (allowedOrigins.includes('*') || allowedOrigins.includes(normalizedOrigin)) {
      return true;
    }

    return allowedOrigins.some((pattern) => {
      if (!pattern.includes('*')) return false;
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-zA-Z0-9-]+');
      return new RegExp(`^${escaped}$`).test(normalizedOrigin);
    });
  };

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(new HttpError(403, `Origin ${origin} not allowed by CORS`));
        }
      },
      credentials: true,
    })
  );

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request).rawBody = buf.toString('utf8');
      },
    })
  );

  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    const dbConnected = mongoose.connection.readyState === 1;
    const razorpayMode = !env.razorpayKeyId
      ? 'UNCONFIGURED'
      : env.razorpayKeyId.startsWith('rzp_test_')
        ? 'TEST'
        : env.razorpayAllowLive
          ? 'LIVE'
          : 'BLOCKED_LIVE';
    const smtpConfigured = Boolean(
      env.brevoApiKey || (env.smtpHost && env.smtpUser && env.smtpPass)
    );

    res.status(dbConnected ? 200 : 503).json({
      ok: dbConnected,
      status: dbConnected ? 'healthy' : 'degraded',
      service: 'flavours-musical-night-2026-api',
      environment: env.nodeEnv,
      checks: {
        database: dbConnected ? 'connected' : 'disconnected',
        razorpay_mode: razorpayMode,
        smtp_configured: smtpConfigured,
        email_transport: env.brevoApiKey ? 'brevo_http_api' : 'smtp',
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/tickets', ticketRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/scanner', scannerRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/staff', staffRoutes);
  app.use('/api/reports', reportRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use(errorHandler);

  return app;
}
