import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { CustomRequest } from '../models/CustomRequest.js';
import { Notification } from '../models/Notification.js';
import { Order } from '../models/Order.js';
import { User } from '../models/User.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { AuthenticatedRequest, asyncHandler, requireRole } from '../middleware/auth.js';

export const customRequestRouter = Router();

const createCustomRequestSchema = z.object({
  requestTitle: z.string().trim().min(3).max(120),
  clothingCategory: z.string().trim().min(1).max(100),
  referenceImage: z.string().trim().max(2000).optional(),
  specialInstructions: z.string().trim().max(2000).optional(),
  requiredDate: z.string().trim().min(1).max(64),
  // Accepted from legacy frontend payloads; identity/location always come from auth user
  customerId: z.string().optional(),
  customerName: z.string().optional(),
  customerVillage: z.string().max(100).optional(),
  customerDistrict: z.string().max(100).optional(),
  customerState: z.string().max(100).optional()
}).strict();

const submitQuoteSchema = z.object({
  price: z.coerce.number().finite().positive().max(100_000),
  estDays: z.coerce.number().int().min(1).max(365),
  note: z.string().trim().max(1000).optional(),
  // Optional legacy display fields ignored in favor of authenticated Sakhi profile
  tailorId: z.string().optional(),
  tailorName: z.string().optional(),
  tailorVillage: z.string().optional(),
  tailorRating: z.number().optional(),
  tailorPhone: z.string().optional()
}).strict();

const acceptQuoteSchema = z.object({
  offerId: z.string().trim().min(1).max(120),
  deliveryAddress: z.string().trim().min(5).max(500).optional(),
  deliveryPincode: z.string().regex(/^\d{6}$/).optional()
}).strict();

function safeOrderForCustomer(order: any) {
  const value = typeof order?.toObject === 'function' ? order.toObject() : JSON.parse(JSON.stringify(order));
  delete value.commissionPercent;
  delete value.commissionAmount;
  delete value.sakhiAmount;
  delete value.payout;
  delete value.idempotencyKey;
  delete value.idempotencyFingerprint;
  return value;
}

// GET /api/v1/custom-requests
customRequestRouter.get('/', asyncHandler(async (req: Request, res: Response) => {
  const village = typeof req.query.village === 'string' && req.query.village.trim()
    ? req.query.village.trim()
    : undefined;
  const auth = (req as AuthenticatedRequest).auth!;
  const filter: Record<string, unknown> = {};

  if (auth.role === 'customer') {
    filter.customerId = auth.userId;
  } else if (auth.role === 'sakhi' || auth.role === 'tailor') {
    const caller = await User.findById(auth.userId).select('district').lean();
    if (!caller?.district) {
      res.json({ success: true, count: 0, data: [] });
      return;
    }
    filter.customerDistrict = caller.district;
  }

  let results = await CustomRequest.find(filter).sort({ createdAt: -1 }).lean();
  if (village) {
    results = results.filter(r => String(r.customerVillage || '').toLowerCase() === village.toLowerCase());
  }

  res.json({ success: true, count: results.length, data: results });
}));

