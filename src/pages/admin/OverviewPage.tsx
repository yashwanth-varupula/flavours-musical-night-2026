import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Ticket,
  Clock,
  IndianRupee,
  Users,
  RefreshCw,
  QrCode,
  PhoneCall,
  CalendarCheck,
  CreditCard,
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Flavours Musical Night 2026
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Dashboard</h1>
        </div>
        <button
          type="button"
          onClick={loadStats}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-700 px-4 py-2.5 text-xs font-medium text-neutral-300 hover:border-[#D4AF37]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading && !stats ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="luxury-card h-28 animate-pulse rounded-2xl p-5" />
          ))}
        </div>
      ) : stats ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="luxury-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-neutral-400">
                Total Revenue
              </p>
              <IndianRupee className="h-4 w-4 text-[#D4AF37]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#D4AF37]">
              {formatINR(stats.total_revenue_inr)}
            </p>
            <p className="mt-1 text-xs text-neutral-400">
              {stats.confirmed_bookings} confirmed bookings
            </p>
          </div>

          <div className="luxury-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-neutral-400">
                Tickets Sold
              </p>
              <Ticket className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-3xl font-bold text-emerald-400">{stats.total_tickets_sold}</p>
            <p className="mt-1 text-xs text-neutral-400">
              {stats.digital_sold} Digital • {stats.physical_sold} Physical ({stats.physical_available}{' '}
              avail)
            </p>
          </div>

          <div className="luxury-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-neutral-400">
                Pending Payments
              </p>
              <Clock className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-2 text-3xl font-bold text-amber-400">{stats.pending_payments}</p>
            <p className="mt-1 text-xs text-neutral-400">Awaiting restaurant confirmation</p>
          </div>

          <div className="luxury-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-neutral-400">
                Guests Checked In
              </p>
              <Users className="h-4 w-4 text-[#F0D78C]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-white">
              {stats.guests_checked_in}{' '}
              <span className="text-base font-normal text-neutral-400">
                / {stats.total_tickets_sold}
              </span>
            </p>
            <p className="mt-1 text-xs text-neutral-400">Validated at entrance gate</p>
          </div>
        </div>
      ) : null}

      {/* Quick Actions */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          to="/admin/add-booking"
          className="luxury-card rounded-2xl p-6 flex items-center gap-4 transition-colors hover:border-[#D4AF37]/60"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#D4AF37] text-[#0A0A0C] shrink-0">
            <PhoneCall className="h-6 w-6" />
          </div>
          <div>
            <p className="text-base font-bold text-white">Add Phone or Walk-in Booking</p>
            <p className="mt-0.5 text-sm text-neutral-400">
              Create counter or telephone bookings and issue physical passes.
            </p>
          </div>
        </Link>

        <Link
          to="/admin/payments"
          className="luxury-card rounded-2xl p-6 flex items-center gap-4 transition-colors hover:border-[#D4AF37]/60"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D4AF37]/40 bg-[#141418] text-[#D4AF37] shrink-0">
            <CreditCard className="h-6 w-6" />
          </div>
          <div>
            <p className="text-base font-bold text-white">Confirm Restaurant Payments</p>
            <p className="mt-0.5 text-sm text-neutral-400">
              Search Pay-at-Restaurant reservations and confirm payment.
            </p>
          </div>
        </Link>

        <Link
          to="/admin/tickets"
          className="luxury-card rounded-2xl p-6 flex items-center gap-4 transition-colors hover:border-[#D4AF37]/60"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D4AF37]/40 bg-[#141418] text-[#D4AF37] shrink-0">
            <QrCode className="h-6 w-6" />
          </div>
          <div>
            <p className="text-base font-bold text-white">Validate &amp; Search Tickets</p>
            <p className="mt-0.5 text-sm text-neutral-400">
              Open QR gate scanner or search all digital &amp; physical passes.
            </p>
          </div>
        </Link>

        <Link
          to="/admin/bookings"
          className="luxury-card rounded-2xl p-6 flex items-center gap-4 transition-colors hover:border-[#D4AF37]/60"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D4AF37]/40 bg-[#141418] text-[#D4AF37] shrink-0">
            <CalendarCheck className="h-6 w-6" />
          </div>
          <div>
            <p className="text-base font-bold text-white">View All Bookings</p>
            <p className="mt-0.5 text-sm text-neutral-400">
              Review all online, phone, and walk-in bookings in one place.
            </p>
          </div>
        </Link>
      </div>
    </div>
  );
}
