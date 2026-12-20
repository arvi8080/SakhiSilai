import { Router } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { Order } from '../models/Order.js';
import { Service } from '../models/Domain.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { User } from '../models/User.js';
import { asyncHandler, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { canTransition, normalizeOrderStatus, type OrderStatus, type OrderRole } from '../config/orderStateMachine.js';
import { getCommissionPercent } from '../services/commissionService.js';
import { writeAudit } from '../services/auditService.js';
import { SakhiServicePrice } from '../models/SakhiServicePrice.js';
import { TailorDesign } from '../models/TailorDesign.js';
import { PaymentIntent } from '../models/PaymentIntent.js';
import { rateLimit } from '../middleware/rateLimit.js';

export const orderRouter = Router();

const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
const orderItemSchema = z.object({
  quantity: z.number().int().min(1).max(100),
  designId: z.string().trim().min(1).max(100).optional(),
  title: z.string().trim().min(1).max(100).optional()
}).strict();
const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum([
    'requested', 'assigned', 'accepted', 'fabric_received', 'cutting_started',
    'stitching', 'quality_check', 'ready', 'delivered', 'completed', 'cancelled',
    'placed', 'rejected'
  ]).optional()
});
const createOrderSchema = z.object({
  serviceId: objectId.optional(),
  sakhiId: objectId,
  deliveryPincode: z.string().regex(/^\d{6}$/),
  items: z.array(orderItemSchema).min(1).max(20),
  measurements: z.record(z.string(), z.unknown()),
  fabricProvidedBy: z.enum(['customer', 'sakhi']),
  referenceImages: z.array(z.string().url()).max(5).optional().default([]),
  deadline: z.string().datetime().refine(value => Date.parse(value) > Date.now(), 'Required date must be in the future.'),
  deliveryAddress: z.string().trim().min(5).max(500),
  notes: z.string().trim().max(2000).optional()
}).strict().refine(input => Boolean(input.serviceId) || input.items.every(item => Boolean(item.designId)), {
  message: 'A service or a selected design is required to calculate the order price.',
  path: ['serviceId']
});
const quoteSchema = z.object({
  serviceId: objectId.optional(),
  sakhiId: objectId,
  designId: z.string().trim().min(1).max(100).optional(),
  pincode: z.string().regex(/^\d{6}$/),
  quantity: z.number().int().min(1).max(100)
}).strict().refine(input => Boolean(input.serviceId) || Boolean(input.designId), {
  message: 'A service or a selected design is required to calculate the order price.',
  path: ['serviceId']
});
const transitionSchema = z.object({
  status: z.enum([
    'requested', 'assigned', 'accepted', 'fabric_received', 'cutting_started',
    'stitching', 'quality_check', 'ready', 'delivered', 'completed', 'cancelled'
  ]),
  note: z.string().trim().max(1000).optional()
}).strict();

function safeRole(role: string): OrderRole {
  return role === 'admin' ? 'admin' : role === 'sakhi' || role === 'tailor' ? 'sakhi' : 'customer';
}

async function visibleOrder(order: any, role: string) {
  const value = typeof order?.toObject === 'function' ? order.toObject() : JSON.parse(JSON.stringify(order));
  value.status = normalizeOrderStatus(String(value.status ?? '')) ?? value.status;
  value.paymentStatus ??= value.paymentMethod === 'upi' || value.paymentMethod === 'partial_advance'
    ? 'online_pending'
    : (Number(value.advancePaid ?? 0) > 0 ? 'advance_paid' : 'cash_pending');
  if (Array.isArray(value.statusHistory)) {
    value.statusHistory = value.statusHistory.map((entry: Record<string, unknown>) => ({
      ...entry,
      status: normalizeOrderStatus(String(entry.status ?? '')) ?? entry.status
    }));
  }
  if (role === 'customer') {
    delete value.commissionPercent;
    delete value.commissionAmount;
    delete value.sakhiAmount;
    delete value.payout;
    delete value.sakhiPhone;
    delete value.sakhiAddress;
    if (value.sakhi) {
      const profile = await SakhiProfile.findById(value.sakhi).select('user fullAddress village').lean();
      if (profile) {
        const user = await User.findById(profile.user).select('name phone').lean();
        if (user?.name) value.sakhiName = user.name;
        if (profile.village) value.sakhiVillage = profile.village;
        if (['accepted', 'fabric_received', 'cutting_started', 'stitching', 'quality_check', 'ready', 'delivered', 'completed'].includes(value.status)) {
          if (user?.phone) value.sakhiPhone = user.phone;
          if (profile.fullAddress) value.sakhiAddress = profile.fullAddress;
        }
      }
    }
  }
  if (role === 'sakhi' || role === 'tailor') {
    delete value.commissionPercent;
    delete value.commissionAmount;
    delete value.advancePaid;
  }
  return value;
}

