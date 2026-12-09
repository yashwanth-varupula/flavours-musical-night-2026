import { useCallback, useEffect, useState } from 'react';
import { QrCode, Search, RefreshCw, PackageCheck, Download } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { useEvent } from '../../context/EventContext';
import { api } from '../../lib/api';
import { formatEventDate, formatISTDateTime } from '../../lib/formatters';
import { generateDigitalTicketsPdf } from '../../lib/pdf/digitalTicketPdf';
import { QrScannerPage } from './QrScannerPage';

interface TrackedTicketRow {
  id: string;
  ticket_number: string;
  ticket_kind: 'PHYSICAL' | 'DIGITAL';
  qr_token: string;
  unit_price_inr: number;
  status: string;
  inventory_status: string | null;
  admitted_count: number;
  handed_over: boolean;
  issued_at: string | null;
  checked_in_at: string | null;
  booking_id: string | null;
  booking_reference: string | null;
  payment_status: string | null;
  customer_name: string | null;
  guest_name?: string | null;
  customer_mobile: string | null;
}

export function TicketsPage() {
  const { staff } = useAuth();
  const { event } = useEvent();
  const isEntryOnly = staff?.role_id === 'ENTRY_STAFF';
  const [tab, setTab] = useState<'SCAN' | 'SEARCH'>('SCAN');

  const [tickets, setTickets] = useState<TrackedTicketRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'ALL' | 'PHYSICAL' | 'DIGITAL'>('ALL');
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    if (isEntryOnly) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        q: query.trim(),
        kind: kindFilter,
        status: 'ALL',
      });
      const res = await api.get<{ tickets: TrackedTicketRow[] }>(`/tickets/tracking?${qs.toString()}`);
      setTickets(res.tickets);
    } finally {
      setLoading(false);
    }
  }, [isEntryOnly, query, kindFilter]);

  useEffect(() => {
    if (tab === 'SEARCH' && !isEntryOnly) {
      const timer = setTimeout(loadTickets, 200);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [tab, isEntryOnly, loadTickets]);

  const handleHandover = async (t: TrackedTicketRow) => {
    if (!t.booking_id) return;
    setFeedback(null);
    try {
      await api.post(`/bookings/${t.booking_id}/handover`, {
        ticket_ids: [t.id],
        notes: 'Handed over from Tickets panel',
      });
      setFeedback(`Marked ${t.ticket_number} as handed over.`);
      await loadTickets();
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    }
  };

  const handleDownloadDigitalPdf = async (t: TrackedTicketRow) => {
    await generateDigitalTicketsPdf(
      [
        {
          ticketNumber: t.ticket_number,
          qrToken: t.qr_token,
          customerName: t.guest_name ?? t.customer_name ?? 'Guest',
          bookingReference: t.booking_reference ?? 'DIRECT',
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
            Validation &amp; Registry
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Tickets</h1>
        </div>

        {!isEntryOnly && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('SCAN')}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold uppercase tracking-wider ${
                tab === 'SCAN'
                  ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0C]'
                  : 'border-neutral-800 bg-[#141418] text-neutral-300'
              }`}
            >
              <QrCode className="h-4 w-4" />
              Validate Ticket
            </button>
            <button
              type="button"
              onClick={() => setTab('SEARCH')}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold uppercase tracking-wider ${
                tab === 'SEARCH'
                  ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0C]'
                  : 'border-neutral-800 bg-[#141418] text-neutral-300'
              }`}
            >
              <Search className="h-4 w-4" />
              Search &amp; View
            </button>
          </div>
        )}
      </div>

      {tab === 'SCAN' || isEntryOnly ? (
        <QrScannerPage />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-neutral-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search FLV-0001, FLV-0100, FMN-0100, guest, mobile..."
                className="w-full rounded-xl border border-neutral-800 bg-[#141418] py-3 pl-10 pr-4 text-sm text-white placeholder:text-neutral-500 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}
              className="rounded-xl border border-neutral-800 bg-[#141418] px-3.5 py-3 text-sm text-white"
            >
              <option value="ALL">All Tickets</option>
              <option value="DIGITAL">Online (FLV-0100..0250)</option>
              <option value="PHYSICAL">Physical (FLV-0001..0099)</option>
            </select>

            <button
              type="button"
              onClick={loadTickets}
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-700 px-3.5 py-3 text-xs text-neutral-300"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {feedback && (
            <div className="rounded-xl border border-[#D4AF37]/40 bg-[#141418] px-4 py-3 text-sm text-[#F0D78C]">
              {feedback}
            </div>
          )}

          <div className="luxury-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-neutral-800 bg-[#0A0A0C] text-[11px] uppercase tracking-wider text-neutral-400">
                  <tr>
                    <th className="px-4 py-3.5">Ticket ID</th>
                    <th className="px-4 py-3.5">Type / Status</th>
                    <th className="px-4 py-3.5">Guest</th>
                    <th className="px-4 py-3.5">Entry</th>
                    <th className="px-4 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/80">
                  {tickets.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-neutral-500">
                        {loading ? 'Loading tickets...' : 'No tickets match your search.'}
                      </td>
                    </tr>
                  ) : (
                    tickets.map((t) => (
                      <tr key={t.id} className="hover:bg-[#1C1C22]/50">
                        <td className="px-4 py-3.5">
                          <p className="font-mono-code font-semibold text-[#D4AF37]">
                            {t.ticket_number}
                          </p>
                          <p className="text-xs text-neutral-400">{t.booking_reference ?? '—'}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-neutral-300">{t.ticket_kind}</span>
                            <StatusBadge status={t.inventory_status || t.status} />
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs">
                          {(t.guest_name || t.customer_name) ? (
                            <>
                              <p className="font-medium text-white">{t.guest_name || t.customer_name}</p>
                              <p className="text-neutral-400">{t.customer_mobile}</p>
                            </>
                          ) : (
                            <span className="text-neutral-500">Unassigned</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-neutral-300">
                          {t.admitted_count > 0
                            ? `Checked In (${formatISTDateTime(t.checked_in_at)})`
                            : t.ticket_kind === 'PHYSICAL' && t.booking_id
                              ? t.handed_over
                                ? 'Handed Over'
                                : 'Awaiting Handover'
                              : 'Ready'}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex justify-end gap-2">
                            {t.ticket_kind === 'PHYSICAL' &&
                              t.booking_id &&
                              t.payment_status === 'PAID' &&
                              !t.handed_over && (
                                <button
                                  type="button"
                                  onClick={() => handleHandover(t)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#D4AF37] px-2.5 py-1.5 text-xs font-bold text-[#0A0A0C]"
                                >
                                  <PackageCheck className="h-3.5 w-3.5" />
                                  Hand Over
                                </button>
                              )}
                            {t.ticket_kind === 'DIGITAL' && (
                              <button
                                type="button"
                                onClick={() => handleDownloadDigitalPdf(t)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/40 px-2.5 py-1.5 text-xs text-[#F0D78C]"
                              >
                                <Download className="h-3.5 w-3.5" />
                                PDF
                              </button>
                            )}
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
      )}
    </div>
  );
}
