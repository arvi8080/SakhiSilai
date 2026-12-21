import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Review } from '../models/Review.js';
import { Order } from '../models/Order.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { asyncHandler, requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { writeAudit } from '../services/auditService.js';

export const reviewRouter = Router();

const objectId = z.string().regex(/^[a-f0-9]{24}$/i);

function reviewView(review: any) {
  const customer = review.customer && typeof review.customer === 'object' ? review.customer : undefined;
  return {
    id: String(review._id),
    orderId: String(review.order),
    customerId: String(customer?._id ?? review.customer),
    customerName: customer?.name || 'Customer',
    customerVillage: '',
    tailorId: String(review.sakhi),
    rating: Number(review.rating),
    comment: String(review.comment ?? ''),
    date: new Date(review.createdAt).toISOString().slice(0, 10)
  };
}

async function updateRatingSummary(sakhiId: mongoose.Types.ObjectId, session: mongoose.ClientSession) {
  const [summary] = await Review.aggregate([
    { $match: { sakhi: sakhiId } },
    { $group: { _id: null, count: { $sum: 1 }, average: { $avg: '$rating' } } }
  ]).session(session);
  const ratingCount = Number(summary?.count ?? 0);
  const rating = ratingCount ? Math.round(Number(summary.average) * 100) / 100 : 0;
  await SakhiProfile.updateOne(
    { _id: sakhiId },
    { $set: { ratingCount, rating } },
    { session }
  );
  return { rating, ratingCount };
}

reviewRouter.get('/sakhi/:sakhiId', asyncHandler(async (req, res) => {
  const sakhiId = objectId.parse(req.params.sakhiId);
  const profileExists = await SakhiProfile.exists({ _id: sakhiId });
  if (!profileExists) {
    res.status(404).json({ success: false, message: 'Sakhi profile not found.', code: 'PROFILE_NOT_FOUND' });
    return;
  }
  const reviews = await Review.find({ sakhi: sakhiId })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate({ path: 'customer', select: 'name' })
    .lean();
  res.json({ success: true, data: reviews.map(reviewView) });
}));

reviewRouter.get('/admin', requireAuth, requireRole('admin'), asyncHandler(async (_req, res) => {
  const reviews = await Review.find()
    .sort({ createdAt: -1 })
    .limit(500)
    .populate({ path: 'customer', select: 'name' })
    .lean();
  res.json({ success: true, data: reviews.map(reviewView) });
}));

reviewRouter.post('/', requireAuth, requireRole('customer'), asyncHandler(async (req, res) => {
  const input = z.object({
    orderId: objectId,
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().min(1).max(2000)
  }).strict().parse(req.body);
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
  const session = await mongoose.startSession();
  let reviewId: mongoose.Types.ObjectId | undefined;
  let ratingSummary = { rating: 0, ratingCount: 0 };
  try {
    await session.withTransaction(async () => {
      const [review] = await Review.create([{
        order: order._id,
        customer: auth.userId,
        sakhi: order.sakhi,
        rating: input.rating,
        comment: input.comment
      }], { session });
      reviewId = review._id;
      ratingSummary = await updateRatingSummary(order.sakhi!, session);
    });
  } catch (error: any) {
    if (error?.code === 11000) {
      res.status(409).json({ success: false, message: 'This order already has a review.', code: 'REVIEW_EXISTS' });
      return;
    }
    throw error;
  } finally {
    await session.endSession();
  }

  const review = await Review.findById(reviewId).populate({ path: 'customer', select: 'name' }).lean();
  if (!review) throw new Error('Review was saved but could not be reloaded.');
  await writeAudit({ actor: auth.userId, action: 'review.create', entity: 'Review', entityId: String(review._id), ip: req.ip, meta: { orderId: input.orderId } });
  res.status(201).json({ success: true, data: { review: reviewView(review), ...ratingSummary } });
}));

reviewRouter.delete('/:reviewId', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const reviewId = objectId.parse(req.params.reviewId);
  const session = await mongoose.startSession();
  let sakhiId: mongoose.Types.ObjectId | undefined;
  let ratingSummary = { rating: 0, ratingCount: 0 };
  try {
    await session.withTransaction(async () => {
      const review = await Review.findById(reviewId).session(session);
      if (!review) return;
      sakhiId = review.sakhi;
      await Review.deleteOne({ _id: review._id }, { session });
      ratingSummary = await updateRatingSummary(review.sakhi, session);
    });
  } finally {
    await session.endSession();
  }
  if (!sakhiId) {
    res.status(404).json({ success: false, message: 'Review not found.', code: 'NOT_FOUND' });
    return;
  }
  await writeAudit({ actor: (req as AuthenticatedRequest).auth!.userId, action: 'review.delete', entity: 'Review', entityId: String(reviewId), ip: req.ip });
  res.json({ success: true, data: ratingSummary });
}));
