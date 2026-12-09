import { useCallback, useEffect, useState } from 'react';
import { Search, RefreshCw, PackageCheck, QrCode } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { api } from '../../lib/api';
import { formatISTDateTime } from '../../lib/formatters';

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
  handed_over_at: string | null;
  printed_count: number;
  issued_at: string | null;
  checked_in_at: string | null;
  booking_reference: string | null;
  booking_source: string | null;
  booking_status: string | null;
  payment_status: string | null;
  payment_method: string | null;
  receipt_number: string | null;
  razorpay_payment_id: string | null;
  customer_name: string | null;
  customer_mobile: string | null;
}

export function TicketTrackingPage() {
  const [tickets, setTickets] = useState<TrackedTicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'ALL' | 'PHYSICAL' | 'DIGITAL'>('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        q: query.trim(),
        kind: kindFilter,
        status: statusFilter,
      });
      const res = await api.get<{ tickets: TrackedTicketRow[] }>(`/tickets/tracking?${qs.toString()}`);
      setTickets(res.tickets);
    } finally {
      setLoading(false);
    }
  }, [query, kindFilter, statusFilter]);

  useEffect(() => {
    const t = setTimeout(loadTickets, 200);
    return () => clearTimeout(t);
  }, [loadTickets]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Unified Pass Lifecycle
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">
            Ticket Search &amp; Tracking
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

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-lg">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-neutral-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search FLV-P-0001, FLV-D-0001, booking ref, mobile, receipt #..."
            className="w-full rounded-lg border border-neutral-800 bg-[#141418] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-neutral-500 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}
          className="rounded-lg border border-neutral-800 bg-[#141418] px-3.5 py-2.5 text-sm text-white"
        >
          <option value="ALL">All Kinds</option>
          <option value="PHYSICAL">Physical (FLV-P)</option>
          <option value="DIGITAL">Digital (FLV-D)</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-neutral-800 bg-[#141418] px-3.5 py-2.5 text-sm text-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="AVAILABLE">Available</option>
          <option value="ACTIVE">Active</option>
          <option value="CHECKED_IN">Checked In</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="DAMAGED">Damaged</option>
        </select>
      </div>

      <div className="luxury-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-800 bg-[#0A0A0C] text-[11px] uppercase tracking-wider text-neutral-400">
              <tr>
                <th className="px-4 py-3.5">Ticket ID</th>
                <th className="px-4 py-3.5">Kind / Status</th>
                <th className="px-4 py-3.5">Customer</th>
                <th className="px-4 py-3.5">Booking &amp; Receipt</th>
                <th className="px-4 py-3.5">Handover / Entry</th>
                <th className="px-4 py-3.5">Issued</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/80">
              {tickets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                    {loading ? 'Searching tickets...' : 'No matching tickets found.'}
                  </td>
                </tr>
              ) : (
                tickets.map((t) => (
                  <tr key={t.id} className="hover:bg-[#1C1C22]/50">
                    <td className="px-4 py-3.5">
                      <p className="font-mono-code font-semibold text-[#D4AF37]">
                        {t.ticket_number}
                      </p>
                      <p className="font-mono-code text-[10px] text-neutral-500">
                        QR: {t.qr_token.slice(0, 12)}…
                      </p>
                    </td>
                    <td className="px-4 py-3.5 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium text-neutral-300">
                          {t.ticket_kind}
                        </span>
                        <StatusBadge status={t.inventory_status || t.status} />
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      {t.customer_name ? (
                        <>
                          <p className="font-medium text-white">{t.customer_name}</p>
                          <p className="text-neutral-400">{t.customer_mobile}</p>
                        </>
                      ) : (
                        <span className="text-neutral-600">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      {t.booking_reference ? (
                        <>
                          <p className="font-mono-code text-neutral-200">{t.booking_reference}</p>
                          <p className="text-neutral-400">
                            {t.booking_source} • {t.payment_method ?? '—'}
                            {t.receipt_number ? ` • ${t.receipt_number}` : ''}
                          </p>
                        </>
                      ) : (
                        <span className="text-neutral-600">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs space-y-1">
                      {t.ticket_kind === 'PHYSICAL' && t.booking_reference && (
                        <p className="inline-flex items-center gap-1 text-neutral-300">
                          <PackageCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
                          {t.handed_over ? 'Handed Over' : 'Pending Handover'}
                        </p>
                      )}
                      <p className="flex items-center gap-1 text-neutral-400">
                        <QrCode className="h-3.5 w-3.5 text-sky-400" />
                        {t.admitted_count > 0
                          ? `Checked In (${formatISTDateTime(t.checked_in_at)})`
                          : 'Not Checked In'}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-neutral-400">
                      {formatISTDateTime(t.issued_at)}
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
