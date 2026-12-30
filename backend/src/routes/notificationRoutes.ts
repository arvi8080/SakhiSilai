import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { Notification } from '../models/Notification.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { AuthenticatedRequest, asyncHandler, requireRole } from '../middleware/auth.js';

export const notificationRouter = Router();

const notificationCreateSchema = z.object({
  titleEn: z.string().trim().min(1).max(160),
  titleHi: z.string().trim().max(160).optional(),
  messageEn: z.string().trim().max(2000),
  messageHi: z.string().trim().max(2000).optional(),
  targetRole: z.enum(['all', 'customer', 'tailor', 'sakhi', 'admin']),
  recipientId: z.string().trim().min(1).max(100).optional(),
  type: z.enum(['order', 'quote', 'admin', 'payment', 'review', 'system']).optional()
}).strict();

const broadcastSchema = z.object({
  titleEn: z.string().trim().min(1).max(160),
  titleHi: z.string().trim().max(160).optional(),
  messageEn: z.string().trim().max(2000),
  messageHi: z.string().trim().max(2000).optional(),
  targetRole: z.enum(['all', 'customer', 'tailor', 'sakhi'])
}).strict();

// GET /api/v1/notifications
notificationRouter.get('/', asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const isTailor = auth.role === 'sakhi' || auth.role === 'tailor';
  const sakhiProfile = isTailor
    ? await SakhiProfile.findOne({ user: auth.userId }).select('_id').lean()
    : null;
  const profileId = sakhiProfile ? String(sakhiProfile._id) : undefined;

  let filter: Record<string, unknown> = {};
  if (auth.role !== 'admin') {
    const recipientMatch = profileId ? [auth.userId, profileId] : [auth.userId];
    const broadcastRoles = auth.role === 'customer'
      ? ['all', 'customer']
      : ['all', 'tailor', 'sakhi'];
    filter = {
      $or: [
        { recipientId: { $in: recipientMatch } },
        {
          $and: [
            { $or: [{ recipientId: { $exists: false } }, { recipientId: null }, { recipientId: '' }] },
            { targetRole: { $in: broadcastRoles } }
          ]
        }
      ]
    };
  }

  const results = await Notification.find(filter).sort({ timestamp: -1 }).limit(200).lean();
  res.json({ success: true, count: results.length, data: results });
}));

// POST /api/v1/notifications
notificationRouter.post('/', requireRole('admin'), asyncHandler(async (req: Request, res: Response) => {
  const input = notificationCreateSchema.parse(req.body);
  const normalizedTargetRole = input.targetRole === 'sakhi' ? 'tailor' : input.targetRole;

  const newNotif = await Notification.create({
    id: `n_${randomUUID()}`,
    targetRole: normalizedTargetRole,
    recipientId: input.recipientId,
    titleEn: input.titleEn,
    titleHi: input.titleHi || input.titleEn || 'सूचना',
    messageEn: input.messageEn,
    messageHi: input.messageHi || input.messageEn,
    timestamp: new Date().toISOString(),
    isRead: false,
    type: input.type || 'admin'
  });

  res.status(201).json({ success: true, message: 'Notification sent successfully', data: newNotif });
}));

// POST /api/v1/notifications/broadcast
notificationRouter.post('/broadcast', requireRole('admin'), asyncHandler(async (req: Request, res: Response) => {
  const input = broadcastSchema.parse(req.body);
  const normalizedTargetRole = input.targetRole === 'sakhi' ? 'tailor' : input.targetRole;

  const newNotif = await Notification.create({
    id: `n_${randomUUID()}`,
    targetRole: normalizedTargetRole,
    titleEn: input.titleEn,
    titleHi: input.titleHi || input.titleEn,
    messageEn: input.messageEn,
    messageHi: input.messageHi || input.messageEn,
    timestamp: new Date().toISOString(),
    isRead: false,
    type: 'admin'
  });

  res.status(201).json({ success: true, message: 'Broadcast notification sent to database', data: newNotif });
}));
