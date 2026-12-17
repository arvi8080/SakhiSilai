import mongoose, { Schema } from 'mongoose';

const commissionConfigSchema = new Schema({
  percent: { type: Number, required: true, min: 0, max: 100 },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

export const CommissionConfig = mongoose.models.CommissionConfig ||
  mongoose.model('CommissionConfig', commissionConfigSchema);
