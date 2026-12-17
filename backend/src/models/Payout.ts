import mongoose, { Schema } from 'mongoose';

const payoutSchema = new Schema({
  sakhi: { type: Schema.Types.ObjectId, ref: 'SakhiProfile', required: true, index: true },
  orders: [{ type: Schema.Types.ObjectId, ref: 'Order' }],
  amount: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['pending', 'paid'], default: 'pending', index: true },
  paidAt: Date,
  reference: { type: String, trim: true }
}, { timestamps: true });

payoutSchema.index({ orders: 1 }, { unique: true });
export const Payout = mongoose.models.Payout || mongoose.model('Payout', payoutSchema);
