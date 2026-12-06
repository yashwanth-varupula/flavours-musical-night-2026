import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  MapPin,
  Music,
  UtensilsCrossed,
  ShieldCheck,
  Sparkles,
  Phone,
  Mail,
  ChevronDown,
  Ticket,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { ConfigNoticeBanner } from '../components/ConfigNoticeBanner';
import { useEvent } from '../context/EventContext';
import { formatEventDate, formatINR } from '../lib/formatters';

export function HomePage() {
  const { event } = useEvent();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F2EB] flex flex-col">
      <ConfigNoticeBanner />
      <Navbar />

      <main className="flex-1">
        {/* HERO SECTION */}
        <section className="relative overflow-hidden border-b border-[#D4AF37]/20 bg-[#0A0A0C]">
          {/* Subtle radial luxury gold ambiance without cheap gradients */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-30"
            style={{
              background:
                'radial-gradient(circle at 50% 0%, rgba(212, 175, 55, 0.22), transparent 62%)',
            }}
          />
          <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8 lg:py-28 text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/40 bg-[#141418] px-4 py-1.5 text-[11px] font-semibold tracking-[0.25em] text-[#D4AF37] uppercase">
              <Sparkles className="h-3.5 w-3.5" />
              {event.restaurant_name} Presents
            </div>

            <p className="mt-6 text-xs sm:text-sm font-semibold tracking-[0.35em] text-[#F0D78C] uppercase">
              NEW YEAR&apos;S EVE 2026
            </p>

            <h1 className="mt-3 font-display text-5xl font-bold tracking-tight text-white sm:text-6xl lg:text-7xl">
              MUSICAL NIGHT
            </h1>

            <p className="mt-4 inline-block border-y border-[#D4AF37]/40 px-6 py-2 text-sm sm:text-base font-semibold tracking-[0.28em] text-[#D4AF37] uppercase">
              31 DECEMBER 2026
            </p>

            <p className="mx-auto mt-6 max-w-2xl text-base sm:text-lg leading-relaxed text-neutral-300">
              {event.event_subtitle}
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
              <div className="rounded-lg border border-[#D4AF37]/30 bg-[#141418] px-6 py-3.5">
                <span className="text-xs uppercase tracking-[0.18em] text-neutral-400">
                  Ticket Price
                </span>
                <p className="mt-0.5 text-2xl font-bold text-[#D4AF37]">
                  {formatINR(event.ticket_price_inr)}{' '}
                  <span className="text-xs font-normal text-neutral-300">per person</span>
                </p>
              </div>

              <Link
                to="/book"
                className="inline-flex w-full sm:w-auto items-center justify-center gap-3 rounded-lg bg-[#D4AF37] px-8 py-4 text-sm font-bold tracking-[0.18em] text-[#0A0A0C] uppercase shadow-lg shadow-[#D4AF37]/15 transition-all hover:bg-[#F0D78C]"
              >
                BOOK YOUR TICKETS
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-3 max-w-3xl mx-auto text-left">
              <div className="rounded-lg border border-neutral-800 bg-[#141418]/90 px-4 py-3 flex items-center gap-3">
                <Calendar className="h-5 w-5 text-[#D4AF37] shrink-0" />
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-neutral-400">Date</p>
                  <p className="text-sm font-medium text-white">{formatEventDate(event.event_date)}</p>
                </div>
              </div>
              <div className="rounded-lg border border-neutral-800 bg-[#141418]/90 px-4 py-3 flex items-center gap-3">
                <Clock className="h-5 w-5 text-[#D4AF37] shrink-0" />
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-neutral-400">Timings</p>
                  <p className="text-sm font-medium text-white">
                    {event.doors_open_time} onwards
                  </p>
                </div>
              </div>
              <div className="rounded-lg border border-neutral-800 bg-[#141418]/90 px-4 py-3 flex items-center gap-3">
                <MapPin className="h-5 w-5 text-[#D4AF37] shrink-0" />
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-neutral-400">Location</p>
                  <p className="text-sm font-medium text-white">
                    {event.city}, {event.state}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* EVENT HIGHLIGHTS */}
        <section id="highlights" className="border-b border-neutral-900 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
                The Experience
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold text-white sm:text-4xl">
                Event Highlights
              </h2>
              <p className="mt-3 text-sm sm:text-base text-neutral-400">
                An unforgettable New Year&apos;s Eve evening curated exclusively for families,
                friends, and music lovers in Gudivada.
              </p>
            </div>

            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {event.highlights.map((item, index) => {
                const icons = [Music, UtensilsCrossed, Sparkles, ShieldCheck];
                const Icon = icons[index % icons.length];
                return (
                  <div
                    key={item.title}
                    className="luxury-card rounded-xl p-6 transition-colors hover:border-[#D4AF37]/50"
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#D4AF37]/30 bg-[#0A0A0C] text-[#D4AF37]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-5 font-display text-xl font-semibold text-white">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-neutral-400">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* EVENT INFORMATION & TICKET BOOKING INFORMATION */}
        <section className="border-b border-neutral-900 bg-[#101013] py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid gap-8 lg:grid-cols-2">
            {/* Event Information */}
            <div className="luxury-card rounded-2xl p-6 sm:p-8">
              <p className="text-xs font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
                Schedule & Protocol
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold text-white">
                Event Information
              </h2>

              <dl className="mt-6 space-y-4 border-t border-neutral-800 pt-6 text-sm">
                <div className="flex justify-between gap-4 border-b border-neutral-800/70 pb-3">
                  <dt className="text-neutral-400">Event Date</dt>
                  <dd className="font-medium text-white text-right">
                    {formatEventDate(event.event_date)}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-neutral-800/70 pb-3">
                  <dt className="text-neutral-400">Doors Open</dt>
                  <dd className="font-medium text-white text-right">{event.doors_open_time}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-neutral-800/70 pb-3">
                  <dt className="text-neutral-400">Live Musical Program</dt>
                  <dd className="font-medium text-white text-right">
                    {event.event_start_time} – {event.event_end_time}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-neutral-800/70 pb-3">
                  <dt className="text-neutral-400">Timezone</dt>
                  <dd className="font-medium text-white text-right">{event.timezone}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-neutral-400">Admission Price</dt>
                  <dd className="font-semibold text-[#D4AF37] text-right">
                    {formatINR(event.ticket_price_inr)} per person
                  </dd>
                </div>
              </dl>

              <div className="mt-6 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  Entry Instructions
                </p>
                {event.entry_instructions.map((line) => (
                  <p key={line} className="flex items-start gap-2.5 text-sm text-neutral-300">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
                    <span>{line}</span>
                  </p>
                ))}
              </div>
            </div>

            {/* Ticket Booking Information */}
            <div className="luxury-card rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
                  Passes & Pricing
                </p>
                <h2 className="mt-2 font-display text-3xl font-semibold text-white">
                  Ticket Booking Information
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-neutral-400">
                  Book your Digital QR Passes online in seconds, or collect limited-edition
                  printed passes directly from the Flavours Restaurant counter.
                </p>

                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {[1, 2, 3].map((qty) => (
                    <div
                      key={qty}
                      className="rounded-lg border border-[#D4AF37]/25 bg-[#0A0A0C] p-4 text-center"
                    >
                      <p className="text-xs uppercase tracking-wider text-neutral-400">
                        {qty} {qty === 1 ? 'Ticket' : 'Tickets'}
                      </p>
                      <p className="mt-1 text-lg font-bold text-[#D4AF37]">
                        {formatINR(qty * event.ticket_price_inr)}
                      </p>
                    </div>
                  ))}
                </div>

                <ul className="mt-6 space-y-2.5 text-sm text-neutral-300">
                  <li className="flex items-start gap-2.5">
                    <Ticket className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
                    <span>
                      Each ticket generates a unique Ticket ID &amp; cryptographically secure QR code.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
                    <span>
                      Tickets are activated strictly upon verified payment confirmation (Razorpay,
                      UPI, or Restaurant Cash Desk).
                    </span>
                  </li>
                </ul>
              </div>

              <div className="mt-8">
                <Link
                  to="/book"
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-6 py-4 text-xs font-bold tracking-[0.18em] text-[#0A0A0C] uppercase transition-colors hover:bg-[#F0D78C]"
                >
                  Proceed to Ticket Booking
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* CONFIGURABLE FOOD INFORMATION */}
        <section id="food-menu" className="border-b border-neutral-900 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
                  Curated Culinary Experience
                </p>
                <h2 className="mt-2 font-display text-3xl font-semibold text-white sm:text-4xl">
                  Gala Dinner &amp; Refreshments
                </h2>
              </div>
              <p className="text-xs text-neutral-400">
                Included with every {formatINR(event.ticket_price_inr)} admission pass
              </p>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {event.food_menu.map((cat) => (
                <div key={cat.category} className="luxury-card rounded-xl p-6">
                  <div className="flex items-center gap-2.5 border-b border-[#D4AF37]/25 pb-3">
                    <UtensilsCrossed className="h-4 w-4 text-[#D4AF37]" />
                    <h3 className="font-display text-xl font-semibold text-[#F0D78C]">
                      {cat.category}
                    </h3>
                  </div>
                  <ul className="mt-4 space-y-2.5 text-sm text-neutral-300">
                    {cat.items.map((dish) => (
                      <li key={dish} className="flex items-start gap-2">
                        <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#D4AF37] shrink-0" />
                        <span>{dish}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* VENUE & CONTACT DETAILS */}
        <section id="venue" className="border-b border-neutral-900 bg-[#101013] py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid gap-8 md:grid-cols-2">
            <div className="luxury-card rounded-2xl p-6 sm:p-8">
              <p className="text-xs font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
                Destination
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold text-white">
                Venue Information
              </h2>
              <p className="mt-4 text-lg font-medium text-[#F0D78C]">{event.venue_name}</p>
              <p className="mt-2 text-sm leading-relaxed text-neutral-300">
                {event.venue_address}
              </p>
              <div className="mt-6 grid grid-cols-2 gap-4 border-t border-neutral-800 pt-5 text-sm">
                <div>
                  <p className="text-xs text-neutral-500 uppercase">City / Town</p>
                  <p className="mt-1 font-medium text-white">{event.city}</p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500 uppercase">District</p>
                  <p className="mt-1 font-medium text-white">{event.district}</p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500 uppercase">State</p>
                  <p className="mt-1 font-medium text-white">{event.state}</p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500 uppercase">Country</p>
                  <p className="mt-1 font-medium text-white">{event.country}</p>
                </div>
              </div>
            </div>

            <div className="luxury-card rounded-2xl p-6 sm:p-8">
              <p className="text-xs font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
                Concierge &amp; Box Office
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold text-white">
                Contact Details
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-neutral-400">
                For group reservations, corporate tables, or physical counter ticket inquiries in
                Gudivada, reach our event desk directly.
              </p>
              <div className="mt-6 space-y-4">
                <a
                  href={`tel:${event.contact_phone}`}
                  className="flex items-center gap-4 rounded-xl border border-neutral-800 bg-[#0A0A0C] p-4 transition-colors hover:border-[#D4AF37]/50"
                >
                  <Phone className="h-5 w-5 text-[#D4AF37]" />
                  <div>
                    <p className="text-xs uppercase tracking-wider text-neutral-400">
                      Box Office Phone
                    </p>
                    <p className="text-base font-medium text-white">{event.contact_phone}</p>
                  </div>
                </a>
                <a
                  href={`mailto:${event.contact_email}`}
                  className="flex items-center gap-4 rounded-xl border border-neutral-800 bg-[#0A0A0C] p-4 transition-colors hover:border-[#D4AF37]/50"
                >
                  <Mail className="h-5 w-5 text-[#D4AF37]" />
                  <div>
                    <p className="text-xs uppercase tracking-wider text-neutral-400">Email Desk</p>
                    <p className="text-base font-medium text-white">{event.contact_email}</p>
                  </div>
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ SECTION */}
        <section id="faq" className="py-16 sm:py-20">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <div className="text-center">
              <p className="text-xs font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
                Questions &amp; Answers
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold text-white sm:text-4xl">
                Frequently Asked Questions
              </h2>
            </div>

            <div className="mt-10 space-y-3">
              {event.faq.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div
                    key={item.q}
                    className="rounded-xl border border-neutral-800 bg-[#141418] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm sm:text-base font-medium text-white hover:text-[#D4AF37]"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#D4AF37] transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="border-t border-neutral-800/70 px-5 py-4 text-sm leading-relaxed text-neutral-300">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
