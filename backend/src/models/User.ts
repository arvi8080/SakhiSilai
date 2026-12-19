import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  phone: {
    type: String,
    required(this: { role?: string }) { return this.role !== 'admin'; },
    unique: true,
    trim: true,
    index: true
  },
  phoneVerified: { type: Boolean, default: false },
  email: { type: String, trim: true, lowercase: true, sparse: true, unique: true },
  avatar: { type: String, default: '', maxlength: 80_000 },
  passwordHash: { type: String, select: false },
  village: { type: String, trim: true, maxlength: 100 },
  district: { type: String, trim: true, maxlength: 100 },
  state: { type: String, trim: true, maxlength: 100 },
  role: { type: String, enum: ['customer', 'sakhi', 'admin'], required: true, default: 'customer', index: true },
  isActive: { type: Boolean, default: true, index: true },
  isBlocked: { type: Boolean, default: false, index: true },
  language: { type: String, enum: ['hi', 'en', 'mr'], default: 'hi' },
  lastLoginAt: Date,
  failedLoginAttempts: { type: Number, default: 0, select: false },
  lockUntil: { type: Date, select: false },
  tokenVersion: { type: Number, default: 0, select: false }
}, { timestamps: true });

export type UserDocument = InferSchemaType<typeof userSchema> & { _id: mongoose.Types.ObjectId };
export const User = mongoose.models.User || mongoose.model('User', userSchema);
