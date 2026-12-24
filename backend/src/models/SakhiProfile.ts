import mongoose, { Schema } from 'mongoose';

const profileSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  applicantName: { type: String, trim: true, maxlength: 100 },
  applicantPhone: { type: String, trim: true, maxlength: 20 },
  applicantEmail: { type: String, trim: true, lowercase: true, maxlength: 254 },
  village: { type: String, required: true, trim: true },
  district: { type: String, required: true, trim: true },
  state: { type: String, required: true, trim: true },
  servicePincodes: { type: [String], default: [], validate: [(values: string[]) => values.every(value => /^\d{6}$/.test(value)), 'Pincodes must be 6 digits'] },
  areaLabel: { type: String, default: '', trim: true, maxlength: 200 },
  fullAddress: { type: String, trim: true, maxlength: 500 },
  availability: { type: String, enum: ['available', 'limited', 'unavailable'], default: 'available', index: true },
  skills: { type: [String], default: [] },
  bio: { type: String, default: '', trim: true, maxlength: 2000 },
  galleryImages: {
    type: [String],
    default: [],
    validate: [(values: string[]) => values.length <= 24 && values.every(value =>
      typeof value === 'string' &&
      value.length <= 80_000 &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
    ), 'Gallery must contain up to 24 valid JPEG images']
  },
  experienceYears: { type: Number, default: 0, min: 0, max: 60 },
  startingPrice: { type: Number, default: 300, min: 100, max: 100000 },
  applicationStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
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
