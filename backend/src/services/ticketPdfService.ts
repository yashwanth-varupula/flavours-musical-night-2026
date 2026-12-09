import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';

export interface TicketPdfItem {
  ticketNumber: string;
  qrToken: string;
  customerName: string;
  bookingReference: string;
}

// Uploaded final ticket image dimensions: 1024 x 507 px (horizontal landscape)
const TEMPLATE_W_PX = 1024;
const TEMPLATE_H_PX = 507;
const PAGE_W_MM = 210;
const PX_TO_MM = PAGE_W_MM / TEMPLATE_W_PX;
const PAGE_H_MM = TEMPLATE_H_PX * PX_TO_MM;

let cachedTemplateDataUri: string | null = null;

function resolveTemplatePath(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, '../../assets/digital-ticket-template.jpg'),
    path.resolve(process.cwd(), 'assets/digital-ticket-template.jpg'),
    path.resolve(process.cwd(), 'backend/assets/digital-ticket-template.jpg'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error('Digital ticket template image not found at backend/assets/digital-ticket-template.jpg.');
}

function getTemplateDataUri(): string {
  if (cachedTemplateDataUri) return cachedTemplateDataUri;
  const templatePath = resolveTemplatePath();
  const base64 = fs.readFileSync(templatePath).toString('base64');
  cachedTemplateDataUri = `data:image/jpeg;base64,${base64}`;
  return cachedTemplateDataUri;
}

function drawFittedText(
  doc: jsPDF,
  rawText: string,
  xMm: number,
  baselineYMm: number,
  maxWidthMm: number,
  startFontPt: number,
  minFontPt: number
): void {
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 19, 17);

  let text = rawText.trim() || '-';
  let fontSize = startFontPt;
  doc.setFontSize(fontSize);

  while (fontSize > minFontPt && doc.getTextWidth(text) > maxWidthMm) {
    fontSize = Number((fontSize - 0.3).toFixed(2));
    doc.setFontSize(fontSize);
  }

  if (doc.getTextWidth(text) > maxWidthMm) {
    let base = text;
    while (base.length > 1 && doc.getTextWidth(`${base.trimEnd()}...`) > maxWidthMm) {
      base = base.slice(0, -1);
    }
    text = base.length > 0 ? `${base.trimEnd()}...` : '...';
  }

  doc.text(text, xMm, baselineYMm);
}

/**
 * Generates a print-quality horizontal PDF containing all personalized digital tickets
 * using the official Flavours Musical Night 2026 template image.
 */
export async function generatePersonalizedTicketsPdfBuffer(
  tickets: TicketPdfItem[]
): Promise<Buffer> {
  if (tickets.length === 0) {
    throw new Error('At least one ticket is required to generate PDF.');
  }

  const templateDataUri = getTemplateDataUri();
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [PAGE_W_MM, PAGE_H_MM],
    compress: true,
  });

  for (let i = 0; i < tickets.length; i++) {
    if (i > 0) {
      doc.addPage([PAGE_W_MM, PAGE_H_MM], 'landscape');
    }

    const ticket = tickets[i];
    const qrDataUrl = await QRCode.toDataURL(ticket.qrToken, {
      errorCorrectionLevel: 'H',
      margin: 1,
      width: 480,
      color: {
        dark: '#0A0A0C',
        light: '#FFFFFF',
      },
    });

    // Render exact uploaded horizontal design edge-to-edge without rotation or redesign
    doc.addImage(templateDataUri, 'JPEG', 0, 0, PAGE_W_MM, PAGE_H_MM, 'ticket-template', 'FAST');

    // Cream left panel fields (pixel-calibrated for 1024x507 template)
    drawFittedText(doc, ticket.customerName, 123.5 * PX_TO_MM, 212.5 * PX_TO_MM, 90.5 * PX_TO_MM, 7.4, 4.4);
    drawFittedText(doc, ticket.ticketNumber, 102 * PX_TO_MM, 254.5 * PX_TO_MM, 112 * PX_TO_MM, 7.6, 5.2);
    drawFittedText(doc, ticket.bookingReference, 130 * PX_TO_MM, 294.5 * PX_TO_MM, 84 * PX_TO_MM, 7.0, 4.6);

    // Replace sample QR inside the rounded gold frame with the unique scannable QR code
    doc.setFillColor(255, 255, 255);
    doc.rect(34.5 * PX_TO_MM, 341.5 * PX_TO_MM, 87 * PX_TO_MM, 87 * PX_TO_MM, 'F');
    doc.addImage(
      qrDataUrl,
      'PNG',
      35.5 * PX_TO_MM,
      342.5 * PX_TO_MM,
      85 * PX_TO_MM,
      85 * PX_TO_MM
    );
  }

  return Buffer.from(doc.output('arraybuffer'));
}
