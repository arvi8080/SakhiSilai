import { describe, expect, it } from 'vitest';
import { mapServerOrder } from './DataContext';

describe('mapServerOrder', () => {
  it('accepts persisted orders without optional measurements', () => {
    const order = mapServerOrder({
      _id: 'order-id',
      status: 'requested',
      deadline: '2026-10-10T12:00:00.000Z',
      items: [],
      totalAmount: 300
    });

    expect(order.measurements).toEqual({});
    expect(order.id).toBe('order-id');
  });

  it('rejects malformed measurement values', () => {
    expect(() => mapServerOrder({
      _id: 'order-id',
      status: 'requested',
      deadline: '2026-10-10T12:00:00.000Z',
      measurements: [],
      items: []
    })).toThrow('Order response contains invalid measurements.');
  });
});
