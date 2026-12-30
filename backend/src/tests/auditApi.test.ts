import { createHmac } from 'crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { jest } from '@jest/globals';
import { createApp } from '../app.js';
import { issueAccessToken, hashPassword } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { Service } from '../models/Domain.js';
import { SakhiServicePrice } from '../models/SakhiServicePrice.js';
import { CommissionConfig } from '../models/CommissionConfig.js';
import { Order } from '../models/Order.js';
import { Payout } from '../models/Payout.js';
import { PaymentIntent } from '../models/PaymentIntent.js';
import { Payment } from '../models/Payment.js';
import { OtpRequest } from '../models/OtpRequest.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { WaitlistRequest } from '../models/WaitlistRequest.js';
import { Location } from '../models/Location.js';
import { Complaint } from '../models/Complaint.js';
import { otpService } from '../services/otpService.js';

const uri = process.env.TEST_MONGO_URI;
if (!uri) throw new Error('TEST_MONGO_URI is required');
if (!/_test(\?|$)/.test(uri)) throw new Error('TEST_MONGO_URI must point to a database whose name ends with _test');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_ACCESS_SECRET || 'audit-test-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_SECRET = process.env.JWT_SECRET;
process.env.MONGO_URI = uri;
process.env.ALLOWED_ORIGINS = 'http://localhost';
process.env.OTP_PROVIDER = 'twilio';
process.env.TWILIO_ACCOUNT_SID = 'test-sid';
process.env.TWILIO_AUTH_TOKEN = 'test-token';
process.env.TWILIO_FROM_NUMBER = '+15005550006';

const app = createApp({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'http://localhost' });
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

const FORBIDDEN_FIELDS = [
  'passwordHash',
  'tokenVersion',
  'failedLoginAttempts',
  'failedLogins',
  'lockUntil',
  'otpHash',
  'refreshToken',
  'idempotencyKey',
  'idempotencyFingerprint'
];

