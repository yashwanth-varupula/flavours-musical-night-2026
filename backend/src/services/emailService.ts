import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { HttpError } from '../middleware/errorHandler.js';
import { AuditLog } from '../models/AuditLog.js';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Event } from '../models/Event.js';
import { Payment } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';
import { getPublicBookingByToken } from './bookingService.js';
import { generatePersonalizedTicketsPdfBuffer } from './ticketPdfService.js';

export const TICKET_EMAIL_SUBJECT = 'Your Flavours Musical Night 2026 Tickets – Booking Confirmed';

export interface MailPayload {
  from: string;
  to: string;
  toName?: string;
  subject: string;
  html: string;
  attachments: Array<{
    filename: string;
    content: Buffer;
    contentType: string;
  }>;
}

export type MailSendHandler = (payload: MailPayload) => Promise<{ messageId?: string }>;

let customMailHandler: MailSendHandler | null = null;
const inFlightDeliveries = new Map<string, Promise<DeliverTicketsEmailResult>>();
const TRANSIENT_RETRY_DELAYS_MS = [350, 900];

/**
 * Allows automated tests to intercept outbound SMTP calls while still generating
 * the real PDF buffer, HTML email, subject, and database delivery records.
 */
export function setMailSendHandlerForTests(handler: MailSendHandler | null): void {
  customMailHandler = handler;
}

