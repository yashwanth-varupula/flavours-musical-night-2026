import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  CheckCircle2,
  XCircle,
  Ban,
  Download,
  Eye,
  Mail,
  RefreshCw,
  X,
} from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { useEvent } from '../../context/EventContext';
import { API_BASE_URL, api, getAuthToken } from '../../lib/api';
import { formatEventDate, formatINR, formatISTDateTime } from '../../lib/formatters';
import { generateDigitalTicketsPdf } from '../../lib/pdf/digitalTicketPdf';
import type { BookingRecord, PaymentStatus, TicketRecord } from '../../types/database';

export function BookingsPage() {
  const { event } = useEvent();
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [selected, setSelected] = useState<BookingRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ bookings: BookingRecord[] }>('/bookings');
      setBookings(res.bookings);
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (paymentFilter !== 'ALL' && b.payment_status !== paymentFilter) return false;
      if (!q) return true;
      return (
        b.booking_reference.toLowerCase().includes(q) ||
        (b.customer?.full_name ?? '').toLowerCase().includes(q) ||
        (b.customer?.mobile ?? '').toLowerCase().includes(q) ||
        (b.customer_email ?? b.customer?.email ?? '').toLowerCase().includes(q)
      );
    });
  }, [bookings, search, paymentFilter]);

  const handleConfirmPayment = async (b: BookingRecord) => {
    const txRef = window.prompt(
      `Confirm payment for ${b.booking_reference} (${formatINR(b.total_amount_inr)}). Enter verified UTR/Receipt Ref (optional):`,
      b.payments?.[0]?.transaction_reference ?? ''
    );
    if (txRef === null) return;

    setBusyId(b.id);
    setFeedback(null);
    try {
      await api.post(`/bookings/${b.id}/confirm`, {
        payment_method: b.payments?.[0]?.payment_method ?? null,
        transaction_reference: txRef || null,
      });
      setFeedback(`Payment confirmed and tickets activated for ${b.booking_reference}.`);
      await loadBookings();
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectOrCancel = async (
    b: BookingRecord,
    action: 'REJECT_PAYMENT' | 'CANCEL_BOOKING'
  ) => {
    const label = action === 'REJECT_PAYMENT' ? 'reject payment for' : 'cancel';
    const reason = window.prompt(`Enter reason to ${label} ${b.booking_reference}:`);
    if (reason === null) return;

    setBusyId(b.id);
    setFeedback(null);
    try {
      await api.post(`/bookings/${b.id}/reject-or-cancel`, {
        action,
        reason: reason || null,
      });
      setFeedback(`${action.replace('_', ' ')} completed for ${b.booking_reference}.`);
      await loadBookings();
      setSelected(null);
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadTickets = async (b: BookingRecord, singleTicket?: TicketRecord) => {
    const activeTickets = singleTicket
      ? [singleTicket]
      : (b.tickets ?? []).filter((t) => t.status === 'ACTIVE' || t.status === 'CHECKED_IN');
    if (activeTickets.length === 0) {
      setFeedback('No active tickets issued for this booking yet.');
      return;
    }

    const filename = singleTicket
      ? `${singleTicket.ticket_number}.pdf`
      : `${b.booking_reference}-Tickets.pdf`;
    const querySuffix = singleTicket ? `?ticketId=${encodeURIComponent(singleTicket.id)}` : '';

    setBusyId(b.id);
    setFeedback(null);
    try {
      const token = getAuthToken();
      if (token) {
        const res = await fetch(`${API_BASE_URL}/bookings/${b.id}/tickets-pdf${querySuffix}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          return;
        }
      }

      await generateDigitalTicketsPdf(
        activeTickets.map((t) => ({
          ticketNumber: t.ticket_number,
          qrToken: t.qr_token,
          customerName: t.guest_name || b.customer?.full_name || 'Guest',
          bookingReference: b.booking_reference,
          unitPriceInr: t.unit_price_inr,
          restaurantName: event.restaurant_name,
          eventTitle: event.event_title,
          eventDateLabel: formatEventDate(event.event_date),
          doorsOpenTime: event.doors_open_time,
          venueName: event.venue_name,
          venueAddress: event.venue_address,
          contactPhone: event.contact_phone,
          entryInstructions: event.entry_instructions,
        })),
        filename
      );
    } catch (err) {
      setFeedback(`Error downloading PDF: ${(err as Error).message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleResendEmail = async (b: BookingRecord) => {
    const targetEmail = b.customer_email || b.customer?.email || '';
    if (!targetEmail) {
      setFeedback(`No email address is recorded for ${b.booking_reference}.`);
      return;
    }
    setBusyId(b.id);
    setFeedback(null);
    try {
      await api.post(`/bookings/${b.id}/resend-email`, {
        app_origin: window.location.origin,
      });
      setFeedback(`Ticket PDF email sent to ${targetEmail} for ${b.booking_reference}.`);
      const res = await api.get<{ bookings: BookingRecord[] }>('/bookings');
      setBookings(res.bookings);
      if (selected?.id === b.id) {
        const updated = res.bookings.find((item) => item.id === b.id) ?? null;
        setSelected(updated);
      }
    } catch (err) {
      setFeedback(`Email resend failed: ${(err as Error).message}`);
      await loadBookings();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Reservation Operations
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Booking Management</h1>
        </div>
        <button
          type="button"
          onClick={loadBookings}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3.5 py-2 text-xs text-neutral-300 hover:border-[#D4AF37]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-neutral-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ref, customer name, mobile, email..."
            className="w-full rounded-lg border border-neutral-800 bg-[#141418] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-neutral-500 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value as 'ALL' | PaymentStatus)}
          className="rounded-lg border border-neutral-800 bg-[#141418] px-3.5 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
        >
          <option value="ALL">All Payment Statuses</option>
          <option value="PENDING">Pending</option>
          <option value="PAID">Paid</option>
          <option value="FAILED">Failed</option>
          <option value="REFUNDED">Refunded</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      {feedback && (
        <div className="rounded-lg border border-[#D4AF37]/40 bg-[#141418] px-4 py-3 text-xs text-[#F0D78C]">
          {feedback}
        </div>
      )}

      <div className="luxury-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-800 bg-[#0A0A0C] text-[11px] uppercase tracking-wider text-neutral-400">
              <tr>
                <th className="px-4 py-3.5">Booking Ref</th>
                <th className="px-4 py-3.5">Customer</th>
                <th className="px-4 py-3.5">Type / Qty</th>
                <th className="px-4 py-3.5">Amount</th>
                <th className="px-4 py-3.5">Payment</th>
                <th className="px-4 py-3.5">Email Status</th>
                <th className="px-4 py-3.5">Created</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-neutral-500">
                    {loading ? 'Loading bookings...' : 'No matching bookings found.'}
                  </td>
                </tr>
              ) : (
                filtered.map((b) => {
                  const customerEmail = b.customer_email || b.customer?.email || null;
                  const emailStatus = b.email_delivery_status ?? 'PENDING';
                  return (
                  <tr key={b.id} className="hover:bg-[#1C1C22]/50">
                    <td className="px-4 py-3.5 font-mono-code font-semibold text-[#D4AF37]">
                      {b.booking_reference}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-white">{b.customer?.full_name}</p>
                      <p className="text-xs text-neutral-400">{b.customer?.mobile}</p>
                      {customerEmail && (
                        <p className="text-xs text-neutral-400 break-all">{customerEmail}</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-neutral-300">
                      {b.ticket_type} • <strong>{b.quantity}</strong>
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-white">
                      {formatINR(b.total_amount_inr)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-col gap-1 items-start">
                        <StatusBadge status={b.payment_status} />
                        <span className="text-[11px] text-neutral-500">
                          {b.payments?.[0]?.payment_method ?? '—'}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-col gap-1 items-start">
                        <StatusBadge status={emailStatus} />
                        {b.email_sent_at ? (
                          <span className="text-[11px] text-neutral-500">
                            {formatISTDateTime(b.email_sent_at)}
                          </span>
                        ) : b.email_error ? (
                          <span className="text-[11px] text-rose-400 max-w-[160px] truncate" title={b.email_error}>
                            {b.email_error}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-neutral-400">
                      {formatISTDateTime(b.created_at)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          title="View Details & Ticket History"
                          onClick={() => setSelected(b)}
                          className="rounded-md border border-neutral-700 p-1.5 text-neutral-300 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {b.payment_status !== 'PAID' && b.status !== 'CANCELLED' && (
                          <>
                            <button
                              type="button"
                              title="Confirm Payment"
                              disabled={busyId === b.id}
                              onClick={() => handleConfirmPayment(b)}
                              className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-1.5 text-emerald-300 hover:bg-emerald-500/20"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Reject Payment"
                              disabled={busyId === b.id}
                              onClick={() => handleRejectOrCancel(b, 'REJECT_PAYMENT')}
                              className="rounded-md border border-amber-500/40 bg-amber-500/10 p-1.5 text-amber-300 hover:bg-amber-500/20"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        {b.payment_status === 'PAID' && (
                          <>
                            <button
                              type="button"
                              title="Resend Ticket Email"
                              disabled={busyId === b.id || !customerEmail}
                              onClick={() => handleResendEmail(b)}
                              className="rounded-md border border-sky-500/40 bg-sky-500/10 p-1.5 text-sky-300 hover:bg-sky-500/20 disabled:opacity-40"
                            >
                              <Mail className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Download Tickets PDF"
                              disabled={busyId === b.id}
                              onClick={() => handleDownloadTickets(b)}
                              className="rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-1.5 text-[#D4AF37] hover:bg-[#D4AF37]/20"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        {b.status !== 'CANCELLED' && (
                          <button
                            type="button"
                            title="Cancel Booking"
                            disabled={busyId === b.id}
                            onClick={() => handleRejectOrCancel(b, 'CANCEL_BOOKING')}
                            className="rounded-md border border-rose-500/40 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="luxury-card w-full max-w-2xl rounded-2xl p-6 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between border-b border-neutral-800 pb-4">
              <div>
                <p className="text-xs uppercase tracking-widest text-[#D4AF37]">
                  Booking &amp; Ticket History
                </p>
                <h2 className="mt-1 font-mono-code text-xl font-bold text-white">
                  {selected.booking_reference}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-neutral-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-neutral-500">Customer</p>
                <p className="font-medium text-white">{selected.customer?.full_name}</p>
                <p className="text-xs text-neutral-400">{selected.customer?.mobile}</p>
                {(selected.customer_email || selected.customer?.email) && (
                  <p className="text-xs text-neutral-300 break-all">
                    {selected.customer_email || selected.customer?.email}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-neutral-500">Order Status</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  <StatusBadge status={selected.status} />
                  <StatusBadge status={selected.payment_status} />
                </div>
                <p className="mt-2 text-xs text-neutral-400">
                  Source: {selected.source} • Amount: {formatINR(selected.total_amount_inr)}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-800 bg-[#0A0A0C] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-neutral-500">Email Delivery Status</p>
                  <div className="mt-1 flex items-center gap-2">
                    <StatusBadge status={selected.email_delivery_status ?? 'PENDING'} />
                    {selected.email_sent_at && (
                      <span className="text-xs text-neutral-400">
                        Sent {formatISTDateTime(selected.email_sent_at)}
                      </span>
                    )}
                  </div>
                  {selected.email_error && (
                    <p className="mt-1.5 text-xs text-rose-400">Error: {selected.email_error}</p>
                  )}
                </div>

                {selected.payment_status === 'PAID' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === selected.id || !(selected.customer_email || selected.customer?.email)}
                      onClick={() => handleResendEmail(selected)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/20 disabled:opacity-40"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      Resend Ticket Email
                    </button>
                    <button
                      type="button"
                      disabled={busyId === selected.id}
                      onClick={() => handleDownloadTickets(selected)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-2 text-xs font-bold text-[#0A0A0C] hover:bg-[#F0D78C] disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download PDF
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                Issued Tickets ({selected.tickets?.length ?? 0})
              </p>
              <div className="mt-2 space-y-2">
                {(selected.tickets ?? []).length === 0 ? (
                  <p className="text-xs text-neutral-500">No tickets issued yet.</p>
                ) : (
                  selected.tickets?.map((t) => (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-mono-code font-semibold text-[#D4AF37]">
                          {t.ticket_number}
                        </span>
                        <p className="mt-0.5 text-white font-medium">
                          {t.guest_name || selected.customer?.full_name || 'Guest'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-neutral-400">
                          {t.admitted_count > 0 ? 'Entered (1/1)' : 'Ready (0/1)'}
                        </span>
                        <StatusBadge status={t.status} />
                        {(t.status === 'ACTIVE' || t.status === 'CHECKED_IN') && (
                          <button
                            type="button"
                            title={`Download ${t.ticket_number} PDF`}
                            disabled={busyId === selected.id}
                            onClick={() => handleDownloadTickets(selected, t)}
                            className="rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-1.5 text-[#D4AF37] hover:bg-[#D4AF37]/20"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
