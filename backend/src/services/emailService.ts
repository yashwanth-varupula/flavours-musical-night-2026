import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { HttpError } from '../middleware/errorHandler.js';
import { getPublicBookingByToken } from './bookingService.js';

export async function sendBookingTicketsEmail(params: {
  bookingReference: string;
  publicAccessToken: string;
  appOrigin?: string;
  recipientEmail?: string;
}) {
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass) {
    throw new HttpError(
      503,
      'Email delivery (SMTP_HOST, SMTP_USER, SMTP_PASS) is not configured on the backend.'
    );
  }

  const bundle = await getPublicBookingByToken(params.bookingReference, params.publicAccessToken);
  if (!bundle) throw new HttpError(404, 'Booking not found.');

  const { booking, tickets } = bundle;
  const toEmail = params.recipientEmail?.trim() || booking.customer_email;
  if (!toEmail) {
    throw new HttpError(400, 'No email address provided for this booking.');
  }
  if (booking.payment_status !== 'PAID' || tickets.length === 0) {
    throw new HttpError(409, 'Tickets can only be emailed after payment verification.');
  }

  const baseUrl = (params.appOrigin || env.frontendUrl).replace(/\/$/, '');
  const rowsHtml = tickets
    .map(
      (t) => `
      <tr>
        <td style="padding:12px;border-bottom:1px solid #2a2a32;color:#D4AF37;font-family:monospace;font-weight:bold;">${t.ticket_number}</td>
        <td style="padding:12px;border-bottom:1px solid #2a2a32;">
          <a href="${baseUrl}/ticket/${t.qr_token}" style="color:#F5F2EB;text-decoration:underline;">Open Digital Pass &amp; QR</a>
        </td>
      </tr>`
    )
    .join('');

  const html = `
    <div style="background:#0A0A0C;color:#F5F2EB;font-family:Arial,sans-serif;padding:32px;max-width:640px;margin:0 auto;border:1px solid #D4AF37;">
      <p style="color:#D4AF37;letter-spacing:3px;font-size:12px;margin:0 0 8px;">FLAVOURS RESTAURANT • GUDIVADA</p>
      <h1 style="margin:0 0 8px;font-size:26px;color:#FFFFFF;">NEW YEAR'S EVE MUSICAL NIGHT 2026</h1>
      <p style="color:#D4AF37;margin:0 0 24px;font-size:14px;">31 December 2026 • Doors Open ${booking.doors_open_time}</p>
      <p style="line-height:1.6;">Dear <strong>${booking.customer_name}</strong>,</p>
      <p style="line-height:1.6;">Your booking <strong>${booking.booking_reference}</strong> (${booking.quantity} ticket(s) — ₹${booking.total_amount_inr}) is confirmed. Access your individual QR passes below:</p>
      <table style="width:100%;border-collapse:collapse;margin:20px 0;background:#141418;border:1px solid #2a2a32;">
        <thead>
          <tr>
            <th style="text-align:left;padding:12px;border-bottom:1px solid #D4AF37;color:#D4AF37;">Ticket ID</th>
            <th style="text-align:left;padding:12px;border-bottom:1px solid #D4AF37;color:#D4AF37;">Digital Pass Link</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <p style="font-size:13px;color:#9CA3AF;">Venue: ${booking.venue_name}, ${booking.venue_address}</p>
      <p style="font-size:13px;color:#9CA3AF;">Support: ${booking.contact_phone} | ${booking.contact_email}</p>
    </div>
  `;

  const transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpPort === 465,
    auth: { user: env.smtpUser, pass: env.smtpPass },
  });

  const info = await transporter.sendMail({
    from: env.emailFrom,
    to: toEmail,
    subject: `Your Tickets for Flavours Musical Night 2026 (${booking.booking_reference})`,
    html,
  });

  return { sent: true, messageId: info.messageId };
}
