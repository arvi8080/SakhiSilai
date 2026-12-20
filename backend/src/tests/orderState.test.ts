import { canTransition, normalizeOrderStatus, ORDER_STATUSES } from '../config/orderStateMachine.js';

describe('canonical order status transitions', () => {
  it('uses the single lifecycle from request through customer confirmation', () => {
    expect(ORDER_STATUSES).toEqual([
      'requested', 'assigned', 'accepted', 'fabric_received', 'cutting_started',
      'stitching', 'quality_check', 'ready', 'delivered', 'completed', 'cancelled'
    ]);
    expect(canTransition('requested', 'assigned', 'admin')).toBe(true);
    expect(canTransition('assigned', 'accepted', 'sakhi')).toBe(true);
    expect(canTransition('accepted', 'fabric_received', 'sakhi')).toBe(true);
    expect(canTransition('fabric_received', 'cutting_started', 'sakhi')).toBe(true);
    expect(canTransition('cutting_started', 'stitching', 'sakhi')).toBe(true);
    expect(canTransition('stitching', 'quality_check', 'sakhi')).toBe(true);
    expect(canTransition('quality_check', 'ready', 'sakhi')).toBe(true);
    expect(canTransition('ready', 'delivered', 'sakhi')).toBe(true);
    expect(canTransition('delivered', 'completed', 'customer')).toBe(true);
  });

  it('rejects role-inappropriate and out-of-order transitions', () => {
    expect(canTransition('assigned', 'accepted', 'customer')).toBe(false);
    expect(canTransition('accepted', 'stitching', 'sakhi')).toBe(false);
    expect(canTransition('ready', 'completed', 'sakhi')).toBe(false);
    expect(canTransition('completed', 'ready', 'admin')).toBe(false);
  });

  it('allows cancellation only before the Sakhi accepts the request', () => {
    expect(canTransition('requested', 'cancelled', 'customer')).toBe(true);
    expect(canTransition('assigned', 'cancelled', 'customer')).toBe(true);
    expect(canTransition('accepted', 'cancelled', 'customer')).toBe(false);
  });

  it('normalizes legacy stored statuses without requiring a data migration', () => {
    expect(normalizeOrderStatus('placed')).toBe('requested');
    expect(normalizeOrderStatus('rejected')).toBe('requested');
    expect(canTransition('placed', 'cancelled', 'customer')).toBe(true);
    expect(normalizeOrderStatus('unknown')).toBeUndefined();
  });
});
