import crypto from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { Booking } from '../src/models/Booking.js';
import { Customer } from '../src/models/Customer.js';
import { Event } from '../src/models/Event.js';
import { Payment } from '../src/models/Payment.js';
import { Ticket } from '../src/models/Ticket.js';
import {
  setMailSendHandlerForTests,
  TICKET_EMAIL_SUBJECT,
  type MailPayload,
} from '../src/services/emailService.js';
import { runNonDestructiveTicketingMigration } from '../src/services/migrationService.js';
import { ensureDefaultEvent, seedInitialSuperAdmin } from '../src/services/seedService.js';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let eventId: string;
let adminToken: string;
let managerToken: string;
let entryStaffToken: string;
const sentMailLog: MailPayload[] = [];

beforeAll(async () => {
  env.jwtSecret = 'test-jwt-secret-key-at-least-32-chars-long';
  env.razorpayKeyId = 'rzp_test_123456';
  env.razorpayKeySecret = 'rzp_test_secret_abcdef';
  env.razorpayWebhookSecret = 'rzp_webhook_secret_xyz';

  setMailSendHandlerForTests(async (payload) => {
    sentMailLog.push(payload);
    return { messageId: `<test-${sentMailLog.length}@flavours.test>` };
  });

  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());

  const ev = await ensureDefaultEvent();
  eventId = ev._id.toString();

  await seedInitialSuperAdmin({
    email: 'owner@flavours.test',
    password: 'OwnerPassword123!',
    fullName: 'Flavours Owner',
    employeeCode: 'FLV-ADMIN-01',
  });

  app = createApp();
});

