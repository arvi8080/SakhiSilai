import mongoose, { Schema } from 'mongoose';

const sakhiServicePriceSchema = new Schema({
  sakhi: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  service: { type: Schema.Types.ObjectId, ref: 'Service', required: true, index: true },
  price: { type: Number, required: true, min: 0 },
  estimatedDays: { type: Number, min: 1, max: 365 },
  isActive: { type: Boolean, default: true, index: true }
}, { timestamps: true });

sakhiServicePriceSchema.index({ sakhi: 1, service: 1 }, { unique: true });

export const SakhiServicePrice = mongoose.models.SakhiServicePrice || mongoose.model('SakhiServicePrice', sakhiServicePriceSchema);
