import { Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  MapPin,
  Sparkles,
  Phone,
  ArrowRight,
  UtensilsCrossed,
  QrCode,
  Store,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { ConfigNoticeBanner } from '../components/ConfigNoticeBanner';
import { useEvent } from '../context/EventContext';
import { formatEventDate, formatINR } from '../lib/formatters';

export function HomePage() {
  const { event } = useEvent();

  const gallery = [
    {
      src: '/images/event-music.svg',
      title: 'Live Musical Concert',
      caption: 'Telugu, Hindi & New Year countdown hits live on stage from 07:30 PM IST.',
    },
    {
      src: '/images/event-dining.jpg',
      title: 'Gala Dinner & Refreshments',
      caption: 'Unlimited welcome mocktails, signature starters, grand buffet & desserts.',
    },
    {
      src: '/images/event-celebration.svg',
      title: 'Midnight 2027 Countdown',
      caption: 'Festive courtyard ambiance with family & friends in Gudivada.',
    },
  ];

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F2EB] flex flex-col">
      <ConfigNoticeBanner />
      <Navbar />

      <main className="flex-1">
        {/* HERO SECTION */}
        <section className="relative overflow-hidden border-b border-[#D4AF37]/20 bg-[#0A0A0C]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-30"
            style={{
              background:
                'radial-gradient(circle at 50% 0%, rgba(212, 175, 55, 0.25), transparent 62%)',
            }}
          />
          <div className="relative mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20 text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/40 bg-[#141418] px-4 py-1.5 text-xs font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
              <Sparkles className="h-3.5 w-3.5" />
              {event.restaurant_name} Presents
            </div>

            <p className="mt-5 text-xs sm:text-sm font-semibold tracking-[0.32em] text-[#F0D78C] uppercase">
              NEW YEAR&apos;S EVE 2026
            </p>

            <h1 className="mt-2 font-display text-4xl font-bold tracking-tight text-white sm:text-6xl lg:text-7xl">
              MUSICAL NIGHT
            </h1>

            <p className="mt-4 inline-block border-y border-[#D4AF37]/40 px-6 py-2 text-sm sm:text-base font-semibold tracking-[0.25em] text-[#D4AF37] uppercase">
              31 DECEMBER 2026
            </p>

            <p className="mx-auto mt-5 max-w-xl text-base sm:text-lg leading-relaxed text-neutral-300">
              {event.event_subtitle}
            </p>

            {/* Primary Ticket Price & CTA */}
            <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
              <div className="w-full sm:w-auto rounded-xl border border-[#D4AF37]/40 bg-[#141418] px-7 py-4">
                <p className="text-xs uppercase tracking-[0.18em] text-neutral-400">Ticket Price</p>
                <p className="mt-0.5 text-3xl font-bold text-[#D4AF37]">
                  {formatINR(event.ticket_price_inr)}{' '}
                  <span className="text-sm font-normal text-neutral-300">/ person</span>
                </p>
              </div>

              <Link
                to="/book"
                className="inline-flex w-full sm:w-auto items-center justify-center gap-3 rounded-xl bg-[#D4AF37] px-9 py-5 text-sm sm:text-base font-bold tracking-[0.16em] text-[#0A0A0C] uppercase shadow-lg shadow-[#D4AF37]/20 transition-all hover:bg-[#F0D78C]"
              >
                BOOK YOUR TICKETS
                <ArrowRight className="h-5 w-5" />
              </Link>
            </div>

            {/* Key Event Pills */}
            <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-3 max-w-3xl mx-auto text-left">
              <div className="rounded-xl border border-neutral-800 bg-[#141418] px-4 py-3.5 flex items-center gap-3">
                <Calendar className="h-5 w-5 text-[#D4AF37] shrink-0" />
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-neutral-400">Date</p>
                  <p className="text-sm font-semibold text-white">
                    {formatEventDate(event.event_date)}
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-neutral-800 bg-[#141418] px-4 py-3.5 flex items-center gap-3">
                <Clock className="h-5 w-5 text-[#D4AF37] shrink-0" />
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-neutral-400">Timings</p>
                  <p className="text-sm font-semibold text-white">
                    {event.doors_open_time} – {event.event_end_time}
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-neutral-800 bg-[#141418] px-4 py-3.5 flex items-center gap-3">
                <MapPin className="h-5 w-5 text-[#D4AF37] shrink-0" />
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-neutral-400">Location</p>
                  <p className="text-sm font-semibold text-white">
                    {event.city}, {event.state}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* EVENT PHOTOS */}
        <section className="border-b border-neutral-900 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="text-center max-w-xl mx-auto">
              <p className="text-xs font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
                Evening Preview
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold text-white sm:text-4xl">
                Music, Dining &amp; Celebration
              </h2>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {gallery.map((item) => (
                <div
                  key={item.title}
                  className="luxury-card overflow-hidden rounded-2xl flex flex-col"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden bg-neutral-900">
                    <img
                      src={item.src}
                      alt={item.title}
                      className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                    />
                  </div>
                  <div className="p-5 flex-1">
                    <h3 className="font-display text-xl font-semibold text-[#F0D78C]">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-neutral-300">
                      {item.caption}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SIMPLE EVENT INFO, MENU & TICKET OPTIONS */}
        <section id="event-info" className="py-14 sm:py-16 bg-[#101013]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 grid gap-8 lg:grid-cols-2">
            {/* Venue & Dinner Summary */}
            <div className="luxury-card rounded-2xl p-6 sm:p-8 space-y-6">
              <div>
                <p className="text-xs font-semibold tracking-[0.2em] text-[#D4AF37] uppercase">
                  Venue &amp; Gala Dinner
                </p>
                <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold text-white">
                  {event.venue_name}
                </h2>
                <p className="mt-2 text-sm text-neutral-300">{event.venue_address}</p>
              </div>

              <div className="border-t border-neutral-800 pt-5 space-y-3">
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  <UtensilsCrossed className="h-4 w-4" />
                  Included With Every Ticket
                </p>
                <div className="grid gap-3 sm:grid-cols-3 text-xs text-neutral-300">
                  {event.food_menu.map((cat) => (
                    <div
                      key={cat.category}
                      className="rounded-xl border border-neutral-800 bg-[#0A0A0C] p-3.5"
                    >
                      <p className="font-semibold text-[#F0D78C]">{cat.category}</p>
                      <p className="mt-1.5 leading-relaxed text-neutral-400">
                        {cat.items.slice(0, 2).join(' • ')}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-neutral-800 pt-4 flex items-center gap-3 text-sm text-neutral-300">
                <Phone className="h-4 w-4 text-[#D4AF37] shrink-0" />
                <span>
                  Questions? Call <strong className="text-white">{event.contact_phone}</strong>
                </span>
              </div>
            </div>

            {/* Simple How Booking Works */}
            <div className="luxury-card rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-semibold tracking-[0.2em] text-[#D4AF37] uppercase">
                    Quick &amp; Easy Booking
                  </p>
                  <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold text-white">
                    Two Simple Ways to Book
                  </h2>
                </div>

                <div className="space-y-3">
                  <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0A0A0C] p-4 flex items-start gap-3.5">
                    <QrCode className="h-6 w-6 text-[#D4AF37] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-base font-semibold text-white">
                        Pay Online — Instant Digital QR Ticket
                      </p>
                      <p className="mt-1 text-sm text-neutral-400">
                        Pay securely via UPI, GPay, PhonePe, Cards, or Net Banking and receive your
                        unique QR passes immediately.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-neutral-800 bg-[#0A0A0C] p-4 flex items-start gap-3.5">
                    <Store className="h-6 w-6 text-[#D4AF37] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-base font-semibold text-white">
                        Pay at Restaurant — Physical Pass
                      </p>
                      <p className="mt-1 text-sm text-neutral-400">
                        Reserve online in seconds and pay at Flavours Restaurant in Gudivada to
                        collect your printed passes.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <Link
                to="/book"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-4 text-sm font-bold tracking-[0.16em] text-[#0A0A0C] uppercase transition-colors hover:bg-[#F0D78C]"
              >
                Book Tickets — {formatINR(event.ticket_price_inr)}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
