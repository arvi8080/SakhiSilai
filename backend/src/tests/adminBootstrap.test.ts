import mongoose from 'mongoose';
import request from 'supertest';
import { jest } from '@jest/globals';
import { createApp } from '../app.js';
import { validateEnv } from '../config/env.js';
import { AuditLog } from '../models/AuditLog.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { User } from '../models/User.js';
import { hashPassword, verifyPassword } from '../middleware/auth.js';
import { bootstrapInitialAdmin, type InitialAdminCredentials } from '../services/adminBootstrapService.js';

const credentials: InitialAdminCredentials = {
  name: 'SakhiSilai Administrator',
  email: 'ADMIN@SAKHISILAI.TEST',
  password: 'Strong-Initial-Admin-Password-123'
};

describe('initial admin bootstrap', () => {
  afterEach(() => jest.restoreAllMocks());

  it('creates an admin with the existing admin role and a bcrypt password hash', async () => {
    jest.spyOn(User, 'findOne').mockReturnValue(Promise.resolve(null) as never);
    const createUser = jest.spyOn(User, 'create').mockResolvedValue({} as never);

    expect(await bootstrapInitialAdmin(credentials)).toBe('created');

    const createdUser = createUser.mock.calls[0][0] as {
      name: string;
      email: string;
      passwordHash: string;
      role: string;
      phone?: string;
    };
    expect(createdUser).toMatchObject({
      name: credentials.name,
      email: credentials.email.toLowerCase(),
      role: 'admin',
      isActive: true,
      isBlocked: false
    });
    expect(createdUser.phone).toBeUndefined();
    expect(createdUser.passwordHash).not.toBe(credentials.password);
    expect(await verifyPassword(credentials.password, createdUser.passwordHash)).toBe(true);
  });

  it('does not create again or reset an existing admin password', async () => {
    const existingAdmin = { role: 'admin', passwordHash: await hashPassword('Existing-Admin-Password-456') };
    jest.spyOn(User, 'findOne').mockReturnValue(Promise.resolve(existingAdmin) as never);
    const createUser = jest.spyOn(User, 'create').mockResolvedValue({} as never);

    expect(await bootstrapInitialAdmin(credentials)).toBe('already-exists');
    expect(createUser).not.toHaveBeenCalled();
    expect(await verifyPassword('Existing-Admin-Password-456', existingAdmin.passwordHash)).toBe(true);
  });

  it('handles a concurrent bootstrap insert using the unique email constraint', async () => {
    jest.spyOn(User, 'findOne')
      .mockReturnValueOnce(Promise.resolve(null) as never)
      .mockReturnValueOnce(Promise.resolve({ role: 'admin' }) as never);
    jest.spyOn(User, 'create').mockRejectedValue(Object.assign(new Error('duplicate key'), { code: 11000 }) as never);

    expect(await bootstrapInitialAdmin(credentials)).toBe('already-exists');
  });

  it('does not promote a non-admin user with the configured email', async () => {
    jest.spyOn(User, 'findOne').mockReturnValue(Promise.resolve({ role: 'customer' }) as never);
    const createUser = jest.spyOn(User, 'create').mockResolvedValue({} as never);

    await expect(bootstrapInitialAdmin(credentials)).rejects.toThrow('already used by a non-admin account');
    expect(createUser).not.toHaveBeenCalled();
  });

  it('allows admins without phones while requiring phones for other roles', async () => {
    await new User({ name: credentials.name, email: credentials.email, role: 'admin' }).validate();

    let customerPhoneRequired = false;
    try {
      await new User({ name: 'Customer', role: 'customer' }).validate();
    } catch (error) {
      customerPhoneRequired = error instanceof mongoose.Error.ValidationError && Boolean(error.errors.phone);
    }
    expect(customerPhoneRequired).toBe(true);
  });

  it('logs in the bootstrapped account through the existing admin login route', async () => {
    const passwordHash = await hashPassword(credentials.password);
    const admin = {
      _id: new mongoose.Types.ObjectId(),
      name: credentials.name,
      email: credentials.email.toLowerCase(),
      phone: undefined,
      passwordHash,
      role: 'admin',
      isActive: true,
      isBlocked: false,
      language: 'hi',
      failedLoginAttempts: 0,
      save: jest.fn(async () => undefined)
    };

    process.env.JWT_SECRET = 'admin-bootstrap-test-secret-with-at-least-32-characters';
    jest.spyOn(User, 'findOne').mockReturnValue({ select: async () => admin } as never);
    jest.spyOn(User, 'findById').mockReturnValue({
      select: () => ({ lean: async () => ({ tokenVersion: 0 }) })
    } as never);
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as never);
    jest.spyOn(AuditLog, 'create').mockResolvedValue({} as never);

    const response = await request(createApp({
      NODE_ENV: 'test',
      ALLOWED_ORIGINS: 'http://localhost'
    }))
      .post('/api/v1/auth/admin/login')
      .send({ identifier: credentials.email, password: credentials.password });

    expect(response.status).toBe(200);
    expect(response.body.data.role).toBe('admin');
    expect(response.body.data.email).toBe(credentials.email.toLowerCase());
    expect(response.body.data.phone).toBe('');
    expect(response.body.data).not.toHaveProperty('passwordHash');
    expect(response.body).not.toHaveProperty('password');
  });
});

describe('initial admin environment validation', () => {
  const environment: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    MONGO_URI: 'mongodb://localhost/sakhisilai',
    JWT_SECRET: 'admin-bootstrap-test-secret-with-at-least-32-characters',
    ALLOWED_ORIGINS: 'https://sakhisilai.example',
    FIREBASE_PROJECT_ID: 'sakhisilai-test',
    FIREBASE_CLIENT_EMAIL: 'firebase-admin@sakhisilai-test.iam.gserviceaccount.com',
    FIREBASE_PRIVATE_KEY: 'test-private-key',
    ADMIN_NAME: credentials.name,
    ADMIN_EMAIL: credentials.email,
    ADMIN_PASSWORD: credentials.password,
    OTP_PROVIDER: 'twilio',
    TWILIO_ACCOUNT_SID: 'AC-test-sid',
    TWILIO_AUTH_TOKEN: 'test-auth-token',
    TWILIO_FROM_NUMBER: '+15005550006'
  };

  it('normalizes and validates all configured admin credentials', () => {
    const config = validateEnv(environment);
    expect(config.ADMIN_EMAIL).toBe(credentials.email.toLowerCase());
  });

  it('requires all admin credentials in production', () => {
    const { ADMIN_PASSWORD: _password, ...missingPassword } = environment;
    expect(() => validateEnv(missingPassword)).toThrow('ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD');
  });
});
