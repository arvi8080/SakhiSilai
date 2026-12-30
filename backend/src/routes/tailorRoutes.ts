import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { computeHyperlocalMatches } from '../services/matchingService.js';
import { AuthenticatedRequest, asyncHandler, requireAuth, requireRole } from '../middleware/auth.js';
import type { DesignCatalogItem, TailorProfile } from '../types/index.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { TailorDesign } from '../models/TailorDesign.js';
import { Service } from '../models/Domain.js';
import { SakhiServicePrice } from '../models/SakhiServicePrice.js';
import { User } from '../models/User.js';

export const tailorRouter = Router();

const designInputSchema = z.object({
  title: z.string().trim().min(2).max(100),
  categoryId: z.string().trim().min(1).max(100).optional(),
  categoryName: z.string().trim().min(1).max(100).optional(),
  serviceId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  image: z.string().max(80_000).refine(value =>
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value) || /^https:\/\//i.test(value),
    'Choose a valid image under 55 KB or provide an HTTPS image URL'
  ),
  price: z.coerce.number().finite().positive().max(100_000),
  estDays: z.coerce.number().int().min(1).max(365).default(3),
  description: z.string().trim().max(2000).optional()
}).strict();
const tailorProfileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().regex(/^\+?[0-9]{10,15}$/).optional(),
  village: z.string().trim().min(1).max(100).optional(),
  district: z.string().trim().min(1).max(100).optional(),
  addressApprox: z.string().trim().max(200).optional(),
  bio: z.string().trim().max(2000).optional(),
  experienceYears: z.coerce.number().int().min(0).max(60).optional(),
  startingPrice: z.coerce.number().finite().min(100).max(100000).optional(),
  skills: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  avatar: z.string().max(80_000).refine(value =>
    value === '' || /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value),
    'Choose a valid JPEG profile photo'
  ).optional()
}).strict();
const galleryImageSchema = z.object({
  image: z.string().max(80_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/)
}).strict();

interface ProfileUser {
  _id?: unknown;
  name: string;
  phone: string;
  role: string;
  isActive: boolean;
  isBlocked: boolean;
  avatar?: string;
}

interface ProfileWithUser {
  _id: unknown;
  isApproved: boolean;
  user: ProfileUser;
  state: string;
  district: string;
  village: string;
  areaLabel?: string;
  bio?: string;
  experienceYears?: number;
  rating?: number;
  ratingCount?: number;
  completedOrders?: number;
  capacityPerWeek?: number;
  reservedCount?: number;
  reservationWeekStart?: Date | string;
  availability?: 'available' | 'limited' | 'unavailable';
  startingPrice?: number;
  skills?: string[];
  galleryImages?: string[];
  createdAt?: Date;
}

function isActiveApprovedProfile(value: unknown): value is ProfileWithUser {
  if (typeof value !== 'object' || value === null) return false;
  const profile = value as { _id?: unknown; isApproved?: unknown; user?: unknown };
  if (typeof profile.user !== 'object' || profile.user === null) return false;
  const user = profile.user as Record<string, unknown>;
  return profile.isApproved === true &&
    typeof user.name === 'string' &&
    user.role === 'sakhi' &&
    user.isActive === true &&
    user.isBlocked !== true;
}

function toDesignCatalogItem(design: DesignCatalogItem, tailorName: string): DesignCatalogItem {
  return {
    id: design.id,
    tailorId: design.tailorId,
    tailorName,
    categoryId: design.categoryId,
    categoryName: design.categoryName,
    ...(design.serviceId ? { serviceId: String(design.serviceId) } : {}),
    title: design.title,
    titleHi: design.titleHi,
    image: design.image,
    price: design.price,
    estDays: design.estDays,
    description: design.description || '',
    isAvailable: design.isAvailable
  };
}

function getCurrentWeekStartMs(): number {
  const weekStart = new Date();
  weekStart.setUTCHours(0, 0, 0, 0);
  weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
  return weekStart.getTime();
}