class OrderPricingError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string
  ) {
    super(message);
  }
}

function getWeekStart() {
  const weekStart = new Date();
  weekStart.setUTCHours(0, 0, 0, 0);
  weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
  return weekStart;
}

async function calculateOrderPricing(input: {
  serviceId?: string;
  sakhiId: string;
  deliveryPincode: string;
  items: Array<z.infer<typeof orderItemSchema>>;
}) {
  const profile = await SakhiProfile.findOne({ _id: input.sakhiId, isApproved: true }).lean();
  if (!profile || !profile.servicePincodes?.includes(input.deliveryPincode)) {
    throw new OrderPricingError('This Sakhi does not serve the order pincode.', 400, 'SAKHI_PINCODE_MISMATCH');
  }
  const sakhiUser = await User.findOne({
    _id: profile.user,
    role: 'sakhi',
    isActive: true,
    isBlocked: { $ne: true }
  }).lean();
  if (!sakhiUser) {
    throw new OrderPricingError('Sakhi is unavailable.', 400, 'SAKHI_UNAVAILABLE');
  }
  const currentWeekStart = getWeekStart().getTime();
  const profileWeekStart = profile.reservationWeekStart
    ? new Date(profile.reservationWeekStart).getTime()
    : null;
  const reservedCount = profileWeekStart === currentWeekStart ? Number(profile.reservedCount) || 0 : 0;
  if ((Number(profile.capacityPerWeek) || 0) <= reservedCount) {
    throw new OrderPricingError('Sakhi has reached weekly capacity.', 409, 'SAKHI_CAPACITY_FULL');
  }

  const designIds = input.items.flatMap(item => item.designId ? [item.designId] : []);
  const designs = designIds.length
    ? await TailorDesign.find({
      id: { $in: designIds },
      tailorId: String(profile._id),
      isAvailable: true
    }).lean()
    : [];
  const designsById = new Map(designs.map(design => [design.id, design]));
  if (designsById.size !== new Set(designIds).size) {
    throw new OrderPricingError('A selected design is unavailable for this tailor.', 400, 'DESIGN_UNAVAILABLE');
  }

  const linkedServiceIds = [...new Set(designs
    .map(design => design.serviceId ? String(design.serviceId) : '')
    .filter(Boolean))];
  if (linkedServiceIds.length > 1 || (
    input.serviceId && linkedServiceIds.some(serviceId => serviceId !== input.serviceId)
  )) {
    throw new OrderPricingError('The selected service does not match this design.', 400, 'DESIGN_SERVICE_MISMATCH');
  }
  const serviceId = input.serviceId || linkedServiceIds[0];
  const service = serviceId
    ? await Service.findOne({ _id: serviceId, isActive: true }).lean()
    : null;
  if (serviceId && !service) {
    throw new OrderPricingError('Service not found or inactive.', 404, 'SERVICE_NOT_FOUND');
  }
  if (!service && designIds.length !== input.items.length) {
    throw new OrderPricingError('Select a design or an active stitching service with a current rate.', 400, 'PRICE_UNAVAILABLE');
  }

  let sakhiPrice = null;
  let stitchingRate: number | null = null;
  if (service) {
    const min = Number(service.priceMin);
    const max = Number(service.priceMax);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || min > max) {
      throw new OrderPricingError('This service does not have a valid price range.', 400, 'PRICE_UNAVAILABLE');
    }
    sakhiPrice = await SakhiServicePrice.findOne({
      sakhi: profile.user,
      service: service._id,
      isActive: true
    }).lean();
    stitchingRate = Number(sakhiPrice?.price);
    if (!Number.isFinite(stitchingRate) || stitchingRate <= 0) {
      throw new OrderPricingError('This Sakhi has no valid active price for the selected service.', 400, 'PRICE_UNAVAILABLE');
    }
    if (stitchingRate < min || stitchingRate > max) {
      throw new OrderPricingError(`Allowed range is ₹${min}–₹${max}.`, 400, 'SAKHI_PRICE_OUT_OF_BAND');
    }
    for (const design of designs) {
      if (!design.serviceId && design.categoryId.toLowerCase() !== service.category.toLowerCase()) {
        throw new OrderPricingError('The selected service does not match this design category.', 400, 'DESIGN_SERVICE_MISMATCH');
      }
    }
  }

  let totalAmount = 0;
  const pricedItems = input.items.map(item => {
    const design = item.designId ? designsById.get(item.designId) : undefined;
    const designPrice = design ? Number(design.price) : null;
    if (design && (!Number.isFinite(designPrice) || Number(designPrice) <= 0)) {
      throw new OrderPricingError('The selected design does not have a valid price.', 400, 'PRICE_UNAVAILABLE');
    }
    if (!design && (!Number.isFinite(stitchingRate) || Number(stitchingRate) <= 0)) {
      throw new OrderPricingError('This Sakhi has no valid active price for the selected service.', 400, 'PRICE_UNAVAILABLE');
    }
    const unitPrice = design ? Number(designPrice) : Number(stitchingRate);
    totalAmount += unitPrice * item.quantity;
    return { ...item, unitPrice };
  });

  const firstDesign = input.items[0].designId ? designsById.get(input.items[0].designId) : undefined;
  if (stitchingRate === null) {
    stitchingRate = firstDesign ? Number(firstDesign.price) : Number(profile.startingPrice);
  }
  if (!Number.isFinite(stitchingRate) || stitchingRate <= 0) {
    throw new OrderPricingError('A valid stitching rate is unavailable.', 400, 'PRICE_UNAVAILABLE');
  }
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new OrderPricingError('A valid order price is unavailable.', 400, 'PRICE_UNAVAILABLE');
  }

  const commissionPercent = await getCommissionPercent();
  const commissionAmount = Math.round((totalAmount * commissionPercent / 100 + Number.EPSILON) * 100) / 100;
  const sakhiAmount = Math.round((totalAmount - commissionAmount) * 100) / 100;

  return {
    profile,
    service,
    sakhiPrice,
    unitPrice: pricedItems[0].unitPrice,
    quantity: pricedItems.reduce((sum, item) => sum + item.quantity, 0),
    deliveryFee: null as number | null,
    estimatedDays: Number(firstDesign?.estDays ?? service?.estimatedDays),
    items: pricedItems,
    totalAmount,
    commissionPercent,
    commissionAmount,
    sakhiAmount
  };
}

