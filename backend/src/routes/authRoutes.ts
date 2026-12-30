import { Router, type Request, type Response } from 'express';
import { randomBytes, createHash } from 'crypto';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User } from '../models/User.js';
import { OtpRequest } from '../models/OtpRequest.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { isBackendOtpDeliveryAvailable, otpService } from '../services/otpService.js';
import { writeAudit } from '../services/auditService.js';
import { asyncHandler, hashPassword, verifyPassword, issueAccessToken, requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { requireFirebaseToken, type FirebaseAuthenticatedRequest } from '../middleware/firebaseAuth.js';
import { rateLimit } from '../middleware/rateLimit.js';

export const authRouter = Router();
const passwordResetRequestRateLimit = rateLimit(10, 15 * 60_000);
const passwordResetConfirmRateLimit = rateLimit(10, 60 * 60_000);
const passwordChangeRateLimit = rateLimit(5, 15 * 60_000);

const phoneSchema = z.string().regex(/^\+?[0-9]{10,15}$/);
const requestOtpSchema = z.object({
  phone: phoneSchema,
  purpose: z.enum(['login', 'verify']).default('login')
}).strict();
const passwordResetRequestSchema = z.object({
  phone: phoneSchema
}).strict();
const passwordResetConfirmSchema = z.object({
  requestId: z.string().regex(/^[a-f0-9]{24}$/i),
  phone: phoneSchema,
  code: z.string().regex(/^[0-9]{6}$/),
  newPassword: z.string().min(12).max(128)
}).strict();
const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128)
}).strict().refine(input => input.currentPassword !== input.newPassword, {
  path: ['newPassword'],
  message: 'New password must be different from the current password.'
});
const verifyOtpSchema = z.object({
  requestId: z.string().regex(/^[a-f0-9]{24}$/i),
  phone: phoneSchema,
  code: z.string().regex(/^[0-9]{6}$/),
  role: z.enum(['customer', 'sakhi']).default('customer'),
  name: z.string().trim().min(2).max(100).optional(),
  village: z.string().trim().min(1).max(100).optional(),
  district: z.string().trim().min(1).max(100).optional(),
  state: z.string().trim().min(1).max(100).optional()
}).strict();
const adminLoginSchema = z.object({
  identifier: z.string().trim().min(3).max(254),
  password: z.string().min(12).max(128)
}).strict();
const passwordLoginSchema = z.object({
  emailOrPhone: z.string().trim().min(3).max(254),
  password: z.string().min(12).max(128)
}).strict();
const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
  phone: phoneSchema,
  password: z.string().min(12).max(128),
  village: z.string().trim().min(1).max(100),
  district: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100).default('Uttar Pradesh')
}).strict();
const firebaseSessionSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  role: z.enum(['customer', 'sakhi']).default('customer'),
  village: z.string().trim().min(1).max(100).optional(),
  district: z.string().trim().min(1).max(100).optional(),
  state: z.string().trim().min(1).max(100).optional()
}).strict();
const profileAvatarSchema = z.object({
  avatar: z.string().max(80_000).refine(value => {
    if (value === '') return true;
    const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match) return false;
    const imageBytes = Buffer.from(match[1], 'base64');
    return imageBytes.length <= 55 * 1024 && imageBytes.toString('base64') === match[1];
  }, 'Choose a valid JPEG photo under 55 KB')
}).strict();

export function firebasePhoneVariants(phone: string): string[] | null {
  if (!/^\+91[6-9]\d{9}$/.test(phone)) return null;
  const localNumber = phone.slice(3);
  return [phone, `91${localNumber}`, localNumber];
}

function normalizePasswordResetPhone(phone: string): string {
  if (/^[6-9]\d{9}$/.test(phone)) return `+91${phone}`;
  if (/^91[6-9]\d{9}$/.test(phone)) return `+${phone}`;
  return phone;
}

function passwordResetPhoneVariants(phone: string): string[] {
  const normalized = normalizePasswordResetPhone(phone);
  return firebasePhoneVariants(normalized) || [normalized];
}

