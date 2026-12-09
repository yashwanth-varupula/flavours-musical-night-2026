import dotenv from 'dotenv';

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 5000),
  mongodbUri: process.env.MONGODB_URI ?? '',
  jwtSecret: process.env.JWT_SECRET ?? '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
  razorpayKeyId: (process.env.RAZORPAY_KEY_ID ?? '').trim(),
  razorpayKeySecret: (process.env.RAZORPAY_KEY_SECRET ?? '').trim(),
  razorpayWebhookSecret: (process.env.RAZORPAY_WEBHOOK_SECRET ?? '').trim(),
  razorpayAllowLive: process.env.RAZORPAY_ALLOW_LIVE === 'true',
  smtpHost: process.env.SMTP_HOST ?? '',
  smtpPort: Number(process.env.SMTP_PORT ?? 587),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER ?? '',
  smtpPass: process.env.SMTP_PASS ?? '',
  emailFrom: process.env.EMAIL_FROM ?? 'Flavours Restaurant <yashwanthvarupula@gmail.com>',
};

export function assertRequiredEnv(): void {
  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI environment variable is required.');
  }
  if (!env.jwtSecret || env.jwtSecret.length < 16) {
    throw new Error('JWT_SECRET environment variable must be set (minimum 16 characters).');
  }
}
