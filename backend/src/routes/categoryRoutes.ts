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
const serviceFields = {
  name: z.object({
    hi: z.string().trim().min(1).max(100),
    en: z.string().trim().min(1).max(100),
    mr: z.string().trim().min(1).max(100)
  }).strict(),
  category: z.string().trim().min(1).max(100),
  priceMin: z.number().finite().min(1).max(100000),
  priceMax: z.number().finite().min(1).max(100000),
  description: z.object({ hi: z.string(), en: z.string(), mr: z.string() }).strict().optional(),
  estimatedDays: z.number().int().min(1).max(365),
  isActive: z.boolean().optional()
};
const serviceSchema = z.object(serviceFields).strict().refine(value => value.priceMin <= value.priceMax, {
  message: 'priceMax must be greater than or equal to priceMin',
  path: ['priceMax']
});
const serviceUpdateSchema = z.object({
  name: serviceFields.name.optional(),
  category: serviceFields.category.optional(),
  priceMin: serviceFields.priceMin.optional(),
  priceMax: serviceFields.priceMax.optional(),
  description: serviceFields.description,
  estimatedDays: serviceFields.estimatedDays.optional(),
  isActive: serviceFields.isActive,
  confirmOutOfBand: z.boolean().optional()
}).strict()
  .refine(value => {
    const keys = Object.keys(value).filter(key => key !== 'confirmOutOfBand');
    return keys.length > 0;
  }, 'At least one service field is required')
  .refine(value => value.priceMin === undefined || value.priceMax === undefined || value.priceMin <= value.priceMax, {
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
  const weekStart = new Date();
  weekStart.setUTCHours(0, 0, 0, 0);
  weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
  const profiles = await SakhiProfile.find({
    user: { $in: userIds },
    isApproved: true,
    availability: { $ne: 'unavailable' },
    servicePincodes: input.pincode,
    $expr: {
      $or: [
        { $ne: ['$reservationWeekStart', weekStart] },
        { $lt: [{ $ifNull: ['$reservedCount', 0] }, { $ifNull: ['$capacityPerWeek', 0] }] }
      ]
    }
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
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) {
    res.status(400).json({ success: false, message: 'Invalid id.', code: 'INVALID_ID' });
    return;
  }
  const { confirmOutOfBand, ...updates } = serviceUpdateSchema.parse(req.body);
  const current = await Service.findById(req.params.id).lean();
  if (!current) {
    res.status(404).json({ success: false, message: 'Service not found.', code: 'NOT_FOUND' });
    return;
  }
  const priceMin = updates.priceMin ?? Number(current.priceMin);
  const priceMax = updates.priceMax ?? Number(current.priceMax);
  if (priceMin > priceMax) {
    res.status(400).json({ success: false, message: 'priceMax must be greater than or equal to priceMin', code: 'INVALID_PRICE_BAND' });
    return;
  }
  const bandChanged = (updates.priceMin !== undefined && Number(updates.priceMin) !== Number(current.priceMin))
    || (updates.priceMax !== undefined && Number(updates.priceMax) !== Number(current.priceMax));
  let affectedSakhiCount = 0;
  if (bandChanged) {
    const affectedSakhiIds = await SakhiServicePrice.distinct('sakhi', {
      service: current._id,
      isActive: true,
      $or: [{ price: { $lt: priceMin } }, { price: { $gt: priceMax } }]
    });
    affectedSakhiCount = affectedSakhiIds.length;
    if (affectedSakhiCount > 0 && !confirmOutOfBand) {
      res.status(409).json({
        success: false,
        message: `${affectedSakhiCount} active Sakhi${affectedSakhiCount === 1 ? ' rate falls' : ' rates fall'} outside this price band. Confirm to update anyway or ask those Sakhis to update their rates first.`,
        code: 'ACTIVE_SAKHI_RATES_OUT_OF_BAND',
        affectedSakhiCount
      });
      return;
    }
  }
  const service = await Service.findByIdAndUpdate(req.params.id, { $set: updates }, { returnDocument: 'after', runValidators: true });
  if (!service) {
    res.status(404).json({ success: false, message: 'Service not found.', code: 'NOT_FOUND' });
    return;
  }
  const auth = (req as AuthenticatedRequest).auth!;
  await writeAudit({ actor: auth.userId, action: 'service.update', entity: 'Service', entityId: String(service._id), ip: req.ip, ...(affectedSakhiCount > 0 ? { meta: { affectedSakhiCount, confirmOutOfBand: true } } : {}) });
  res.json({ success: true, data: service, ...(affectedSakhiCount > 0 ? { affectedSakhiCount } : {}) });
}));

categoryRouter.delete('/:id', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) {
    res.status(400).json({ success: false, message: 'Invalid id.', code: 'INVALID_ID' });
    return;
  }
  const service = await Service.findByIdAndUpdate(req.params.id, { $set: { isActive: false } }, { returnDocument: 'after' });
  if (!service) {
    res.status(404).json({ success: false, message: 'Service not found.', code: 'NOT_FOUND' });
    return;
  }
  const auth = (req as AuthenticatedRequest).auth!;
  await writeAudit({ actor: auth.userId, action: 'service.deactivate', entity: 'Service', entityId: String(service._id), ip: req.ip });
  res.json({ success: true, data: service });
}));

categoryRouter.put('/commission', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const input = z.object({ percent: z.number().finite().min(0).max(100) }).strict().parse(req.body);
  if (input.percent !== 0) {
    res.status(400).json({ success: false, message: 'Platform commission is fixed at 0%.', code: 'COMMISSION_FIXED_AT_ZERO' });
    return;
  }
  const auth = (req as AuthenticatedRequest).auth!;
  await CommissionConfig.create({ percent: input.percent, updatedBy: auth.userId });
  await writeAudit({ actor: auth.userId, action: 'commission.update', entity: 'CommissionConfig', entityId: 'default', ip: req.ip, meta: { percent: input.percent } });
  res.json({ success: true, data: { percent: input.percent } });
}));
