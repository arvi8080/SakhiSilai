import mongoose, { Schema } from 'mongoose';

const paymentSchema = new Schema({
  id: { type: String, required: true },
  orderId: { type: String, required: true, index: true },
  customerId: { type: String, required: true },
  tailorId: { type: String, required: true },
  amount: { type: Number, required: true, min: 0 },
  paymentMethod: { type: String, enum: ['upi', 'partial_advance', 'cod'], required: true },
  paymentStatus: { type: String, enum: ['advance_paid', 'fully_paid', 'cash_received'], required: true },
  transactionId: { type: String, required: true, unique: true },
  timestamp: { type: String, required: true }
}, { collection: 'payments', versionKey: false });

paymentSchema.index({ transactionId: 1 }, { unique: true });

export const Payment = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
