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

/**
 * Atomically increments a counter within [startAt, maxSeq], returning null when exhausted.
 * Guarantees duplicate-free IDs even under concurrent booking requests.
 */
export async function nextBoundedSequence(
  name: string,
  startAt: number,
  maxSeq: number
): Promise<number | null> {
  const floor = startAt - 1;
  const existing = await Counter.findById(name);
  if (!existing) {
    try {
      await Counter.create({ _id: name, seq: floor });
    } catch {
      // Ignore concurrent creation race
    }
  } else if (existing.seq < floor) {
    await Counter.updateOne({ _id: name, seq: { $lt: floor } }, { $set: { seq: floor } });
  }

  const updated = await Counter.findOneAndUpdate(
    { _id: name, seq: { $lt: maxSeq } },
    { $inc: { seq: 1 } },
    { new: true }
  );

  return updated ? updated.seq : null;
}
