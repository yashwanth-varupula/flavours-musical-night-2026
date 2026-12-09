import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  Share2,
  CreditCard,
  AlertCircle,
  QrCode,
  FileText,
  XCircle,
  Store,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { StatusBadge } from '../components/StatusBadge';
import { useEvent } from '../context/EventContext';
import { api } from '../lib/api';
import {
  buildShareableTicketUrl,
  buildWhatsAppShareUrl,
  formatEventDate,
  formatINR,
  formatISTDateTime,
} from '../lib/formatters';
import { generateDigitalTicketsPdf } from '../lib/pdf/digitalTicketPdf';
import { generatePaymentReceiptPdf } from '../lib/pdf/receiptPdf';
import { generateQrDataUrl } from '../lib/pdf/qrHelper';
import { launchRazorpayPayment } from '../lib/razorpay';
import type { PublicBookingBundle } from '../types/database';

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
        if (t.ticket_kind === 'DIGITAL') {
          qrs[t.id] = await generateQrDataUrl(t.qr_token, { width: 260 });
        }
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
      await launchRazorpayPayment({
        bookingReference: ref,
        publicAccessToken: token,
        restaurantName: bundle.booking.restaurant_name,
        eventTitle: bundle.booking.event_title,
        quantity: bundle.booking.quantity,
        customerName: bundle.booking.customer_name,
        customerMobile: bundle.booking.customer_mobile,
        customerEmail: bundle.booking.customer_email,
        onVerified: async () => {
          setActionMsg('Payment verified! Your Digital QR Tickets are ready below.');
          await fetchBooking();
          setProcessingPay(false);
        },
        onFailed: async (msg) => {
          setError(`Payment failed: ${msg}`);
          await fetchBooking();
          setProcessingPay(false);
        },
        onCancelled: async () => {
          setActionMsg('Payment checkout closed. Click Pay Online to complete.');
          await fetchBooking();
          setProcessingPay(false);
        },
      });
    } catch (err) {
      setError((err as Error).message);
      setProcessingPay(false);
    }
  };

  const handleDownloadAllPdf = async () => {
    if (!bundle || bundle.tickets.length === 0) return;
    await generateDigitalTicketsPdf(
      bundle.tickets.map((t) => ({
        ticketNumber: t.ticket_number,
        qrToken: t.qr_token,
        customerName: t.guest_name || bundle.booking.customer_name,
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

  const handleDownloadSinglePdf = async (t: PublicBookingBundle['tickets'][number]) => {
    if (!bundle) return;
    await generateDigitalTicketsPdf(
      [
        {
          ticketNumber: t.ticket_number,
          qrToken: t.qr_token,
          customerName: t.guest_name || bundle.booking.customer_name,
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
        },
      ],
      `${t.ticket_number}.pdf`
    );
  };

  const handleDownloadReceiptPdf = () => {
    if (!bundle) return;
    const b = bundle.booking;
    const methodLabel = b.payment_instrument_summary
      ? `${b.payment_method ?? 'ONLINE'} — ${b.payment_instrument_summary}`
      : b.payment_method ?? 'VERIFIED';
    generatePaymentReceiptPdf({
      receiptNumber: b.receipt_number || `RCPT-${b.booking_reference}`,
      bookingReference: b.booking_reference,
      customerName: b.customer_name,
      customerMobile: b.customer_mobile,
      customerEmail: b.customer_email,
      restaurantName: b.restaurant_name,
      eventTitle: b.event_title,
      eventDateLabel: formatEventDate(b.event_date),
      venueName: b.venue_name,
      venueAddress: b.venue_address,
      quantity: b.quantity,
      unitPriceInr: b.unit_price_inr,
      totalAmountInr: b.total_amount_inr,
      paymentMethodLabel: methodLabel,
      transactionReference: b.razorpay_payment_id || b.transaction_reference,
      verifiedAtIso: b.verified_at || b.confirmed_at,
      ticketNumbers: bundle.tickets.map((t) => t.ticket_number),
    });
  };

  const b = bundle?.booking;
  const isPaid = b?.payment_status === 'PAID' && b?.status === 'CONFIRMED';
  const isCancelledOrExpired = b?.status === 'CANCELLED' || b?.status === 'EXPIRED';
  const isFailed = b?.payment_status === 'FAILED';
  const isPayAtRestaurant =
    b?.ticket_type === 'PHYSICAL' ||
    b?.payment_method === 'PAY_AT_RESTAURANT' ||
    b?.payment_method === 'CASH';
  const canPayOnline =
    Boolean(b) &&
    !isPaid &&
    !isCancelledOrExpired &&
    b?.ticket_type === 'DIGITAL' &&
    event.razorpay_configured !== false;

  const digitalTickets = (bundle?.tickets ?? []).filter((t) => t.ticket_kind === 'DIGITAL');
  const physicalTickets = (bundle?.tickets ?? []).filter((t) => t.ticket_kind === 'PHYSICAL');

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F2EB] flex flex-col">
      <Navbar />

      <main className="flex-1 py-8 sm:py-12">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 space-y-6">
          {loading ? (
            <div className="luxury-card rounded-2xl p-12 text-center">
              <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#D4AF37] border-t-transparent" />
              <p className="mt-4 text-sm text-neutral-400">Loading booking confirmation...</p>
            </div>
          ) : error && !bundle ? (
            <div className="luxury-card rounded-2xl p-8 text-center space-y-4">
              <AlertCircle className="mx-auto h-10 w-10 text-rose-400" />
              <h1 className="font-display text-2xl font-bold text-white">Booking Not Found</h1>
              <p className="text-sm text-neutral-400">{error}</p>
              <Link
                to="/book"
                className="inline-flex rounded-xl bg-[#D4AF37] px-6 py-3.5 text-xs font-bold uppercase tracking-wider text-[#0A0A0C]"
              >
                Book Tickets
              </Link>
            </div>
          ) : b ? (
            <>
              <div className="luxury-card rounded-2xl p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-800 pb-5">
                  <div className="flex items-start gap-3.5">
                    {isPaid ? (
                      <CheckCircle2 className="mt-1 h-9 w-9 shrink-0 text-emerald-400" />
                    ) : isCancelledOrExpired || isFailed ? (
                      <XCircle className="mt-1 h-9 w-9 shrink-0 text-rose-400" />
                    ) : (
                      <Clock className="mt-1 h-9 w-9 shrink-0 text-amber-400" />
                    )}
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                        {isPaid
                          ? 'Booking Confirmed'
                          : b.status === 'EXPIRED'
                            ? 'Reservation Expired'
                            : b.status === 'CANCELLED'
                              ? 'Booking Cancelled'
                              : isFailed
                                ? 'Payment Failed'
                                : isPayAtRestaurant
                                  ? 'Reserved — Pay at Restaurant'
                                  : 'Awaiting Online Payment'}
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
                      className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-300 hover:border-[#D4AF37]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Refresh
                    </button>
                  </div>
                </div>

                <div className="grid gap-4 grid-cols-2 sm:grid-cols-4 text-sm">
                  <div>
                    <p className="text-xs uppercase text-neutral-500">Guest</p>
                    <p className="mt-1 font-semibold text-white">{b.customer_name}</p>
                    {b.customer_email && (
                      <p className="mt-0.5 text-xs text-neutral-400 break-all">{b.customer_email}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs uppercase text-neutral-500">Mobile</p>
                    <p className="mt-1 font-semibold text-white">{b.customer_mobile}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase text-neutral-500">Tickets</p>
                    <p className="mt-1 font-semibold text-white">
                      {b.quantity} {b.ticket_type === 'DIGITAL' ? 'Digital' : 'Physical'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs uppercase text-neutral-500">Total</p>
                    <p className="mt-1 text-xl font-bold text-[#D4AF37]">
                      {formatINR(b.total_amount_inr)}
                    </p>
                  </div>
                </div>

                {isPaid && b.customer_email && b.ticket_type === 'DIGITAL' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-[#0A0A0C] px-4 py-3 text-xs">
                    <div className="text-neutral-300">
                      Ticket PDF Email ({b.customer_email})
                    </div>
                    <StatusBadge status={b.email_delivery_status ?? 'PENDING'} />
                  </div>
                )}

                {!isPaid && !isCancelledOrExpired && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-5 space-y-4">
                    {canPayOnline ? (
                      <>
                        <p className="text-sm text-neutral-200">
                          Complete online payment via Razorpay to receive your Digital QR Tickets.
                        </p>
                        <button
                          type="button"
                          onClick={handleRazorpayCheckout}
                          disabled={processingPay}
                          className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-4 text-sm font-bold uppercase tracking-wider text-[#0A0A0C] hover:bg-[#F0D78C] disabled:opacity-50"
                        >
                          <CreditCard className="h-5 w-5" />
                          {processingPay
                            ? 'Opening Razorpay...'
                            : `Pay ${formatINR(b.total_amount_inr)} Online`}
                        </button>
                      </>
                    ) : isPayAtRestaurant ? (
                      <div className="flex items-start gap-3 text-sm text-neutral-200">
                        <Store className="h-6 w-6 shrink-0 text-[#D4AF37] mt-0.5" />
                        <div className="space-y-1">
                          <p className="font-semibold text-white">
                            Visit Flavours Restaurant, Gudivada to Pay {formatINR(b.total_amount_inr)}
                          </p>
                          <p className="text-xs text-neutral-300 leading-relaxed">
                            Show booking reference <strong>{b.booking_reference}</strong> or mobile{' '}
                            <strong>{b.customer_mobile}</strong>. Physical tickets are assigned after
                            payment is confirmed at the restaurant desk.
                          </p>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}

                {isCancelledOrExpired && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/25 p-5 space-y-3">
                    <p className="text-sm text-rose-200">
                      {b.status === 'EXPIRED'
                        ? 'This online payment session expired.'
                        : 'This booking has been cancelled.'}
                    </p>
                    <Link
                      to="/book"
                      className="inline-flex rounded-xl bg-[#D4AF37] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#0A0A0C]"
                    >
                      Book Again
                    </Link>
                  </div>
                )}

                {actionMsg && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3.5 text-sm text-emerald-200">
                    {actionMsg}
                  </div>
                )}
                {error && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-sm text-rose-200">
                    {error}
                  </div>
                )}

                {isPaid && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-800 pt-5">
                    <div className="text-xs text-neutral-400">
                      <p className="font-semibold text-white">
                        Receipt: {b.receipt_number || `RCPT-${b.booking_reference}`}
                      </p>
                      <p>
                        Paid via {b.payment_instrument_summary || b.payment_method} •{' '}
                        {formatISTDateTime(b.verified_at || b.confirmed_at)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        onClick={handleDownloadReceiptPdf}
                        className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/40 bg-[#141418] px-4 py-3 text-xs font-semibold uppercase tracking-wider text-[#F0D78C]"
                      >
                        <FileText className="h-4 w-4" />
                        Receipt PDF
                      </button>
                      {digitalTickets.length > 0 && (
                        <button
                          type="button"
                          onClick={handleDownloadAllPdf}
                          className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#0A0A0C]"
                        >
                          <Download className="h-4 w-4" />
                          Download QR PDF ({digitalTickets.length})
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Digital QR Tickets */}
              {isPaid && digitalTickets.length > 0 && (
                <div className="space-y-4">
                  <h2 className="font-display text-2xl font-semibold text-white">
                    Your Digital QR Tickets ({digitalTickets.length})
                  </h2>

                  <div className="grid gap-4 sm:grid-cols-2">
                    {digitalTickets.map((t) => {
                      const guestName = t.guest_name || b.customer_name;
                      const shareUrl = buildShareableTicketUrl(t.qr_token);
                      const waUrl = buildWhatsAppShareUrl({
                        customerName: guestName,
                        ticketNumber: t.ticket_number,
                        ticketUrl: shareUrl,
                        eventTitle: b.event_title,
                      });
                      return (
                        <div
                          key={t.id}
                          className="luxury-card rounded-2xl p-5 flex flex-col items-center text-center gap-3.5"
                        >
                          <div className="w-full flex items-center justify-between">
                            <span className="font-mono-code text-base font-bold text-[#D4AF37]">
                              {t.ticket_number}
                            </span>
                            <StatusBadge status={t.status} />
                          </div>

                          <div className="w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-left text-xs">
                            <p className="text-neutral-400">Guest</p>
                            <p className="font-semibold text-white">{guestName}</p>
                            <p className="mt-0.5 text-[11px] text-neutral-500">
                              Ref: {b.booking_reference}
                            </p>
                          </div>

                          {qrMap[t.id] ? (
                            <img
                              src={qrMap[t.id]}
                              alt={`QR for ${t.ticket_number}`}
                              className="h-44 w-44 rounded-xl bg-white p-2"
                            />
                          ) : (
                            <div className="flex h-44 w-44 items-center justify-center rounded-xl bg-neutral-900">
                              <QrCode className="h-10 w-10 text-neutral-600" />
                            </div>
                          )}

                          <p className="text-xs text-neutral-400">
                            Present this QR code at Flavours Entrance Gate on 31 Dec 2026.
                          </p>

                          <div className="grid w-full grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => handleDownloadSinglePdf(t)}
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D4AF37] py-2.5 text-xs font-bold text-[#0A0A0C]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Save PDF
                            </button>
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-2.5 text-xs font-semibold text-emerald-300"
                            >
                              <Share2 className="h-3.5 w-3.5" />
                              WhatsApp
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Physical Passes Confirmed */}
              {isPaid && physicalTickets.length > 0 && (
                <div className="luxury-card rounded-2xl p-6 space-y-3">
                  <h2 className="font-display text-2xl font-semibold text-white">
                    Your Physical Passes ({physicalTickets.length})
                  </h2>
                  <p className="text-sm text-neutral-400">
                    Payment verified! Individual physical passes for booking {b.booking_reference}:
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {physicalTickets.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between rounded-lg border border-[#D4AF37]/40 bg-[#0A0A0C] px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-mono-code text-sm font-bold text-[#D4AF37]">
                            {t.ticket_number}
                          </span>
                          <p className="text-neutral-300">{t.guest_name || b.customer_name}</p>
                        </div>
                        <StatusBadge status={t.status} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </main>

      <Footer />
    </div>
  );
}
