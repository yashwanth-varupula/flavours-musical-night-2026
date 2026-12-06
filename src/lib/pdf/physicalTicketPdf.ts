import { jsPDF } from 'jspdf';
import type { EventRecord } from '../../types/database';
import { generateQrDataUrl } from './qrHelper';

export interface PhysicalTicketPrintItem {
  ticketCode: string; // e.g., FLV-2026-0001
  qrToken: string;
  unitPriceInr: number;
}

export interface PhysicalPrintOptions {
  includeStub: boolean; // Detachable counterfoil stub
  includeBack: boolean; // Print back sides for duplex 300 GSM printing
}

// Ticket physical dimensions: 6 x 2.5 inches = 152.4 mm x 63.5 mm
const TICKET_W_MM = 152.4;
const TICKET_H_MM = 63.5;
const BLEED_MM = 3;

function drawCropMarks(doc: jsPDF, x: number, y: number, w: number, h: number): void {
  const len = 3.5;
  const offset = 1.5;
  doc.setDrawColor(120, 120, 120);
  doc.setLineWidth(0.2);

  // Top-left
  doc.line(x - offset - len, y, x - offset, y);
  doc.line(x, y - offset - len, x, y - offset);
  // Top-right
  doc.line(x + w + offset, y, x + w + offset + len, y);
  doc.line(x + w, y - offset - len, x + w, y - offset);
  // Bottom-left
  doc.line(x - offset - len, y + h, x - offset, y + h);
  doc.line(x, y + h + offset, x, y + h + offset + len);
  // Bottom-right
  doc.line(x + w + offset, y + h, x + w + offset + len, y + h);
  doc.line(x + w, y + h + offset, x + w, y + h + offset + len);
}

function drawPhysicalFront(
  doc: jsPDF,
  x: number,
  y: number,
  ticket: PhysicalTicketPrintItem,
  qrDataUrl: string,
  event: EventRecord,
  includeStub: boolean,
  withBleed: boolean
): void {
  const bx = withBleed ? x - BLEED_MM : x;
  const by = withBleed ? y - BLEED_MM : y;
  const bw = withBleed ? TICKET_W_MM + BLEED_MM * 2 : TICKET_W_MM;
  const bh = withBleed ? TICKET_H_MM + BLEED_MM * 2 : TICKET_H_MM;

  // Obsidian background extending into bleed
  doc.setFillColor(10, 10, 12);
  doc.rect(bx, by, bw, bh, 'F');

  // Subtle gold inner border inside trim area
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.5);
  doc.rect(x + 2.5, y + 2.5, TICKET_W_MM - 5, TICKET_H_MM - 5);

  const mainW = includeStub ? 114 : TICKET_W_MM;

  // Left accent bar
  doc.setFillColor(212, 175, 55);
  doc.rect(x + 2.5, y + 2.5, 2.2, TICKET_H_MM - 5, 'F');

  // Flavours Restaurant emblem & branding
  doc.setDrawColor(212, 175, 55);
  doc.setFillColor(24, 24, 30);
  doc.circle(x + 14, y + 13, 5.5, 'FD');
  doc.setTextColor(212, 175, 55);
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.text('F', x + 14, y + 14.5, { align: 'center' });

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(event.restaurant_name.toUpperCase(), x + 22, y + 11.5);
  doc.setTextColor(175, 180, 190);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.text(`${event.city.toUpperCase()} • ${event.state.toUpperCase()}`, x + 22, y + 15.5);

  // Event Title
  doc.setTextColor(255, 255, 255);
  doc.setFont('times', 'bold');
  doc.setFontSize(17);
  doc.text('MUSICAL NIGHT 2026', x + 9, y + 28);

  doc.setTextColor(240, 215, 140);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text("NEW YEAR'S EVE CELEBRATION  •  31 DECEMBER 2026", x + 9, y + 34);

  // Details row: Ticket ID & Price
  doc.setFillColor(20, 20, 26);
  doc.roundedRect(x + 9, y + 40, mainW - 44, 16, 1.5, 1.5, 'F');
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.25);
  doc.roundedRect(x + 9, y + 40, mainW - 44, 16, 1.5, 1.5, 'S');

  doc.setTextColor(156, 163, 175);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.text('TICKET ID', x + 12, y + 45);
  doc.text('ADMIT ONE', x + 46, y + 45);

  doc.setTextColor(212, 175, 55);
  doc.setFont('courier', 'bold');
  doc.setFontSize(10);
  doc.text(ticket.ticketCode, x + 12, y + 52);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`INR ${ticket.unitPriceInr.toLocaleString('en-IN')}`, x + 46, y + 52);

  // QR Code box on main body
  const qrBoxX = x + mainW - 31;
  const qrBoxY = y + 20;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(qrBoxX, qrBoxY, 26, 26, 1.2, 1.2, 'F');
  doc.addImage(qrDataUrl, 'PNG', qrBoxX + 1, qrBoxY + 1, 24, 24);

  doc.setTextColor(180, 184, 192);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.5);
  doc.text('SCAN AT ENTRY', qrBoxX + 13, y + 50, { align: 'center' });

  // Detachable Counterfoil / Stub
  if (includeStub) {
    const stubX = x + mainW;
    // Perforation dashed line
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.35);
    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.line(stubX, y + 2.5, stubX, y + TICKET_H_MM - 2.5);
    doc.setLineDashPattern([], 0);

    doc.setTextColor(212, 175, 55);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('COUNTERFOIL', stubX + 19.2, y + 10, { align: 'center' });

    doc.setTextColor(255, 255, 255);
    doc.setFont('times', 'bold');
    doc.setFontSize(9.5);
    doc.text('FLAVOURS', stubX + 19.2, y + 17, { align: 'center' });
    doc.setFontSize(8);
    doc.text('NYE 2026', stubX + 19.2, y + 22, { align: 'center' });

    doc.setTextColor(212, 175, 55);
    doc.setFont('courier', 'bold');
    doc.setFontSize(8);
    doc.text(ticket.ticketCode, stubX + 19.2, y + 34, { align: 'center' });

    doc.setTextColor(245, 242, 235);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(`INR ${ticket.unitPriceInr.toLocaleString('en-IN')}`, stubX + 19.2, y + 43, {
      align: 'center',
    });

    doc.setTextColor(156, 163, 175);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.text('31 DEC 2026', stubX + 19.2, y + 51, { align: 'center' });
    doc.text('GATE STUB', stubX + 19.2, y + 55.5, { align: 'center' });
  }
}