function toTailorLocationProfile(profile: ProfileWithUser): TailorProfile {
  const currentWeekStart = getCurrentWeekStartMs();
  const profileWeekStart = profile.reservationWeekStart ? new Date(profile.reservationWeekStart).getTime() : null;
  const activeCount = profileWeekStart === currentWeekStart ? Number(profile.reservedCount) || 0 : 0;
  return {
    id: String(profile._id),
    userId: String((profile.user as ProfileUser & { _id?: unknown })._id || ''),
    name: profile.user.name,
    phone: '',
    avatar: profile.user.avatar || '',
    state: profile.state,
    district: profile.district,
    village: profile.village,
    addressApprox: profile.village,
    bio: profile.bio || '',
    experienceYears: Number(profile.experienceYears) || 0,
    rating: Number(profile.rating) || 0,
    reviewCount: Number(profile.ratingCount) || 0,
    completedOrdersCount: Number(profile.completedOrders) || 0,
    availability: profile.availability === 'limited' || profile.availability === 'unavailable'
      ? profile.availability
      : 'available',
    maxActiveOrders: Number(profile.capacityPerWeek) || 0,
    currentActiveOrders: activeCount,
    servicesOffered: [],
    startingPrice: Number(profile.startingPrice) || 300,
    estCompletionDays: 3,
    skills: profile.skills || [],
    galleryImages: profile.galleryImages || [],
    isVerified: true,
    applicationStatus: 'approved',
    joinedDate: profile.createdAt instanceof Date ? profile.createdAt.toISOString().slice(0, 10) : ''
  };
}

function toPublicTailorProfile(profile: ProfileWithUser) {
  const currentWeekStart = getCurrentWeekStartMs();
  const profileWeekStart = profile.reservationWeekStart ? new Date(profile.reservationWeekStart).getTime() : null;
  const activeCount = profileWeekStart === currentWeekStart ? Number(profile.reservedCount) || 0 : 0;
  return {
    id: String(profile._id),
    name: profile.user.name,
    avatar: profile.user.avatar || '',
    state: profile.state,
    district: profile.district,
    village: profile.village,
    bio: profile.bio || '',
    experienceYears: Number(profile.experienceYears) || 0,
    rating: Number(profile.rating) || 0,
    reviewCount: Number(profile.ratingCount) || 0,
    completedOrdersCount: Number(profile.completedOrders) || 0,
    availability: profile.availability === 'limited' || profile.availability === 'unavailable'
      ? profile.availability
      : 'available' as const,
    maxActiveOrders: Number(profile.capacityPerWeek) || 0,
    currentActiveOrders: activeCount,
    servicesOffered: [] as string[],
    startingPrice: Number(profile.startingPrice) || 300,
    estCompletionDays: 3,
    skills: profile.skills || [],
    galleryImages: profile.galleryImages || [],
    isVerified: true,
    applicationStatus: 'approved' as const,
    joinedDate: profile.createdAt instanceof Date ? profile.createdAt.toISOString().slice(0, 10) : ''
  };
}

// GET /api/v1/tailors/me
tailorRouter.get('/me', requireAuth, requireRole('tailor'), asyncHandler(async (req: Request, res: Response) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findOne({ user: auth.userId })
    .populate('user', 'name phone avatar role isActive isBlocked')
    .lean();
  if (!isActiveApprovedProfile(profile)) {
    return res.status(404).json({ success: false, message: 'Tailor profile not found for this account' });
  }
  res.json({
    success: true,
    data: {
      ...toTailorLocationProfile(profile),
      phone: profile.user.phone || '',
      addressApprox: profile.areaLabel || profile.village
    }
  });
}));

// GET /api/tailors/nearby
const nearbyQuerySchema = z.object({
  state: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
  village: z.string().trim().max(100).optional()
});

