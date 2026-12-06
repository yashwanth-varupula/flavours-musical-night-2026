import mongoose, { Schema, type Document } from 'mongoose';

export interface ICounter extends Document<string> {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<ICounter>({
  _id: { type: String, required: true },
  seq: { type: Number, required: true, default: 0 },
});

export const Counter = mongoose.model<ICounter>('Counter', counterSchema);

export async function nextSequence(name: string, startAt = 1): Promise<number> {
  const existing = await Counter.findById(name);
  if (!existing) {
    try {
      await Counter.create({ _id: name, seq: startAt - 1 });
    } catch {
      // Ignore concurrent creation race
    }
  }
  const updated = await Counter.findByIdAndUpdate(
    name,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return updated.seq;
}
