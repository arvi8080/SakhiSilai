import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { Request, Response, NextFunction, RequestHandler } from 'express';
import type { UserRole } from '../types/index.js';
import { User } from '../models/User.js';

export interface AuthClaims {
  userId: string;
  role: UserRole;
  expiresAt: number;
  tokenVersion: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthClaims;
}

export function asyncHandler(handler: RequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

function tokenSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET must be configured in production');
  return 'local-development-secret-change-before-deploy';
}

export function issueAccessToken(userId: string, role: UserRole, tokenVersion = 0): string {
  return jwt.sign({ userId, role, tokenVersion } satisfies Omit<AuthClaims, 'expiresAt'>,
    tokenSecret(),
    { expiresIn: ACCESS_TOKEN_TTL_SECONDS, issuer: 'sakhisilai', audience: 'sakhisilai-api' });
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export function verifyPassword(password: string, encoded: string): Promise<boolean> {
  return bcrypt.compare(password, encoded);
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer ([A-Za-z0-9._-]+)$/);
  if (!match) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }

  try {
    const claims = jwt.verify(match[1], tokenSecret(), {
      issuer: 'sakhisilai',
      audience: 'sakhisilai-api'
    }) as jwt.JwtPayload & { userId: string; role: UserRole; tokenVersion?: number };
    if (!claims.userId || !['customer', 'sakhi', 'tailor', 'admin'].includes(claims.role)) {
      throw new Error('Invalid claims');
    }
    const user = await User.findById(claims.userId).select('role isActive isBlocked tokenVersion').lean();
    if (!user || !user.isActive || user.isBlocked || user.role !== claims.role ||
      Number(claims.tokenVersion ?? 0) !== Number((user as any).tokenVersion ?? 0)) {
      return res.status(401).json({ success: false, message: 'Account unavailable' });
    }
    (req as AuthenticatedRequest).auth = {
      userId: claims.userId,
      role: claims.role,
      expiresAt: Number(claims.exp),
      tokenVersion: Number(claims.tokenVersion ?? 0)
    };
    next();
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid access token' });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const auth = (req as AuthenticatedRequest).auth;
    const authorized = roles.some(role =>
      role === auth?.role ||
      (role === 'sakhi' && auth?.role === 'tailor') ||
      (role === 'tailor' && auth?.role === 'sakhi')
    );
    if (!auth || !authorized) {
      return res.status(403).json({ success: false, message: 'You are not allowed to perform this action' });
    }
    next();
  };
}