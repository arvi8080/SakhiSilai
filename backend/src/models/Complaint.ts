import mongoose, { Schema } from 'mongoose';

const complaintSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  orderId: { type: String, default: '' },
  customerId: { type: String, default: '', index: true },
  customerName: { type: String, default: '' },
  subject: { type: String, default: '', maxlength: 300 },
  description: { type: String, default: '', maxlength: 2000 },
  status: { type: String, enum: ['open', 'investigating', 'resolved'], default: 'open', index: true },
  resolutionNote: { type: String, default: '', maxlength: 1000 }
}, { collection: 'complaints', timestamps: true, versionKey: false });

export const Complaint = mongoose.models.Complaint
  || mongoose.model('Complaint', complaintSchema);
