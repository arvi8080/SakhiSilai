import { Router } from 'express';
import { z } from 'zod';
import { Service } from '../models/Domain.js';
import { asyncHandler, requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { CommissionConfig } from '../models/CommissionConfig.js';
import { writeAudit } from '../services/auditService.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { User } from '../models/User.js';
import { SakhiServicePrice } from '../models/SakhiServicePrice.js';
import { rateLimit } from '../middleware/rateLimit.js';

export const categoryRouter = Router();

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});
const serviceSchema = z.object({
  name: z.object({
    hi: z.string().trim().min(1).max(100),
    en: z.string().trim().min(1).max(100),
    mr: z.string().trim().min(1).max(100)
  }),
  category: z.string().trim().min(1).max(100),
  priceMin: z.number().finite().min(0).max(100000),
  priceMax: z.number().finite().min(0).max(100000),
  description: z.object({ hi: z.string(), en: z.string(), mr: z.string() }).optional(),
  estimatedDays: z.number().int().min(1).max(365),
  isActive: z.boolean().optional()
}).refine(value => value.priceMin <= value.priceMax, {
  message: 'priceMax must be greater than or equal to priceMin',
  path: ['priceMax']
});

const publicSakhisSchema = z.object({ pincode: z.string().regex(/^\d{6}$/) });
const publicSakhiLimit = rateLimit(60, 60_000);

categoryRouter.get('/:id/sakhis', publicSakhiLimit, asyncHandler(async (req, res) => {
  const input = publicSakhisSchema.parse(req.query);
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) {
    res.status(400).json({ success: false, message: 'Invalid service id.', code: 'INVALID_ID' });
    return;
  }
  const service = await Service.findOne({ _id: req.params.id, isActive: true }).lean();
  if (!service) {
    res.status(404).json({ success: false, message: 'Service not found.', code: 'NOT_FOUND' });
    return;
  }
  const prices = await SakhiServicePrice.find({ service: service._id, isActive: true }).lean();
  const userIds = prices.map(price => price.sakhi);
  const profiles = await SakhiProfile.find({
    user: { $in: userIds },
    isApproved: true,
    servicePincodes: input.pincode,
    $expr: { $lt: [{ $ifNull: ['$reservedCount', 0] }, '$capacityPerWeek'] }
  }).lean();
  const users = await User.find({ _id: { $in: profiles.map(profile => profile.user) }, role: 'sakhi', isActive: true, isBlocked: { $ne: true } }).lean();
  const allowedUsers = new Set(users.map(user => String(user._id)));
  const data = profiles
    .filter(profile => allowedUsers.has(String(profile.user)) && (Number(profile.capacityPerWeek) || 0) > 0)
    .map(profile => {
      const price = prices.find(item => String(item.sakhi) === String(profile.user));
      const user = users.find(item => String(item._id) === String(profile.user));
      if (!price) return null;
      return {
        sakhiId: String(profile._id),
        name: String(user?.name || '').trim().split(/\s+/)[0],
        village: profile.village,
        rating: profile.rating,
        ratingCount: profile.ratingCount,
        completedOrders: profile.completedOrders,
        price: price.price,
        estimatedDays: price.estimatedDays || service.estimatedDays
      };
    })
    .filter(Boolean)
    .sort((a: any, b: any) => (b.rating - a.rating) || (a.price - b.price));
  res.json({ success: true, data });
}));

categoryRouter.get('/all', requireAuth, requireRole('admin'), asyncHandler(async (_req, res) => {
  const items = await Service.find().sort({ createdAt: -1 }).lean();
  res.json({ success: true, data: items });
}));

categoryRouter.get('/', asyncHandler(async (req, res) => {
  const { page, limit } = paginationSchema.parse(req.query);
  const filter = { isActive: true };
  const [items, total] = await Promise.all([
    Service.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Service.countDocuments(filter)
  ]);
  res.json({ success: true, data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

categoryRouter.post('/', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const input = serviceSchema.parse(req.body);
  const service = await Service.create(input);
  const auth = (req as AuthenticatedRequest).auth!;
  await writeAudit({ actor: auth.userId, action: 'service.create', entity: 'Service', entityId: String(service._id), ip: req.ip });
  res.status(201).json({ success: true, data: service });
}));

categoryRouter.patch('/:id', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const input = serviceSchema.partial().parse(req.body);
  if (input.priceMin !== undefined && input.priceMax !== undefined && input.priceMin > input.priceMax) {
    res.status(400).json({ success: false, message: 'priceMax must be greater than or equal to priceMin', code: 'INVALID_PRICE_BAND' });
    return;
  }
  const service = await Service.findByIdAndUpdate(req.params.id, { $set: input }, { new: true, runValidators: true });
  if (!service) {
    res.status(404).json({ success: false, message: 'Service not found.', code: 'NOT_FOUND' });
    return;
  }
  res.json({ success: true, data: service });
}));

categoryRouter.delete('/:id', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const service = await Service.findByIdAndUpdate(req.params.id, { $set: { isActive: false } }, { new: true });
  if (!service) {
    res.status(404).json({ success: false, message: 'Service not found.', code: 'NOT_FOUND' });
    return;
  }
  res.json({ success: true, data: service });
}));

categoryRouter.put('/commission', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const input = z.object({ percent: z.number().finite().min(0).max(100) }).parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  await CommissionConfig.create({ percent: input.percent, updatedBy: auth.userId });
  await writeAudit({ actor: auth.userId, action: 'commission.update', entity: 'CommissionConfig', entityId: 'default', ip: req.ip, meta: { percent: input.percent } });
  res.json({ success: true, data: { percent: input.percent } });
}));
