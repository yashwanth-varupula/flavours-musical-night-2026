import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, XCircle, RefreshCw, Search, X } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { useEvent } from '../../context/EventContext';
import { api } from '../../lib/api';
import { formatINR, formatISTDateTime } from '../../lib/formatters';
import type { PaymentMethod, PaymentStatus } from '../../types/database';

interface PaymentJoinRow {
  id: string;
  booking_id: string;
  receipt_number?: string | null;
  payment_method: PaymentMethod;
  payment_instrument_summary?: string | null;
  amount_inr: number;
  status: PaymentStatus;
  transaction_reference: string | null;
  razorpay_payment_id: string | null;
  created_at: string;
  booking?: {
    id: string;
    booking_reference: string;
    source?: string;
    ticket_type?: string;
    quantity?: number;
    status: string;
    customer?: { full_name: string; mobile: string } | null;
  } | null;
}

export function PaymentsPage() {
  const { refreshEvent } = useEvent();
  const [payments, setPayments] = useState<PaymentJoinRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'ALL' | 'PAID' | 'FAILED'>('PENDING');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const [confirmRow, setConfirmRow] = useState<PaymentJoinRow | null>(null);
  const [confirmMethod, setConfirmMethod] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [confirmRef, setConfirmRef] = useState('');
  const [confirmHandover, setConfirmHandover] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ payments: PaymentJoinRow[] }>('/payments');
      setPayments(res.payments);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (statusFilter === 'PENDING' && p.booking?.status === 'CANCELLED') return false;
      if (!q) return true;
      return (
        (p.booking?.booking_reference ?? '').toLowerCase().includes(q) ||
        (p.booking?.customer?.full_name ?? '').toLowerCase().includes(q) ||
        (p.booking?.customer?.mobile ?? '').toLowerCase().includes(q) ||
        (p.receipt_number ?? '').toLowerCase().includes(q)
      );
    });
  }, [payments, statusFilter, search]);

  const openConfirmModal = (p: PaymentJoinRow) => {
    setConfirmRow(p);
    setConfirmMethod('CASH');
    setConfirmRef(p.transaction_reference ?? '');
    setConfirmHandover(true);
  };

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmRow) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.post<{ ticketNumbers?: string[]; receiptNumber?: string }>(
        `/bookings/${confirmRow.booking_id}/confirm`,
        {
          payment_method: confirmMethod,
          transaction_reference: confirmRef.trim() || null,
          mark_handed_over: confirmHandover,
        }
      );
      setFeedback(
        `Payment confirmed for ${confirmRow.booking?.booking_reference}${
          res.ticketNumbers?.length ? ` — Assigned: ${res.ticketNumbers.join(', ')}` : ''
        }.`
      );
      setConfirmRow(null);
      await Promise.all([loadPayments(), refreshEvent()]);
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (p: PaymentJoinRow) => {
    const reason = window.prompt('Reason to cancel/reject this payment:');
    if (reason === null) return;
    try {
      await api.post(`/bookings/${p.booking_id}/reject-or-cancel`, {
        action: 'REJECT_PAYMENT',
        reason: reason || 'Cancelled at restaurant desk',
      });
      setFeedback(`Payment rejected for ${p.booking?.booking_reference}.`);
      await Promise.all([loadPayments(), refreshEvent()]);
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Restaurant Settlement Desk
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Payments</h1>
        </div>
        <button
          type="button"
          onClick={loadPayments}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-700 px-4 py-2.5 text-xs text-neutral-300 hover:border-[#D4AF37]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-neutral-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search mobile number, booking ref, name..."
            className="w-full rounded-xl border border-neutral-800 bg-[#141418] py-3 pl-10 pr-4 text-sm text-white placeholder:text-neutral-500 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {(['PENDING', 'PAID', 'ALL', 'FAILED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                statusFilter === st
                  ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0C]'
                  : 'border-neutral-800 bg-[#141418] text-neutral-300'
              }`}
            >
              {st === 'PENDING' ? 'Pending Restaurant' : st}
            </button>
          ))}
        </div>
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
                <th className="px-4 py-3.5">Booking</th>
                <th className="px-4 py-3.5">Customer</th>
                <th className="px-4 py-3.5">Method</th>
                <th className="px-4 py-3.5">Amount</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Date</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-neutral-500">
                    {loading ? 'Loading payments...' : 'No matching payments found.'}
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-[#1C1C22]/50">
                    <td className="px-4 py-3.5">
                      <p className="font-mono-code font-semibold text-[#D4AF37]">
                        {p.booking?.booking_reference ?? '—'}
                      </p>
                      <p className="text-xs text-neutral-400">
                        {p.booking?.quantity ?? 1} {p.booking?.ticket_type ?? 'PASS'}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-white">{p.booking?.customer?.full_name}</p>
                      <p className="text-xs text-neutral-400">{p.booking?.customer?.mobile}</p>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-neutral-200">
                      <p className="font-medium">{p.payment_method.replace(/_/g, ' ')}</p>
                      {(p.payment_instrument_summary || p.razorpay_payment_id) && (
                        <p className="text-neutral-400">
                          {p.payment_instrument_summary || p.razorpay_payment_id}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-white">
                      {formatINR(p.amount_inr)}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3.5 text-xs text-neutral-400">
                      {formatISTDateTime(p.created_at)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex justify-end gap-2">
                        {p.status === 'PENDING' && p.booking?.status !== 'CANCELLED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openConfirmModal(p)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-2 text-xs font-bold text-[#0A0A0C] hover:bg-[#F0D78C]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReject(p)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-xs font-medium text-rose-300"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </>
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

      {confirmRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleConfirmSubmit}
            className="luxury-card w-full max-w-md rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between border-b border-neutral-800 pb-3">
              <div>
                <p className="text-xs uppercase tracking-widest text-[#D4AF37]">
                  Confirm Restaurant Payment
                </p>
                <h2 className="mt-1 font-mono-code text-xl font-bold text-white">
                  {confirmRow.booking?.booking_reference}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setConfirmRow(null)}
                className="text-neutral-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl bg-[#0A0A0C] p-3.5 text-sm">
              <p className="font-semibold text-white">
                {confirmRow.booking?.customer?.full_name} ({confirmRow.booking?.customer?.mobile})
              </p>
              <p className="mt-1 text-neutral-300">
                Amount Due: <strong className="text-[#D4AF37]">{formatINR(confirmRow.amount_inr)}</strong>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-neutral-400">Payment Mode</label>
                <select
                  value={confirmMethod}
                  onChange={(e) => setConfirmMethod(e.target.value as typeof confirmMethod)}
                  className="mt-1 w-full rounded-xl border border-neutral-800 bg-[#0A0A0C] px-3 py-2.5 text-sm text-white"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-neutral-400">Receipt / UTR Ref</label>
                <input
                  type="text"
                  value={confirmRef}
                  onChange={(e) => setConfirmRef(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-xl border border-neutral-800 bg-[#0A0A0C] px-3 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            {confirmRow.booking?.ticket_type === 'PHYSICAL' && (
              <label className="flex items-center gap-2.5 text-sm text-neutral-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmHandover}
                  onChange={(e) => setConfirmHandover(e.target.checked)}
                  className="h-4 w-4 accent-[#D4AF37]"
                />
                Assign physical tickets &amp; mark handed over
              </label>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#D4AF37] py-3.5 text-sm font-bold uppercase tracking-wider text-[#0A0A0C]"
            >
              {busy ? 'Confirming...' : 'Confirm Payment & Issue Tickets'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