export function verifiedFirebasePhone(firebaseUser?: FirebaseAuthenticatedRequest['firebaseUser']): string | null {
  if (firebaseUser?.firebase?.sign_in_provider !== 'phone') return null;
  const phone = firebaseUser.phone_number;
  return phone && firebasePhoneVariants(phone) ? phone : null;
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function refreshCookieOptions() {
  const production = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: production,
    sameSite: (production ? 'none' : 'lax') as 'none' | 'lax',
    path: '/api/v1/auth',
    maxAge: 7 * 24 * 60 * 60_000
  };
}

async function issueSession(res: Response, userId: string, role: 'customer' | 'sakhi' | 'admin', existingFamilyId?: string) {
  const user = await User.findById(userId).select('tokenVersion').lean();
  const accessToken = issueAccessToken(userId, role, Number((user as any)?.tokenVersion ?? 0));
  const refreshToken = randomBytes(48).toString('base64url');
  const familyId = existingFamilyId || randomBytes(16).toString('hex');
  await RefreshToken.create({
    user: userId,
    tokenHash: hashToken(refreshToken),
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60_000),
    familyId
  });
  res.cookie('refreshToken', refreshToken, refreshCookieOptions());
  return { accessToken, refreshToken };
}

function safeUser(user: any) {
  return {
    id: String(user._id),
    name: user.name,
    phone: user.phone || '',
    email: user.email,
    village: user.village || '',
    district: user.district || '',
    state: user.state || '',
    avatar: user.avatar || '',
    role: user.role,
    isActive: user.isActive,
    isBlocked: user.isBlocked,
    language: user.language,
    lastLoginAt: user.lastLoginAt
  };
}

function duplicateAccountResponse(res: Response, field: 'email' | 'phone' | 'account') {
  const messages = {
    email: { message: 'An account with this email already exists.', code: 'EMAIL_ALREADY_REGISTERED' },
    phone: { message: 'This phone number is already linked to an account.', code: 'PHONE_ALREADY_REGISTERED' },
    account: { message: 'These account details are already in use.', code: 'ACCOUNT_ALREADY_EXISTS' }
  };
  res.status(409).json({ success: false, ...messages[field] });
}

authRouter.post('/register', asyncHandler(async (req, res) => {
  const input = registerSchema.parse(req.body);
  const existingUser = await User.findOne({
    $or: [{ email: input.email }, { phone: input.phone }]
  });
  if (existingUser) {
    duplicateAccountResponse(res, existingUser.email?.toLowerCase() === input.email ? 'email' : 'phone');
    return;
  }

  let user;
  try {
    user = await User.create({
      name: input.name,
      email: input.email,
      phone: input.phone,
      phoneVerified: false,
      passwordHash: await hashPassword(input.password),
      village: input.village,
      district: input.district,
      state: input.state,
      role: 'customer',
      isActive: true,
      isBlocked: false,
      lastLoginAt: new Date()
    });
  } catch (error) {
    if ((error as { code?: number })?.code !== 11000) throw error;
    const keyPattern = (error as { keyPattern?: Record<string, unknown> }).keyPattern;
    duplicateAccountResponse(res, keyPattern?.email ? 'email' : keyPattern?.phone ? 'phone' : 'account');
    return;
  }

  await writeAudit({ actor: String(user._id), action: 'auth.register', entity: 'User', entityId: String(user._id), ip: req.ip });
  const session = await issueSession(res, String(user._id), 'customer');
  res.status(201).json({ success: true, accessToken: session.accessToken, data: safeUser(user) });
}));

