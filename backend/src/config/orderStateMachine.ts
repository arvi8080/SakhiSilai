export const ORDER_STATUSES = [
  'requested',
  'assigned',
  'accepted',
  'fabric_received',
  'cutting_started',
  'stitching',
  'quality_check',
  'ready',
  'delivered',
  'completed',
  'cancelled'
] as const;

export type OrderStatus = typeof ORDER_STATUSES[number];
export type OrderRole = 'customer' | 'sakhi' | 'admin';

const LEGACY_STATUS_MAP: Record<string, OrderStatus> = {
  placed: 'requested',
  rejected: 'requested'
};

export function normalizeOrderStatus(status: string): OrderStatus | undefined {
  if ((ORDER_STATUSES as readonly string[]).includes(status)) return status as OrderStatus;
  return LEGACY_STATUS_MAP[status];
}

export const orderStateMachine: Record<OrderStatus, Partial<Record<OrderStatus, OrderRole[]>>> = {
  requested: { assigned: ['admin'], cancelled: ['customer', 'admin'] },
  assigned: { accepted: ['sakhi'], requested: ['sakhi'], cancelled: ['customer', 'admin'] },
  accepted: { fabric_received: ['sakhi', 'admin'] },
  fabric_received: { cutting_started: ['sakhi', 'admin'] },
  cutting_started: { stitching: ['sakhi', 'admin'] },
  stitching: { quality_check: ['sakhi', 'admin'] },
  quality_check: { ready: ['sakhi', 'admin'] },
  ready: { delivered: ['sakhi', 'admin'] },
  delivered: { completed: ['customer', 'admin'] },
  completed: {},
  cancelled: {}
};

export function canTransition(from: string, to: string, role: OrderRole): boolean {
  const current = normalizeOrderStatus(from);
  const target = normalizeOrderStatus(to);
  return current !== undefined && target !== undefined &&
    (orderStateMachine[current][target] || []).includes(role);
}
