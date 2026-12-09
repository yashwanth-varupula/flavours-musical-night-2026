import type { EventRecord } from '../types/database';

/**
 * Baseline public event copy used solely for displaying static event metadata
 * before the backend API is connected. Never used for fake bookings, payments, or tickets.
 */
export const DEFAULT_EVENT_CONFIG: EventRecord = {
  id: '',
  slug: 'flavours-musical-night-2026',
  restaurant_name: 'Flavours Restaurant',
  event_title: "New Year's Eve Musical Night 2026",
  event_subtitle: 'Celebrate the final night of 2026 with music, entertainment and delicious food.',
  event_date: '2026-12-31',
  doors_open_time: '07:00 PM IST',
  event_start_time: '07:30 PM IST',
  event_end_time: '12:30 AM IST',
  timezone: 'Asia/Kolkata',
  venue_name: 'Flavours Restaurant — Grand Banquet & Courtyard',
  venue_address: 'Main Road, Gudivada, Krishna District, Andhra Pradesh 521301, India',
  city: 'Gudivada',
  district: 'Krishna District',
  state: 'Andhra Pradesh',
  country: 'India',
  ticket_price_inr: 1549,
  physical_ticket_quota: 99,
  digital_ticket_capacity: 151,
  overall_capacity: null,
  food_menu: [
    {
      category: 'Welcome Refreshments',
      items: [
        'Signature Spiced Mocktail',
        'Crispy Corn & Pepper Chilly',
        'Tandoori Paneer Tikka / Chicken Malai Kebab',
      ],
    },
    {
      category: 'Gala Buffet — Starters & Mains',
      items: [
        'Hyderabadi Dum Biryani (Veg & Non-Veg)',
        'Butter Garlic Naan & Assorted Kulchas',
        'Paneer Lababdar & Andhra Kodi Kura',
        'Dal Makhani & Jeera Pulao',
      ],
    },
    {
      category: 'Midnight Desserts & Beverages',
      items: [
        'Warm Gulab Jamun with Vanilla Bean Gelato',
        'Double Ka Meetha',
        'Artisanal Filter Coffee & Masala Chai',
      ],
    },
  ],
  highlights: [
    {
      title: 'Live Musical Concert',
      description:
        'High-energy live band and acoustic sets performing Telugu, Hindi, and evergreen New Year countdown hits.',
    },
    {
      title: 'Curated Gala Feast',
      description:
        'Unlimited signature starters, grand buffet dinner, and festive desserts crafted by Flavours Master Chefs.',
    },
    {
      title: 'Midnight Countdown Celebration',
      description:
        'Synchronized 2027 countdown toast, stage lighting, and family-friendly celebratory atmosphere.',
    },
    {
      title: 'Secured QR Entry Pass',
      description:
        'Fast contactless gate check-in with cryptographically unique physical & digital QR passes.',
    },
  ],
  terms_and_conditions: [
    'Ticket is valid strictly for one person entry on 31 December 2026 unless part of a multi-ticket booking.',
    'Entry is permitted only after payment verification and valid QR code scan at the venue gate.',
    'Tickets are non-transferable once checked in and non-refundable after 28 December 2026.',
    'Management reserves the right to refuse admission for safety or conduct violations.',
    'Outside food, beverages, and prohibited items are not permitted inside the venue.',
  ],
  entry_instructions: [
    'Arrive between 07:00 PM and 08:30 PM IST for smooth check-in and welcome refreshments.',
    'Keep your Digital Ticket PDF / link or Physical Ticket card ready at the Flavours Entrance Gate.',
    'For group bookings, members may arrive together or check in partially up to your paid ticket count.',
  ],
  faq: [
    {
      q: 'What is included in the ₹1,549 ticket?',
      a: "Full access to the New Year's Eve Musical Night live performance, welcome mocktail, unlimited gala buffet dinner, desserts, and midnight celebration.",
    },
    {
      q: 'How do I receive my digital tickets after booking?',
      a: 'Once payment is verified (automatically via Razorpay or verified by our team for UPI/Cash), your unique QR tickets become immediately downloadable as PDFs and shareable via link.',
    },
    {
      q: 'Can I buy physical printed tickets at Flavours Restaurant?',
      a: 'Yes! Limited-edition physical tickets (FLV-0001 to FLV-0099) are available at the Flavours Restaurant counter in Gudivada, or via Pay at Restaurant online reservations.',
    },
    {
      q: 'If I book 4 tickets, do all 4 guests have to enter at the exact same time?',
      a: 'No. Our gate scanner supports partial group check-in, so members of your group can enter separately up to your total paid tickets.',
    },
  ],
  contact_phone: '+91 98480 00000',
  contact_email: 'events@flavoursrestaurant.in',
  upi_id: '',
  upi_merchant_name: 'Flavours Restaurant',
  razorpay_enabled: false,
  razorpay_key_id: '',
  is_booking_open: true,
};
