import { Router } from 'express';
import { z } from 'zod';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { User } from '../models/User.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { asyncHandler, requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { writeAudit } from '../services/auditService.js';
import { Service } from '../models/Domain.js';
import { SakhiServicePrice } from '../models/SakhiServicePrice.js';

export const sakhiRouter = Router();

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  approved: z.enum(['true', 'false']).optional()
});

const tailorApplicationSchema = z.object({
  bio: z.string().trim().min(1).max(2000),
  experienceYears: z.number().int().min(0).max(60),
  startingPrice: z.number().finite().min(100).max(100000),
  skills: z.array(z.string().trim().min(1).max(100)).max(30).default([])
}).strict();

sakhiRouter.post('/applications', requireAuth, requireRole('customer'), asyncHandler(async (req, res) => {
  const input = tailorApplicationSchema.parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const user = await User.findById(auth.userId).lean();
  if (!user || !user.isActive || user.isBlocked) {
    res.status(403).json({ success: false, message: 'Account unavailable.', code: 'ACCOUNT_UNAVAILABLE' });
    return;
  }
  if (![user.village, user.district, user.state].every(value => typeof value === 'string' && value.trim())) {
    res.status(400).json({
      success: false,
      message: 'Please add your village, district, and state to your account before applying.',
      code: 'PROFILE_LOCATION_REQUIRED'
    });
    return;
  }

  const existing = await SakhiProfile.findOne({ user: user._id });
  if (existing?.isApproved || existing?.applicationStatus === 'approved') {
    res.status(409).json({ success: false, message: 'This account already has an approved tailor profile.', code: 'APPLICATION_ALREADY_APPROVED' });
    return;
  }
  if (existing && (existing.applicationStatus === 'pending' || existing.applicationStatus == null)) {
    res.status(409).json({ success: false, message: 'A tailor application is already pending for this account.', code: 'APPLICATION_ALREADY_PENDING' });
    return;
  }

  const applicationFields = {
    applicantName: user.name,
    applicantPhone: user.phone,
    applicantEmail: user.email,
    village: user.village || '',
    district: user.district || '',
    state: user.state || '',
    bio: input.bio,
    experienceYears: input.experienceYears,
    startingPrice: input.startingPrice,
    skills: input.skills,
    capacityPerWeek: 5,
    isApproved: false,
    applicationStatus: 'pending'
  };

  try {
    const application = existing
      ? await SakhiProfile.findOneAndUpdate(
        { _id: existing._id, applicationStatus: 'rejected' },
        { $set: applicationFields },
        { new: true, runValidators: true }
      )
      : await SakhiProfile.create({ user: user._id, ...applicationFields });
    if (!application) {
      res.status(409).json({ success: false, message: 'A tailor application is already pending for this account.', code: 'APPLICATION_ALREADY_PENDING' });
      return;
    }
    const createdAt = application.createdAt ? new Date(application.createdAt).toISOString() : new Date().toISOString();
    res.status(201).json({
      success: true,
      data: {
        id: String(application._id),
        userId: String(user._id),
        name: user.name,
        phone: user.phone,
        email: user.email,
        avatar: '',
        state: application.state,
        district: application.district,
        village: application.village,
        addressApprox: application.areaLabel || '',
        bio: application.bio,
        experienceYears: application.experienceYears,
        rating: application.rating,
        reviewCount: application.ratingCount,
        completedOrdersCount: application.completedOrders,
        availability: 'available',
        maxActiveOrders: application.capacityPerWeek,
        currentActiveOrders: application.reservedCount,
        servicesOffered: [],
        startingPrice: application.startingPrice,
        estCompletionDays: 3,
        skills: application.skills,
        galleryImages: [],
        isVerified: false,
        applicationStatus: application.applicationStatus,
        joinedDate: createdAt.slice(0, 10)
      }
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      res.status(409).json({ success: false, message: 'A tailor application is already pending for this account.', code: 'APPLICATION_ALREADY_PENDING' });
      return;
    }
    throw error;
  }
}));

sakhiRouter.get('/', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const { page, limit, approved } = paginationSchema.parse(req.query);
  const filter = approved ? { isApproved: approved === 'true' } : {};
  const [items, total] = await Promise.all([
    SakhiProfile.find(filter).populate('user', 'name phone email role isActive isBlocked language').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    SakhiProfile.countDocuments(filter)
  ]);
  res.json({ success: true, data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

sakhiRouter.get('/me', requireAuth, requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findOne({ user: auth.userId }).populate('user', 'name phone email role isActive isBlocked language');
  if (!profile) {
    res.status(404).json({ success: false, message: 'Sakhi profile not found.', code: 'NOT_FOUND' });
    return;
  }
  res.json({ success: true, data: profile });
}));

sakhiRouter.patch('/me', requireAuth, requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  const input = z.object({
    village: z.string().trim().min(1).max(100).optional(),
    district: z.string().trim().min(1).max(100).optional(),
    state: z.string().trim().min(1).max(100).optional(),
    fullAddress: z.string().trim().min(5).max(500).optional(),
    availability: z.enum(['available', 'limited', 'unavailable']).optional(),
    skills: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
    capacityPerWeek: z.number().int().min(0).max(200).optional()
  }).strict().parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findOneAndUpdate(
    { user: auth.userId },
    { $set: input },
    { new: true, runValidators: true }
  );
  if (!profile) {
    res.status(404).json({ success: false, message: 'Sakhi profile not found.', code: 'NOT_FOUND' });
    return;
  }
  res.json({ success: true, data: profile });
}));

