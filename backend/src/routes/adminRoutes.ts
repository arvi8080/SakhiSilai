import { Router, Request, Response } from 'express';
import { db } from '../data/db.js';
import { User } from '../models/User.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { Order } from '../models/Order.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { z } from 'zod';
import { writeAudit } from '../services/auditService.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { TailorProfile } from '../types/index.js';

export const adminRouter = Router();

interface ApplicantUser {
  _id?: unknown;
  name?: string;
  phone?: string;
  email?: string;
}

interface SakhiProfileSummary {
  _id: unknown;
  user: unknown;
  applicantName?: string;
  applicantPhone?: string;
  applicantEmail?: string;
  state?: string;
  district?: string;
  village?: string;
  areaLabel?: string;
  bio?: string;
  experienceYears?: number;
  rating?: number;
  ratingCount?: number;
  completedOrders?: number;
  capacityPerWeek?: number;
  reservedCount?: number;
  startingPrice?: number;
  skills?: string[];
  applicationStatus?: string;
  isApproved?: boolean;
  createdAt?: Date | string;
}

function isApplicantUser(value: unknown): value is ApplicantUser {
  return typeof value === 'object' && value !== null
    && ('name' in value || 'phone' in value || 'email' in value);
}

function toAdminTailorProfile(profile: SakhiProfileSummary): TailorProfile & { email?: string } {
  const user = isApplicantUser(profile.user) ? profile.user : null;
  const createdAt = profile.createdAt ? new Date(profile.createdAt).toISOString() : new Date().toISOString();
  const applicationStatus = profile.applicationStatus === 'approved' || profile.isApproved
    ? 'approved'
    : profile.applicationStatus === 'rejected'
      ? 'rejected'
      : 'pending';
  return {
    id: String(profile._id),
    userId: String(user?._id ?? profile.user),
    name: user?.name ?? profile.applicantName ?? '',
    phone: user?.phone ?? profile.applicantPhone ?? '',
    email: user?.email ?? profile.applicantEmail,
    avatar: '',
    state: profile.state || '',
    district: profile.district || '',
    village: profile.village || '',
    addressApprox: profile.areaLabel || '',
    bio: profile.bio || '',
    experienceYears: profile.experienceYears ?? 0,
    rating: profile.rating ?? 0,
    reviewCount: profile.ratingCount ?? 0,
    completedOrdersCount: profile.completedOrders ?? 0,
    availability: 'available',
    maxActiveOrders: profile.capacityPerWeek ?? 0,
    currentActiveOrders: profile.reservedCount ?? 0,
    servicesOffered: [],
    startingPrice: profile.startingPrice ?? 300,
    estCompletionDays: 3,
    skills: profile.skills ?? [],
    galleryImages: [],
    isVerified: applicationStatus === 'approved',
    applicationStatus,
    joinedDate: createdAt.slice(0, 10)
  };
}

interface CustomerStats {
  totalCustomers: number;
  verifiedCustomers: number;
}

// GET /api/admin/tailors
adminRouter.get('/tailors', async (_req: Request, res: Response) => {
  const applications = await SakhiProfile.find({ applicationStatus: { $ne: 'rejected' } })
    .populate('user', 'name phone email')
    .sort({ createdAt: -1 })
    .lean();
  const applicationProfiles = applications.map(application => toAdminTailorProfile(application));
  const applicationUserIds = new Set(applicationProfiles.map(profile => profile.userId));
  const data = [
    ...db.tailors.filter(tailor => tailor.applicationStatus !== 'rejected' && !applicationUserIds.has(tailor.userId)),
    ...applicationProfiles
  ];
  res.json({ success: true, count: data.length, data });
});

// GET /api/admin/stats
adminRouter.get('/stats', async (_req: Request, res: Response) => {
  const [
    customerStats,
    totalTailors,
    verifiedTailors,
    pendingTailors,
    totalOrders,
    activeOrders,
    completedOrders,
    revenueSummary
  ] = await Promise.all([
    User.aggregate<CustomerStats>([
      { $match: { role: 'customer' } },
      {
        $group: {
          _id: null,
          totalCustomers: { $sum: 1 },
          verifiedCustomers: {
            $sum: { $cond: [{ $eq: ['$phoneVerified', true] }, 1, 0] }
          }
        }
      }
    ]),
    SakhiProfile.countDocuments({}),
    SakhiProfile.countDocuments({ isApproved: true }),
    SakhiProfile.countDocuments({ applicationStatus: 'pending', isApproved: false }),
    Order.countDocuments({}),
    Order.countDocuments({ status: { $nin: ['completed', 'cancelled'] } }),
    Order.countDocuments({ status: 'completed' }),
    Order.aggregate<{ totalRevenue: number }>([
      { $match: { status: 'completed' } },
      { $group: { _id: null, totalRevenue: { $sum: '$totalAmount' } } }
    ])
  ]);
  const totalCustomers = customerStats[0]?.totalCustomers ?? 0;
  const verifiedCustomers = customerStats[0]?.verifiedCustomers ?? 0;
  const totalRevenue = revenueSummary[0]?.totalRevenue ?? 0;

  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    data: {
      totalCustomers,
      verifiedCustomers,
      unverifiedCustomers: totalCustomers - verifiedCustomers,
      verifiedCustomerPercentage: totalCustomers === 0
        ? 0
        : Math.round((verifiedCustomers / totalCustomers) * 100),
      totalTailors,
      verifiedTailors,
      pendingTailors,
      totalOrders,
      activeOrders,
      completedOrders,
      totalRevenue
    }
  });
});