function drawPhysicalBack(
  doc: jsPDF,
  x: number,
  y: number,
  ticket: PhysicalTicketPrintItem,
  event: EventRecord,
  includeStub: boolean,
  withBleed: boolean
): void {
  const bx = withBleed ? x - BLEED_MM : x;
  const by = withBleed ? y - BLEED_MM : y;
  const bw = withBleed ? TICKET_W_MM + BLEED_MM * 2 : TICKET_W_MM;
  const bh = withBleed ? TICKET_H_MM + BLEED_MM * 2 : TICKET_H_MM;

  // Charcoal back background
  doc.setFillColor(18, 18, 22);
  doc.rect(bx, by, bw, bh, 'F');

  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.4);
  doc.rect(x + 2.5, y + 2.5, TICKET_W_MM - 5, TICKET_H_MM - 5);

  const mainW = includeStub ? 114 : TICKET_W_MM;

  if (includeStub) {
    // Note: on duplex print, stub flips horizontally to the left side!
    const stubRightEdge = x + (TICKET_W_MM - mainW);
    doc.setDrawColor(212, 175, 55);
    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.line(stubRightEdge, y + 2.5, stubRightEdge, y + TICKET_H_MM - 2.5);
    doc.setLineDashPattern([], 0);

    doc.setTextColor(212, 175, 55);
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.text(ticket.ticketCode, x + 19.2, y + 28, { align: 'center' });
    doc.setTextColor(156, 163, 175);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.text('RETAIN STUB', x + 19.2, y + 35, { align: 'center' });
  }

  const contentX = includeStub ? x + (TICKET_W_MM - mainW) + 5 : x + 6;
  const contentW = mainW - 10;

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('TERMS, VENUE & ENTRY INSTRUCTIONS', contentX, y + 9.5);

  doc.setTextColor(220, 222, 228);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);

  let cy = y + 13.5;
  const terms = event.terms_and_conditions.slice(0, 2);
  for (const term of terms) {
    const wrapped = doc.splitTextToSize(`• ${term}`, contentW);
    doc.text(wrapped, contentX, cy);
    cy += wrapped.length * 2.9;
  }

  cy += 1.2;
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  doc.text('ENTRY INSTRUCTIONS', contentX, cy);
  cy += 3.2;
  doc.setTextColor(220, 222, 228);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.9);
  const instrText = event.entry_instructions.slice(0, 2).join(' ');
  const instrLines = doc.splitTextToSize(instrText, contentW).slice(0, 2);
  doc.text(instrLines, contentX, cy);
  cy += instrLines.length * 2.9 + 1.2;

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  doc.text('VENUE & TIMINGS', contentX, cy);
  cy += 3.2;

  doc.setTextColor(220, 222, 228);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.9);
  const venueLines = doc.splitTextToSize(
    `${event.venue_name}, ${event.venue_address} | Doors: ${event.doors_open_time}`,
    contentW
  ).slice(0, 2);
  doc.text(venueLines, contentX, cy);

  doc.setTextColor(240, 215, 140);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.text(`Contact: ${event.contact_phone}  |  ${event.contact_email}`, contentX, y + TICKET_H_MM - 5.5);
}

