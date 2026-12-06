import React, { useMemo, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Ticket,
  Minus,
  Plus,
  User,
  Phone,
  Mail,
  CreditCard,
  Smartphone,
  Banknote,
  ShieldCheck,
  AlertCircle,
  ArrowLeft,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { ConfigNoticeBanner } from '../components/ConfigNoticeBanner';
import { useEvent } from '../context/EventContext';
import { api } from '../lib/api';
import { calculateTicketTotal, formatEventDate, formatINR } from '../lib/formatters';
import type { PaymentMethod } from '../types/database';

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `bk-${crypto.randomUUID()}`;
  }
  return `bk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function BookingPage() {
  const { event, isLiveBackend } = useEvent();
  const navigate = useNavigate();

  const [quantity, setQuantity] = useState<number>(1);
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    event.razorpay_enabled ? 'RAZORPAY' : 'UPI'
  );
  const [transactionRef, setTransactionRef] = useState('');
  const [idempotencyKey] = useState<string>(() => generateIdempotencyKey());

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalAmount = useMemo(
    () => calculateTicketTotal(quantity, event.ticket_price_inr),
    [quantity, event.ticket_price_inr]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isLiveBackend || !event.id) {
      setErrorMsg(
        'Backend API is not connected. Please ensure the Express + MongoDB backend server is running.'
      );
      return;
    }

    if (!event.is_booking_open) {
      setErrorMsg('Bookings are currently closed by event administration.');
      return;
    }

    const trimmedName = fullName.trim();
    const digitsMobile = mobile.replace(/[^0-9]/g, '');

    if (trimmedName.length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }
    if (digitsMobile.length < 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await api.post<{
        booking_reference: string;
        public_access_token: string;
      }>(
        '/bookings',
        {
          event_id: event.id,
          full_name: trimmedName,
          mobile: mobile.trim(),
          email: email.trim() || null,
          quantity,
          payment_method: paymentMethod,
          transaction_reference: transactionRef.trim() || null,
          idempotency_key: idempotencyKey,
        },
        { auth: false }
      );

      navigate(
        `/booking/success?ref=${encodeURIComponent(data.booking_reference)}&token=${encodeURIComponent(data.public_access_token)}`
      );
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F2EB] flex flex-col">
      <ConfigNoticeBanner />
      <Navbar />

      <main className="flex-1 py-10 sm:py-14">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-neutral-400 hover:text-[#D4AF37]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Event Home
          </Link>

          <div className="mt-5">
            <p className="text-xs font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
              {event.restaurant_name} • {formatEventDate(event.event_date)}
            </p>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-white">
              Book Musical Night 2026 Tickets
            </h1>
          </div>

          <div className="mt-8 grid gap-8 lg:grid-cols-5">
            <form
              onSubmit={handleSubmit}
              className="luxury-card rounded-2xl p-6 sm:p-8 lg:col-span-3 space-y-6"
            >
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  1. Select Ticket Quantity
                </label>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-800 bg-[#0A0A0C] p-4">
                  <div>
                    <p className="text-sm font-medium text-white">General Gala Admission</p>
                    <p className="text-xs text-neutral-400">
                      {formatINR(event.ticket_price_inr)} per person • Includes Live Music &amp; Gala Dinner
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#D4AF37]/40 bg-[#141418] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0A0C]"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <input
                      type="number"
                      aria-label="Ticket quantity"
                      min={1}
                      max={25}
                      value={quantity}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!Number.isNaN(val)) {
                          setQuantity(Math.max(1, Math.min(25, val)));
                        }
                      }}
                      className="h-10 w-16 rounded-lg border border-neutral-700 bg-[#141418] text-center font-mono-code text-base font-bold text-white focus:border-[#D4AF37] focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      onClick={() => setQuantity((q) => Math.min(25, q + 1))}
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#D4AF37]/40 bg-[#141418] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0A0C]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  2. Guest Details
                </p>

                <div>
                  <label htmlFor="fullName" className="block text-xs font-medium text-neutral-300">
                    Full Name <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <User className="absolute left-3.5 top-3.5 h-4 w-4 text-neutral-500" />
                    <input
                      id="fullName"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter primary guest full name"
                      className="w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] py-3 pl-10 pr-4 text-sm text-white placeholder:text-neutral-600 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="mobile" className="block text-xs font-medium text-neutral-300">
                      Mobile Number <span className="text-rose-400">*</span>
                    </label>
                    <div className="relative mt-1.5">
                      <Phone className="absolute left-3.5 top-3.5 h-4 w-4 text-neutral-500" />
                      <input
                        id="mobile"
                        type="tel"
                        required
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value)}
                        placeholder="+91 98480 00000"
                        className="w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] py-3 pl-10 pr-4 text-sm text-white placeholder:text-neutral-600 focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="email" className="block text-xs font-medium text-neutral-300">
                      Email Address <span className="text-neutral-500">(optional)</span>
                    </label>
                    <div className="relative mt-1.5">
                      <Mail className="absolute left-3.5 top-3.5 h-4 w-4 text-neutral-500" />
                      <input
                        id="email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="guest@example.com"
                        className="w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] py-3 pl-10 pr-4 text-sm text-white placeholder:text-neutral-600 focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  3. Select Payment Method
                </p>

                <div className="grid gap-3 sm:grid-cols-3">
                  {event.razorpay_enabled && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('RAZORPAY')}
                      className={`rounded-xl border p-3.5 text-left transition-colors ${
                        paymentMethod === 'RAZORPAY'
                          ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                          : 'border-neutral-800 bg-[#0A0A0C] hover:border-neutral-700'
                      }`}
                    >
                      <CreditCard className="h-5 w-5 text-[#D4AF37]" />
                      <p className="mt-2 text-xs font-semibold text-white">Razorpay Online</p>
                      <p className="mt-0.5 text-[11px] text-neutral-400">
                        Instant verification
                      </p>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('UPI')}
                    className={`rounded-xl border p-3.5 text-left transition-colors ${
                      paymentMethod === 'UPI'
                        ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                        : 'border-neutral-800 bg-[#0A0A0C] hover:border-neutral-700'
                    }`}
                  >
                    <Smartphone className="h-5 w-5 text-[#D4AF37]" />
                    <p className="mt-2 text-xs font-semibold text-white">UPI Payment</p>
                    <p className="mt-0.5 text-[11px] text-neutral-400">
                      PhonePe / GPay / Paytm
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('CASH')}
                    className={`rounded-xl border p-3.5 text-left transition-colors ${
                      paymentMethod === 'CASH'
                        ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                        : 'border-neutral-800 bg-[#0A0A0C] hover:border-neutral-700'
                    }`}
                  >
                    <Banknote className="h-5 w-5 text-[#D4AF37]" />
                    <p className="mt-2 text-xs font-semibold text-white">Cash at Restaurant</p>
                    <p className="mt-0.5 text-[11px] text-neutral-400">
                      Pay at Gudivada desk
                    </p>
                  </button>
                </div>

                {paymentMethod === 'UPI' && (
                  <div className="rounded-xl border border-neutral-800 bg-[#0A0A0C] p-4 space-y-2">
                    <label
                      htmlFor="txRef"
                      className="block text-xs font-medium text-neutral-300"
                    >
                      UPI Transaction / UTR Reference (if already paid, or add on next screen)
                    </label>
                    <input
                      id="txRef"
                      type="text"
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      placeholder="e.g., 432198765432"
                      className="w-full rounded-lg border border-neutral-800 bg-[#141418] px-3.5 py-2.5 text-sm font-mono-code text-white placeholder:text-neutral-600 focus:border-[#D4AF37] focus:outline-none"
                    />
                    <p className="text-[11px] text-neutral-400">
                      Security notice: Digital QR tickets are issued only after our team verifies
                      settlement in our bank/UPI ledger (screenshots alone are not accepted).
                    </p>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-950/40 p-3.5 text-xs text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !event.is_booking_open}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-6 py-4 text-xs font-bold tracking-[0.18em] text-[#0A0A0C] uppercase transition-colors hover:bg-[#F0D78C] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Ticket className="h-4 w-4" />
                {submitting
                  ? 'Creating Booking...'
                  : `Confirm Booking — ${formatINR(totalAmount)}`}
              </button>
            </form>

            <aside className="lg:col-span-2">
              <div className="luxury-card rounded-2xl p-6 sticky top-24 space-y-5">
                <p className="text-xs font-semibold tracking-[0.2em] text-[#D4AF37] uppercase">
                  Order Summary
                </p>

                <div className="border-b border-neutral-800 pb-4">
                  <h2 className="font-display text-2xl font-semibold text-white">
                    {event.event_title}
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    {formatEventDate(event.event_date)} • {event.doors_open_time}
                  </p>
                  <p className="mt-1 text-xs text-neutral-400">{event.venue_name}</p>
                </div>

                <div className="space-y-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-neutral-400">Ticket Price</span>
                    <span className="font-medium text-white">
                      {formatINR(event.ticket_price_inr)} × {quantity}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-400">Ticket Format</span>
                    <span className="font-medium text-white">Individual Digital QR Passes</span>
                  </div>
                  <div className="flex justify-between border-t border-neutral-800 pt-3">
                    <span className="font-semibold text-white">Total Payable</span>
                    <span className="text-2xl font-bold text-[#D4AF37]" data-testid="booking-total">
                      {formatINR(totalAmount)}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-[#D4AF37]/25 bg-[#0A0A0C] p-4 text-xs text-neutral-300 space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-[#F0D78C]">
                    <ShieldCheck className="h-4 w-4 text-[#D4AF37]" />
                    Verified Ticketing Guarantee
                  </div>
                  <p className="leading-relaxed text-neutral-400">
                    Every confirmed ticket receives a unique Ticket ID and non-guessable QR token.
                    Download PDF passes or share directly on WhatsApp once payment is verified.
                  </p>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
