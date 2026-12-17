import mongoose, { Schema } from 'mongoose';

const profileSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  village: { type: String, required: true, trim: true },
  district: { type: String, required: true, trim: true },
  state: { type: String, required: true, trim: true },
  servicePincodes: { type: [String], default: [], validate: [(values: string[]) => values.every(value => /^\d{6}$/.test(value)), 'Pincodes must be 6 digits'] },
  areaLabel: { type: String, default: '', trim: true, maxlength: 200 },
  skills: { type: [String], default: [] },
  capacityPerWeek: { type: Number, default: 0, min: 0 },
  isApproved: { type: Boolean, default: false, index: true },
  rating: { type: Number, default: 0, min: 0, max: 5 },
  ratingCount: { type: Number, default: 0, min: 0 },
  completedOrders: { type: Number, default: 0, min: 0 }
  ,
  reservedCount: { type: Number, default: 0, min: 0 },
  reservationWeekStart: { type: Date }
}, { timestamps: true });

export const SakhiProfile = mongoose.models.SakhiProfile || mongoose.model('SakhiProfile', profileSchema);
