import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, AlertTriangle } from 'lucide-react';
import { api } from '../../lib/api';
import { formatINR, formatISTDateTime } from '../../lib/formatters';

interface ReconciliationResponse {
  reconciliation: {
    capacity: {
      physical_quota: number;
      physical_available: number;
      physical_sold: number;
      physical_reserved: number;
      physical_damaged: number;
      physical_cancelled: number;
      physical_handed_over: number;
      physical_pending_unassigned_qty: number;
      physical_remaining_bookable: number;
      digital_allocation: number;
      digital_sequence_used: number;
      digital_active: number;
      digital_checked_in: number;
      digital_cancelled: number;
      digital_pending_qty: number;
      digital_remaining_bookable: number;
      overall_capacity: number | null;
      total_committed_attendance: number;
      overall_remaining: number | null;
    };
    total_paid_inr: number;
    payment_breakdown: Array<{
      method: string;
      paid_count: number;
      paid_inr: number;
      pending_count: number;
      pending_inr: number;
    }>;
    integrity: {
      paid_bookings_without_matching_tickets: Array<{
        booking_reference: string;
        expected: number;
        actual: number;
      }>;
      active_tickets_without_paid_booking: string[];
      duplicate_ticket_numbers: number;
      duplicate_qr_tokens: number;
      paid_physical_awaiting_handover: string[];
    };
    recent_audit_logs: Array<{
      id: string;
      action: string;
      entity_type: string;
      entity_id: string | null;
      metadata: Record<string, unknown>;
      created_at: string;
    }>;
  };
}

