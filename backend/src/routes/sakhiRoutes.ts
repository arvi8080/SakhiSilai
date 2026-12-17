import { Router } from 'express';
import { z } from 'zod';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { User } from '../models/User.js';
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
    skills: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
    capacityPerWeek: z.number().int().min(0).max(200).optional()
  }).parse(req.body);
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

sakhiRouter.patch('/:id/approval', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const input = z.object({ isApproved: z.boolean() }).parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findByIdAndUpdate(req.params.id, { $set: { isApproved: input.isApproved } }, { new: true });
  if (!profile) {
    res.status(404).json({ success: false, message: 'Sakhi profile not found.', code: 'NOT_FOUND' });
    return;
  }
  await User.findByIdAndUpdate(profile.user, { $set: { isActive: input.isApproved } });
  await writeAudit({ actor: auth.userId, action: 'sakhi.approval', entity: 'SakhiProfile', entityId: String(profile._id), ip: req.ip, meta: { isApproved: input.isApproved } });
  res.json({ success: true, data: profile });
}));

sakhiRouter.patch('/:id/block', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const input = z.object({ isBlocked: z.boolean() }).parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findById(req.params.id);
  if (!profile) {
    res.status(404).json({ success: false, message: 'Sakhi profile not found.', code: 'NOT_FOUND' });
    return;
  }
  await User.findByIdAndUpdate(profile.user, { $set: { isBlocked: input.isBlocked } });
  await writeAudit({ actor: auth.userId, action: 'sakhi.block', entity: 'SakhiProfile', entityId: String(profile._id), ip: req.ip, meta: { isBlocked: input.isBlocked } });
  res.json({ success: true, data: profile });
}));

sakhiRouter.put('/me/prices', requireAuth, requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  const inputSchema = z.object({
    prices: z.array(z.object({
      serviceId: z.string().regex(/^[a-f0-9]{24}$/i),
      price: z.number().finite().min(0).max(100000),
      isActive: z.boolean().optional().default(true),
      estimatedDays: z.number().int().min(1).max(365).optional()
    }).strict()).min(1).max(100)
  }).strict();
  const input = inputSchema.parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findOne({ user: auth.userId });
  if (!profile) {
    res.status(404).json({ success: false, message: 'Sakhi profile not found.', code: 'NOT_FOUND' });
    return;
  }
  const saved = [];
  for (const item of input.prices) {
    const service = await Service.findById(item.serviceId).lean();
    if (!service) {
      res.status(404).json({ success: false, message: 'Service not found.', code: 'NOT_FOUND' });
      return;
    }
    if (item.price < Number(service.priceMin) || item.price > Number(service.priceMax)) {
      res.status(400).json({
        success: false,
        message: `Allowed range is ₹${service.priceMin}–₹${service.priceMax}.`,
        code: 'PRICE_OUT_OF_BAND'
      });
      return;
    }
    saved.push(await SakhiServicePrice.findOneAndUpdate(
      { sakhi: auth.userId, service: item.serviceId },
      { $set: { price: item.price, isActive: item.isActive, ...(item.estimatedDays !== undefined ? { estimatedDays: item.estimatedDays } : {}) } },
      { upsert: true, new: true, runValidators: true }
    ));
  }
  res.json({ success: true, data: saved });
}));

sakhiRouter.get('/me/prices', requireAuth, requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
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