afterAll(async () => {
  setMailSendHandlerForTests(null);
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

describe('Flavours Musical Night 2026 — Express + MongoDB Integration Tests', () => {
  it('1. Authenticates Super Admin with bcrypt + JWT and rejects bad credentials', async () => {
    const bad = await request(app).post('/api/auth/login').send({
      email: 'owner@flavours.test',
      password: 'WrongPassword',
    });
    expect(bad.status).toBe(401);

    const ok = await request(app).post('/api/auth/login').send({
      email: 'owner@flavours.test',
      password: 'OwnerPassword123!',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toBeTruthy();
    expect(ok.body.staff.role_id).toBe('SUPER_ADMIN');
    adminToken = ok.body.token;

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(me.status).toBe(200);
    expect(me.body.staff.employee_code).toBe('FLV-ADMIN-01');
  });

  it('2. Creates MANAGER & ENTRY_STAFF and enforces RBAC permissions', async () => {
    const mgrRes = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'manager@flavours.test',
        password: 'ManagerPassword123!',
        full_name: 'Event Manager',
        role_id: 'MANAGER',
        employee_code: 'FLV-MGR-01',
      });
    expect(mgrRes.status).toBe(201);

    const entryRes = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'gate@flavours.test',
        password: 'GatePassword123!',
        full_name: 'Gate Staff',
        role_id: 'ENTRY_STAFF',
        employee_code: 'FLV-GATE-01',
      });
    expect(entryRes.status).toBe(201);

    const mgrLogin = await request(app).post('/api/auth/login').send({
      email: 'manager@flavours.test',
      password: 'ManagerPassword123!',
    });
    managerToken = mgrLogin.body.token;

    const entryLogin = await request(app).post('/api/auth/login').send({
      email: 'gate@flavours.test',
      password: 'GatePassword123!',
    });
    entryStaffToken = entryLogin.body.token;

    const entryDenied = await request(app)
      .get('/api/bookings')
      .set('Authorization', `Bearer ${entryStaffToken}`);
    expect(entryDenied.status).toBe(403);

    const mgrDeniedStaff = await request(app)
      .get('/api/staff')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(mgrDeniedStaff.status).toBe(403);

    const mgrDeniedSettings = await request(app)
      .patch(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ ticket_price_inr: 999 });
    expect(mgrDeniedSettings.status).toBe(403);
  });

  it('3. Generates 99 unique physical tickets (FLV-0001..0099) and print never marks sold', async () => {
    const gen = await request(app)
      .post('/api/inventory/generate')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ event_id: eventId });

    expect(gen.status).toBe(200);
    expect(gen.body.created).toBe(99);
    expect(gen.body.total_inventory).toBe(99);

    const inv = await request(app)
      .get('/api/inventory')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(inv.status).toBe(200);
    expect(inv.body.items).toHaveLength(99);

    const codes = new Set(inv.body.items.map((i: { ticket_code: string }) => i.ticket_code));
    const qrs = new Set(inv.body.items.map((i: { ticket: { qr_token: string } }) => i.ticket.qr_token));
    expect(codes.size).toBe(99);
    expect(qrs.size).toBe(99);
    expect(codes.has('FLV-0001')).toBe(true);
    expect(codes.has('FLV-0099')).toBe(true);

    const printRes = await request(app)
      .post('/api/inventory/prints')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ ticket_codes: ['FLV-0001', 'FLV-0002'] });
    expect(printRes.status).toBe(200);
    expect(printRes.body.updated).toBe(2);

    const t1 = await Ticket.findOne({ ticketNumber: 'FLV-0001' }).lean();
    expect(t1?.printedCount).toBe(1);
    expect(t1?.inventoryStatus).toBe('AVAILABLE');
  });

  it('4. Creates Pay-at-Restaurant reservation (FMN-0001, no tickets pre-issued), confirms payment -> assigns FLV-0001..0004 with guest names, and validates each QR independently', async () => {
    const idemp = 'idem-group-4-booking';
    const createRes = await request(app).post('/api/bookings').send({
      event_id: eventId,
      full_name: 'Kiran Kumar',
      mobile: '9848012345',
      email: 'kiran@example.com',
      quantity: 4,
      guest_names: ['Kiran Kumar', 'Sita Kumar', 'Ravi Kumar', 'Anu Kumar'],
      payment_method: 'PAY_AT_RESTAURANT',
      idempotency_key: idemp,
      // Tampered client price fields must never alter server pricing
      unit_price_inr: 1,
      total_amount_inr: 1,
      amount: 1,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.booking_reference).toBe('FMN-0001');
    expect(createRes.body.total_amount_inr).toBe(4 * 1549);
    expect(createRes.body.ticket_type).toBe('PHYSICAL');

    // Idempotent replay returns same booking without creating duplicate
    const replayRes = await request(app).post('/api/bookings').send({
      event_id: eventId,
      full_name: 'Kiran Kumar',
      mobile: '9848012345',
      email: 'kiran@example.com',
      quantity: 4,
      guest_names: ['Kiran Kumar', 'Sita Kumar', 'Ravi Kumar', 'Anu Kumar'],
      payment_method: 'PAY_AT_RESTAURANT',
      idempotency_key: idemp,
    });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.booking_reference).toBe('FMN-0001');
    expect(replayRes.body.idempotent_replay).toBe(true);

    // Before payment verification: public booking has 0 active tickets
    const prePub = await request(app).get(
      `/api/bookings/public?ref=${createRes.body.booking_reference}&token=${createRes.body.public_access_token}`
    );
    expect(prePub.status).toBe(200);
    expect(prePub.body.booking.payment_status).toBe('PENDING');
    expect(prePub.body.tickets).toHaveLength(0);

    // Even if pre-seeded physical tickets had an older price, claiming syncs booking unitPriceInr (1549)
    await Ticket.updateMany({ inventoryStatus: 'AVAILABLE' }, { $set: { unitPriceInr: 1559 } });

    // Manager confirms payment -> assigns 4 FLV-0001..0004 physical tickets
    const confirmRes = await request(app)
      .post(`/api/bookings/${createRes.body.booking_id}/confirm`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ payment_method: 'CASH', transaction_reference: 'DESK-001', mark_handed_over: false });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.ticketsIssued).toBe(4);
    expect(confirmRes.body.ticketNumbers).toEqual(['FLV-0001', 'FLV-0002', 'FLV-0003', 'FLV-0004']);

    const postPub = await request(app).get(
      `/api/bookings/public?ref=${createRes.body.booking_reference}&token=${createRes.body.public_access_token}`
    );
    expect(postPub.body.booking.payment_status).toBe('PAID');
    expect(postPub.body.booking.receipt_number).toMatch(/^RCPT-FMN-2026-/);
    expect(postPub.body.tickets).toHaveLength(4);
    expect(postPub.body.tickets.map((t: { guest_name: string }) => t.guest_name)).toEqual([
      'Kiran Kumar',
      'Sita Kumar',
      'Ravi Kumar',
      'Anu Kumar',
    ]);
    expect(postPub.body.tickets[0].unit_price_inr).toBe(1549);
    expect(postPub.body.tickets[0].handed_over).toBe(false);

    // Mark handed over
    const handoverRes = await request(app)
      .post(`/api/bookings/${createRes.body.booking_id}/handover`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ notes: 'Collected at reception' });
    expect(handoverRes.status).toBe(200);
    expect(handoverRes.body.handedOverCount).toBe(4);

    // Independent per-guest QR validation: scanning FLV-0001 admits ONLY FLV-0001
    const firstQr = postPub.body.tickets[0].qr_token as string;
    const secondQr = postPub.body.tickets[1].qr_token as string;
    const thirdQr = postPub.body.tickets[2].qr_token as string;
    const fourthQr = postPub.body.tickets[3].qr_token as string;

    const multiAdmitReject = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: firstQr, mode: 'ADMIT', admit_count: 2 });
    expect(multiAdmitReject.body.color).toBe('ORANGE');

    const scan1 = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: firstQr, mode: 'ADMIT', admit_count: 1 });
    expect(scan1.body.color).toBe('GREEN');
    expect(scan1.body.guest_name).toBe('Kiran Kumar');
    expect(scan1.body.guests_admitted_now).toBe(1);
    expect(scan1.body.remaining_guests).toBe(0);

    // Rescanning FLV-0001 returns RED even though sibling FLV-0002..0004 are still ACTIVE
    const scan1Dup = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: firstQr, mode: 'INSPECT', admit_count: 1 });
    expect(scan1Dup.body.color).toBe('RED');
    expect(scan1Dup.body.headline).toBe('TICKET ALREADY USED');

    for (const [idx, qr] of [secondQr, thirdQr, fourthQr].entries()) {
      const s = await request(app)
        .post('/api/scanner/verify')
        .set('Authorization', `Bearer ${entryStaffToken}`)
        .send({ qr_token: qr, mode: 'ADMIT', admit_count: 1 });
      expect(s.body.color).toBe('GREEN');
      expect(s.body.guest_name).toBe(['Sita Kumar', 'Ravi Kumar', 'Anu Kumar'][idx]);
    }
  });

  it('5. Supports Phone & Walk-in desk bookings (FMN-0002..0003), prevents concurrent duplicate scans, and never recycles cancelled tickets', async () => {
    // Unknown QR -> RED INVALID TICKET
    const invalidScan = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: 'nonexistent_token_999', mode: 'INSPECT', admit_count: 1 });
    expect(invalidScan.body.color).toBe('RED');
    expect(invalidScan.body.headline).toBe('INVALID TICKET');

    // Unassigned physical ticket -> ORANGE PAYMENT NOT VERIFIED
    const phys = await Ticket.findOne({ ticketNumber: 'FLV-0010' }).lean();
    const unpaidScan = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: phys!.qrToken, mode: 'INSPECT', admit_count: 1 });
    expect(unpaidScan.body.color).toBe('ORANGE');
    expect(unpaidScan.body.headline).toBe('PAYMENT NOT VERIFIED');

    // Walk-in booking assigns FMN-0002 + FLV-0010, records payment, and marks handed over
    const walkRes = await request(app)
      .post('/api/bookings/desk')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        event_id: eventId,
        source: 'WALK_IN',
        full_name: 'Anitha Reddy',
        mobile: '9848099999',
        quantity: 1,
        collect_payment_now: true,
        payment_method: 'CASH',
        ticket_codes: ['FLV-0010'],
        mark_handed_over: true,
      });
    expect(walkRes.status).toBe(201);
    expect(walkRes.body.booking_reference).toBe('FMN-0002');
    expect(walkRes.body.status).toBe('CONFIRMED');
    expect(walkRes.body.handed_over).toBe(true);
    expect(walkRes.body.ticket_numbers).toEqual(['FLV-0010']);

    const results = await Promise.all(
      Array.from({ length: 5 }).map(() =>
        request(app)
          .post('/api/scanner/verify')
          .set('Authorization', `Bearer ${entryStaffToken}`)
          .send({ qr_token: phys!.qrToken, mode: 'ADMIT', admit_count: 1 })
      )
    );

    const approved = results.filter((r) => r.body.status_code === 'APPROVED');
    const rejected = results.filter((r) => r.body.status_code === 'ALREADY_USED');
    expect(approved).toHaveLength(1);
    expect(rejected).toHaveLength(4);

    // Unpaid phone reservation gets FMN-0003 and does NOT assign any tickets
    const phoneRes = await request(app)
      .post('/api/bookings/desk')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        event_id: eventId,
        source: 'PHONE',
        full_name: 'Suresh Babu',
        mobile: '9848077777',
        quantity: 1,
        collect_payment_now: false,
      });
    expect(phoneRes.status).toBe(201);
    expect(phoneRes.body.booking_reference).toBe('FMN-0003');
    expect(phoneRes.body.status).toBe('PENDING_PAYMENT');
    expect(phoneRes.body.ticket_numbers).toEqual([]);

    // Cancel phone reservation -> cancelled ticket IDs cannot be recycled
    await request(app)
      .post(`/api/bookings/${phoneRes.body.booking_id}/reject-or-cancel`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ action: 'CANCEL_BOOKING', reason: 'No show' });

    const physCancelTest = await request(app)
      .post('/api/inventory/reissue')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ ticket_code: 'FLV-0010' });
    expect(physCancelTest.status).toBe(409);
  });

  it('6. Issues FMN-0100 + FLV-0100..0103 for 4-guest online booking, sends 4 separate guest PDFs, validates QR independently, and prevents concurrent duplicate IDs', async () => {
    const mailCountBefore = sentMailLog.length;

    // Missing or invalid email rejected cleanly
    const noEmailRes = await request(app).post('/api/bookings').send({
      event_id: eventId,
      full_name: 'Missing Email',
      mobile: '9988770000',
      quantity: 1,
      payment_method: 'RAZORPAY',
    });
    expect(noEmailRes.status).toBe(400);

    const guestNames = ['Prasad Varma', 'Anitha Varma', 'Karthik Varma', 'Meena Varma'];
    const bk = await request(app).post('/api/bookings').send({
      event_id: eventId,
      full_name: 'Prasad Varma',
      mobile: '9988776655',
      email: 'prasad@example.com',
      quantity: 4,
      guest_names: guestNames,
      payment_method: 'RAZORPAY',
      preferred_sub_method: 'upi',
      idempotency_key: 'rzp-test-booking-1',
      unit_price_inr: 1,
      total_amount_inr: 1,
    });
    expect(bk.status).toBe(201);
    expect(bk.body.booking_reference).toBe('FMN-0100');
    expect(bk.body.ticket_type).toBe('DIGITAL');
    expect(bk.body.total_amount_inr).toBe(4 * 1549);
    // Unpaid booking must not send email
    expect(sentMailLog.length).toBe(mailCountBefore);

    const orderId = 'order_test_998877';
    const paymentId = 'pay_test_112233';
    // Bind expected razorpayOrderId on payment to verify order-binding enforcement
    await Payment.findByIdAndUpdate(bk.body.payment_id, { $set: { razorpayOrderId: orderId } });

    const validSig = crypto
      .createHmac('sha256', env.razorpayKeySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    // Mismatched order ID rejected even with valid signature for another order
    const wrongOrderSig = crypto
      .createHmac('sha256', env.razorpayKeySecret)
      .update(`order_other_999|${paymentId}`)
      .digest('hex');
    const mismatchVerify = await request(app).post('/api/payments/razorpay/verify').send({
      booking_reference: bk.body.booking_reference,
      public_access_token: bk.body.public_access_token,
      razorpay_order_id: 'order_other_999',
      razorpay_payment_id: paymentId,
      razorpay_signature: wrongOrderSig,
    });
    expect(mismatchVerify.status).toBe(400);

    // Bad signature rejected
    const badVerify = await request(app).post('/api/payments/razorpay/verify').send({
      booking_reference: bk.body.booking_reference,
      public_access_token: bk.body.public_access_token,
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: 'tampered_signature',
    });
    expect(badVerify.status).toBe(400);

    // Valid webhook payment.captured confirms booking & issues FLV-0100..0103
    const webhookPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: paymentId,
            order_id: orderId,
            amount: 4 * 1549 * 100,
            currency: 'INR',
            method: 'upi',
            vpa: 'prasad@okaxis',
          },
        },
      },
    });
    const webhookSig = crypto
      .createHmac('sha256', env.razorpayWebhookSecret)
      .update(webhookPayload)
      .digest('hex');

    const whBad = await request(app)
      .post('/api/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'bad_sig')
      .send(webhookPayload);
    expect(whBad.status).toBe(401);

    const whOk = await request(app)
      .post('/api/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', webhookSig)
      .set('x-razorpay-event-id', 'evt_test_unique_1')
      .send(webhookPayload);
    expect(whOk.status).toBe(200);
    expect(whOk.body.ok).toBe(true);

    // Duplicate webhook event ID is safely ignored without duplicating tickets
    const whDup = await request(app)
      .post('/api/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', webhookSig)
      .set('x-razorpay-event-id', 'evt_test_unique_1')
      .send(webhookPayload);
    expect(whDup.status).toBe(200);
    expect(whDup.body.duplicate).toBe(true);

    // Checkout verify replay is idempotent
    const okVerify = await request(app).post('/api/payments/razorpay/verify').send({
      booking_reference: bk.body.booking_reference,
      public_access_token: bk.body.public_access_token,
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: validSig,
    });
    expect(okVerify.status).toBe(200);
    expect(okVerify.body.verified).toBe(true);
    expect(okVerify.body.result.alreadyConfirmed).toBe(true);

    const pubRes = await request(app).get(
      `/api/bookings/public?ref=${bk.body.booking_reference}&token=${bk.body.public_access_token}`
    );
    expect(pubRes.body.tickets).toHaveLength(4);
    expect(pubRes.body.tickets.map((t: { ticket_number: string }) => t.ticket_number)).toEqual([
      'FLV-0100',
      'FLV-0101',
      'FLV-0102',
      'FLV-0103',
    ]);
    expect(pubRes.body.tickets.map((t: { guest_name: string }) => t.guest_name)).toEqual(guestNames);
    const qrSet = new Set(pubRes.body.tickets.map((t: { qr_token: string }) => t.qr_token));
    expect(qrSet.size).toBe(4);
    expect(pubRes.body.booking.payment_instrument_summary).toBe('UPI (prasad@okaxis)');
    expect(pubRes.body.booking.customer_email).toBe('prasad@example.com');
    expect(pubRes.body.booking.email_delivery_status).toBe('SENT');

    // Duplicate webhook + verify replay sent exactly ONE email with 4 separate single-page PDF attachments (one per guest)
    expect(sentMailLog.length).toBe(mailCountBefore + 1);
    expect(sentMailLog[0].to).toBe('prasad@example.com');
    expect(sentMailLog[0].subject).toBe(TICKET_EMAIL_SUBJECT);
    expect(sentMailLog[0].html).toContain('Prasad Varma');
    expect(sentMailLog[0].html).toContain('Meena Varma');
    expect(sentMailLog[0].html).toContain('FMN-0100');
    expect(sentMailLog[0].attachments).toHaveLength(4);
    sentMailLog[0].attachments.forEach((att, idx) => {
      expect(att.filename.startsWith(`FLV-010${idx}-`)).toBe(true);
      const pdfText = att.content.toString('latin1');
      expect(pdfText.startsWith('%PDF-')).toBe(true);
      expect(pdfText.match(/\/Type\s*\/Page\b/g)?.length).toBe(1);
    });

    // Independent QR check-in: admitting FLV-0100 does NOT validate FLV-0101
    const flv100Qr = pubRes.body.tickets[0].qr_token as string;
    const flv101Qr = pubRes.body.tickets[1].qr_token as string;
    const scan100 = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: flv100Qr, mode: 'ADMIT', admit_count: 1 });
    expect(scan100.body.color).toBe('GREEN');
    expect(scan100.body.ticket_number).toBe('FLV-0100');
    expect(scan100.body.guest_name).toBe('Prasad Varma');

    const scan101Inspect = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: flv101Qr, mode: 'INSPECT', admit_count: 1 });
    expect(scan101Inspect.body.color).toBe('GREEN');
    expect(scan101Inspect.body.status_code).toBe('VALID_READY');
    expect(scan101Inspect.body.guest_name).toBe('Anitha Varma');

    // Simultaneous bookings generate unique sequential FMN-0101, FMN-0102 without duplicates
    const [sim1, sim2] = await Promise.all([
      request(app).post('/api/bookings').send({
        event_id: eventId,
        full_name: 'Concurrent Guest One',
        mobile: '9888111001',
        email: 'conc1@example.com',
        quantity: 1,
        payment_method: 'RAZORPAY',
        idempotency_key: 'conc-key-1',
      }),
      request(app).post('/api/bookings').send({
        event_id: eventId,
        full_name: 'Concurrent Guest Two',
        mobile: '9888111002',
        email: 'conc2@example.com',
        quantity: 1,
        payment_method: 'RAZORPAY',
        idempotency_key: 'conc-key-2',
      }),
    ]);
    expect(sim1.status).toBe(201);
    expect(sim2.status).toBe(201);
    const refs = [sim1.body.booking_reference, sim2.body.booking_reference].sort();
    expect(refs).toEqual(['FMN-0101', 'FMN-0102']);

    // Cancel simultaneous test pending bookings so Test 7 capacity math stays clean
    await Booking.updateMany(
      { bookingReference: { $in: ['FMN-0101', 'FMN-0102'] } },
      { $set: { status: 'CANCELLED', paymentStatus: 'CANCELLED' } }
    );

    // Dashboard stats & reconciliation reflect (4 + 1 + 4) * 1549 and zero anomalies
    const [statsRes, recRes, trackRes] = await Promise.all([
      request(app).get('/api/reports/stats').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/reports/reconciliation').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/tickets/tracking?q=FLV-0100').set('Authorization', `Bearer ${adminToken}`),
    ]);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.stats.total_revenue_inr).toBe(9 * 1549);
    expect(statsRes.body.stats.guests_checked_in).toBe(6);
    expect(recRes.status).toBe(200);
    expect(recRes.body.reconciliation.integrity.duplicate_ticket_numbers).toBe(0);
    expect(recRes.body.reconciliation.integrity.paid_bookings_without_matching_tickets).toHaveLength(0);
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.tickets).toHaveLength(1);
    expect(trackRes.body.tickets[0].guest_name).toBe('Prasad Varma');
  });

  it('7. Enforces configurable overallCapacity and non-destructive migration preserves records', async () => {
    // Configure overallCapacity = 10 (currently 9 committed -> only 1 more allowed)
    const patchRes = await request(app)
      .patch(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ overall_capacity: 10 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.event.overall_capacity).toBe(10);

    const overCapRes = await request(app).post('/api/bookings').send({
      event_id: eventId,
      full_name: 'Capacity Test',
      mobile: '9111222333',
      email: 'capacity@example.com',
      quantity: 2,
      payment_method: 'RAZORPAY',
      idempotency_key: 'over-cap-test',
    });
    expect(overCapRes.status).toBe(409);

    // Clear overall capacity
    await request(app)
      .patch(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ overall_capacity: null });

    // Non-destructive migration is idempotent and deletes zero records
    const beforeCount = await Ticket.countDocuments();
    const evDoc = await Event.findById(eventId);
    expect(evDoc).toBeTruthy();
    const migSummary = await runNonDestructiveTicketingMigration();
    const afterCount = await Ticket.countDocuments();
    expect(afterCount).toBe(beforeCount);
    expect(migSummary.physicalQuota).toBe(99);
    expect(migSummary.digitalCapacity).toBe(151);
  });

  it('8. Supports single-ticket email, blocks email on failed payment, handles email error + safe Admin resend & PDF download, and validates QR check-in', async () => {
    // A. Failed Razorpay payment -> zero tickets, zero email sent
    const failedBk = await request(app).post('/api/bookings').send({
      event_id: eventId,
      full_name: 'Lakshmi Devi',
      mobile: '9123456780',
      email: 'lakshmi@example.com',
      quantity: 1,
      payment_method: 'RAZORPAY',
      idempotency_key: 'rzp-fail-email-test',
    });
    expect(failedBk.status).toBe(201);
    const mailsBeforeFail = sentMailLog.length;

    await request(app).post('/api/payments/razorpay/outcome').send({
      booking_reference: failedBk.body.booking_reference,
      public_access_token: failedBk.body.public_access_token,
      outcome: 'FAILED',
      error_description: 'UPI declined',
    });
    const failedPub = await request(app).get(
      `/api/bookings/public?ref=${failedBk.body.booking_reference}&token=${failedBk.body.public_access_token}`
    );
    expect(failedPub.body.booking.payment_status).toBe('FAILED');
    expect(failedPub.body.tickets).toHaveLength(0);
    expect(sentMailLog.length).toBe(mailsBeforeFail);

    // B. Single-ticket verified payment where SMTP fails initially -> booking CONFIRMED & tickets intact -> Admin resends safely
    const bk1 = await request(app).post('/api/bookings').send({
      event_id: eventId,
      full_name: 'Anand Krishna Very Long Guest Name Regression Check',
      mobile: '9123456781',
      email: 'anand@example.com',
      quantity: 1,
      payment_method: 'RAZORPAY',
      idempotency_key: 'rzp-single-email-retry',
    });
    expect(bk1.status).toBe(201);

    const cust = await Customer.findOne({ mobileNormalized: '9123456781' }).lean();
    expect(cust?.email).toBe('anand@example.com');
    const bDoc = await Booking.findById(bk1.body.booking_id).lean();
    expect(bDoc?.customerEmail).toBe('anand@example.com');

    const order1 = 'order_single_retry_1';
    const pay1 = 'pay_single_retry_1';
    await Payment.findByIdAndUpdate(bk1.body.payment_id, { $set: { razorpayOrderId: order1 } });
    const sig1 = crypto.createHmac('sha256', env.razorpayKeySecret).update(`${order1}|${pay1}`).digest('hex');

    // Simulate SMTP failure during initial payment verification
    setMailSendHandlerForTests(async () => {
      throw new Error('SMTP connection timeout');
    });

    const verify1 = await request(app).post('/api/payments/razorpay/verify').send({
      booking_reference: bk1.body.booking_reference,
      public_access_token: bk1.body.public_access_token,
      razorpay_order_id: order1,
      razorpay_payment_id: pay1,
      razorpay_signature: sig1,
    });
    expect(verify1.status).toBe(200);
    expect(verify1.body.verified).toBe(true);
    expect(verify1.body.email.emailDeliveryStatus).toBe('FAILED');

    const afterFailPub = await request(app).get(
      `/api/bookings/public?ref=${bk1.body.booking_reference}&token=${bk1.body.public_access_token}`
    );
    expect(afterFailPub.body.booking.status).toBe('CONFIRMED');
    expect(afterFailPub.body.booking.email_delivery_status).toBe('FAILED');
    expect(afterFailPub.body.booking.email_error).toContain('SMTP connection timeout');
    expect(afterFailPub.body.tickets).toHaveLength(1);
    const issuedTicketId = afterFailPub.body.tickets[0].ticket_number as string;
    const issuedQr = afterFailPub.body.tickets[0].qr_token as string;

    // Restore working mail transporter and Admin resends without creating duplicate tickets
    setMailSendHandlerForTests(async (payload) => {
      sentMailLog.push(payload);
      return { messageId: `<resend-${sentMailLog.length}@flavours.test>` };
    });

    const resendRes = await request(app)
      .post(`/api/bookings/${bk1.body.booking_id}/resend-email`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({});
    expect(resendRes.status).toBe(200);
    expect(resendRes.body.sent).toBe(true);
    expect(resendRes.body.emailDeliveryStatus).toBe('SENT');

    const ticketsAfterResend = await Ticket.find({ bookingId: bk1.body.booking_id }).lean();
    expect(ticketsAfterResend).toHaveLength(1);
    expect(ticketsAfterResend[0].ticketNumber).toBe(issuedTicketId);

    // Admin bookings list exposes email + SENT status
    const adminList = await request(app)
      .get('/api/bookings')
      .set('Authorization', `Bearer ${managerToken}`);
    const targetRow = adminList.body.bookings.find(
      (b: { id: string }) => b.id === bk1.body.booking_id
    );
    expect(targetRow.customer_email).toBe('anand@example.com');
    expect(targetRow.email_delivery_status).toBe('SENT');

    // Admin PDF download returns personalized horizontal PDF
    const pdfRes = await request(app)
      .get(`/api/bookings/${bk1.body.booking_id}/tickets-pdf`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(pdfRes.body).toString('latin1').startsWith('%PDF-')).toBe(true);

    // Issued digital QR scans GREEN once, then rejects duplicate entry as RED
    const scanOk = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: issuedQr, mode: 'ADMIT', admit_count: 1 });
    expect(scanOk.body.color).toBe('GREEN');
    expect(scanOk.body.ticket_number).toBe(issuedTicketId);

    const scanDup = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: issuedQr, mode: 'ADMIT', admit_count: 1 });
    expect(scanDup.body.color).toBe('RED');
    expect(scanDup.body.headline).toBe('TICKET ALREADY USED');

    // Scanner endpoint also normalizes full Cloudflare Pages ticket URLs
    const scanViaUrl = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({
        qr_token: `https://flavours-musical-night-2026.pages.dev/ticket/${issuedQr}`,
        mode: 'INSPECT',
        admit_count: 1,
      });
    expect(scanViaUrl.status).toBe(200);
    expect(scanViaUrl.body.ticket_number).toBe(issuedTicketId);
    expect(scanViaUrl.body.status_code).toBe('ALREADY_USED');
  });

  it('9. Exposes health check diagnostics and enforces normalized CORS origins', async () => {
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.ok).toBe(true);
    expect(healthRes.body.status).toBe('healthy');
    expect(healthRes.body.checks.database).toBe('connected');
    expect(healthRes.body.checks.razorpay_mode).toBe('TEST');

    const prevFrontend = env.frontendUrl;
    env.frontendUrl =
      'https://flavours-musical-night-2026.pages.dev/, https://*.flavours-musical-night-2026.pages.dev';
    try {
      const okOrigin = await request(app)
        .get('/api/health')
        .set('Origin', 'https://flavours-musical-night-2026.pages.dev');
      expect(okOrigin.status).toBe(200);
      expect(okOrigin.headers['access-control-allow-origin']).toBe(
        'https://flavours-musical-night-2026.pages.dev'
      );

      const okPreviewOrigin = await request(app)
        .get('/api/health')
        .set('Origin', 'https://abc123.flavours-musical-night-2026.pages.dev');
      expect(okPreviewOrigin.status).toBe(200);
      expect(okPreviewOrigin.headers['access-control-allow-origin']).toBe(
        'https://abc123.flavours-musical-night-2026.pages.dev'
      );

      const blockedOrigin = await request(app)
        .get('/api/health')
        .set('Origin', 'https://evil-site.example.com');
      expect(blockedOrigin.status).toBe(403);
    } finally {
      env.frontendUrl = prevFrontend;
    }
  });

  it('10. Handles Razorpay order creation, gateway 401/network failures cleanly in production, and invalid ObjectIds', async () => {
    const badEvent = await request(app).post('/api/bookings').send({
      event_id: 'not-a-valid-object-id',
      full_name: 'Bad Event Test',
      mobile: '9848011122',
      email: 'badevent@example.com',
      quantity: 1,
      payment_method: 'RAZORPAY',
    });
    expect(badEvent.status).toBe(400);

    const bk = await request(app).post('/api/bookings').send({
      event_id: eventId,
      full_name: 'Order Create Guest',
      mobile: '9848055566',
      email: 'orderguest@example.com',
      quantity: 1,
      payment_method: 'RAZORPAY',
      idempotency_key: 'rzp-create-order-diag-test',
    });
    expect(bk.status).toBe(201);
    expect(bk.body.total_amount_inr).toBe(1549);

    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      // 1) Simulate Razorpay 401 Unauthorized -> returns 502 with clear diagnostic message (not masked 500)
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'BAD_REQUEST_ERROR',
              description: 'Authentication failed',
            },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const authFailRes = await request(app).post('/api/payments/razorpay/create-order').send({
        booking_reference: bk.body.booking_reference,
        public_access_token: bk.body.public_access_token,
        preferred_method: 'upi',
      });
      expect(authFailRes.status).toBe(502);
      expect(authFailRes.body.error).toContain('Razorpay authentication failed');

      // 2) Simulate transient network failure talking to Razorpay -> returns 502 safely
      fetchSpy.mockRejectedValueOnce(new TypeError('fetch failed'));
      const netFailRes = await request(app).post('/api/payments/razorpay/create-order').send({
        booking_reference: bk.body.booking_reference,
        public_access_token: bk.body.public_access_token,
        preferred_method: 'upi',
      });
      expect(netFailRes.status).toBe(502);
      expect(netFailRes.body.error).toContain('Unable to connect to Razorpay payment gateway');

      // 3) Simulate successful Razorpay order creation for ₹1,549 = 154900 paise INR
      fetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'order_test_created_001',
            amount: 154900,
            currency: 'INR',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const okOrderRes = await request(app).post('/api/payments/razorpay/create-order').send({
        booking_reference: bk.body.booking_reference,
        public_access_token: bk.body.public_access_token,
        preferred_method: 'upi',
      });
      expect(okOrderRes.status).toBe(200);
      expect(okOrderRes.body).toEqual({
        order_id: 'order_test_created_001',
        amount_paise: 154900,
        currency: 'INR',
        key_id: env.razorpayKeyId,
      });

      const sentPayload = JSON.parse(String(fetchSpy.mock.calls[2][1]?.body));
      expect(sentPayload.amount).toBe(154900);
      expect(sentPayload.currency).toBe('INR');
      expect(sentPayload.receipt).toBe(bk.body.booking_reference);

      fetchSpy.mockRestore();
    } finally {
      consoleErrSpy.mockRestore();
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('11. Automatically retries transient email failures, prevents duplicate sends, and supports Brevo HTTP API v3 over HTTPS', async () => {
    const bk = await request(app).post('/api/bookings').send({
      event_id: eventId,
      full_name: 'Retry Verification Guest',
      mobile: '9848077788',
      email: 'retryguest@example.com',
      quantity: 1,
      payment_method: 'RAZORPAY',
      idempotency_key: 'rzp-auto-retry-test',
    });
    expect(bk.status).toBe(201);

    const orderId = 'order_auto_retry_1';
    const payId = 'pay_auto_retry_1';
    await Payment.findByIdAndUpdate(bk.body.payment_id, { $set: { razorpayOrderId: orderId } });
    const sig = crypto.createHmac('sha256', env.razorpayKeySecret).update(`${orderId}|${payId}`).digest('hex');

    // A. Simulate transient timeout on attempt 1, then success on automatic retry attempt 2
    let attempts = 0;
    const delivered: MailPayload[] = [];
    setMailSendHandlerForTests(async (payload) => {
      attempts += 1;
      if (attempts === 1) {
        const timeoutErr = Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT' });
        throw timeoutErr;
      }
      delivered.push(payload);
      return { messageId: '<auto-retry-ok@flavours.test>' };
    });

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const verifyRes = await request(app).post('/api/payments/razorpay/verify').send({
      booking_reference: bk.body.booking_reference,
      public_access_token: bk.body.public_access_token,
      razorpay_order_id: orderId,
      razorpay_payment_id: payId,
      razorpay_signature: sig,
    });
    warnSpy.mockRestore();

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.verified).toBe(true);
    expect(attempts).toBe(2);
    expect(delivered).toHaveLength(1);
    expect(verifyRes.body.email.emailDeliveryStatus).toBe('SENT');
    expect(verifyRes.body.email.messageId).toBe('<auto-retry-ok@flavours.test>');
    expect(delivered[0].attachments).toHaveLength(1);
    expect(delivered[0].attachments[0].content.toString('latin1').startsWith('%PDF-')).toBe(true);
    expect(delivered[0].html).toContain('Flavours Restaurant');
    expect(delivered[0].html).toContain('New Year&#39;s Eve Musical Night 2026');
    expect(delivered[0].html).toContain('31 December 2026');
    expect(delivered[0].html).toContain('Retry Verification Guest');

    // Replay payment.captured webhook must NOT send duplicate email
    const whPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: payId,
            order_id: orderId,
            amount: 154900,
            currency: 'INR',
            method: 'upi',
          },
        },
      },
    });
    const whSig = crypto.createHmac('sha256', env.razorpayWebhookSecret).update(whPayload).digest('hex');
    const whReplay = await request(app)
      .post('/api/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', whSig)
      .set('x-razorpay-event-id', 'evt_retry_dedup_1')
      .send(whPayload);
    expect(whReplay.status).toBe(200);
    expect(delivered).toHaveLength(1);

    // B. Verify Brevo HTTP API v3 (HTTPS port 443) path when BREVO_API_KEY is configured
    setMailSendHandlerForTests(null);
    const prevBrevoKey = env.brevoApiKey;
    env.brevoApiKey = 'xkeysib-test-key-000';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ messageId: '<brevo-https-001@smtp-relay.mailin.fr>' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    try {
      const resendRes = await request(app)
        .post(`/api/bookings/${bk.body.booking_id}/resend-email`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({});
      expect(resendRes.status).toBe(200);
      expect(resendRes.body.sent).toBe(true);
      expect(resendRes.body.messageId).toBe('<brevo-https-001@smtp-relay.mailin.fr>');

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0];
      expect(url).toBe('https://api.brevo.com/v3/smtp/email');
      const apiBody = JSON.parse(String(init?.body));
      expect(apiBody.to[0].email).toBe('retryguest@example.com');
      expect(apiBody.attachment).toHaveLength(1);
      expect(Buffer.from(apiBody.attachment[0].content, 'base64').toString('latin1').startsWith('%PDF-')).toBe(true);
    } finally {
      fetchSpy.mockRestore();
      env.brevoApiKey = prevBrevoKey;
      setMailSendHandlerForTests(async (payload) => {
        sentMailLog.push(payload);
        return { messageId: `<test-${sentMailLog.length}@flavours.test>` };
      });
    }
  });
});
