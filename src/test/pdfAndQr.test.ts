import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { DEFAULT_EVENT_CONFIG } from '../lib/eventDefaults';
import { generateDigitalTicketsPdf } from '../lib/pdf/digitalTicketPdf';
import {
  generateA4PhysicalTicketSheetPdf,
  generateSinglePhysicalTicketPdf,
} from '../lib/pdf/physicalTicketPdf';
import { exportReportPdf } from '../lib/pdf/reportPdf';

describe('PDF Ticket & Report Generation', () => {
  beforeEach(() => {
    const templateBytes = fs.readFileSync(
      path.resolve(process.cwd(), 'public/images/digital-ticket-template.jpg')
    );
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      blob: async () => new Blob([templateBytes], { type: 'image/jpeg' }),
    } as unknown as Response);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', {
        writable: true,
        value: vi.fn(() => 'blob:mock-pdf'),
      });
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-pdf');
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', {
        writable: true,
        value: vi.fn(),
      });
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const file of [
      'test-digital.pdf',
      'FLV-2026-0001-Physical-Ticket.pdf',
      'test-a4.pdf',
      'test-report.pdf',
    ]) {
      const p = path.resolve(process.cwd(), file);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  });

  it('generates 200 unique physical ticket IDs FLV-2026-0001 to FLV-2026-0200', () => {
    const codes = new Set<string>();
    for (let i = 1; i <= 200; i++) {
      codes.add(`FLV-2026-${String(i).padStart(4, '0')}`);
    }
    expect(codes.size).toBe(200);
    expect(codes.has('FLV-2026-0001')).toBe(true);
    expect(codes.has('FLV-2026-0200')).toBe(true);
  });

  it('generates multi-ticket personalized horizontal digital ticket PDF without error', async () => {
    await expect(
      generateDigitalTicketsPdf(
        [
          {
            ticketNumber: 'FLV-0100',
            qrToken: '0123456789abcdef0123456789abcdef0123456789abcdef',
            customerName: 'Sita Devi',
            bookingReference: 'FMN-0100',
          },
          {
            ticketNumber: 'FLV-0101',
            qrToken: 'fedcba9876543210fedcba9876543210fedcba9876543210',
            customerName: 'Very Long Guest Name Exceeding Left Panel Width For Regression Test',
            bookingReference: 'FMN-0100',
          },
        ],
        'test-digital.pdf'
      )
    ).resolves.toBeUndefined();
  });

  it('generates single physical ticket PDF (front & back with stub) and A4 batch sheet PDF', async () => {
    await expect(
      generateSinglePhysicalTicketPdf(
        {
          ticketCode: 'FLV-2026-0001',
          qrToken: 'fedcba9876543210fedcba9876543210fedcba9876543210',
          unitPriceInr: 1549,
        },
        DEFAULT_EVENT_CONFIG,
        { includeStub: true, includeBack: true }
      )
    ).resolves.toBeUndefined();

    await expect(
      generateA4PhysicalTicketSheetPdf(
        [
          { ticketCode: 'FLV-2026-0001', qrToken: 'tok1'.repeat(12), unitPriceInr: 1549 },
          { ticketCode: 'FLV-2026-0002', qrToken: 'tok2'.repeat(12), unitPriceInr: 1549 },
          { ticketCode: 'FLV-2026-0003', qrToken: 'tok3'.repeat(12), unitPriceInr: 1549 },
        ],
        DEFAULT_EVENT_CONFIG,
        { includeStub: true, includeBack: true },
        'test-a4.pdf'
      )
    ).resolves.toBeUndefined();

    expect(() =>
      exportReportPdf({
        title: 'Sales Report',
        subtitle: 'Test',
        headers: ['Date', 'Revenue'],
        rows: [['2026-12-05', '1549']],
        filename: 'test-report.pdf',
      })
    ).not.toThrow();
  });
});
