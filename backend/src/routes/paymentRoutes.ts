import { Router, type Request, type Response } from 'express';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { asyncHandler, type AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { PaymentIntent } from '../models/PaymentIntent.js';
import { SakhiProfile } from '../models/SakhiProfile.js';

export const paymentRouter = Router();

const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i);
const createRazorpayOrderSchema = z.object({
  orderId: objectIdSchema,
  paymentMethod: z.enum(['upi', 'partial_advance'])
}).strict();
const verifyRazorpayPaymentSchema = z.object({
  razorpayOrderId: z.string().trim().min(1).max(128),
  razorpayPaymentId: z.string().trim().min(1).max(128),
  razorpaySignature: z.string().trim().min(1).max(256)
}).strict();

function safeCustomerOrder(order: unknown) {
  const value = typeof (order as { toObject?: () => Record<string, unknown> })?.toObject === 'function'
    ? (order as { toObject: () => Record<string, unknown> }).toObject()
    : JSON.parse(JSON.stringify(order));
  delete value.commissionPercent;
  delete value.commissionAmount;
  delete value.sakhiAmount;
  delete value.payout;
  delete value.idempotencyKey;
  delete value.idempotencyFingerprint;
  return value;
}

function razorpayConfigured() {
  if (process.env.RAZORPAY_ENABLED !== 'true') return false;
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET || !process.env.RAZORPAY_WEBHOOK_SECRET) {
    return false;
  }
  if (process.env.RAZORPAY_KEY_ID.startsWith('rzp_live_') && process.env.RAZORPAY_LIVE_MODE !== 'true') {
    return false;
  }
  return true;
}

function secureEquals(left: string, right: string) {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

function razorpayAuthHeader() {
  return `Basic ${Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64')}`;
}

async function orderVisibleTo(req: Request, orderId: string) {
  const auth = (req as AuthenticatedRequest).auth!;
  const order = await Order.findById(orderId);
  if (!order) return undefined;
  if (auth.role === 'admin' || String(order.customer) === auth.userId) return order;
  if (auth.role === 'sakhi' || auth.role === 'tailor') {
    const profile = await SakhiProfile.findOne({ user: auth.userId }).select('_id').lean();
    if (profile && String(order.sakhi) === String(profile._id)) return order;
  }
  return undefined;
}

async function releasePaymentClaim(intentId: mongoose.Types.ObjectId, orderId: string) {
  await Promise.all([
    PaymentIntent.updateOne({ _id: intentId, status: 'processing' }, { $set: { status: 'created' } }),
    Order.updateOne(
      { _id: orderId, paymentStatus: 'online_processing', paymentTransactionId: { $in: [null, ''] } },
      { $set: { paymentStatus: 'online_pending' } }
    )
  ]);
}

async function recordCapturedPayment(
  intent: InstanceType<typeof PaymentIntent>,
  providerPayment: { id: string; amount: number }
) {
  const session = await mongoose.startSession();
  let result: { payment: InstanceType<typeof Payment>; order: InstanceType<typeof Order> } | undefined;
  try {
    await session.withTransaction(async () => {
      const currentOrder = await Order.findById(intent.orderId).session(session);
      if (!currentOrder || currentOrder.paymentMethod !== intent.paymentMethod || currentOrder.paymentStatus !== 'online_processing') {
        throw new Error('Order is no longer awaiting this online payment');
      }
      const totalAmountPaise = Math.round(currentOrder.totalAmount * 100);
      const paymentStatus = providerPayment.amount >= totalAmountPaise ? 'fully_paid' : 'advance_paid';
      const paymentData = {
        id: `pay_${randomUUID()}`,
        orderId: intent.orderId,
        customerId: intent.ownerId,
        tailorId: String((await Order.findById(intent.orderId).session(session))?.sakhi ?? ''),
        amount: providerPayment.amount / 100,
        paymentMethod: intent.paymentMethod,
        paymentStatus,
        transactionId: providerPayment.id,
        timestamp: new Date().toISOString()
      };

      const payment = await Payment.findOneAndUpdate(
        { transactionId: providerPayment.id },
        { $setOnInsert: paymentData },
        { new: true, upsert: true, setDefaultsOnInsert: true, session }
      );
      if (!payment || payment.orderId !== intent.orderId) {
        throw new Error('Payment transaction is already linked to another order');
      }

      const order = await Order.findOneAndUpdate(
        {
          _id: intent.orderId,
          paymentMethod: intent.paymentMethod,
          paymentStatus: 'online_processing',
          $or: [
            { paymentTransactionId: { $exists: false } },
            { paymentTransactionId: null },
            { paymentTransactionId: providerPayment.id }
          ]
        },
        {
          $set: {
            paymentMethod: intent.paymentMethod,
            paymentStatus,
            paymentTransactionId: providerPayment.id,
            advancePaid: providerPayment.amount / 100
          }
        },
        { new: true, runValidators: true, session }
      );
      if (!order) throw new Error('Order payment state could not be updated');

      const updatedIntent = await PaymentIntent.findOneAndUpdate(
        { _id: intent._id, status: 'processing' },
        { $set: { status: 'paid', razorpayPaymentId: providerPayment.id } },
        { new: true, session }
      );
      if (!updatedIntent) throw new Error('Payment attempt could not be finalized');
      result = { payment, order };
    });
  } finally {
    await session.endSession();
  }
  if (!result) throw new Error('Payment could not be recorded');
  return result;
}

paymentRouter.get('/order/:orderId', requireAuth, asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.isValidObjectId(req.params.orderId)) {
    return res.status(400).json({ success: false, message: 'Invalid id.', code: 'INVALID_ID' });
  }
  const order = await orderVisibleTo(req, req.params.orderId);
  if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
  const payments = await Payment.find({ orderId: String(order._id) }).sort({ timestamp: 1 }).lean();
  res.json({ success: true, count: payments.length, data: payments });
}));

