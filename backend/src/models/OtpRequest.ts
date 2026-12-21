import mongoose, { Schema } from 'mongoose';

const otpRequestSchema = new Schema({
  phone: { type: String, required: true, index: true },
  otpHash: { type: String, required: true, select: false },
  purpose: { type: String, enum: ['login', 'verify', 'password_reset'], required: true },
  expiresAt: { type: Date, required: true },
  attempts: { type: Number, default: 0 },
  usedAt: Date,
  ipHash: { type: String, select: false }
}, { timestamps: true });

otpRequestSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
otpRequestSchema.index({ phone: 1, createdAt: -1 });
export const OtpRequest = mongoose.models.OtpRequest || mongoose.model('OtpRequest', otpRequestSchema);
