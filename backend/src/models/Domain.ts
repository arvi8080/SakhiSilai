import mongoose, { Schema } from 'mongoose';

const localizedSchema = new Schema({
  hi: { type: String, required: true },
  en: { type: String, required: true },
  mr: { type: String, required: true }
}, { _id: false });

const serviceSchema = new Schema({
  name: { type: localizedSchema, required: true },
  category: { type: String, required: true, index: true },
  description: { type: localizedSchema, default: undefined },
  basePrice: { type: Number, min: 0 },
  priceMin: { type: Number, min: 0 },
  priceMax: { type: Number, min: 0 },
  estimatedDays: { type: Number, required: true, min: 1 },
  isActive: { type: Boolean, default: true, index: true }
}, { timestamps: true });

serviceSchema.pre('validate', function () {
  const min = this.get('priceMin');
  const max = this.get('priceMax');
  if (min !== undefined && max !== undefined && Number(min) > Number(max)) {
    this.invalidate('priceMax', 'priceMax must be greater than or equal to priceMin');
  }
});

export const Service = mongoose.models.Service || mongoose.model('Service', serviceSchema);
