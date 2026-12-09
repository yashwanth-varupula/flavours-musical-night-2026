import React, { useState } from 'react';
import { PhoneCall, UserCheck, CheckCircle2, AlertCircle } from 'lucide-react';
import { useEvent } from '../../context/EventContext';
import { api } from '../../lib/api';
import { formatINR } from '../../lib/formatters';

type DeskMode = 'WALK_IN' | 'PHONE';

export function AddBookingPage() {
  const { event, refreshEvent } = useEvent();
  const [mode, setMode] = useState<DeskMode>('WALK_IN');

  const [fullName, setFullName] = useState('');
  const [additionalGuests, setAdditionalGuests] = useState<string[]>([]);
  const [mobile, setMobile] = useState('');
  const [quantity, setQuantity] = useState(1);

  const updateDeskQuantity = (nextQty: number) => {
    const clamped = Math.max(1, Math.min(25, nextQty));
    setQuantity(clamped);
    setAdditionalGuests((prev) =>
      Array.from({ length: Math.max(clamped - 1, 0) }, (_, idx) => prev[idx] ?? '')
    );
  };
  const [collectPaymentNow, setCollectPaymentNow] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [txRef, setTxRef] = useState('');
  const [notes, setNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    booking_reference: string;
    status: string;
    ticket_numbers: string[];
    receipt_number: string | null;
  } | null>(null);

  const handleModeSwitch = (next: DeskMode) => {
    setMode(next);
    setCollectPaymentNow(next === 'WALK_IN');
    setError(null);
    setResult(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event.id) return;
    setBusy(true);
    setError(null);
    setResult(null);

    const payNow = mode === 'WALK_IN' ? true : collectPaymentNow;
    const guestNames = [
      fullName.trim(),
      ...Array.from({ length: Math.max(quantity - 1, 0) }, (_, idx) =>
        (additionalGuests[idx] ?? '').trim() || fullName.trim()
      ),
    ];

    try {
      const res = await api.post<{
        booking_reference: string;
        status: string;
        ticket_numbers: string[];
        receipt_number: string | null;
      }>('/bookings/desk', {
        event_id: event.id,
        source: mode,
        full_name: fullName.trim(),
        mobile: mobile.trim(),
        quantity,
        guest_names: guestNames,
        collect_payment_now: payNow,
        ...(payNow
          ? {
              payment_method: paymentMethod,
              transaction_reference: txRef.trim() || null,
              mark_handed_over: mode === 'WALK_IN',
            }
          : {}),
        notes: notes.trim() || (mode === 'WALK_IN' ? 'Walk-in booking' : 'Phone booking'),
      });

      setResult(res);
      setFullName('');
      setAdditionalGuests([]);
      setMobile('');
      setQuantity(1);
      setTxRef('');
      setNotes('');
      await refreshEvent();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const payNowActive = mode === 'WALK_IN' || collectPaymentNow;
  const totalInr = quantity * event.ticket_price_inr;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
          Physical Ticket Desk
        </p>
        <h1 className="mt-1 font-display text-3xl font-bold text-white">Add Booking</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Create Phone or Walk-in bookings. Physical ticket IDs are issued only after payment.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => handleModeSwitch('WALK_IN')}
          className={`flex items-center justify-center gap-2.5 rounded-xl border p-4 text-sm font-bold transition-colors ${
            mode === 'WALK_IN'
              ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0C]'
              : 'border-neutral-800 bg-[#141418] text-neutral-300 hover:border-[#D4AF37]/40'
          }`}
        >
          <UserCheck className="h-5 w-5" />
          Walk-in Booking
        </button>

        <button
          type="button"
          onClick={() => handleModeSwitch('PHONE')}
          className={`flex items-center justify-center gap-2.5 rounded-xl border p-4 text-sm font-bold transition-colors ${
            mode === 'PHONE'
              ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0C]'
              : 'border-neutral-800 bg-[#141418] text-neutral-300 hover:border-[#D4AF37]/40'
          }`}
        >
          <PhoneCall className="h-5 w-5" />
          Phone Booking
        </button>
      </div>

      {result && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/25 p-5 space-y-2">
          <div className="flex items-center gap-2 text-emerald-300 font-bold text-base">
            <CheckCircle2 className="h-5 w-5" />
            <span>
              {result.status === 'CONFIRMED'
                ? `Booking Confirmed — ${result.booking_reference}`
                : `Reservation Created — ${result.booking_reference}`}
            </span>
          </div>
          {result.ticket_numbers.length > 0 ? (
            <p className="text-sm text-neutral-200">
              Assigned Physical Tickets:{' '}
              <strong className="font-mono-code text-[#D4AF37]">
                {result.ticket_numbers.join(', ')}
              </strong>
              {result.receipt_number ? ` (Receipt: ${result.receipt_number})` : ''}
            </p>
          ) : (
            <p className="text-sm text-neutral-300">
              Reserved pending payment. Confirm payment in the <strong>Payments</strong> tab to
              assign physical tickets.
            </p>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="luxury-card rounded-2xl p-6 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-neutral-200">Customer Name *</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full name"
              className="mt-1.5 w-full rounded-xl border border-neutral-800 bg-[#0A0A0C] px-4 py-3 text-base text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-200">Mobile Number *</label>
            <input
              type="tel"
              required
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="10-digit mobile"
              className="mt-1.5 w-full rounded-xl border border-neutral-800 bg-[#0A0A0C] px-4 py-3 text-base text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-neutral-200">
            Tickets ({formatINR(event.ticket_price_inr)} each)
          </label>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {[1, 2, 3, 4, 5].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => updateDeskQuantity(q)}
                className={`h-11 w-12 rounded-xl border font-bold text-base ${
                  quantity === q
                    ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0C]'
                    : 'border-neutral-800 bg-[#0A0A0C] text-white'
                }`}
              >
                {q}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={25}
              value={quantity}
              onChange={(e) => updateDeskQuantity(Number(e.target.value) || 1)}
              className="h-11 w-20 rounded-xl border border-neutral-800 bg-[#0A0A0C] text-center font-mono-code text-base text-white"
            />
          </div>
        </div>

        {quantity > 1 && (
          <div className="space-y-3 rounded-xl border border-[#D4AF37]/25 bg-[#0A0A0C] p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
              Guest Names (Optional — defaults to primary name if blank)
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {Array.from({ length: quantity - 1 }).map((_, idx) => {
                const guestNum = idx + 2;
                return (
                  <div key={guestNum}>
                    <label className="block text-xs text-neutral-400">
                      Guest {guestNum} Full Name
                    </label>
                    <input
                      type="text"
                      value={additionalGuests[idx] ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAdditionalGuests((prev) => {
                          const next = [...prev];
                          next[idx] = val;
                          return next;
                        });
                      }}
                      placeholder={`Guest ${guestNum} name (optional)`}
                      className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#141418] px-3 py-2 text-sm text-white"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {mode === 'PHONE' && (
          <div className="rounded-xl border border-neutral-800 bg-[#0A0A0C] p-4">
            <label className="flex items-center gap-3 text-sm font-medium text-white cursor-pointer">
              <input
                type="checkbox"
                checked={collectPaymentNow}
                onChange={(e) => setCollectPaymentNow(e.target.checked)}
                className="h-4 w-4 accent-[#D4AF37]"
              />
              Payment already received (otherwise creates reservation only)
            </label>
          </div>
        )}

        {payNowActive && (
          <div className="grid gap-4 sm:grid-cols-2 rounded-xl border border-neutral-800 bg-[#0A0A0C] p-4">
            <div>
              <label className="block text-xs text-neutral-400">Payment Mode</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                className="mt-1.5 w-full rounded-xl border border-neutral-800 bg-[#141418] px-3.5 py-3 text-sm text-white"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-neutral-400">Receipt / UTR Ref (optional)</label>
              <input
                type="text"
                value={txRef}
                onChange={(e) => setTxRef(e.target.value)}
                placeholder="Optional reference"
                className="mt-1.5 w-full rounded-xl border border-neutral-800 bg-[#141418] px-3.5 py-3 text-sm text-white"
              />
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs text-neutral-400">Notes (optional)</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional staff note"
            className="mt-1.5 w-full rounded-xl border border-neutral-800 bg-[#0A0A0C] px-4 py-2.5 text-sm text-white"
          />
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-sm text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-800 pt-4">
          <div>
            <p className="text-xs uppercase text-neutral-400">Total Amount</p>
            <p className="text-2xl font-bold text-[#D4AF37]">{formatINR(totalInr)}</p>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[#D4AF37] px-7 py-4 text-sm font-bold uppercase tracking-wider text-[#0A0A0C] hover:bg-[#F0D78C] disabled:opacity-50"
          >
            {busy
              ? 'Saving...'
              : payNowActive
                ? 'Confirm Payment & Issue Physical Tickets'
                : 'Create Phone Reservation'}
          </button>
        </div>
      </form>
    </div>
  );
}
