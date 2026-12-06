import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type StaffRole = 'SUPER_ADMIN' | 'MANAGER' | 'ENTRY_STAFF';

export interface IStaff extends Document {
  userId: Types.ObjectId;
  roleId: StaffRole;
  employeeCode: string;
  isActive: boolean;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const staffSchema = new Schema<IStaff>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    roleId: {
      type: String,
      enum: ['SUPER_ADMIN', 'MANAGER', 'ENTRY_STAFF'],
      required: true,
    },
    employeeCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

staffSchema.index({ roleId: 1, isActive: 1 });

export const Staff = mongoose.model<IStaff>('Staff', staffSchema);
