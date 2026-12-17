export type OrderStatus =
  | 'placed' | 'assigned' | 'accepted' | 'stitching'
  | 'ready' | 'delivered' | 'completed' | 'cancelled' | 'rejected';

export type OrderRole = 'customer' | 'sakhi' | 'admin';

export const orderStateMachine: Record<OrderStatus, Partial<Record<OrderStatus, OrderRole[]>>> = {
  placed: { assigned: ['admin'], cancelled: ['customer', 'admin'] },
  assigned: { accepted: ['sakhi'], rejected: ['sakhi'], cancelled: ['customer', 'admin'] },
  accepted: { stitching: ['sakhi', 'admin'] },
  stitching: { ready: ['sakhi', 'admin'] },
  ready: { delivered: ['sakhi', 'admin'] },
  delivered: { completed: ['customer', 'admin'] },
  completed: {},
  cancelled: {},
  rejected: { placed: ['admin'] }
};

export function canTransition(from: OrderStatus, to: OrderStatus, role: OrderRole) {
  return orderStateMachine[from]?.[to]?.includes(role) ?? false;
}
