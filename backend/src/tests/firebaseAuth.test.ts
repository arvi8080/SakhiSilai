import type { NextFunction, Request, Response } from 'express';
import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import { jest } from '@jest/globals';
import { FirebaseAdminConfigurationError } from '../config/firebaseAdmin.js';
import { createFirebaseTokenMiddleware, type FirebaseAuthenticatedRequest } from '../middleware/firebaseAuth.js';
import { firebasePhoneVariants, verifiedFirebasePhone } from '../routes/authRoutes.js';

function makeRequest(authorization?: string) {
  return {
    get: (name: string) => name.toLowerCase() === 'authorization' ? authorization : undefined
  } as unknown as Request;
}

function makeResponse() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    }
  };
  return res as unknown as Response & typeof res;
}

describe('Firebase token verification middleware', () => {
  it('accepts verified Indian E.164 numbers and resolves legacy phone formats', () => {
    expect(firebasePhoneVariants('+919876543210')).toEqual([
      '+919876543210',
      '919876543210',
      '9876543210'
    ]);
    expect(firebasePhoneVariants('+14155550123')).toBeNull();
    expect(firebasePhoneVariants('9876543210')).toBeNull();
  });

  it('only accepts an Indian phone claim from a Firebase phone sign-in', () => {
    expect(verifiedFirebasePhone({
      phone_number: '+919876543210',
      firebase: { sign_in_provider: 'phone' }
    } as DecodedIdToken)).toBe('+919876543210');
    expect(verifiedFirebasePhone({
      phone_number: '+919876543210',
      firebase: { sign_in_provider: 'google.com' }
    } as DecodedIdToken)).toBeNull();
    expect(verifiedFirebasePhone({
      phone_number: '+14155550123',
      firebase: { sign_in_provider: 'phone' }
    } as DecodedIdToken)).toBeNull();
  });

  it('verifies tokens with revocation checks and attaches the decoded phone', async () => {
    const decoded = { uid: 'firebase-user', phone_number: '+919876543210' } as DecodedIdToken;
    const verifyIdToken = jest.fn(async () => decoded);
    const middleware = createFirebaseTokenMiddleware(() => ({ verifyIdToken } as unknown as Auth));
    const req = makeRequest('Bearer signed.firebase.token') as FirebaseAuthenticatedRequest;
    const res = makeResponse();
    const next = jest.fn();

    await middleware(req, res, next as unknown as NextFunction);

    expect(verifyIdToken).toHaveBeenCalledWith('signed.firebase.token', true);
    expect(req.firebaseUser?.phone_number).toBe('+919876543210');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('rejects expired Firebase tokens', async () => {
    const verifyIdToken = jest.fn(async () => {
      throw Object.assign(new Error('expired'), { code: 'auth/id-token-expired' });
    });
    const middleware = createFirebaseTokenMiddleware(() => ({ verifyIdToken } as unknown as Auth));
    const res = makeResponse();
    const next = jest.fn();

    await middleware(makeRequest('Bearer expired.token'), res, next as unknown as NextFunction);

    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('returns unavailable when Admin credentials are missing', async () => {
    const middleware = createFirebaseTokenMiddleware(() => {
      throw new FirebaseAdminConfigurationError();
    });
    const res = makeResponse();

    await middleware(makeRequest('Bearer valid-shaped.token'), res, jest.fn() as unknown as NextFunction);

    expect(res.statusCode).toBe(503);
  });
});
