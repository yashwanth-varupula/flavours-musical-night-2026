import { jsPDF } from 'jspdf';
import { generateQrDataUrl } from './qrHelper';

export interface DigitalTicketPdfInput {
  ticketNumber: string;
  qrToken: string;
  customerName: string;
  bookingReference: string;
  unitPriceInr?: number;
  restaurantName?: string;
  eventTitle?: string;
  eventDateLabel?: string;
  doorsOpenTime?: string;
  venueName?: string;
  venueAddress?: string;
  contactPhone?: string;
  entryInstructions?: string[];
}

// Uploaded final ticket image dimensions: 1024 x 507 px (horizontal landscape)
const TEMPLATE_W_PX = 1024;
const TEMPLATE_H_PX = 507;
const PAGE_W_MM = 210;
const PX_TO_MM = PAGE_W_MM / TEMPLATE_W_PX;
const PAGE_H_MM = TEMPLATE_H_PX * PX_TO_MM;

let cachedTemplateDataUrl: string | null = null;

async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read ticket template image.'));
      reader.readAsDataURL(blob);
    });
  }
  const ab = await blob.arrayBuffer();
  const bytes = new Uint8Array(ab);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

async function loadTemplateDataUrl(): Promise<string> {
  if (cachedTemplateDataUrl) return cachedTemplateDataUrl;

  const res = await fetch('/images/digital-ticket-template.jpg');
  if (!res.ok) {
    throw new Error(`Unable to load digital ticket template image (${res.status}).`);
  }
  const blob = await res.blob();
  cachedTemplateDataUrl = await blobToDataUrl(blob);
  return cachedTemplateDataUrl;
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

export async function generateDigitalTicketsPdf(
  tickets: DigitalTicketPdfInput[],
  filename = 'Flavours-Musical-Night-2026-Tickets.pdf'
): Promise<void> {
  if (tickets.length === 0) return;

  const templateDataUrl = await loadTemplateDataUrl();

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [PAGE_W_MM, PAGE_H_MM],
    compress: true,
  });

  for (let i = 0; i < tickets.length; i++) {
    if (i > 0) doc.addPage([PAGE_W_MM, PAGE_H_MM], 'landscape');
    const t = tickets[i];
    const qrDataUrl = await generateQrDataUrl(t.qrToken, { width: 480 });

    // Preserve exact horizontal ticket design edge-to-edge without rotation
    doc.addImage(templateDataUrl, 'JPEG', 0, 0, PAGE_W_MM, PAGE_H_MM, 'ticket-template', 'FAST');

    // Cream left panel fields (calibrated to 1024x507 uploaded image)
    drawFittedText(doc, t.customerName, 123.5 * PX_TO_MM, 212.5 * PX_TO_MM, 90.5 * PX_TO_MM, 7.4, 4.4);
    drawFittedText(doc, t.ticketNumber, 102 * PX_TO_MM, 254.5 * PX_TO_MM, 112 * PX_TO_MM, 7.6, 5.2);
    drawFittedText(doc, t.bookingReference, 130 * PX_TO_MM, 294.5 * PX_TO_MM, 84 * PX_TO_MM, 7.0, 4.6);

    // Replace sample QR inside rounded gold box with real unique QR code
    doc.setFillColor(255, 255, 255);
    doc.rect(34.5 * PX_TO_MM, 341.5 * PX_TO_MM, 87 * PX_TO_MM, 87 * PX_TO_MM, 'F');
    doc.addImage(qrDataUrl, 'PNG', 35.5 * PX_TO_MM, 342.5 * PX_TO_MM, 85 * PX_TO_MM, 85 * PX_TO_MM);
  }

  doc.save(filename);
}