async function transitionOwned(req: any, res: any, target: OrderStatus, note?: string) {
  const auth = (req as AuthenticatedRequest).auth!;
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404).json({ success: false, message: 'Order not found.', code: 'NOT_FOUND' });
    return;
  }
  if (auth.role === 'customer') {
    if (String(order.customer) !== auth.userId) {
      res.status(404).json({ success: false, message: 'Order not found.', code: 'NOT_FOUND' });
      return;
    }
  } else if (auth.role !== 'admin') {
    const profile = await SakhiProfile.findOne({ user: auth.userId }).lean();
    if (!profile || String(order.sakhi) !== String(profile._id)) {
      res.status(404).json({ success: false, message: 'Order not found.', code: 'NOT_FOUND' });
      return;
    }
  }
  if (target === 'assigned') {
    res.status(400).json({ success: false, message: 'Use the assignment route to assign an order.', code: 'ASSIGNMENT_REQUIRED' });
    return;
  }
  const currentStatus = normalizeOrderStatus(String(order.status));
  if (!currentStatus || !canTransition(currentStatus, target, safeRole(auth.role))) {
    res.status(409).json({ success: false, message: 'This status transition is not allowed.', code: 'INVALID_TRANSITION' });
    return;
  }
  const update: Record<string, unknown> = {
    $set: target === 'requested' && currentStatus === 'assigned'
      ? { status: 'requested', sakhi: null }
      : { status: target },
    $push: {
      statusHistory: {
        status: target,
        changedBy: new mongoose.Types.ObjectId(auth.userId),
        at: new Date(),
        note
      }
    }
  };
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status },
    update,
    { new: true }
  );
  if (!updated) {
    res.status(409).json({ success: false, message: 'This status transition is not allowed.', code: 'INVALID_TRANSITION' });
    return;
  }
  await writeAudit({
    actor: auth.userId,
    action: `order.status.${target}`,
    entity: 'Order',
    entityId: String(order._id),
    ip: req.ip,
    meta: { from: order.statusHistory.length > 1 ? order.statusHistory.at(-2)?.status : undefined, to: target }
  });
  res.json({ success: true, data: await visibleOrder(updated, auth.role) });
}