authRouter.post('/login', asyncHandler(async (req, res) => {
  const input = passwordLoginSchema.parse(req.body);
  const identifier = input.emailOrPhone.toLowerCase();
  const user = await User.findOne({
    $or: [{ email: identifier }, { phone: identifier }],
    role: { $in: ['customer', 'sakhi', 'admin'] }
  }).select('+passwordHash +failedLoginAttempts +lockUntil');

  if (!user || !user.passwordHash) {
    await new Promise(resolve => setTimeout(resolve, 250));
    res.status(401).json({ success: false, message: 'Invalid email or password.', code: 'INVALID_CREDENTIALS' });
    return;
  }
  if (user.lockUntil && user.lockUntil > new Date()) {
    res.status(429).json({ success: false, message: 'Account temporarily locked.', code: 'ACCOUNT_LOCKED' });
    return;
  }

  if (!await verifyPassword(input.password, user.passwordHash)) {
    user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
    if (user.failedLoginAttempts >= 5) {
      user.lockUntil = new Date(Date.now() + 15 * 60_000);
      await user.save();
      res.status(429).json({ success: false, message: 'Account temporarily locked.', code: 'ACCOUNT_LOCKED' });
      return;
    }
    await user.save();
    res.status(401).json({ success: false, message: 'Invalid email or password.', code: 'INVALID_CREDENTIALS' });
    return;
  }

  if (!user.isActive || user.isBlocked) {
    res.status(403).json({ success: false, message: 'This account is unavailable.', code: 'ACCOUNT_UNAVAILABLE' });
    return;
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;
  user.lastLoginAt = new Date();
  await user.save();
  await writeAudit({ actor: String(user._id), action: 'auth.login-password', entity: 'User', entityId: String(user._id), ip: req.ip });
  const session = await issueSession(res, String(user._id), user.role as 'customer' | 'sakhi' | 'admin');
  res.json({ success: true, accessToken: session.accessToken, data: safeUser(user) });
}));

authRouter.post('/firebase/session', rateLimit(10, 15 * 60_000), requireFirebaseToken, asyncHandler(async (req, res) => {
  const input = firebaseSessionSchema.parse(req.body);
  const firebaseUser = (req as FirebaseAuthenticatedRequest).firebaseUser;
  const phone = verifiedFirebasePhone(firebaseUser);
  const phoneVariants = phone ? firebasePhoneVariants(phone) : null;
  if (!phone || !phoneVariants) {
    res.status(401).json({ success: false, message: 'A verified Indian phone number is required.', code: 'VERIFIED_PHONE_REQUIRED' });
    return;
  }

  let matches = await User.find({ phone: { $in: phoneVariants } }).limit(2);
  if (matches.length > 1) {
    res.status(409).json({ success: false, message: 'This phone number is linked to multiple accounts. Contact support.', code: 'DUPLICATE_PHONE_ACCOUNTS' });
    return;
  }

  let user = matches[0];
  if (!user) {
    if (!input.name) {
      res.status(409).json({ success: false, message: 'Please register with your name to continue.', code: 'PROFILE_REQUIRED' });
      return;
    }
    if (input.role === 'sakhi' && (!input.village || !input.district || !input.state)) {
      res.status(400).json({ success: false, message: 'Location is required for a Sakhi account.', code: 'SAKHI_PROFILE_REQUIRED' });
      return;
    }

    try {
      user = await User.create({
        name: input.name,
        phone,
        phoneVerified: true,
        role: input.role,
        isActive: true,
        isBlocked: false
      });
    } catch (error) {
      if ((error as { code?: number })?.code !== 11000) throw error;
      matches = await User.find({ phone: { $in: phoneVariants } }).limit(2);
      if (matches.length > 1) {
        res.status(409).json({ success: false, message: 'This phone number is linked to multiple accounts. Contact support.', code: 'DUPLICATE_PHONE_ACCOUNTS' });
        return;
      }
      user = matches[0];
      if (!user) {
        res.status(409).json({ success: false, message: 'This phone number is already linked to an account.', code: 'PHONE_ACCOUNT_CONFLICT' });
        return;
      }
    }
  }

  if (user.isBlocked || !user.isActive) {
    res.status(403).json({ success: false, message: 'This account is unavailable.', code: 'ACCOUNT_UNAVAILABLE' });
    return;
  }

  if (user.role === 'sakhi' && input.village && input.district && input.state) {
    await SakhiProfile.findOneAndUpdate(
      { user: user._id },
      { $setOnInsert: { user: user._id, village: input.village, district: input.district, state: input.state } },
      { upsert: true, new: true }
    );
  }

  user.phone = phone;
  user.phoneVerified = true;
  user.lastLoginAt = new Date();
  try {
    await user.save();
  } catch (error) {
    if ((error as { code?: number })?.code !== 11000) throw error;
    res.status(409).json({ success: false, message: 'This phone number is linked to another account. Contact support.', code: 'PHONE_ACCOUNT_CONFLICT' });
    return;
  }
  await writeAudit({ actor: String(user._id), action: 'auth.firebase-login', entity: 'User', entityId: String(user._id), ip: req.ip });
  const session = await issueSession(res, String(user._id), user.role as 'customer' | 'sakhi' | 'admin');
  res.json({ success: true, accessToken: session.accessToken, data: safeUser(user) });
}));

authRouter.post('/request-otp', asyncHandler(async (req, res) => {
  const input = requestOtpSchema.parse(req.body);
  if (!isBackendOtpDeliveryAvailable()) {
    res.status(503).json({
      success: false,
      message: 'Backend SMS OTP is disabled. Use Firebase phone authentication.',
      code: 'OTP_DELIVERY_UNAVAILABLE'
    });
    return;
  }

  const ip = req.ip || 'unknown';
  const phoneHash = createHash('sha256').update(input.phone).digest('hex');
  const ipHash = createHash('sha256').update(ip).digest('hex');
  const since = new Date(Date.now() - 10 * 60_000);
  const [phoneCount, ipCount] = await Promise.all([
    OtpRequest.countDocuments({ phone: phoneHash, purpose: { $in: ['login', 'verify'] }, createdAt: { $gte: since } }),
    OtpRequest.countDocuments({ ipHash, purpose: { $in: ['login', 'verify'] }, createdAt: { $gte: since } })
  ]);
  if (phoneCount >= 3 || ipCount >= 10) {
    res.status(429).json({ success: false, message: 'If the number is eligible, a code will be sent.', code: 'RATE_LIMITED' });
    return;
  }

  const admin = await User.findOne({ phone: input.phone, role: 'admin' }).lean();
  if (admin) {
    res.status(202).json({
      success: true,
      message: 'If the number is eligible, a code will be sent.',
      requestId: '000000000000000000000000',
      expiresAt: new Date(Date.now() + 5 * 60_000)
    });
    return;
  }
  const result = await otpService.issue(input.phone, input.purpose, ip);
  const showDevelopmentCode = process.env.NODE_ENV === 'development' &&
    (process.env.OTP_PROVIDER || 'console') === 'console' &&
    Boolean(result.devCode);
  res.status(202).json({
    success: true,
    message: 'If the number is eligible, a code will be sent.',
    requestId: result.requestId,
    expiresAt: result.expiresAt,
    ...(showDevelopmentCode ? { devCode: result.devCode } : {})
  });
}));

authRouter.post('/verify-otp', asyncHandler(async (req, res) => {
  const input = verifyOtpSchema.parse(req.body);
  const ipHash = createHash('sha256').update(req.ip || 'unknown').digest('hex');
  const verifyCount = await OtpRequest.countDocuments({ ipHash, createdAt: { $gte: new Date(Date.now() - 60 * 60_000) } });
  if (verifyCount > 10) {
    res.status(429).json({ success: false, message: 'Too many attempts.', code: 'RATE_LIMITED' });
    return;
  }
  if (!await otpService.verify(input.requestId, input.phone, input.code, ['login', 'verify'])) {
    res.status(400).json({ success: false, message: 'The code is invalid or expired.', code: 'INVALID_OTP' });
    return;
  }

  let user = await User.findOne({ phone: input.phone });
  if (!user && (!input.name || input.name.trim().length < 2)) {
    await OtpRequest.updateOne({ _id: input.requestId }, { $set: { usedAt: null } });
    res.status(400).json({ success: false, message: 'Name is required.', code: 'NAME_REQUIRED' });
    return;
  }
  if (!user) {
    try {
      user = await User.create({
        name: input.name!,
        phone: input.phone,
        role: input.role,
        isActive: true,
        isBlocked: false
      });
    } catch (error) {
      if ((error as { code?: number })?.code !== 11000) throw error;
      user = await User.findOne({ phone: input.phone });
      if (!user) {
        res.status(409).json({ success: false, message: 'This phone number is already linked to an account.', code: 'PHONE_ALREADY_REGISTERED' });
        return;
      }
      if (user.isBlocked || !user.isActive) {
        res.status(403).json({ success: false, message: 'This account is unavailable.', code: 'ACCOUNT_UNAVAILABLE' });
        return;
      }
      if (user.role !== input.role) {
        res.status(403).json({ success: false, message: 'The code could not be verified.', code: 'ROLE_MISMATCH' });
        return;
      }
    }
  } else if (user.isBlocked || !user.isActive) {
    res.status(403).json({ success: false, message: 'This account is unavailable.', code: 'ACCOUNT_UNAVAILABLE' });
    return;
  } else if (user.role !== input.role) {
    res.status(403).json({ success: false, message: 'The code could not be verified.', code: 'ROLE_MISMATCH' });
    return;
  }

  if (input.role === 'sakhi' && input.village && input.district && input.state) {
    await SakhiProfile.findOneAndUpdate(
      { user: user._id },
      { $setOnInsert: { user: user._id, village: input.village, district: input.district, state: input.state } },
      { upsert: true, new: true }
    );
  }

  user.lastLoginAt = new Date();
  await user.save();
  await writeAudit({ actor: String(user._id), action: 'auth.login', entity: 'User', entityId: String(user._id), ip: req.ip });
  const session = await issueSession(res, String(user._id), user.role as 'customer' | 'sakhi');
  res.json({ success: true, accessToken: session.accessToken, data: safeUser(user) });
}));

authRouter.post('/password-reset/request', passwordResetRequestRateLimit, asyncHandler(async (req, res) => {
  const input = passwordResetRequestSchema.parse(req.body);
  if (!isBackendOtpDeliveryAvailable()) {
    res.status(503).json({
      success: false,
      message: 'SMS password recovery is unavailable. Please try again later or contact support.',
      code: 'OTP_DELIVERY_UNAVAILABLE'
    });
    return;
  }

  const phone = normalizePasswordResetPhone(input.phone);
  const ip = req.ip || 'unknown';
  const phoneHash = createHash('sha256').update(phone).digest('hex');
  const ipHash = createHash('sha256').update(ip).digest('hex');
  const since = new Date(Date.now() - 10 * 60_000);
  const [phoneCount, ipCount] = await Promise.all([
    OtpRequest.countDocuments({ phone: phoneHash, purpose: 'password_reset', createdAt: { $gte: since } }),
    OtpRequest.countDocuments({ ipHash, purpose: 'password_reset', createdAt: { $gte: since } })
  ]);
  if (phoneCount >= 3 || ipCount >= 10) {
    res.status(429).json({
      success: false,
      message: 'Too many recovery requests. Please wait before trying again.',
      code: 'RATE_LIMITED'
    });
    return;
  }

  const candidates = await User.find({
    phone: { $in: passwordResetPhoneVariants(phone) },
    role: { $in: ['customer', 'sakhi'] },
    isActive: true,
    isBlocked: { $ne: true }
  }).limit(2);
  const eligibleUser = candidates.length === 1;
  const otp = await otpService.issue(phone, 'password_reset', ip, false);
  if (eligibleUser) {
    void otpService.send(phone, otp.otpCode, 'password_reset').catch(error => {
      const message = error instanceof Error ? error.message : 'Unknown delivery error';
      console.error(`Password reset SMS delivery failed: ${message}`);
    });
  }
  const showDevelopmentCode = eligibleUser &&
    process.env.NODE_ENV === 'development' &&
    (process.env.OTP_PROVIDER || 'console') === 'console' &&
    Boolean(otp.devCode);

  res.status(202).json({
    success: true,
    message: 'If an active account uses this number and SMS is available, a reset code may be sent. Contact support if it does not arrive.',
    requestId: otp.requestId,
    expiresAt: otp.expiresAt,
    ...(showDevelopmentCode ? { devCode: otp.devCode } : {})
  });
}));

authRouter.post('/password-reset/confirm', passwordResetConfirmRateLimit, asyncHandler(async (req, res) => {
  const input = passwordResetConfirmSchema.parse(req.body);
  const ipHash = createHash('sha256').update(req.ip || 'unknown').digest('hex');
  const verifyCount = await OtpRequest.countDocuments({
    ipHash,
    purpose: 'password_reset',
    createdAt: { $gte: new Date(Date.now() - 60 * 60_000) }
  });
  if (verifyCount > 10) {
    res.status(429).json({ success: false, message: 'Too many recovery attempts.', code: 'RATE_LIMITED' });
    return;
  }

  const phone = normalizePasswordResetPhone(input.phone);
  if (!await otpService.verify(input.requestId, phone, input.code, 'password_reset')) {
    res.status(400).json({
      success: false,
      message: 'The code is invalid or expired.',
      code: 'INVALID_OTP'
    });
    return;
  }

  const candidates = await User.find({
    phone: { $in: passwordResetPhoneVariants(phone) },
    role: { $in: ['customer', 'sakhi'] },
    isActive: true,
    isBlocked: { $ne: true }
  }).limit(2);
  if (candidates.length !== 1) {
    res.status(400).json({
      success: false,
      message: 'The code is invalid or expired.',
      code: 'INVALID_OTP'
    });
    return;
  }

  const user = candidates[0];
  const passwordHash = await hashPassword(input.newPassword);
  const session = await mongoose.startSession();
  let resetApplied = false;
  try {
    await session.withTransaction(async () => {
      const updated = await User.findOneAndUpdate(
        { _id: user._id, isActive: true, isBlocked: { $ne: true }, role: { $in: ['customer', 'sakhi'] } },
        {
          $set: { passwordHash, phoneVerified: true, failedLoginAttempts: 0 },
          $unset: { lockUntil: 1 },
          $inc: { tokenVersion: 1 }
        },
        { returnDocument: 'after', runValidators: true, session }
      );
      if (!updated) return;

      await RefreshToken.updateMany(
        { user: user._id, revokedAt: null },
        { $set: { revokedAt: new Date() } },
        { session }
      );
      resetApplied = true;
    });
  } finally {
    await session.endSession();
  }

  if (!resetApplied) {
    res.status(400).json({
      success: false,
      message: 'The code is invalid or expired.',
      code: 'INVALID_OTP'
    });
    return;
  }

  await writeAudit({
    actor: String(user._id),
    action: 'auth.password-reset',
    entity: 'User',
    entityId: String(user._id),
    ip: req.ip
  });
  res.json({ success: true, message: 'Password updated. Sign in with your new password.' });
}));

authRouter.post('/password/change', requireAuth, passwordChangeRateLimit, asyncHandler(async (req: Request, res: Response) => {
  const input = passwordChangeSchema.parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const user = await User.findById(auth.userId).select('+passwordHash +tokenVersion');
  if (!user || !user.passwordHash || !user.isActive || user.isBlocked) {
    res.status(400).json({ success: false, message: 'Password changes are unavailable for this account.', code: 'PASSWORD_CHANGE_UNAVAILABLE' });
    return;
  }
  if (!await verifyPassword(input.currentPassword, user.passwordHash)) {
    res.status(400).json({ success: false, message: 'Current password is incorrect.', code: 'CURRENT_PASSWORD_INVALID' });
    return;
  }

  const passwordHash = await hashPassword(input.newPassword);
  const session = await mongoose.startSession();
  let updated = false;
  try {
    await session.withTransaction(async () => {
      const savedUser = await User.findOneAndUpdate(
        {
          _id: auth.userId,
          tokenVersion: auth.tokenVersion,
          isActive: true,
          isBlocked: { $ne: true }
        },
        {
          $set: { passwordHash, failedLoginAttempts: 0 },
          $unset: { lockUntil: 1 },
          $inc: { tokenVersion: 1 }
        },
        { returnDocument: 'after', runValidators: true, session }
      );
      if (!savedUser) return;
      await RefreshToken.updateMany(
        { user: auth.userId, revokedAt: null },
        { $set: { revokedAt: new Date() } },
        { session }
      );
      updated = true;
    });
  } finally {
    await session.endSession();
  }

  if (!updated) {
    res.status(409).json({ success: false, message: 'Your session changed. Sign in again and retry.', code: 'SESSION_CHANGED' });
    return;
  }

  await writeAudit({
    actor: auth.userId,
    action: 'auth.password-change',
    entity: 'User',
    entityId: auth.userId,
    ip: req.ip
  });
  const replacement = await issueSession(res, auth.userId, user.role as 'customer' | 'sakhi' | 'admin');
  res.json({
    success: true,
    message: 'Password updated. Other sessions were signed out.',
    accessToken: replacement.accessToken
  });
}));

authRouter.post('/admin/login', asyncHandler(async (req, res) => {
  const input = adminLoginSchema.parse(req.body);
  const identifier = input.identifier.toLowerCase();
  const user = await User.findOne({
    role: 'admin',
    $or: [{ email: identifier }, { phone: identifier }]
  }).select('+passwordHash +failedLoginAttempts +lockUntil');

  if (!user) {
    await new Promise(resolve => setTimeout(resolve, 250));
    res.status(401).json({ success: false, message: 'Invalid credentials.', code: 'INVALID_CREDENTIALS' });
    return;
  }
  if (user.lockUntil && user.lockUntil > new Date()) {
    res.status(429).json({ success: false, message: 'Account temporarily locked.', code: 'ACCOUNT_LOCKED' });
    return;
  }

  const valid = await verifyPassword(input.password, user.passwordHash || '');
  if (!valid) {
    user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
    if (user.failedLoginAttempts >= 5) {
      user.lockUntil = new Date(Date.now() + 15 * 60_000);
      await user.save();
      res.status(429).json({ success: false, message: 'Account temporarily locked.', code: 'ACCOUNT_LOCKED' });
      return;
    }
    await user.save();
    res.status(401).json({ success: false, message: 'Invalid credentials.', code: 'INVALID_CREDENTIALS' });
    return;
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;
  user.lastLoginAt = new Date();
  await user.save();
  await writeAudit({ actor: String(user._id), action: 'auth.admin-login', entity: 'User', entityId: String(user._id), ip: req.ip });
  const session = await issueSession(res, String(user._id), 'admin');
  res.json({ success: true, accessToken: session.accessToken, data: safeUser(user) });
}));

authRouter.post('/refresh', asyncHandler(async (req, res) => {
  const presented = req.cookies?.refreshToken;
  if (typeof presented !== 'string' || !presented) {
    res.status(401).json({ success: false, message: 'Refresh session required.', code: 'REFRESH_REQUIRED' });
    return;
  }
  const presentedHash = hashToken(presented);
  const nextRefreshToken = randomBytes(48).toString('base64url');
  const nextRefreshHash = hashToken(nextRefreshToken);
  const now = new Date();
  const record = await RefreshToken.findOneAndUpdate(
    { tokenHash: presentedHash, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now, replacedByHash: nextRefreshHash } },
    { returnDocument: 'before' }
  ).select('+tokenHash');
  if (!record) {
    const reused = await RefreshToken.findOne({ tokenHash: presentedHash }).select('+tokenHash +replacedByHash');
    if (reused?.revokedAt && reused.replacedByHash && reused.revokedAt.getTime() >= Date.now() - 10_000) {
      const user = await User.findById(reused.user);
      if (user && user.isActive && !user.isBlocked) {
        const replacement = await issueSession(res, String(user._id), user.role as 'customer' | 'sakhi' | 'admin', reused.familyId);
        res.json({ success: true, accessToken: replacement.accessToken });
        return;
      }
    }
    if (reused?.familyId) {
      await RefreshToken.updateMany({ familyId: reused.familyId, revokedAt: null }, { $set: { revokedAt: new Date() } });
    }
    res.status(401).json({ success: false, message: 'Refresh session invalid.', code: 'REFRESH_INVALID' });
    return;
  }

  const user = await User.findById(record.user).select('role isActive isBlocked tokenVersion').lean();
  if (!user || !user.isActive || user.isBlocked) {
    res.status(401).json({ success: false, message: 'Refresh session invalid.', code: 'REFRESH_INVALID' });
    return;
  }

  const accessToken = issueAccessToken(
    String(user._id),
    user.role as 'customer' | 'sakhi' | 'admin',
    Number((user as { tokenVersion?: number }).tokenVersion ?? 0)
  );
  await RefreshToken.create({
    user: user._id,
    tokenHash: nextRefreshHash,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60_000),
    familyId: record.familyId
  });
  res.cookie('refreshToken', nextRefreshToken, refreshCookieOptions());
  res.json({ success: true, accessToken });
}));

