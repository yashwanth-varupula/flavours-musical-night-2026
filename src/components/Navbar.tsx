import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X, Ticket, ShieldCheck } from 'lucide-react';

export function Navbar() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  const navLinks = [
    { label: 'Overview', href: '/#highlights' },
    { label: 'Culinary Menu', href: '/#food-menu' },
    { label: 'Venue', href: '/#venue' },
    { label: 'FAQ', href: '/#faq' },
  ];

  const isBooking = location.pathname === '/book';

  return (
    <header className="sticky top-0 z-40 border-b border-[#D4AF37]/20 bg-[#0A0A0C]/92 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-3 group" onClick={() => setOpen(false)}>
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#D4AF37]/60 bg-[#141418] text-[#D4AF37] font-display text-xl font-bold tracking-wider transition-colors group-hover:bg-[#D4AF37] group-hover:text-[#0A0A0C]">
            F
          </div>
          <div>
            <p className="text-xs font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
              Flavours Restaurant
            </p>
            <p className="font-display text-base font-semibold tracking-wide text-white leading-tight">
              Musical Night 2026
            </p>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-7 md:flex">
          {navLinks.map((item) => (
            <a
              key={item.label}
              href={item.href}
              className="text-sm font-medium text-neutral-300 transition-colors hover:text-[#D4AF37]"
            >
              {item.label}
            </a>
          ))}
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-400 transition-colors hover:text-[#D4AF37]"
          >
            <ShieldCheck className="h-4 w-4" />
            Staff Portal
          </Link>
          {!isBooking && (
            <Link
              to="/book"
              className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] px-5 py-2.5 text-xs font-bold tracking-[0.15em] text-[#0A0A0C] uppercase transition-all hover:bg-[#F0D78C]"
            >
              <Ticket className="h-4 w-4" />
              Book Tickets
            </Link>
          )}
        </nav>

        {/* Mobile Toggle */}
        <button
          type="button"
          aria-label="Toggle navigation"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#141418] text-[#D4AF37] md:hidden"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {open && (
        <div className="border-t border-[#D4AF37]/20 bg-[#141418] px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3">
            {navLinks.map((item) => (
              <a
                key={item.label}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-md px-3 py-2 text-sm font-medium text-neutral-200 hover:bg-[#1C1C22] hover:text-[#D4AF37]"
              >
                {item.label}
              </a>
            ))}
            <Link
              to="/admin"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-neutral-300 hover:bg-[#1C1C22] hover:text-[#D4AF37]"
            >
              <ShieldCheck className="h-4 w-4" />
              Staff & Admin Portal
            </Link>
            <Link
              to="/book"
              onClick={() => setOpen(false)}
              className="mt-1 flex items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-4 py-3 text-xs font-bold tracking-[0.16em] text-[#0A0A0C] uppercase"
            >
              <Ticket className="h-4 w-4" />
              Book Your Tickets
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
