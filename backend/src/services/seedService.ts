import bcrypt from 'bcryptjs';
import type { Types } from 'mongoose';
import { Event, type IEvent } from '../models/Event.js';
import { Staff } from '../models/Staff.js';
import { Ticket } from '../models/Ticket.js';
import { User } from '../models/User.js';
import { generateSecureToken } from '../utils/crypto.js';

export const DEFAULT_EVENT_SEED = {
  slug: 'flavours-musical-night-2026',
  restaurantName: 'Flavours Restaurant',
  eventTitle: "New Year's Eve Musical Night 2026",
  eventSubtitle: 'Celebrate the final night of 2026 with music, entertainment and delicious food.',
  eventDate: '2026-12-31',
  doorsOpenTime: '07:00 PM IST',
  eventStartTime: '07:30 PM IST',
  eventEndTime: '12:30 AM IST',
  timezone: 'Asia/Kolkata',
  venueName: 'Flavours Restaurant — Grand Banquet & Courtyard',
  venueAddress: 'Main Road, Gudivada, Krishna District, Andhra Pradesh 521301, India',
  city: 'Gudivada',
  district: 'Krishna District',
  state: 'Andhra Pradesh',
  country: 'India',
  ticketPriceInr: 1549,
  physicalTicketQuota: 99,
  digitalTicketCapacity: 151,
  overallCapacity: null as number | null,
  foodMenu: [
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
  termsAndConditions: [
    'Ticket is valid strictly for one person entry on 31 December 2026 unless part of a multi-ticket booking.',
    'Entry is permitted only after payment verification and valid QR code scan at the venue gate.',
    'Tickets are non-transferable once checked in and non-refundable after 28 December 2026.',
    'Management reserves the right to refuse admission for safety or conduct violations.',
    'Outside food, beverages, and prohibited items are not permitted inside the venue.',
  ],
  entryInstructions: [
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
      a: 'Yes! Limited-edition physical tickets (FLV-0001 to FLV-0099) are available at the Flavours Restaurant counter in Gudivada, or via Pay at Restaurant reservations.',
    },
    {
      q: 'If I book 4 tickets, do all 4 guests have to enter at the exact same time?',
      a: 'No. Our gate scanner supports partial group check-in, so members of your group can enter separately up to your total paid tickets.',
    },
  ],
  contactPhone: '+91 98480 00000',
  contactEmail: 'events@flavoursrestaurant.in',
  upiId: '',
  upiMerchantName: 'Flavours Restaurant',
  razorpayEnabled: false,
  razorpayKeyId: '',
  isBookingOpen: true,
};

export async function ensureDefaultEvent(): Promise<IEvent> {
  const existing = await Event.findOne({ slug: DEFAULT_EVENT_SEED.slug });
  if (existing) return existing;
  return Event.create(DEFAULT_EVENT_SEED);
}

export async function seedInitialSuperAdmin(params: {
  email: string;
  password: string;
  fullName: string;
  employeeCode?: string;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  let user = await User.findOne({ email: normalizedEmail });
  let created = false;
  if (!user) {
    const passwordHash = await bcrypt.hash(params.password, 12);
    user = await User.create({
      email: normalizedEmail,
      passwordHash,
      fullName: params.fullName.trim(),
    });
    created = true;
  }

  let staff = await Staff.findOne({ userId: user._id });
  if (!staff) {
    staff = await Staff.create({
      userId: user._id,
      roleId: 'SUPER_ADMIN',
      employeeCode: params.employeeCode ?? 'FLV-ADMIN-01',
      isActive: true,
    });
    created = true;
  }

  return { user, staff, created };
}

/**
 * Inspects and reconciles physical tickets up to quota (FLV-P-0001..FLV-P-<quota>).
 * Never duplicates existing tickets and never alters SOLD/PRINTED/DAMAGED/CANCELLED/ARCHIVED states.
 */
export async function reconcilePhysicalInventory(
  eventId: Types.ObjectId,
  unitPriceInr: number,
  quota?: number
) {
  const ev = quota !== undefined ? null : await Event.findById(eventId).select('physicalTicketQuota').lean();
  const targetQuota = Math.min(quota ?? ev?.physicalTicketQuota ?? 99, 99);

  const existing = await Ticket.find({
    eventId,
    ticketKind: 'PHYSICAL',
    inventoryStatus: { $ne: 'ARCHIVED' },
  })
    .select('serialNumber ticketNumber qrToken inventoryStatus')
    .lean();

  const existingSerials = new Set(existing.map((t) => t.serialNumber));
  const toCreate = [];

  for (let serial = 1; serial <= targetQuota; serial++) {
    if (!existingSerials.has(serial)) {
      const ticketNumber = `FLV-${String(serial).padStart(4, '0')}`;
      toCreate.push({
        ticketNumber,
        eventId,
        ticketKind: 'PHYSICAL' as const,
        qrToken: generateSecureToken(24),
        unitPriceInr,
        status: 'UNISSUED' as const,
        admittedCount: 0,
        serialNumber: serial,
        inventoryStatus: 'AVAILABLE' as const,
        printedCount: 0,
        handedOver: false,
      });
    }
  }

  if (toCreate.length > 0) {
    await Ticket.insertMany(toCreate, { ordered: false });
  }

  const all = await Ticket.find({
    eventId,
    ticketKind: 'PHYSICAL',
    inventoryStatus: { $ne: 'ARCHIVED' },
  })
    .select('ticketNumber qrToken inventoryStatus')
    .lean();

  const uniqueNumbers = new Set(all.map((t) => t.ticketNumber)).size;
  const uniqueTokens = new Set(all.map((t) => t.qrToken)).size;

  return {
    createdNow: toCreate.length,
    totalPhysical: all.length,
    uniqueTicketNumbers: uniqueNumbers,
    uniqueQrTokens: uniqueTokens,
    available: all.filter((t) => t.inventoryStatus === 'AVAILABLE').length,
    sold: all.filter((t) => t.inventoryStatus === 'SOLD').length,
    reserved: all.filter((t) => t.inventoryStatus === 'RESERVED').length,
    damaged: all.filter((t) => t.inventoryStatus === 'DAMAGED').length,
    cancelled: all.filter((t) => t.inventoryStatus === 'CANCELLED').length,
  };
}
