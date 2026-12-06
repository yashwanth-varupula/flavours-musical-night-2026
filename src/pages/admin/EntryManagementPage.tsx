import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { api } from '../../lib/api';
import { formatISTDateTime } from '../../lib/formatters';
import type { EntryLogRecord } from '../../types/database';

export function EntryManagementPage() {
  const [logs, setLogs] = useState<EntryLogRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ logs: EntryLogRecord[] }>('/scanner/logs');
      setLogs(res.logs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const totalAdmitted = logs
    .filter((l) => l.scan_result === 'APPROVED')
    .reduce((acc, l) => acc + l.guests_admitted, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Live Gate Audit
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Entry Management</h1>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-lg border border-[#D4AF37]/30 bg-[#141418] px-4 py-2 text-xs">
            Total Admitted (Logged): <strong className="text-[#D4AF37]">{totalAdmitted}</strong>
          </div>
          <button
            type="button"
            onClick={loadLogs}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="luxury-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-800 bg-[#0A0A0C] text-[11px] uppercase tracking-wider text-neutral-400">
              <tr>
                <th className="px-4 py-3.5">Timestamp (IST)</th>
                <th className="px-4 py-3.5">Ticket ID</th>
                <th className="px-4 py-3.5">Booking / Guest</th>
                <th className="px-4 py-3.5">Admitted</th>
                <th className="px-4 py-3.5">Result</th>
                <th className="px-4 py-3.5">Verified By</th>
                <th className="px-4 py-3.5">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/80">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">
                    {loading ? 'Loading entry logs...' : 'No gate scans recorded yet.'}
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id} className="hover:bg-[#1C1C22]/50">
                    <td className="px-4 py-3 text-xs text-neutral-300">
                      {formatISTDateTime(l.scanned_at)}
                    </td>
                    <td className="px-4 py-3 font-mono-code text-xs font-semibold text-[#D4AF37]">
                      {l.ticket?.ticket_number ?? 'UNKNOWN'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-white">
                        {l.booking?.customer?.full_name ?? '—'}
                      </p>
                      <p className="text-neutral-400">{l.booking?.booking_reference ?? '—'}</p>
                    </td>
                    <td className="px-4 py-3 font-bold text-white">{l.guests_admitted}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={l.scan_result} />
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-300">
                      {l.staff?.profile?.full_name ?? l.staff?.employee_code ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-400">{l.notes ?? '—'}</td>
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