adminRouter.get('/users', async (req: Request, res: Response) => {
  const input = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50)
  }).parse(req.query);
  const filter = { role: 'customer' };
  const [users, total] = await Promise.all([
    User.find(filter)
      .select('name email phone phoneVerified village district state avatar role isActive isBlocked createdAt')
      .sort({ createdAt: -1 })
      .skip((input.page - 1) * input.limit)
      .limit(input.limit)
      .lean(),
    User.countDocuments(filter)
  ]);
  res.json({
    success: true,
    data: users.map(user => ({
      id: String(user._id),
      name: user.name,
      email: user.email,
      phone: user.phone,
      isVerified: user.phoneVerified,
      village: user.village || '',
      district: user.district || '',
      state: user.state || '',
      avatar: user.avatar || '',
      role: user.role,
      isBlocked: user.isBlocked,
      createdAt: user.createdAt
    })),
    pagination: { page: input.page, limit: input.limit, total, pages: Math.ceil(total / input.limit) }
  });
});

adminRouter.get('/complaints', (_req: Request, res: Response) => {
  res.json({ success: true, count: db.complaints.length, data: db.complaints });
});

adminRouter.post('/users/:id/block', async (req: Request, res: Response) => {
  const { isBlocked } = z.object({ isBlocked: z.boolean() }).strict().parse(req.body);
  const auth = (req as AuthenticatedRequest).auth!;
  const user = await User.findOneAndUpdate(
    { _id: req.params.id, role: 'customer' },
    { $set: { isBlocked }, $inc: { tokenVersion: 1 } },
    { new: true, runValidators: true }
  ).select('name email phone phoneVerified village district state avatar role isActive isBlocked createdAt');
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  await RefreshToken.updateMany(
    { user: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  await writeAudit({
    actor: auth.userId,
    action: isBlocked ? 'user.block' : 'user.unblock',
    entity: 'User',
    entityId: String(user._id),
    ip: req.ip
  });
  res.json({
    success: true,
    message: `User ${user.name} ${isBlocked ? 'blocked' : 'unblocked'}`,
    data: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      phone: user.phone,
      isVerified: user.phoneVerified,
      village: user.village || '',
      district: user.district || '',
      state: user.state || '',
      avatar: user.avatar || '',
      role: user.role,
      isBlocked: user.isBlocked,
      createdAt: user.createdAt
    }
  });
});

adminRouter.post('/complaints/:id/resolve', (req: Request, res: Response) => {
  const { id } = req.params;
  const { status, resolutionNote } = req.body;
  const complaint = db.complaints.find(item => item.id === id);
  if (!complaint) {
    return res.status(404).json({ success: false, message: 'Complaint not found' });
  }

  const safeStatus = status === 'investigating' || status === 'resolved' ? status : 'resolved';
  db.resolveComplaint(id, safeStatus, resolutionNote || 'Resolved by SakhiSilai platform admin');

  res.json({
    success: true,
    message: `Complaint ${id} updated to ${safeStatus}`,
    data: { ...complaint, status: safeStatus, resolutionNote: resolutionNote || 'Resolved by SakhiSilai platform admin' }
  });
});

const handleVerifyTailor = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { isVerified } = req.body;

  const application = await SakhiProfile.findById(id);
  if (application) {
    if (typeof isVerified !== 'boolean') {
      return res.status(400).json({ success: false, message: 'isVerified must be a boolean' });
    }

    application.isApproved = isVerified;
    application.applicationStatus = isVerified ? 'approved' : 'rejected';
    await application.save();
    const user = await User.findByIdAndUpdate(
      application.user,
      { $set: { role: isVerified ? 'sakhi' : 'customer' } },
      { new: true }
    ).lean();
    const existingTailor = db.tailors.find(tailor => tailor.userId === String(application.user));
    if (isVerified && user) {
      const tailorProfile = toAdminTailorProfile({ ...application.toObject(), user });
      if (existingTailor) {
        db.updateTailorProfile(existingTailor.id, tailorProfile);
      } else {
        db.addTailor(tailorProfile);
      }
    } else if (existingTailor) {
      db.updateTailorProfile(existingTailor.id, {
        isVerified: false,
        applicationStatus: 'rejected'
      });
    }
    await writeAudit({
      actor: (req as AuthenticatedRequest).auth?.userId,
      action: isVerified ? 'tailor.application.approved' : 'tailor.application.rejected',
      entity: 'SakhiProfile',
      entityId: String(application._id),
      ip: req.ip
    });

    return res.json({
      success: true,
      message: `Tailor application ${isVerified ? 'approved' : 'rejected'}`,
      data: toAdminTailorProfile({ ...application.toObject(), user })
    });
  }

  const tailor = db.tailors.find(t => t.id === id);
  if (!tailor) {
    return res.status(404).json({ success: false, message: 'Tailor profile not found' });
  }

  db.verifyTailor(id, Boolean(isVerified));
  const updatedTailor = db.tailors.find(t => t.id === id);

  res.json({
    success: true,
    message: `Tailor ${tailor.name} ${isVerified ? 'verified & approved' : 'suspended'}`,
    data: updatedTailor
  });
};

// PATCH /api/admin/tailors/:id/verify
adminRouter.patch('/tailors/:id/verify', handleVerifyTailor);

// POST /api/admin/tailors/:id/verify (For frontend compatibility)
adminRouter.post('/tailors/:id/verify', handleVerifyTailor);
