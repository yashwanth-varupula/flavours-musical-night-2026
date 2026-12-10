import { describe, expect, it } from 'vitest';
import {
  TICKET_PRICE_INR,
  buildShareableTicketUrl,
  buildUpiDeepLink,
  buildWhatsAppShareUrl,
  calculateTicketTotal,
  formatINR,
} from '../lib/formatters';
import { resolveApiBaseUrl } from '../lib/api';
import { extractQrToken, generateQrDataUrl } from '../lib/pdf/qrHelper';

describe('Pricing, Formatting & Token Helpers', () => {
  it('calculates ticket totals accurately at ₹1,549 per person', () => {
    expect(TICKET_PRICE_INR).toBe(1549);
    expect(calculateTicketTotal(1)).toBe(1549);
    expect(calculateTicketTotal(2)).toBe(3098);
    expect(calculateTicketTotal(3)).toBe(4647);
    expect(calculateTicketTotal(4)).toBe(6196);
    expect(calculateTicketTotal(0)).toBe(0);
  });

  it('formats INR currency properly', () => {
    expect(formatINR(1549)).toContain('1,549');
    expect(formatINR(3098)).toContain('3,098');
  });

  it('builds shareable ticket URL and WhatsApp link without exposing PII in token', () => {
    const token = 'a9f8e7d6c5b4a39281706f5e4d3c2b1a09f8e7d6c5b4a392';
    const url = buildShareableTicketUrl(token);
    expect(url).toContain(`/ticket/${token}`);

    const wa = buildWhatsAppShareUrl({
      customerName: 'Ramesh Rao',
      ticketNumber: 'FLV-0100',
      ticketUrl: url,
    });
    expect(wa).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(decodeURIComponent(wa)).toContain('FLV-0100');
  });

  it('builds valid UPI deep link', () => {
    const link = buildUpiDeepLink({
      upiId: 'flavours@upi',
      merchantName: 'Flavours Restaurant',
      amountInr: 3098,
      bookingReference: 'FMN-0100',
    });
    expect(link).toContain('upi://pay?');
    expect(link).toContain('am=3098');
    expect(link).toContain('cu=INR');
  });

  it('extracts QR verification token from raw token or full ticket URL', () => {
    const token = 'deadbeef1234567890abcdef1234567890abcdef12345678';
    expect(extractQrToken(token)).toBe(token);
    expect(extractQrToken(`https://flavours-musical-night-2026.pages.dev/ticket/${token}`)).toBe(token);
  });

  it('resolves production API URL cleanly for Cloudflare Pages and Render', () => {
    expect(resolveApiBaseUrl('https://flavours-api.onrender.com/', false)).toBe(
      'https://flavours-api.onrender.com/api'
    );
    expect(resolveApiBaseUrl('https://flavours-api.onrender.com/api/', false)).toBe(
      'https://flavours-api.onrender.com/api'
    );
    expect(resolveApiBaseUrl('https://flavours-api.onrender.com/api', true)).toBe(
      'http://localhost:5000/api'
    );
    expect(resolveApiBaseUrl(undefined, { isLocal: false, isProd: true })).toBe('');
    expect(resolveApiBaseUrl('http://localhost:5000/api', { isLocal: false, isProd: true })).toBe('');
    expect(
      resolveApiBaseUrl('https://flavours-musical-night-2026.onrender.com/api', {
        isLocal: false,
        isProd: true,
      })
    ).toBe('https://flavours-musical-night-2026.onrender.com/api');
  });

  it('generates PNG QR data URL for non-guessable token', async () => {
    const dataUrl = await generateQrDataUrl('9b74c9897bac770ffc029102a200c5de');
    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });
});