/**
 * Print-ready Single Physical Ticket PDF (6 x 2.5 inches + 3mm bleed + crop marks).
 */
export async function buildSinglePhysicalTicketPdf(
  ticket: PhysicalTicketPrintItem,
  event: EventRecord,
  options: PhysicalPrintOptions = { includeStub: true, includeBack: true }
): Promise<jsPDF> {
  const margin = 8;
  const pageW = TICKET_W_MM + margin * 2;
  const pageH = TICKET_H_MM + margin * 2;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [pageW, pageH],
  });

  const qrDataUrl = await generateQrDataUrl(ticket.qrToken, { width: 260 });

  drawPhysicalFront(doc, margin, margin, ticket, qrDataUrl, event, options.includeStub, true);
  drawCropMarks(doc, margin, margin, TICKET_W_MM, TICKET_H_MM);

  if (options.includeBack) {
    doc.addPage([pageW, pageH], 'landscape');
    drawPhysicalBack(doc, margin, margin, ticket, event, options.includeStub, true);
    drawCropMarks(doc, margin, margin, TICKET_W_MM, TICKET_H_MM);
  }

  return doc;
}

export async function generateSinglePhysicalTicketPdf(
  ticket: PhysicalTicketPrintItem,
  event: EventRecord,
  options: PhysicalPrintOptions = { includeStub: true, includeBack: true }
): Promise<void> {
  const doc = await buildSinglePhysicalTicketPdf(ticket, event, options);
  doc.save(`${ticket.ticketCode}-Physical-Ticket.pdf`);
}

/**
 * Print-ready A4 Sheet PDF (3 tickets per A4 page, 300 GSM spec, bleed, crop marks,
 * plus optional aligned Back pages for duplex printing).
 */
export async function buildA4PhysicalTicketSheetPdf(
  tickets: PhysicalTicketPrintItem[],
  event: EventRecord,
  options: PhysicalPrintOptions = { includeStub: true, includeBack: true }
): Promise<jsPDF> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  if (tickets.length === 0) return doc;

  const perPage = 3;
  const startX = (210 - TICKET_W_MM) / 2; // Centered on 210mm A4 width
  const topMargin = 24;
  const verticalGap = 18;

  for (let offset = 0; offset < tickets.length; offset += perPage) {
    if (offset > 0) doc.addPage('a4', 'portrait');
    const batch = tickets.slice(offset, offset + perPage);

    // Print spec header
    doc.setTextColor(80, 80, 90);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(
      `FLAVOURS MUSICAL NIGHT 2026 — PHYSICAL TICKETS (${batch[0].ticketCode} to ${batch[batch.length - 1].ticketCode}) • FRONT`,
      105,
      11,
      { align: 'center' }
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(
      'Print Spec: 300 GSM Matte/Silk Card Stock • 6 x 2.5 in Trim • 3mm Bleed • Cut Along Crop Marks',
      105,
      15.5,
      { align: 'center' }
    );

    const qrs = await Promise.all(batch.map((t) => generateQrDataUrl(t.qrToken, { width: 240 })));

    batch.forEach((ticket, idx) => {
      const y = topMargin + idx * (TICKET_H_MM + verticalGap);
      drawPhysicalFront(doc, startX, y, ticket, qrs[idx], event, options.includeStub, true);
      drawCropMarks(doc, startX, y, TICKET_W_MM, TICKET_H_MM);
    });

    if (options.includeBack) {
      doc.addPage('a4', 'portrait');
      doc.setTextColor(80, 80, 90);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(
        `FLAVOURS MUSICAL NIGHT 2026 — PHYSICAL TICKETS (${batch[0].ticketCode} to ${batch[batch.length - 1].ticketCode}) • BACK (DUPLEX)`,
        105,
        11,
        { align: 'center' }
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.text('Flip on long edge for duplex alignment • 300 GSM Card Recommended', 105, 15.5, {
        align: 'center',
      });

      batch.forEach((ticket, idx) => {
        const y = topMargin + idx * (TICKET_H_MM + verticalGap);
        drawPhysicalBack(doc, startX, y, ticket, event, options.includeStub, true);
        drawCropMarks(doc, startX, y, TICKET_W_MM, TICKET_H_MM);
      });
    }
  }

  return doc;
}

export async function generateA4PhysicalTicketSheetPdf(
  tickets: PhysicalTicketPrintItem[],
  event: EventRecord,
  options: PhysicalPrintOptions = { includeStub: true, includeBack: true },
  filename = 'Flavours-2026-Physical-Tickets-A4.pdf'
): Promise<void> {
  if (tickets.length === 0) return;
  const doc = await buildA4PhysicalTicketSheetPdf(tickets, event, options);
  doc.save(filename);
}