// POST /api/v1/custom-requests (Customer posts photo)
customRequestRouter.post('/', requireRole('customer'), asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const input = createCustomRequestSchema.parse(req.body);
  const mongoCustomer = await User.findById(auth.userId).select('name village district state').lean();
  if (!mongoCustomer) {
    return res.status(404).json({ success: false, message: 'Customer account not found' });
  }

  const newReq = await CustomRequest.create({
    id: `req_${randomUUID()}`,
    customerId: auth.userId,
    customerName: mongoCustomer.name,
    customerVillage: mongoCustomer.village || input.customerVillage || '',
    customerDistrict: mongoCustomer.district || input.customerDistrict || '',
    customerState: mongoCustomer.state || input.customerState || '',
    requestTitle: input.requestTitle,
    clothingCategory: input.clothingCategory,
    referenceImage: input.referenceImage || '',
    specialInstructions: input.specialInstructions || '',
    requiredDate: input.requiredDate,
    createdAt: new Date().toISOString(),
    status: 'open',
    offers: []
  });

  await Notification.create({
    id: `n_${randomUUID()}`,
    targetRole: 'tailor',
    titleEn: 'New Custom Photo Request Posted',
    titleHi: 'नया कस्टम डिज़ाइन अनुरोध',
    messageEn: `${newReq.customerName} uploaded a dress photo in ${newReq.customerVillage}.`,
    messageHi: `${newReq.customerVillage} में ${newReq.customerName} ने नया डिज़ाइन अनुरोध डाला है।`,
    timestamp: new Date().toISOString(),
    isRead: false,
    type: 'quote'
  });

  res.status(201).json({ success: true, message: 'Custom request posted to database', data: newReq });
}));

// POST /api/v1/custom-requests/:id/quotes (Sakhi submits quote)
customRequestRouter.post('/:id/quotes', requireRole('tailor'), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const input = submitQuoteSchema.parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const mongoProfile = await SakhiProfile.findOne({ user: auth.userId, isApproved: true })
    .populate('user', 'name')
    .lean();
  if (!mongoProfile) {
    return res.status(403).json({ success: false, message: 'Approved Sakhi profile required to submit quotes' });
  }
  const profileUser = mongoProfile.user as { name?: string } | undefined;

  const tailorName = profileUser?.name || 'Sakhi';
  const newOffer = {
    id: `off_${randomUUID()}`,
    tailorId: String(mongoProfile._id),
    tailorName,
    tailorVillage: mongoProfile.village || '',
    tailorRating: Number(mongoProfile.rating ?? 0),
    tailorPhone: '',
    price: input.price,
    estDays: input.estDays,
    note: input.note || '',
    createdAt: new Date().toISOString()
  };

  const updated = await CustomRequest.findOneAndUpdate(
    { id, status: 'open' },
    { $push: { offers: newOffer } },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    const exists = await CustomRequest.findOne({ id }).select('status').lean();
    if (!exists) {
      return res.status(404).json({ success: false, message: 'Custom request not found' });
    }
    return res.status(409).json({ success: false, message: 'This request is no longer accepting quotes' });
  }

  await Notification.create({
    id: `n_${randomUUID()}`,
    targetRole: 'customer',
    recipientId: updated.customerId,
    titleEn: `New Price Quote from ${tailorName}`,
    titleHi: `${tailorName} से नया सिलाई प्रस्ताव`,
    messageEn: `Tailor quoted ₹${input.price} for your custom design.`,
    messageHi: `सखी ने आपके डिज़ाइन के लिए ₹${input.price} की दर भेजी है।`,
    timestamp: new Date().toISOString(),
    isRead: false,
    type: 'quote'
  });

  res.json({ success: true, message: 'Quote offer submitted', data: newOffer });
}));