paymentRouter.post('/razorpay/orders', requireAuth, requireRole('customer'), asyncHandler(async (req: Request, res: Response) => {
  if (!razorpayConfigured()) return res.status(503).json({ success: false, message: 'Online payments are not configured yet' });

  const auth = (req as AuthenticatedRequest).auth!;
  const { orderId, paymentMethod } = createRazorpayOrderSchema.parse(req.body);
  const key = req.get('Idempotency-Key') || '';
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(key)) {
    return res.status(400).json({ success: false, message: 'Payment details or idempotency key are invalid' });
  }
  const order = await Order.findById(orderId);
  if (!order || String(order.customer) !== auth.userId) {
    return res.status(404).json({ success: false, message: 'Order not found' });
  }
  if (order.paymentStatus === 'fully_paid' || order.paymentStatus === 'cash_received') {
    return res.status(409).json({ success: false, message: 'This order has already been paid' });
  }

  const amountPaise = Math.round(
    (paymentMethod === 'partial_advance' ? Math.min(200, order.totalAmount) : order.totalAmount) * 100
  );
  if (amountPaise < 1) return res.status(400).json({ success: false, message: 'Order amount is invalid' });

  let intent = await PaymentIntent.findOne({ idempotencyKey: key });
  if (intent && (intent.ownerId !== auth.userId || intent.orderId !== String(order._id) || intent.paymentMethod !== paymentMethod)) {
    return res.status(409).json({ success: false, message: 'Idempotency key conflict' });
  }
  if (intent?.razorpayOrderId) {
    if (intent.status === 'paid') {
      return res.status(409).json({ success: false, message: 'This payment has already been completed' });
    }
    return res.json({
      success: true,
      data: { orderId: intent.razorpayOrderId, amount: intent.amountPaise, currency: 'INR', keyId: process.env.RAZORPAY_KEY_ID }
    });
  }
  if (intent && ['creating', 'processing'].includes(intent.status)) {
    return res.status(409).json({ success: false, message: 'Payment order is still being initialized; retry shortly' });
  }
  if (intent) {
    intent.status = 'creating';
    await intent.save();
  } else {
    try {
      intent = await PaymentIntent.create({
        idempotencyKey: key,
        ownerId: auth.userId,
        orderId: String(order._id),
        amountPaise,
        paymentMethod,
        status: 'creating',
        createdAt: new Date()
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      return res.status(409).json({ success: false, message: 'Payment order is being initialized; retry shortly' });
    }
  }

  try {
    const providerResponse = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: razorpayAuthHeader(), 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: key.slice(0, 40),
        notes: { orderId: String(order._id), customerId: auth.userId }
      })
    });
    const providerOrder = await providerResponse.json() as { id?: string };
    if (!providerResponse.ok || !providerOrder.id) throw new Error('Razorpay could not create a payment order');

    intent.razorpayOrderId = providerOrder.id;
    intent.status = 'created';
    await intent.save();
    const updatedOrder = await Order.updateOne(
      {
        _id: order._id,
        customer: auth.userId,
        paymentStatus: { $in: ['cash_pending', 'online_pending', null] },
        paymentTransactionId: { $in: [null, ''] }
      },
      { $set: { paymentMethod, paymentStatus: 'online_pending' } }
    );
    if (updatedOrder.matchedCount !== 1) {
      await PaymentIntent.updateOne({ _id: intent._id }, { $set: { status: 'failed' } });
      return res.status(409).json({ success: false, message: 'Order payment state changed; refresh the order and retry' });
    }
    res.status(201).json({
      success: true,
      data: { orderId: providerOrder.id, amount: amountPaise, currency: 'INR', keyId: process.env.RAZORPAY_KEY_ID }
    });
  } catch (error) {
    await PaymentIntent.updateOne({ _id: intent._id }, { $set: { status: 'failed' } });
    process.stderr.write(`${JSON.stringify({
      level: 'error',
      event: 'payment_order_creation_failed',
      message: error instanceof Error ? error.message : 'unknown'
    })}\n`);
    res.status(502).json({ success: false, message: 'Payment provider could not create checkout. Please retry.' });
  }
}));

