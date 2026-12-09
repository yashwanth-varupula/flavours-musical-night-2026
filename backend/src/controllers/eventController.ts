import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env.js';
import { HttpError } from '../middleware/errorHandler.js';
import { AuditLog } from '../models/AuditLog.js';
import { Event, type IEvent } from '../models/Event.js';
import {
  getEventCapacitySnapshot,
  type EventCapacitySnapshot,
} from '../services/capacityService.js';
import { ensureDefaultEvent, reconcilePhysicalInventory } from '../services/seedService.js';

export function serializeEvent(e: IEvent, capacity?: EventCapacitySnapshot) {
  const razorpayConfigured = Boolean(env.razorpayKeyId && env.razorpayKeySecret);
  const isTestKey = env.razorpayKeyId.startsWith('rzp_test_');
  const isLiveKey = env.razorpayKeyId.startsWith('rzp_live_');
  const razorpayMode = isTestKey ? 'TEST' : isLiveKey && env.razorpayAllowLive ? 'LIVE' : null;
  const razorpayActive = razorpayConfigured && (isTestKey || (isLiveKey && env.razorpayAllowLive));
  const publicKeyId = isTestKey || (isLiveKey && env.razorpayAllowLive) ? env.razorpayKeyId : e.razorpayKeyId || '';
  return {
    id: e._id.toString(),
    slug: e.slug,
    restaurant_name: e.restaurantName,
    event_title: e.eventTitle,
    event_subtitle: e.eventSubtitle,
    event_date: e.eventDate,
    doors_open_time: e.doorsOpenTime,
    event_start_time: e.eventStartTime,
    event_end_time: e.eventEndTime,
    timezone: e.timezone,
    venue_name: e.venueName,
    venue_address: e.venueAddress,
    city: e.city,
    district: e.district,
    state: e.state,
    country: e.country,
    ticket_price_inr: e.ticketPriceInr,
    physical_ticket_quota: e.physicalTicketQuota,
    digital_ticket_capacity: e.digitalTicketCapacity,
    overall_capacity: e.overallCapacity ?? null,
    food_menu: e.foodMenu,
    highlights: e.highlights,
    terms_and_conditions: e.termsAndConditions,
    entry_instructions: e.entryInstructions,
    faq: e.faq,
    contact_phone: e.contactPhone,
    contact_email: e.contactEmail,
    upi_id: e.upiId,
    upi_merchant_name: e.upiMerchantName,
    razorpay_enabled: e.razorpayEnabled || razorpayActive,
    razorpay_configured: razorpayActive,
    razorpay_mode: razorpayMode,
    razorpay_key_id: publicKeyId,
    is_booking_open: e.isBookingOpen,
    ...(capacity ? { capacity } : {}),
  };
}

export async function getPublicEvent(_req: Request, res: Response, next: NextFunction) {
  try {
    const event = await ensureDefaultEvent();
    const capacity = await getEventCapacitySnapshot(event._id.toString());
    res.json({ event: serializeEvent(event, capacity) });
  } catch (err) {
    next(err);
  }
}

export async function updateEventSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const body = req.body as Record<string, unknown>;

    const updates: Record<string, unknown> = {};
    if (typeof body.ticket_price_inr === 'number') updates.ticketPriceInr = body.ticket_price_inr;
    if (typeof body.physical_ticket_quota === 'number')
      updates.physicalTicketQuota = body.physical_ticket_quota;
    if (typeof body.digital_ticket_capacity === 'number')
      updates.digitalTicketCapacity = body.digital_ticket_capacity;
    if (body.overall_capacity === null || typeof body.overall_capacity === 'number')
      updates.overallCapacity = body.overall_capacity;
    if (typeof body.is_booking_open === 'boolean') updates.isBookingOpen = body.is_booking_open;
    if (typeof body.venue_name === 'string') updates.venueName = body.venue_name;
    if (typeof body.venue_address === 'string') updates.venueAddress = body.venue_address;
    if (typeof body.contact_phone === 'string') updates.contactPhone = body.contact_phone;
    if (typeof body.contact_email === 'string') updates.contactEmail = body.contact_email;
    if (typeof body.upi_id === 'string') updates.upiId = body.upi_id;
    if (typeof body.upi_merchant_name === 'string') updates.upiMerchantName = body.upi_merchant_name;
    if (typeof body.razorpay_enabled === 'boolean') updates.razorpayEnabled = body.razorpay_enabled;
    if (typeof body.razorpay_key_id === 'string') updates.razorpayKeyId = body.razorpay_key_id;
    if (Array.isArray(body.food_menu)) updates.foodMenu = body.food_menu;

    const updated = await Event.findByIdAndUpdate(id, { $set: updates }, { new: true });
    if (!updated) throw new HttpError(404, 'Event not found.');

    if (typeof body.physical_ticket_quota === 'number') {
      await reconcilePhysicalInventory(
        updated._id,
        updated.ticketPriceInr,
        updated.physicalTicketQuota
      );
    }

    await AuditLog.create({
      actorUserId: req.auth?.userId ?? null,
      actorStaffId: req.auth?.staffId ?? null,
      action: 'UPDATE_EVENT_SETTINGS',
      entityType: 'events',
      entityId: id,
      metadata: Object.keys(updates).reduce<Record<string, boolean>>((acc, k) => {
        acc[k] = true;
        return acc;
      }, {}),
    });

    const capacity = await getEventCapacitySnapshot(updated._id.toString());
    res.json({ event: serializeEvent(updated, capacity) });
  } catch (err) {
    next(err);
  }
}
