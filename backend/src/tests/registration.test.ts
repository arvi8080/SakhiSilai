import mongoose from 'mongoose';
import request from 'supertest';
import { jest } from '@jest/globals';
import { createApp } from '../app.js';
import { AuditLog } from '../models/AuditLog.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { User } from '../models/User.js';
import { hashPassword, verifyPassword } from '../middleware/auth.js';

const app = createApp({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'http://localhost' });
const registrationInput = {
  name: 'SakhiSilai Customer',
  email: 'CUSTOMER@example.com',
  phone: '+919876543210',
  password: 'Customer-Password-123',
  village: 'Mohanlalganj',
  district: 'Lucknow',
  state: 'Uttar Pradesh'
};

function createUserRecord(overrides: Record<string, unknown> = {}) {
  return {
    _id: new mongoose.Types.ObjectId(),
    name: 'SakhiSilai Customer',
    email: 'customer@example.com',
    phone: '+919876543210',
    phoneVerified: false,
    passwordHash: 'stored-password-hash',
    village: 'Mohanlalganj',
    district: 'Lucknow',
    state: 'Uttar Pradesh',
    role: 'customer',
    isActive: true,
    isBlocked: false,
    language: 'hi',
    failedLoginAttempts: 0,
    save: jest.fn(async () => undefined),
    ...overrides
  };
}

describe('email and password account routes', () => {
  beforeAll(() => {
    process.env.JWT_SECRET = 'registration-tests-secret-at-least-32-characters';
  });

  afterEach(() => jest.restoreAllMocks());

  it('registers a customer, hashes the password, and issues a JWT session', async () => {
    const user = createUserRecord();
    jest.spyOn(User, 'findOne').mockReturnValue(Promise.resolve(null) as never);
    const createUser = jest.spyOn(User, 'create').mockResolvedValue(user as never);
    jest.spyOn(User, 'findById').mockReturnValue({
      select: () => ({ lean: async () => ({ tokenVersion: 0 }) })
    } as never);
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as never);
    jest.spyOn(AuditLog, 'create').mockResolvedValue({} as never);

    const response = await request(app).post('/api/v1/auth/register').send(registrationInput);

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        email: 'customer@example.com',
        phone: registrationInput.phone,
        role: 'customer',
        village: registrationInput.village,
        district: registrationInput.district,
        state: registrationInput.state
      }
    });
    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(response.body.data).not.toHaveProperty('passwordHash');
    expect(response.headers['set-cookie']).toBeDefined();

    const stored = createUser.mock.calls[0][0] as Record<string, unknown>;
    expect(stored).toMatchObject({
      email: 'customer@example.com',
      phone: registrationInput.phone,
      role: 'customer',
      phoneVerified: false
    });
    expect(stored.passwordHash).not.toBe(registrationInput.password);
    expect(await verifyPassword(registrationInput.password, String(stored.passwordHash))).toBe(true);
  });

  it('rejects duplicate email before creating an account', async () => {
    const existing = createUserRecord();
    jest.spyOn(User, 'findOne').mockReturnValue(Promise.resolve(existing) as never);
    const createUser = jest.spyOn(User, 'create').mockResolvedValue({} as never);

    const response = await request(app).post('/api/v1/auth/register').send(registrationInput);

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('EMAIL_ALREADY_REGISTERED');
    expect(createUser).not.toHaveBeenCalled();
  });

  it('returns validation errors without attempting database writes', async () => {
    const findUser = jest.spyOn(User, 'findOne').mockReturnValue(Promise.resolve(null) as never);
    const createUser = jest.spyOn(User, 'create').mockResolvedValue({} as never);

    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...registrationInput, password: 'short' });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(findUser).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });

  it('returns 404 for the incorrect API prefix', async () => {
    const response = await request(app).post('/api/auth/register').send(registrationInput);

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('logs in existing email/password users through the standard auth route', async () => {
    const password = 'Customer-Password-123';
    const user = createUserRecord({
      passwordHash: await hashPassword(password)
    });
    jest.spyOn(User, 'findOne').mockReturnValue({
      select: async () => user
    } as never);
    jest.spyOn(User, 'findById').mockReturnValue({
      select: () => ({ lean: async () => ({ tokenVersion: 0 }) })
    } as never);
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as never);
    jest.spyOn(AuditLog, 'create').mockResolvedValue({} as never);

    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ emailOrPhone: 'CUSTOMER@example.com', password });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(response.body.data.role).toBe('customer');
    expect(response.body.data).not.toHaveProperty('passwordHash');
  });
});