const quoteRateLimit = rateLimit(60, 60_000);

orderRouter.post('/quote', quoteRateLimit, requireRole('customer'), asyncHandler(async (req, res) => {
  const input = quoteSchema.parse(req.body);
  try {
    const pricing = await calculateOrderPricing({
      serviceId: input.serviceId,
      sakhiId: input.sakhiId,
      deliveryPincode: input.pincode,
      items: [{ quantity: input.quantity, designId: input.designId }]
    });
    res.json({
      success: true,
      data: {
        unitPrice: pricing.unitPrice,
        quantity: pricing.quantity,
        deliveryFee: pricing.deliveryFee,
        total: pricing.totalAmount,
        estimatedDays: pricing.estimatedDays
      }
    });
  } catch (error) {
    if (error instanceof OrderPricingError) {
      res.status(error.status).json({ success: false, message: error.message, code: error.code });
      return;
    }
    throw error;
  }
}));

orderRouter.post('/', requireRole('customer'), asyncHandler(async (req, res) => {
  const input = createOrderSchema.parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  let pricing: Awaited<ReturnType<typeof calculateOrderPricing>>;
  try {
    pricing = await calculateOrderPricing(input);
  } catch (error) {
    if (error instanceof OrderPricingError) {
      res.status(error.status).json({ success: false, message: error.message, code: error.code });
      return;
    }
    throw error;
  }

  const { profile } = pricing;
  const weekStart = getWeekStart();
  const capacityFilter: any = {
    _id: profile._id,
    $expr: {
      $or: [
        { $ne: ['$reservationWeekStart', weekStart] },
        { $lt: [{ $ifNull: ['$reservedCount', 0] }, { $ifNull: ['$capacityPerWeek', 0] }] }
      ]
    }
  };
  const reserved = await SakhiProfile.findOneAndUpdate(
    capacityFilter,
    [
      { $set: {
        reservationWeekStart: weekStart,
        reservedCount: {
          $cond: [
            { $ne: ['$reservationWeekStart', weekStart] },
            1,
            { $add: [{ $ifNull: ['$reservedCount', 0] }, 1] }
          ]
        }
      } }
    ],
    { new: true, updatePipeline: true }
  );
  if (!reserved) {
    res.status(409).json({ success: false, message: 'Sakhi has reached weekly capacity.', code: 'SAKHI_CAPACITY_FULL' });
    return;
  }
  const now = new Date();

  const order = await Order.create({
    orderNumber: `SK-${new Date().getFullYear()}-${randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`,
    customer: auth.userId,
    sakhi: profile._id,
    service: pricing.service?._id ?? null,
    deliveryPincode: input.deliveryPincode,
    unitPrice: pricing.unitPrice,
    deliveryFee: pricing.deliveryFee ?? 0,
    estimatedDays: pricing.estimatedDays,
    designAdjustment: 0,
    pricingSource: pricing.items.some(item => Boolean(item.designId)) ? 'sakhi-design-price' : 'sakhi-service-price',
    sakhiServicePrice: pricing.sakhiPrice?._id,
    items: pricing.items,
    measurements: input.measurements,
    fabricProvidedBy: input.fabricProvidedBy,
    referenceImages: input.referenceImages,
    deadline: new Date(input.deadline),
    status: 'assigned',
    paymentMethod: 'cod',
    paymentStatus: 'cash_pending',
    statusHistory: [
      { status: 'requested', changedBy: auth.userId, at: now, note: 'Order placed' },
      { status: 'assigned', changedBy: auth.userId, at: now, note: 'Assigned to selected Sakhi' }
    ],
    totalAmount: pricing.totalAmount,
    advancePaid: 0,
    commissionPercent: pricing.commissionPercent,
    commissionAmount: pricing.commissionAmount,
    sakhiAmount: pricing.sakhiAmount,
    deliveryAddress: input.deliveryAddress,
    notes: input.notes
  });

  await writeAudit({ actor: auth.userId, action: 'order.create', entity: 'Order', entityId: String(order._id), ip: req.ip, meta: { serviceId: input.serviceId ?? null, totalAmount: pricing.totalAmount } });
  res.status(201).json({ success: true, data: await visibleOrder(order, auth.role) });
}));

