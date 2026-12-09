import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Layers,
  Printer,
  Download,
  UserPlus,
  AlertTriangle,
  Search,
  RefreshCw,
  X,
} from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { useEvent } from '../../context/EventContext';
import { api } from '../../lib/api';
import { formatINR } from '../../lib/formatters';
import {
  generateA4PhysicalTicketSheetPdf,
  generateSinglePhysicalTicketPdf,
} from '../../lib/pdf/physicalTicketPdf';
import type { InventoryStatus, PaymentMethod, PhysicalInventoryRecord } from '../../types/database';

export function PhysicalInventoryPage() {
  const { event } = useEvent();
  const [items, setItems] = useState<PhysicalInventoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | InventoryStatus>('ALL');
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);

  const [includeStub, setIncludeStub] = useState(true);
  const [includeBack, setIncludeBack] = useState(true);

  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignName, setAssignName] = useState('');
  const [assignMobile, setAssignMobile] = useState('');
  const [assignEmail, setAssignEmail] = useState('');
  const [assignMethod, setAssignMethod] = useState<PaymentMethod>('CASH');
  const [assignTxRef, setAssignTxRef] = useState('');
  const [assignMarkPaid, setAssignMarkPaid] = useState(true);
  const [assignHandedOver, setAssignHandedOver] = useState(true);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ items: PhysicalInventoryRecord[] }>('/inventory');
      setItems(res.items);
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  const counts = useMemo(() => {
    return {
      total: items.length,
      available: items.filter((i) => i.status === 'AVAILABLE').length,
      sold: items.filter((i) => i.status === 'SOLD').length,
      reserved: items.filter((i) => i.status === 'RESERVED').length,
      damaged: items.filter((i) => i.status === 'DAMAGED').length,
      cancelled: items.filter((i) => i.status === 'CANCELLED').length,
      printed: items.filter((i) => i.printed_count > 0).length,
    };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (statusFilter !== 'ALL' && i.status !== statusFilter) return false;
      if (!q) return true;
      return (
        i.ticket_code.toLowerCase().includes(q) ||
        (i.customer?.full_name ?? '').toLowerCase().includes(q) ||
        (i.customer?.mobile ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, search, statusFilter]);

  const handleGenerateQuota = async () => {
    if (!event.id) return;
    setBusy(true);
    setFeedback(null);
    try {
      const data = await api.post<{ created: number; total_inventory: number }>(
        '/inventory/generate',
        { event_id: event.id }
      );
      setFeedback(
        `Inventory synchronized: ${data.created} newly generated, ${data.total_inventory} total physical passes (FLV-P-0001 to FLV-P-${String(event.physical_ticket_quota).padStart(4, '0')}).`
      );
      await loadInventory();
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const recordPrintAudit = async (codes: string[]) => {
    if (codes.length === 0) return;
    await api.post('/inventory/prints', { ticket_codes: codes });
    await loadInventory();
  };

  const handlePrintSingle = async (item: PhysicalInventoryRecord) => {
    if (!item.ticket?.qr_token) return;
    setBusy(true);
    await generateSinglePhysicalTicketPdf(
      {
        ticketCode: item.ticket_code,
        qrToken: item.ticket.qr_token,
        unitPriceInr: item.ticket.unit_price_inr,
      },
      event,
      { includeStub, includeBack }
    );
    await recordPrintAudit([item.ticket_code]);
    setBusy(false);
  };

  const handlePrintA4Batch = async (subset: PhysicalInventoryRecord[], filename: string) => {
    const printable = subset.filter((i) => i.ticket?.qr_token);
    if (printable.length === 0) return;
    setBusy(true);
    setFeedback(`Generating print-ready PDF for ${printable.length} ticket(s)...`);
    await generateA4PhysicalTicketSheetPdf(
      printable.map((i) => ({
        ticketCode: i.ticket_code,
        qrToken: i.ticket!.qr_token,
        unitPriceInr: i.ticket!.unit_price_inr,
      })),
      event,
      { includeStub, includeBack },
      filename
    );
    await recordPrintAudit(printable.map((i) => i.ticket_code));
    setFeedback(
      `Downloaded print PDF for ${printable.length} ticket(s). Note: Printing does NOT mark tickets as sold.`
    );
    setBusy(false);
  };

  const toggleSelect = (code: string) => {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event.id || selectedCodes.length === 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      const data = await api.post<{ assigned_count: number; booking_reference: string }>(
        '/inventory/assign',
        {
          event_id: event.id,
          ticket_codes: selectedCodes,
          full_name: assignName.trim(),
          mobile: assignMobile.trim(),
          email: assignEmail.trim() || null,
          payment_method: assignMethod,
          transaction_reference: assignTxRef.trim() || null,
          mark_paid: assignMarkPaid,
          mark_handed_over: assignMarkPaid && assignHandedOver,
        }
      );
      setFeedback(
        `Assigned ${data.assigned_count} ticket(s) under booking ${data.booking_reference}.`
      );
      setShowAssignModal(false);
      setSelectedCodes([]);
      setAssignName('');
      setAssignMobile('');
      setAssignEmail('');
      setAssignTxRef('');
      await loadInventory();
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleMarkDamaged = async (code: string) => {
    const reason = window.prompt(`Enter reason for marking ${code} as DAMAGED:`, 'Misprint / Torn');
    if (reason === null) return;
    setBusy(true);
    try {
      await api.post('/inventory/damaged', { ticket_code: code, reason });
      setFeedback(`${code} marked DAMAGED and QR voided.`);
      await loadInventory();
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Series FLV-P-0001 to FLV-P-{String(event.physical_ticket_quota).padStart(4, '0')}
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">
            Physical Ticket Inventory
          </h1>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {items.length < event.physical_ticket_quota && (
            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateQuota}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0A0A0C] hover:bg-[#F0D78C] disabled:opacity-50"
            >
              <Layers className="h-4 w-4" />
              Sync {event.physical_ticket_quota} Physical Tickets
            </button>
          )}
          {items.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                handlePrintA4Batch(items, `Flavours-2026-Physical-Tickets-A4.pdf`)
              }
              className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/50 bg-[#141418] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#F0D78C] hover:bg-[#1C1C22] disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              Download All {items.length} (A4 PDF)
            </button>
          )}
          <button
            type="button"
            onClick={loadInventory}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2.5 text-xs text-neutral-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Total Quota', val: `${counts.total} / ${event.physical_ticket_quota}`, cls: 'text-white' },
          { label: 'Available', val: counts.available, cls: 'text-emerald-400' },
          { label: 'Sold', val: counts.sold, cls: 'text-[#D4AF37]' },
          { label: 'Reserved', val: counts.reserved, cls: 'text-amber-400' },
          { label: 'Damaged', val: counts.damaged, cls: 'text-rose-400' },
          {
            label: 'Cancelled / Printed',
            val: `${counts.cancelled} / ${counts.printed}`,
            cls: 'text-sky-400',
          },
        ].map((stat) => (
          <div key={stat.label} className="luxury-card rounded-xl p-4">
            <p className="text-[11px] uppercase tracking-wider text-neutral-400">{stat.label}</p>
            <p className={`mt-1 text-xl font-bold ${stat.cls}`}>{stat.val}</p>
          </div>
        ))}
      </div>

      <div className="luxury-card rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-5 text-xs text-neutral-300">
          <span className="font-semibold text-[#D4AF37] uppercase tracking-wider">
            Print Spec (6×2.5 in, 300 GSM):
          </span>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeStub}
              onChange={(e) => setIncludeStub(e.target.checked)}
              className="accent-[#D4AF37]"
            />
            Detachable Counterfoil Stub
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeBack}
              onChange={(e) => setIncludeBack(e.target.checked)}
              className="accent-[#D4AF37]"
            />
            Include Duplex Back Side
          </label>
        </div>

        {selectedCodes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#F0D78C] font-medium">
              {selectedCodes.length} selected
            </span>
            <button
              type="button"
              onClick={() => setShowAssignModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-[#0A0A0C]"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Assign / Sell Selected
            </button>
            <button
              type="button"
              onClick={() =>
                handlePrintA4Batch(
                  items.filter((i) => selectedCodes.includes(i.ticket_code)),
                  'Flavours-Selected-Physical-Tickets-A4.pdf'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 px-3.5 py-2 text-xs font-semibold text-[#F0D78C]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Selected (A4)
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-neutral-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search FLV-P-0001 or customer..."
            className="w-full rounded-lg border border-neutral-800 bg-[#141418] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-neutral-500 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | InventoryStatus)}
          className="rounded-lg border border-neutral-800 bg-[#141418] px-3.5 py-2.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
        >
          <option value="ALL">All Statuses</option>
          <option value="AVAILABLE">Available</option>
          <option value="RESERVED">Reserved</option>
          <option value="SOLD">Sold</option>
          <option value="DAMAGED">Damaged</option>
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
                <th className="px-3 py-3.5 w-10">Sel</th>
                <th className="px-4 py-3.5">Ticket ID</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Printed</th>
                <th className="px-4 py-3.5">Assigned Customer</th>
                <th className="px-4 py-3.5">Entry</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">
                    {loading
                      ? 'Loading physical ticket inventory...'
                      : 'No physical tickets generated yet. Click "Sync Physical Tickets".'}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-[#1C1C22]/50">
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={selectedCodes.includes(item.ticket_code)}
                        onChange={() => toggleSelect(item.ticket_code)}
                        className="accent-[#D4AF37]"
                      />
                    </td>
                    <td className="px-4 py-3 font-mono-code font-semibold text-[#D4AF37]">
                      {item.ticket_code}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-400">{item.printed_count}×</td>
                    <td className="px-4 py-3 text-xs">
                      {item.customer ? (
                        <div>
                          <p className="font-medium text-white">{item.customer.full_name}</p>
                          <p className="text-neutral-400">{item.customer.mobile}</p>
                        </div>
                      ) : (
                        <span className="text-neutral-600">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-300">
                      {item.ticket?.admitted_count
                        ? 'Checked In'
                        : item.handed_over
                          ? 'Handed Over'
                          : item.status === 'SOLD'
                            ? 'Pending Handover'
                            : 'Not Used'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          title="Download Individual 6×2.5 in Print PDF"
                          onClick={() => handlePrintSingle(item)}
                          className="rounded-md border border-[#D4AF37]/40 p-1.5 text-[#D4AF37] hover:bg-[#D4AF37]/15"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        {item.status === 'AVAILABLE' && (
                          <button
                            type="button"
                            title="Assign & Sell Ticket"
                            onClick={() => {
                              setSelectedCodes([item.ticket_code]);
                              setShowAssignModal(true);
                            }}
                            className="rounded-md border border-emerald-500/40 p-1.5 text-emerald-300 hover:bg-emerald-500/15"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {(item.status === 'AVAILABLE' || item.status === 'RESERVED') && (
                          <button
                            type="button"
                            title="Mark Damaged"
                            onClick={() => handleMarkDamaged(item.ticket_code)}
                            className="rounded-md border border-rose-500/40 p-1.5 text-rose-300 hover:bg-rose-500/15"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {item.status === 'CANCELLED' && (
                          <span
                            title="Cancelled ticket IDs are permanently retired and never recycled"
                            className="text-[10px] uppercase tracking-wider text-neutral-500 px-1.5"
                          >
                            Retired
                          </span>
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

      {showAssignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleAssignSubmit}
            className="luxury-card w-full max-w-lg rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between border-b border-neutral-800 pb-3">
              <div>
                <p className="text-xs uppercase tracking-widest text-[#D4AF37]">
                  Physical Counter Assignment
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-white">
                  Assign {selectedCodes.length} Ticket(s)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                className="text-neutral-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg bg-[#0A0A0C] p-3 text-xs text-[#F0D78C] font-mono-code">
              {selectedCodes.join(', ')} — Total:{' '}
              {formatINR(selectedCodes.length * event.ticket_price_inr)}
            </div>

            <div className="space-y-3">
              <input
                type="text"
                required
                value={assignName}
                onChange={(e) => setAssignName(e.target.value)}
                placeholder="Customer Full Name *"
                className="w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              />
              <input
                type="tel"
                required
                value={assignMobile}
                onChange={(e) => setAssignMobile(e.target.value)}
                placeholder="Customer Mobile Number *"
                className="w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              />
              <input
                type="email"
                value={assignEmail}
                onChange={(e) => setAssignEmail(e.target.value)}
                placeholder="Email (optional)"
                className="w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={assignMethod}
                  onChange={(e) => setAssignMethod(e.target.value as PaymentMethod)}
                  className="rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2.5 text-sm text-white"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                </select>
                <input
                  type="text"
                  value={assignTxRef}
                  onChange={(e) => setAssignTxRef(e.target.value)}
                  placeholder="Receipt / UTR Ref"
                  className="rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-neutral-300">
                <input
                  type="checkbox"
                  checked={assignMarkPaid}
                  onChange={(e) => setAssignMarkPaid(e.target.checked)}
                  className="accent-[#D4AF37]"
                />
                Payment verified &amp; received now (marks tickets SOLD &amp; activates QR)
              </label>
              {assignMarkPaid && (
                <label className="flex items-center gap-2 text-xs text-neutral-300">
                  <input
                    type="checkbox"
                    checked={assignHandedOver}
                    onChange={(e) => setAssignHandedOver(e.target.checked)}
                    className="accent-[#D4AF37]"
                  />
                  Mark physical passes as handed over to customer now
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#D4AF37] py-3 text-xs font-bold uppercase tracking-wider text-[#0A0A0C]"
            >
              {busy ? 'Processing...' : 'Confirm Physical Assignment'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