tailorRouter.get('/nearby', asyncHandler(async (req: Request, res: Response) => {
  const input = nearbyQuerySchema.parse(req.query);
  const state = input.state || 'Uttar Pradesh';
  const district = input.district || 'Lucknow';
  const village = input.village || 'Mohanlalganj';
  const profiles = await SakhiProfile.find({ isApproved: true })
    .populate('user', 'name phone avatar role isActive isBlocked')
    .lean();
  const allTailors = profiles
    .filter(isActiveApprovedProfile)
    .filter(profile => [profile.state, profile.district, profile.village]
      .every(value => typeof value === 'string' && value.trim()))
    .map(toPublicTailorProfile);
  const matches = computeHyperlocalMatches(allTailors, state, district, village);
  res.json({ success: true, count: matches.length, data: matches });
}));

// GET /api/tailors/designs
tailorRouter.get('/designs', asyncHandler(async (_req: Request, res: Response) => {
  const [profiles, designs] = await Promise.all([
    SakhiProfile.find({ isApproved: true })
      .populate('user', 'name role isActive isBlocked')
      .lean(),
    TailorDesign.find({ isAvailable: true }).lean()
  ]);
  const namesByProfileId = new Map(
    profiles.filter(isActiveApprovedProfile).map(profile => [
      String(profile._id),
      profile.user.name
    ])
  );
  const visibleDesigns = designs
    .filter(design => namesByProfileId.has(design.tailorId))
    .map(design => toDesignCatalogItem(design, namesByProfileId.get(design.tailorId)!));
  res.json({ success: true, count: visibleDesigns.length, data: visibleDesigns });
}));

tailorRouter.get('/:id/designs', asyncHandler(async (req: Request, res: Response) => {
  const profile = await SakhiProfile.findById(req.params.id)
    .populate('user', 'name role isActive isBlocked')
    .lean();
  if (!isActiveApprovedProfile(profile)) {
    res.status(404).json({ success: false, message: 'Tailor profile not found' });
    return;
  }
  const designs = await TailorDesign.find({ tailorId: String(profile._id), isAvailable: true }).lean();
  res.json({
    success: true,
    count: designs.length,
    data: designs.map(design => toDesignCatalogItem(design, profile.user.name))
  });
}));

// PATCH /api/v1/tailors/:id
// Tailor can edit their own public profile and service information

tailorRouter.patch('/:id', requireAuth, requireRole('tailor', 'admin'), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const auth = (req as AuthenticatedRequest).auth!;
  const input = tailorProfileUpdateSchema.parse(req.body);
  const filter = auth.role === 'admin' ? { _id: id } : { _id: id, user: auth.userId };
  const profile = await SakhiProfile.findOne(filter).select('user').lean();
  if (!profile) {
    return res.status(404).json({ success: false, message: 'Tailor profile not found' });
  }
  const user = await User.findById(profile.user).select('phone').lean();
  if (!user) {
    return res.status(404).json({ success: false, message: 'Tailor account not found' });
  }
  if (input.phone !== undefined && input.phone !== user.phone) {
    return res.status(400).json({ success: false, message: 'Phone changes require phone verification.' });
  }
  const profileUpdates: Record<string, unknown> = {};
  for (const field of ['village', 'district', 'bio', 'experienceYears', 'startingPrice', 'skills'] as const) {
    if (input[field] !== undefined) profileUpdates[field] = input[field];
  }
  if (input.addressApprox !== undefined) profileUpdates.areaLabel = input.addressApprox;
  const userUpdates: Record<string, unknown> = {};
  if (input.name !== undefined) userUpdates.name = input.name;
  if (input.avatar !== undefined) userUpdates.avatar = input.avatar;

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (Object.keys(profileUpdates).length) {
        const updatedProfile = await SakhiProfile.findOneAndUpdate(
          filter,
          { $set: profileUpdates },
          { new: true, runValidators: true, session }
        );
        if (!updatedProfile) throw new Error('Tailor profile could not be updated');
      }
      if (Object.keys(userUpdates).length) {
        const updatedUser = await User.findByIdAndUpdate(profile.user, { $set: userUpdates }, {
          new: true,
          runValidators: true,
          session
        });
        if (!updatedUser) throw new Error('Tailor account could not be updated');
      }
    });
  } finally {
    await session.endSession();
  }

  const updated = await SakhiProfile.findById(id)
    .populate('user', 'name phone avatar role isActive isBlocked')
    .lean();
  if (!updated || (!isActiveApprovedProfile(updated) && auth.role !== 'admin')) {
    return res.status(404).json({ success: false, message: 'Tailor profile not found' });
  }
  const updatedUser = updated.user as ProfileUser | null | undefined;
  res.json({
    success: true,
    message: 'Tailor profile updated',
    data: {
      ...toTailorLocationProfile(updated as unknown as ProfileWithUser),
      isVerified: Boolean(updated.isApproved),
      applicationStatus: updated.isApproved ? 'approved' : (updated.applicationStatus || 'pending'),
      phone: updatedUser?.phone || '',
      addressApprox: updated.areaLabel || updated.village
    }
  });
}));

