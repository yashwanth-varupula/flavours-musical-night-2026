import mongoose, { Schema, type Document } from 'mongoose';

export interface IWebhookEvent extends Document {
  eventId: string;
  eventType: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  status: 'PROCESSED' | 'IGNORED' | 'FAILED';
  note: string | null;
  processedAt: Date;
}

const webhookEventSchema = new Schema<IWebhookEvent>(
  {
    eventId: { type: String, required: true, unique: true },
    eventType: { type: String, required: true },
    razorpayOrderId: { type: String, default: null },
    razorpayPaymentId: { type: String, default: null },
    status: {
      type: String,
      enum: ['PROCESSED', 'IGNORED', 'FAILED'],
      default: 'PROCESSED',
    },
    note: { type: String, default: null },
    processedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

webhookEventSchema.index({ razorpayOrderId: 1 });
webhookEventSchema.index({ processedAt: -1 });

export const WebhookEvent = mongoose.model<IWebhookEvent>('WebhookEvent', webhookEventSchema);