// POST /api/v1/custom-requests/:id/accept-quote (Customer accepts quote -> creates real Mongoose Order)
customRequestRouter.post('/:id/accept-quote', requireRole('customer'), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { offerId, deliveryAddress, deliveryPincode } = acceptQuoteSchema.parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;

  const existingRequest = await CustomRequest.findOne({ id }).lean();
  if (!existingRequest) {
    return res.status(404).json({ success: false, message: 'Request not found' });
  }
  if (existingRequest.customerId !== auth.userId) {
    return res.status(404).json({ success: false, message: 'Request not found' });
  }

  const idempotencyKey = `custom_${id}_${offerId}`;
  const priorOrder = await Order.findOne({ customer: auth.userId, idempotencyKey }).select('+deliveryAddress').lean();
  if (priorOrder) {
    return res.json({ success: true, replayed: true, data: safeOrderForCustomer(priorOrder) });
  }

  if (existingRequest.status !== 'open') {
    return res.status(409).json({ success: false, message: 'This request already has an accepted quote' });
  }

  const offer = (existingRequest.offers || []).find((o: { id: string }) => o.id === offerId);
  if (!offer) {
    return res.status(404).json({ success: false, message: 'Offer not found' });
  }
  if (!mongoose.isValidObjectId(offer.tailorId)) {
    return res.status(409).json({ success: false, message: 'This quote is not linked to a valid Sakhi profile' });
  }

  const parsedDeadline = Date.parse(existingRequest.requiredDate);
  const deadline = Number.isFinite(parsedDeadline) && parsedDeadline > Date.now()
    ? new Date(parsedDeadline)
    : new Date(Date.now() + offer.estDays * 86_400_000);
  const resolvedAddress = deliveryAddress
    || [existingRequest.customerVillage, existingRequest.customerDistrict, existingRequest.customerState].filter(Boolean).join(', ')
    || 'Customer drop-off';

  const session = await mongoose.startSession();
  let createdOrder: InstanceType<typeof Order> | undefined;
  let conflictMessage = '';
  try {
    await session.withTransaction(async () => {
      const claimed = await CustomRequest.findOneAndUpdate(
        { id, customerId: auth.userId, status: 'open' },
        { $set: { status: 'quote_accepted', acceptedQuoteId: offerId } },
        { returnDocument: 'after', session }
      );
      if (!claimed) {
        conflictMessage = 'This request already has an accepted quote';
        return;
      }

      const now = new Date();
      const [order] = await Order.create([{
        orderNumber: `SK-${now.getFullYear()}-${randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`,
        customer: new mongoose.Types.ObjectId(auth.userId),
        idempotencyKey,
        sakhi: new mongoose.Types.ObjectId(offer.tailorId),
        service: null,
        ...(deliveryPincode ? { deliveryPincode } : {}),
        unitPrice: offer.price,
        deliveryFee: 0,
        estimatedDays: offer.estDays,
        designAdjustment: 0,
        pricingSource: 'legacy',
        items: [{ quantity: 1, title: existingRequest.requestTitle, unitPrice: offer.price }],
        measurements: { note: 'Handover during drop' },
        fabricProvidedBy: 'customer',
        referenceImages: existingRequest.referenceImage && /^https:\/\//i.test(existingRequest.referenceImage)
          ? [existingRequest.referenceImage]
          : [],
        deadline,
        status: 'assigned',
        paymentMethod: 'cod',
        paymentStatus: 'cash_pending',
        statusHistory: [
          { status: 'requested', changedBy: new mongoose.Types.ObjectId(auth.userId), at: now, note: 'Custom request quote accepted' },
          { status: 'assigned', changedBy: new mongoose.Types.ObjectId(auth.userId), at: now, note: `Assigned from quote ${offerId}` }
        ],
        totalAmount: offer.price,
        advancePaid: 0,
        commissionPercent: 0,
        commissionAmount: 0,
        sakhiAmount: offer.price,
        deliveryAddress: resolvedAddress,
        notes: [existingRequest.specialInstructions, offer.note ? `(Quote Note: ${offer.note})` : ''].filter(Boolean).join(' ')
      }], { session });

      await CustomRequest.updateOne(
        { id },
        { $set: { acceptedOrderId: String(order._id) } },
        { session }
      );
      createdOrder = order;
    });
  } finally {
    await session.endSession();
  }

  if (conflictMessage || !createdOrder) {
    const existing = await Order.findOne({ customer: auth.userId, idempotencyKey }).select('+deliveryAddress').lean();
    if (existing) {
      return res.json({ success: true, replayed: true, data: safeOrderForCustomer(existing) });
    }
    return res.status(409).json({ success: false, message: conflictMessage || 'This request already has an accepted quote' });
  }

  res.json({
    success: true,
    message: 'Quote accepted and order created in database successfully',
    data: safeOrderForCustomer(createdOrder)
  });
}));
