import { jsPDF } from 'jspdf';

export function exportReportPdf(params: {
  title: string;
  subtitle: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  summaryLines?: Array<{ label: string; value: string }>;
  filename: string;
}): void {
  const doc = new jsPDF({
    orientation: params.headers.length > 5 ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  // Header
  doc.setFillColor(10, 10, 12);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('FLAVOURS RESTAURANT — MUSICAL NIGHT 2026', 14, 12);
  doc.setTextColor(245, 242, 235);
  doc.setFontSize(10);
  doc.text(`${params.title}  •  ${params.subtitle}`, 14, 20);

  let y = 36;

  if (params.summaryLines?.length) {
    doc.setFontSize(9);
    params.summaryLines.forEach((item) => {
      doc.setTextColor(100, 100, 110);
      doc.setFont('helvetica', 'normal');
      doc.text(`${item.label}:`, 14, y);
      doc.setTextColor(20, 20, 24);
      doc.setFont('helvetica', 'bold');
      doc.text(item.value, 65, y);
      y += 5.5;
    });
    y += 4;
  }

  const colCount = params.headers.length;
  const tableW = pageW - 28;
  const colW = tableW / colCount;

  const drawHeader = () => {
    doc.setFillColor(20, 20, 24);
    doc.rect(14, y, tableW, 8, 'F');
    doc.setTextColor(212, 175, 55);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    params.headers.forEach((h, idx) => {
      doc.text(String(h).slice(0, 24), 16 + idx * colW, y + 5.3);
    });
    y += 9;
  };

  drawHeader();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);

  params.rows.forEach((row, rIdx) => {
    if (y > pageH - 18) {
      doc.addPage();
      y = 16;
      drawHeader();
    }
    if (rIdx % 2 === 0) {
      doc.setFillColor(248, 248, 250);
      doc.rect(14, y - 4, tableW, 6.5, 'F');
    }
    doc.setTextColor(25, 25, 30);
    row.forEach((cell, cIdx) => {
      doc.text(String(cell ?? '').slice(0, 28), 16 + cIdx * colW, y);
    });
    y += 6.5;
  });

  doc.save(params.filename);
}
