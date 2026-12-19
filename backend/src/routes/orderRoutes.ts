import { Router } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { Order } from '../models/Order.js';
import { Service } from '../models/Domain.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { User } from '../models/User.js';
import { asyncHandler, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { canTransition, type OrderStatus, type OrderRole } from '../config/orderStateMachine.js';
import { getCommissionPercent } from '../services/commissionService.js';
import { writeAudit } from '../services/auditService.js';
import { SakhiServicePrice } from '../models/SakhiServicePrice.js';
import { TailorDesign } from '../models/TailorDesign.js';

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
  status: z.enum(['placed', 'assigned', 'accepted', 'stitching', 'ready', 'delivered', 'completed', 'cancelled', 'rejected']).optional()
});
const createOrderSchema = z.object({
  serviceId: objectId,
  sakhiId: objectId,
  deliveryPincode: z.string().regex(/^\d{6}$/),
  items: z.array(orderItemSchema).min(1).max(20),
  measurements: z.record(z.string(), z.unknown()),
  fabricProvidedBy: z.enum(['customer', 'sakhi']),
  referenceImages: z.array(z.string().url()).max(5).optional().default([]),
  deadline: z.string().datetime(),
  deliveryAddress: z.string().trim().min(5).max(500),
  notes: z.string().trim().max(2000).optional()
}).strict();
const transitionSchema = z.object({
  status: z.enum(['placed', 'assigned', 'accepted', 'stitching', 'ready', 'delivered', 'completed', 'cancelled', 'rejected']),
  note: z.string().trim().max(1000).optional()
}).strict();

function safeRole(role: string): OrderRole {
  return role === 'admin' ? 'admin' : role === 'sakhi' || role === 'tailor' ? 'sakhi' : 'customer';
}