describe('Comprehensive API Audit & Regression Tests (real MongoDB replica set)', () => {
  let customerA: any;
  let customerB: any;
  let sakhiUser: any;
  let unapprovedSakhiUser: any;
  let adminUser: any;
  let sakhiProfile: any;
  let unapprovedProfile: any;
  let service: any;
  let customerAToken: string;
  let customerBToken: string;
  let sakhiToken: string;
  let adminToken: string;

  beforeAll(async () => {
    await mongoose.connect(uri);
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    if (!hello.setName) throw new Error('MongoDB replica set required for transactions');
    await mongoose.connection.dropDatabase();

    [customerA, customerB, sakhiUser, unapprovedSakhiUser, adminUser] = await Promise.all([
      User.create({
        name: 'Audit Customer A',
        phone: '+919100000001',
        email: 'audit-cust-a@example.test',
        village: 'Mohanlalganj',
        district: 'Lucknow',
        state: 'Uttar Pradesh',
        role: 'customer',
        isActive: true
      }),
      User.create({
        name: 'Audit Customer B',
        phone: '+919100000002',
        email: 'audit-cust-b@example.test',
        village: 'Mohanlalganj',
        district: 'Lucknow',
        state: 'Uttar Pradesh',
        role: 'customer',
        isActive: true
      }),
      User.create({
        name: 'Audit Sakhi',
        phone: '+919100000003',
        email: 'audit-sakhi@example.test',
        village: 'Mohanlalganj',
        district: 'Lucknow',
        state: 'Uttar Pradesh',
        role: 'sakhi',
        isActive: true
      }),
      User.create({
        name: 'Audit Pending Sakhi',
        phone: '+919100000004',
        email: 'audit-pending@example.test',
        village: 'Gosainganj',
        district: 'Lucknow',
        state: 'Uttar Pradesh',
        role: 'sakhi',
        isActive: true
      }),
      User.create({
        name: 'Audit Admin',
        phone: '+919100000005',
        email: 'audit-admin@example.test',
        role: 'admin',
        isActive: true,
        passwordHash: await hashPassword('Audit-Admin-Password-123')
      })
    ]);

    [sakhiProfile, unapprovedProfile] = await Promise.all([
      SakhiProfile.create({
        user: sakhiUser._id,
        village: 'Mohanlalganj',
        district: 'Lucknow',
        state: 'Uttar Pradesh',
        isApproved: true,
        applicationStatus: 'approved',
        availability: 'available',
        capacityPerWeek: 100,
        servicePincodes: ['226301']
      }),
      SakhiProfile.create({
        user: unapprovedSakhiUser._id,
        village: 'Gosainganj',
        district: 'Lucknow',
        state: 'Uttar Pradesh',
        isApproved: false,
        applicationStatus: 'pending',
        availability: 'available',
        capacityPerWeek: 10,
        servicePincodes: ['226501']
      })
    ]);

    service = await Service.create({
      name: { hi: 'ब्लाउज', en: 'Blouse', mr: 'ब्लाउज' },
      category: 'blouse',
      priceMin: 250,
      priceMax: 900,
      estimatedDays: 3,
      isActive: true
    });

    await SakhiServicePrice.create({
      sakhi: sakhiUser._id,
      service: service._id,
      price: 400,
      isActive: true
    });
    await CommissionConfig.create({ percent: 0 });

    customerAToken = issueAccessToken(String(customerA._id), 'customer', 0);
    customerBToken = issueAccessToken(String(customerB._id), 'customer', 0);
    sakhiToken = issueAccessToken(String(sakhiUser._id), 'sakhi', 0);
    adminToken = issueAccessToken(String(adminUser._id), 'admin', 0);

    // Seed one location and complaint via Mongoose models
    await Location.create({
      id: 'uttar_pradesh',
      name: 'Uttar Pradesh',
      districts: [{ id: 'lucknow', name: 'Lucknow', villages: ['Mohanlalganj'] }]
    });
    await Complaint.create({
      id: `cmp_${new mongoose.Types.ObjectId()}`,
      customerId: String(customerA._id),
      status: 'open',
      subject: 'Late delivery test'
    });
  }, 30000);

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  async function createOrderForA() {
    const res = await request(app)
      .post('/api/v1/orders')
      .set(bearer(customerAToken))
      .send({
        serviceId: String(service._id),
        sakhiId: String(sakhiProfile._id),
        deliveryPincode: '226301',
        items: [{ quantity: 1 }],
        measurements: { chest: 34 },
        fabricProvidedBy: 'customer',
        deadline: new Date(Date.now() + 86400000).toISOString(),
        deliveryAddress: '12 Market Road, Mohanlalganj'
      });
    expect(res.status).toBe(201);
    return res.body.data;
  }

  test('auth: verify-otp rejects a password_reset OTP (purpose separation)', async () => {
    const phone = '+919200000001';
    const sent = new Map<string, string>();
    jest.spyOn(otpService, 'send').mockImplementation(async (p, code) => { sent.set(p, code); });

    const resetReq = await otpService.issue(phone, 'password_reset', '127.0.0.1', true);
    const code = sent.get(phone)!;
    const res = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({
        requestId: resetReq.requestId,
        phone,
        code,
        role: 'customer',
        name: 'Purpose Test'
      });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_OTP');
    expect(await User.findOne({ phone })).toBeNull();
  });

  test('auth: refresh rejects non-string cookie and rotates atomically', async () => {
    const badCookie = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', 'refreshToken=j:{"$ne":null}');
    expect(badCookie.status).toBe(401);

    const loginRes = await request(app)
      .post('/api/v1/auth/admin/login')
      .send({ identifier: adminUser.email, password: 'Audit-Admin-Password-123' });
    expect(loginRes.status).toBe(200);
    const cookie = String(loginRes.headers['set-cookie']).split(';')[0];
    for (const f of FORBIDDEN_FIELDS) expect(loginRes.text).not.toContain(f);

    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/auth/refresh').set('Cookie', cookie),
      request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)
    ]);
    // Both may succeed within the 10s grace window, but both return valid tokens and never leak refreshToken in JSON
    expect([r1.status, r2.status]).toEqual([200, 200]);
    for (const r of [r1, r2]) expect(r.text).not.toContain('refreshToken');
  });

  test('auth: forged and expired JWTs are rejected with 401', async () => {
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set(bearer('not.a.valid.jwt'))).status).toBe(401);
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ userId: String(customerA._id), role: 'customer', exp: 1 })).toString('base64url');
    const expired = `${header}.${payload}.invalid`;
    expect((await request(app).get('/api/v1/auth/me').set(bearer(expired))).status).toBe(401);
  });

  test('security: NoSQL operators in body, query, and params return 400', async () => {
    const bodyInject = await request(app)
      .post('/api/v1/auth/login')
      .send({ emailOrPhone: { $ne: '' }, password: 'Some-Long-Password-123' });
    expect(bodyInject.status).toBe(400);
    expect(bodyInject.body.code).toBe('INVALID_SYNTAX');

    const queryInject = await request(app)
      .get('/api/v1/tailors/nearby')
      .query({ 'state[$where]': 'true' });
    expect(queryInject.status).toBe(400);
  });

  test('categories/services: malformed ID returns 400 instead of 500, commission strict', async () => {
    expect((await request(app).patch('/api/v1/categories/not-an-id').set(bearer(adminToken)).send({ estimatedDays: 4 })).status).toBe(400);
    expect((await request(app).delete('/api/v1/services/not-an-id').set(bearer(adminToken))).status).toBe(400);
    expect((await request(app).put('/api/v1/services/commission').set(bearer(adminToken)).send({ percent: 0, extra: 1 })).status).toBe(400);
    expect((await request(app).put('/api/v1/services/commission').set(bearer(adminToken)).send({ percent: 10 })).status).toBe(400);
    expect((await request(app).put('/api/v1/services/commission').set(bearer(adminToken)).send({ percent: 0 })).status).toBe(200);
    expect((await request(app).get('/api/v1/services/not-an-id/sakhis?pincode=226301')).status).toBe(400);
    expect((await request(app).get(`/api/v1/services/${service._id}/sakhis?pincode=226301`)).status).toBe(200);
  });

  test('sakhi: block and approval revoke refresh tokens and bump tokenVersion; PATCH /me strict', async () => {
    const tempUser = await User.create({
      name: 'Temp Sakhi',
      phone: '+919200000010',
      role: 'sakhi',
      isActive: true,
      tokenVersion: 0
    });
    const tempProfile = await SakhiProfile.create({
      user: tempUser._id,
      village: 'V',
      district: 'D',
      state: 'UP',
      isApproved: true,
      applicationStatus: 'approved'
    });
    await RefreshToken.create({
      user: tempUser._id,
      tokenHash: 'hash-temp-1',
      familyId: 'fam-1',
      expiresAt: new Date(Date.now() + 86400000)
    });

    const tempToken = issueAccessToken(String(tempUser._id), 'sakhi', 0);
    expect((await request(app).patch('/api/v1/sakhis/me').set(bearer(tempToken)).send({ isApproved: true })).status).toBe(400);

    const blockRes = await request(app)
      .patch(`/api/v1/sakhis/${tempProfile._id}/block`)
      .set(bearer(adminToken))
      .send({ isBlocked: true });
    expect(blockRes.status).toBe(200);
    const blockedUser = await User.findById(tempUser._id).select('+tokenVersion').lean();
    expect(blockedUser!.tokenVersion).toBe(1);
    expect(await RefreshToken.countDocuments({ user: tempUser._id, revokedAt: null })).toBe(0);

    // Extra unknown field rejected
    expect((await request(app).patch(`/api/v1/sakhis/${tempProfile._id}/approval`).set(bearer(adminToken)).send({ isApproved: false, hack: 1 })).status).toBe(400);
    const rejectRes = await request(app)
      .patch(`/api/v1/sakhis/${tempProfile._id}/approval`)
      .set(bearer(adminToken))
      .send({ isApproved: false });
    expect(rejectRes.status).toBe(200);
    const rejectedUser = await User.findById(tempUser._id).select('+tokenVersion').lean();
    expect(rejectedUser!.tokenVersion).toBe(2);
    expect(rejectedUser!.role).toBe('customer');
  });

  test('orders: rejects non-HTTPS referenceImages, cancel accepts empty body and rejects extras, populates priceMin/priceMax', async () => {
    const badImg = await request(app)
      .post('/api/v1/orders')
      .set(bearer(customerAToken))
      .send({
        serviceId: String(service._id),
        sakhiId: String(sakhiProfile._id),
        deliveryPincode: '226301',
        items: [{ quantity: 1 }],
        measurements: { chest: 34 },
        fabricProvidedBy: 'customer',
        referenceImages: ['javascript:alert(1)'],
        deadline: new Date(Date.now() + 86400000).toISOString(),
        deliveryAddress: '12 Market Road'
      });
    expect(badImg.status).toBe(400);

    const created = await createOrderForA();
    const fetched = await request(app).get(`/api/v1/orders/${created._id}`).set(bearer(customerAToken));
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.service).toMatchObject({ priceMin: 250, priceMax: 900 });
    for (const f of FORBIDDEN_FIELDS) expect(fetched.text).not.toContain(f);

    const badCancel = await request(app)
      .patch(`/api/v1/orders/${created._id}/cancel`)
      .set(bearer(customerAToken))
      .send({ unknownField: true });
    expect(badCancel.status).toBe(400);

    const emptyCancel = await request(app)
      .patch(`/api/v1/orders/${created._id}/cancel`)
      .set(bearer(customerAToken));
    expect(emptyCancel.status).toBe(200);
    expect(emptyCancel.body.data.status).toBe('cancelled');
  });

  test('payments: malformed ID returns 400; razorpay verify hides commission/payout/idempotency from customer (fresh + replay)', async () => {
    expect((await request(app).get('/api/v1/payments/order/not-an-id').set(bearer(customerAToken))).status).toBe(400);

    const prevEnabled = process.env.RAZORPAY_ENABLED;
    const prevKey = process.env.RAZORPAY_KEY_ID;
    const prevSecret = process.env.RAZORPAY_KEY_SECRET;
    const prevHook = process.env.RAZORPAY_WEBHOOK_SECRET;
    process.env.RAZORPAY_ENABLED = 'true';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_key';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_value';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'rzp_test_webhook_secret';

    try {
      const badOrder = await request(app)
        .post('/api/v1/payments/razorpay/orders')
        .set(bearer(customerAToken))
        .set('Idempotency-Key', 'pay-bad-id-123456789')
        .send({ orderId: 'not-an-id', paymentMethod: 'upi' });
      expect(badOrder.status).toBe(400);

      const created = await createOrderForA();
      const amountPaise = created.totalAmount * 100;
      const rzpOrderId = 'order_test_audit_001';
      const rzpPaymentId = 'pay_test_audit_001';
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
        if (String(url).includes('/v1/orders')) {
          return new Response(JSON.stringify({ id: rzpOrderId }), { status: 200 });
        }
        return new Response(JSON.stringify({
          id: rzpPaymentId,
          order_id: rzpOrderId,
          amount: amountPaise,
          currency: 'INR',
          status: 'captured'
        }), { status: 200 });
      });

      const orderRes = await request(app)
        .post('/api/v1/payments/razorpay/orders')
        .set(bearer(customerAToken))
        .set('Idempotency-Key', 'pay-audit-key-123456789')
        .send({ orderId: created._id, paymentMethod: 'upi' });
      expect(orderRes.status).toBe(201);
      expect(orderRes.body.data.orderId).toBe(rzpOrderId);

      const signature = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
        .update(`${rzpOrderId}|${rzpPaymentId}`)
        .digest('hex');

      const verifyRes = await request(app)
        .post('/api/v1/payments/razorpay/verify')
        .set(bearer(customerAToken))
        .send({ razorpayOrderId: rzpOrderId, razorpayPaymentId: rzpPaymentId, razorpaySignature: signature });
      expect(verifyRes.status).toBe(200);
      for (const secretField of [...FORBIDDEN_FIELDS, 'commissionPercent', 'commissionAmount', 'sakhiAmount', 'payout']) {
        expect(verifyRes.body.data.order).not.toHaveProperty(secretField);
      }

      const replayRes = await request(app)
        .post('/api/v1/payments/razorpay/verify')
        .set(bearer(customerAToken))
        .send({ razorpayOrderId: rzpOrderId, razorpayPaymentId: rzpPaymentId, razorpaySignature: signature });
      expect(replayRes.status).toBe(200);
      expect(replayRes.body.replayed).toBe(true);
      for (const secretField of [...FORBIDDEN_FIELDS, 'commissionPercent', 'commissionAmount', 'sakhiAmount', 'payout']) {
        expect(replayRes.body.data.order).not.toHaveProperty(secretField);
      }
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(await PaymentIntent.countDocuments({ razorpayOrderId: rzpOrderId, status: 'paid' })).toBe(1);
      expect(await Payment.countDocuments({ transactionId: rzpPaymentId })).toBe(1);

      // Webhook rejects invalid signature
      const badHook = await request(app)
        .post('/api/v1/payments/razorpay/webhook')
        .set('x-razorpay-signature', 'bad-sig')
        .send({ event: 'payment.captured' });
      expect(badHook.status).toBe(401);
    } finally {
      if (prevEnabled === undefined) delete process.env.RAZORPAY_ENABLED; else process.env.RAZORPAY_ENABLED = prevEnabled;
      if (prevKey === undefined) delete process.env.RAZORPAY_KEY_ID; else process.env.RAZORPAY_KEY_ID = prevKey;
      if (prevSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET; else process.env.RAZORPAY_KEY_SECRET = prevSecret;
      if (prevHook === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET; else process.env.RAZORPAY_WEBHOOK_SECRET = prevHook;
    }
  });

  test('payouts: concurrent PATCH /:id/paid allows exactly one success (no race overwrite)', async () => {
    const order = await createOrderForA();
    await Order.findByIdAndUpdate(order._id, { $set: { status: 'completed', payout: null } });
    const gen = await request(app)
      .post('/api/v1/payouts')
      .set(bearer(adminToken))
      .send({ sakhiId: String(sakhiProfile._id) });
    expect(gen.status).toBe(201);
    const payoutId = gen.body.data._id;

    // Extra field rejected
    expect((await request(app).patch(`/api/v1/payouts/${payoutId}/paid`).set(bearer(adminToken)).send({ reference: 'UTR1', extra: 1 })).status).toBe(400);

    const [p1, p2] = await Promise.all([
      request(app).patch(`/api/v1/payouts/${payoutId}/paid`).set(bearer(adminToken)).send({ reference: 'UTR-RACE-1' }),
      request(app).patch(`/api/v1/payouts/${payoutId}/paid`).set(bearer(adminToken)).send({ reference: 'UTR-RACE-2' })
    ]);
    expect([p1.status, p2.status].sort()).toEqual([200, 409]);
    const winner = p1.status === 200 ? p1 : p2;
    const stored = await Payout.findById(payoutId).lean();
    expect(stored!.reference).toBe(winner.body.data.reference);
  });

  test('tailors: nearby resets stale week capacity & validates query; admin can PATCH unapproved profile', async () => {
    const lastWeek = new Date();
    lastWeek.setUTCHours(0, 0, 0, 0);
    lastWeek.setUTCDate(lastWeek.getUTCDate() - lastWeek.getUTCDay() - 7);
    await SakhiProfile.updateOne(
      { _id: sakhiProfile._id },
      { $set: { capacityPerWeek: 1, reservedCount: 1, reservationWeekStart: lastWeek } }
    );
    try {
      const nearby = await request(app)
        .get('/api/v1/tailors/nearby')
        .query({ state: 'Uttar Pradesh', district: 'Lucknow', village: 'Mohanlalganj' });
      expect(nearby.status).toBe(200);
      expect(nearby.body.data.some((item: any) => item.tailor.id === String(sakhiProfile._id))).toBe(true);
    } finally {
      await SakhiProfile.updateOne({ _id: sakhiProfile._id }, { $set: { capacityPerWeek: 100, reservedCount: 0 } });
    }

    const oversized = await request(app).get('/api/v1/tailors/nearby').query({ state: 'x'.repeat(200) });
    expect(oversized.status).toBe(400);

    const adminPatchPending = await request(app)
      .patch(`/api/v1/tailors/${unapprovedProfile._id}`)
      .set(bearer(adminToken))
      .send({ bio: 'Admin updated pending bio' });
    expect(adminPatchPending.status).toBe(200);
    expect(adminPatchPending.body.data.bio).toBe('Admin updated pending bio');
    expect(adminPatchPending.body.data.isVerified).toBe(false);
  });

  test('custom requests & notifications work with real MongoDB users and clean Hindi text', async () => {
    const createdReq = await request(app)
      .post('/api/v1/custom-requests')
      .set(bearer(customerAToken))
      .send({
        customerId: 'spoofed-id',
        customerName: 'Spoofed Name',
        customerVillage: 'Mohanlalganj',
        customerDistrict: 'Lucknow',
        customerState: 'Uttar Pradesh',
        requestTitle: 'Embroidered festive kurti',
        clothingCategory: 'Dress & Kurti',
        referenceImage: 'https://example.test/kurti.jpg',
        specialInstructions: 'Cotton lining',
        requiredDate: '2099-01-01'
      });
    expect(createdReq.status).toBe(201);
    expect(createdReq.body.data.customerId).toBe(String(customerA._id));
    expect(createdReq.body.data.customerName).toBe(customerA.name);
    const reqId = createdReq.body.data.id;

    // Customer B cannot see A's request
    const bList = await request(app).get('/api/v1/custom-requests').set(bearer(customerBToken));
    expect(bList.status).toBe(200);
    expect(bList.body.data.some((r: any) => r.id === reqId)).toBe(false);

    // Approved MongoDB Sakhi can submit a quote
    const quoteRes = await request(app)
      .post(`/api/v1/custom-requests/${reqId}/quotes`)
      .set(bearer(sakhiToken))
      .send({ price: 650, estDays: 4, note: 'Includes lining' });
    expect(quoteRes.status).toBe(200);
    expect(quoteRes.body.data.tailorId).toBe(String(sakhiProfile._id));
    expect(quoteRes.body.data.tailorPhone).toBe('');

    // Customer B gets 404 accepting A's quote (no leak)
    expect((await request(app)
      .post(`/api/v1/custom-requests/${reqId}/accept-quote`)
      .set(bearer(customerBToken))
      .send({ offerId: quoteRes.body.data.id })).status).toBe(404);

    // Customer A accepts quote (idempotent) -> creates a real Mongoose Order
    const accept1 = await request(app)
      .post(`/api/v1/custom-requests/${reqId}/accept-quote`)
      .set(bearer(customerAToken))
      .send({ offerId: quoteRes.body.data.id });
    expect(accept1.status).toBe(200);
    expect(mongoose.isValidObjectId(accept1.body.data._id)).toBe(true);
    const createdMongoOrder = await Order.findById(accept1.body.data._id);
    expect(createdMongoOrder).not.toBeNull();
    expect(createdMongoOrder!.status).toBe('assigned');

    // Resulting Order goes through the normal state machine
    const accepted = await request(app)
      .patch(`/api/v1/orders/${accept1.body.data._id}/accept`)
      .set(bearer(sakhiToken));
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.status).toBe('accepted');

    const accept2 = await request(app)
      .post(`/api/v1/custom-requests/${reqId}/accept-quote`)
      .set(bearer(customerAToken))
      .send({ offerId: quoteRes.body.data.id });
    expect(accept2.status).toBe(200);
    expect(accept2.body.replayed).toBe(true);
    expect(accept2.body.data._id).toBe(accept1.body.data._id);

    // Closed request rejects new quotes
    expect((await request(app)
      .post(`/api/v1/custom-requests/${reqId}/quotes`)
      .set(bearer(sakhiToken))
      .send({ price: 700, estDays: 5 })).status).toBe(409);

    // Broadcast targeted to sakhi is visible to sakhi and NOT customer
    const bc = await request(app)
      .post('/api/v1/notifications/broadcast')
      .set(bearer(adminToken))
      .send({ targetRole: 'sakhi', titleEn: 'Sakhi Notice', messageEn: 'New orders open.' });
    expect(bc.status).toBe(201);
    expect(bc.text).not.toContain('Ã');

    const sakhiNotifs = await request(app).get('/api/v1/notifications').set(bearer(sakhiToken));
    expect(sakhiNotifs.status).toBe(200);
    expect(sakhiNotifs.body.data.some((n: any) => n.titleEn === 'Sakhi Notice')).toBe(true);

    const custNotifs = await request(app).get('/api/v1/notifications').set(bearer(customerAToken));
    expect(custNotifs.status).toBe(200);
    expect(custNotifs.body.data.some((n: any) => n.titleEn === 'Sakhi Notice')).toBe(false);
    expect(custNotifs.text).not.toContain('Ã');
  });

  test('price band: rename preserves band 250-900; out-of-band edit reports affected Sakhis unless confirmed', async () => {
    const bandSvc = await Service.create({
      name: { hi: 'कुर्ता', en: 'Kurta', mr: 'कुर्ता' },
      category: 'kurta-band-test',
      priceMin: 250,
      priceMax: 900,
      estimatedDays: 3,
      isActive: true
    });
    await SakhiServicePrice.create({
      sakhi: sakhiUser._id,
      service: bandSvc._id,
      price: 400,
      isActive: true
    });

    // Rename only -> band stays 250-900 and existing Sakhi rate remains valid
    const renamed = await request(app)
      .patch(`/api/v1/categories/${bandSvc._id}`)
      .set(bearer(adminToken))
      .send({ name: { hi: 'कुर्ता सिलाई', en: 'Kurta Stitching', mr: 'कुर्ता' } });
    expect(renamed.status).toBe(200);
    expect(renamed.body.data.priceMin).toBe(250);
    expect(renamed.body.data.priceMax).toBe(900);
    expect((await SakhiServicePrice.findOne({ sakhi: sakhiUser._id, service: bandSvc._id }))!.price).toBe(400);

    // Narrow band to 500-900 without confirmation -> 409 with affectedSakhiCount
    const rejected = await request(app)
      .patch(`/api/v1/categories/${bandSvc._id}`)
      .set(bearer(adminToken))
      .send({ priceMin: 500, priceMax: 900 });
    expect(rejected.status).toBe(409);
    expect(rejected.body.code).toBe('ACTIVE_SAKHI_RATES_OUT_OF_BAND');
    expect(rejected.body.affectedSakhiCount).toBe(1);

    // Confirm override -> 200 with affectedSakhiCount reported
    const confirmed = await request(app)
      .patch(`/api/v1/categories/${bandSvc._id}`)
      .set(bearer(adminToken))
      .send({ priceMin: 500, priceMax: 900, confirmOutOfBand: true });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.priceMin).toBe(500);
    expect(confirmed.body.affectedSakhiCount).toBe(1);
  });

  test('locations, admin complaints validation, waitlist, and verify-otp real rate limit', async () => {
    expect((await request(app).get('/api/v1/locations')).status).toBe(200);
    expect((await request(app).post('/api/v1/locations/villages').set(bearer(customerAToken)).send({ stateId: 'uttar_pradesh', districtId: 'lucknow', villageName: 'New Village' })).status).toBe(403);
    const addedVillage = await request(app)
      .post('/api/v1/locations/villages')
      .set(bearer(adminToken))
      .send({ stateId: 'uttar_pradesh', districtId: 'lucknow', villageName: 'Audit Village' });
    expect(addedVillage.status).toBe(201);

    const complaints = await request(app).get('/api/v1/admin/complaints').set(bearer(adminToken));
    expect(complaints.status).toBe(200);
    const cmpId = complaints.body.data[0].id;
    expect((await request(app)
      .post(`/api/v1/admin/complaints/${cmpId}/resolve`)
      .set(bearer(adminToken))
      .send({ status: 'bogus' })).status).toBe(400);
    expect((await request(app)
      .post(`/api/v1/admin/complaints/${cmpId}/resolve`)
      .set(bearer(adminToken))
      .send({ status: 'resolved', resolutionNote: 'Done' })).status).toBe(200);

    // Waitlist validation and creation
    expect((await request(app).post('/api/v1/waitlist').send({ name: 'A', whatsapp: 'bad', pincode: '12' })).status).toBe(400);
    const wl = await request(app)
      .post('/api/v1/waitlist')
      .send({ name: 'Waitlist Test', whatsapp: '+919900112233', pincode: '226301', serviceId: String(service._id) });
    expect(wl.status).toBe(201);
    expect(await WaitlistRequest.countDocuments({ pincode: '226301' })).toBe(1);

    // Real rate limit on verify-otp (20 per 15 min)
    for (let i = 0; i < 20; i++) {
      const r = await request(app)
        .post('/api/v1/auth/verify-otp')
        .set('x-sakhi-real-rate-limit', '1')
        .send({});
      expect(r.status).toBe(400);
    }
    const limited = await request(app)
      .post('/api/v1/auth/verify-otp')
      .set('x-sakhi-real-rate-limit', '1')
      .send({});
    expect(limited.status).toBe(429);

    // Clean up any OTP records created during test
    await OtpRequest.deleteMany({});
  }, 20000);
});
