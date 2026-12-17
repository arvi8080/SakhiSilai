import { canTransition } from '../config/orderStateMachine.js';

describe('Phase 3 order rules', () => {
  it('allows the Sakhi accept transition', () => {
    expect(canTransition('assigned', 'accepted', 'sakhi')).toBe(true);
  });

  it('rejects an invalid Sakhi transition', () => {
    expect(canTransition('placed', 'stitching', 'sakhi')).toBe(false);
  });

  it('allows customer cancellation only from placed or assigned', () => {
    expect(canTransition('placed', 'cancelled', 'customer')).toBe(true);
    expect(canTransition('assigned', 'cancelled', 'customer')).toBe(true);
    expect(canTransition('accepted', 'cancelled', 'customer')).toBe(false);
  });

});