paymentRouter.post('/razorpay/verify', requireAuth, requireRole('customer'), asyncHandler(async (req: Request, res: Response) => {
  if (!razorpayConfigured()) return res.status(503).json({ success: false, message: 'Online payments are not configured yet' });

  const auth = (req as AuthenticatedRequest).auth!;
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = verifyRazorpayPaymentSchema.parse(req.body);

  const intent = await PaymentIntent.findOne({ razorpayOrderId, ownerId: auth.userId });
  if (!intent) return res.status(404).json({ success: false, message: 'Payment order not found' });
  if (intent.status === 'paid') {
    const payment = await Payment.findOne({ transactionId: intent.razorpayPaymentId }).lean();
    const order = await Order.findById(intent.orderId).lean();
    return res.json({ success: true, replayed: true, data: { payment, order: order ? safeCustomerOrder(order) : null } });
  }
  if (intent.status !== 'created') {
    return res.status(409).json({ success: false, message: 'Payment is not ready to be verified' });
  }

  const expectedSignature = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`).digest('hex');
  if (!secureEquals(expectedSignature, razorpaySignature)) {
    return res.status(400).json({ success: false, message: 'Payment signature is invalid' });
  }

  const claimedIntent = await PaymentIntent.findOneAndUpdate(
    { _id: intent._id, status: 'created' },
    { $set: { status: 'processing' } },
    { new: true }
  );
  if (!claimedIntent) {
    return res.status(409).json({ success: false, message: 'Payment verification is already in progress' });
  }
  const lockedOrder = await Order.findOneAndUpdate(
    {
      _id: intent.orderId,
      customer: auth.userId,
      paymentMethod: intent.paymentMethod,
      paymentStatus: 'online_pending',
      paymentTransactionId: { $in: [null, ''] }
    },
    { $set: { paymentStatus: 'online_processing' } },
    { new: true }
  );
  if (!lockedOrder) {
    await PaymentIntent.updateOne({ _id: intent._id, status: 'processing' }, { $set: { status: 'created' } });
    return res.status(409).json({ success: false, message: 'Order is not awaiting this payment' });
  }

  try {
    const providerResponse = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
      headers: { Authorization: razorpayAuthHeader() },
      signal: AbortSignal.timeout(10_000)
    });
    const providerPayment = await providerResponse.json() as {
      id?: string; order_id?: string; amount?: number; currency?: string; status?: string;
    };
    if (!providerResponse.ok) {
      await releasePaymentClaim(intent._id, intent.orderId);
      return res.status(502).json({ success: false, message: 'Payment provider could not confirm the payment' });
    }
    if (typeof providerPayment.amount !== 'number' || providerPayment.id !== razorpayPaymentId || providerPayment.order_id !== razorpayOrderId ||
      providerPayment.amount !== intent.amountPaise || providerPayment.currency !== 'INR' || providerPayment.status !== 'captured') {
      await releasePaymentClaim(intent._id, intent.orderId);
      return res.status(409).json({ success: false, message: 'Payment is not confirmed as captured by the provider' });
    }

    const recorded = await recordCapturedPayment(claimedIntent, {
      id: razorpayPaymentId,
      amount: providerPayment.amount
    });
    res.json({ success: true, data: { payment: recorded.payment, order: safeCustomerOrder(recorded.order) } });
  } catch (error) {
    await releasePaymentClaim(intent._id, intent.orderId);
    throw error;
  }
}));

paymentRouter.post('/razorpay/webhook', asyncHandler(async (req: Request, res: Response) => {
  if (!razorpayConfigured()) return res.status(503).json({ success: false, message: 'Online payments are not configured yet' });
  const signature = req.get('x-razorpay-signature') || '';
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  if (!rawBody || !signature) return res.status(400).json({ success: false, message: 'Webhook signature is required' });

  const expected = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!).update(rawBody).digest('hex');
  if (!secureEquals(expected, signature)) return res.status(401).json({ success: false, message: 'Invalid webhook signature' });

  const event = req.body as {
    event?: string;
    payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number; currency?: string; status?: string } } };
  };
  if (event.event === 'payment.captured') {
    const providerPayment = event.payload?.payment?.entity;
    if (providerPayment?.id && providerPayment.order_id && typeof providerPayment.amount === 'number' && Number.isInteger(providerPayment.amount)
      && providerPayment.currency === 'INR' && providerPayment.status === 'captured') {
      const intent = await PaymentIntent.findOne({ razorpayOrderId: providerPayment.order_id });
      if (intent?.status === 'created' && providerPayment.amount === intent.amountPaise) {
        const claimedIntent = await PaymentIntent.findOneAndUpdate(
          { _id: intent._id, status: 'created' },
          { $set: { status: 'processing' } },
          { new: true }
        );
        if (claimedIntent) {
          const lockedOrder = await Order.findOneAndUpdate(
            {
              _id: intent.orderId,
              paymentMethod: intent.paymentMethod,
              paymentStatus: 'online_pending',
              paymentTransactionId: { $in: [null, ''] }
            },
            { $set: { paymentStatus: 'online_processing' } },
            { new: true }
          );
          if (!lockedOrder) {
            await PaymentIntent.updateOne({ _id: intent._id, status: 'processing' }, { $set: { status: 'created' } });
            return res.status(409).json({ success: false, message: 'Order is not awaiting this payment' });
          }
          try {
            await recordCapturedPayment(claimedIntent, { id: providerPayment.id, amount: providerPayment.amount });
          } catch (error) {
            await releasePaymentClaim(intent._id, intent.orderId);
            throw error;
          }
        }
      }
    }
  }
  res.json({ success: true, received: true });
}));