orderRouter.get('/', asyncHandler(async (req, res) => {
  const { page, limit, status } = paginationSchema.parse(req.query);
  const auth = (req as AuthenticatedRequest).auth!;
  const filter: Record<string, unknown> = {};
  if (status) filter.status = status === 'requested' || status === 'placed' || status === 'rejected'
    ? { $in: ['requested', 'placed', 'rejected'] }
    : status;
  if (auth.role === 'customer') filter.customer = auth.userId;
  if (auth.role === 'sakhi' || auth.role === 'tailor') {
    const profile = await SakhiProfile.findOne({ user: auth.userId }).lean();
    if (!profile) {
      res.status(403).json({ success: false, message: 'Sakhi profile not found.', code: 'PROFILE_NOT_FOUND' });
      return;
    }
    filter.sakhi = profile._id;
  }

  const [items, total] = await Promise.all([
    Order.find(filter).populate('service', 'name basePrice category estimatedDays').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Order.countDocuments(filter)
  ]);
  res.json({ success: true, data: await Promise.all(items.map(item => visibleOrder(item, auth.role))), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

orderRouter.get('/offered', requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  const { page, limit } = paginationSchema.parse(req.query);
  const [items, total] = await Promise.all([
    Order.find({ status: { $in: ['requested', 'placed', 'rejected'] }, sakhi: null }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Order.countDocuments({ status: { $in: ['requested', 'placed', 'rejected'] }, sakhi: null })
  ]);
  res.json({
    success: true,
    data: await Promise.all(items.map(item => visibleOrder(item, (req as AuthenticatedRequest).auth!.role))),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) }
  });
}));

orderRouter.get('/:id', asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id).populate('service', 'name basePrice category estimatedDays');
  if (!order) {
    res.status(404).json({ success: false, message: 'Order not found.', code: 'NOT_FOUND' });
    return;
  }
  const auth = (req as AuthenticatedRequest).auth!;
  if (auth.role !== 'admin') {
    if (auth.role === 'customer' && String(order.customer) !== auth.userId) {
      res.status(404).json({ success: false, message: 'Order not found.', code: 'NOT_FOUND' });
      return;
    }
    if (auth.role === 'sakhi' || auth.role === 'tailor') {
      const profile = await SakhiProfile.findOne({ user: auth.userId }).lean();
      if (!profile || String(order.sakhi) !== String(profile._id)) {
        res.status(404).json({ success: false, message: 'Order not found.', code: 'NOT_FOUND' });
        return;
      }
    }
  }
  res.json({ success: true, data: await visibleOrder(order, auth.role) });
}));

orderRouter.patch('/:id/cancel', requireRole('customer', 'admin'), asyncHandler(async (req, res) => {
  const input = z.object({ note: z.string().trim().max(1000).optional() }).parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404).json({ success: false, message: 'Order not found.', code: 'NOT_FOUND' });
    return;
  }
  if (auth.role === 'customer' && String(order.customer) !== auth.userId) {
    res.status(403).json({ success: false, message: 'Forbidden.', code: 'FORBIDDEN' });
    return;
  }
  const currentStatus = normalizeOrderStatus(String(order.status));
  if (!currentStatus || !canTransition(currentStatus, 'cancelled', safeRole(auth.role))) {
    res.status(409).json({ success: false, message: 'This status transition is not allowed.', code: 'INVALID_TRANSITION' });
    return;
  }
  order.status = 'cancelled';
  order.statusHistory.push({ status: 'cancelled', changedBy: new mongoose.Types.ObjectId(auth.userId), at: new Date(), note: input.note } as any);
  await order.save();
  await writeAudit({ actor: auth.userId, action: 'order.cancel', entity: 'Order', entityId: String(order._id), ip: req.ip });
  res.json({ success: true, data: await visibleOrder(order, auth.role) });
}));

