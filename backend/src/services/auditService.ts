import { AuditLog } from '../models/AuditLog.js';

export async function writeAudit(input: {
  actor?: string | null;
  action: string;
  entity: string;
  entityId: string;
  ip?: string;
  meta?: Record<string, unknown>;
}) {
  await AuditLog.create({
    actor: input.actor || null,
    action: input.action,
    entity: input.entity,
    entityId: input.entityId,
    ip: input.ip,
    meta: input.meta || {},
    at: new Date()
  });
}
