import { createMemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { getPathForTab, getTabForPath } from './routes';

describe('application routes', () => {
  it('resolves auth, role dashboard, and dynamic detail paths', () => {
    expect(getTabForPath('/login')).toBe('login');
    expect(getTabForPath('/change-password')).toBe('change_password');
    expect(getTabForPath('/register')).toBe('register');
    expect(getTabForPath('/customer/dashboard')).toBe('customer_dashboard');
    expect(getTabForPath('/tailor/dashboard')).toBe('tailor_dashboard');
    expect(getTabForPath('/admin/dashboard')).toBe('admin_dashboard');
    expect(getTabForPath('/tailors/tailor-42')).toBe('tailor_profile');
    expect(getTabForPath('/orders/order-42')).toBe('order_tracking');
  });

  it('preserves details in refreshable URLs', () => {
    expect(getPathForTab('tailor_profile', { tailorId: 'tailor-42' })).toBe('/tailors/tailor-42');
    expect(getPathForTab('create_order', { tailorId: 'tailor-42', designId: 'design-9' }))
      .toBe('/orders/new?tailorId=tailor-42&designId=design-9');
    expect(getPathForTab('order_tracking', { orderId: 'order-42' })).toBe('/orders/order-42');
    expect(getPathForTab('tailor_profile')).toBe('/tailors');
    expect(getPathForTab('change_password')).toBe('/change-password');
    expect(getPathForTab('order_tracking')).toBe('/orders');
  });

  it('supports browser-style back and forward through auth and role dashboards', async () => {
    const router = createMemoryRouter([{ path: '*' }], {
      initialEntries: ['/']
    });

    await router.navigate(getPathForTab('login'));
    await router.navigate(getPathForTab('register'));
    await router.navigate(getPathForTab('customer_dashboard'));
    await router.navigate(getPathForTab('tailor_dashboard'));
    await router.navigate(getPathForTab('admin_dashboard'));

    await router.navigate(-1);
    expect(router.state.location.pathname).toBe('/tailor/dashboard');
    await router.navigate(-1);
    expect(router.state.location.pathname).toBe('/customer/dashboard');
    await router.navigate(-1);
    expect(router.state.location.pathname).toBe('/register');
    await router.navigate(-1);
    expect(router.state.location.pathname).toBe('/login');

    await router.navigate(1);
    expect(router.state.location.pathname).toBe('/register');
    await router.navigate(1);
    expect(router.state.location.pathname).toBe('/customer/dashboard');
    await router.navigate(1);
    expect(router.state.location.pathname).toBe('/tailor/dashboard');
    await router.navigate(1);
    expect(router.state.location.pathname).toBe('/admin/dashboard');

    router.dispose();
  });
});