sakhiRouter.get('/:id/services', asyncHandler(async (req, res) => {
  const profile = await SakhiProfile.findOne({ _id: req.params.id, isApproved: true }).lean();
  if (!profile) {
    res.status(404).json({ success: false, message: 'Sakhi profile not found.', code: 'NOT_FOUND' });
    return;
  }
  const user = await User.findOne({
    _id: profile.user,
    role: 'sakhi',
    isActive: true,
    isBlocked: { $ne: true }
  }).select('_id').lean();
  if (!user) {
    res.status(404).json({ success: false, message: 'Sakhi profile not found.', code: 'NOT_FOUND' });
    return;
  }

  const prices = await SakhiServicePrice.find({
    sakhi: user._id,
    isActive: true,
    price: { $gt: 0 }
  }).lean();
  const services = await Service.find({
    _id: { $in: prices.map(price => price.service) },
    isActive: true
  }).lean();
  const servicesById = new Map(services.map(service => [String(service._id), service]));
  const data = prices.flatMap(price => {
    const service = servicesById.get(String(price.service));
    const value = Number(price.price);
    const minimum = Number(service?.priceMin);
    const maximum = Number(service?.priceMax);
    if (
      !service || !Number.isFinite(value) || value <= 0 ||
      !Number.isFinite(minimum) || !Number.isFinite(maximum) ||
      value < minimum || value > maximum
    ) return [];
    return [{
      serviceId: String(service._id),
      name: service.name,
      category: service.category,
      price: value,
      priceMin: minimum,
      priceMax: maximum,
      estimatedDays: price.estimatedDays || service.estimatedDays
    }];
  });
  res.json({ success: true, data });
}));

sakhiRouter.patch('/:id/approval', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const input = z.object({ isApproved: z.boolean() }).strict().parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findByIdAndUpdate(req.params.id, {
    $set: {
      isApproved: input.isApproved,
      applicationStatus: input.isApproved ? 'approved' : 'rejected'
    }
  }, { returnDocument: 'after' });
  if (!profile) {
    res.status(404).json({ success: false, message: 'Sakhi profile not found.', code: 'NOT_FOUND' });
    return;
  }
  const targetRole = input.isApproved ? 'sakhi' : 'customer';
  const changed = await User.findOneAndUpdate(
    { _id: profile.user, role: { $ne: targetRole } },
    { $set: { role: targetRole }, $inc: { tokenVersion: 1 } },
    { returnDocument: 'after' }
  );
  if (changed) {
    await RefreshToken.updateMany(
      { user: profile.user, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }
  await writeAudit({ actor: auth.userId, action: 'sakhi.approval', entity: 'SakhiProfile', entityId: String(profile._id), ip: req.ip, meta: { isApproved: input.isApproved } });
  res.json({ success: true, data: profile });
}));