function visibleOrder(order: any, role: string) {
  const value = typeof order?.toObject === 'function' ? order.toObject() : JSON.parse(JSON.stringify(order));
  if (role === 'customer') {
    delete value.commissionPercent;
    delete value.commissionAmount;
    delete value.sakhiAmount;
    delete value.payout;
  }
  if (role === 'sakhi' || role === 'tailor') {
    delete value.commissionPercent;
    delete value.commissionAmount;
    delete value.advancePaid;
  }
  return value;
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
  if (!canTransition(order.status as OrderStatus, target, safeRole(auth.role))) {
    res.status(409).json({ success: false, message: 'This status transition is not allowed.', code: 'INVALID_TRANSITION' });
    return;
  }
  const update: Record<string, unknown> = {
    $set: target === 'rejected' ? { status: 'placed', sakhi: null } : { status: target },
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
  res.json({ success: true, data: updated });
}

orderRouter.post('/', requireRole('customer'), asyncHandler(async (req, res) => {
  const input = createOrderSchema.parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const service = await Service.findOne({ _id: input.serviceId, isActive: true }).lean();
  if (!service) {
    res.status(404).json({ success: false, message: 'Service not found or inactive.', code: 'SERVICE_NOT_FOUND' });
    return;
  }

  const profile = await SakhiProfile.findOne({ _id: input.sakhiId, isApproved: true }).lean();
  if (!profile || !profile.servicePincodes?.includes(input.deliveryPincode)) {
    res.status(400).json({ success: false, message: 'This Sakhi does not serve the order pincode.', code: 'SAKHI_PINCODE_MISMATCH' });
    return;
  }
  const sakhiUser = await User.findOne({ _id: profile.user, role: 'sakhi', isActive: true, isBlocked: { $ne: true } }).lean();
  if (!sakhiUser) {
    res.status(400).json({ success: false, message: 'Sakhi is unavailable.', code: 'SAKHI_UNAVAILABLE' });
    return;
  }
  const designIds = input.items.flatMap(item => item.designId ? [item.designId] : []);
  if (designIds.length) {
    const availableDesigns = await TailorDesign.find({
      id: { $in: designIds },
      tailorId: String(profile._id),
      isAvailable: true
    }).distinct('id');
    if (availableDesigns.length !== new Set(designIds).size) {
      res.status(400).json({ success: false, message: 'A selected design is unavailable for this tailor.', code: 'DESIGN_UNAVAILABLE' });
      return;
    }
  }
  const sakhiPrice = await SakhiServicePrice.findOne({ sakhi: profile.user, service: service._id, isActive: true }).lean();
  if (!sakhiPrice) {
    res.status(400).json({ success: false, message: 'Sakhi has no active price for this service.', code: 'SAKHI_PRICE_NOT_FOUND' });
    return;
  }
  if (Number(sakhiPrice.price) < Number(service.priceMin) || Number(sakhiPrice.price) > Number(service.priceMax)) {
    res.status(400).json({ success: false, message: `Allowed range is ₹${service.priceMin}–₹${service.priceMax}.`, code: 'SAKHI_PRICE_OUT_OF_BAND' });
    return;
  }

  const commissionPercent = await getCommissionPercent();
  const quantity = input.items.reduce((sum, item) => {
    const itemQuantity = typeof item.quantity === 'number' ? item.quantity : 1;
    return sum + (Number.isFinite(itemQuantity) && itemQuantity > 0 ? itemQuantity : 1);
  }, 0);
  const weekStart = new Date();
  weekStart.setUTCHours(0, 0, 0, 0);
  weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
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
  const unitPrice = Number(sakhiPrice.price);
  const totalAmount = unitPrice * quantity;
  const commissionAmount = Math.round((totalAmount * commissionPercent / 100 + Number.EPSILON) * 100) / 100;
  const sakhiAmount = Math.round((totalAmount - commissionAmount) * 100) / 100;
  const now = new Date();

  const order = await Order.create({
    orderNumber: `SK-${new Date().getFullYear()}-${randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`,
    customer: auth.userId,
    sakhi: profile._id,
    service: service._id,
    deliveryPincode: input.deliveryPincode,
    unitPrice,
    pricingSource: 'sakhi-service-price',
    sakhiServicePrice: sakhiPrice._id,
    items: input.items,
    measurements: input.measurements,
    fabricProvidedBy: input.fabricProvidedBy,
    referenceImages: input.referenceImages,
    deadline: new Date(input.deadline),
    status: 'assigned',
    statusHistory: [
      { status: 'placed', changedBy: auth.userId, at: now, note: 'Order placed' },
      { status: 'assigned', changedBy: auth.userId, at: now, note: 'Assigned to selected Sakhi' }
    ],
    totalAmount,
    advancePaid: 0,
    commissionPercent,
    commissionAmount,
    sakhiAmount,
    deliveryAddress: input.deliveryAddress,
    notes: input.notes
  });

  await writeAudit({ actor: auth.userId, action: 'order.create', entity: 'Order', entityId: String(order._id), ip: req.ip, meta: { serviceId: input.serviceId, totalAmount } });
  res.status(201).json({ success: true, data: visibleOrder(order, auth.role) });
}));

orderRouter.get('/', asyncHandler(async (req, res) => {
  const { page, limit, status } = paginationSchema.parse(req.query);
  const auth = (req as AuthenticatedRequest).auth!;
  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;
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
  res.json({ success: true, data: items.map(item => visibleOrder(item, auth.role)), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

orderRouter.get('/offered', requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  const { page, limit } = paginationSchema.parse(req.query);
  const [items, total] = await Promise.all([
    Order.find({ status: 'placed', sakhi: null }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Order.countDocuments({ status: 'placed', sakhi: null })
  ]);
  res.json({ success: true, data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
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
  res.json({ success: true, data: visibleOrder(order, auth.role) });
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
  if (!canTransition(order.status as OrderStatus, 'cancelled', safeRole(auth.role))) {
    res.status(409).json({ success: false, message: 'This status transition is not allowed.', code: 'INVALID_TRANSITION' });
    return;
  }
  order.status = 'cancelled';
  order.statusHistory.push({ status: 'cancelled', changedBy: new mongoose.Types.ObjectId(auth.userId), at: new Date(), note: input.note } as any);
  await order.save();
  await writeAudit({ actor: auth.userId, action: 'order.cancel', entity: 'Order', entityId: String(order._id), ip: req.ip });
  res.json({ success: true, data: visibleOrder(order, auth.role) });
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
      if (!canTransition(order.status as OrderStatus, 'assigned', 'admin')) throw Object.assign(new Error('This status transition is not allowed'), { statusCode: 409, code: 'INVALID_TRANSITION' });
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
  await transitionOwned(req, res, 'rejected');
}));

orderRouter.patch('/:id/status', requireRole('customer', 'sakhi', 'tailor', 'admin'), asyncHandler(async (req, res) => {
  const input = transitionSchema.parse(req.body);
  await transitionOwned(req, res, input.status, input.note);
}));
