import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Payout } from '../models/Payout.js';
import { Order } from '../models/Order.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { asyncHandler, requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { writeAudit } from '../services/auditService.js';

export const payoutRouter = Router();

const generatePayout = asyncHandler(async (req, res) => {
  const input = z.object({ sakhiId: z.string().regex(/^[a-f0-9]{24}$/i) }).parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const session = await mongoose.startSession();
  try {
    let payout: any;
    let amount = 0;
    await session.withTransaction(async () => {
      const profile = await SakhiProfile.findById(input.sakhiId).session(session);
      const orders = await Order.find({ sakhi: input.sakhiId, status: 'completed', payout: null }).session(session);
      if (!profile) throw Object.assign(new Error('Sakhi not found'), { statusCode: 404, code: 'NOT_FOUND' });
      const unpaid = orders;
      amount = Math.round(unpaid.reduce((sum, order) => sum + Number(order.sakhiAmount), 0) * 100) / 100;
      if (amount <= 0) throw Object.assign(new Error('No completed unpaid orders'), { statusCode: 409, code: 'NOTHING_TO_PAY' });
      payout = await Payout.create([{ sakhi: profile._id, orders: unpaid.map(order => order._id), amount, status: 'pending' }], { session }).then(rows => rows[0]);
      await Order.updateMany({ _id: { $in: unpaid.map(order => order._id) } }, { $set: { payout: payout._id } }, { session });
    });
    await writeAudit({ actor: auth.userId, action: 'payout.generate', entity: 'Payout', entityId: String(payout._id), ip: req.ip, meta: { sakhiId: input.sakhiId, amount } });
    res.status(201).json({ success: true, data: payout });
  } catch (error: any) {
    if (!error.statusCode) process.stderr.write(JSON.stringify({ event: 'payout_generate_failed', message: error.message, code: error.code }) + '\n');
    res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : 'Internal server error', code: error.code || 'INTERNAL_ERROR' });
  } finally {
    await session.endSession();
  }
});
payoutRouter.post('/generate', requireAuth, requireRole('admin'), generatePayout);
payoutRouter.post('/', requireAuth, requireRole('admin'), generatePayout);

payoutRouter.patch('/:id/paid', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const input = z.object({ reference: z.string().trim().min(1).max(200) }).parse(req.body);
  const current = await Payout.findById(req.params.id);
  if (!current) {
    res.status(404).json({ success: false, message: 'Payout not found.', code: 'NOT_FOUND' });
    return;
  }
  if (current.status === 'paid') {
    res.status(409).json({ success: false, message: 'Payout already paid', code: 'PAYOUT_ALREADY_PAID' });
    return;
  }
  const payout = await Payout.findByIdAndUpdate(
    req.params.id,
    { $set: { status: 'paid', paidAt: new Date(), reference: input.reference } },
    { new: true, runValidators: true }
  );
  if (!payout) {
    res.status(404).json({ success: false, message: 'Payout not found.', code: 'NOT_FOUND' });
    return;
  }
  res.json({ success: true, data: payout });
}));

payoutRouter.get('/me', requireAuth, requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findOne({ user: auth.userId }).lean();
  if (!profile) {
    res.status(403).json({ success: false, message: 'Sakhi profile not found.', code: 'PROFILE_NOT_FOUND' });
    return;
  }
  const items = await Payout.find({ sakhi: profile._id }).sort({ createdAt: -1 }).lean();
  res.json({ success: true, data: items });
}));

payoutRouter.get('/earnings', requireAuth, requireRole('sakhi', 'tailor'), asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findOne({ user: auth.userId }).lean();
  if (!profile) {
    res.status(403).json({ success: false, message: 'Sakhi profile not found.', code: 'PROFILE_NOT_FOUND' });
    return;
  }
  const payouts = await Payout.find({ sakhi: profile._id }).lean();
  const total = payouts.reduce((sum, payout) => sum + Number(payout.amount), 0);
  res.json({ success: true, data: { total, paid: payouts.filter(p => p.status === 'paid').reduce((sum, p) => sum + Number(p.amount), 0), pending: payouts.filter(p => p.status === 'pending').reduce((sum, p) => sum + Number(p.amount), 0), payouts } });
}));
