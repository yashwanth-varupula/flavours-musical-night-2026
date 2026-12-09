import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type BookingSource =
  | 'ONLINE'
  | 'RESTAURANT_DESK'
  | 'WALK_IN'
  | 'PHONE'
  | 'PHYSICAL_ASSIGNMENT';
export type TicketType = 'DIGITAL' | 'PHYSICAL';
export type BookingStatus = 'PENDING_PAYMENT' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'CANCELLED';
export type EmailDeliveryStatus = 'PENDING' | 'SENT' | 'FAILED';

export interface IBooking extends Document {
  bookingReference: string;
  publicAccessToken: string;
  eventId: Types.ObjectId;
  customerId: Types.ObjectId;
  customerEmail: string | null;
  source: BookingSource;
  ticketType: TicketType;
  quantity: number;
  guestNames: string[];
  unitPriceInr: number;
  totalAmountInr: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  emailDeliveryStatus: EmailDeliveryStatus;
  emailSentAt: Date | null;
  emailLastAttemptAt: Date | null;
  emailError: string | null;
  emailMessageId: string | null;
  emailSendCount: number;
  notes: string | null;
  createdByStaffId: Types.ObjectId | null;
  expiresAt: Date | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<IBooking>(
  {
    bookingReference: { type: String, required: true, unique: true, trim: true },
    publicAccessToken: { type: String, required: true, unique: true },
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    customerEmail: { type: String, default: null, lowercase: true, trim: true },
    source: {
      type: String,
      enum: ['ONLINE', 'RESTAURANT_DESK', 'WALK_IN', 'PHONE', 'PHYSICAL_ASSIGNMENT'],
      default: 'ONLINE',
    },
    ticketType: {
      type: String,
      enum: ['DIGITAL', 'PHYSICAL'],
      default: 'DIGITAL',
    },
    quantity: { type: Number, required: true, min: 1, max: 50 },
    guestNames: { type: [String], default: [] },
    unitPriceInr: { type: Number, required: true, min: 1 },
    totalAmountInr: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED', 'EXPIRED'],
      default: 'PENDING_PAYMENT',
    },
    paymentStatus: {
      type: String,
      enum: ['PENDING', 'PAID', 'FAILED', 'REFUNDED', 'CANCELLED'],
      default: 'PENDING',
    },
    emailDeliveryStatus: {
      type: String,
      enum: ['PENDING', 'SENT', 'FAILED'],
      default: 'PENDING',
    },
    emailSentAt: { type: Date, default: null },
    emailLastAttemptAt: { type: Date, default: null },
    emailError: { type: String, default: null },
    emailMessageId: { type: String, default: null },
    emailSendCount: { type: Number, default: 0 },
    notes: { type: String, default: null },
    createdByStaffId: { type: Schema.Types.ObjectId, ref: 'Staff', default: null },
    expiresAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

bookingSchema.index({ eventId: 1, status: 1, paymentStatus: 1 });
bookingSchema.index({ customerId: 1 });
bookingSchema.index({ createdAt: -1 });

export const Booking = mongoose.model<IBooking>('Booking', bookingSchema);
