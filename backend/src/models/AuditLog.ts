import mongoose, { Schema } from 'mongoose';

const auditLogSchema = new Schema({
  actor: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  action: { type: String, required: true, index: true },
  entity: { type: String, required: true, index: true },
  entityId: { type: String, required: true, index: true },
  meta: { type: Schema.Types.Mixed, default: {} },
  ip: { type: String },
  at: { type: Date, default: Date.now, index: true }
}, { timestamps: false });

export const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
