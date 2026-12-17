import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Review } from '../models/Review.js';
import { Order } from '../models/Order.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { asyncHandler, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { writeAudit } from '../services/auditService.js';

export const reviewRouter = Router();

Review.init().catch(() => undefined);

reviewRouter.post('/', requireRole('customer'), asyncHandler(async (req, res) => {
  const input = z.object({
    orderId: z.string().regex(/^[a-f0-9]{24}$/i),
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(2000).optional()
  }).parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const order = await Order.findById(input.orderId);
  if (!order) {
    res.status(404).json({ success: false, message: 'Order not found.', code: 'NOT_FOUND' });
    return;
  }
  if (String(order.customer) !== auth.userId) {
    res.status(404).json({ success: false, message: 'Order not found.', code: 'NOT_FOUND' });
    return;
  }
  if (order.status !== 'completed' || !order.sakhi) {
    res.status(409).json({ success: false, message: 'Only completed orders can be reviewed.', code: 'ORDER_NOT_COMPLETED' });
    return;
  }

  await Review.init();
  const existing = await Review.findOne({ order: order._id });
  if (existing) {
    res.status(409).json({ success: false, message: 'This order already has a review.', code: 'REVIEW_EXISTS' });
    return;
  }
  let review: any;
  try {
    review = await Review.create({
      order: order._id,
      customer: auth.userId,
      sakhi: order.sakhi,
      rating: input.rating,
      comment: input.comment
    });
  } catch (error: any) {
    if (error?.code === 11000) {
      res.status(409).json({ success: false, message: 'This order already has a review.', code: 'REVIEW_EXISTS' });
      return;
    }
    throw error;
  }
  const profile = await SakhiProfile.findById(order.sakhi);
  if (profile) {
    const previousCount = Number(profile.ratingCount || 0);
    const previousRating = Number(profile.rating || 0);
    profile.ratingCount = previousCount + 1;
    profile.rating = previousCount === 0
      ? input.rating
      : Math.round(((previousRating * previousCount + input.rating) / (previousCount + 1)) * 100) / 100;
    await profile.save();
  }
  await writeAudit({ actor: auth.userId, action: 'review.create', entity: 'Review', entityId: String(review._id), ip: req.ip, meta: { orderId: input.orderId } });
  res.status(201).json({ success: true, data: review });
}));
