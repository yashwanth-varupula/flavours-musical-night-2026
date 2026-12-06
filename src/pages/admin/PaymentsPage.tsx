import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, XCircle, RefreshCw, ShieldAlert } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { api } from '../../lib/api';
import { formatINR, formatISTDateTime } from '../../lib/formatters';
import type { PaymentStatus } from '../../types/database';

interface PaymentJoinRow {
  id: string;
  booking_id: string;
  idempotency_key: string;
  payment_method: string;
  amount_inr: number;
  status: PaymentStatus;
  transaction_reference: string | null;
  razorpay_payment_id: string | null;
  verified_at: string | null;
  created_at: string;
  booking?: {
    id: string;
    booking_reference: string;
    status: string;
    customer?: { full_name: string; mobile: string } | null;
  } | null;
}

export function PaymentsPage() {
  const [payments, setPayments] = useState<PaymentJoinRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [feedback, setFeedback] = useState<string | null>(null);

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
    if (statusFilter === 'ALL') return payments;
    return payments.filter((p) => p.status === statusFilter);
  }, [payments, statusFilter]);

  const handleConfirm = async (p: PaymentJoinRow) => {
    const ref = window.prompt(
      `Verify ${p.payment_method} payment of ${formatINR(p.amount_inr)} for ${p.booking?.booking_reference}. Enter bank/UTR reference:`,
      p.transaction_reference ?? ''
    );
    if (ref === null) return;
    try {
      await api.post(`/bookings/${p.booking_id}/confirm`, {
        payment_method: p.payment_method,
        transaction_reference: ref || null,
      });
      setFeedback(`Payment verified for ${p.booking?.booking_reference}.`);
      await loadPayments();
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    }
  };

  const handleReject = async (p: PaymentJoinRow) => {
    const reason = window.prompt('Rejection reason (e.g. UTR not found in bank statement):');
    if (reason === null) return;
    try {
      await api.post(`/bookings/${p.booking_id}/reject-or-cancel`, {
        action: 'REJECT_PAYMENT',
        reason: reason || 'Payment verification failed',
      });
      setFeedback(`Payment rejected for ${p.booking?.booking_reference}.`);
      await loadPayments();
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Financial Verification
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Payment Management</h1>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | PaymentStatus)}
            className="rounded-lg border border-neutral-800 bg-[#141418] px-3 py-2 text-xs text-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="PAID">Paid</option>
            <option value="FAILED">Failed</option>
            <option value="REFUNDED">Refunded</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <button
            type="button"
            onClick={loadPayments}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 flex items-start gap-3 text-xs text-amber-200">
        <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
        <p>
          <strong>Security Policy:</strong> Never confirm UPI payments from customer screenshots
          alone. Always verify settlement directly in the Flavours bank/UPI merchant app or
          Razorpay dashboard before clicking Verify.
        </p>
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
                <th className="px-4 py-3.5">Method</th>
                <th className="px-4 py-3.5">Amount</th>
                <th className="px-4 py-3.5">Reference / Gateway ID</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Date</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-neutral-500">
                    {loading ? 'Loading payments...' : 'No payment records found.'}
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-[#1C1C22]/50">
                    <td className="px-4 py-3.5 font-mono-code font-semibold text-[#D4AF37]">
                      {p.booking?.booking_reference ?? '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-white">{p.booking?.customer?.full_name}</p>
                      <p className="text-xs text-neutral-400">{p.booking?.customer?.mobile}</p>
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-neutral-200">
                      {p.payment_method}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-white">
                      {formatINR(p.amount_inr)}
                    </td>
                    <td className="px-4 py-3.5 font-mono-code text-xs text-neutral-300">
                      {p.razorpay_payment_id || p.transaction_reference || '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3.5 text-xs text-neutral-400">
                      {formatISTDateTime(p.created_at)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex justify-end gap-1.5">
                        {p.status === 'PENDING' && p.booking?.status !== 'CANCELLED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleConfirm(p)}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Verify
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReject(p)}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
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
    </div>
  );
}