// POST /api/tailors/:id/gallery
tailorRouter.post('/:id/gallery', requireAuth, requireRole('tailor'), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const auth = (req as AuthenticatedRequest).auth!;
  const { image } = galleryImageSchema.parse(req.body);
  const profile = await SakhiProfile.findOneAndUpdate({
    _id: id,
    user: auth.userId,
    isApproved: true,
    $expr: { $lt: [{ $size: { $ifNull: ['$galleryImages', []] } }, 24] }
  }, { $push: { galleryImages: image } }, { new: true, runValidators: true })
    .populate('user', 'name phone avatar role isActive isBlocked')
    .lean();
  if (!isActiveApprovedProfile(profile)) {
    const exists = await SakhiProfile.exists({ _id: id, user: auth.userId, isApproved: true });
    if (!exists) return res.status(404).json({ success: false, message: 'Tailor profile not found for this account' });
    return res.status(400).json({ success: false, message: 'Gallery can contain up to 24 photos' });
  }
  res.status(201).json({
    success: true,
    message: 'Photo added to your gallery',
    data: { ...toTailorLocationProfile(profile), phone: profile.user.phone || '' }
  });
}));

// DELETE /api/tailors/:id/gallery/:imageIndex
tailorRouter.delete('/:id/gallery/:imageIndex', requireAuth, requireRole('tailor'), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const imageIndex = Number(req.params.imageIndex);
  const auth = (req as AuthenticatedRequest).auth!;
  const current = await SakhiProfile.findOne({ _id: id, user: auth.userId, isApproved: true }).select('galleryImages').lean();
  if (!current) return res.status(404).json({ success: false, message: 'Tailor profile not found for this account' });
  const galleryImages = current.galleryImages || [];
  if (!Number.isInteger(imageIndex) || imageIndex < 0 || imageIndex >= galleryImages.length) {
    return res.status(404).json({ success: false, message: 'Gallery photo not found' });
  }
  const updated = await SakhiProfile.findOneAndUpdate(
    { _id: id, user: auth.userId, isApproved: true, galleryImages },
    { $set: { galleryImages: galleryImages.filter((image: string, index: number) => index !== imageIndex) } },
    { new: true, runValidators: true }
  ).populate('user', 'name phone avatar role isActive isBlocked').lean();
  if (!isActiveApprovedProfile(updated)) {
    return res.status(409).json({ success: false, message: 'Gallery changed; reload and try again.' });
  }
  res.json({
    success: true,
    message: 'Photo removed from your gallery',
    data: { ...toTailorLocationProfile(updated), phone: updated.user.phone || '' }
  });
}));

