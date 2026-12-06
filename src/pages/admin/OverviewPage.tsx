import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Printer,
  Ticket,
  CheckCircle2,
  Clock,
  XCircle,
  IndianRupee,
  Users,
  Layers,
  RefreshCw,
  QrCode,
} from 'lucide-react';
import { useEvent } from '../../context/EventContext';
import { api } from '../../lib/api';
import { formatINR } from '../../lib/formatters';
import type { DashboardStats } from '../../types/database';

export function OverviewPage() {
  const { event } = useEvent();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const qs = event.id ? `?event_id=${encodeURIComponent(event.id)}` : '';
      const res = await api.get<{ stats: DashboardStats }>(`/reports/stats${qs}`);
      setStats(res.stats);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [event.id]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const cards = stats
    ? [
        {
          label: 'Total Revenue',
          value: formatINR(stats.total_revenue_inr),
          sub: 'Verified paid orders',
          icon: IndianRupee,
          accent: 'text-[#D4AF37]',
        },
        {
          label: 'Total Tickets Sold',
          value: String(stats.total_tickets_sold),
          sub: `${stats.physical_sold} Physical • ${stats.digital_sold} Digital`,
          icon: Ticket,
          accent: 'text-emerald-400',
        },
        {
          label: 'Physical Printed',
          value: `${stats.physical_printed_tickets} / ${stats.physical_total_inventory}`,
          sub: 'Printing does not mark sold',
          icon: Printer,
          accent: 'text-neutral-200',
        },
        {
          label: 'Available Physical',
          value: String(stats.physical_available),
          sub: `${stats.physical_damaged} Damaged • ${stats.physical_cancelled} Cancelled`,
          icon: Layers,
          accent: 'text-sky-400',
        },
        {
          label: 'Total Bookings',
          value: String(stats.total_bookings),
          sub: `${stats.confirmed_bookings} Confirmed`,
          icon: CheckCircle2,
          accent: 'text-emerald-400',
        },
        {
          label: 'Pending Payments',
          value: String(stats.pending_payments),
          sub: 'Awaiting verification',
          icon: Clock,
          accent: 'text-amber-400',
        },
        {
          label: 'Cancelled Bookings',
          value: String(stats.cancelled_bookings),
          sub: 'Invalidated passes',
          icon: XCircle,
          accent: 'text-rose-400',
        },
        {
          label: 'Guests Checked In',
          value: String(stats.guests_checked_in),
          sub: `Out of ${stats.total_tickets_sold} sold passes`,
          icon: Users,
          accent: 'text-[#F0D78C]',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Command Center
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Event Overview</h1>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/admin/scanner"
            className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0A0A0C] hover:bg-[#F0D78C]"
          >
            <QrCode className="h-4 w-4" />
            Open Gate Scanner
          </Link>
          <button
            type="button"
            onClick={loadStats}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3.5 py-2.5 text-xs text-neutral-300 hover:border-[#D4AF37]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading && !stats ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="luxury-card h-28 animate-pulse rounded-xl p-5" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.label} className="luxury-card rounded-xl p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium uppercase tracking-wider text-neutral-400">
                    {c.label}
                  </p>
                  <Icon className={`h-4 w-4 ${c.accent}`} />
                </div>
                <p className={`mt-2 text-2xl font-bold ${c.accent}`}>{c.value}</p>
                <p className="mt-1 text-xs text-neutral-500">{c.sub}</p>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Link
          to="/admin/inventory"
          className="luxury-card rounded-xl p-5 transition-colors hover:border-[#D4AF37]/50"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
            Physical Inventory
          </p>
          <p className="mt-1 text-sm font-medium text-white">
            Generate &amp; Print 200 Passes (FLV-2026-0001 to 0200)
          </p>
          <p className="mt-1 text-xs text-neutral-400">
            Assign counter tickets, mark damaged, or reissue cancelled passes safely.
          </p>
        </Link>
        <Link
          to="/admin/bookings"
          className="luxury-card rounded-xl p-5 transition-colors hover:border-[#D4AF37]/50"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
            Bookings &amp; Approvals
          </p>
          <p className="mt-1 text-sm font-medium text-white">Verify Pending UPI &amp; Cash Orders</p>
          <p className="mt-1 text-xs text-neutral-400">
            Confirm settlements to activate digital QR passes for guests.
          </p>
        </Link>
        <Link
          to="/admin/reports"
          className="luxury-card rounded-xl p-5 transition-colors hover:border-[#D4AF37]/50"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
            Analytics &amp; Exports
          </p>
          <p className="mt-1 text-sm font-medium text-white">Download CSV &amp; PDF Reports</p>
          <p className="mt-1 text-xs text-neutral-400">
            Daily sales, physical vs digital breakdown, and attendance logs.
          </p>
        </Link>
      </div>
    </div>
  );
}
