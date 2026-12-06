import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type BookingSource = 'ONLINE' | 'RESTAURANT_DESK' | 'PHONE' | 'PHYSICAL_ASSIGNMENT';
export type TicketType = 'DIGITAL' | 'PHYSICAL';
export type BookingStatus = 'PENDING_PAYMENT' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'CANCELLED';

export interface IBooking extends Document {
  bookingReference: string;
  publicAccessToken: string;
  eventId: Types.ObjectId;
  customerId: Types.ObjectId;
  source: BookingSource;
  ticketType: TicketType;
  quantity: number;
  unitPriceInr: number;
  totalAmountInr: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  notes: string | null;
  createdByStaffId: Types.ObjectId | null;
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
    source: {
      type: String,
      enum: ['ONLINE', 'RESTAURANT_DESK', 'PHONE', 'PHYSICAL_ASSIGNMENT'],
      default: 'ONLINE',
    },
    ticketType: {
      type: String,
      enum: ['DIGITAL', 'PHYSICAL'],
      default: 'DIGITAL',
    },
    quantity: { type: Number, required: true, min: 1, max: 50 },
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
    notes: { type: String, default: null },
    createdByStaffId: { type: Schema.Types.ObjectId, ref: 'Staff', default: null },
    confirmedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

bookingSchema.index({ eventId: 1, status: 1, paymentStatus: 1 });
bookingSchema.index({ customerId: 1 });
bookingSchema.index({ createdAt: -1 });

export const Booking = mongoose.model<IBooking>('Booking', bookingSchema);
