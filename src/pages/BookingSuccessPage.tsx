import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Download,
  Mail,
  RefreshCw,
  Share2,
  CreditCard,
  AlertCircle,
  ExternalLink,
  QrCode,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { StatusBadge } from '../components/StatusBadge';
import { useEvent } from '../context/EventContext';
import { api } from '../lib/api';
import {
  buildShareableTicketUrl,
  buildUpiDeepLink,
  buildWhatsAppShareUrl,
  formatEventDate,
  formatINR,
} from '../lib/formatters';
import { generateDigitalTicketsPdf } from '../lib/pdf/digitalTicketPdf';
import { generateQrDataUrl } from '../lib/pdf/qrHelper';
import type { PublicBookingBundle } from '../types/database';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

async function loadRazorpayScript(): Promise<boolean> {
  if (window.Razorpay) return true;
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function BookingSuccessPage() {
  const [searchParams] = useSearchParams();
  const ref = searchParams.get('ref') ?? '';
  const token = searchParams.get('token') ?? '';
  const { event } = useEvent();

  const [bundle, setBundle] = useState<PublicBookingBundle | null>(null);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [processingPay, setProcessingPay] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  const fetchBooking = useCallback(async () => {
    if (!ref || !token) {
      setLoading(false);
      setError('Missing booking reference or access token.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const parsed = await api.get<PublicBookingBundle>(
        `/bookings/public?ref=${encodeURIComponent(ref)}&token=${encodeURIComponent(token)}`,
        { auth: false }
      );
      setBundle(parsed);
      const qrs: Record<string, string> = {};
      for (const t of parsed.tickets ?? []) {
        qrs[t.id] = await generateQrDataUrl(t.qr_token, { width: 220 });
      }
      setQrMap(qrs);
    } catch (err) {
      setError((err as Error).message);
      setBundle(null);
    } finally {
      setLoading(false);
    }
  }, [ref, token]);

  useEffect(() => {
    fetchBooking();
  }, [fetchBooking]);

  const handleRazorpayCheckout = async () => {
    if (!bundle) return;
    setProcessingPay(true);
    setActionMsg(null);
    setError(null);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout SDK.');
      }

      const orderData = await api.post<{
        order_id: string;
        amount_paise: number;
        currency: string;
        key_id: string;
      }>(
        '/payments/razorpay/create-order',
        { booking_reference: ref, public_access_token: token },
        { auth: false }
      );

      const rzp = new window.Razorpay({
        key: orderData.key_id,
        amount: orderData.amount_paise,
        currency: orderData.currency,
        name: bundle.booking.restaurant_name,
        description: `${bundle.booking.event_title} (${bundle.booking.quantity} Tickets)`,
        order_id: orderData.order_id,
        prefill: {
          name: bundle.booking.customer_name,
          contact: bundle.booking.customer_mobile,
          email: bundle.booking.customer_email ?? undefined,
        },
        theme: { color: '#D4AF37' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyRes = await api.post<{ verified: boolean }>(
              '/payments/razorpay/verify',
              {
                booking_reference: ref,
                public_access_token: token,
                ...response,
              },
              { auth: false }
            );
            if (verifyRes.verified) {
              setActionMsg('Payment verified! Your digital QR tickets are now active.');
              await fetchBooking();
            }
          } catch (err) {
            setError((err as Error).message);
          }
        },
      });
      rzp.open();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setProcessingPay(false);
    }
  };

  const handleDownloadAllPdf = async () => {
    if (!bundle || bundle.tickets.length === 0) return;
    await generateDigitalTicketsPdf(
      bundle.tickets.map((t) => ({
        ticketNumber: t.ticket_number,
        qrToken: t.qr_token,
        customerName: bundle.booking.customer_name,
        bookingReference: bundle.booking.booking_reference,
        unitPriceInr: t.unit_price_inr,
        restaurantName: bundle.booking.restaurant_name,
        eventTitle: bundle.booking.event_title,
        eventDateLabel: formatEventDate(bundle.booking.event_date),
        doorsOpenTime: bundle.booking.doors_open_time,
        venueName: bundle.booking.venue_name,
        venueAddress: bundle.booking.venue_address,
        contactPhone: bundle.booking.contact_phone,
        entryInstructions: event.entry_instructions,
      })),
      `${bundle.booking.booking_reference}-Tickets.pdf`
    );
  };

  const handleSendEmail = async () => {
    if (!bundle) return;
    const recipient =
      bundle.booking.customer_email || window.prompt('Enter email address to send tickets:');
    if (!recipient) return;

    setSendingEmail(true);
    setActionMsg(null);
    setError(null);
    try {
      await api.post(
        '/bookings/send-email',
        {
          booking_reference: ref,
          public_access_token: token,
          app_origin: window.location.origin,
          recipient_email: recipient,
        },
        { auth: false }
      );
      setActionMsg(`Tickets sent to ${recipient}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSendingEmail(false);
    }
  };

  const b = bundle?.booking;
  const isPaid = b?.payment_status === 'PAID';
  const upiLink =
    b && b.upi_id
      ? buildUpiDeepLink({
          upiId: b.upi_id,
          merchantName: b.upi_merchant_name || b.restaurant_name,
          amountInr: b.total_amount_inr,
          bookingReference: b.booking_reference,
        })
      : null;

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F2EB] flex flex-col">
      <Navbar />

      <main className="flex-1 py-10 sm:py-14">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          {loading ? (
            <div className="luxury-card rounded-2xl p-12 text-center">
              <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#D4AF37] border-t-transparent" />
              <p className="mt-4 text-sm text-neutral-400">Loading booking details...</p>
            </div>
          ) : error && !bundle ? (
            <div className="luxury-card rounded-2xl p-8 text-center space-y-4">
              <AlertCircle className="mx-auto h-10 w-10 text-rose-400" />
              <h1 className="font-display text-2xl font-bold text-white">Booking Not Found</h1>
              <p className="text-sm text-neutral-400">{error}</p>
              <Link
                to="/book"
                className="inline-flex rounded-lg bg-[#D4AF37] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#0A0A0C]"
              >
                Create New Booking
              </Link>
            </div>
          ) : b ? (
            <div className="space-y-6">
              <div className="luxury-card rounded-2xl p-6 sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-800 pb-6">
                  <div className="flex items-start gap-3.5">
                    {isPaid ? (
                      <CheckCircle2 className="mt-1 h-8 w-8 shrink-0 text-emerald-400" />
                    ) : (
                      <Clock className="mt-1 h-8 w-8 shrink-0 text-amber-400" />
                    )}
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                        {isPaid ? 'Booking Confirmed' : 'Booking Created — Awaiting Payment Verification'}
                      </p>
                      <h1 className="mt-1 font-display text-3xl font-bold text-white">
                        {b.booking_reference}
                      </h1>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={b.payment_status} />
                    <button
                      type="button"
                      onClick={fetchBooking}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Refresh
                    </button>
                  </div>
                </div>

                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
                  <div>
                    <p className="text-xs uppercase text-neutral-500">Customer Name</p>
                    <p className="mt-1 font-medium text-white">{b.customer_name}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase text-neutral-500">Mobile Number</p>
                    <p className="mt-1 font-medium text-white">{b.customer_mobile}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase text-neutral-500">Number of Tickets</p>
                    <p className="mt-1 font-medium text-white">{b.quantity} Passes</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase text-neutral-500">Total Amount</p>
                    <p className="mt-1 text-lg font-bold text-[#D4AF37]">
                      {formatINR(b.total_amount_inr)}
                    </p>
                  </div>
                </div>

                {!isPaid && b.status !== 'CANCELLED' && (
                  <div className="mt-6 rounded-xl border border-amber-500/30 bg-amber-950/20 p-5 space-y-4">
                    <p className="text-sm font-semibold text-amber-200">
                      Complete &amp; Verify Payment to Unlock Your QR Tickets
                    </p>

                    {event.razorpay_enabled && (
                      <button
                        type="button"
                        onClick={handleRazorpayCheckout}
                        disabled={processingPay}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#0A0A0C] hover:bg-[#F0D78C] disabled:opacity-50"
                      >
                        <CreditCard className="h-4 w-4" />
                        {processingPay
                          ? 'Opening Razorpay...'
                          : `Pay ${formatINR(b.total_amount_inr)} via Razorpay`}
                      </button>
                    )}

                    {b.payment_method === 'UPI' && (
                      <div className="space-y-2 text-xs text-neutral-300">
                        <p>
                          Pay <strong>{formatINR(b.total_amount_inr)}</strong> via UPI
                          {b.upi_id ? (
                            <>
                              {' '}
                              to{' '}
                              <code className="rounded bg-black/60 px-2 py-0.5 text-[#D4AF37]">
                                {b.upi_id}
                              </code>
                            </>
                          ) : (
                            ' using the merchant QR at Flavours Restaurant'
                          )}
                          . Include booking reference <strong>{b.booking_reference}</strong> in
                          remarks.
                        </p>
                        {upiLink && (
                          <a
                            href={upiLink}
                            className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/10"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Open UPI App
                          </a>
                        )}
                        <p className="text-neutral-400">
                          Once Flavours Restaurant verifies the settlement, refresh this page to
                          download your QR tickets.
                        </p>
                      </div>
                    )}

                    {b.payment_method === 'CASH' && (
                      <p className="text-xs text-neutral-300">
                        Present booking reference <strong>{b.booking_reference}</strong> at the
                        Flavours Restaurant reception desk in Gudivada and pay{' '}
                        <strong>{formatINR(b.total_amount_inr)}</strong> in cash to activate your
                        passes.
                      </p>
                    )}
                  </div>
                )}

                {actionMsg && (
                  <div className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-200">
                    {actionMsg}
                  </div>
                )}
                {error && (
                  <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                    {error}
                  </div>
                )}

                {isPaid && bundle.tickets.length > 0 && (
                  <div className="mt-6 flex flex-wrap gap-3 border-t border-neutral-800 pt-6">
                    <button
                      type="button"
                      onClick={handleDownloadAllPdf}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#0A0A0C] hover:bg-[#F0D78C]"
                    >
                      <Download className="h-4 w-4" />
                      Download Ticket PDF ({bundle.tickets.length})
                    </button>
                    <button
                      type="button"
                      onClick={handleSendEmail}
                      disabled={sendingEmail}
                      className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#141418] px-5 py-3 text-xs font-semibold uppercase tracking-wider text-[#F0D78C] hover:bg-[#1C1C22] disabled:opacity-50"
                    >
                      <Mail className="h-4 w-4" />
                      {sendingEmail ? 'Sending...' : 'Email Tickets'}
                    </button>
                  </div>
                )}
              </div>

              {isPaid && bundle.tickets.length > 0 && (
                <div className="space-y-4">
                  <h2 className="font-display text-2xl font-semibold text-white">
                    Your Digital Passes ({bundle.tickets.length})
                  </h2>

                  <div className="grid gap-5 md:grid-cols-2">
                    {bundle.tickets.map((t) => {
                      const shareUrl = buildShareableTicketUrl(t.qr_token);
                      const waUrl = buildWhatsAppShareUrl({
                        customerName: b.customer_name,
                        ticketNumber: t.ticket_number,
                        ticketUrl: shareUrl,
                        eventTitle: b.event_title,
                      });
                      return (
                        <div
                          key={t.id}
                          className="luxury-card rounded-2xl p-5 flex flex-col justify-between gap-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-[10px] font-semibold tracking-[0.2em] text-[#D4AF37] uppercase">
                                {b.restaurant_name} • Musical Night 2026
                              </p>
                              <p className="mt-1 font-mono-code text-base font-bold text-white">
                                {t.ticket_number}
                              </p>
                              <p className="mt-0.5 text-xs text-neutral-400">
                                Guest: {b.customer_name} • {formatINR(t.unit_price_inr)}
                              </p>
                            </div>
                            <StatusBadge status={t.status} />
                          </div>

                          <div className="flex items-center gap-4 rounded-xl bg-[#0A0A0C] p-3 border border-neutral-800">
                            {qrMap[t.id] ? (
                              <img
                                src={qrMap[t.id]}
                                alt={`QR code for ${t.ticket_number}`}
                                className="h-24 w-24 rounded bg-white p-1 shrink-0"
                              />
                            ) : (
                              <div className="flex h-24 w-24 items-center justify-center rounded bg-neutral-900">
                                <QrCode className="h-8 w-8 text-neutral-600" />
                              </div>
                            )}
                            <div className="text-xs text-neutral-400 space-y-1">
                              <p className="font-medium text-neutral-200">31 December 2026</p>
                              <p>{b.venue_name}</p>
                              <p className="text-[11px] text-[#D4AF37]">
                                Unique token protected QR
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <Link
                              to={`/ticket/${encodeURIComponent(t.qr_token)}`}
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-200 hover:border-[#D4AF37]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Open Pass
                            </Link>
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                            >
                              <Share2 className="h-3.5 w-3.5" />
                              WhatsApp Share
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </main>

      <Footer />
    </div>
  );
}
