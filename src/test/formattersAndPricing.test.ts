import { describe, expect, it } from 'vitest';
import {
  TICKET_PRICE_INR,
  buildShareableTicketUrl,
  buildUpiDeepLink,
  buildWhatsAppShareUrl,
  calculateTicketTotal,
  formatINR,
} from '../lib/formatters';
import { extractQrToken, generateQrDataUrl } from '../lib/pdf/qrHelper';

describe('Pricing, Formatting & Token Helpers', () => {
  it('calculates ticket totals accurately at ₹1,559 per person', () => {
    expect(TICKET_PRICE_INR).toBe(1559);
    expect(calculateTicketTotal(1)).toBe(1559);
    expect(calculateTicketTotal(2)).toBe(3118);
    expect(calculateTicketTotal(3)).toBe(4677);
    expect(calculateTicketTotal(4)).toBe(6236);
    expect(calculateTicketTotal(0)).toBe(0);
  });

  it('formats INR currency properly', () => {
    expect(formatINR(1559)).toContain('1,559');
    expect(formatINR(3118)).toContain('3,118');
  });

  it('builds shareable ticket URL and WhatsApp link without exposing PII in token', () => {
    const token = 'a9f8e7d6c5b4a39281706f5e4d3c2b1a09f8e7d6c5b4a392';
    const url = buildShareableTicketUrl(token);
    expect(url).toContain(`/ticket/${token}`);

    const wa = buildWhatsAppShareUrl({
      customerName: 'Ramesh Rao',
      ticketNumber: 'FLV-D-2026-0001',
      ticketUrl: url,
    });
    expect(wa).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(decodeURIComponent(wa)).toContain('FLV-D-2026-0001');
  });

  it('builds valid UPI deep link', () => {
    const link = buildUpiDeepLink({
      upiId: 'flavours@upi',
      merchantName: 'Flavours Restaurant',
      amountInr: 3118,
      bookingReference: 'FMN-2026-01001',
    });
    expect(link).toContain('upi://pay?');
    expect(link).toContain('am=3118');
    expect(link).toContain('cu=INR');
  });

  it('extracts QR verification token from raw token or full ticket URL', () => {
    const token = 'deadbeef1234567890abcdef1234567890abcdef12345678';
    expect(extractQrToken(token)).toBe(token);
    expect(extractQrToken(`https://flavours.vercel.app/ticket/${token}`)).toBe(token);
  });

  it('generates PNG QR data URL for non-guessable token', async () => {
    const dataUrl = await generateQrDataUrl('9b74c9897bac770ffc029102a200c5de');
    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });
});
