import mongoose from 'mongoose';
import request from 'supertest';
import { jest } from '@jest/globals';
import { createApp } from '../app.js';
import { issueAccessToken, hashPassword, verifyPassword } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { Service } from '../models/Domain.js';
import { CommissionConfig } from '../models/CommissionConfig.js';
import { Order } from '../models/Order.js';
import { Payout } from '../models/Payout.js';
import { Review } from '../models/Review.js';
import { OtpRequest } from '../models/OtpRequest.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { otpService } from '../services/otpService.js';
import { SakhiServicePrice } from '../models/SakhiServicePrice.js';
import { TailorDesign } from '../models/TailorDesign.js';
import { Payment } from '../models/Payment.js';

const uri = process.env.TEST_MONGO_URI;
if (!uri) throw new Error('TEST_MONGO_URI is required');
if (!/_test(\?|$)/.test(uri)) throw new Error('TEST_MONGO_URI must point to a database whose name ends with _test');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_ACCESS_SECRET || 'integration-test-secret-at-least-32-characters';
process.env.MONGO_URI = uri;
process.env.ALLOWED_ORIGINS = 'http://localhost';
process.env.COMMISSION_PERCENT = '5';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'integration-test-secret-at-least-32-characters';
process.env.OTP_PROVIDER = 'twilio';
process.env.TWILIO_ACCOUNT_SID = 'test';
process.env.TWILIO_AUTH_TOKEN = 'test';
process.env.TWILIO_FROM_NUMBER = '+15005550006';

const app = createApp({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'http://localhost' });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

let customerA: any;
let customerB: any;
let sakhi: any;
let unapprovedSakhi: any;
let anotherSakhi: any;
let admin: any;
let approvedProfile: any;
let unapprovedProfile: any;
let anotherProfile: any;
let service: any;
let customerAToken: string;
let customerBToken: string;
let sakhiToken: string;
let anotherSakhiToken: string;
let unapprovedSakhiToken: string;
let adminToken: string;

async function createOrder() {
  const response = await request(app)
    .post('/api/v1/orders')
    .set(auth(customerAToken))
    .send({
      serviceId: String(service._id),
      sakhiId: String(approvedProfile._id),
      deliveryPincode: '226301',
      items: [{ quantity: 2 }],
      measurements: { chest: 36.75 },
      fabricProvidedBy: 'customer',
      deadline: new Date(Date.now() + 86400000).toISOString(),
      deliveryAddress: 'Test address',
      notes: 'test'
    });
  expect(response.status).toBe(201);
  return response.body.data;
}

async function assign(orderId: string, profileId: string, token = adminToken) {
  return request(app).patch(`/api/v1/orders/${orderId}/assign`).set(auth(token)).send({ sakhiId: profileId });
}

