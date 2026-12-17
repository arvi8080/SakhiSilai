import { Router } from 'express';
import { z } from 'zod';
import { WaitlistRequest } from '../models/WaitlistRequest.js';
import { asyncHandler } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';

export const waitlistRouter = Router();

waitlistRouter.post('/', rateLimit(10, 60_000), asyncHandler(async (req, res) => {
  const input = z.object({
    name: z.string().trim().min(2).max(100),
    whatsapp: z.string().regex(/^\+?[0-9]{10,15}$/),
    pincode: z.string().regex(/^\d{6}$/),
    serviceId: z.string().regex(/^[a-f0-9]{24}$/i).optional()
  }).strict().parse(req.body);
  await WaitlistRequest.create({
    name: input.name,
    whatsapp: input.whatsapp,
    pincode: input.pincode,
    ...(input.serviceId ? { service: input.serviceId } : {})
  });
  res.status(201).json({ success: true, message: 'Request saved.' });
}));
