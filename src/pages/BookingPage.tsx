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
  Store,
  AlertCircle,
  ArrowLeft,
  Lock,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { ConfigNoticeBanner } from '../components/ConfigNoticeBanner';
import { useEvent } from '../context/EventContext';
import { API_CONFIG_ERROR, api } from '../lib/api';
import { calculateTicketTotal, formatEventDate, formatINR } from '../lib/formatters';
import { launchRazorpayPayment } from '../lib/razorpay';

type PaymentChoice = 'ONLINE' | 'RESTAURANT';

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `bk-${crypto.randomUUID()}`;
  }
  return `bk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function BookingPage() {
  const { event, isLiveBackend, error: eventLoadError, refreshEvent } = useEvent();
  const navigate = useNavigate();

  const [quantity, setQuantity] = useState<number>(1);
  const [fullName, setFullName] = useState('');
  const [additionalGuests, setAdditionalGuests] = useState<string[]>([]);
  const [mobile, setMobile] = useState('');

  const updateQuantity = (nextQty: number) => {
    const clamped = Math.max(1, Math.min(25, nextQty));
    setQuantity(clamped);
    setAdditionalGuests((prev) =>
      Array.from({ length: Math.max(clamped - 1, 0) }, (_, idx) => prev[idx] ?? '')
    );
  };
  const [email, setEmail] = useState('');
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>('ONLINE');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());

  const [submitting, setSubmitting] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalAmount = useMemo(
    () => calculateTicketTotal(quantity, event.ticket_price_inr),
    [quantity, event.ticket_price_inr]
  );

  const digitalRemaining = event.capacity?.digital_remaining_bookable ?? event.digital_ticket_capacity;
  const physicalRemaining = event.capacity?.physical_remaining_bookable ?? event.physical_ticket_quota;
  const overallRemaining = event.capacity?.overall_remaining ?? null;
  const remainingPasses =
    paymentChoice === 'ONLINE'
      ? overallRemaining !== null
        ? Math.min(digitalRemaining, overallRemaining)
        : digitalRemaining
      : overallRemaining !== null
        ? Math.min(physicalRemaining, overallRemaining)
        : physicalRemaining;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusNote(null);

    if (API_CONFIG_ERROR) {
      setErrorMsg(API_CONFIG_ERROR);
      return;
    }

    const trimmedName = fullName.trim();
    const digitsMobile = mobile.replace(/[^0-9]/g, '');
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    const extraGuestNames = Array.from({ length: Math.max(quantity - 1, 0) }, (_, idx) =>
      (additionalGuests[idx] ?? '').trim()
    );
    if (extraGuestNames.some((g) => g.length < 2)) {
      setErrorMsg(`Please enter a full name for all ${quantity} guests (at least 2 characters each).`);
      return;
    }
    const allGuestNames = [trimmedName, ...extraGuestNames];
    if (digitsMobile.length < 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      let activeEvent = event;
      if (!isLiveBackend || !activeEvent.id) {
        setStatusNote('Connecting to ticket server...');
        const fetched = await refreshEvent();
        if (!fetched?.id) {
          throw new Error(
            eventLoadError || 'Unable to reach ticket booking server. Please try again in a moment.'
          );
        }
        activeEvent = fetched;
      }

      if (!activeEvent.is_booking_open) {
        throw new Error('Ticket bookings are currently closed.');
      }

      if (paymentChoice === 'ONLINE' && activeEvent.razorpay_configured === false) {
        throw new Error(
          'Online payment gateway keys are not configured yet. Please select "Pay at Restaurant" or contact the restaurant.'
        );
      }

      const bookingRes = await api.post<{
        booking_reference: string;
        public_access_token: string;
      }>(
        '/bookings',
        {
          event_id: activeEvent.id,
          full_name: trimmedName,
          mobile: mobile.trim(),
          email: trimmedEmail,
          quantity,
          guest_names: allGuestNames,
          payment_method: paymentChoice === 'ONLINE' ? 'RAZORPAY' : 'PAY_AT_RESTAURANT',
          idempotency_key: idempotencyKey,
        },
        { auth: false }
      );

      const successUrl = `/booking/success?ref=${encodeURIComponent(
        bookingRes.booking_reference
      )}&token=${encodeURIComponent(bookingRes.public_access_token)}`;

      if (paymentChoice === 'RESTAURANT') {
        navigate(successUrl);
        return;
      }

      setStatusNote('Opening Razorpay secure payment...');
      await launchRazorpayPayment({
        bookingReference: bookingRes.booking_reference,
        publicAccessToken: bookingRes.public_access_token,
        restaurantName: activeEvent.restaurant_name,
        eventTitle: activeEvent.event_title,
        quantity,
        customerName: trimmedName,
        customerMobile: mobile.trim(),
        customerEmail: trimmedEmail,
        onVerified: async () => {
          navigate(successUrl);
        },
        onFailed: async () => {
          setSubmitting(false);
          setStatusNote(null);
          setIdempotencyKey(generateIdempotencyKey());
          navigate(successUrl);
        },
        onCancelled: async () => {
          setSubmitting(false);
          setStatusNote(null);
          navigate(successUrl);
        },
      });
    } catch (err) {
      setErrorMsg((err as Error).message);
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F2EB] flex flex-col">
      <ConfigNoticeBanner />
      <Navbar />

      <main className="flex-1 py-8 sm:py-12">
        <div className="mx-auto max-w-2xl px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-neutral-400 hover:text-[#D4AF37]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Event
          </Link>

          <div className="mt-4">
            <p className="text-xs font-semibold tracking-[0.2em] text-[#D4AF37] uppercase">
              {event.restaurant_name} • {formatEventDate(event.event_date)}
            </p>
            <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-white">
              Book Your Tickets
            </h1>
            <p className="mt-1 text-sm text-neutral-400">
              {event.venue_name} • {formatINR(event.ticket_price_inr)} per person
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="mt-6 luxury-card rounded-2xl p-5 sm:p-8 space-y-6"
          >
            {/* 1. Quantity */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  1. Number of Tickets
                </label>
                {isLiveBackend && (
                  <span className="text-xs text-neutral-400">
                    <strong className="text-[#D4AF37]">{remainingPasses}</strong> left
                  </span>
                )}
              </div>

              <div className="grid grid-cols-4 gap-2">
                {[1, 2, 3, 4].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => updateQuantity(q)}
                    className={`rounded-xl border py-3 text-base font-bold transition-colors ${
                      quantity === q
                        ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0C]'
                        : 'border-neutral-800 bg-[#0A0A0C] text-white hover:border-[#D4AF37]/50'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between rounded-xl border border-neutral-800 bg-[#0A0A0C] px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-white">Custom Quantity</p>
                  <p className="text-xs text-neutral-400">
                    {formatINR(event.ticket_price_inr)} × {quantity}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => updateQuantity(quantity - 1)}
                    className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#D4AF37]/40 bg-[#141418] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0A0C]"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-10 text-center font-mono-code text-lg font-bold text-white">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => updateQuantity(quantity + 1)}
                    className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#D4AF37]/40 bg-[#141418] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0A0C]"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* 2. Customer Name & Mobile */}
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                2. Your Details
              </p>

              <div>
                <label htmlFor="fullName" className="block text-sm font-medium text-neutral-200">
                  {quantity > 1 ? 'Guest 1 Full Name (Primary Contact)' : 'Full Name'}{' '}
                  <span className="text-rose-400">*</span>
                </label>
                <div className="relative mt-1.5">
                  <User className="absolute left-3.5 top-3.5 h-5 w-5 text-neutral-500" />
                  <input
                    id="fullName"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={quantity > 1 ? 'Enter Guest 1 full name' : 'Enter your full name'}
                    className="w-full rounded-xl border border-neutral-800 bg-[#0A0A0C] py-3.5 pl-11 pr-4 text-base text-white placeholder:text-neutral-600 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              {quantity > 1 && (
                <div className="space-y-3 rounded-xl border border-[#D4AF37]/25 bg-[#0A0A0C]/70 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                    Additional Guest Names ({quantity - 1}) — 1 Unique Ticket Per Guest
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Array.from({ length: quantity - 1 }).map((_, idx) => {
                      const guestNum = idx + 2;
                      return (
                        <div key={guestNum}>
                          <label
                            htmlFor={`guest-name-${guestNum}`}
                            className="block text-xs font-medium text-neutral-300"
                          >
                            Guest {guestNum} Full Name <span className="text-rose-400">*</span>
                          </label>
                          <input
                            id={`guest-name-${guestNum}`}
                            type="text"
                            required
                            value={additionalGuests[idx] ?? ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setAdditionalGuests((prev) => {
                                const next = [...prev];
                                next[idx] = val;
                                return next;
                              });
                            }}
                            placeholder={`Enter Guest ${guestNum} name`}
                            className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#141418] px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-600 focus:border-[#D4AF37] focus:outline-none"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="mobile" className="block text-sm font-medium text-neutral-200">
                  Mobile Number <span className="text-rose-400">*</span>
                </label>
                <div className="relative mt-1.5">
                  <Phone className="absolute left-3.5 top-3.5 h-5 w-5 text-neutral-500" />
                  <input
                    id="mobile"
                    type="tel"
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="Enter 10-digit mobile number"
                    className="w-full rounded-xl border border-neutral-800 bg-[#0A0A0C] py-3.5 pl-11 pr-4 text-base text-white placeholder:text-neutral-600 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-neutral-200">
                  Email Address <span className="text-rose-400">*</span>
                </label>
                <div className="relative mt-1.5">
                  <Mail className="absolute left-3.5 top-3.5 h-5 w-5 text-neutral-500" />
                  <input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email for ticket PDF delivery"
                    className="w-full rounded-xl border border-neutral-800 bg-[#0A0A0C] py-3.5 pl-11 pr-4 text-base text-white placeholder:text-neutral-600 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <p className="mt-1 text-xs text-neutral-500">
                  Your personalized digital QR ticket PDF will be emailed after online payment.
                </p>
              </div>
            </div>

            {/* 3. Two Payment Options */}
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                3. Payment Option
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setPaymentChoice('ONLINE')}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    paymentChoice === 'ONLINE'
                      ? 'border-[#D4AF37] bg-[#D4AF37]/12'
                      : 'border-neutral-800 bg-[#0A0A0C] hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <CreditCard className="h-6 w-6 text-[#D4AF37]" />
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                      {event.razorpay_mode === 'TEST' ? 'Digital QR • Test Mode' : 'Digital QR Ticket'}
                    </span>
                  </div>
                  <p className="mt-3 text-base font-bold text-white">Pay Online</p>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-400">
                    UPI only (UPI QR &amp; supported UPI apps) via Razorpay.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentChoice('RESTAURANT')}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    paymentChoice === 'RESTAURANT'
                      ? 'border-[#D4AF37] bg-[#D4AF37]/12'
                      : 'border-neutral-800 bg-[#0A0A0C] hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Store className="h-6 w-6 text-[#D4AF37]" />
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
                      Physical Ticket
                    </span>
                  </div>
                  <p className="mt-3 text-base font-bold text-white">Pay at Restaurant</p>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-400">
                    Reserve now &amp; pay at Flavours Restaurant, Gudivada to collect passes.
                  </p>
                </button>
              </div>
            </div>

            {/* Total Summary */}
            <div className="flex items-center justify-between rounded-xl border border-[#D4AF37]/30 bg-[#0A0A0C] px-5 py-4">
              <div>
                <p className="text-xs uppercase tracking-wider text-neutral-400">Total Amount</p>
                <p className="text-xs text-neutral-300">
                  {quantity} {quantity === 1 ? 'Ticket' : 'Tickets'} •{' '}
                  {paymentChoice === 'ONLINE' ? 'Instant Digital QR' : 'Physical Pass at Desk'}
                </p>
              </div>
              <p className="text-2xl sm:text-3xl font-bold text-[#D4AF37]" data-testid="booking-total">
                {formatINR(totalAmount)}
              </p>
            </div>

            {statusNote && (
              <div className="flex items-center gap-2 rounded-xl border border-[#D4AF37]/40 bg-[#141418] p-3.5 text-sm text-[#F0D78C]">
                <Lock className="h-4 w-4 shrink-0" />
                <span>{statusNote}</span>
              </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !event.is_booking_open || (isLiveBackend && remainingPasses < quantity)}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#D4AF37] px-6 py-4.5 text-sm font-bold tracking-[0.15em] text-[#0A0A0C] uppercase transition-colors hover:bg-[#F0D78C] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Ticket className="h-5 w-5" />
              {submitting
                ? 'Processing...'
                : paymentChoice === 'ONLINE'
                  ? `Pay ${formatINR(totalAmount)} Online`
                  : `Reserve Tickets — ${formatINR(totalAmount)}`}
            </button>
          </form>
        </div>
      </main>

      <Footer />
    </div>
  );
}