authRouter.post('/logout', asyncHandler(async (req, res) => {
  const presented = req.cookies?.refreshToken;
  if (typeof presented === 'string' && presented) await RefreshToken.updateMany({ tokenHash: hashToken(presented), revokedAt: null }, { $set: { revokedAt: new Date() } });
  res.clearCookie('refreshToken', { ...refreshCookieOptions(), maxAge: undefined });
  res.json({ success: true, message: 'Logged out.' });
}));

authRouter.post('/logout-all', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth!;
  await RefreshToken.updateMany({ user: auth.userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await User.updateOne({ _id: auth.userId }, { $inc: { tokenVersion: 1 } });
  await writeAudit({ actor: auth.userId, action: 'auth.logout-all', entity: 'User', entityId: auth.userId, ip: req.ip });
  res.clearCookie('refreshToken', { ...refreshCookieOptions(), maxAge: undefined });
  res.json({ success: true, message: 'All sessions revoked.' });
}));

authRouter.get('/me', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const user = await User.findById(auth.userId);
  if (!user || !user.isActive || user.isBlocked) {
    res.status(403).json({ success: false, message: 'Account unavailable.', code: 'ACCOUNT_UNAVAILABLE' });
    return;
  }
  res.json({ success: true, data: safeUser(user) });
}));

authRouter.patch('/profile/avatar', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const input = profileAvatarSchema.parse(req.body);
  const user = await User.findById(auth.userId);
  if (!user || !user.isActive || user.isBlocked) {
    res.status(403).json({ success: false, message: 'Account unavailable.', code: 'ACCOUNT_UNAVAILABLE' });
    return;
  }
  user.avatar = input.avatar;
  await user.save();
  res.json({ success: true, data: safeUser(user) });
}));

const updateMeHandler = asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const input = z.object({
    name: z.string().trim().min(2).max(100).optional(),
    language: z.enum(['hi', 'mr', 'en']).optional()
  }).strict().parse(req.body);
  const user = await User.findById(auth.userId);
  if (!user || !user.isActive || user.isBlocked) {
    res.status(403).json({ success: false, message: 'Account unavailable.', code: 'ACCOUNT_UNAVAILABLE' });
    return;
  }
  if (input.name !== undefined) user.name = input.name;
  if (input.language !== undefined) user.language = input.language;
  await user.save();
  res.json({ success: true, data: safeUser(user) });
});

authRouter.patch('/me', requireAuth, updateMeHandler);
