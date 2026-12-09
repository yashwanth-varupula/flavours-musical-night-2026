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

async function sendMailViaProvider(payload: MailPayload): Promise<{ messageId?: string }> {
  if (customMailHandler) {
    return customMailHandler(payload);
  }
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass) {
    throw new HttpError(
      503,
      'Email delivery provider (SMTP_HOST, SMTP_USER, SMTP_PASS) is not configured on the backend.'
    );
  }

  const transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure || env.smtpPort === 465,
    auth: { user: env.smtpUser, pass: env.smtpPass },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });

  const info = await transporter.sendMail(payload);
  return { messageId: info.messageId };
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
  const key = `${params.bookingId}:${params.forceResend ? 'resend' : 'auto'}`;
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

      const primaryFrontend = env.frontendUrl.split(',')[0]?.trim() || 'http://localhost:5173';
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

      const info = await sendMailViaProvider({
        from: env.emailFrom,
        to: toEmail,
        subject: TICKET_EMAIL_SUBJECT,
        html,
        attachments,
      });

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
        if (err instanceof HttpError) throw err;
        throw new HttpError(502, `Email delivery failed: ${errorMessage}`);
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
