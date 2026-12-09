import { AuditLog } from '../models/AuditLog.js';
import { Booking } from '../models/Booking.js';
import { Counter } from '../models/Counter.js';
import { Event } from '../models/Event.js';
import { Payment } from '../models/Payment.js';
import { Ticket } from '../models/Ticket.js';
import { generateSecureToken } from '../utils/crypto.js';

export interface MigrationSummary {
  eventUpdated: boolean;
  physicalConvertedInPlace: number;
  physicalLegacyArchived: number;
  physicalCreated: number;
  bookingsNormalized: number;
  physicalQuota: number;
  digitalCapacity: number;
  overallCapacity: number | null;
}

/**
 * Non-destructive, idempotent migration to:
 * - Physical series FLV-P-0001..FLV-P-0100 (configurable quota, initial 100)
 * - Digital series FLV-D-0001..FLV-D-0250 (configurable allocation, initial 250)
 * - Separate configurable overallCapacity (default null)
 * Never deletes any Ticket, Booking, Payment, or Customer records.
 */
export async function runNonDestructiveTicketingMigration(): Promise<MigrationSummary> {
  const event = await Event.findOne({ slug: 'flavours-musical-night-2026' });
  if (!event) {
    return {
      eventUpdated: false,
      physicalConvertedInPlace: 0,
      physicalLegacyArchived: 0,
      physicalCreated: 0,
      bookingsNormalized: 0,
      physicalQuota: 100,
      digitalCapacity: 250,
      overallCapacity: null,
    };
  }

  let eventUpdated = false;
  const hasNewPhysical = (await Ticket.countDocuments({
    eventId: event._id,
    ticketKind: 'PHYSICAL',
    ticketNumber: /^FLV-P-/,
  })) > 0;
  const hasDigital = (await Ticket.countDocuments({
    eventId: event._id,
    ticketKind: 'DIGITAL',
  })) > 0;

  if (!hasNewPhysical && event.physicalTicketQuota === 200) {
    event.physicalTicketQuota = 100;
    eventUpdated = true;
  }
  if (!hasDigital && event.digitalTicketCapacity === 500) {
    event.digitalTicketCapacity = 250;
    eventUpdated = true;
  }
  if (event.overallCapacity === undefined) {
    event.overallCapacity = null;
    eventUpdated = true;
  }
  if (eventUpdated) {
    await event.save();
  }

  const targetPhysicalQuota = event.physicalTicketQuota;

  // 1. Migrate unissued, unprinted, unassigned legacy FLV-2026-XXXX tickets without deleting any row
  const legacyPhysical = await Ticket.find({
    eventId: event._id,
    ticketKind: 'PHYSICAL',
    ticketNumber: /^FLV-2026-\d+$/,
  }).sort({ serialNumber: 1 });

  let physicalConvertedInPlace = 0;
  let physicalLegacyArchived = 0;

  for (const t of legacyPhysical) {
    const isUntouchedPlaceholder =
      t.status === 'UNISSUED' &&
      t.inventoryStatus === 'AVAILABLE' &&
      !t.bookingId &&
      !t.customerId &&
      (t.printedCount ?? 0) === 0;

    if (!isUntouchedPlaceholder) {
      if (!t.isLegacy) {
        t.isLegacy = true;
        await t.save();
      }
      continue;
    }

    const serial = t.serialNumber;
    if (serial && serial >= 1 && serial <= targetPhysicalQuota) {
      const targetNumber = `FLV-P-${String(serial).padStart(4, '0')}`;
      const collision = await Ticket.exists({ ticketNumber: targetNumber });
      if (!collision) {
        t.ticketNumber = targetNumber;
        await t.save();
        physicalConvertedInPlace += 1;
        continue;
      }
    }

    // Preserve record in MongoDB as ARCHIVED / VOID (never delete!)
    t.status = 'VOID';
    t.inventoryStatus = 'ARCHIVED';
    t.serialNumber = null;
    t.isLegacy = true;
    t.cancelledReason =
      t.cancelledReason ||
      `Archived legacy FLV-2026 pass beyond ${targetPhysicalQuota} FLV-P allocation`;
    await t.save();
    physicalLegacyArchived += 1;
  }

  // 2. Ensure FLV-P-0001..FLV-P-<quota> exist for active serial slots
  const activePhysical = await Ticket.find({
    eventId: event._id,
    ticketKind: 'PHYSICAL',
    inventoryStatus: { $ne: 'ARCHIVED' },
    serialNumber: { $ne: null },
  })
    .select('serialNumber')
    .lean();

  const existingSerials = new Set(activePhysical.map((t) => t.serialNumber));
  const toCreate = [];
  for (let serial = 1; serial <= targetPhysicalQuota; serial++) {
    if (!existingSerials.has(serial)) {
      const code = `FLV-P-${String(serial).padStart(4, '0')}`;
      const codeExists = await Ticket.exists({ ticketNumber: code });
      if (!codeExists) {
        toCreate.push({
          ticketNumber: code,
          eventId: event._id,
          ticketKind: 'PHYSICAL' as const,
          qrToken: generateSecureToken(24),
          unitPriceInr: event.ticketPriceInr,
          status: 'UNISSUED' as const,
          admittedCount: 0,
          serialNumber: serial,
          inventoryStatus: 'AVAILABLE' as const,
          printedCount: 0,
          handedOver: false,
        });
      }
    }
  }

  if (toCreate.length > 0) {
    await Ticket.insertMany(toCreate, { ordered: false });
  }

  // 3. Synchronize independent counters without lowering existing values
  const maxPhysicalSerial = Math.max(
    targetPhysicalQuota,
    ...activePhysical.map((t) => t.serialNumber ?? 0)
  );
  await Counter.findByIdAndUpdate(
    'physical_ticket',
    { $max: { seq: maxPhysicalSerial } },
    { upsert: true, new: true }
  );

  const digitalTickets = await Ticket.find({ eventId: event._id, ticketKind: 'DIGITAL' })
    .select('ticketNumber')
    .lean();
  let maxDigitalSeq = 0;
  for (const dt of digitalTickets) {
    const m = dt.ticketNumber.match(/(\d+)$/);
    if (m) {
      maxDigitalSeq = Math.max(maxDigitalSeq, parseInt(m[1], 10));
    }
  }
  const digCounter = await Counter.findById('digital_ticket');
  if (!digCounter) {
    await Counter.create({ _id: 'digital_ticket', seq: maxDigitalSeq });
  } else if (maxDigitalSeq > digCounter.seq) {
    digCounter.seq = maxDigitalSeq;
    await digCounter.save();
  }

  // 4. Normalize any existing unpaid ONLINE CASH reservations to PHYSICAL / PAY_AT_RESTAURANT
  const onlineCashPending = await Booking.find({
    eventId: event._id,
    source: 'ONLINE',
    ticketType: 'DIGITAL',
    status: 'PENDING_PAYMENT',
    paymentStatus: 'PENDING',
  });

  let bookingsNormalized = 0;
  for (const bk of onlineCashPending) {
    const issuedCount = await Ticket.countDocuments({ bookingId: bk._id });
    if (issuedCount > 0) continue;
    const pay = await Payment.findOne({ bookingId: bk._id }).sort({ createdAt: -1 });
    if (pay && (pay.paymentMethod === 'CASH' || pay.paymentMethod === 'PAY_AT_RESTAURANT')) {
      bk.ticketType = 'PHYSICAL';
      await bk.save();
      if (pay.paymentMethod === 'CASH') {
        pay.paymentMethod = 'PAY_AT_RESTAURANT';
        await pay.save();
      }
      bookingsNormalized += 1;
    }
  }

  if (
    eventUpdated ||
    physicalConvertedInPlace > 0 ||
    physicalLegacyArchived > 0 ||
    toCreate.length > 0 ||
    bookingsNormalized > 0
  ) {
    await AuditLog.create({
      action: 'MIGRATE_TICKETING_ALLOCATION_V2',
      entityType: 'events',
      entityId: event._id.toString(),
      metadata: {
        eventUpdated,
        physicalConvertedInPlace,
        physicalLegacyArchived,
        physicalCreated: toCreate.length,
        bookingsNormalized,
        physicalQuota: event.physicalTicketQuota,
        digitalCapacity: event.digitalTicketCapacity,
      },
    });
  }

  return {
    eventUpdated,
    physicalConvertedInPlace,
    physicalLegacyArchived,
    physicalCreated: toCreate.length,
    bookingsNormalized,
    physicalQuota: event.physicalTicketQuota,
    digitalCapacity: event.digitalTicketCapacity,
    overallCapacity: event.overallCapacity ?? null,
  };
}
