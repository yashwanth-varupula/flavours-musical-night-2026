import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileText, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api';
import { downloadCsv, formatINR, formatISTDateTime } from '../../lib/formatters';
import { exportReportPdf } from '../../lib/pdf/reportPdf';
import type { BookingRecord, CustomerRecord, TicketRecord } from '../../types/database';

export function ReportsPage() {
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{
        bookings: BookingRecord[];
        tickets: TicketRecord[];
        customers: CustomerRecord[];
      }>('/reports/bundle');
      setBookings(res.bookings);
      setTickets(res.tickets);
      setCustomers(res.customers);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const analytics = useMemo(() => {
    const paidBookings = bookings.filter((b) => b.payment_status === 'PAID');
    const pendingBookings = bookings.filter(
      (b) => b.payment_status === 'PENDING' && b.status !== 'CANCELLED'
    );
    const totalRevenue = paidBookings.reduce((sum, b) => sum + b.total_amount_inr, 0);

    const physicalSold = tickets.filter(
      (t) => t.ticket_kind === 'PHYSICAL' && (t.status === 'ACTIVE' || t.status === 'CHECKED_IN')
    ).length;
    const digitalSold = tickets.filter(
      (t) => t.ticket_kind === 'DIGITAL' && (t.status === 'ACTIVE' || t.status === 'CHECKED_IN')
    ).length;
    const checkedInCount = tickets.reduce((sum, t) => sum + t.admitted_count, 0);

    const dailyMap = new Map<
      string,
      { date: string; bookings: number; tickets: number; revenue: number }
    >();
    for (const b of paidBookings) {
      const dateKey = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
      }).format(new Date(b.confirmed_at || b.created_at));
      const existing = dailyMap.get(dateKey) ?? { date: dateKey, bookings: 0, tickets: 0, revenue: 0 };
      existing.bookings += 1;
      existing.tickets += b.quantity;
      existing.revenue += b.total_amount_inr;
      dailyMap.set(dateKey, existing);
    }

    const sourceMap = new Map<
      string,
      { source: string; bookings: number; tickets: number; revenue: number }
    >();
    for (const b of paidBookings) {
      const existing = sourceMap.get(b.source) ?? {
        source: b.source,
        bookings: 0,
        tickets: 0,
        revenue: 0,
      };
      existing.bookings += 1;
      existing.tickets += b.quantity;
      existing.revenue += b.total_amount_inr;
      sourceMap.set(b.source, existing);
    }

    return {
      totalRevenue,
      physicalSold,
      digitalSold,
      checkedInCount,
      pendingBookings,
      dailySales: Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
      sources: Array.from(sourceMap.values()),
    };
  }, [bookings, tickets]);

  const exportDailySalesCsv = () => {
    downloadCsv(
      'flavours-2026-daily-sales.csv',
      ['Date (IST)', 'Paid Bookings', 'Tickets Sold', 'Revenue (INR)'],
      analytics.dailySales.map((d) => [d.date, d.bookings, d.tickets, d.revenue])
    );
  };

  const exportDailySalesPdf = () => {
    exportReportPdf({
      title: 'Daily Sales & Revenue Report',
      subtitle: 'Flavours Musical Night 2026',
      summaryLines: [
        { label: 'Total Verified Revenue', value: formatINR(analytics.totalRevenue) },
        { label: 'Physical Tickets Sold', value: String(analytics.physicalSold) },
        { label: 'Digital Tickets Sold', value: String(analytics.digitalSold) },
        { label: 'Guests Checked In', value: String(analytics.checkedInCount) },
      ],
      headers: ['Date (IST)', 'Paid Bookings', 'Tickets Sold', 'Revenue (INR)'],
      rows: analytics.dailySales.map((d) => [d.date, d.bookings, d.tickets, d.revenue]),
      filename: 'flavours-2026-daily-sales.pdf',
    });
  };

  const exportPendingPaymentsCsv = () => {
    downloadCsv(
      'flavours-2026-pending-payments.csv',
      ['Booking Ref', 'Customer Name', 'Mobile', 'Qty', 'Amount (INR)', 'Method', 'Created'],
      analytics.pendingBookings.map((b) => [
        b.booking_reference,
        b.customer?.full_name ?? '',
        b.customer?.mobile ?? '',
        b.quantity,
        b.total_amount_inr,
        b.payments?.[0]?.payment_method ?? '',
        formatISTDateTime(b.created_at),
      ])
    );
  };

  const exportCustomersCsv = () => {
    downloadCsv(
      'flavours-2026-customers.csv',
      ['Full Name', 'Mobile', 'Email', 'Created'],
      customers.map((c) => [c.full_name, c.mobile, c.email ?? '', formatISTDateTime(c.created_at)])
    );
  };

  const exportCustomersPdf = () => {
    exportReportPdf({
      title: 'Customer Directory Report',
      subtitle: `Total Customers: ${customers.length}`,
      headers: ['Full Name', 'Mobile', 'Email', 'Registered'],
      rows: customers.map((c) => [
        c.full_name,
        c.mobile,
        c.email ?? '—',
        formatISTDateTime(c.created_at),
      ]),
      filename: 'flavours-2026-customers.pdf',
    });
  };

  const exportAttendanceCsv = () => {
    const issued = tickets.filter((t) => t.status === 'ACTIVE' || t.status === 'CHECKED_IN');
    downloadCsv(
      'flavours-2026-guest-attendance.csv',
      ['Ticket ID', 'Kind', 'Status', 'Admitted', 'Checked In At'],
      issued.map((t) => [
        t.ticket_number,
        t.ticket_kind,
        t.status,
        t.admitted_count,
        formatISTDateTime(t.checked_in_at),
      ])
    );
  };

  const exportAttendancePdf = () => {
    const issued = tickets.filter((t) => t.status === 'ACTIVE' || t.status === 'CHECKED_IN');
    exportReportPdf({
      title: 'Guest Attendance Report',
      subtitle: `Checked In: ${analytics.checkedInCount} / ${issued.length}`,
      headers: ['Ticket ID', 'Kind', 'Status', 'Admitted', 'Checked In At'],
      rows: issued.map((t) => [
        t.ticket_number,
        t.ticket_kind,
        t.status,
        t.admitted_count,
        formatISTDateTime(t.checked_in_at),
      ]),
      filename: 'flavours-2026-attendance.pdf',
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Business Intelligence
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Reports &amp; Analytics</h1>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3.5 py-2 text-xs text-neutral-300"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="luxury-card rounded-xl p-5">
          <p className="text-xs uppercase text-neutral-400">Total Revenue</p>
          <p className="mt-1 text-2xl font-bold text-[#D4AF37]">
            {formatINR(analytics.totalRevenue)}
          </p>
        </div>
        <div className="luxury-card rounded-xl p-5">
          <p className="text-xs uppercase text-neutral-400">Physical vs Digital Sold</p>
          <p className="mt-1 text-2xl font-bold text-white">
            {analytics.physicalSold} <span className="text-sm text-neutral-400">Phys</span> •{' '}
            {analytics.digitalSold} <span className="text-sm text-neutral-400">Dig</span>
          </p>
        </div>
        <div className="luxury-card rounded-xl p-5">
          <p className="text-xs uppercase text-neutral-400">Pending Payments</p>
          <p className="mt-1 text-2xl font-bold text-amber-400">
            {analytics.pendingBookings.length}
          </p>
        </div>
        <div className="luxury-card rounded-xl p-5">
          <p className="text-xs uppercase text-neutral-400">Guest Attendance</p>
          <p className="mt-1 text-2xl font-bold text-emerald-400">
            {analytics.checkedInCount} / {analytics.physicalSold + analytics.digitalSold}
          </p>
        </div>
      </div>

      <div className="luxury-card rounded-xl p-5 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#D4AF37] uppercase">Daily Sales &amp; Revenue</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={exportDailySalesCsv}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-700 py-2 text-xs text-white hover:border-[#D4AF37]"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={exportDailySalesPdf}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#D4AF37] py-2 text-xs font-bold text-[#0A0A0C]"
            >
              <FileText className="h-3.5 w-3.5" /> PDF
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#D4AF37] uppercase">Pending Payments</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={exportPendingPaymentsCsv}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-700 py-2 text-xs text-white hover:border-[#D4AF37]"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#D4AF37] uppercase">Customer List</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={exportCustomersCsv}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-700 py-2 text-xs text-white hover:border-[#D4AF37]"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={exportCustomersPdf}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#D4AF37] py-2 text-xs font-bold text-[#0A0A0C]"
            >
              <FileText className="h-3.5 w-3.5" /> PDF
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#D4AF37] uppercase">Guest Attendance</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={exportAttendanceCsv}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-700 py-2 text-xs text-white hover:border-[#D4AF37]"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={exportAttendancePdf}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#D4AF37] py-2 text-xs font-bold text-[#0A0A0C]"
            >
              <FileText className="h-3.5 w-3.5" /> PDF
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="luxury-card rounded-xl p-5">
          <h2 className="font-display text-xl font-semibold text-white mb-4">Daily Ticket Sales</h2>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-800 text-neutral-400 uppercase">
              <tr>
                <th className="py-2">Date</th>
                <th className="py-2">Bookings</th>
                <th className="py-2">Tickets</th>
                <th className="py-2 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/70">
              {analytics.dailySales.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-neutral-500">
                    No paid sales recorded yet.
                  </td>
                </tr>
              ) : (
                analytics.dailySales.map((d) => (
                  <tr key={d.date}>
                    <td className="py-2.5 text-white">{d.date}</td>
                    <td className="py-2.5 text-neutral-300">{d.bookings}</td>
                    <td className="py-2.5 text-neutral-300">{d.tickets}</td>
                    <td className="py-2.5 text-right font-semibold text-[#D4AF37]">
                      {formatINR(d.revenue)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="luxury-card rounded-xl p-5">
          <h2 className="font-display text-xl font-semibold text-white mb-4">Booking Sources</h2>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-800 text-neutral-400 uppercase">
              <tr>
                <th className="py-2">Source</th>
                <th className="py-2">Bookings</th>
                <th className="py-2">Tickets</th>
                <th className="py-2 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/70">
              {analytics.sources.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-neutral-500">
                    No confirmed booking sources yet.
                  </td>
                </tr>
              ) : (
                analytics.sources.map((s) => (
                  <tr key={s.source}>
                    <td className="py-2.5 font-medium text-white">{s.source}</td>
                    <td className="py-2.5 text-neutral-300">{s.bookings}</td>
                    <td className="py-2.5 text-neutral-300">{s.tickets}</td>
                    <td className="py-2.5 text-right font-semibold text-[#D4AF37]">
                      {formatINR(s.revenue)}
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