// POST /api/v1/tailors/:id/designs
tailorRouter.post('/:id/designs', requireAuth, requireRole('tailor'), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const auth = (req as AuthenticatedRequest).auth!;
  const input = designInputSchema.parse(req.body);
  const profile = await SakhiProfile.findOne({ _id: id, user: auth.userId })
    .populate('user', 'name role isActive isBlocked')
    .lean();
  if (!isActiveApprovedProfile(profile)) {
    res.status(404).json({ success: false, message: 'Tailor profile not found for this account' });
    return;
  }

  const categoryName = input.categoryName || 'Custom Design';
  if (input.serviceId) {
    const [service, sakhiPrice] = await Promise.all([
      Service.findOne({ _id: input.serviceId, isActive: true }).lean(),
      SakhiServicePrice.findOne({ sakhi: profile.user._id, service: input.serviceId, isActive: true }).lean()
    ]);
    const price = Number(sakhiPrice?.price);
    if (
      !service || !sakhiPrice || !Number.isFinite(price) || price <= 0 ||
      price < Number(service.priceMin) || price > Number(service.priceMax)
    ) {
      res.status(400).json({ success: false, message: 'Choose one of your active services with a valid rate.', code: 'SAKHI_SERVICE_UNAVAILABLE' });
      return;
    }
  }
  const design = await TailorDesign.create({
    id: `d_${randomUUID()}`,
    tailorId: String(profile._id),
    tailorName: profile.user.name,
    categoryId: input.categoryId || (categoryName.toLowerCase().includes('blouse') ? 'blouse' : 'custom'),
    categoryName,
    serviceId: input.serviceId,
    title: input.title,
    image: input.image,
    price: input.price,
    estDays: input.estDays,
    description: input.description || '',
    isAvailable: true
  });
  res.status(201).json({
    success: true,
    message: 'Design added to catalog',
    data: toDesignCatalogItem(design.toObject(), profile.user.name)
  });
}));

tailorRouter.patch('/:id/designs/:designId/service', requireAuth, requireRole('tailor'), asyncHandler(async (req: Request, res: Response) => {
  const { id, designId } = req.params;
  const auth = (req as AuthenticatedRequest).auth!;
  const input = z.object({ serviceId: z.string().regex(/^[a-f0-9]{24}$/i).nullable() }).strict().parse(req.body);
  const profile = await SakhiProfile.findOne({ _id: id, user: auth.userId, isApproved: true })
    .populate('user', 'name role isActive isBlocked')
    .lean();
  if (!isActiveApprovedProfile(profile)) {
    res.status(404).json({ success: false, message: 'Tailor profile not found for this account' });
    return;
  }
  if (input.serviceId) {
    const [service, sakhiPrice] = await Promise.all([
      Service.findOne({ _id: input.serviceId, isActive: true }).lean(),
      SakhiServicePrice.findOne({ sakhi: auth.userId, service: input.serviceId, isActive: true }).lean()
    ]);
    const price = Number(sakhiPrice?.price);
    if (
      !service || !sakhiPrice || !Number.isFinite(price) || price <= 0 ||
      price < Number(service.priceMin) || price > Number(service.priceMax)
    ) {
      res.status(400).json({ success: false, message: 'Choose one of your active services with a valid rate.', code: 'SAKHI_SERVICE_UNAVAILABLE' });
      return;
    }
  }
  const design = await TailorDesign.findOneAndUpdate(
    { id: designId, tailorId: id },
    { $set: { serviceId: input.serviceId } },
    { new: true, runValidators: true }
  );
  if (!design) {
    res.status(404).json({ success: false, message: 'Design or tailor profile not found' });
    return;
  }
  res.json({ success: true, data: toDesignCatalogItem(design.toObject(), profile.user.name) });
}));

// DELETE /api/tailors/:id/designs/:designId
tailorRouter.delete('/:id/designs/:designId', requireAuth, requireRole('tailor'), asyncHandler(async (req: Request, res: Response) => {
  const { id, designId } = req.params;
  const auth = (req as AuthenticatedRequest).auth!;
  const profile = await SakhiProfile.findOne({ _id: id, user: auth.userId, isApproved: true }).lean();
  if (!profile) {
    res.status(404).json({ success: false, message: 'Design or tailor profile not found' });
    return;
  }

  const design = await TailorDesign.findOneAndDelete({ id: designId, tailorId: id });
  if (!design) {
    res.status(404).json({ success: false, message: 'Design or tailor profile not found' });
    return;
  }
  res.json({ success: true, message: 'Design removed from catalog' });
}));