orderRouter.patch('/:id/assign', requireRole('admin'), asyncHandler(async (req, res) => {
  const input = z.object({ sakhiId: objectId, note: z.string().trim().max(1000).optional() }).parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const session = await mongoose.startSession();
  try {
    let updated: any;
    await session.withTransaction(async () => {
      const order = await Order.findById(req.params.id).session(session);
      const profile = await SakhiProfile.findById(input.sakhiId).session(session);
      if (!order) throw Object.assign(new Error('Order not found'), { statusCode: 404, code: 'NOT_FOUND' });
      if (!profile || !profile.isApproved) throw Object.assign(new Error('Sakhi is unavailable'), { statusCode: 400, code: 'SAKHI_UNAVAILABLE' });
      const sakhiUser = await User.findById(profile.user).session(session).select('isBlocked isActive').lean();
      if (!sakhiUser || sakhiUser.isBlocked || !sakhiUser.isActive) {
        throw Object.assign(new Error('Sakhi is unavailable'), { statusCode: 400, code: 'SAKHI_UNAVAILABLE' });
      }
      const currentStatus = normalizeOrderStatus(String(order.status));
      if (!currentStatus || !canTransition(currentStatus, 'assigned', 'admin')) throw Object.assign(new Error('This status transition is not allowed'), { statusCode: 409, code: 'INVALID_TRANSITION' });
      order.sakhi = profile._id;
      order.status = 'assigned';
      order.statusHistory.push({ status: 'assigned', changedBy: new mongoose.Types.ObjectId(auth.userId), at: new Date(), note: input.note } as any);
      updated = await order.save({ session });
    });
    await writeAudit({ actor: auth.userId, action: 'order.assign', entity: 'Order', entityId: req.params.id, ip: req.ip, meta: { sakhiId: input.sakhiId } });
    res.json({ success: true, data: updated });
  } catch (error: any) {
    if (!error.statusCode) process.stderr.write(JSON.stringify({ event: 'order_assign_failed', message: error.message, code: error.code }) + '\n');
    res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : 'Internal server error', code: error.code || 'INTERNAL_ERROR' });
  } finally {
    await session.endSession();
  }
}));

orderRouter.patch('/:id/accept', requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  await transitionOwned(req, res, 'accepted');
}));

orderRouter.patch('/:id/reject', requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  await transitionOwned(req, res, 'requested', 'Sakhi declined the request');
}));

orderRouter.patch('/:id/cash-payment', requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findOne({ user: auth.userId, isApproved: true }).select('_id').lean();
  if (!profile) {
    res.status(403).json({ success: false, message: 'Approved Sakhi profile required.', code: 'PROFILE_NOT_FOUND' });
    return;
  }

  const order = await Order.findOneAndUpdate(
    {
      _id: req.params.id,
      sakhi: profile._id,
      status: { $in: ['delivered', 'completed'] },
      paymentMethod: { $in: ['cod', null] },
      paymentStatus: { $in: ['cash_pending', null] }
    },
    {
      $set: {
        paymentMethod: 'cod',
        paymentStatus: 'cash_received',
        cashReceivedAt: new Date(),
        cashReceivedBy: auth.userId
      }
    },
    { new: true, runValidators: true }
  );
  if (!order) {
    res.status(409).json({
      success: false,
      message: 'Cash can be confirmed only once after this order is handed over.',
      code: 'CASH_CONFIRMATION_NOT_ALLOWED'
    });
    return;
  }
  res.json({ success: true, data: await visibleOrder(order, auth.role) });
}));

orderRouter.patch('/:id/payment-method', requireRole('customer'), asyncHandler(async (req, res) => {
  const input = z.object({ paymentMethod: z.literal('cod') }).strict().parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const order = await Order.findOne({ _id: req.params.id, customer: auth.userId });
  if (!order) {
    res.status(404).json({ success: false, message: 'Order not found.', code: 'NOT_FOUND' });
    return;
  }
  const activeIntent = await PaymentIntent.exists({
    orderId: String(order._id),
    status: { $in: ['creating', 'created', 'processing'] }
  });
  if (activeIntent || order.paymentStatus === 'fully_paid' || order.paymentStatus === 'cash_received') {
    res.status(409).json({ success: false, message: 'Payment method cannot be changed while payment is being confirmed.', code: 'PAYMENT_IN_PROGRESS' });
    return;
  }
  const updated = await Order.findOneAndUpdate(
    {
      _id: order._id,
      customer: auth.userId,
      paymentStatus: { $in: ['cash_pending', 'online_pending', null] },
      paymentTransactionId: { $in: [null, ''] }
    },
    { $set: { paymentMethod: input.paymentMethod, paymentStatus: 'cash_pending' } },
    { new: true, runValidators: true }
  );
  if (!updated) {
    res.status(409).json({ success: false, message: 'Payment method could not be changed.', code: 'PAYMENT_METHOD_NOT_CHANGED' });
    return;
  }
  res.json({ success: true, data: await visibleOrder(updated, auth.role) });
}));

orderRouter.patch('/:id/status', requireRole('customer', 'sakhi', 'tailor', 'admin'), asyncHandler(async (req, res) => {
  const input = transitionSchema.parse(req.body);
  await transitionOwned(req, res, input.status, input.note);
}));
