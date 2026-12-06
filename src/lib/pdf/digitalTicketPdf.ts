import { jsPDF } from 'jspdf';
import { generateQrDataUrl } from './qrHelper';

export interface DigitalTicketPdfInput {
  ticketNumber: string;
  qrToken: string;
  customerName: string;
  bookingReference: string;
  unitPriceInr: number;
  restaurantName: string;
  eventTitle: string;
  eventDateLabel: string;
  doorsOpenTime: string;
  venueName: string;
  venueAddress: string;
  contactPhone: string;
  entryInstructions?: string[];
}

export async function generateDigitalTicketsPdf(
  tickets: DigitalTicketPdfInput[],
  filename = 'Flavours-Musical-Night-2026-Tickets.pdf'
): Promise<void> {
  if (tickets.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  for (let i = 0; i < tickets.length; i++) {
    if (i > 0) doc.addPage();
    const t = tickets[i];
    const qrDataUrl = await generateQrDataUrl(t.qrToken, { width: 360 });

    // Page background
    doc.setFillColor(10, 10, 12);
    doc.rect(0, 0, 210, 297, 'F');

    // Outer luxury gold frame
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.9);
    doc.rect(12, 12, 186, 273);
    doc.setLineWidth(0.3);
    doc.rect(15, 15, 180, 267);

    // Header band
    doc.setFillColor(20, 20, 24);
    doc.rect(18, 18, 174, 48, 'F');
    doc.setDrawColor(212, 175, 55);
    doc.line(18, 66, 192, 66);

    doc.setTextColor(212, 175, 55);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(t.restaurantName.toUpperCase(), 105, 30, { align: 'center' });

    doc.setTextColor(255, 255, 255);
    doc.setFont('times', 'bold');
    doc.setFontSize(24);
    doc.text('MUSICAL NIGHT 2026', 105, 43, { align: 'center' });

    doc.setTextColor(240, 215, 140);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.text(`${t.eventDateLabel.toUpperCase()}  •  DOORS OPEN ${t.doorsOpenTime.toUpperCase()}`, 105, 54, {
      align: 'center',
    });

    // Ticket ID & Pass badge
    doc.setFillColor(28, 28, 34);
    doc.roundedRect(24, 74, 162, 24, 2, 2, 'F');
    doc.setDrawColor(212, 175, 55);
    doc.roundedRect(24, 74, 162, 24, 2, 2, 'S');

    doc.setTextColor(156, 163, 175);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text('UNIQUE TICKET ID', 32, 82);
    doc.text('BOOKING REF', 110, 82);
    doc.text('ADMIT PRICE', 160, 82);

    doc.setTextColor(212, 175, 55);
    doc.setFont('courier', 'bold');
    doc.setFontSize(13);
    doc.text(t.ticketNumber, 32, 91);

    doc.setTextColor(245, 242, 235);
    doc.setFont('courier', 'bold');
    doc.setFontSize(11);
    doc.text(t.bookingReference, 110, 91);

    doc.setTextColor(212, 175, 55);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(`INR ${t.unitPriceInr.toLocaleString('en-IN')}`, 160, 91);

    // Guest & Event details
    doc.setTextColor(156, 163, 175);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('GUEST NAME', 24, 112);

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(t.customerName, 24, 120);

    doc.setTextColor(156, 163, 175);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('EVENT VENUE', 24, 134);

    doc.setTextColor(245, 242, 235);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.text(t.venueName, 24, 141);

    doc.setTextColor(180, 184, 192);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const addrLines = doc.splitTextToSize(t.venueAddress, 160);
    doc.text(addrLines, 24, 147);

    // QR Code Center Panel
    doc.setFillColor(20, 20, 24);
    doc.roundedRect(55, 162, 100, 74, 3, 3, 'F');
    doc.setDrawColor(212, 175, 55);
    doc.roundedRect(55, 162, 100, 74, 3, 3, 'S');

    // White QR container for maximum scanner reliability
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(77, 169, 56, 56, 2, 2, 'F');
    doc.addImage(qrDataUrl, 'PNG', 79, 171, 52, 52);

    doc.setTextColor(212, 175, 55);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('PRESENT THIS QR AT FLAVOURS ENTRY GATE', 105, 232, { align: 'center' });

    // Entry instructions
    doc.setDrawColor(50, 50, 60);
    doc.line(24, 244, 186, 244);

    doc.setTextColor(212, 175, 55);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('ENTRY GUIDELINES', 24, 251);

    doc.setTextColor(180, 184, 192);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const instructions = t.entryInstructions?.length
      ? t.entryInstructions
      : [
          'Valid for 1 person admission on 31 December 2026.',
          'Each QR code is cryptographically unique and verified at entry.',
          `Support: ${t.contactPhone}`,
        ];
    let y = 257;
    for (const line of instructions.slice(0, 3)) {
      const wrapped = doc.splitTextToSize(`• ${line}`, 160);
      doc.text(wrapped, 24, y);
      y += wrapped.length * 4.5;
    }

    doc.setTextColor(120, 124, 134);
    doc.setFontSize(7.5);
    doc.text(
      `Pass ${i + 1} of ${tickets.length}  •  Flavours Restaurant, Gudivada, Andhra Pradesh`,
      105,
      278,
      { align: 'center' }
    );
  }

  doc.save(filename);
}