export function ReconciliationPage() {
  const [data, setData] = useState<ReconciliationResponse['reconciliation'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<ReconciliationResponse>('/reports/reconciliation');
      setData(res.reconciliation);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const cap = data?.capacity;
  const integ = data?.integrity;
  const hasAnomalies =
    Boolean(integ) &&
    (integ!.paid_bookings_without_matching_tickets.length > 0 ||
      integ!.active_tickets_without_paid_booking.length > 0 ||
      integ!.duplicate_ticket_numbers > 0 ||
      integ!.duplicate_qr_tokens > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Audit &amp; Inventory Integrity
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Ticket Reconciliation</h1>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3.5 py-2 text-xs text-neutral-300 hover:border-[#D4AF37]"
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

      {data && cap && integ && (
        <>
          <div
            className={`rounded-xl border p-4 flex items-start gap-3 text-xs ${
              hasAnomalies
                ? 'border-rose-500/40 bg-rose-950/25 text-rose-200'
                : 'border-emerald-500/40 bg-emerald-950/20 text-emerald-200'
            }`}
          >
            {hasAnomalies ? (
              <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400" />
            ) : (
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
            )}
            <div className="space-y-1">
              <p className="font-semibold text-sm">
                {hasAnomalies
                  ? 'Reconciliation Anomalies Detected'
                  : 'All Integrity Checks Passed (Zero Duplicate IDs / Zero Unpaid Active Tickets)'}
              </p>
              <p className="opacity-85">
                Duplicate Ticket IDs: {integ.duplicate_ticket_numbers} • Duplicate QR Tokens:{' '}
                {integ.duplicate_qr_tokens} • Paid Bookings Missing Tickets:{' '}
                {integ.paid_bookings_without_matching_tickets.length} • Active Tickets Without
                Paid Booking: {integ.active_tickets_without_paid_booking.length} • Paid Physical
                Awaiting Handover: {integ.paid_physical_awaiting_handover.length}
              </p>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            <div className="luxury-card rounded-xl p-5 space-y-2 text-xs">
              <p className="font-semibold uppercase tracking-wider text-[#D4AF37]">
                Physical Allocation (FLV-P)
              </p>
              <div className="space-y-1.5 text-neutral-300">
                <div className="flex justify-between"><span>Configured Quota</span><strong className="text-white">{cap.physical_quota}</strong></div>
                <div className="flex justify-between"><span>Available Pool</span><strong className="text-emerald-400">{cap.physical_available}</strong></div>
                <div className="flex justify-between"><span>Sold (Active/Used)</span><strong className="text-[#D4AF37]">{cap.physical_sold}</strong></div>
                <div className="flex justify-between"><span>Handed Over</span><strong className="text-sky-400">{cap.physical_handed_over}</strong></div>
                <div className="flex justify-between"><span>Pending Reservations</span><strong className="text-amber-400">{cap.physical_pending_unassigned_qty}</strong></div>
                <div className="flex justify-between"><span>Damaged / Cancelled</span><strong className="text-rose-400">{cap.physical_damaged} / {cap.physical_cancelled}</strong></div>
                <div className="flex justify-between border-t border-neutral-800 pt-1.5"><span>Remaining Bookable</span><strong className="text-white">{cap.physical_remaining_bookable}</strong></div>
              </div>
            </div>

            <div className="luxury-card rounded-xl p-5 space-y-2 text-xs">
              <p className="font-semibold uppercase tracking-wider text-[#D4AF37]">
                Digital Allocation (FLV-D)
              </p>
              <div className="space-y-1.5 text-neutral-300">
                <div className="flex justify-between"><span>Configured Allocation</span><strong className="text-white">{cap.digital_allocation}</strong></div>
                <div className="flex justify-between"><span>Sequence Issued</span><strong className="text-neutral-200">{cap.digital_sequence_used}</strong></div>
                <div className="flex justify-between"><span>Active / Checked In</span><strong className="text-emerald-400">{cap.digital_active} / {cap.digital_checked_in}</strong></div>
                <div className="flex justify-between"><span>Cancelled (Never Recycled)</span><strong className="text-rose-400">{cap.digital_cancelled}</strong></div>
                <div className="flex justify-between"><span>Pending Online Checkouts</span><strong className="text-amber-400">{cap.digital_pending_qty}</strong></div>
                <div className="flex justify-between border-t border-neutral-800 pt-1.5"><span>Remaining Bookable</span><strong className="text-white">{cap.digital_remaining_bookable}</strong></div>
              </div>
            </div>

            <div className="luxury-card rounded-xl p-5 space-y-2 text-xs">
              <p className="font-semibold uppercase tracking-wider text-[#D4AF37]">
                Event Attendance &amp; Revenue
              </p>
              <div className="space-y-1.5 text-neutral-300">
                <div className="flex justify-between"><span>Committed Attendance</span><strong className="text-white">{cap.total_committed_attendance}</strong></div>
                <div className="flex justify-between"><span>Overall Event Capacity</span><strong className="text-white">{cap.overall_capacity ?? 'Not Capped'}</strong></div>
                <div className="flex justify-between"><span>Overall Seats Remaining</span><strong className="text-emerald-400">{cap.overall_remaining ?? '—'}</strong></div>
                <div className="flex justify-between border-t border-neutral-800 pt-1.5"><span>Verified Revenue</span><strong className="text-base text-[#D4AF37]">{formatINR(data.total_paid_inr)}</strong></div>
              </div>
            </div>
          </div>

          <div className="luxury-card rounded-xl p-5">
            <h2 className="font-display text-xl font-semibold text-white mb-4">
              Payment Method Settlement Breakdown
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-neutral-800 text-neutral-400 uppercase">
                  <tr>
                    <th className="py-2.5">Payment Method</th>
                    <th className="py-2.5">Verified Count</th>
                    <th className="py-2.5">Verified Amount</th>
                    <th className="py-2.5">Pending Count</th>
                    <th className="py-2.5 text-right">Pending Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/70">
                  {data.payment_breakdown.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-neutral-500">
                        No payment records found.
                      </td>
                    </tr>
                  ) : (
                    data.payment_breakdown.map((row) => (
                      <tr key={row.method}>
                        <td className="py-2.5 font-semibold text-white">{row.method}</td>
                        <td className="py-2.5 text-emerald-400">{row.paid_count}</td>
                        <td className="py-2.5 font-semibold text-[#D4AF37]">{formatINR(row.paid_inr)}</td>
                        <td className="py-2.5 text-amber-400">{row.pending_count}</td>
                        <td className="py-2.5 text-right text-neutral-300">{formatINR(row.pending_inr)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="luxury-card rounded-xl p-5">
            <h2 className="font-display text-xl font-semibold text-white mb-4">
              Recent Audit Trail
            </h2>
            <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
              {data.recent_audit_logs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2"
                >
                  <div>
                    <span className="font-mono-code font-semibold text-[#D4AF37]">{log.action}</span>
                    <span className="ml-2 text-neutral-400">
                      {log.entity_type} {log.entity_id ? `(${log.entity_id})` : ''}
                    </span>
                  </div>
                  <span className="text-neutral-500">{formatISTDateTime(log.created_at)}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
