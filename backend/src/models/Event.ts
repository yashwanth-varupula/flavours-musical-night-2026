import mongoose, { Schema, type Document } from 'mongoose';

export interface IEvent extends Document {
  slug: string;
  restaurantName: string;
  eventTitle: string;
  eventSubtitle: string;
  eventDate: string;
  doorsOpenTime: string;
  eventStartTime: string;
  eventEndTime: string;
  timezone: string;
  venueName: string;
  venueAddress: string;
  city: string;
  district: string;
  state: string;
  country: string;
  ticketPriceInr: number;
  physicalTicketQuota: number;
  digitalTicketCapacity: number;
  overallCapacity: number | null;
  foodMenu: Array<{ category: string; items: string[] }>;
  highlights: Array<{ title: string; description: string }>;
  termsAndConditions: string[];
  entryInstructions: string[];
  faq: Array<{ q: string; a: string }>;
  contactPhone: string;
  contactEmail: string;
  upiId: string;
  upiMerchantName: string;
  razorpayEnabled: boolean;
  razorpayKeyId: string;
  isBookingOpen: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const eventSchema = new Schema<IEvent>(
  {
    slug: { type: String, required: true, unique: true, trim: true },
    restaurantName: { type: String, default: 'Flavours Restaurant' },
    eventTitle: { type: String, default: "New Year's Eve Musical Night 2026" },
    eventSubtitle: {
      type: String,
      default: 'Celebrate the final night of 2026 with music, entertainment and delicious food.',
    },
    eventDate: { type: String, default: '2026-12-31' },
    doorsOpenTime: { type: String, default: '07:00 PM IST' },
    eventStartTime: { type: String, default: '07:30 PM IST' },
    eventEndTime: { type: String, default: '12:30 AM IST' },
    timezone: { type: String, default: 'Asia/Kolkata' },
    venueName: { type: String, default: 'Flavours Restaurant — Grand Banquet & Courtyard' },
    venueAddress: {
      type: String,
      default: 'Main Road, Gudivada, Krishna District, Andhra Pradesh 521301, India',
    },
    city: { type: String, default: 'Gudivada' },
    district: { type: String, default: 'Krishna District' },
    state: { type: String, default: 'Andhra Pradesh' },
    country: { type: String, default: 'India' },
    ticketPriceInr: { type: Number, default: 1549, min: 1 },
    physicalTicketQuota: { type: Number, default: 99, min: 0 },
    digitalTicketCapacity: { type: Number, default: 151, min: 0 },
    overallCapacity: { type: Number, default: null, min: 0 },
    foodMenu: { type: [{ category: String, items: [String] }], default: [] },
    highlights: { type: [{ title: String, description: String }], default: [] },
    termsAndConditions: { type: [String], default: [] },
    entryInstructions: { type: [String], default: [] },
    faq: { type: [{ q: String, a: String }], default: [] },
    contactPhone: { type: String, default: '+91 98480 00000' },
    contactEmail: { type: String, default: 'events@flavoursrestaurant.in' },
    upiId: { type: String, default: '' },
    upiMerchantName: { type: String, default: 'Flavours Restaurant' },
    razorpayEnabled: { type: Boolean, default: false },
    razorpayKeyId: { type: String, default: '' },
    isBookingOpen: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Event = mongoose.model<IEvent>('Event', eventSchema);
