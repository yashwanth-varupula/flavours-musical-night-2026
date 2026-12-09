import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  PhoneCall,
  UserCheck,
  Clock,
  PackageCheck,
  Search,
  CheckCircle2,
  XCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { useEvent } from '../../context/EventContext';
import { api } from '../../lib/api';
import { formatINR, formatISTDateTime } from '../../lib/formatters';
import type {
  BookingRecord,
  PaymentMethod,
  PhysicalInventoryRecord,
} from '../../types/database';

type DeskTab = 'PENDING' | 'PHONE' | 'WALK_IN' | 'HANDOVER';

export function DeskOperationsPage() {
  const { event, refreshEvent } = useEvent();
  const [tab, setTab] = useState<DeskTab>('PENDING');
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [availablePhysical, setAvailablePhysical] = useState<PhysicalInventoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Confirm Pay-at-Restaurant / Phone modal state
  const [confirmBooking, setConfirmBooking] = useState<BookingRecord | null>(null);
  const [confirmMethod, setConfirmMethod] = useState<PaymentMethod>('CASH');
  const [confirmTxRef, setConfirmTxRef] = useState('');
  const [confirmMarkHandover, setConfirmMarkHandover] = useState(true);
  const [confirmCustomCodes, setConfirmCustomCodes] = useState<string[]>([]);

  // Phone booking form
  const [phoneName, setPhoneName] = useState('');
  const [phoneMobile, setPhoneMobile] = useState('');
  const [phoneEmail, setPhoneEmail] = useState('');
  const [phoneQty, setPhoneQty] = useState(1);
  const [phoneNotes, setPhoneNotes] = useState('');
  const [phonePayNow, setPhonePayNow] = useState(false);
  const [phoneMethod, setPhoneMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER'>('CASH');
  const [phoneTxRef, setPhoneTxRef] = useState('');
  const [phoneHandover, setPhoneHandover] = useState(false);

  // Walk-in booking form
  const [walkName, setWalkName] = useState('');
  const [walkMobile, setWalkMobile] = useState('');
  const [walkEmail, setWalkEmail] = useState('');
  const [walkQty, setWalkQty] = useState(1);
  const [walkMethod, setWalkMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER'>('CASH');
  const [walkTxRef, setWalkTxRef] = useState('');
  const [walkHandover, setWalkHandover] = useState(true);
  const [walkSelectedCodes, setWalkSelectedCodes] = useState<string[]>([]);
  const [walkNotes, setWalkNotes] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [bkRes, invRes] = await Promise.all([
        api.get<{ bookings: BookingRecord[] }>('/bookings'),
        api.get<{ items: PhysicalInventoryRecord[] }>('/inventory'),
      ]);
      setBookings(bkRes.bookings);
      setAvailablePhysical(invRes.items.filter((i) => i.status === 'AVAILABLE'));
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const pendingBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (b.status !== 'PENDING_PAYMENT') return false;
      if (!q) return true;
      return (
        b.booking_reference.toLowerCase().includes(q) ||
        (b.customer?.full_name ?? '').toLowerCase().includes(q) ||
        (b.customer?.mobile ?? '').toLowerCase().includes(q)
      );
    });
  }, [bookings, search]);

  const handoverBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (b.ticket_type !== 'PHYSICAL' || b.status !== 'CONFIRMED' || b.payment_status !== 'PAID') {
        return false;
      }
      const hasPendingHandover = (b.tickets ?? []).some(
        (t) => (t.status === 'ACTIVE' || t.status === 'CHECKED_IN') && !t.handed_over
      );
      if (!hasPendingHandover) return false;
      if (!q) return true;
      return (
        b.booking_reference.toLowerCase().includes(q) ||
        (b.customer?.full_name ?? '').toLowerCase().includes(q) ||
        (b.customer?.mobile ?? '').toLowerCase().includes(q) ||
        (b.tickets ?? []).some((t) => t.ticket_number.toLowerCase().includes(q))
      );
    });
  }, [bookings, search]);

  const openConfirmModal = (b: BookingRecord) => {
    setConfirmBooking(b);
    setConfirmMethod('CASH');
    setConfirmTxRef(b.payments?.[0]?.transaction_reference ?? '');
    setConfirmMarkHandover(true);
    setConfirmCustomCodes([]);
  };

  const toggleConfirmCode = (code: string, maxQty: number) => {
    setConfirmCustomCodes((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= maxQty) return prev;
      return [...prev, code];
    });
  };

  const handleConfirmPendingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmBooking) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.post<{
        ticketsIssued?: number;
        ticketNumbers?: string[];
        receiptNumber?: string;
      }>(`/bookings/${confirmBooking.id}/confirm`, {
        payment_method: confirmMethod,
        transaction_reference: confirmTxRef.trim() || null,
        ...(confirmCustomCodes.length > 0 ? { ticket_codes: confirmCustomCodes } : {}),
        mark_handed_over: confirmMarkHandover,
      });
      setFeedback(
        `Confirmed ${confirmBooking.booking_reference} (${res.receiptNumber ?? 'Paid'}). Assigned: ${
          (res.ticketNumbers ?? []).join(', ') || `${res.ticketsIssued} pass(es)`
        }${confirmMarkHandover ? ' & marked Handed Over.' : '.'}`
      );
      setConfirmBooking(null);
      await Promise.all([loadData(), refreshEvent()]);
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRejectPending = async (b: BookingRecord) => {
    const reason = window.prompt(`Cancel / reject reservation ${b.booking_reference}? Enter reason:`);
    if (reason === null) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api.post(`/bookings/${b.id}/reject-or-cancel`, {
        action: 'CANCEL_BOOKING',
        reason: reason || 'Cancelled at desk',
      });
      setFeedback(`Reservation ${b.booking_reference} cancelled.`);
      await Promise.all([loadData(), refreshEvent()]);
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleHandover = async (b: BookingRecord) => {
    const notes = window.prompt(
      `Confirm physical pass handover for ${b.booking_reference} (${(b.tickets ?? [])
        .map((t) => t.ticket_number)
        .join(', ')}). Optional note:`,
      'Collected at restaurant reception'
    );
    if (notes === null) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.post<{ ticketNumbers: string[] }>(`/bookings/${b.id}/handover`, {
        notes: notes || null,
      });
      setFeedback(`Marked handed over: ${res.ticketNumbers.join(', ')}`);
      await loadData();
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePhoneBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event.id) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.post<{
        booking_reference: string;
        status: string;
        ticket_numbers: string[];
        receipt_number: string | null;
      }>('/bookings/desk', {
        event_id: event.id,
        source: 'PHONE',
        full_name: phoneName.trim(),
        mobile: phoneMobile.trim(),
        email: phoneEmail.trim() || null,
        quantity: phoneQty,
        collect_payment_now: phonePayNow,
        ...(phonePayNow
          ? {
              payment_method: phoneMethod,
              transaction_reference: phoneTxRef.trim() || null,
              mark_handed_over: phoneHandover,
            }
          : {}),
        notes: phoneNotes.trim() || 'Telephone booking',
      });

      setFeedback(
        res.status === 'CONFIRMED'
          ? `Phone booking ${res.booking_reference} confirmed (${res.receipt_number}). Physical passes: ${res.ticket_numbers.join(', ')}`
          : `Phone reservation ${res.booking_reference} created (Pending Payment — no tickets assigned until payment is confirmed).`
      );
      setPhoneName('');
      setPhoneMobile('');
      setPhoneEmail('');
      setPhoneQty(1);
      setPhoneNotes('');
      setPhoneTxRef('');
      setPhonePayNow(false);
      await Promise.all([loadData(), refreshEvent()]);
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateWalkInBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event.id) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.post<{
        booking_reference: string;
        ticket_numbers: string[];
        receipt_number: string | null;
      }>('/bookings/desk', {
        event_id: event.id,
        source: 'WALK_IN',
        full_name: walkName.trim(),
        mobile: walkMobile.trim(),
        email: walkEmail.trim() || null,
        quantity: walkQty,
        collect_payment_now: true,
        payment_method: walkMethod,
        transaction_reference: walkTxRef.trim() || null,
        ...(walkSelectedCodes.length > 0 ? { ticket_codes: walkSelectedCodes } : {}),
        mark_handed_over: walkHandover,
        notes: walkNotes.trim() || 'Walk-in counter booking',
      });

      setFeedback(
        `Walk-in booking ${res.booking_reference} confirmed (${res.receipt_number}). Assigned: ${res.ticket_numbers.join(
          ', '
        )}${walkHandover ? ' • Handed Over' : ''}`
      );
      setWalkName('');
      setWalkMobile('');
      setWalkEmail('');
      setWalkQty(1);
      setWalkTxRef('');
      setWalkSelectedCodes([]);
      setWalkNotes('');
      await Promise.all([loadData(), refreshEvent()]);
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: DeskTab; label: string; count?: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'PENDING', label: 'Pending Reservations & Pay-at-Restaurant', count: pendingBookings.length, icon: Clock },
    { id: 'PHONE', label: 'Create Phone Booking', icon: PhoneCall },
    { id: 'WALK_IN', label: 'Create Walk-in Booking', icon: UserCheck },
    { id: 'HANDOVER', label: 'Physical Pass Handover', count: handoverBookings.length, icon: PackageCheck },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Counter &amp; Telephone Operations
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">
            Desk &amp; Reservations
          </h1>
          <p className="mt-1 text-xs text-neutral-400">
            Available FLV-P Physical Passes: <strong className="text-[#D4AF37]">{availablePhysical.length}</strong> •{' '}
            Bookable after pending reservations:{' '}
            <strong className="text-white">
              {event.capacity?.physical_remaining_bookable ?? availablePhysical.length}
            </strong>
          </p>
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

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors ${
                active
                  ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F0D78C]'
                  : 'border-neutral-800 bg-[#141418] text-neutral-400 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{t.label}</span>
              {typeof t.count === 'number' && (
                <span className="rounded-full bg-[#0A0A0C] px-2 py-0.5 text-[11px] text-[#D4AF37]">
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className="rounded-lg border border-[#D4AF37]/40 bg-[#141418] px-4 py-3 text-xs text-[#F0D78C]">
          {feedback}
        </div>
      )}

      {(tab === 'PENDING' || tab === 'HANDOVER') && (
        <div className="relative max-w-md">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-neutral-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by mobile number, booking ref, customer name..."
            className="w-full rounded-lg border border-neutral-800 bg-[#141418] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-neutral-500 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
      )}

      {tab === 'PENDING' && (
        <div className="luxury-card rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-800 bg-[#0A0A0C] text-[11px] uppercase tracking-wider text-neutral-400">
                <tr>
                  <th className="px-4 py-3.5">Booking Ref</th>
                  <th className="px-4 py-3.5">Source / Type</th>
                  <th className="px-4 py-3.5">Customer</th>
                  <th className="px-4 py-3.5">Qty / Amount</th>
                  <th className="px-4 py-3.5">Created</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/80">
                {pendingBookings.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                      No pending reservations found.
                    </td>
                  </tr>
                ) : (
                  pendingBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-[#1C1C22]/50">
                      <td className="px-4 py-3.5 font-mono-code font-semibold text-[#D4AF37]">
                        {b.booking_reference}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <p className="font-medium text-white">{b.source.replace(/_/g, ' ')}</p>
                        <p className="text-neutral-400">
                          {b.ticket_type} • {b.payments?.[0]?.payment_method ?? 'PENDING'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-white">{b.customer?.full_name}</p>
                        <p className="text-xs text-neutral-400">{b.customer?.mobile}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-white">{b.quantity} Pass(es)</p>
                        <p className="text-xs text-[#D4AF37]">{formatINR(b.total_amount_inr)}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-neutral-400">
                        {formatISTDateTime(b.created_at)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openConfirmModal(b)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Confirm Payment &amp; Assign
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRejectPending(b)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'PHONE' && (
        <form onSubmit={handleCreatePhoneBooking} className="luxury-card rounded-2xl p-6 max-w-2xl space-y-5">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">Create Telephone Booking</h2>
            <p className="mt-1 text-xs text-neutral-400">
              Physical ticket IDs (FLV-P series) are assigned only after payment is recorded. Unpaid phone bookings create a reservation only.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-neutral-400">Customer Name *</label>
              <input
                type="text"
                required
                value={phoneName}
                onChange={(e) => setPhoneName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400">Mobile Number *</label>
              <input
                type="tel"
                required
                value={phoneMobile}
                onChange={(e) => setPhoneMobile(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400">Email (optional)</label>
              <input
                type="email"
                value={phoneEmail}
                onChange={(e) => setPhoneEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400">
                Quantity ({formatINR(event.ticket_price_inr)} each)
              </label>
              <input
                type="number"
                min={1}
                max={25}
                value={phoneQty}
                onChange={(e) => setPhoneQty(Math.max(1, Math.min(25, Number(e.target.value) || 1)))}
                className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-neutral-400">Booking Notes (optional)</label>
            <input
              type="text"
              value={phoneNotes}
              onChange={(e) => setPhoneNotes(e.target.value)}
              placeholder="Caller notes / pickup time"
              className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <div className="rounded-xl border border-neutral-800 bg-[#0A0A0C] p-4 space-y-3">
            <label className="flex items-center gap-2.5 text-sm font-medium text-white cursor-pointer">
              <input
                type="checkbox"
                checked={phonePayNow}
                onChange={(e) => setPhonePayNow(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              Payment already received &amp; verified now (assigns FLV-P passes immediately)
            </label>

            {phonePayNow && (
              <div className="grid gap-3 sm:grid-cols-2 pt-2">
                <select
                  value={phoneMethod}
                  onChange={(e) => setPhoneMethod(e.target.value as typeof phoneMethod)}
                  className="rounded-lg border border-neutral-800 bg-[#141418] px-3 py-2 text-sm text-white"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
                <input
                  type="text"
                  value={phoneTxRef}
                  onChange={(e) => setPhoneTxRef(e.target.value)}
                  placeholder="UTR / Receipt Reference"
                  className="rounded-lg border border-neutral-800 bg-[#141418] px-3 py-2 text-sm text-white"
                />
                <label className="sm:col-span-2 flex items-center gap-2 text-xs text-neutral-300">
                  <input
                    type="checkbox"
                    checked={phoneHandover}
                    onChange={(e) => setPhoneHandover(e.target.checked)}
                    className="accent-[#D4AF37]"
                  />
                  Mark physical passes as handed over now
                </label>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-neutral-800 pt-4">
            <span className="text-sm text-neutral-400">
              Total: <strong className="text-lg text-[#D4AF37]">{formatINR(phoneQty * event.ticket_price_inr)}</strong>
            </span>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#D4AF37] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#0A0A0C] hover:bg-[#F0D78C] disabled:opacity-50"
            >
              {busy ? 'Saving...' : phonePayNow ? 'Confirm Payment & Assign Passes' : 'Create Phone Reservation'}
            </button>
          </div>
        </form>
      )}

      {tab === 'WALK_IN' && (
        <form onSubmit={handleCreateWalkInBooking} className="luxury-card rounded-2xl p-6 max-w-2xl space-y-5">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">Create Walk-in Booking</h2>
            <p className="mt-1 text-xs text-neutral-400">
              Records payment immediately, assigns physical passes (FLV-P series), and marks them handed over at the desk.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-neutral-400">Guest Full Name *</label>
              <input
                type="text"
                required
                value={walkName}
                onChange={(e) => setWalkName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400">Mobile Number *</label>
              <input
                type="tel"
                required
                value={walkMobile}
                onChange={(e) => setWalkMobile(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400">Email (optional)</label>
              <input
                type="email"
                value={walkEmail}
                onChange={(e) => setWalkEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400">
                Quantity ({formatINR(event.ticket_price_inr)} each)
              </label>
              <input
                type="number"
                min={1}
                max={25}
                value={walkQty}
                onChange={(e) => {
                  const next = Math.max(1, Math.min(25, Number(e.target.value) || 1));
                  setWalkQty(next);
                  setWalkSelectedCodes((prev) => prev.slice(0, next));
                }}
                className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400">Payment Method</label>
              <select
                value={walkMethod}
                onChange={(e) => setWalkMethod(e.target.value as typeof walkMethod)}
                className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-neutral-400">Receipt / UTR Reference</label>
              <input
                type="text"
                value={walkTxRef}
                onChange={(e) => setWalkTxRef(e.target.value)}
                placeholder="Optional reference"
                className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-neutral-400">
              Select Specific FLV-P Cards (optional — leave empty to auto-assign next {walkQty} available)
            </label>
            <div className="max-h-32 overflow-y-auto rounded-lg border border-neutral-800 bg-[#0A0A0C] p-2.5 flex flex-wrap gap-1.5">
              {availablePhysical.slice(0, 40).map((item) => {
                const picked = walkSelectedCodes.includes(item.ticket_code);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setWalkSelectedCodes((prev) => {
                        if (prev.includes(item.ticket_code)) {
                          return prev.filter((c) => c !== item.ticket_code);
                        }
                        if (prev.length >= walkQty) return prev;
                        return [...prev, item.ticket_code];
                      })
                    }
                    className={`rounded px-2 py-1 font-mono-code text-[11px] border ${
                      picked
                        ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0C] font-bold'
                        : 'border-neutral-800 bg-[#141418] text-neutral-300'
                    }`}
                  >
                    {item.ticket_code}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 items-center">
            <label className="flex items-center gap-2 text-xs text-neutral-200 cursor-pointer">
              <input
                type="checkbox"
                checked={walkHandover}
                onChange={(e) => setWalkHandover(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              Mark physical passes handed over now
            </label>
            <input
              type="text"
              value={walkNotes}
              onChange={(e) => setWalkNotes(e.target.value)}
              placeholder="Desk notes (optional)"
              className="rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="flex items-center justify-between border-t border-neutral-800 pt-4">
            <span className="text-sm text-neutral-400">
              Total Paid: <strong className="text-lg text-[#D4AF37]">{formatINR(walkQty * event.ticket_price_inr)}</strong>
            </span>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#D4AF37] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#0A0A0C] hover:bg-[#F0D78C] disabled:opacity-50"
            >
              {busy ? 'Issuing...' : 'Record Payment & Issue Passes'}
            </button>
          </div>
        </form>
      )}

      {tab === 'HANDOVER' && (
        <div className="luxury-card rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-800 bg-[#0A0A0C] text-[11px] uppercase tracking-wider text-neutral-400">
                <tr>
                  <th className="px-4 py-3.5">Booking Ref</th>
                  <th className="px-4 py-3.5">Customer</th>
                  <th className="px-4 py-3.5">Assigned Physical Tickets</th>
                  <th className="px-4 py-3.5">Payment</th>
                  <th className="px-4 py-3.5 text-right">Handover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/80">
                {handoverBookings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-neutral-500">
                      All paid physical passes have been handed over.
                    </td>
                  </tr>
                ) : (
                  handoverBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-[#1C1C22]/50">
                      <td className="px-4 py-3.5 font-mono-code font-semibold text-[#D4AF37]">
                        {b.booking_reference}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-white">{b.customer?.full_name}</p>
                        <p className="text-xs text-neutral-400">{b.customer?.mobile}</p>
                      </td>
                      <td className="px-4 py-3.5 font-mono-code text-xs text-neutral-200">
                        {(b.tickets ?? []).map((t) => t.ticket_number).join(', ')}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={b.payment_status} />
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleHandover(b)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-[#0A0A0C] hover:bg-[#F0D78C]"
                        >
                          <PackageCheck className="h-3.5 w-3.5" />
                          Mark Handed Over
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {confirmBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleConfirmPendingSubmit}
            className="luxury-card w-full max-w-lg rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between border-b border-neutral-800 pb-3">
              <div>
                <p className="text-xs uppercase tracking-widest text-[#D4AF37]">
                  Payment Confirmation &amp; Ticket Assignment
                </p>
                <h2 className="mt-1 font-mono-code text-xl font-bold text-white">
                  {confirmBooking.booking_reference}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setConfirmBooking(null)}
                className="text-neutral-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg bg-[#0A0A0C] p-3.5 text-xs space-y-1">
              <p className="text-white font-semibold">
                {confirmBooking.customer?.full_name} ({confirmBooking.customer?.mobile})
              </p>
              <p className="text-neutral-400">
                {confirmBooking.quantity} × {confirmBooking.ticket_type} Pass — Total:{' '}
                <strong className="text-[#D4AF37]">{formatINR(confirmBooking.total_amount_inr)}</strong>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-neutral-400">Payment Mode</label>
                <select
                  value={confirmMethod}
                  onChange={(e) => setConfirmMethod(e.target.value as PaymentMethod)}
                  className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm text-white"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-neutral-400">Receipt / UTR Ref</label>
                <input
                  type="text"
                  value={confirmTxRef}
                  onChange={(e) => setConfirmTxRef(e.target.value)}
                  placeholder="UTR / Cash Receipt #"
                  className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            {confirmBooking.ticket_type === 'PHYSICAL' && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-xs text-neutral-400">
                    Pick Specific FLV-P Passes (optional — leave empty to auto-assign {confirmBooking.quantity})
                  </label>
                  <div className="max-h-32 overflow-y-auto rounded-lg border border-neutral-800 bg-[#0A0A0C] p-2 flex flex-wrap gap-1.5">
                    {availablePhysical.slice(0, 40).map((item) => {
                      const picked = confirmCustomCodes.includes(item.ticket_code);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleConfirmCode(item.ticket_code, confirmBooking.quantity)}
                          className={`rounded px-2 py-1 font-mono-code text-[11px] border ${
                            picked
                              ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0C] font-bold'
                              : 'border-neutral-800 bg-[#141418] text-neutral-300'
                          }`}
                        >
                          {item.ticket_code}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-neutral-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmMarkHandover}
                    onChange={(e) => setConfirmMarkHandover(e.target.checked)}
                    className="accent-[#D4AF37]"
                  />
                  Mark physical passes as handed over immediately
                </label>
              </>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#D4AF37] py-3 text-xs font-bold uppercase tracking-wider text-[#0A0A0C]"
            >
              {busy ? 'Confirming...' : 'Confirm Payment & Assign Tickets'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
