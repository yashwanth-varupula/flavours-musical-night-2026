import { Link } from 'react-router-dom';
import { MapPin, Phone, Mail, Calendar } from 'lucide-react';
import { useEvent } from '../context/EventContext';
import { formatEventDate } from '../lib/formatters';

export function Footer() {
  const { event } = useEvent();

  return (
    <footer className="border-t border-[#D4AF37]/20 bg-[#0A0A0C] py-12 text-neutral-400">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-3">
          <div>
            <p className="text-xs font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
              {event.restaurant_name}
            </p>
            <h3 className="mt-2 font-display text-2xl font-semibold text-white">
              {event.event_title}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-neutral-400">
              {event.event_subtitle}
            </p>
          </div>

          <div className="space-y-3 text-sm">
            <p className="text-xs font-semibold tracking-[0.18em] text-[#D4AF37] uppercase">
              Event Venue & Timing
            </p>
            <p className="flex items-start gap-2.5 text-neutral-300">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
              <span>
                {formatEventDate(event.event_date)} • Doors Open {event.doors_open_time}
              </span>
            </p>
            <p className="flex items-start gap-2.5 text-neutral-300">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
              <span>
                {event.venue_name}, {event.venue_address}
              </span>
            </p>
          </div>

          <div className="space-y-3 text-sm">
            <p className="text-xs font-semibold tracking-[0.18em] text-[#D4AF37] uppercase">
              Support & Operations
            </p>
            <p className="flex items-center gap-2.5 text-neutral-300">
              <Phone className="h-4 w-4 shrink-0 text-[#D4AF37]" />
              <a href={`tel:${event.contact_phone}`} className="hover:text-[#D4AF37]">
                {event.contact_phone}
              </a>
            </p>
            <p className="flex items-center gap-2.5 text-neutral-300">
              <Mail className="h-4 w-4 shrink-0 text-[#D4AF37]" />
              <a href={`mailto:${event.contact_email}`} className="hover:text-[#D4AF37]">
                {event.contact_email}
              </a>
            </p>
            <div className="pt-2 flex flex-wrap gap-4 text-xs">
              <Link to="/book" className="text-[#D4AF37] hover:underline">
                Book Tickets
              </Link>
              <Link to="/admin/login" className="text-neutral-400 hover:text-[#D4AF37]">
                Staff Sign In
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-10 border-t border-neutral-800 pt-6 flex flex-col gap-2 text-xs text-neutral-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 {event.restaurant_name}, Gudivada. All rights reserved.</p>
          <p>Timezone: {event.timezone} • Currency: INR (₹)</p>
        </div>
      </div>
    </footer>
  );
}
