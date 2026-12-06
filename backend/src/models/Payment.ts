import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type PaymentMethod = 'UPI' | 'RAZORPAY' | 'CASH' | 'CARD' | 'BANK_TRANSFER';
export type PaymentRecordStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'CANCELLED';

export interface IPayment extends Document {
  bookingId: Types.ObjectId;
  idempotencyKey: string;
  paymentMethod: PaymentMethod;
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
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true },
    idempotencyKey: { type: String, required: true, unique: true },
    paymentMethod: {
      type: String,
      enum: ['UPI', 'RAZORPAY', 'CASH', 'CARD', 'BANK_TRANSFER'],
      required: true,
    },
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
  },
  { timestamps: true }
);

paymentSchema.index({ bookingId: 1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index(
  { razorpayOrderId: 1 },
  { unique: true, partialFilterExpression: { razorpayOrderId: { $type: 'string' } } }
);
paymentSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string' } } }
);

export const Payment = mongoose.model<IPayment>('Payment', paymentSchema);
