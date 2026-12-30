import mongoose, { Schema } from 'mongoose';

const notificationSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  targetRole: { type: String, enum: ['all', 'customer', 'tailor', 'sakhi', 'admin'], required: true, index: true },
  recipientId: { type: String, default: undefined, index: true },
  titleEn: { type: String, required: true, maxlength: 160 },
  titleHi: { type: String, default: '', maxlength: 160 },
  messageEn: { type: String, default: '', maxlength: 2000 },
  messageHi: { type: String, default: '', maxlength: 2000 },
  timestamp: { type: String, required: true },
  isRead: { type: Boolean, default: false },
  type: { type: String, enum: ['order', 'quote', 'admin', 'payment', 'review', 'system'], default: 'admin' }
}, { collection: 'notifications', versionKey: false });

notificationSchema.index({ timestamp: -1 });

export const Notification = mongoose.models.Notification
  || mongoose.model('Notification', notificationSchema);
