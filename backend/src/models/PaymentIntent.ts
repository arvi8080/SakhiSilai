import mongoose, { Schema } from 'mongoose';

const paymentIntentSchema = new Schema({
  idempotencyKey: { type: String, required: true, unique: true },
  ownerId: { type: String, required: true, index: true },
  orderId: { type: String, required: true, index: true },
  amountPaise: { type: Number, required: true, min: 1 },
  paymentMethod: { type: String, enum: ['upi', 'partial_advance'], required: true },
  status: { type: String, enum: ['creating', 'created', 'failed', 'processing', 'paid'], required: true },
  createdAt: { type: Date, required: true },
  razorpayOrderId: { type: String, sparse: true, unique: true },
  razorpayPaymentId: { type: String, sparse: true, unique: true }
}, { collection: 'paymentIntents', versionKey: false });

paymentIntentSchema.index({ idempotencyKey: 1 }, { unique: true });

export const PaymentIntent = mongoose.models.PaymentIntent
  || mongoose.model('PaymentIntent', paymentIntentSchema);
