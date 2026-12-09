import mongoose from 'mongoose';
import { AuditLog } from '../models/AuditLog.js';
import { Booking } from '../models/Booking.js';
import { Counter } from '../models/Counter.js';
import { Customer } from '../models/Customer.js';
import { EntryLog } from '../models/EntryLog.js';
import { Event } from '../models/Event.js';
import { Payment } from '../models/Payment.js';
import { Staff } from '../models/Staff.js';
import { Ticket } from '../models/Ticket.js';
import { User } from '../models/User.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { env } from './env.js';

let listenersBound = false;

function bindConnectionListeners(): void {
  if (listenersBound) return;
  listenersBound = true;

  mongoose.connection.on('error', (err) => {
    console.error('MongoDB connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB connection disconnected.');
  });
}

export async function connectDatabase(uri = env.mongodbUri): Promise<typeof mongoose> {
  if (!uri || uri.includes('<db_password>')) {
    throw new Error(
      'MongoDB password is not configured in backend/.env. Replace <db_password> with your actual Atlas database password.'
    );
  }

  mongoose.set('strictQuery', true);
  bindConnectionListeners();

  return mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    maxPoolSize: 20,
    minPoolSize: 2,
  });
}

/**
 * Ensures all 10 Mongoose models have their collections and declared indexes
 * initialized safely without dropping or recreating existing indexes.
 */
export async function ensureDatabaseInitialized(): Promise<string[]> {
  const models = [
    User,
    Staff,
    Event,
    Customer,
    Booking,
    Ticket,
    Payment,
    EntryLog,
    AuditLog,
    Counter,
    WebhookEvent,
  ];

  const initialized: string[] = [];
  for (const model of models) {
    await model.createCollection().catch(() => {
      // Collection already exists
    });
    await model.createIndexes();
    initialized.push(model.collection.collectionName);
  }
  return initialized;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export async function isReplicaSet(): Promise<boolean> {
  try {
    const admin = mongoose.connection.db?.admin();
    if (!admin) return false;
    const status = await admin.command({ hello: 1 });
    return Boolean(status.setName);
  } catch {
    return false;
  }
}
