import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Location } from '../models/Location.js';
import { requireAuth, requireRole, asyncHandler } from '../middleware/auth.js';

export const locationRouter = Router();

const addVillageSchema = z.object({
  stateId: z.string().trim().min(1).max(100),
  districtId: z.string().trim().min(1).max(100),
  villageName: z.string().trim().min(2).max(100)
}).strict();

// GET /api/v1/locations
locationRouter.get(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const locations = await Location.find({}).sort({ name: 1 }).lean();
    res.json({
      success: true,
      count: locations.length,
      data: locations
    });
  })
);

// POST /api/v1/locations/villages
locationRouter.post(
  '/villages',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req: Request, res: Response) => {
    const input = addVillageSchema.parse(req.body);
    const location = await Location.findOne({
      $or: [{ id: input.stateId }, { name: input.stateId }]
    });
    if (!location) {
      return res.status(404).json({
        success: false,
        message: 'State or district not found'
      });
    }

    const district = (location.districts as Array<{ id: string; name: string; villages: string[] }>)
      .find(item => item.id === input.districtId || item.name === input.districtId);
    if (!district) {
      return res.status(404).json({
        success: false,
        message: 'State or district not found'
      });
    }

    if (!district.villages.includes(input.villageName)) {
      district.villages.push(input.villageName);
      await location.save();
    }

    const locations = await Location.find({}).sort({ name: 1 }).lean();
    return res.status(201).json({
      success: true,
      message: `Village ${input.villageName} added successfully to database`,
      data: locations
    });
  })
);
