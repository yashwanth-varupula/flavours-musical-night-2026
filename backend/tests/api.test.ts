import crypto from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { Ticket } from '../src/models/Ticket.js';
import { ensureDefaultEvent, seedInitialSuperAdmin } from '../src/services/seedService.js';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let eventId: string;
let adminToken: string;
let managerToken: string;
let entryStaffToken: string;

beforeAll(async () => {
  env.jwtSecret = 'test-jwt-secret-key-at-least-32-chars-long';
  env.razorpayKeyId = 'rzp_test_123456';
  env.razorpayKeySecret = 'rzp_test_secret_abcdef';
  env.razorpayWebhookSecret = 'rzp_webhook_secret_xyz';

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

    // ENTRY_STAFF cannot access bookings, inventory, staff, or reports
    const entryDenied = await request(app)
      .get('/api/bookings')
      .set('Authorization', `Bearer ${entryStaffToken}`);
    expect(entryDenied.status).toBe(403);

    // MANAGER cannot access staff management or event settings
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

  it('3. Generates exactly 200 unique physical tickets (FLV-2026-0001..0200) and print never marks sold', async () => {
    const gen = await request(app)
      .post('/api/inventory/generate')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ event_id: eventId });

    expect(gen.status).toBe(200);
    expect(gen.body.created).toBe(200);
    expect(gen.body.total_inventory).toBe(200);

    const inv = await request(app)
      .get('/api/inventory')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(inv.status).toBe(200);
    expect(inv.body.items).toHaveLength(200);

    const codes = new Set(inv.body.items.map((i: { ticket_code: string }) => i.ticket_code));
    const qrs = new Set(inv.body.items.map((i: { ticket: { qr_token: string } }) => i.ticket.qr_token));
    expect(codes.size).toBe(200);
    expect(qrs.size).toBe(200);
    expect(codes.has('FLV-2026-0001')).toBe(true);
    expect(codes.has('FLV-2026-0200')).toBe(true);

    // Record prints and verify status stays AVAILABLE (never SOLD)
    const printRes = await request(app)
      .post('/api/inventory/prints')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ ticket_codes: ['FLV-2026-0001', 'FLV-2026-0002'] });
    expect(printRes.status).toBe(200);
    expect(printRes.body.updated).toBe(2);

    const t1 = await Ticket.findOne({ ticketNumber: 'FLV-2026-0001' }).lean();
    expect(t1?.printedCount).toBe(1);
    expect(t1?.inventoryStatus).toBe('AVAILABLE');
  });

  it('4. Creates idempotent booking at ₹1,559/ticket, rejects unpaid scan, confirms payment, and tests partial group check-in', async () => {
    const idemp = 'idem-group-4-booking';
    const createRes = await request(app).post('/api/bookings').send({
      event_id: eventId,
      full_name: 'Kiran Kumar',
      mobile: '9848012345',
      email: 'kiran@example.com',
      quantity: 4,
      payment_method: 'UPI',
      transaction_reference: 'UTR445566',
      idempotency_key: idemp,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.total_amount_inr).toBe(4 * 1559); // 6236

    // Idempotent replay returns same booking without creating duplicate
    const replayRes = await request(app).post('/api/bookings').send({
      event_id: eventId,
      full_name: 'Kiran Kumar',
      mobile: '9848012345',
      quantity: 4,
      payment_method: 'UPI',
      idempotency_key: idemp,
    });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.booking_reference).toBe(createRes.body.booking_reference);
    expect(replayRes.body.idempotent_replay).toBe(true);

    // Before payment verification: public booking has 0 active tickets
    const prePub = await request(app).get(
      `/api/bookings/public?ref=${createRes.body.booking_reference}&token=${createRes.body.public_access_token}`
    );
    expect(prePub.status).toBe(200);
    expect(prePub.body.booking.payment_status).toBe('PENDING');
    expect(prePub.body.tickets).toHaveLength(0);

    // Manager confirms payment -> issues 4 unique digital tickets
    const confirmRes = await request(app)
      .post(`/api/bookings/${createRes.body.booking_id}/confirm`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ payment_method: 'UPI', transaction_reference: 'UTR445566' });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.ticketsIssued).toBe(4);

    const postPub = await request(app).get(
      `/api/bookings/public?ref=${createRes.body.booking_reference}&token=${createRes.body.public_access_token}`
    );
    expect(postPub.body.booking.payment_status).toBe('PAID');
    expect(postPub.body.tickets).toHaveLength(4);

    const firstQr = postPub.body.tickets[0].qr_token as string;

    // Group partial check-in: 1 + 2 + 1 = 4
    const scan1 = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: firstQr, mode: 'ADMIT', admit_count: 1 });
    expect(scan1.body.color).toBe('GREEN');
    expect(scan1.body.guests_admitted_now).toBe(1);
    expect(scan1.body.remaining_guests).toBe(3);

    const scan2 = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: firstQr, mode: 'ADMIT', admit_count: 2 });
    expect(scan2.body.color).toBe('GREEN');
    expect(scan2.body.guests_admitted_now).toBe(2);
    expect(scan2.body.remaining_guests).toBe(1);

    const scan3 = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: firstQr, mode: 'ADMIT', admit_count: 1 });
    expect(scan3.body.color).toBe('GREEN');
    expect(scan3.body.remaining_guests).toBe(0);

    // 4th scan -> RED TICKET ALREADY USED
    const scan4 = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: firstQr, mode: 'INSPECT', admit_count: 1 });
    expect(scan4.body.color).toBe('RED');
    expect(scan4.body.headline).toBe('TICKET ALREADY USED');
  });

  it('5. Prevents concurrent duplicate QR scans atomically and rejects unpaid/invalid tickets', async () => {
    // Unknown QR -> RED INVALID TICKET
    const invalidScan = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: 'nonexistent_token_999', mode: 'INSPECT', admit_count: 1 });
    expect(invalidScan.body.color).toBe('RED');
    expect(invalidScan.body.headline).toBe('INVALID TICKET');

    // Unassigned physical ticket -> ORANGE PAYMENT NOT VERIFIED
    const phys = await Ticket.findOne({ ticketNumber: 'FLV-2026-0010' }).lean();
    const unpaidScan = await request(app)
      .post('/api/scanner/verify')
      .set('Authorization', `Bearer ${entryStaffToken}`)
      .send({ qr_token: phys!.qrToken, mode: 'INSPECT', admit_count: 1 });
    expect(unpaidScan.body.color).toBe('ORANGE');
    expect(unpaidScan.body.headline).toBe('PAYMENT NOT VERIFIED');

    // Assign & pay 1 physical ticket, then fire 5 simultaneous ADMIT requests
    const assignRes = await request(app)
      .post('/api/inventory/assign')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        event_id: eventId,
        ticket_codes: ['FLV-2026-0010'],
        full_name: 'Anitha Reddy',
        mobile: '9848099999',
        payment_method: 'CASH',
        mark_paid: true,
      });
    expect(assignRes.status).toBe(201);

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
  });

  it('6. Verifies Razorpay HMAC-SHA256 signatures server-side and generates dashboard stats', async () => {
    const bk = await request(app).post('/api/bookings').send({
      event_id: eventId,
      full_name: 'Prasad Varma',
      mobile: '9988776655',
      quantity: 2,
      payment_method: 'RAZORPAY',
      idempotency_key: 'rzp-test-booking-1',
    });
    expect(bk.status).toBe(201);

    const orderId = 'order_test_998877';
    const paymentId = 'pay_test_112233';
    const validSig = crypto
      .createHmac('sha256', env.razorpayKeySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    // Bad signature rejected
    const badVerify = await request(app).post('/api/payments/razorpay/verify').send({
      booking_reference: bk.body.booking_reference,
      public_access_token: bk.body.public_access_token,
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: 'tampered_signature',
    });
    expect(badVerify.status).toBe(400);

    // Valid signature accepted
    const okVerify = await request(app).post('/api/payments/razorpay/verify').send({
      booking_reference: bk.body.booking_reference,
      public_access_token: bk.body.public_access_token,
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: validSig,
    });
    expect(okVerify.status).toBe(200);
    expect(okVerify.body.verified).toBe(true);

    // Dashboard stats reflect total revenue: (4 + 1 + 2) * 1559 = 10913
    const statsRes = await request(app)
      .get('/api/reports/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.stats.total_revenue_inr).toBe(7 * 1559);
    expect(statsRes.body.stats.guests_checked_in).toBe(5);
  });
});
