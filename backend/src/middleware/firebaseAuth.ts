import type { DecodedIdToken } from 'firebase-admin/auth';
import type { Request, RequestHandler } from 'express';
import { FirebaseAdminConfigurationError, getFirebaseAdminAuth } from '../config/firebaseAdmin.js';

export interface FirebaseAuthenticatedRequest extends Request {
  firebaseUser?: DecodedIdToken;
}

const INVALID_TOKEN_CODES = new Set([
  'auth/argument-error',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/invalid-argument',
  'auth/invalid-id-token',
  'auth/user-disabled'
]);

export function createFirebaseTokenMiddleware(getAdminAuth = getFirebaseAdminAuth): RequestHandler {
  return async (req, res, next) => {
    const authorization = req.get('authorization') || '';
    const match = authorization.match(/^Bearer ([A-Za-z0-9._~-]+)$/);
    if (!match) {
      res.status(401).json({ success: false, message: 'Firebase authentication required.', code: 'FIREBASE_AUTH_REQUIRED' });
      return;
    }

    try {
      const firebaseUser = await getAdminAuth().verifyIdToken(match[1], true);
      (req as FirebaseAuthenticatedRequest).firebaseUser = firebaseUser;
      next();
    } catch (error) {
      if (error instanceof FirebaseAdminConfigurationError) {
        res.status(503).json({ success: false, message: 'Phone authentication is temporarily unavailable.', code: 'FIREBASE_AUTH_UNAVAILABLE' });
        return;
      }

      const code = (error as { code?: string })?.code;
      if (code && INVALID_TOKEN_CODES.has(code)) {
        res.status(401).json({ success: false, message: 'Firebase token is invalid or expired.', code: 'FIREBASE_TOKEN_INVALID' });
        return;
      }
      next(error);
    }
  }
}

export const requireFirebaseToken = createFirebaseTokenMiddleware();
