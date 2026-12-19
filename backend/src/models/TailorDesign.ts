import mongoose, { Schema } from 'mongoose';

const tailorDesignSchema = new Schema({
  id: { type: String, required: true, unique: true },
  tailorId: { type: String, required: true, index: true },
  tailorName: { type: String, required: true },
  categoryId: { type: String, required: true },
  categoryName: { type: String, required: true },
  serviceId: { type: Schema.Types.ObjectId, ref: 'Service', default: null, index: true },
  title: { type: String, required: true, trim: true, maxlength: 100 },
  titleHi: { type: String, trim: true, maxlength: 100 },
  image: { type: String, required: true, maxlength: 80_000 },
  price: { type: Number, required: true, min: 1 },
  estDays: { type: Number, required: true, min: 1 },
  description: { type: String, default: '', maxlength: 2000 },
  isAvailable: { type: Boolean, default: true, index: true }
}, { timestamps: true, collection: 'designs' });

export const TailorDesign = mongoose.models.TailorDesign
  || mongoose.model('TailorDesign', tailorDesignSchema);