describe('SakhiSilai real MongoDB integration scenarios', () => {
  beforeAll(async () => {
    await mongoose.connect(uri);
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    if (!hello.setName) throw new Error('replica set required for transactions');
    await mongoose.connection.dropDatabase();

    [customerA, customerB, sakhi, unapprovedSakhi, anotherSakhi, admin] = await Promise.all([
      User.create({ name: 'Customer A', phone: '+910000000001', role: 'customer', isActive: true }),
      User.create({ name: 'Customer B', phone: '+910000000002', role: 'customer', isActive: true }),
      User.create({ name: 'Approved Sakhi', phone: '+910000000003', role: 'sakhi', isActive: true }),
      User.create({ name: 'Unapproved Sakhi', phone: '+910000000004', role: 'sakhi', isActive: true }),
      User.create({ name: 'Another Sakhi', phone: '+910000000005', role: 'sakhi', isActive: true }),
      User.create({ name: 'Admin', phone: '+910000000006', role: 'admin', isActive: true, passwordHash: await hashPassword('Admin-Strong-Password-123'), email: 'admin@test.local' })
    ]);
    [approvedProfile, unapprovedProfile, anotherProfile] = await Promise.all([
      SakhiProfile.create({ user: sakhi._id, village: 'A', district: 'D', state: 'UP', isApproved: true, capacityPerWeek: 1000, servicePincodes: ['226301'] }),
      SakhiProfile.create({ user: unapprovedSakhi._id, village: 'B', district: 'D', state: 'UP', isApproved: false, capacityPerWeek: 1000, servicePincodes: ['226301'] }),
      SakhiProfile.create({ user: anotherSakhi._id, village: 'C', district: 'D', state: 'UP', isApproved: true, capacityPerWeek: 1000, servicePincodes: ['226301'] })
    ]);
    service = await Service.create({
      name: { hi: 'ब्लाउज', en: 'Blouse', mr: 'ब्लाउज' },
      category: 'blouse',
      priceMin: 250,
      priceMax: 900,
      estimatedDays: 3,
      isActive: true
    });
    await SakhiServicePrice.create([
      { sakhi: sakhi._id, service: service._id, price: 300, isActive: true },
      { sakhi: unapprovedSakhi._id, service: service._id, price: 300, isActive: true },
      { sakhi: anotherSakhi._id, service: service._id, price: 300, isActive: true }
    ]);
    await CommissionConfig.create({ percent: 0 });

    customerAToken = issueAccessToken(String(customerA._id), 'customer', 0);
    customerBToken = issueAccessToken(String(customerB._id), 'customer', 0);
    sakhiToken = issueAccessToken(String(sakhi._id), 'sakhi', 0);
    unapprovedSakhiToken = issueAccessToken(String(unapprovedSakhi._id), 'sakhi', 0);
    anotherSakhiToken = issueAccessToken(String(anotherSakhi._id), 'sakhi', 0);
    adminToken = issueAccessToken(String(admin._id), 'admin', 0);
  }, 30000);

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  test('order offers require an eligible Sakhi and expose only pre-acceptance data', async () => {
    const offer = await Order.create({
      orderNumber: `SK-OFFER-${new mongoose.Types.ObjectId().toString().toUpperCase()}`,
      customer: customerA._id,
      sakhi: null,
      deliveryPincode: '226301',
      items: [{ title: 'Blouse', quantity: 1 }],
      measurements: { chest: 36.75 },
      fabricProvidedBy: 'customer',
      referenceImages: ['https://example.test/private-reference.jpg'],
      deadline: new Date(Date.now() + 86400000),
      status: 'requested',
      totalAmount: 300,
      estimatedDays: 3,
      commissionPercent: 5,
      commissionAmount: 15,
      sakhiAmount: 285,
      deliveryAddress: 'Private customer address',
      notes: 'Private order note'
    });
    const path = '/api/v1/orders/offered';

    expect((await request(app).get(path)).status).toBe(401);
    expect((await request(app).get(path).set(auth(customerAToken))).status).toBe(403);
    const unapproved = await request(app).get(path).set(auth(unapprovedSakhiToken));
    expect(unapproved.status).toBe(403);
    expect(unapproved.body).not.toHaveProperty('data');
    expect((await request(app).get(path).set(auth(adminToken))).status).toBe(403);

    try {
      await SakhiProfile.updateOne({ _id: approvedProfile._id }, { $set: { availability: 'unavailable' } });
      expect((await request(app).get(path).set(auth(sakhiToken))).status).toBe(403);
      await SakhiProfile.updateOne({ _id: approvedProfile._id }, { $set: { availability: 'available' } });

      await User.updateOne({ _id: anotherSakhi._id }, { $set: { isBlocked: true } });
      expect((await request(app).get(path).set(auth(anotherSakhiToken))).status).toBe(401);
    } finally {
      await SakhiProfile.updateOne({ _id: approvedProfile._id }, { $set: { availability: 'available' } });
      await User.updateOne({ _id: anotherSakhi._id }, { $set: { isBlocked: false } });
    }

    const response = await request(app).get(path).set(auth(sakhiToken));
    expect(response.status).toBe(200);
    const offered = response.body.data.find((item: Record<string, unknown>) => item._id === String(offer._id));
    expect(offered).toMatchObject({
      _id: String(offer._id),
      orderNumber: offer.orderNumber,
      status: 'requested',
      deliveryPincode: '226301',
      itemCount: 1,
      totalAmount: 300
    });
    expect(Object.keys(offered).sort()).toEqual([
      '_id', 'createdAt', 'deadline', 'deliveryPincode', 'estimatedDays',
      'itemCount', 'orderNumber', 'status', 'totalAmount'
    ]);
    for (const field of [
      'customer', 'customerName', 'customerPhone', 'measurements', 'referenceImages',
      'notes', 'deliveryAddress', 'paymentStatus', 'advancePaid', 'commissionAmount',
      'commissionPercent', 'sakhiAmount', 'payout'
    ]) {
      expect(offered).not.toHaveProperty(field);
      expect(response.text).not.toContain(field);
    }
    for (const privateValue of [
      String(customerA._id), customerA.phone, 'Private customer address',
      'Private order note', 'private-reference.jpg', '36.75'
    ]) {
      expect(response.text).not.toContain(privateValue);
    }
  });

  test('1 server calculates price and strict create fields', async () => {
    const created = await createOrder();
    const stored = await Order.findById(created._id);
    expect(created.orderNumber).toMatch(/^SK-\d{4}-[A-F0-9]{10}$/);
    expect(stored!.totalAmount).toBe(600);
    expect(stored!.commissionAmount).toBe(0);
    expect(stored!.sakhiAmount).toBe(600);
    const count = await Order.countDocuments();
    for (const field of ['totalAmount', 'unitPrice', 'customerId', 'customer', 'status', 'role', 'sakhi', 'commissionAmount', 'sakhiAmount', 'payout']) {
      const response = await request(app).post('/api/v1/orders').set(auth(customerAToken)).send({
        serviceId: String(service._id), items: [{ quantity: 2 }], measurements: {}, fabricProvidedBy: 'customer',
        deadline: new Date(Date.now() + 86400000).toISOString(), deliveryAddress: 'Test address', [field]: 1
      });

      expect(response.status).toBe(400);
    }
    expect(await Order.countDocuments()).toBe(count);
  });

  test('tailor dashboard profile reads and edits the Mongo-backed Sakhi profile', async () => {
    const ownProfile = await request(app).get('/api/v1/tailors/me').set(auth(sakhiToken));
    expect(ownProfile.status).toBe(200);
    expect(ownProfile.body.data).toMatchObject({
      id: String(approvedProfile._id),
      userId: String(sakhi._id),
      name: sakhi.name,
      phone: sakhi.phone,
      isVerified: true
    });

    const updated = await request(app)
      .patch(`/api/v1/tailors/${approvedProfile._id}`)
      .set(auth(sakhiToken))
      .send({ bio: 'Updated profile biography', village: 'A' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.bio).toBe('Updated profile biography');
    expect((await SakhiProfile.findById(approvedProfile._id))!.bio).toBe('Updated profile biography');

    expect((await request(app)
      .patch(`/api/v1/tailors/${anotherProfile._id}`)
      .set(auth(sakhiToken))
      .send({ bio: 'Unauthorized profile edit' })).status).toBe(404);
    expect((await request(app)
      .patch(`/api/v1/tailors/${approvedProfile._id}`)
      .set(auth(sakhiToken))
      .send({ phone: '+910000000099' })).status).toBe(400);

    const image = `data:image/jpeg;base64,${Buffer.alloc(12, 1).toString('base64')}`;
    const added = await request(app)
      .post(`/api/v1/tailors/${approvedProfile._id}/gallery`)
      .set(auth(sakhiToken))
      .send({ image });
    expect(added.status).toBe(201);
    expect(added.body.data.galleryImages).toContain(image);
    expect((await SakhiProfile.findById(approvedProfile._id))!.galleryImages).toContain(image);
    expect((await request(app)
      .delete(`/api/v1/tailors/${approvedProfile._id}/gallery/0`)
      .set(auth(sakhiToken))).status).toBe(200);
  });

  test('order creation is idempotent and rejects key reuse with a changed payload', async () => {
    const body = {
      serviceId: String(service._id),
      sakhiId: String(approvedProfile._id),
      deliveryPincode: '226301',
      items: [{ quantity: 2 }],
      measurements: { chest: 36.75 },
      fabricProvidedBy: 'customer',
      deadline: new Date(Date.now() + 86400000).toISOString(),
      deliveryAddress: 'Test address'
    };
    const key = 'order-retry-key-123456';
    const beforeCount = await Order.countDocuments();
    const [first, retry] = await Promise.all([
      request(app).post('/api/v1/orders').set(auth(customerAToken)).set('Idempotency-Key', key).send(body),
      request(app).post('/api/v1/orders').set(auth(customerAToken)).set('Idempotency-Key', key).send(body)
    ]);
    expect([first.status, retry.status].sort()).toEqual([200, 201]);
    expect(first.body.data._id).toBe(retry.body.data._id);
    expect(first.body.data.deliveryAddress).toBe(body.deliveryAddress);
    expect(retry.body.data.deliveryAddress).toBe(body.deliveryAddress);
    expect(await Order.countDocuments()).toBe(beforeCount + 1);
    const stored = await Order.findById(first.body.data._id).select('+idempotencyFingerprint');
    expect(stored!.idempotencyKey).toBe(key);
    expect(stored!.idempotencyFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(first.text + retry.text).not.toContain('idempotencyFingerprint');

    const conflict = await request(app)
      .post('/api/v1/orders')
      .set(auth(customerAToken))
      .set('Idempotency-Key', key)
      .send({ ...body, items: [{ quantity: 3 }] });
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
    expect((await request(app).post('/api/v1/orders').set(auth(customerAToken)).set('Idempotency-Key', 'bad key').send(body)).status).toBe(400);
    expect(await Order.countDocuments()).toBe(beforeCount + 1);
  });

  test('weekly capacity is reserved atomically when orders race', async () => {
    const weekStart = new Date();
    weekStart.setUTCHours(0, 0, 0, 0);
    weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
    const profileBefore = await SakhiProfile.findById(approvedProfile._id).lean();
    const originalCount = profileBefore!.reservationWeekStart?.getTime() === weekStart.getTime()
      ? Number(profileBefore!.reservedCount) || 0
      : 0;
    let successfulReservations = 0;
    await SakhiProfile.updateOne({ _id: approvedProfile._id }, {
      $set: { capacityPerWeek: 1, reservationWeekStart: weekStart, reservedCount: 0 }
    });
    try {
      const body = {
        serviceId: String(service._id),
        sakhiId: String(approvedProfile._id),
        deliveryPincode: '226301',
        items: [{ quantity: 1 }],
        measurements: { chest: 36.75 },
        fabricProvidedBy: 'customer',
        deadline: new Date(Date.now() + 86400000).toISOString(),
        deliveryAddress: 'Race test address'
      };
      const beforeCount = await Order.countDocuments();
      const responses = await Promise.all([
        request(app).post('/api/v1/orders').set(auth(customerAToken)).send(body),
        request(app).post('/api/v1/orders').set(auth(customerBToken)).send(body)
      ]);
      successfulReservations = responses.filter(response => response.status === 201).length;
      expect(responses.map(response => response.status).sort()).toEqual([201, 409]);
      expect(await Order.countDocuments()).toBe(beforeCount + 1);
      const stored = await SakhiProfile.findById(approvedProfile._id).lean();
      expect(stored!.reservedCount).toBe(1);
      expect(stored!.reservationWeekStart?.getTime()).toBe(weekStart.getTime());
    } finally {
      await SakhiProfile.updateOne({ _id: approvedProfile._id }, {
        $set: { capacityPerWeek: 1000, reservedCount: originalCount + successfulReservations }
      });
    }
  });

  test('2 IDOR returns 404 and customer list is isolated', async () => {
    const created = await createOrder();
    const id = created._id;
    expect((await request(app).get(`/api/v1/orders/${id}`).set(auth(customerBToken))).status).toBe(404);
    expect((await request(app).patch(`/api/v1/orders/${id}/status`).set(auth(customerBToken)).send({ status: 'cancelled' })).status).toBe(404);
    expect((await request(app).post('/api/v1/reviews').set(auth(customerBToken)).send({ orderId: id, rating: 5, comment: 'Great stitching.' })).status).toBe(404);
    const list = await request(app).get('/api/v1/orders').set(auth(customerBToken));
    expect(list.status).toBe(200);
    expect(list.body.data).toEqual([]);
    expect(String((await Order.findById(id))!.status)).toBe('assigned');
  });

  test('3 invalid customer transitions 409 and placed can be cancelled', async () => {
    const created = await createOrder();
    for (const status of ['completed', 'delivered', 'stitching']) {
      const response = await request(app).patch(`/api/v1/orders/${created._id}/status`).set(auth(customerAToken)).send({ status });
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('INVALID_TRANSITION');
    }
    const cancelled = await request(app).patch(`/api/v1/orders/${created._id}/cancel`).set(auth(customerAToken)).send({});
    expect(cancelled.status).toBe(200);
  });

  test('tailor rejection releases the reservation and cancellation races cannot overwrite acceptance', async () => {
    const rejectedOrder = await createOrder();
    const beforeReject = await SakhiProfile.findById(approvedProfile._id).lean();
    const rejected = await request(app)
      .patch(`/api/v1/orders/${rejectedOrder._id}/reject`)
      .set(auth(sakhiToken));
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe('requested');
    expect(rejected.body.data.sakhi).toBeNull();
    expect((await Order.findById(rejectedOrder._id))!.status).toBe('requested');
    expect((await SakhiProfile.findById(approvedProfile._id))!.reservedCount).toBe(beforeReject!.reservedCount - 1);

    const cancelledOrder = await createOrder();
    const beforeCancel = await SakhiProfile.findById(approvedProfile._id).lean();
    const cancelled = await request(app)
      .patch(`/api/v1/orders/${cancelledOrder._id}/cancel`)
      .set(auth(customerAToken))
      .send({});
    expect(cancelled.status).toBe(200);
    expect((await SakhiProfile.findById(approvedProfile._id))!.reservedCount).toBe(beforeCancel!.reservedCount - 1);

    const racedOrder = await createOrder();
    const responses = await Promise.all([
      request(app).patch(`/api/v1/orders/${racedOrder._id}/accept`).set(auth(sakhiToken)),
      request(app).patch(`/api/v1/orders/${racedOrder._id}/cancel`).set(auth(customerAToken)).send({})
    ]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
    const persisted = await Order.findById(racedOrder._id);
    expect(['accepted', 'cancelled']).toContain(persisted!.status);
    const profile = await SakhiProfile.findById(approvedProfile._id);
    expect(profile!.reservedCount).toBeLessThanOrEqual(beforeReject!.reservedCount);
  });

  test('admin assignment checks service area and preserves the approved price', async () => {
    const created = await createOrder();
    const weekStart = new Date();
    weekStart.setUTCHours(0, 0, 0, 0);
    weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
    await Order.updateOne({ _id: created._id }, { $set: { status: 'requested', sakhi: null } });
    await SakhiProfile.updateOne({
      _id: approvedProfile._id,
      reservationWeekStart: weekStart,
      reservedCount: { $gt: 0 }
    }, { $inc: { reservedCount: -1 } });

    const originalProfile = await SakhiProfile.findById(anotherProfile._id).lean();
    const originalPrice = await SakhiServicePrice.findOne({ sakhi: anotherSakhi._id, service: service._id }).lean();
    const baselineReserved = originalProfile!.reservationWeekStart?.getTime() === weekStart.getTime()
      ? Number(originalProfile!.reservedCount) || 0
      : 0;
    try {
      await SakhiProfile.updateOne({ _id: anotherProfile._id }, { $set: { servicePincodes: [] } });
      const outsideArea = await assign(created._id, String(anotherProfile._id));
      expect(outsideArea.status).toBe(400);
      expect(outsideArea.body.code).toBe('SAKHI_PINCODE_MISMATCH');

      await SakhiProfile.updateOne({ _id: anotherProfile._id }, { $set: { servicePincodes: ['226301'] } });
      await SakhiServicePrice.updateOne({ _id: originalPrice!._id }, { $set: { price: 400 } });
      const changedPrice = await assign(created._id, String(anotherProfile._id));
      expect(changedPrice.status).toBe(409);
      expect(changedPrice.body.code).toBe('ORDER_PRICE_MISMATCH');
      expect((await SakhiProfile.findById(anotherProfile._id))!.reservedCount).toBe(baselineReserved);

      await SakhiServicePrice.updateOne({ _id: originalPrice!._id }, { $set: { price: 300 } });
      const validAssignment = await assign(created._id, String(anotherProfile._id));
      expect(validAssignment.status).toBe(200);
      expect(validAssignment.body.data.status).toBe('assigned');
      expect((await Order.findById(created._id))!.sakhi).toEqual(anotherProfile._id);
      expect((await SakhiProfile.findById(anotherProfile._id))!.reservedCount).toBe(baselineReserved + 1);
    } finally {
      await SakhiProfile.updateOne({ _id: anotherProfile._id }, {
        $set: { servicePincodes: originalProfile!.servicePincodes, capacityPerWeek: originalProfile!.capacityPerWeek }
      });
      if (originalPrice) await SakhiServicePrice.updateOne({ _id: originalPrice._id }, { $set: { price: originalPrice.price } });
    }
  });

  test('4 customer and Sakhi cannot use admin routes', async () => {
    const customerRoutes = [
      request(app).get('/api/v1/sakhis').set(auth(customerAToken)),
      request(app).patch(`/api/v1/sakhis/${approvedProfile._id}/approval`).set(auth(customerAToken)).send({ isApproved: true }),
      request(app).patch(`/api/v1/sakhis/${approvedProfile._id}/block`).set(auth(customerAToken)).send({ isBlocked: true }),
      request(app).post('/api/v1/payouts').set(auth(customerAToken)).send({ sakhiId: approvedProfile._id }),
      request(app).get('/api/v1/services/all').set(auth(customerAToken)),
      request(app).post('/api/v1/services').set(auth(customerAToken)).send({})
    ];
    for (const pending of customerRoutes) expect((await pending).status).toBe(403);
    const sakhiResponse = await request(app).get('/api/v1/sakhis').set(auth(sakhiToken));
    expect(sakhiResponse.status).toBe(403);
    expect((await request(app).get('/api/v1/sakhis')).status).toBe(401);
  });

  test('5 assignment visibility and whole flow', async () => {
    const created = await createOrder();
    expect((await request(app).get(`/api/v1/orders/${created._id}`).set(auth(sakhiToken))).status).toBe(200);
    expect((await request(app).get('/api/v1/orders').set(auth(sakhiToken))).body.data.length).toBeGreaterThan(0);
    await User.findByIdAndUpdate(sakhi._id, { $set: { isBlocked: false } });
    expect((await request(app).get(`/api/v1/orders/${created._id}`).set(auth(sakhiToken))).status).toBe(200);
    expect((await request(app).get(`/api/v1/orders/${created._id}`).set(auth(anotherSakhiToken))).status).toBe(404);

    expect((await request(app).patch(`/api/v1/orders/${created._id}/accept`).set(auth(sakhiToken))).status).toBe(200);
    expect((await request(app).patch(`/api/v1/orders/${created._id}/status`).set(auth(sakhiToken)).send({ status: 'fabric_received' })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/orders/${created._id}/status`).set(auth(sakhiToken)).send({ status: 'cutting_started' })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/orders/${created._id}/status`).set(auth(sakhiToken)).send({ status: 'stitching' })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/orders/${created._id}/status`).set(auth(sakhiToken)).send({ status: 'quality_check' })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/orders/${created._id}/status`).set(auth(sakhiToken)).send({ status: 'ready' })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/orders/${created._id}/status`).set(auth(sakhiToken)).send({ status: 'delivered' })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/orders/${created._id}/status`).set(auth(customerAToken)).send({ status: 'completed' })).status).toBe(200);
  });

  test('6 privacy and sensitive response fields', async () => {
    await SakhiProfile.findByIdAndUpdate(approvedProfile._id, {
      $set: { fullAddress: '123 Sakhi Lane, Mohanlalganj, Lucknow' }
    });
    const created = await createOrder();
    await assign(created._id, String(approvedProfile._id));
    const customerGet = await request(app).get(`/api/v1/orders/${created._id}`).set(auth(customerAToken));
    expect(customerGet.body.data.deliveryAddress).toBe('Test address');
    for (const field of ['commissionPercent', 'commissionAmount', 'sakhiAmount', 'payout']) expect(customerGet.text).not.toContain(field);
    expect(customerGet.body.data).not.toHaveProperty('sakhiPhone');
    expect(customerGet.body.data).not.toHaveProperty('sakhiAddress');
    const sakhiGet = await request(app).get(`/api/v1/orders/${created._id}`).set(auth(sakhiToken));
    expect(sakhiGet.body.data).not.toHaveProperty('deliveryAddress');
    expect(sakhiGet.body.data.sakhiAmount).toBe((await Order.findById(created._id))!.sakhiAmount);
    for (const field of ['commissionAmount', 'commissionPercent', 'advancePaid']) expect(sakhiGet.text).not.toContain(field);
    const adminGet = await request(app).get(`/api/v1/orders/${created._id}`).set(auth(adminToken));
    expect(adminGet.status).toBe(200);
    for (const field of ['commissionAmount', 'commissionPercent']) expect(adminGet.text).toContain(field);
    for (const field of ['passwordHash', 'tokenVersion', 'failedLogins', 'lockUntil']) expect(customerGet.text).not.toContain(field);
    expect((await request(app).patch(`/api/v1/orders/${created._id}/accept`).set(auth(sakhiToken))).status).toBe(200);
    const acceptedOrder = await request(app).get(`/api/v1/orders/${created._id}`).set(auth(customerAToken));
    expect(acceptedOrder.body.data.sakhiPhone).toBe(sakhi.phone);
    expect(acceptedOrder.body.data.sakhiAddress).toBe('123 Sakhi Lane, Mohanlalganj, Lucknow');
    const acceptedTailorOrder = await request(app).get(`/api/v1/orders/${created._id}`).set(auth(sakhiToken));
    expect(acceptedTailorOrder.body.data.deliveryAddress).toBe('Test address');
  });

  test('7 payout only once and earnings', async () => {
    const created = await createOrder();
    await assign(created._id, String(approvedProfile._id));
    await Order.updateMany({ _id: { $ne: created._id }, status: 'completed' }, { $set: { status: 'delivered' } });
    await Order.findByIdAndUpdate(created._id, { $set: { status: 'completed' } });
    const concurrent = await Promise.all([
      request(app).post('/api/v1/payouts').set(auth(adminToken)).send({ sakhiId: approvedProfile._id }),
      request(app).post('/api/v1/payouts').set(auth(adminToken)).send({ sakhiId: approvedProfile._id })
    ]);
    expect(concurrent.map(r => r.status).sort()).toEqual([201, 409]);
    const first = concurrent.find(r => r.status === 201)!;
    expect(first.body.data.amount).toBe(600);
    const second = await request(app).post('/api/v1/payouts').set(auth(adminToken)).send({ sakhiId: approvedProfile._id });
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('NOTHING_TO_PAY');
    expect(await Payout.countDocuments()).toBe(1);
    expect(String((await Order.findById(created._id))!.payout)).not.toBe('');
    const payoutId = first.body.data._id;
    expect((await request(app).patch(`/api/v1/payouts/${payoutId}/paid`).set(auth(adminToken)).send({ reference: 'UTR123' })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/payouts/${payoutId}/paid`).set(auth(adminToken)).send({ reference: 'UTR123' })).status).toBe(409);
    const earnings = await request(app).get('/api/v1/payouts/earnings').set(auth(sakhiToken));
    expect(earnings.status).toBe(200);
    expect(earnings.body.data.total).toBe(600);
  });

  test('8 reviews: owner, completion, one per order and rating', async () => {
    const created = await createOrder();
    await assign(created._id, String(approvedProfile._id));
    expect((await request(app).post('/api/v1/reviews').send({
      orderId: created._id, rating: 5, comment: 'Good fit.'
    })).status).toBe(401);
    expect((await request(app).post('/api/v1/reviews').set(auth(customerAToken)).send({
      orderId: created._id, rating: 5, comment: 'Good fit.'
    })).status).toBe(409);
    expect((await request(app).post('/api/v1/reviews').set(auth(customerBToken)).send({
      orderId: created._id, rating: 5, comment: 'Good fit.'
    })).status).toBe(404);
    await Order.findByIdAndUpdate(created._id, { $set: { status: 'completed' } });
    expect((await request(app).post('/api/v1/reviews').set(auth(customerAToken)).send({
      orderId: created._id, rating: 6, comment: 'Good fit.'
    })).status).toBe(400);
    expect((await request(app).post('/api/v1/reviews').set(auth(customerAToken)).send({
      orderId: created._id, rating: 5, comment: '   '
    })).status).toBe(400);
    const first = await request(app).post('/api/v1/reviews').set(auth(customerAToken)).send({
      orderId: created._id, rating: 5, comment: 'Great fit and stitching.'
    });
    expect(first.status).toBe(201);
    expect(first.body.data.review).toMatchObject({
      orderId: String(created._id),
      customerId: String(customerA._id),
      customerName: 'Customer A',
      tailorId: String(approvedProfile._id),
      rating: 5,
      comment: 'Great fit and stitching.'
    });
    expect(await Review.countDocuments({ order: created._id })).toBe(1);
    const publicReviews = await request(app).get(`/api/v1/reviews/sakhi/${approvedProfile._id}`);
    expect(publicReviews.status).toBe(200);
    expect(publicReviews.body.data).toHaveLength(1);
    expect(publicReviews.body.data[0].id).toBe(first.body.data.review.id);
    expect((await request(app).get('/api/v1/reviews/admin').set(auth(customerAToken))).status).toBe(403);
    expect((await request(app).get('/api/v1/reviews/admin').set(auth(adminToken))).body.data).toHaveLength(1);
    expect((await request(app).delete(`/api/v1/reviews/${first.body.data.review.id}`).set(auth(customerAToken))).status).toBe(403);
    const profile = await SakhiProfile.findById(approvedProfile._id);
    expect(profile!.ratingCount).toBe(1);
    expect(profile!.rating).toBe(5);
    expect((await request(app).post('/api/v1/reviews').set(auth(customerAToken)).send({
      orderId: created._id, rating: 4, comment: 'Duplicate review.'
    })).status).toBe(409);

    expect((await request(app).delete(`/api/v1/reviews/${first.body.data.review.id}`).set(auth(adminToken))).status).toBe(200);
    expect(await Review.countDocuments({ order: created._id })).toBe(0);
    const afterRemoval = await SakhiProfile.findById(approvedProfile._id);
    expect(afterRemoval!.ratingCount).toBe(0);
    expect(afterRemoval!.rating).toBe(0);
  });

  test('cash receipt requires an authorized Sakhi and a handed-over order', async () => {
    const created = await createOrder();
    expect((await request(app).patch(`/api/v1/orders/${created._id}/cash-payment`)).status).toBe(401);
    expect((await request(app).patch(`/api/v1/orders/${created._id}/cash-payment`).set(auth(customerAToken))).status).toBe(403);
    expect((await request(app).patch(`/api/v1/orders/${created._id}/cash-payment`).set(auth(anotherSakhiToken))).status).toBe(409);
    expect((await request(app).patch(`/api/v1/orders/${created._id}/cash-payment`).set(auth(sakhiToken))).status).toBe(409);
    expect((await Order.findById(created._id))!.paymentStatus).toBe('cash_pending');

    await request(app).patch(`/api/v1/orders/${created._id}/accept`).set(auth(sakhiToken));
    for (const status of ['fabric_received', 'cutting_started', 'stitching', 'quality_check', 'ready', 'delivered']) {
      const response = await request(app)
        .patch(`/api/v1/orders/${created._id}/status`)
        .set(auth(sakhiToken))
        .send({ status });
      expect(response.status).toBe(200);
    }

    const confirmation = await request(app)
      .patch(`/api/v1/orders/${created._id}/cash-payment`)
      .set(auth(sakhiToken));
    expect(confirmation.status).toBe(200);
    expect(confirmation.body.data).toMatchObject({
      status: 'delivered',
      paymentStatus: 'cash_received'
    });
    const savedOrder = await Order.findById(created._id);
    expect(savedOrder!.cashReceivedAt).toBeInstanceOf(Date);
    expect(String(savedOrder!.cashReceivedBy)).toBe(String(sakhi._id));
    expect(savedOrder!.cashReceivedAmount).toBe(savedOrder!.totalAmount);
    expect(await Payment.countDocuments({ orderId: String(created._id) })).toBe(1);
    const history = await request(app)
      .get(`/api/v1/payments/order/${created._id}`)
      .set(auth(customerAToken));
    expect(history.status).toBe(200);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0]).toMatchObject({
      orderId: String(created._id),
      amount: savedOrder!.totalAmount,
      paymentMethod: 'cod',
      paymentStatus: 'cash_received'
    });
    expect((await request(app)
      .get(`/api/v1/payments/order/${created._id}`)
      .set(auth(customerBToken))).status).toBe(404);
    expect((await request(app).patch(`/api/v1/orders/${created._id}/cash-payment`).set(auth(sakhiToken))).status).toBe(409);
    expect(await Payment.countDocuments({ orderId: String(created._id) })).toBe(1);

    const advanceOrder = await createOrder();
    const advanceSaved = await Order.findByIdAndUpdate(advanceOrder._id, {
      $set: { status: 'delivered', paymentMethod: 'partial_advance', paymentStatus: 'advance_paid', advancePaid: 200 }
    }, { new: true });
    const advanceCashResults = await Promise.all([
      request(app).patch(`/api/v1/orders/${advanceOrder._id}/cash-payment`).set(auth(sakhiToken)),
      request(app).patch(`/api/v1/orders/${advanceOrder._id}/cash-payment`).set(auth(sakhiToken))
    ]);
    expect(advanceCashResults.map(response => response.status).sort()).toEqual([200, 409]);
    expect((await Order.findById(advanceOrder._id))!.cashReceivedAmount)
      .toBe(Math.max(0, Math.round((advanceSaved!.totalAmount - advanceSaved!.advancePaid) * 100) / 100));
    expect(await Payment.countDocuments({ orderId: String(advanceOrder._id) })).toBe(1);
    expect((await Payment.findOne({ orderId: String(advanceOrder._id) }))!.amount)
      .toBe(Math.max(0, Math.round((advanceSaved!.totalAmount - advanceSaved!.advancePaid) * 100) / 100));
  });

  test('online payment does not report success when Razorpay is disabled', async () => {
    const previousEnabled = process.env.RAZORPAY_ENABLED;
    process.env.RAZORPAY_ENABLED = 'false';
    try {
      const created = await createOrder();
      expect((await request(app).post('/api/v1/payments/razorpay/orders').send({ orderId: created._id })).status).toBe(401);
      const response = await request(app)
        .post('/api/v1/payments/razorpay/orders')
        .set(auth(customerAToken))
        .set('Idempotency-Key', 'payment-key-12345678')
        .send({ orderId: created._id, paymentMethod: 'upi' });
      expect(response.status).toBe(503);
      expect((await Order.findById(created._id))!.paymentStatus).toBe('cash_pending');
    } finally {
      if (previousEnabled === undefined) delete process.env.RAZORPAY_ENABLED;
      else process.env.RAZORPAY_ENABLED = previousEnabled;
    }
  });

  test('password change verifies the current secret, rotates the session, and revokes older sessions', async () => {
    const currentPassword = 'Current-Password-123';
    const newPassword = 'Replacement-Password-456';
    const user = await User.create({
      name: 'Password Change Customer',
      email: 'password-change@test.local',
      phone: '+910000000099',
      role: 'customer',
      passwordHash: await hashPassword(currentPassword),
      isActive: true
    });
    const login = await request(app).post('/api/v1/auth/login').send({
      emailOrPhone: user.email,
      password: currentPassword
    });
    expect(login.status).toBe(200);
    const oldToken = login.body.accessToken as string;
    const oldCookie = String(login.headers['set-cookie']).split(';')[0];

    const wrongPassword = await request(app)
      .post('/api/v1/auth/password/change')
      .set(auth(oldToken))
      .send({ currentPassword: 'Not-the-current-password', newPassword });
    expect(wrongPassword.status).toBe(400);
    expect(await verifyPassword(currentPassword, (await User.findById(user._id).select('+passwordHash'))!.passwordHash!)).toBe(true);

    const changed = await request(app)
      .post('/api/v1/auth/password/change')
      .set(auth(oldToken))
      .send({ currentPassword, newPassword });
    expect(changed.status).toBe(200);
    expect(changed.body).not.toHaveProperty('passwordHash');
    expect((await request(app).get('/api/v1/auth/me').set(auth(oldToken))).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set(auth(changed.body.accessToken))).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', oldCookie)).status).toBe(401);

    const changedUser = await User.findById(user._id).select('+passwordHash');
    expect(await verifyPassword(newPassword, changedUser!.passwordHash!)).toBe(true);
    expect(await verifyPassword(currentPassword, changedUser!.passwordHash!)).toBe(false);
  });

  test('9 blocked token and tokenVersion; refresh reuse tested if configured', async () => {
    expect((await request(app).get('/api/v1/auth/me').set(auth(customerBToken))).status).toBe(200);
    await User.findByIdAndUpdate(customerB._id, { $set: { isBlocked: true } });
    expect((await request(app).get('/api/v1/auth/me').set(auth(customerBToken))).status).toBe(401);
    await User.findByIdAndUpdate(customerB._id, { $set: { isBlocked: false, tokenVersion: 1 } });
    expect((await request(app).get('/api/v1/auth/me').set(auth(customerBToken))).status).toBe(401);
  });

  test('authenticated profile avatar uploads persist and reject invalid input', async () => {
    const avatar = `data:image/jpeg;base64,${Buffer.alloc(12 * 1024, 1).toString('base64')}`;
    const uploaded = await request(app)
      .patch('/api/v1/auth/profile/avatar')
      .set(auth(customerAToken))
      .send({ avatar });

    expect(uploaded.status).toBe(200);
    expect(uploaded.body.data.avatar).toBe(avatar);
    expect((await User.findById(customerA._id))!.avatar).toBe(avatar);

    const unauthorized = await request(app).patch('/api/v1/auth/profile/avatar').send({ avatar });
    expect(unauthorized.status).toBe(401);

    const invalid = await request(app)
      .patch('/api/v1/auth/profile/avatar')
      .set(auth(customerAToken))
      .send({ avatar: 'data:image/jpeg;base64,not-valid!' });
    expect(invalid.status).toBe(400);
  });

  test('approved tailor design routes use MongoDB profiles and persist designs', async () => {
    const designInput = {
      title: 'Everyday blouse',
      categoryName: 'Blouse Stitching',
      image: 'data:image/jpeg;base64,YQ==',
      price: 450,
      estDays: 4,
      description: 'Custom fitted blouse'
    };

    const unauthorized = await request(app)
      .post(`/api/v1/tailors/${approvedProfile._id}/designs`)
      .send(designInput);
    expect(unauthorized.status).toBe(401);

    const created = await request(app)
      .post(`/api/v1/tailors/${approvedProfile._id}/designs`)
      .set(auth(sakhiToken))
      .send(designInput);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      tailorId: String(approvedProfile._id),
      tailorName: 'Approved Sakhi',
      title: designInput.title,
      price: designInput.price,
      isAvailable: true
    });

    const byTailor = await request(app).get(`/api/v1/tailors/${approvedProfile._id}/designs`);
    expect(byTailor.status).toBe(200);
    expect(byTailor.body.data).toEqual([created.body.data]);

    const publicCatalog = await request(app).get('/api/v1/tailors/designs');
    expect(publicCatalog.status).toBe(200);
    expect(publicCatalog.body.data).toEqual([created.body.data]);

    const removed = await request(app)
      .delete(`/api/v1/tailors/${approvedProfile._id}/designs/${created.body.data.id}`)
      .set(auth(sakhiToken));
    expect(removed.status).toBe(200);
    expect(await mongoose.connection.collection('designs').countDocuments({ id: created.body.data.id })).toBe(0);
  });

  test('nearby tailor search uses approved MongoDB profiles with location filtering', async () => {
    const response = await request(app)
      .get('/api/v1/tailors/nearby')
      .query({ state: 'UP', district: 'D', village: 'A' });

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);
    expect(response.body.data[0].tailor).toMatchObject({
      id: String(approvedProfile._id),
      name: 'Approved Sakhi',
      isVerified: true
    });
    expect(response.body.data[0].tailor).not.toHaveProperty('userId');
    expect(response.body.data[0].tailor).not.toHaveProperty('phone');
    expect(response.body.data[0].tailor).not.toHaveProperty('email');
    expect(response.body.data[0].tailor).not.toHaveProperty('addressApprox');
    expect(response.body.data[0].tier).toBe('same_village');
    expect(response.body.data[1].tier).toBe('nearby_area');
  });

  test('production refresh cookies support the cross-origin frontend', async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const response = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({ identifier: admin.email, password: 'Admin-Strong-Password-123' });

      expect(response.status).toBe(200);
      const cookie = (response.headers['set-cookie'] as unknown as string[])[0];
      expect(cookie).toMatch(/;\s*SameSite=None/i);
      expect(cookie).toMatch(/;\s*Secure/i);
      expect(cookie).toMatch(/;\s*HttpOnly/i);
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  test('10 OTP enumeration, wrong/attempt/expiry/single-use/new-user/admin behavior', async () => {
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => {
      sent.set(phone, code);
    });
    const known = await request(app).post('/api/v1/auth/request-otp').send({ phone: customerA.phone, purpose: 'login' });
    const unknown = await request(app).post('/api/v1/auth/request-otp').send({ phone: '+919999900099', purpose: 'login' });
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(known.body.message).toBe(unknown.body.message);
    expect(known.body).not.toHaveProperty('devCode');

    const wrongReq = await request(app).post('/api/v1/auth/request-otp').send({ phone: '+919999900098', purpose: 'login' });
    expect(wrongReq.status).toBe(202);
    const wrongCode = sent.get('+919999900098')!;
    for (let i = 0; i < 5; i++) {
      const wrong = await request(app).post('/api/v1/auth/verify-otp').send({
        requestId: wrongReq.body.requestId, phone: '+919999900098', code: String((Number(wrongCode) + i + 1) % 1000000).padStart(6, '0'), role: 'customer'
      });
      expect(wrong.status).toBe(400);
      expect(wrong.body.code).toBe('INVALID_OTP');
    }
    const correctAfterAttempts = await request(app).post('/api/v1/auth/verify-otp').send({
      requestId: wrongReq.body.requestId, phone: '+919999900098', code: wrongCode, role: 'customer', name: 'Test User'
    });
    expect(correctAfterAttempts.status).toBe(400);

    const expiredReq = await request(app).post('/api/v1/auth/request-otp').send({ phone: '+919999900097', purpose: 'login' });
    await OtpRequest.updateOne({ _id: expiredReq.body.requestId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await request(app).post('/api/v1/auth/verify-otp').send({
      requestId: expiredReq.body.requestId, phone: '+919999900097', code: sent.get('+919999900097'), role: 'customer', name: 'Test User'
    })).status).toBe(400);

    const singleReq = await request(app).post('/api/v1/auth/request-otp').send({ phone: customerA.phone, purpose: 'login' });
    const singleCode = sent.get(customerA.phone)!;
    expect((await request(app).post('/api/v1/auth/verify-otp').send({
      requestId: singleReq.body.requestId, phone: customerA.phone, code: singleCode, role: 'customer'
    })).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/verify-otp').send({
      requestId: singleReq.body.requestId, phone: customerA.phone, code: singleCode, role: 'customer'
    })).status).toBe(400);

    const newPhone = '+919999900096';
    const newReq = await request(app).post('/api/v1/auth/request-otp').send({ phone: newPhone, purpose: 'login' });
    const nameRequired = await request(app).post('/api/v1/auth/verify-otp').send({
      requestId: newReq.body.requestId, phone: newPhone, code: sent.get(newPhone), role: 'customer'
    });
    expect(nameRequired.status).toBe(400);
    expect(nameRequired.body.code).toBe('NAME_REQUIRED');
    expect((await OtpRequest.findById(newReq.body.requestId))!.usedAt).toBeNull();
    expect((await request(app).post('/api/v1/auth/verify-otp').send({
      requestId: newReq.body.requestId, phone: newPhone, code: sent.get(newPhone), role: 'customer', name: 'New Customer'
    })).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/verify-otp').send({
      requestId: newReq.body.requestId, phone: newPhone, code: sent.get(newPhone), role: 'admin'
    })).status).toBe(400);

    const before = sendSpy.mock.calls.length;
    await request(app).post('/api/v1/auth/request-otp').send({ phone: admin.phone, purpose: 'login' });
    expect(sendSpy.mock.calls.length).toBe(before);
    sendSpy.mockRestore();
  }, 15000);

  test('password reset uses phone OTP, updates the password, clears lockout and revokes sessions', async () => {
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => {
      sent.set(phone, code);
    });
    const phone = '+919999800010';
    const originalPassword = 'Old-Password-Valid-111';
    const newPassword = 'New-Password-Strong-222';
    try {
      const user = await User.create({
        name: 'Recovery Customer',
        phone,
        role: 'customer',
        isActive: true,
        passwordHash: await hashPassword(originalPassword)
      });
      const login = await request(app).post('/api/v1/auth/login').send({
        emailOrPhone: phone,
        password: originalPassword
      });
      expect(login.status).toBe(200);
      await User.findByIdAndUpdate(user._id, {
        $set: { failedLoginAttempts: 5, lockUntil: new Date(Date.now() + 60_000) }
      });

      const known = await request(app).post('/api/v1/auth/password-reset/request').send({ phone: phone.slice(3) });
      const unknown = await request(app).post('/api/v1/auth/password-reset/request').send({ phone: '+919999800011' });
      expect(known.status).toBe(202);
      expect(unknown.status).toBe(202);
      expect(known.body.message).toBe(unknown.body.message);
      expect(known.body.requestId).toMatch(/^[a-f0-9]{24}$/i);
      expect(known.body).not.toHaveProperty('devCode');
      expect(unknown.body).not.toHaveProperty('devCode');
      expect(sent.has('+919999800010')).toBe(true);
      expect(sent.has('+919999800011')).toBe(false);

      const otp = sent.get(phone)!;
      const wrongCode = String((Number(otp) + 1) % 1_000_000).padStart(6, '0');
      const wrong = await request(app).post('/api/v1/auth/password-reset/confirm').send({
        requestId: known.body.requestId,
        phone,
        code: wrongCode,
        newPassword
      });
      expect(wrong.status).toBe(400);

      const simultaneousResets = await Promise.all([
        request(app).post('/api/v1/auth/password-reset/confirm').send({
          requestId: known.body.requestId,
          phone,
          code: otp,
          newPassword
        }),
        request(app).post('/api/v1/auth/password-reset/confirm').send({
          requestId: known.body.requestId,
          phone,
          code: otp,
          newPassword
        })
      ]);
      expect(simultaneousResets.map(response => response.status).sort()).toEqual([200, 400]);
      expect(await request(app).get('/api/v1/auth/me').set(auth(login.body.accessToken)).then(result => result.status)).toBe(401);
      expect(await RefreshToken.countDocuments({ user: user._id, revokedAt: null })).toBe(0);
      expect(await RefreshToken.countDocuments({ user: user._id, revokedAt: { $ne: null } })).toBe(1);

      const stored = await User.findById(user._id).select('+passwordHash +failedLoginAttempts +lockUntil +tokenVersion');
      expect(await verifyPassword(newPassword, stored!.passwordHash!)).toBe(true);
      expect(await verifyPassword(originalPassword, stored!.passwordHash!)).toBe(false);
      expect(stored!.failedLoginAttempts).toBe(0);
      expect(stored!.lockUntil).toBeUndefined();
      expect(stored!.tokenVersion).toBe(1);

      const reused = await request(app).post('/api/v1/auth/password-reset/confirm').send({
        requestId: known.body.requestId,
        phone,
        code: otp,
        newPassword: originalPassword
      });
      expect(reused.status).toBe(400);
      expect((await request(app).post('/api/v1/auth/login').send({ emailOrPhone: phone, password: newPassword })).status).toBe(200);
    } finally {
      sendSpy.mockRestore();
    }
  }, 30000);

  test('password reset requires its own live OTP, enforces password strength and rate limits', async () => {
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => {
      sent.set(phone, code);
    });
    const phone = '+919999800012';
    const originalPassword = 'Old-Password-Valid-333';
    const newPassword = 'New-Password-Strong-444';
    const oldNodeEnv = process.env.NODE_ENV;
    const oldOtpProvider = process.env.OTP_PROVIDER;
    try {
      const user = await User.create({
        name: 'Second Recovery Customer',
        phone,
        role: 'customer',
        isActive: true,
        passwordHash: await hashPassword(originalPassword)
      });

      const loginOtp = await request(app).post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' });
      const wrongPurpose = await request(app).post('/api/v1/auth/password-reset/confirm').send({
        requestId: loginOtp.body.requestId,
        phone,
        code: sent.get(phone),
        newPassword
      });
      expect(wrongPurpose.status).toBe(400);
      expect((await OtpRequest.findById(loginOtp.body.requestId))!.usedAt ?? null).toBeNull();

      let resetRequest;
      for (let attempt = 0; attempt < 3; attempt++) {
        resetRequest = await request(app).post('/api/v1/auth/password-reset/request').send({ phone });
        expect(resetRequest.status).toBe(202);
      }
      const limited = await request(app).post('/api/v1/auth/password-reset/request').send({ phone });
      expect(limited.status).toBe(429);

      const otp = sent.get(phone)!;
      const shortPassword = await request(app).post('/api/v1/auth/password-reset/confirm').send({
        requestId: resetRequest!.body.requestId,
        phone,
        code: otp,
        newPassword: 'weak'
      });
      expect(shortPassword.status).toBe(400);
      await OtpRequest.updateOne(
        { _id: resetRequest!.body.requestId },
        { $set: { expiresAt: new Date(Date.now() - 1_000) } }
      );
      const expired = await request(app).post('/api/v1/auth/password-reset/confirm').send({
        requestId: resetRequest!.body.requestId,
        phone,
        code: otp,
        newPassword
      });
      expect(expired.status).toBe(400);
      expect(await verifyPassword(originalPassword, (await User.findById(user._id).select('+passwordHash'))!.passwordHash!)).toBe(true);

      process.env.NODE_ENV = 'production';
      process.env.OTP_PROVIDER = 'console';
      const unavailable = await request(app).post('/api/v1/auth/password-reset/request').send({ phone });
      const unavailableUnknown = await request(app).post('/api/v1/auth/password-reset/request').send({ phone: '+919999800013' });
      expect(unavailable.status).toBe(503);
      expect(unavailable.body.code).toBe('OTP_DELIVERY_UNAVAILABLE');
      expect(unavailableUnknown.status).toBe(503);
      expect(unavailableUnknown.body.message).toBe(unavailable.body.message);
    } finally {
      process.env.NODE_ENV = oldNodeEnv;
      process.env.OTP_PROVIDER = oldOtpProvider;
      sendSpy.mockRestore();
    }
  }, 30000);

  test('11 OTP rate limits', async () => {
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async () => {});
    const phone = '+919999900095';
    for (let i = 0; i < 3; i++) {
      expect((await request(app).post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' })).status).toBe(202);
    }
    expect((await request(app).post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' })).status).toBe(429);

    for (let i = 0; i < 10; i++) {
      await request(app).post('/api/v1/auth/request-otp').send({ phone: `+91999990${String(i).padStart(4, '0')}`, purpose: 'login' });
    }
    expect((await request(app).post('/api/v1/auth/request-otp').send({ phone: '+919999909999', purpose: 'login' })).status).toBe(429);
    sendSpy.mockRestore();
  });

  test('12 admin login lockout and enumeration', async () => {
    const wrong = await request(app).post('/api/v1/auth/admin/login').send({ identifier: admin.email, password: 'wrong-password-123' });
    expect(wrong.status).toBe(401);
    for (let i = 0; i < 4; i++) {
      await request(app).post('/api/v1/auth/admin/login').send({ identifier: admin.email, password: 'wrong-password-123' });
    }
    const locked = await request(app).post('/api/v1/auth/admin/login').send({ identifier: admin.email, password: 'Admin-Strong-Password-123' });
    expect(locked.status).toBe(429);
    const unknown = await request(app).post('/api/v1/auth/admin/login').send({ identifier: 'unknown@test.local', password: 'wrong-password-123' });
    expect(unknown.status).toBe(wrong.status);
    expect(unknown.body.message).toBe(wrong.body.message);
  }, 15000);

  test('13 refresh rotation, reuse, logout and logout-all', async () => {
    await OtpRequest.deleteMany({});
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => { sent.set(phone, code); });
    const phone = '+919999900094';
    const otpReq = await request(app).post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' });
    await request(app).post('/api/v1/auth/verify-otp').send({
      requestId: otpReq.body.requestId, phone, code: sent.get(phone), role: 'customer', name: 'Refresh Customer'
    });
    const agent = request.agent(app);
    const refreshPhone = '+919999900093';
    const otpReqAgent = await agent.post('/api/v1/auth/request-otp').send({ phone: refreshPhone, purpose: 'login' });
    const verified = await agent.post('/api/v1/auth/verify-otp').send({
      requestId: otpReqAgent.body.requestId, phone: '+919999900093', code: sent.get('+919999900093'), role: 'customer', name: 'Cookie Customer'
    });
    expect(verified.status).toBe(200);
    const oldCookie = ((verified.headers['set-cookie'] as unknown) as string[])[0].split(';')[0];
    const oldValue = oldCookie.slice(oldCookie.indexOf('=') + 1);

    const firstRefresh = await agent.post('/api/v1/auth/refresh');
    expect(firstRefresh.status).toBe(200);
    const newCookie = ((firstRefresh.headers['set-cookie'] as unknown) as string[])[0].split(';')[0];
    const newValue = newCookie.slice(newCookie.indexOf('=') + 1);
    expect(newValue).not.toBe(oldValue);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', oldCookie)).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', newCookie)).status).toBe(200);
    sendSpy.mockRestore();

    const rawRefreshes = await mongoose.connection.collection('refreshtokens').find().toArray();
    expect(rawRefreshes.every(record => record.tokenHash !== undefined)).toBe(true);
    expect(rawRefreshes.some(record => record.tokenHash === oldValue || record.tokenHash === newValue)).toBe(false);
  });

  test('14 concurrency and status matrix', async () => {
    const statuses = [
      'requested', 'assigned', 'accepted', 'fabric_received', 'cutting_started',
      'stitching', 'quality_check', 'ready', 'delivered', 'completed', 'cancelled'
    ];
    const roles = ['customer', 'sakhi', 'admin'] as const;
    const tokens = { customer: customerAToken, sakhi: sakhiToken, admin: adminToken };
    const allowed: Record<string, Partial<Record<string, string[]>>> = {
      requested: { assigned: ['admin'], cancelled: ['customer', 'admin'] },
      assigned: { accepted: ['sakhi'], requested: ['sakhi'], cancelled: ['customer', 'admin'] },
      accepted: { fabric_received: ['sakhi', 'admin'] },
      fabric_received: { cutting_started: ['sakhi', 'admin'] },
      cutting_started: { stitching: ['sakhi', 'admin'] },
      stitching: { quality_check: ['sakhi', 'admin'] },
      quality_check: { ready: ['sakhi', 'admin'] },
      ready: { delivered: ['sakhi', 'admin'] },
      delivered: { completed: ['customer', 'admin'] },
      completed: {},
      cancelled: {}
    };

    for (const from of statuses) {
      for (const role of roles) {
        for (const target of statuses) {
          const created = await createOrder();
          await Order.findByIdAndUpdate(created._id, { $set: { status: from, sakhi: approvedProfile._id } });
          const response = await request(app)
            .patch(`/api/v1/orders/${created._id}/status`)
            .set(auth(tokens[role]))
            .send({ status: target });
          const expected = target === 'assigned'
            ? 400
            : allowed[from]?.[target]?.includes(role) ? 200 : 409;
          expect(response.status).toBe(expected);
          if (target === 'assigned') expect(response.body.code).toBe('ASSIGNMENT_REQUIRED');
        }
      }
    }

    const assigned = await createOrder();
    await assign(assigned._id, String(approvedProfile._id));
    const concurrent = await Promise.all([
      request(app).patch(`/api/v1/orders/${assigned._id}/status`).set(auth(sakhiToken)).send({ status: 'accepted' }),
      request(app).patch(`/api/v1/orders/${assigned._id}/status`).set(auth(adminToken)).send({ status: 'cancelled' })
    ]);
    expect(concurrent.map(response => response.status).sort()).toEqual([200, 409]);

    const reviewed = await createOrder();
    await assign(reviewed._id, String(approvedProfile._id));
    await Order.findByIdAndUpdate(reviewed._id, { $set: { status: 'completed' } });
    const reviews = await Promise.all([
      request(app).post('/api/v1/reviews').set(auth(customerAToken)).send({ orderId: reviewed._id, rating: 5, comment: 'Good fit.' }),
      request(app).post('/api/v1/reviews').set(auth(customerAToken)).send({ orderId: reviewed._id, rating: 5, comment: 'Good fit.' })
    ]);
    expect(reviews.map(response => response.status).sort()).toEqual([201, 409]);
  }, 120000);

  test('15 admin route role and id matrix', async () => {
    const routes = [
      { method: 'get', path: '/api/v1/sakhis' },
      { method: 'patch', path: `/api/v1/sakhis/${approvedProfile._id}/approval`, body: { isApproved: true } },
      { method: 'patch', path: `/api/v1/sakhis/${approvedProfile._id}/block`, body: { isBlocked: false } }
    ];
    for (const route of routes) {
      const noToken = await (request(app) as any)[route.method](route.path).send(route.body);
      expect(noToken.status).toBe(401);
      expect((await (request(app) as any)[route.method](route.path).set(auth(customerAToken)).send(route.body)).status).toBe(403);
      expect((await (request(app) as any)[route.method](route.path).set(auth(sakhiToken)).send(route.body)).status).toBe(403);
      expect((await (request(app) as any)[route.method](route.path).set(auth(adminToken)).send(route.body)).status).toBe(200);
    }

    for (const path of [
      `/api/v1/sakhis/not-an-id/approval`,
      `/api/v1/sakhis/not-an-id/block`
    ]) {
      expect((await request(app).patch(path).set(auth(adminToken)).send({ isApproved: true })).status).toBe(400);
    }
    for (const path of [
      `/api/v1/sakhis/111111111111111111111111/approval`,
      `/api/v1/sakhis/111111111111111111111111/block`
    ]) {
      const body = path.endsWith('/block') ? { isBlocked: false } : { isApproved: true };
      expect((await request(app).patch(path).set(auth(adminToken)).send(body)).status).toBe(404);
    }
  });

  test('A1 verify-otp sets refresh cookie and refresh rotates it', async () => {
    await OtpRequest.deleteMany({});
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => { sent.set(phone, code); });
    const agent = request.agent(app);
    const phone = '+919999901001';
    const otp = await agent.post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' });
    expect(otp.status).toBe(202);
    const verified = await agent.post('/api/v1/auth/verify-otp').send({ requestId: otp.body.requestId, phone, code: sent.get(phone), role: 'customer', name: 'Refresh A1' });
    expect(verified.status).toBe(200);
    const oldCookie = (verified.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    expect(oldCookie).toMatch(/^refreshToken=/);
    const refreshed = await agent.post('/api/v1/auth/refresh');
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.accessToken).toBeTruthy();
    const newCookie = (refreshed.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    expect(newCookie).not.toBe(oldCookie);
    sendSpy.mockRestore();
  });

  test('A2 replay of old refresh cookie during grace is accepted', async () => {
    await OtpRequest.deleteMany({});
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => { sent.set(phone, code); });
    const agent = request.agent(app);
    const phone = '+919999901002';
    const otp = await agent.post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' });
    const verified = await agent.post('/api/v1/auth/verify-otp').send({ requestId: otp.body.requestId, phone, code: sent.get(phone), role: 'customer', name: 'Refresh A2' });
    const oldCookie = (verified.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const refreshed = await agent.post('/api/v1/auth/refresh');
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', oldCookie)).status).toBe(200);
    expect(refreshed.status).toBe(200);
    sendSpy.mockRestore();
  });

  test('A3 refresh collection stores only hashes', async () => {
    await OtpRequest.deleteMany({});
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => { sent.set(phone, code); });
    const agent = request.agent(app);
    const phone = '+919999901003';
    const otp = await agent.post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' });
    const verified = await agent.post('/api/v1/auth/verify-otp').send({ requestId: otp.body.requestId, phone, code: sent.get(phone), role: 'customer', name: 'Refresh A3' });
    const cookie = (verified.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const raw = cookie.slice(cookie.indexOf('=') + 1);
    const records = await mongoose.connection.collection('refreshtokens').find().toArray();
    expect(JSON.stringify(records)).not.toContain(raw);
    expect(records.every(record => typeof record.tokenHash === 'string')).toBe(true);
    sendSpy.mockRestore();
  });

  test('A4 logout revokes refresh token and clears cookie', async () => {
    await OtpRequest.deleteMany({});
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => { sent.set(phone, code); });
    const agent = request.agent(app);
    const phone = '+919999901004';
    const otp = await agent.post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' });
    await agent.post('/api/v1/auth/verify-otp').send({ requestId: otp.body.requestId, phone, code: sent.get(phone), role: 'customer', name: 'Refresh A4' });
    const loggedOut = await agent.post('/api/v1/auth/logout');
    expect(loggedOut.status).toBe(200);
    expect(String(loggedOut.headers['set-cookie'])).toContain('refreshToken=');
    expect((await agent.post('/api/v1/auth/refresh')).status).toBe(401);
    sendSpy.mockRestore();
  });

  test('A5 logout-all revokes old access and all refresh cookies', async () => {
    await OtpRequest.deleteMany({});
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => { sent.set(phone, code); });
    const agents = [request.agent(app), request.agent(app)];
    const results = [];
    for (const agent of agents) {
      const otp = await agent.post('/api/v1/auth/request-otp').send({ phone: '+919999901005', purpose: 'login' });
      results.push(await agent.post('/api/v1/auth/verify-otp').send({ requestId: otp.body.requestId, phone: '+919999901005', code: sent.get('+919999901005'), role: 'customer', name: 'Refresh A5' }));
    }
    expect(results.map(r => r.status)).toEqual([200, 200]);
    const oldAccess = results[0].body.accessToken;
    expect((await request(app).post('/api/v1/auth/logout-all').set(auth(oldAccess))).status).toBe(200);
    expect((await request(app).get('/api/v1/auth/me').set(auth(oldAccess))).status).toBe(401);
    for (const agent of agents) expect((await agent.post('/api/v1/auth/refresh')).status).toBe(401);
    sendSpy.mockRestore();
  });

  test('A6 blocked customer and Sakhi refresh is rejected', async () => {
    await OtpRequest.deleteMany({});
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => { sent.set(phone, code); });
    for (const [phone, role, name] of [['+919999901006', 'customer', 'Blocked Customer'], ['+919999901007', 'sakhi', 'Blocked Sakhi']] as const) {
      const agent = request.agent(app);
      const otp = await agent.post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' });
      const verified = await agent.post('/api/v1/auth/verify-otp').send({ requestId: otp.body.requestId, phone, code: sent.get(phone), role, name });
      expect(verified.status).toBe(200);
      await User.updateOne({ phone }, { $set: { isBlocked: true } });
      expect((await agent.post('/api/v1/auth/refresh')).status).toBe(401);
    }
    sendSpy.mockRestore();
  });

  test('B7 real per-phone OTP limit and IP isolation', async () => {
    await OtpRequest.deleteMany({});
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async () => {});
    const phone = '+919999901008';
    for (let i = 0; i < 3; i++) expect((await request(app).post('/api/v1/auth/request-otp').set('x-sakhi-real-rate-limit', '1').send({ phone, purpose: 'login' })).status).toBe(202);
    expect((await request(app).post('/api/v1/auth/request-otp').set('x-sakhi-real-rate-limit', '1').send({ phone, purpose: 'login' })).status).toBe(429);
    expect((await request(app).post('/api/v1/auth/request-otp').set('x-sakhi-real-rate-limit', '1').send({ phone: '+919999901009', purpose: 'login' })).status).toBe(202);
    sendSpy.mockRestore();
  });

  test('B8 real per-IP OTP limit', async () => {
    await OtpRequest.deleteMany({});
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async () => {});
    for (let i = 0; i < 10; i++) {
      expect((await request(app).post('/api/v1/auth/request-otp').set('x-sakhi-real-rate-limit', '1').send({ phone: `+919999902${String(i).padStart(3, '0')}`, purpose: 'login' })).status).toBe(202);
    }
    expect((await request(app).post('/api/v1/auth/request-otp').set('x-sakhi-real-rate-limit', '1').send({ phone: '+919999902999', purpose: 'login' })).status).toBe(429);
    sendSpy.mockRestore();
  });

  test('C9 auth flow logs contain no sensitive values', async () => {
    await OtpRequest.deleteMany({});
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => { sent.set(phone, code); });
    const captured: string[] = [];
    const writeSpy = jest.spyOn(process.stdout, 'write').mockImplementation(((chunk: any) => {
      captured.push(String(chunk));
      return true;
    }) as any);
    const agent = request.agent(app);
    const phone = '+919999901010';
    const otp = await agent.post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' });
    const verified = await agent.post('/api/v1/auth/verify-otp').send({ requestId: otp.body.requestId, phone, code: sent.get(phone), role: 'customer', name: 'Log Privacy' });
    const refreshCookie = (verified.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const refreshRaw = refreshCookie.slice(refreshCookie.indexOf('=') + 1);
    const accessToken = verified.body.accessToken;
    await agent.post('/api/v1/auth/refresh');
    await agent.post('/api/v1/auth/logout');
    await request(app).post('/api/v1/auth/admin/login').send({ identifier: admin.email, password: 'wrong-password-123' });
    await new Promise(resolve => setTimeout(resolve, 20));
    const output = captured.join('');
    expect(output).not.toContain(sent.get(phone));
    expect(output).not.toContain(accessToken);
    expect(output).not.toContain(refreshRaw);
    expect(output).not.toContain('wrong-password-123');
    expect(output).not.toContain(phone);
    expect(output).not.toContain(phone.slice(-10));
    writeSpy.mockRestore();
    sendSpy.mockRestore();
  });

  test('D10 auth responses contain no sensitive fields', async () => {
    await OtpRequest.deleteMany({});
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => { sent.set(phone, code); });
    const phone = '+919999901011';
    const agent = request.agent(app);
    const otp = await agent.post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' });
    const verified = await agent.post('/api/v1/auth/verify-otp').send({ requestId: otp.body.requestId, phone, code: sent.get(phone), role: 'customer', name: 'Response Privacy' });
    const refreshed = await agent.post('/api/v1/auth/refresh');
    const me = await agent.get('/api/v1/auth/me').set(auth(verified.body.accessToken));
    const updated = await agent.patch('/api/v1/auth/me').set(auth(verified.body.accessToken)).send({ name: 'Response Privacy Updated' });
    const adminLogin = await request(app).post('/api/v1/auth/admin/login').send({ identifier: admin.email, password: 'Admin-Strong-Password-123' });
    for (const response of [verified, refreshed, me, updated, adminLogin]) {
      for (const field of ['passwordHash', 'tokenVersion', 'failedLogins', 'failedLoginAttempts', 'lockUntil']) {
        expect(response.text).not.toContain(field);
      }
    }
    sendSpy.mockRestore();
  });

  test('refresh grace allows immediate rotated-token reuse without revoking family', async () => {
    await OtpRequest.deleteMany({});
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => { sent.set(phone, code); });
    const agent = request.agent(app);
    const phone = '+919999901012';
    const otp = await agent.post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' });
    const verified = await agent.post('/api/v1/auth/verify-otp').send({ requestId: otp.body.requestId, phone, code: sent.get(phone), role: 'customer', name: 'Grace Customer' });
    expect(verified.status).toBe(200);
    const oldCookie = (verified.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const rotated = await agent.post('/api/v1/auth/refresh');
    expect(rotated.status).toBe(200);
    const gracefulReuse = await request(app).post('/api/v1/auth/refresh').set('Cookie', oldCookie);
    expect(gracefulReuse.status).toBe(200);
    sendSpy.mockRestore();
  });

  test('refresh reuse after grace revokes family', async () => {
    await OtpRequest.deleteMany({});
    const sent = new Map<string, string>();
    const sendSpy = jest.spyOn(otpService, 'send').mockImplementation(async (phone: string, code: string) => { sent.set(phone, code); });
    const agent = request.agent(app);
    const phone = '+919999901013';
    const otp = await agent.post('/api/v1/auth/request-otp').send({ phone, purpose: 'login' });
    const verified = await agent.post('/api/v1/auth/verify-otp').send({ requestId: otp.body.requestId, phone, code: sent.get(phone), role: 'customer', name: 'Grace Expiry' });
    expect(verified.status).toBe(200);
    const oldCookie = (verified.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    expect((await agent.post('/api/v1/auth/refresh')).status).toBe(200);
    await new Promise(resolve => setTimeout(resolve, 10_100));
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', oldCookie)).status).toBe(401);
    sendSpy.mockRestore();
  }, 15000);

  test('pricing model: client cannot supply price fields', async () => {
    for (const field of ['price', 'total', 'commissionPercent', 'commissionAmount', 'sakhiAmount']) {
      const response = await request(app).post('/api/v1/orders').set(auth(customerAToken)).send({
        serviceId: String(service._id),
        sakhiId: String(approvedProfile._id),
        deliveryPincode: '226301',
        [field]: 450,
        items: [{ quantity: 1 }],
        measurements: { chest: 36.75 },
        fabricProvidedBy: 'customer',
        deadline: new Date(Date.now() + 86400000).toISOString(),
        deliveryAddress: 'Test address'
      });
      expect(response.status).toBe(400);
    }
  });

  test('order creation requires the exact DTO and valid service and Sakhi IDs', async () => {
    const payload = {
      serviceId: String(service._id),
      sakhiId: String(approvedProfile._id),
      deliveryPincode: '226301',
      items: [{ quantity: 1 }],
      measurements: { chest: 36.75 },
      fabricProvidedBy: 'customer',
      deadline: new Date(Date.now() + 86400000).toISOString(),
      deliveryAddress: 'Test address'
    };

    expect((await request(app).post('/api/v1/orders').send(payload)).status).toBe(401);
    expect((await request(app).post('/api/v1/orders').set(auth(sakhiToken)).send(payload)).status).toBe(403);
    expect((await request(app).post('/api/v1/orders').set(auth(customerAToken)).send({
      ...payload,
      deliveryAddress: undefined
    })).status).toBe(400);
    expect((await request(app).post('/api/v1/orders').set(auth(customerAToken)).send({
      ...payload,
      serviceId: 'not-an-object-id'
    })).status).toBe(400);
    expect((await request(app).post('/api/v1/orders').set(auth(customerAToken)).send({
      ...payload,
      sakhiId: 'not-an-object-id'
    })).status).toBe(400);
    expect((await request(app).post('/api/v1/orders').set(auth(customerAToken)).send({
      ...payload,
      serviceId: '111111111111111111111111'
    })).status).toBe(404);
  });

  test('Sakhi availability and weekly capacity are respected by discovery and booking', async () => {
    const original = await SakhiProfile.findById(approvedProfile._id).lean();
    expect(original).toBeTruthy();
    try {
      const unavailable = await request(app)
        .patch('/api/v1/sakhis/me')
        .set(auth(sakhiToken))
        .send({ availability: 'unavailable' });
      expect(unavailable.status).toBe(200);
      expect((await SakhiProfile.findById(approvedProfile._id))!.availability).toBe('unavailable');

      const nearby = await request(app).get('/api/v1/tailors/nearby?state=UP&district=D&village=A');
      expect(nearby.body.data.some((match: { tailor: { id: string } }) =>
        match.tailor.id === String(approvedProfile._id)
      )).toBe(false);
      const serviceSakhis = await request(app)
        .get(`/api/v1/services/${service._id}/sakhis?pincode=226301`);
      expect(serviceSakhis.body.data.some((match: { sakhiId: string }) =>
        match.sakhiId === String(approvedProfile._id)
      )).toBe(false);

      const quote = await request(app).post('/api/v1/orders/quote').set(auth(customerAToken)).send({
        sakhiId: String(approvedProfile._id),
        serviceId: String(service._id),
        pincode: '226301',
        quantity: 1
      });
      expect(quote.status).toBe(409);
      expect(quote.body.code).toBe('SAKHI_UNAVAILABLE');

      await SakhiProfile.updateOne({ _id: approvedProfile._id }, {
        $set: {
          availability: 'available',
          reservationWeekStart: new Date(Date.now() - 8 * 86400000),
          reservedCount: original!.capacityPerWeek
        }
      });
      const reopenedServiceSakhis = await request(app)
        .get(`/api/v1/services/${service._id}/sakhis?pincode=226301`);
      expect(reopenedServiceSakhis.body.data.some((match: { sakhiId: string }) =>
        match.sakhiId === String(approvedProfile._id)
      )).toBe(true);
    } finally {
      await SakhiProfile.updateOne({ _id: approvedProfile._id }, {
        $set: {
          availability: original!.availability || 'available',
          reservationWeekStart: original!.reservationWeekStart,
          reservedCount: original!.reservedCount
        }
      });
    }
  });

  test('admin customer listing and blocking use persistent accounts and revoke sessions', async () => {
    const managedCustomer = await User.create({
      name: 'Managed Customer',
      phone: '+910000000007',
      role: 'customer',
      isActive: true,
      isBlocked: false
    });
    const managedToken = issueAccessToken(String(managedCustomer._id), 'customer', 0);

    expect((await request(app).get('/api/v1/admin/users').set(auth(customerAToken))).status).toBe(403);
    const listed = await request(app).get('/api/v1/admin/users').set(auth(adminToken));
    expect(listed.status).toBe(200);
    expect(listed.body.data.some((user: { id: string }) =>
      user.id === String(managedCustomer._id)
    )).toBe(true);

    const blocked = await request(app)
      .post(`/api/v1/admin/users/${managedCustomer._id}/block`)
      .set(auth(adminToken))
      .send({ isBlocked: true });
    expect(blocked.status).toBe(200);
    expect((await User.findById(managedCustomer._id))!.isBlocked).toBe(true);
    expect((await request(app).get('/api/v1/auth/me').set(auth(managedToken))).status).toBe(401);

    const unblocked = await request(app)
      .post(`/api/v1/admin/users/${managedCustomer._id}/block`)
      .set(auth(adminToken))
      .send({ isBlocked: false });
    expect(unblocked.status).toBe(200);
    expect((await User.findById(managedCustomer._id))!.isBlocked).toBe(false);
  });

  test('order quote rejects missing Sakhi-specific service rates', async () => {
    const savedPrice = await SakhiServicePrice.findOne({
      sakhi: anotherSakhi._id,
      service: service._id
    }).lean();
    expect(savedPrice).toBeTruthy();
    await SakhiServicePrice.deleteOne({ _id: savedPrice!._id });

    expect((await request(app).post('/api/v1/orders/quote').send({
      sakhiId: String(anotherProfile._id),
      serviceId: String(service._id),
      pincode: '226301',
      quantity: 1
    })).status).toBe(401);
    const unavailable = await request(app).post('/api/v1/orders/quote').set(auth(customerAToken)).send({
      sakhiId: String(anotherProfile._id),
      serviceId: String(service._id),
      pincode: '226301',
      quantity: 1
    });
    expect(unavailable.status).toBe(400);
    expect(unavailable.body.code).toBe('PRICE_UNAVAILABLE');
    for (const field of ['price', 'total', 'commissionPercent', 'commissionAmount', 'sakhiAmount']) {
      const forbidden = await request(app).post('/api/v1/orders/quote').set(auth(customerAToken)).send({
        sakhiId: String(anotherProfile._id),
        serviceId: String(service._id),
        pincode: '226301',
        quantity: 1,
        [field]: 450
      });
      expect(forbidden.status).toBe(400);
    }
    expect((await request(app).post('/api/v1/orders/quote').set(auth(customerAToken)).send({
      sakhiId: 'not-an-object-id',
      serviceId: String(service._id),
      pincode: '226301',
      quantity: 1
    })).status).toBe(400);

    await SakhiServicePrice.create({
      sakhi: savedPrice!.sakhi,
      service: savedPrice!.service,
      price: savedPrice!.price,
      estimatedDays: savedPrice!.estimatedDays,
      isActive: savedPrice!.isActive
    });
  });

  test('order quote validates request shape and eligibility with structured errors', async () => {
    const validQuote = {
      sakhiId: String(approvedProfile._id),
      serviceId: String(service._id),
      pincode: '226301',
      quantity: 1
    };
    const ordersBefore = await Order.countDocuments();
    const profileBefore = await SakhiProfile.findById(approvedProfile._id).lean();

    expect((await request(app).post('/api/v1/orders/quote').send(validQuote)).status).toBe(401);
    expect((await request(app).post('/api/v1/orders/quote').set(auth(sakhiToken)).send(validQuote)).status).toBe(403);

    const quote = await request(app).post('/api/v1/orders/quote')
      .set(auth(customerAToken))
      .send(validQuote);
    expect(quote.status).toBe(200);
    expect(quote.body).toMatchObject({
      success: true,
      data: { unitPrice: 300, quantity: 1, total: 300 }
    });

    const invalidPayloads = [
      { payload: { ...validQuote, sakhiId: 't_sunita' }, field: 'sakhiId', message: /24-character MongoDB ObjectId/ },
      { payload: { ...validQuote, pincode: '12345' }, field: 'pincode', message: /six digits/ },
      { payload: { ...validQuote, quantity: 1.5 }, field: 'quantity', message: /whole number/ },
      { payload: { ...validQuote, quantity: 101 }, field: 'quantity', message: /must not exceed 100/ },
      {
        payload: { sakhiId: validQuote.sakhiId, pincode: validQuote.pincode, quantity: 1 },
        field: 'serviceId',
        message: /serviceId, designId/
      },
      { payload: { ...validQuote, total: 300 }, field: 'request', message: /Unrecognized key/ }
    ];
    for (const { payload, field, message } of invalidPayloads) {
      const response = await request(app).post('/api/v1/orders/quote')
        .set(auth(customerAToken))
        .send(payload);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        success: false,
        code: 'VALIDATION_ERROR'
      });
      expect(response.body.message).toEqual(expect.any(String));
      expect(response.body.details.issues.length).toBeGreaterThan(0);
      expect(response.body.details.issues[0]).toMatchObject({
        field: expect.any(String),
        code: expect.any(String),
        message: expect.any(String)
      });
      expect(response.body.details.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ field, message: expect.stringMatching(message) })
      ]));
    }

    const foreignDesign = await TailorDesign.create({
      id: 'd_foreign_quote_design',
      tailorId: String(anotherProfile._id),
      serviceId: service._id,
      tailorName: anotherSakhi.name,
      categoryId: 'custom',
      categoryName: 'Custom Design',
      title: 'Foreign design',
      image: 'https://example.com/foreign-design.jpg',
      price: 450,
      estDays: 2,
      isAvailable: true
    });
    const foreignDesignQuote = await request(app).post('/api/v1/orders/quote')
      .set(auth(customerAToken))
      .send({ ...validQuote, designId: foreignDesign.id });
    expect(foreignDesignQuote.status).toBe(400);
    expect(foreignDesignQuote.body.code).toBe('DESIGN_UNAVAILABLE');
    expect(await Order.countDocuments()).toBe(ordersBefore);
    const profileAfter = await SakhiProfile.findById(approvedProfile._id).lean();
    expect(profileAfter?.reservedCount).toBe(profileBefore?.reservedCount);
  });

  test('approved Sakhis can add, edit and deactivate only their own active service rates', async () => {
    const updated = await request(app).put('/api/v1/sakhis/me/prices')
      .set(auth(sakhiToken))
      .send({ prices: [{ serviceId: String(service._id), price: 350, isActive: true, estimatedDays: 2 }] });
    expect(updated.status).toBe(200);
    expect(updated.body.data[0]).toMatchObject({
      sakhi: String(sakhi._id),
      service: String(service._id),
      price: 350,
      isActive: true
    });

    const ownCatalog = await request(app).get(`/api/v1/sakhis/${approvedProfile._id}/services`);
    expect(ownCatalog.status).toBe(200);
    expect(ownCatalog.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ serviceId: String(service._id), price: 350 })
    ]));
    const otherCatalog = await request(app).get(`/api/v1/sakhis/${anotherProfile._id}/services`);
    expect(otherCatalog.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ serviceId: String(service._id), price: 300 })
    ]));

    const unapproved = await request(app).put('/api/v1/sakhis/me/prices')
      .set(auth(unapprovedSakhiToken))
      .send({ prices: [{ serviceId: String(service._id), price: 350, isActive: true }] });
    expect(unapproved.status).toBe(403);

    const deactivated = await request(app).put('/api/v1/sakhis/me/prices')
      .set(auth(sakhiToken))
      .send({ prices: [{ serviceId: String(service._id), price: 350, isActive: false }] });
    expect(deactivated.status).toBe(200);
    const noActiveOffer = await request(app).get(`/api/v1/sakhis/${approvedProfile._id}/services`);
    expect(noActiveOffer.body.data).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ serviceId: String(service._id) })
    ]));

    const reactivated = await request(app).put('/api/v1/sakhis/me/prices')
      .set(auth(sakhiToken))
      .send({ prices: [{ serviceId: String(service._id), price: 350, isActive: true }] });
    expect(reactivated.status).toBe(200);
    const activeAgain = await request(app).get(`/api/v1/sakhis/${approvedProfile._id}/services`);
    expect(activeAgain.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ serviceId: String(service._id), price: 350 })
    ]));

    await SakhiServicePrice.updateOne(
      { sakhi: sakhi._id, service: service._id },
      { $set: { price: 300, isActive: true } }
    );
  });

  test('admin can create, edit and deactivate service catalog entries', async () => {
    const invalidBand = await request(app).patch(`/api/v1/services/${service._id}`)
      .set(auth(adminToken))
      .send({ priceMin: 400 });
    expect(invalidBand.status).toBe(409);
    expect(invalidBand.body.code).toBe('ACTIVE_SAKHI_RATES_OUT_OF_BAND');

    const created = await request(app).post('/api/v1/services').set(auth(adminToken)).send({
      name: { en: 'Suit Stitching', hi: 'सूट सिलाई', mr: 'सूट शिवण' },
      category: 'suit',
      priceMin: 200,
      priceMax: 1200,
      estimatedDays: 4,
      isActive: true
    });
    expect(created.status).toBe(201);
    const serviceId = String(created.body.data._id);
    expect(created.body.data.isActive).toBe(true);

    const updated = await request(app).patch(`/api/v1/services/${serviceId}`).set(auth(adminToken)).send({
      priceMin: 250,
      priceMax: 1500
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ priceMin: 250, priceMax: 1500 });

    const reactivated = await request(app).patch(`/api/v1/services/${serviceId}`).set(auth(adminToken)).send({ isActive: true });
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.data.isActive).toBe(true);

    const deactivated = await request(app).delete(`/api/v1/services/${serviceId}`).set(auth(adminToken));
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.data.isActive).toBe(false);
  });

  test('design service links require an active rate owned by the design Sakhi', async () => {
    const design = await request(app).post(`/api/v1/tailors/${approvedProfile._id}/designs`)
      .set(auth(sakhiToken))
      .send({
        title: 'Jeans Design',
        categoryId: 'blouse',
        categoryName: 'Blouse',
        image: 'https://example.com/design.jpg',
        price: 450,
        estDays: 3
      });
    expect(design.status).toBe(201);

    const linked = await request(app).patch(`/api/v1/tailors/${approvedProfile._id}/designs/${design.body.data.id}/service`)
      .set(auth(sakhiToken))
      .send({ serviceId: String(service._id) });
    expect(linked.status).toBe(200);
    expect(linked.body.data.serviceId).toBe(String(service._id));

    const unownedService = await Service.create({
      name: { hi: 'कढ़ाई', en: 'Embroidery', mr: 'भरतकाम' },
      category: 'embroidery',
      priceMin: 100,
      priceMax: 2000,
      estimatedDays: 5,
      isActive: true
    });
    const invalidLink = await request(app).patch(`/api/v1/tailors/${anotherProfile._id}/designs/${design.body.data.id}/service`)
      .set(auth(anotherSakhiToken))
      .send({ serviceId: String(unownedService._id) });
    expect(invalidLink.status).toBe(400);
    expect(invalidLink.body.code).toBe('SAKHI_SERVICE_UNAVAILABLE');
  });

  test('an unlinked saved design remains bookable at its final MongoDB price without a service catalog', async () => {
    const design = await TailorDesign.create({
      id: 'd_saved_jeans_without_service',
      tailorId: String(approvedProfile._id),
      tailorName: sakhi.name,
      categoryId: 'custom',
      categoryName: 'Jeans',
      title: 'Jeans',
      image: 'https://example.com/jeans.jpg',
      price: 450,
      estDays: 1,
      isAvailable: true
    });
    await CommissionConfig.deleteMany({});
    await CommissionConfig.create({ percent: 0 });
    try {
      const quote = await request(app).post('/api/v1/orders/quote').set(auth(customerAToken)).send({
        sakhiId: String(approvedProfile._id),
        designId: design.id,
        pincode: '226301',
        quantity: 1
      });
      expect(quote.status).toBe(200);
      expect(quote.body.data).toMatchObject({
        unitPrice: 450,
        quantity: 1,
        deliveryFee: null,
        total: 450,
        estimatedDays: 1
      });
      for (const field of ['commissionPercent', 'commissionAmount', 'sakhiAmount', 'payout', 'phone', 'address']) {
        expect(quote.body.data).not.toHaveProperty(field);
      }
    } finally {
      await CommissionConfig.deleteMany({});
      await CommissionConfig.create({ percent: 0 });
    }
  });

  test('design-based quote and order use the saved Sakhi rate and design price', async () => {
    await SakhiServicePrice.updateOne(
      { sakhi: sakhi._id, service: service._id },
      { $set: { price: 500, isActive: true } }
    );
    const design = await TailorDesign.create({
      id: 'd_order_price_jeans',
      tailorId: String(approvedProfile._id),
      serviceId: service._id,
      tailorName: sakhi.name,
      categoryId: 'custom',
      categoryName: 'Custom Design',
      title: 'Jeans',
      image: 'https://example.com/jeans.jpg',
      price: 450,
      estDays: 1,
      isAvailable: true
    });
    await CommissionConfig.deleteMany({});
    await CommissionConfig.create({ percent: 0 });

    const quote = await request(app).post('/api/v1/orders/quote').set(auth(customerAToken)).send({
      sakhiId: String(approvedProfile._id),
      serviceId: String(service._id),
      designId: design.id,
      pincode: '226301',
      quantity: 2
    });
    expect(quote.status).toBe(200);
    expect(quote.body.data).toMatchObject({
      unitPrice: 450,
      quantity: 2,
      deliveryFee: null,
      total: 900,
      estimatedDays: 1
    });
    for (const field of ['commissionPercent', 'commissionAmount', 'sakhiAmount', 'payout', 'phone', 'address']) {
      expect(quote.body.data).not.toHaveProperty(field);
    }

    const response = await request(app).post('/api/v1/orders').set(auth(customerAToken)).send({
      sakhiId: String(approvedProfile._id),
      deliveryPincode: '226301',
      items: [{ quantity: 2, designId: design.id, title: design.title }],
      measurements: { method: 'fabric-drop' },
      fabricProvidedBy: 'customer',
      deadline: new Date(Date.now() + 86400000).toISOString(),
      deliveryAddress: 'Test address'
    });
    expect(response.status).toBe(201);
    const order = await Order.findById(response.body.data._id);
    expect(String(order!.service)).toBe(String(service._id));
    expect(order!.pricingSource).toBe('sakhi-design-price');
    expect(order!.unitPrice).toBe(450);
    expect(order!.items[0]).toMatchObject({ quantity: 2, unitPrice: 450 });
    expect(order!.designAdjustment).toBe(0);
    expect(order!.totalAmount).toBe(quote.body.data.total);
    expect(order!.totalAmount).toBe(900);
    expect(order!.commissionAmount).toBe(0);
    expect(order!.sakhiAmount).toBe(900);

    await CommissionConfig.deleteMany({});
    await CommissionConfig.create({ percent: 0 });
    await SakhiServicePrice.updateOne(
      { sakhi: sakhi._id, service: service._id },
      { $set: { price: 300, isActive: true } }
    );
  });

  test('pricing model: a ₹450 order with zero commission pays the Sakhi the full amount', async () => {
    await CommissionConfig.deleteMany({});
    await CommissionConfig.create({ percent: 5 });
    await SakhiServicePrice.updateOne(
      { sakhi: sakhi._id, service: service._id },
      { $set: { price: 450 } }
    );
    const response = await request(app).post('/api/v1/orders').set(auth(customerAToken)).send({
      serviceId: String(service._id),
      sakhiId: String(approvedProfile._id),
      deliveryPincode: '226301',
      items: [{ quantity: 1 }],
      measurements: { chest: 36.75 },
      fabricProvidedBy: 'customer',
      deadline: new Date(Date.now() + 86400000).toISOString(),
      deliveryAddress: 'Test address'
    });

    expect(response.status).toBe(201);
    const stored = await Order.findById(response.body.data._id);
    expect(stored!.totalAmount).toBe(450);
    expect(stored!.commissionPercent).toBe(0);
    expect(stored!.commissionAmount).toBe(0);
    expect(stored!.sakhiAmount).toBe(450);
    const attemptToChangeCommission = await request(app).put('/api/v1/services/commission')
      .set(auth(adminToken))
      .send({ percent: 1 });
    expect(attemptToChangeCommission.status).toBe(400);
    expect(attemptToChangeCommission.body.code).toBe('COMMISSION_FIXED_AT_ZERO');
    await SakhiServicePrice.updateOne(
      { sakhi: sakhi._id, service: service._id },
      { $set: { price: 300 } }
    );
    await CommissionConfig.deleteMany({});
    await CommissionConfig.create({ percent: 0 });
  });

  test('pricing model: server total and snapshot survive Sakhi price change', async () => {
    const created = await createOrder();
    const order = await Order.findById(created._id);
    expect(order!.unitPrice).toBe(300);
    expect(order!.totalAmount).toBe(600);
    await SakhiServicePrice.updateOne({ sakhi: sakhi._id, service: service._id }, { $set: { price: 350 } });
    const unchanged = await Order.findById(created._id);
    expect(unchanged!.unitPrice).toBe(300);
    expect(unchanged!.totalAmount).toBe(600);
  });

  test('pricing model: Sakhi price band and ownership', async () => {
    const out = await request(app).put('/api/v1/sakhis/me/prices').set(auth(sakhiToken)).send({
      prices: [{ serviceId: String(service._id), price: 1000, isActive: true }]
    });
    expect(out.status).toBe(400);
    expect(out.body.message).toContain('250');
    expect(out.body.message).toContain('900');

    const cross = await request(app).put('/api/v1/sakhis/me/prices').set(auth(sakhiToken)).send({
      prices: [{ serviceId: String(service._id), price: 300, isActive: true, sakhiId: String(anotherSakhi._id) }]
    });
    expect([400, 403, 404]).toContain(cross.status);
  });

  test('pricing model: public listing privacy and pincode filter', async () => {
    await SakhiProfile.updateOne({ _id: approvedProfile._id }, { $set: { servicePincodes: ['226301'], isApproved: true, reservedCount: 0 } });
    await SakhiProfile.updateOne({ _id: unapprovedProfile._id }, { $set: { servicePincodes: ['226301'], isApproved: false } });
    await User.updateOne({ _id: sakhi._id }, { $set: { isActive: true, isBlocked: false } });
    const response = await request(app).get(`/api/v1/services/${service._id}/sakhis?pincode=226301`);
    expect(response.status).toBe(200);
    expect(response.body.data.some((item: any) => String(item.sakhiId) === String(approvedProfile._id))).toBe(true);
    expect(JSON.stringify(response.body)).not.toContain(sakhi.phone);
    expect(JSON.stringify(response.body)).not.toContain(sakhi.name);
    expect((await request(app).get(`/api/v1/services/${service._id}/sakhis?pincode=abc`)).status).toBe(400);
  });

  test('pricing model: invalid Sakhi eligibility creates no order', async () => {
    const response = await request(app).post('/api/v1/orders').set(auth(customerAToken)).send({
      serviceId: String(service._id),
      sakhiId: String(unapprovedProfile._id),
      deliveryPincode: '226301',
      items: [{ quantity: 1 }],
      measurements: {},
      fabricProvidedBy: 'customer',
      deadline: new Date(Date.now() + 86400000).toISOString(),
      deliveryAddress: 'Test address'
    });
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    const invalidQuote = await request(app).post('/api/v1/orders/quote').set(auth(customerAToken)).send({
      serviceId: String(service._id),
      sakhiId: String(unapprovedProfile._id),
      pincode: '226301',
      quantity: 1
    });
    expect(invalidQuote.status).toBe(409);
    expect(invalidQuote.body.code).toBe('SAKHI_UNAVAILABLE');

    await User.updateOne({ _id: sakhi._id }, { $set: { isBlocked: true } });
    const blockedOrder = await request(app).post('/api/v1/orders').set(auth(customerAToken)).send({
      serviceId: String(service._id),
      sakhiId: String(approvedProfile._id),
      deliveryPincode: '226301',
      items: [{ quantity: 1 }],
      measurements: {},
      fabricProvidedBy: 'customer',
      deadline: new Date(Date.now() + 86400000).toISOString(),
      deliveryAddress: 'Test address'
    });
    expect(blockedOrder.status).toBe(409);
    const blockedQuote = await request(app).post('/api/v1/orders/quote').set(auth(customerAToken)).send({
      serviceId: String(service._id),
      sakhiId: String(approvedProfile._id),
      pincode: '226301',
      quantity: 1
    });
    expect(blockedQuote.status).toBe(409);
    expect(blockedQuote.body.code).toBe('SAKHI_UNAVAILABLE');
    await User.updateOne({ _id: sakhi._id }, { $set: { isBlocked: false } });

    const wrongPincodeOrder = await request(app).post('/api/v1/orders').set(auth(customerAToken)).send({
      serviceId: String(service._id),
      sakhiId: String(approvedProfile._id),
      deliveryPincode: '226302',
      items: [{ quantity: 1 }],
      measurements: {},
      fabricProvidedBy: 'customer',
      deadline: new Date(Date.now() + 86400000).toISOString(),
      deliveryAddress: 'Test address'
    });
    expect(wrongPincodeOrder.status).toBe(400);
    const wrongPincodeQuote = await request(app).post('/api/v1/orders/quote').set(auth(customerAToken)).send({
      serviceId: String(service._id),
      sakhiId: String(approvedProfile._id),
      pincode: '226302',
      quantity: 1
    });
    expect(wrongPincodeQuote.status).toBe(400);
    expect(wrongPincodeQuote.body.code).toBe('SAKHI_PINCODE_MISMATCH');
  });

  test('pricing model: last capacity slot is race-safe', async () => {
    await SakhiProfile.updateOne({ _id: approvedProfile._id }, { $set: { capacityPerWeek: 1, reservedCount: 0, reservationWeekStart: null } });
    const payload = {
      serviceId: String(service._id),
      sakhiId: String(approvedProfile._id),
      deliveryPincode: '226301',
      items: [{ quantity: 1 }],
      measurements: {},
      fabricProvidedBy: 'customer',
      deadline: new Date(Date.now() + 86400000).toISOString(),
      deliveryAddress: 'Test address'
    };
    const results = await Promise.all([
      request(app).post('/api/v1/orders').set(auth(customerAToken)).send(payload),
      request(app).post('/api/v1/orders').set(auth(customerAToken)).send(payload)
    ]);
    expect(results.map(result => result.status).sort()).toEqual([201, 409]);
    const fullCapacityQuote = await request(app).post('/api/v1/orders/quote').set(auth(customerAToken)).send({
      serviceId: String(service._id),
      sakhiId: String(approvedProfile._id),
      pincode: '226301',
      quantity: 1
    });
    expect(fullCapacityQuote.status).toBe(409);
  });
});
