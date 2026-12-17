import { CommissionConfig } from '../models/CommissionConfig.js';

export async function getCommissionPercent(): Promise<number> {
  const fromDatabase = await CommissionConfig.findOne().sort({ updatedAt: -1 }).lean();
  if (fromDatabase) return Number(fromDatabase.percent);
  const configured = Number(process.env.COMMISSION_PERCENT ?? 5);
  return Number.isFinite(configured) && configured >= 0 && configured <= 100 ? configured : 5;
}
