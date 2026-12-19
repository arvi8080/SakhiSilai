import mongoose, { Schema } from 'mongoose';

const orderSchema = new Schema({
  orderNumber: { type: String, unique: true, sparse: true },
  customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  sakhi: { type: Schema.Types.ObjectId, ref: 'SakhiProfile', default: null, index: true },
  service: { type: Schema.Types.ObjectId, ref: 'Service', default: null, index: true },
  deliveryPincode: { type: String, match: /^\d{6}$/ },
  unitPrice: { type: Number, min: 0 },
  deliveryFee: { type: Number, min: 0, default: 0 },
  estimatedDays: { type: Number, min: 1 },
  designAdjustment: { type: Number, min: 0, default: 0 },
  pricingSource: { type: String, enum: ['legacy', 'sakhi-service-price', 'sakhi-profile-design', 'sakhi-design-price'], default: 'legacy' },
  sakhiServicePrice: { type: Schema.Types.ObjectId, ref: 'SakhiServicePrice' },
  items: [{ type: Schema.Types.Mixed, required: true }],
  measurements: { type: Schema.Types.Mixed, required: true },
  fabricProvidedBy: { type: String, enum: ['customer', 'sakhi'], required: true },
  referenceImages: { type: [String], validate: [(v: string[]) => v.length <= 5, 'Maximum 5 images'] },
  deadline: { type: Date, required: true },
  status: { type: String, enum: ['placed', 'assigned', 'accepted', 'stitching', 'ready', 'delivered', 'completed', 'cancelled', 'rejected'], default: 'placed', index: true },
  statusHistory: [{ status: String, changedBy: { type: Schema.Types.ObjectId, ref: 'User' }, at: { type: Date, default: Date.now }, note: String }],
  totalAmount: { type: Number, required: true, min: 0 },
  advancePaid: { type: Number, default: 0, min: 0 },
  commissionPercent: { type: Number, required: true, min: 0, max: 100 },
  commissionAmount: { type: Number, required: true, min: 0 },
  sakhiAmount: { type: Number, required: true, min: 0 },
  payout: { type: Schema.Types.ObjectId, ref: 'Payout', default: null, index: true },
  deliveryAddress: { type: String, required: true, select: false },
  notes: { type: String, maxlength: 2000 }
}, { timestamps: true });

orderSchema.index({ customer: 1, status: 1, createdAt: -1 });
orderSchema.index({ sakhi: 1, status: 1, createdAt: -1 });
export const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);
