import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, Download, Share2, RefreshCw } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { useEvent } from '../../context/EventContext';
import { api } from '../../lib/api';
import {
  buildShareableTicketUrl,
  buildWhatsAppShareUrl,
  formatEventDate,
  formatINR,
  formatISTDateTime,
} from '../../lib/formatters';
import { generateDigitalTicketsPdf } from '../../lib/pdf/digitalTicketPdf';

interface DigitalTicketRow {
  id: string;
  ticket_number: string;
  qr_token: string;
  unit_price_inr: number;
  status: string;
  admitted_count: number;
  issued_at: string | null;
  checked_in_at: string | null;
  customer?: { full_name: string; mobile: string; email?: string | null } | null;
  booking?: { booking_reference: string; source?: string; payment_status?: string } | null;
  payment?: {
    payment_method?: string;
    payment_sub_method?: string | null;
    receipt_number?: string | null;
    razorpay_payment_id?: string | null;
  } | null;
}

interface DigitalAllocationStats {
  digital_allocation: number;
  digital_sequence_used: number;
  digital_active: number;
  digital_checked_in: number;
  digital_cancelled: number;
  digital_pending_qty: number;
  digital_remaining_bookable: number;
}

export function DigitalTicketsPage() {
  const { event } = useEvent();
  const [tickets, setTickets] = useState<DigitalTicketRow[]>([]);
  const [allocation, setAllocation] = useState<DigitalAllocationStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{
        tickets: DigitalTicketRow[];
        allocation: DigitalAllocationStats | null;
      }>('/tickets/digital');
      setTickets(res.tickets);
      setAllocation(res.allocation);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter(
      (t) =>
        t.ticket_number.toLowerCase().includes(q) ||
        (t.booking?.booking_reference ?? '').toLowerCase().includes(q) ||
        (t.customer?.full_name ?? '').toLowerCase().includes(q) ||
        (t.customer?.mobile ?? '').toLowerCase().includes(q) ||
        (t.payment?.receipt_number ?? '').toLowerCase().includes(q)
    );
  }, [tickets, search]);

  const handleDownloadOne = async (t: DigitalTicketRow) => {
    await generateDigitalTicketsPdf(
      [
        {
          ticketNumber: t.ticket_number,
          qrToken: t.qr_token,
          customerName: t.customer?.full_name ?? 'Guest',
          bookingReference: t.booking?.booking_reference ?? 'DIRECT',
          unitPriceInr: t.unit_price_inr,
          restaurantName: event.restaurant_name,
          eventTitle: event.event_title,
          eventDateLabel: formatEventDate(event.event_date),
          doorsOpenTime: event.doors_open_time,
          venueName: event.venue_name,
          venueAddress: event.venue_address,
          contactPhone: event.contact_phone,
          entryInstructions: event.entry_instructions,
        },
      ],
      `${t.ticket_number}.pdf`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Series FLV-D-0001 to FLV-D-{String(event.digital_ticket_capacity).padStart(4, '0')}
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">
            Digital Ticket Inventory
          </h1>
        </div>
        <button
          type="button"
          onClick={loadTickets}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3.5 py-2 text-xs text-neutral-300 hover:border-[#D4AF37]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          {
            label: 'Allocation',
            val: allocation?.digital_allocation ?? event.digital_ticket_capacity,
            cls: 'text-white',
          },
          {
            label: 'Remaining',
            val: allocation?.digital_remaining_bookable ?? event.digital_ticket_capacity,
            cls: 'text-emerald-400',
          },
          {
            label: 'Active',
            val: allocation?.digital_active ?? 0,
            cls: 'text-[#D4AF37]',
          },
          {
            label: 'Checked In',
            val: allocation?.digital_checked_in ?? 0,
            cls: 'text-sky-400',
          },
          {
            label: 'Pending Online',
            val: allocation?.digital_pending_qty ?? 0,
            cls: 'text-amber-400',
          },
          {
            label: 'Cancelled',
            val: allocation?.digital_cancelled ?? 0,
            cls: 'text-rose-400',
          },
        ].map((stat) => (
          <div key={stat.label} className="luxury-card rounded-xl p-4">
            <p className="text-[11px] uppercase tracking-wider text-neutral-400">{stat.label}</p>
            <p className={`mt-1 text-xl font-bold ${stat.cls}`}>{stat.val}</p>
          </div>
        ))}
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-3 h-4 w-4 text-neutral-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search FLV-D-0001, booking ref, receipt #, customer..."
          className="w-full rounded-lg border border-neutral-800 bg-[#141418] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-neutral-500 focus:border-[#D4AF37] focus:outline-none"
        />
      </div>

      <div className="luxury-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-800 bg-[#0A0A0C] text-[11px] uppercase tracking-wider text-neutral-400">
              <tr>
                <th className="px-4 py-3.5">Ticket ID</th>
                <th className="px-4 py-3.5">Booking &amp; Receipt</th>
                <th className="px-4 py-3.5">Customer</th>
                <th className="px-4 py-3.5">Price</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Issued</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">
                    {loading ? 'Loading digital tickets...' : 'No digital tickets issued yet.'}
                  </td>
                </tr>
              ) : (
                filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-[#1C1C22]/50">
                    <td className="px-4 py-3.5 font-mono-code font-semibold text-[#D4AF37]">
                      {t.ticket_number}
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <p className="font-mono-code text-neutral-200">
                        {t.booking?.booking_reference ?? '—'}
                      </p>
                      <p className="text-neutral-500">
                        {t.payment?.receipt_number ?? t.payment?.payment_sub_method ?? '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-white">{t.customer?.full_name}</p>
                      <p className="text-xs text-neutral-400">{t.customer?.mobile}</p>
                    </td>
                    <td className="px-4 py-3.5 text-white">{formatINR(t.unit_price_inr)}</td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="px-4 py-3.5 text-xs text-neutral-400">
                      {formatISTDateTime(t.issued_at)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          title="Download PDF"
                          onClick={() => handleDownloadOne(t)}
                          className="rounded-md border border-[#D4AF37]/40 p-1.5 text-[#D4AF37] hover:bg-[#D4AF37]/15"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <a
                          title="Share via WhatsApp"
                          href={buildWhatsAppShareUrl({
                            customerName: t.customer?.full_name ?? 'Guest',
                            ticketNumber: t.ticket_number,
                            ticketUrl: buildShareableTicketUrl(t.qr_token),
                            eventTitle: event.event_title,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-md border border-emerald-500/40 p-1.5 text-emerald-300 hover:bg-emerald-500/15"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
