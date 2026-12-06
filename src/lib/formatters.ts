export const TICKET_PRICE_INR = 1559;

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function calculateTicketTotal(quantity: number, unitPrice = TICKET_PRICE_INR): number {
  if (!Number.isFinite(quantity) || quantity < 1) return 0;
  return Math.floor(quantity) * unitPrice;
}

export function formatISTDateTime(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(isoString));
}

export function formatEventDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00+05:30`);
  if (Number.isNaN(d.getTime())) return '31 December 2026';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function buildShareableTicketUrl(qrToken: string): string {
  const origin =
    (import.meta.env.VITE_APP_URL as string | undefined)?.replace(/\/$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  return `${origin}/ticket/${encodeURIComponent(qrToken)}`;
}

export function buildWhatsAppShareUrl(params: {
  customerName: string;
  ticketNumber: string;
  ticketUrl: string;
  eventTitle?: string;
}): string {
  const text = [
    `FLAVOURS RESTAURANT — ${params.eventTitle ?? "NEW YEAR'S EVE MUSICAL NIGHT 2026"}`,
    `31 December 2026 | Gudivada, Andhra Pradesh`,
    ``,
    `Guest: ${params.customerName}`,
    `Ticket ID: ${params.ticketNumber}`,
    `View & Download QR Pass: ${params.ticketUrl}`,
  ].join('\n');

  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildUpiDeepLink(params: {
  upiId: string;
  merchantName: string;
  amountInr: number;
  bookingReference: string;
}): string {
  const qs = new URLSearchParams({
    pa: params.upiId,
    pn: params.merchantName,
    am: String(params.amountInr),
    cu: 'INR',
    tn: `Flavours NYE 2026 ${params.bookingReference}`,
  });
  return `upi://pay?${qs.toString()}`;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): void {
  const escapeCell = (val: string | number | null | undefined): string => {
    const str = val == null ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