export interface DeliverTicketsEmailResult {
  sent: boolean;
  skipped?: 'already_sent' | 'not_paid' | 'no_tickets' | 'no_email';
  emailDeliveryStatus: 'PENDING' | 'SENT' | 'FAILED';
  messageId?: string | null;
  error?: string | null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeFileSlug(text: string): string {
  return text
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'Guest';
}

function formatEventDateText(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function parseSenderAddress(rawFrom: string): { name: string; email: string } {
  const match = rawFrom.trim().match(/^(.+?)\s*<([^<>]+)>$/);
  if (match) {
    return {
      name: match[1].trim().replace(/^["']|["']$/g, '') || 'Flavours Restaurant',
      email: match[2].trim(),
    };
  }
  return {
    name: 'Flavours Restaurant',
    email: rawFrom.trim() || 'yashwanthvarupula@gmail.com',
  };
}

function isConnectionOrPortBlockError(err: unknown): boolean {
  const errObj = err as { code?: string; message?: string; name?: string };
  const code = String(errObj?.code ?? '').toUpperCase();
  const msg = String(errObj?.message ?? '').toLowerCase();
  const name = String(errObj?.name ?? '').toLowerCase();
  return (
    ['ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET', 'ESOCKET', 'EHOSTUNREACH', 'ENETUNREACH'].includes(code) ||
    name.includes('timeout') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('econnrefused') ||
    msg.includes('socket hang up') ||
    msg.includes('connection closed')
  );
}

function isTransientEmailError(err: unknown): boolean {
  if (err instanceof HttpError) {
    if ([400, 401, 403, 404].includes(err.statusCode)) return false;
    if ([429, 502, 504].includes(err.statusCode)) return true;
    if (err.statusCode === 503 && err.message.includes('not configured')) return false;
  }

  const errObj = err as { code?: string; responseCode?: number; message?: string };
  const responseCode = Number(errObj?.responseCode ?? 0);
  if ([535, 550, 551, 552, 553, 554].includes(responseCode)) {
    return false;
  }
  if ([421, 450, 451, 452].includes(responseCode)) {
    return true;
  }

  if (isConnectionOrPortBlockError(err)) {
    return true;
  }

  const code = String(errObj?.code ?? '').toUpperCase();
  const msg = String(errObj?.message ?? '').toLowerCase();
  return (
    ['EAI_AGAIN', 'ENOTFOUND', 'EPIPE'].includes(code) ||
    msg.includes('fetch failed') ||
    msg.includes('temporarily') ||
    msg.includes('rate limit')
  );
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendMailViaBrevoHttpApi(payload: MailPayload): Promise<{ messageId?: string }> {
  const sender = parseSenderAddress(payload.from);
  let res: Response;
  try {
    res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': env.brevoApiKey,
      },
      body: JSON.stringify({
        sender,
        to: [{ email: payload.to, ...(payload.toName ? { name: payload.toName } : {}) }],
        subject: payload.subject,
        htmlContent: payload.html,
        attachment: payload.attachments.map((att) => ({
          name: att.filename,
          content: att.content.toString('base64'),
        })),
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    const e = err as Error;
    throw new HttpError(502, `Brevo HTTP API connection error: ${e.message}`);
  }

  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    let apiMessage = `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(raw) as { message?: string; code?: string };
      if (parsed?.message) apiMessage = `${parsed.code ? `${parsed.code}: ` : ''}${parsed.message}`;
    } catch {
      if (raw) apiMessage = raw.slice(0, 200);
    }
    const status = res.status === 401 || res.status === 403 ? 502 : res.status >= 500 || res.status === 429 ? 502 : 400;
    throw new HttpError(status, `Brevo API rejected email (${apiMessage})`);
  }

  const data = (await res.json()) as { messageId?: string };
  return { messageId: data.messageId };
}

async function sendMailViaSmtpPort(
  payload: MailPayload,
  port: number
): Promise<{ messageId?: string }> {
  const secure = port === 465 || (port === env.smtpPort && env.smtpSecure);
  const transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port,
    secure,
    auth: { user: env.smtpUser, pass: env.smtpPass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  const info = await transporter.sendMail(payload);
  return { messageId: info.messageId };
}

async function sendMailViaProvider(
  payload: MailPayload,
  bookingReference = 'UNKNOWN'
): Promise<{ messageId?: string }> {
  if (customMailHandler) {
    let lastErr: unknown;
    const maxAttempts = TRANSIENT_RETRY_DELAYS_MS.length + 1;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await customMailHandler(payload);
      } catch (err) {
        lastErr = err;
        if (!isTransientEmailError(err) || attempt === maxAttempts) {
          throw err;
        }
        console.warn('[Email] Transient test-mail failure, retrying:', {
          bookingReference,
          attempt,
          error: (err as Error).message,
        });
        await waitMs(TRANSIENT_RETRY_DELAYS_MS[attempt - 1]);
      }
    }
    throw lastErr;
  }

  const hasBrevoApi = Boolean(env.brevoApiKey);
  const hasSmtp = Boolean(env.smtpHost && env.smtpUser && env.smtpPass);

  if (!hasBrevoApi && !hasSmtp) {
    throw new HttpError(
      503,
      'Email delivery provider is not configured on the backend (set BREVO_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS).',
      true
    );
  }

  let lastError: unknown;

  // 1. Prefer Brevo Transactional Email HTTPS API (port 443, never blocked by Render Free Tier)
  if (hasBrevoApi) {
    const maxAttempts = TRANSIENT_RETRY_DELAYS_MS.length + 1;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await sendMailViaBrevoHttpApi(payload);
      } catch (err) {
        lastError = err;
        console.error('[Email] Brevo HTTP API attempt failed:', {
          bookingReference,
          attempt,
          error: (err as Error).message,
        });
        if (!isTransientEmailError(err) || attempt === maxAttempts) {
          break;
        }
        await waitMs(TRANSIENT_RETRY_DELAYS_MS[attempt - 1]);
      }
    }
    if (!hasSmtp) {
      throw lastError;
    }
  }

  // 2. SMTP delivery with automatic port 2525 failover for Brevo when ports 587/465 are blocked
  if (hasSmtp) {
    const candidatePorts = [env.smtpPort];
    if (env.smtpHost.toLowerCase().includes('brevo') && env.smtpPort !== 2525) {
      candidatePorts.push(2525);
    }

    for (const port of candidatePorts) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          return await sendMailViaSmtpPort(payload, port);
        } catch (err) {
          lastError = err;
          const errObj = err as { code?: string; responseCode?: number; message?: string };
          console.error('[Email] SMTP delivery attempt failed:', {
            bookingReference,
            host: env.smtpHost,
            port,
            attempt,
            code: errObj?.code ?? null,
            responseCode: errObj?.responseCode ?? null,
            message: errObj?.message ?? 'Unknown SMTP error',
          });

          // If this port is blocked or timed out on connect, immediately fail over to next port (e.g. 2525)
          if (isConnectionOrPortBlockError(err) && candidatePorts.indexOf(port) < candidatePorts.length - 1) {
            break;
          }
          if (!isTransientEmailError(err) || attempt === 2) {
            break;
          }
          await waitMs(TRANSIENT_RETRY_DELAYS_MS[0]);
        }
      }
    }
  }

  throw lastError;
}

export async function deliverTicketsEmailForBooking(params: {
  bookingId: string;
  appOrigin?: string;
  recipientEmail?: string;
  forceResend?: boolean;
  throwOnFailure?: boolean;
  staffId?: string | null;
  userId?: string | null;
}): Promise<DeliverTicketsEmailResult> {
  const key = params.bookingId;
  const existing = inFlightDeliveries.get(key);
  if (existing) {
    return existing;
  }

  const run = (async (): Promise<DeliverTicketsEmailResult> => {
    const booking = await Booking.findById(params.bookingId);
    if (!booking) {
      throw new HttpError(404, 'Booking not found.');
    }

    if (booking.paymentStatus !== 'PAID' || booking.status !== 'CONFIRMED') {
      if (params.throwOnFailure) {
        throw new HttpError(409, 'Tickets can only be emailed after payment verification.');
      }
      return {
        sent: false,
        skipped: 'not_paid',
        emailDeliveryStatus: booking.emailDeliveryStatus ?? 'PENDING',
      };
    }

    if (!params.forceResend && booking.emailDeliveryStatus === 'SENT') {
      return {
        sent: false,
        skipped: 'already_sent',
        emailDeliveryStatus: 'SENT',
        messageId: booking.emailMessageId ?? null,
      };
    }

    const [customer, event, payment, tickets] = await Promise.all([
      Customer.findById(booking.customerId).lean(),
      Event.findById(booking.eventId).lean(),
      Payment.findOne({ bookingId: booking._id, status: 'PAID' }).sort({ verifiedAt: -1 }).lean(),
      Ticket.find({
        bookingId: booking._id,
        status: { $in: ['ACTIVE', 'CHECKED_IN'] },
      })
        .sort({ ticketNumber: 1 })
        .lean(),
    ]);

    if (!customer || !event) {
      throw new HttpError(404, 'Booking customer or event record not found.');
    }

    if (tickets.length === 0) {
      if (params.throwOnFailure) {
        throw new HttpError(409, 'No issued tickets found for this booking.');
      }
      return {
        sent: false,
        skipped: 'no_tickets',
        emailDeliveryStatus: booking.emailDeliveryStatus ?? 'PENDING',
      };
    }

    const toEmail = (params.recipientEmail?.trim() || booking.customerEmail || customer.email || '').toLowerCase();
    if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(toEmail)) {
      const msg = 'No valid customer email address is recorded for this booking.';
      booking.emailDeliveryStatus = 'FAILED';
      booking.emailLastAttemptAt = new Date();
      booking.emailError = msg;
      await booking.save();
      if (params.throwOnFailure) {
        throw new HttpError(400, msg);
      }
      return {
        sent: false,
        skipped: 'no_email',
        emailDeliveryStatus: 'FAILED',
        error: msg,
      };
    }

    const now = new Date();
    try {
      const attachments = await Promise.all(
        tickets.map(async (t) => {
          const guestName = t.guestName?.trim() || customer.fullName;
          const pdfBuffer = await generatePersonalizedTicketsPdfBuffer([
            {
              ticketNumber: t.ticketNumber,
              qrToken: t.qrToken,
              customerName: guestName,
              bookingReference: booking.bookingReference,
            },
          ]);
          return {
            filename: `${t.ticketNumber}-${safeFileSlug(guestName)}.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf',
          };
        })
      );

      const configuredOrigins = env.frontendUrl
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s && !s.includes('*'));
      const primaryFrontend = configuredOrigins[0] || 'http://localhost:5173';
      const baseUrl = (params.appOrigin || primaryFrontend).replace(/\/$/, '');
      const eventDateLabel = formatEventDateText(event.eventDate);
      const paymentRef =
        payment?.receiptNumber || payment?.razorpayPaymentId || payment?.transactionReference || 'Verified';

      const rowsHtml = tickets
        .map((t) => {
          const guestName = t.guestName?.trim() || customer.fullName;
          return `
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid #2a2a32;color:#D4AF37;font-family:monospace;font-weight:bold;">${escapeHtml(t.ticketNumber)}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #2a2a32;color:#FFFFFF;">${escapeHtml(guestName)}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #2a2a32;">
              <a href="${baseUrl}/ticket/${encodeURIComponent(t.qrToken)}" style="color:#F5F2EB;text-decoration:underline;">View Pass &amp; QR</a>
            </td>
          </tr>`;
        })
        .join('');

      const html = `
        <div style="background:#0A0A0C;color:#F5F2EB;font-family:Arial,sans-serif;padding:32px;max-width:640px;margin:0 auto;border:1px solid #D4AF37;border-radius:12px;">
          <p style="color:#D4AF37;letter-spacing:3px;font-size:12px;margin:0 0 8px;">${escapeHtml(event.restaurantName.toUpperCase())} • ${escapeHtml(event.city.toUpperCase())}</p>
          <h1 style="margin:0 0 8px;font-size:24px;color:#FFFFFF;">${escapeHtml(event.eventTitle)}</h1>
          <p style="color:#D4AF37;margin:0 0 20px;font-size:14px;">${escapeHtml(eventDateLabel)} • Doors Open ${escapeHtml(event.doorsOpenTime)}</p>
          <p style="line-height:1.6;">Dear <strong>${escapeHtml(customer.fullName)}</strong>,</p>
          <p style="line-height:1.6;">Thank you! Your payment of <strong>₹${booking.totalAmountInr.toLocaleString('en-IN')}</strong> has been verified (Confirmation: <strong>${escapeHtml(paymentRef)}</strong>).</p>
          <div style="background:#141418;border:1px solid #2a2a32;border-radius:8px;padding:16px;margin:18px 0;">
            <p style="margin:0 0 6px;font-size:13px;"><strong>Booking Reference:</strong> <span style="color:#D4AF37;font-family:monospace;">${escapeHtml(booking.bookingReference)}</span></p>
            <p style="margin:0 0 6px;font-size:13px;"><strong>Tickets Issued:</strong> ${booking.quantity}</p>
            <p style="margin:0 0 6px;font-size:13px;"><strong>Event Date:</strong> ${escapeHtml(eventDateLabel)} (${escapeHtml(event.doorsOpenTime)} onwards)</p>
            <p style="margin:0;font-size:13px;"><strong>Venue:</strong> ${escapeHtml(event.venueName)}, ${escapeHtml(event.venueAddress)}</p>
          </div>
          <p style="line-height:1.6;font-size:14px;">${tickets.length === 1 ? 'Your personalized horizontal ticket PDF is' : `<strong>${tickets.length} separate personalized ticket PDFs</strong> (one per guest) are`} attached to this email. Each guest must present their own unique QR code at entry.</p>
          <table style="width:100%;border-collapse:collapse;margin:16px 0;background:#141418;border:1px solid #2a2a32;">
            <thead>
              <tr>
                <th style="text-align:left;padding:10px 12px;border-bottom:1px solid #D4AF37;color:#D4AF37;">Ticket ID</th>
                <th style="text-align:left;padding:10px 12px;border-bottom:1px solid #D4AF37;color:#D4AF37;">Guest Name</th>
                <th style="text-align:left;padding:10px 12px;border-bottom:1px solid #D4AF37;color:#D4AF37;">Online Pass</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <p style="font-size:12px;color:#9CA3AF;">Support: ${escapeHtml(event.contactPhone)} | ${escapeHtml(event.contactEmail)}</p>
        </div>
      `;

      const info = await sendMailViaProvider(
        {
          from: env.emailFrom,
          to: toEmail,
          toName: customer.fullName,
          subject: TICKET_EMAIL_SUBJECT,
          html,
          attachments,
        },
        booking.bookingReference
      );

      booking.emailDeliveryStatus = 'SENT';
      booking.emailSentAt = now;
      booking.emailLastAttemptAt = now;
      booking.emailError = null;
      booking.emailMessageId = info.messageId ?? null;
      booking.emailSendCount = (booking.emailSendCount ?? 0) + 1;
      await booking.save();

      await AuditLog.create({
        actorUserId: params.userId ?? null,
        actorStaffId: params.staffId ?? null,
        action: params.forceResend ? 'TICKET_EMAIL_RESENT' : 'TICKET_EMAIL_SENT',
        entityType: 'bookings',
        entityId: booking._id.toString(),
        metadata: {
          bookingReference: booking.bookingReference,
          recipientEmail: toEmail,
          ticketCount: tickets.length,
          messageId: info.messageId ?? null,
        },
      });

      return {
        sent: true,
        emailDeliveryStatus: 'SENT',
        messageId: info.messageId ?? null,
      };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to deliver ticket email.';
      booking.emailDeliveryStatus = 'FAILED';
      booking.emailLastAttemptAt = now;
      booking.emailError = errorMessage.slice(0, 500);
      booking.emailSendCount = (booking.emailSendCount ?? 0) + 1;
      await booking.save();

      await AuditLog.create({
        actorUserId: params.userId ?? null,
        actorStaffId: params.staffId ?? null,
        action: 'TICKET_EMAIL_FAILED',
        entityType: 'bookings',
        entityId: booking._id.toString(),
        metadata: {
          bookingReference: booking.bookingReference,
          recipientEmail: toEmail,
          error: booking.emailError,
        },
      });

      if (params.throwOnFailure) {
        if (err instanceof HttpError) {
          throw new HttpError(err.statusCode, err.message, true);
        }
        throw new HttpError(502, `Email delivery failed: ${errorMessage}`, true);
      }

      return {
        sent: false,
        emailDeliveryStatus: 'FAILED',
        error: errorMessage,
      };
    }
  })();

  inFlightDeliveries.set(key, run);
  try {
    return await run;
  } finally {
    inFlightDeliveries.delete(key);
  }
}

export async function sendBookingTicketsEmail(params: {
  bookingReference: string;
  publicAccessToken: string;
  appOrigin?: string;
  recipientEmail?: string;
}) {
  const bundle = await getPublicBookingByToken(params.bookingReference, params.publicAccessToken);
  if (!bundle) throw new HttpError(404, 'Booking not found.');

  return deliverTicketsEmailForBooking({
    bookingId: bundle.booking.id,
    appOrigin: params.appOrigin,
    recipientEmail: params.recipientEmail,
    forceResend: true,
    throwOnFailure: true,
  });
}
