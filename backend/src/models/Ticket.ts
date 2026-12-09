import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type TicketStatus = 'UNISSUED' | 'ACTIVE' | 'CHECKED_IN' | 'CANCELLED' | 'VOID';
export type InventoryStatus =
  | 'AVAILABLE'
  | 'RESERVED'
  | 'SOLD'
  | 'DAMAGED'
  | 'CANCELLED'
  | 'ARCHIVED';

export interface ITicket extends Document {
  ticketNumber: string;
  eventId: Types.ObjectId;
  bookingId: Types.ObjectId | null;
  customerId: Types.ObjectId | null;
  guestName: string | null;
  ticketKind: 'PHYSICAL' | 'DIGITAL';
  qrToken: string;
  unitPriceInr: number;
  status: TicketStatus;
  admittedCount: number;
  issuedAt: Date | null;
  checkedInAt: Date | null;

  // Physical inventory tracking fields (populated when ticketKind === 'PHYSICAL')
  serialNumber: number | null;
  inventoryStatus: InventoryStatus | null;
  printedCount: number;
  lastPrintedAt: Date | null;
  assignedByStaffId: Types.ObjectId | null;
  soldAt: Date | null;
  handedOver: boolean;
  handedOverAt: Date | null;
  handedOverByStaffId: Types.ObjectId | null;
  handedOverNotes: string | null;
  damagedReason: string | null;
  cancelledReason: string | null;
  reissueCount: number;
  lastReissuedAt: Date | null;
  isLegacy: boolean;

  createdAt: Date;
  updatedAt: Date;
}

const ticketSchema = new Schema<ITicket>(
  {
    ticketNumber: { type: String, required: true, unique: true, trim: true },
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', default: null },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
    guestName: { type: String, default: null, trim: true },
    ticketKind: { type: String, enum: ['PHYSICAL', 'DIGITAL'], required: true },
    qrToken: { type: String, required: true, unique: true },
    unitPriceInr: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['UNISSUED', 'ACTIVE', 'CHECKED_IN', 'CANCELLED', 'VOID'],
      default: 'UNISSUED',
    },
    admittedCount: { type: Number, default: 0, min: 0, max: 1 },
    issuedAt: { type: Date, default: null },
    checkedInAt: { type: Date, default: null },

    serialNumber: { type: Number, default: null, min: 1 },
    inventoryStatus: {
      type: String,
      enum: ['AVAILABLE', 'RESERVED', 'SOLD', 'DAMAGED', 'CANCELLED', 'ARCHIVED', null],
      default: null,
    },
    printedCount: { type: Number, default: 0, min: 0 },
    lastPrintedAt: { type: Date, default: null },
    assignedByStaffId: { type: Schema.Types.ObjectId, ref: 'Staff', default: null },
    soldAt: { type: Date, default: null },
    handedOver: { type: Boolean, default: false },
    handedOverAt: { type: Date, default: null },
    handedOverByStaffId: { type: Schema.Types.ObjectId, ref: 'Staff', default: null },
    handedOverNotes: { type: String, default: null },
    damagedReason: { type: String, default: null },
    cancelledReason: { type: String, default: null },
    reissueCount: { type: Number, default: 0, min: 0 },
    lastReissuedAt: { type: Date, default: null },
    isLegacy: { type: Boolean, default: false },
  },
  { timestamps: true }
);

ticketSchema.index(
  { eventId: 1, serialNumber: 1 },
  { unique: true, partialFilterExpression: { serialNumber: { $type: 'number' } } }
);
ticketSchema.index({ bookingId: 1 });
ticketSchema.index({ eventId: 1, ticketKind: 1, status: 1 });
ticketSchema.index({ eventId: 1, inventoryStatus: 1 });

export const Ticket = mongoose.model<ITicket>('Ticket', ticketSchema);