sakhiRouter.patch('/:id/block', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const input = z.object({ isBlocked: z.boolean() }).strict().parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findById(req.params.id);
  if (!profile) {
    res.status(404).json({ success: false, message: 'Sakhi profile not found.', code: 'NOT_FOUND' });
    return;
  }
  const changed = await User.findOneAndUpdate(
    { _id: profile.user, isBlocked: { $ne: input.isBlocked } },
    { $set: { isBlocked: input.isBlocked }, $inc: { tokenVersion: 1 } },
    { returnDocument: 'after' }
  );
  if (changed) {
    await RefreshToken.updateMany(
      { user: profile.user, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }
  await writeAudit({ actor: auth.userId, action: 'sakhi.block', entity: 'SakhiProfile', entityId: String(profile._id), ip: req.ip, meta: { isBlocked: input.isBlocked } });
  res.json({ success: true, data: profile });
}));

sakhiRouter.put('/me/prices', requireAuth, requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  const inputSchema = z.object({
    prices: z.array(z.object({
      serviceId: z.string().regex(/^[a-f0-9]{24}$/i),
      price: z.number().finite().min(1).max(100000),
      isActive: z.boolean().optional().default(true),
      estimatedDays: z.number().int().min(1).max(365).optional()
    }).strict()).min(1).max(100)
  }).strict().superRefine((input, context) => {
    const serviceIds = input.prices.map(item => item.serviceId.toLowerCase());
    if (new Set(serviceIds).size !== serviceIds.length) {
      context.addIssue({ code: 'custom', message: 'A service can only appear once per update.', path: ['prices'] });
    }
  });
  const input = inputSchema.parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findOne({ user: auth.userId, isApproved: true });
  if (!profile) {
    res.status(403).json({ success: false, message: 'Only an approved Sakhi can manage service prices.', code: 'SAKHI_APPROVAL_REQUIRED' });
    return;
  }
  const services = await Service.find({
    _id: { $in: input.prices.map(item => item.serviceId) },
    isActive: true
  }).lean();
  const servicesById = new Map(services.map(service => [String(service._id), service]));
  for (const item of input.prices) {
    const service = servicesById.get(item.serviceId);
    if (!service) {
      res.status(404).json({ success: false, message: 'Service not found or inactive.', code: 'SERVICE_NOT_FOUND' });
      return;
    }
    if (item.price <= 0 || item.price < Number(service.priceMin) || item.price > Number(service.priceMax)) {
      res.status(400).json({
        success: false,
        message: `Allowed range is ₹${service.priceMin}–₹${service.priceMax}.`,
        code: 'PRICE_OUT_OF_BAND'
      });
      return;
    }
  }
  const saved = await Promise.all(input.prices.map(item => SakhiServicePrice.findOneAndUpdate(
      { sakhi: auth.userId, service: item.serviceId },
      { $set: { price: item.price, isActive: item.isActive, ...(item.estimatedDays !== undefined ? { estimatedDays: item.estimatedDays } : {}) } },
      { upsert: true, new: true, runValidators: true }
    )));
  res.json({ success: true, data: saved });
}));

sakhiRouter.get('/me/prices', requireAuth, requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findOne({ user: auth.userId, isApproved: true }).lean();
  if (!profile) {
    res.status(403).json({ success: false, message: 'Only an approved Sakhi can manage service prices.', code: 'SAKHI_APPROVAL_REQUIRED' });
    return;
  }
  const [services, prices] = await Promise.all([
    Service.find({ isActive: true }).sort({ category: 1 }).lean(),
    SakhiServicePrice.find({ sakhi: auth.userId }).lean()
  ]);
  res.json({
    success: true,
    data: services.map(service => {
      const price = prices.find(item => String(item.service) === String(service._id));
      return {
        serviceId: String(service._id),
        name: service.name,
        category: service.category,
        priceMin: service.priceMin,
        priceMax: service.priceMax,
        estimatedDays: service.estimatedDays,
        price: price?.price ?? null,
        isActive: price?.isActive ?? false
      };
    })
  });
}));

sakhiRouter.patch('/me/service-area', requireAuth, requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  const input = z.object({
    servicePincodes: z.array(z.string().regex(/^\d{6}$/)).max(100),
    areaLabel: z.string().trim().max(200).optional()
  }).strict().parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findOneAndUpdate(
    { user: auth.userId },
    { $set: input },
    { new: true, runValidators: true }
  );
  if (!profile) {
    res.status(404).json({ success: false, message: 'Sakhi profile not found.', code: 'NOT_FOUND' });
    return;
  }
  res.json({ success: true, data: profile });
}));
