import mongoose, { Schema, type Document } from 'mongoose';

export interface ICustomer extends Document {
  fullName: string;
  mobile: string;
  mobileNormalized: string;
  email: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const customerSchema = new Schema<ICustomer>(
  {
    fullName: { type: String, required: true, trim: true, minlength: 2 },
    mobile: { type: String, required: true, trim: true },
    mobileNormalized: { type: String, required: true, unique: true },
    email: { type: String, default: null, lowercase: true, trim: true },
    notes: { type: String, default: null },
  },
  { timestamps: true }
);

customerSchema.index({ email: 1 }, { sparse: true });

export const Customer = mongoose.model<ICustomer>('Customer', customerSchema);
