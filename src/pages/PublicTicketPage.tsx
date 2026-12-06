import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Download, MapPin, Calendar, Share2, AlertCircle } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { StatusBadge } from '../components/StatusBadge';
import { api } from '../lib/api';
import {
  buildShareableTicketUrl,
  buildWhatsAppShareUrl,
  formatEventDate,
  formatINR,
} from '../lib/formatters';
import { generateDigitalTicketsPdf } from '../lib/pdf/digitalTicketPdf';
import { generateQrDataUrl } from '../lib/pdf/qrHelper';

interface PublicTicketData {
  id: string;
  ticket_number: string;
  ticket_kind: 'DIGITAL' | 'PHYSICAL';
  qr_token: string;
  unit_price_inr: number;
  status: string;
  admitted_count: number;
  booking_reference: string | null;
  payment_status: string | null;
  customer_name: string | null;
  restaurant_name: string;
  event_title: string;
  event_date: string;
  venue_name: string;
  venue_address: string;
  doors_open_time: string;
  contact_phone: string;
  entry_instructions?: string[];
}

export function PublicTicketPage() {
  const { qrToken = '' } = useParams();
  const [ticket, setTicket] = useState<PublicTicketData | null>(null);
  const [qrUrl, setQrUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      if (!qrToken) {
        setLoading(false);
        setError('Ticket pass unavailable.');
        return;
      }
      try {
        const res = await api.get<{ ticket: PublicTicketData }>(
          `/tickets/public/${encodeURIComponent(qrToken)}`,
          { auth: false }
        );
        setTicket(res.ticket);
        setQrUrl(await generateQrDataUrl(res.ticket.qr_token, { width: 300 }));
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [qrToken]);

  const handleDownload = async () => {
    if (!ticket) return;
    await generateDigitalTicketsPdf(
      [
        {
          ticketNumber: ticket.ticket_number,
          qrToken: ticket.qr_token,
          customerName: ticket.customer_name ?? 'Guest',
          bookingReference: ticket.booking_reference ?? 'DIRECT',
          unitPriceInr: ticket.unit_price_inr,
          restaurantName: ticket.restaurant_name,
          eventTitle: ticket.event_title,
          eventDateLabel: formatEventDate(ticket.event_date),
          doorsOpenTime: ticket.doors_open_time,
          venueName: ticket.venue_name,
          venueAddress: ticket.venue_address,
          contactPhone: ticket.contact_phone,
          entryInstructions: ticket.entry_instructions,
        },
      ],
      `${ticket.ticket_number}.pdf`
    );
  };

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F2EB] flex flex-col">
      <Navbar />
      <main className="flex-1 py-10 px-4">
        <div className="mx-auto max-w-md">
          {loading ? (
            <div className="luxury-card rounded-2xl p-10 text-center text-sm text-neutral-400">
              Loading digital pass...
            </div>
          ) : error || !ticket ? (
            <div className="luxury-card rounded-2xl p-8 text-center space-y-4">
              <AlertCircle className="mx-auto h-10 w-10 text-rose-400" />
              <h1 className="font-display text-2xl font-bold text-white">Pass Unavailable</h1>
              <p className="text-sm text-neutral-400">{error}</p>
              <Link to="/" className="inline-block text-xs text-[#D4AF37] underline">
                Return Home
              </Link>
            </div>
          ) : (
            <div className="luxury-card rounded-2xl overflow-hidden border border-[#D4AF37]/40">
              <div className="border-b border-[#D4AF37]/30 bg-[#141418] p-6 text-center">
                <p className="text-[11px] font-semibold tracking-[0.25em] text-[#D4AF37] uppercase">
                  {ticket.restaurant_name}
                </p>
                <h1 className="mt-1 font-display text-3xl font-bold text-white">
                  MUSICAL NIGHT 2026
                </h1>
                <p className="mt-1 text-xs uppercase tracking-[0.2em] text-[#F0D78C]">
                  {formatEventDate(ticket.event_date)}
                </p>
              </div>

              <div className="p-6 space-y-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[11px] uppercase text-neutral-400">Ticket ID</p>
                    <p className="font-mono-code text-lg font-bold text-[#D4AF37]">
                      {ticket.ticket_number}
                    </p>
                  </div>
                  <StatusBadge status={ticket.status} />
                </div>

                <div className="grid grid-cols-2 gap-4 border-y border-neutral-800 py-4 text-sm">
                  <div>
                    <p className="text-[11px] uppercase text-neutral-500">Guest Name</p>
                    <p className="mt-0.5 font-semibold text-white">
                      {ticket.customer_name ?? 'Unassigned'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase text-neutral-500">Ticket Price</p>
                    <p className="mt-0.5 font-semibold text-white">
                      {formatINR(ticket.unit_price_inr)}
                    </p>
                  </div>
                </div>

                {ticket.payment_status === 'PAID' &&
                ticket.status !== 'CANCELLED' &&
                ticket.status !== 'VOID' ? (
                  <div className="flex flex-col items-center rounded-xl border border-[#D4AF37]/30 bg-[#0A0A0C] p-5">
                    {qrUrl && (
                      <img
                        src={qrUrl}
                        alt={ticket.ticket_number}
                        className="h-52 w-52 rounded-lg bg-white p-2"
                      />
                    )}
                    <p className="mt-3 text-[11px] font-semibold tracking-widest text-[#D4AF37] uppercase">
                      Present QR Code at Entry Gate
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-4 text-center text-xs text-amber-200">
                    This ticket is not active for entry (Payment status:{' '}
                    {ticket.payment_status ?? 'UNVERIFIED'}, Ticket status: {ticket.status}).
                  </div>
                )}

                <div className="space-y-2 text-xs text-neutral-300">
                  <p className="flex items-start gap-2">
                    <Calendar className="mt-0.5 h-3.5 w-3.5 text-[#D4AF37] shrink-0" />
                    <span>Doors open {ticket.doors_open_time}</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 text-[#D4AF37] shrink-0" />
                    <span>
                      {ticket.venue_name}, {ticket.venue_address}
                    </span>
                  </p>
                </div>

                {ticket.payment_status === 'PAID' && (
                  <div className="flex gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-3 text-xs font-bold uppercase tracking-wider text-[#0A0A0C] hover:bg-[#F0D78C]"
                    >
                      <Download className="h-4 w-4" />
                      Save PDF
                    </button>
                    <a
                      href={buildWhatsAppShareUrl({
                        customerName: ticket.customer_name ?? 'Guest',
                        ticketNumber: ticket.ticket_number,
                        ticketUrl: buildShareableTicketUrl(ticket.qr_token),
                        eventTitle: ticket.event_title,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-300"
                    >
                      <Share2 className="h-4 w-4" />
                      Share
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
