import dotenv from 'dotenv';

dotenv.config();

function cleanEnvValue(value?: string): string {
  const trimmed = (value ?? '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 5000),
  mongodbUri: cleanEnvValue(process.env.MONGODB_URI),
  jwtSecret: cleanEnvValue(process.env.JWT_SECRET),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
  razorpayKeyId: cleanEnvValue(process.env.RAZORPAY_KEY_ID),
  razorpayKeySecret: cleanEnvValue(process.env.RAZORPAY_KEY_SECRET),
  razorpayWebhookSecret: cleanEnvValue(process.env.RAZORPAY_WEBHOOK_SECRET),
  razorpayAllowLive: process.env.RAZORPAY_ALLOW_LIVE === 'true',
  smtpHost: cleanEnvValue(process.env.SMTP_HOST),
  smtpPort: Number(process.env.SMTP_PORT ?? 587),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: cleanEnvValue(process.env.SMTP_USER),
  smtpPass: process.env.SMTP_PASS ?? '',
  brevoApiKey: cleanEnvValue(process.env.BREVO_API_KEY),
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
