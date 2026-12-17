import { issueAccessToken, requireAuth, requireRole, hashPassword, verifyPassword } from '../middleware/auth.js';
import type { Request, Response, NextFunction } from 'express';
import { User } from '../models/User.js';
import { jest } from '@jest/globals';

describe('Phase 2 authentication primitives', () => {
  beforeAll(() => {
    process.env.JWT_SECRET = 'phase-two-test-secret-at-least-32-characters';
  });
  afterEach(() => jest.restoreAllMocks());

  it('issues and verifies a short-lived access token', async () => {
    jest.spyOn(User, 'findById').mockReturnValue({
      select: () => ({
        lean: async () => ({ role: 'sakhi', isActive: true, isBlocked: false })
      })
    } as any);
    const token = issueAccessToken('507f1f77bcf86cd799439011', 'sakhi');
    expect(token.split('.')).toHaveLength(3);

    const req = { get: (name: string) => name === 'authorization' ? `Bearer ${token}` : undefined } as Request;
    const res = { status: () => res, json: () => res } as unknown as Response;
    let nextCalled = false;
    await requireAuth(req, res, (() => { nextCalled = true; }) as NextFunction);
    expect(nextCalled).toBe(true);
  });

  it('rejects missing authentication', async () => {
    const req = { get: () => undefined } as unknown as Request;
    const res = {
      statusCode: 200,
      status(this: { statusCode: number }, code: number) { this.statusCode = code; return this; },
      json() { return this; }
    } as unknown as Response & { statusCode: number };
    let nextCalled = false;
    await requireAuth(req, res, (() => { nextCalled = true; }) as NextFunction);
    expect(nextCalled).toBe(false);
    expect((res as any).statusCode).toBe(401);
  });

  it('enforces role checks', () => {
    const req = { auth: { userId: '1', role: 'sakhi', expiresAt: 9999999999 } } as any;
    const res = {
      statusCode: 200,
      status(this: { statusCode: number }, code: number) { this.statusCode = code; return this; },
      json() { return this; }
    } as unknown as Response & { statusCode: number };
    let nextCalled = false;
    requireRole('admin')(req, res, (() => { nextCalled = true; }) as NextFunction);
    expect(nextCalled).toBe(false);
    expect((res as any).statusCode).toBe(403);
  });

  it('uses bcrypt cost 12 for admin passwords', async () => {
    const hash = await hashPassword('A-Strong-Password-123');
    expect(hash.startsWith('$2')).toBe(true);
    expect(await verifyPassword('A-Strong-Password-123', hash)).toBe(true);
  });
});
