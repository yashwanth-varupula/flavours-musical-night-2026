import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type PaymentMethod =
  | 'UPI'
  | 'RAZORPAY'
  | 'CASH'
  | 'CARD'
  | 'BANK_TRANSFER'
  | 'PAY_AT_RESTAURANT';
export type PaymentRecordStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'CANCELLED';

export interface IPayment extends Document {
  bookingId: Types.ObjectId;
  idempotencyKey: string;
  receiptNumber: string | null;
  paymentMethod: PaymentMethod;
  paymentSubMethod: string | null;
  paymentInstrumentSummary: string | null;
  amountInr: number;
  currency: 'INR';
  status: PaymentRecordStatus;
  transactionReference: string | null;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  razorpaySignature: string | null;
  gatewayPayload: Record<string, unknown> | null;
  verifiedByStaffId: Types.ObjectId | null;
  verifiedAt: Date | null;
  rejectionReason: string | null;
  failureCode: string | null;
  failureDescription: string | null;
  cancelledAt: Date | null;
  refundedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true },
    idempotencyKey: { type: String, required: true, unique: true },
    receiptNumber: { type: String, default: null },
    paymentMethod: {
      type: String,
      enum: ['UPI', 'RAZORPAY', 'CASH', 'CARD', 'BANK_TRANSFER', 'PAY_AT_RESTAURANT'],
      required: true,
    },
    paymentSubMethod: { type: String, default: null },
    paymentInstrumentSummary: { type: String, default: null },
    amountInr: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    status: {
      type: String,
      enum: ['PENDING', 'PAID', 'FAILED', 'REFUNDED', 'CANCELLED'],
      default: 'PENDING',
    },
    transactionReference: { type: String, default: null },
    razorpayOrderId: { type: String, default: null },
    razorpayPaymentId: { type: String, default: null },
    razorpaySignature: { type: String, default: null },
    gatewayPayload: { type: Schema.Types.Mixed, default: null },
    verifiedByStaffId: { type: Schema.Types.ObjectId, ref: 'Staff', default: null },
    verifiedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: null },
    failureCode: { type: String, default: null },
    failureDescription: { type: String, default: null },
    cancelledAt: { type: Date, default: null },
    refundedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

paymentSchema.index({ bookingId: 1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index(
  { receiptNumber: 1 },
  { unique: true, partialFilterExpression: { receiptNumber: { $type: 'string' } } }
);
paymentSchema.index(
  { razorpayOrderId: 1 },
  { unique: true, partialFilterExpression: { razorpayOrderId: { $type: 'string' } } }
);
paymentSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string' } } }
);

export const Payment = mongoose.model<IPayment>('Payment', paymentSchema);
