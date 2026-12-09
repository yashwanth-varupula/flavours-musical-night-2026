import { jsPDF } from 'jspdf';
import { formatISTDateTime } from '../formatters';

export interface PaymentReceiptPdfInput {
  receiptNumber: string;
  bookingReference: string;
  customerName: string;
  customerMobile: string;
  customerEmail?: string | null;
  restaurantName: string;
  eventTitle: string;
  eventDateLabel: string;
  venueName: string;
  venueAddress: string;
  quantity: number;
  unitPriceInr: number;
  totalAmountInr: number;
  paymentMethodLabel: string;
  transactionReference?: string | null;
  verifiedAtIso?: string | null;
  ticketNumbers: string[];
}

export function generatePaymentReceiptPdf(input: PaymentReceiptPdfInput): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  doc.setFillColor(10, 10, 12);
  doc.rect(0, 0, 210, 297, 'F');

  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.8);
  doc.rect(14, 14, 182, 269);

  doc.setFillColor(20, 20, 24);
  doc.rect(18, 18, 174, 40, 'F');
  doc.line(18, 58, 192, 58);

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(input.restaurantName.toUpperCase(), 24, 30);

  doc.setTextColor(255, 255, 255);
  doc.setFont('times', 'bold');
  doc.setFontSize(22);
  doc.text('OFFICIAL PAYMENT RECEIPT', 24, 42);

  doc.setTextColor(240, 215, 140);
  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.text(input.receiptNumber, 186, 42, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(180, 184, 192);
  doc.text(`${input.eventTitle} • ${input.eventDateLabel}`, 24, 51);

  let y = 72;
  const row = (label: string, value: string, highlight = false) => {
    doc.setTextColor(156, 163, 175);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(label, 24, y);

    doc.setTextColor(highlight ? 212 : 245, highlight ? 175 : 242, highlight ? 55 : 235);
    doc.setFont(highlight ? 'helvetica' : 'helvetica', 'bold');
    doc.text(value, 186, y, { align: 'right' });
    doc.setDrawColor(40, 40, 48);
    doc.line(24, y + 3.5, 186, y + 3.5);
    y += 11;
  };

  row('Receipt Number', input.receiptNumber, true);
  row('Booking Reference', input.bookingReference, true);
  row('Customer Name', input.customerName);
  row('Mobile Number', input.customerMobile);
  if (input.customerEmail) row('Email Address', input.customerEmail);
  row('Payment Status', 'VERIFIED & PAID', true);
  row('Payment Method', input.paymentMethodLabel);
  if (input.transactionReference) row('Transaction / Gateway ID', input.transactionReference);
  row('Verified At (IST)', formatISTDateTime(input.verifiedAtIso));
  row(
    'Ticket Breakdown',
    `INR ${input.unitPriceInr.toLocaleString('en-IN')} × ${input.quantity} Pass(es)`
  );
  row('Total Amount Paid', `INR ${input.totalAmountInr.toLocaleString('en-IN')}`, true);

  y += 6;
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`ISSUED TICKET IDs (${input.ticketNumbers.length})`, 24, y);
  y += 6;

  doc.setTextColor(245, 242, 235);
  doc.setFont('courier', 'bold');
  doc.setFontSize(10);
  const ticketLines = doc.splitTextToSize(
    input.ticketNumbers.length > 0 ? input.ticketNumbers.join(', ') : 'Assigned at counter',
    162
  );
  doc.text(ticketLines, 24, y);

  doc.setTextColor(140, 144, 154);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`${input.venueName} • ${input.venueAddress}`, 105, 268, { align: 'center' });
  doc.text('This is a system-generated receipt verified by Flavours Musical Night 2026.', 105, 274, {
    align: 'center',
  });

  doc.save(`${input.receiptNumber}-${input.bookingReference}.pdf`);
}
