import mongoose from 'mongoose';
import request from 'supertest';
import { jest } from '@jest/globals';
import { createApp } from '../app.js';
import { issueAccessToken } from '../middleware/auth.js';
import { AuditLog } from '../models/AuditLog.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { User } from '../models/User.js';
import { db } from '../data/db.js';

const app = createApp({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'http://localhost' });
const userId = new mongoose.Types.ObjectId();
const applicationId = new mongoose.Types.ObjectId();
const customer = {
  _id: userId,
  name: 'Sakhi Applicant',
  phone: '+919876543210',
  email: 'applicant@example.com',
  village: 'Mohanlalganj',
  district: 'Lucknow',
  state: 'Uttar Pradesh',
  role: 'customer',
  isActive: true,
  isBlocked: false,
  tokenVersion: 0
};
const applicationInput = {
  bio: 'Experienced blouse and suit tailor.',
  experienceYears: 5,
  startingPrice: 450,
  skills: ['Blouse stitching', 'Suit stitching']
};

function authenticateAs(role: 'customer' | 'admin' = 'customer') {
  const authenticatedUser = { ...customer, role };
  jest.spyOn(User, 'findById').mockReturnValue({
    select: () => ({ lean: async () => authenticatedUser }),
    lean: async () => authenticatedUser
  } as never);
  return `Bearer ${issueAccessToken(String(userId), role)}`;
}

describe('tailor application API', () => {
  beforeAll(() => {
    process.env.JWT_SECRET = 'tailor-app-tests-secret-at-least-32-characters';
  });

  afterEach(() => jest.restoreAllMocks());

  it('creates a pending application using applicant details from the authenticated user', async () => {
    const token = authenticateAs();
    jest.spyOn(SakhiProfile, 'findOne').mockReturnValue(Promise.resolve(null) as never);
    const createdApplication = {
      _id: applicationId,
      user: userId,
      ...applicationInput,
      applicantName: customer.name,
      applicantPhone: customer.phone,
      applicantEmail: customer.email,
      village: customer.village,
      district: customer.district,
      state: customer.state,
      applicationStatus: 'pending',
      isApproved: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      rating: 0,
      ratingCount: 0,
      completedOrders: 0,
      capacityPerWeek: 0,
      reservedCount: 0,
      skills: applicationInput.skills
    };
    const create = jest.spyOn(SakhiProfile, 'create').mockResolvedValue(createdApplication as never);

    const response = await request(app)
      .post('/api/v1/sakhis/applications')
      .set('Authorization', token)
      .send(applicationInput);

    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({
      id: String(applicationId),
      userId: String(userId),
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      bio: applicationInput.bio,
      experienceYears: 5,
      startingPrice: 450,
      skills: applicationInput.skills,
      isVerified: false,
      applicationStatus: 'pending'
    });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      user: userId,
      applicantName: customer.name,
      applicantPhone: customer.phone,
      applicantEmail: customer.email,
      applicationStatus: 'pending',
      isApproved: false
    }));
  });

  it('rejects unauthenticated and non-customer submissions', async () => {
    const unauthenticated = await request(app)
      .post('/api/v1/sakhis/applications')
      .send(applicationInput);
    expect(unauthenticated.status).toBe(401);

    const adminToken = authenticateAs('admin');
    const forbidden = await request(app)
      .post('/api/v1/sakhis/applications')
      .set('Authorization', adminToken)
      .send(applicationInput);
    expect(forbidden.status).toBe(403);
  });

  it('validates application fields before writing to MongoDB', async () => {
    const token = authenticateAs();
    const create = jest.spyOn(SakhiProfile, 'create').mockResolvedValue({} as never);

    const response = await request(app)
      .post('/api/v1/sakhis/applications')
      .set('Authorization', token)
      .send({ ...applicationInput, experienceYears: -1 });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(create).not.toHaveBeenCalled();
  });

  it('prevents a second pending application from the same user', async () => {
    const token = authenticateAs();
    jest.spyOn(SakhiProfile, 'findOne').mockReturnValue(Promise.resolve({
      applicationStatus: 'pending',
      isApproved: false
    }) as never);
    const create = jest.spyOn(SakhiProfile, 'create').mockResolvedValue({} as never);

    const response = await request(app)
      .post('/api/v1/sakhis/applications')
      .set('Authorization', token)
      .send(applicationInput);

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('APPLICATION_ALREADY_PENDING');
    expect(create).not.toHaveBeenCalled();
  });

  it('lets an admin view pending applications from MongoDB', async () => {
    const adminToken = authenticateAs('admin');
    const find = jest.spyOn(SakhiProfile, 'find').mockReturnValue({
      populate() { return this; },
      sort() { return this; },
      lean: async () => [{
        _id: applicationId,
        user: { _id: userId, name: customer.name, phone: customer.phone, email: customer.email },
        village: customer.village,
        district: customer.district,
        state: customer.state,
        bio: applicationInput.bio,
        experienceYears: 5,
        startingPrice: 450,
        skills: applicationInput.skills,
        applicationStatus: 'pending',
        isApproved: false,
        createdAt: new Date('2026-01-01T00:00:00.000Z')
      }]
    } as never);

    const response = await request(app)
      .get('/api/v1/admin/tailors')
      .set('Authorization', adminToken);

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: String(applicationId),
        userId: String(userId),
        name: customer.name,
        bio: applicationInput.bio,
        applicationStatus: 'pending',
        isVerified: false
      })
    ]));
    expect(find).toHaveBeenCalledWith({ applicationStatus: { $ne: 'rejected' } });
  });

  it('lets an admin approve an application and changes only the applicant role', async () => {
    const adminToken = authenticateAs('admin');
    const profile = {
      _id: applicationId,
      user: userId,
      applicantName: customer.name,
      applicantPhone: customer.phone,
      applicantEmail: customer.email,
      village: customer.village,
      district: customer.district,
      state: customer.state,
      bio: applicationInput.bio,
      experienceYears: 5,
      startingPrice: 450,
      skills: applicationInput.skills,
      isApproved: false,
      applicationStatus: 'pending',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      toObject() { return { ...this }; },
      save: jest.fn(async function (this: { isApproved: boolean; applicationStatus: string }) {
        return this;
      })
    };
    jest.spyOn(SakhiProfile, 'findById').mockReturnValue(Promise.resolve(profile) as never);
    const updateUser = jest.spyOn(User, 'findByIdAndUpdate').mockReturnValue({
      lean: async () => ({ ...customer, role: 'sakhi' })
    } as never);
    const addTailor = jest.spyOn(db, 'addTailor').mockImplementation(() => undefined);
    jest.spyOn(AuditLog, 'create').mockResolvedValue({} as never);

    const response = await request(app)
      .post(`/api/v1/admin/tailors/${applicationId}/verify`)
      .set('Authorization', adminToken)
      .send({ isVerified: true });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ isVerified: true, applicationStatus: 'approved' });
    expect(profile.save).toHaveBeenCalled();
    expect(updateUser).toHaveBeenCalledWith(userId, { $set: { role: 'sakhi' } }, { new: true });
    expect(addTailor).toHaveBeenCalledWith(expect.objectContaining({
      userId: String(userId),
      name: customer.name,
      startingPrice: 450,
      applicationStatus: 'approved',
      isVerified: true
    }));
  });
});
