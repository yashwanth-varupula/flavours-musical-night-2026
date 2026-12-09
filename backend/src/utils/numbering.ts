import { HttpError } from '../middleware/errorHandler.js';
import { nextBoundedSequence } from '../models/Counter.js';

export const PHYSICAL_BOOKING_REF_COUNTER = 'booking_ref_physical';
export const PHYSICAL_BOOKING_REF_START = 1;
export const PHYSICAL_BOOKING_REF_MAX = 99;

export const ONLINE_BOOKING_REF_COUNTER = 'booking_ref_online';
export const ONLINE_BOOKING_REF_START = 100;
export const ONLINE_BOOKING_REF_MAX = 250;

export const PHYSICAL_TICKET_START = 1;
export const PHYSICAL_TICKET_MAX = 99;

export const DIGITAL_TICKET_COUNTER = 'digital_ticket';
export const DIGITAL_TICKET_START = 100;
export const DIGITAL_TICKET_MAX = 250;

export function formatBookingReference(seq: number): string {
  return `FMN-${String(seq).padStart(4, '0')}`;
}

export function formatTicketNumber(seq: number): string {
  return `FLV-${String(seq).padStart(4, '0')}`;
}

/**
 * Allocates an atomic, non-repeating booking reference:
 * - Physical/restaurant/walk-in/phone: FMN-0001 through FMN-0099
 * - Online bookings: FMN-0100 through FMN-0250
 */
export async function allocateBookingReference(
  ticketType: 'PHYSICAL' | 'DIGITAL'
): Promise<string> {
  if (ticketType === 'PHYSICAL') {
    const seq = await nextBoundedSequence(
      PHYSICAL_BOOKING_REF_COUNTER,
      PHYSICAL_BOOKING_REF_START,
      PHYSICAL_BOOKING_REF_MAX
    );
    if (seq === null) {
      throw new HttpError(
        409,
        'Physical booking reference range (FMN-0001 to FMN-0099) is exhausted.'
      );
    }
    return formatBookingReference(seq);
  }

  const seq = await nextBoundedSequence(
    ONLINE_BOOKING_REF_COUNTER,
    ONLINE_BOOKING_REF_START,
    ONLINE_BOOKING_REF_MAX
  );
  if (seq === null) {
    throw new HttpError(
      409,
      'Online booking reference range (FMN-0100 to FMN-0250) is exhausted.'
    );
  }
  return formatBookingReference(seq);
}

/**
 * Allocates an atomic, non-repeating online Ticket ID in FLV-0100 through FLV-0250.
 */
export async function allocateOnlineTicketNumber(): Promise<string> {
  const seq = await nextBoundedSequence(
    DIGITAL_TICKET_COUNTER,
    DIGITAL_TICKET_START,
    DIGITAL_TICKET_MAX
  );
  if (seq === null) {
    throw new HttpError(
      409,
      'Online ticket ID range (FLV-0100 to FLV-0250) is exhausted.'
    );
  }
  return formatTicketNumber(seq);
}

/**
 * Normalizes per-guest names to match booking quantity.
 */
export function normalizeGuestNames(
  primaryName: string,
  quantity: number,
  rawGuestNames?: string[] | null
): string[] {
  const trimmedPrimary = primaryName.trim();
  if (rawGuestNames && rawGuestNames.length > 0) {
    if (rawGuestNames.length !== quantity) {
      throw new HttpError(
        400,
        `Please enter a guest name for each of the ${quantity} ticket(s).`
      );
    }
    const cleaned = rawGuestNames.map((n) => n.trim());
    if (cleaned.some((n) => n.length < 2)) {
      throw new HttpError(400, 'Each guest name must be at least 2 characters.');
    }
    return cleaned;
  }

  return Array.from({ length: quantity }, () => trimmedPrimary);
}
