import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type ScanResult =
  | 'APPROVED'
  | 'ALREADY_USED'
  | 'PAYMENT_NOT_VERIFIED'
  | 'INVALID_TICKET'
  | 'CANCELLED_OR_VOID';

export interface IEntryLog extends Document {
  eventId: Types.ObjectId;
  ticketId: Types.ObjectId | null;
  bookingId: Types.ObjectId | null;
  staffId: Types.ObjectId;
  scannedQrToken: string | null;
  guestsAdmitted: number;
  scanResult: ScanResult;
  notes: string | null;
  scannedAt: Date;
}

const entryLogSchema = new Schema<IEntryLog>({
  eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
  ticketId: { type: Schema.Types.ObjectId, ref: 'Ticket', default: null },
  bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', default: null },
  staffId: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
  scannedQrToken: { type: String, default: null },
  guestsAdmitted: { type: Number, default: 0, min: 0 },
  scanResult: {
    type: String,
    enum: ['APPROVED', 'ALREADY_USED', 'PAYMENT_NOT_VERIFIED', 'INVALID_TICKET', 'CANCELLED_OR_VOID'],
    required: true,
  },
  notes: { type: String, default: null },
  scannedAt: { type: Date, default: () => new Date() },
});

entryLogSchema.index({ eventId: 1, scannedAt: -1 });
entryLogSchema.index({ ticketId: 1 });
entryLogSchema.index({ bookingId: 1 });

export const EntryLog = mongoose.model<IEntryLog>('EntryLog', entryLogSchema);
