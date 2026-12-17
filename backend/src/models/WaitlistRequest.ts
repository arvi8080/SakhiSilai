import mongoose, { Schema } from 'mongoose';

const waitlistRequestSchema = new Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  whatsapp: { type: String, required: true, trim: true, match: /^\+?[0-9]{10,15}$/ },
  pincode: { type: String, required: true, match: /^\d{6}$/ },
  service: { type: Schema.Types.ObjectId, ref: 'Service' }
}, { timestamps: true });

export const WaitlistRequest = mongoose.models.WaitlistRequest || mongoose.model('WaitlistRequest', waitlistRequestSchema);
