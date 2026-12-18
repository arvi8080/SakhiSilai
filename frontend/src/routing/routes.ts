export interface NavigationDetails {
  tailorId?: string;
  designId?: string;
  orderId?: string;
  categoryId?: string;
}

const STATIC_PATHS: Record<string, string> = {
  home: '/',
  services: '/services',
  how_it_works: '/how-it-works',
  about: '/about',
  contact: '/contact',
  privacy: '/privacy',
  terms: '/terms',
  refund_policy: '/refund-policy',
  login: '/login',
  register: '/register',
  auth: '/register',
  forgot_password: '/forgot-password',
  reset_password: '/reset-password',
  find_tailors: '/tailors',
  create_order: '/orders/new',
  custom_request: '/custom-request',
  dashboard: '/dashboard',
  customer_dashboard: '/customer/dashboard',
  tailor_dashboard: '/tailor/dashboard',
  admin_dashboard: '/admin/dashboard'
};

export function getPathForTab(tab: string, details: NavigationDetails = {}): string {
  if (tab === 'find_tailors' && details.categoryId) {
    return `/tailors?category=${encodeURIComponent(details.categoryId)}`;
  }
  if (tab === 'tailor_profile') {
    return details.tailorId ? `/tailors/${encodeURIComponent(details.tailorId)}` : '/tailors';
  }
  if (tab === 'create_order') {
    const params = new URLSearchParams();
    if (details.tailorId) params.set('tailorId', details.tailorId);
    if (details.designId) params.set('designId', details.designId);
    const search = params.toString();
    return `/orders/new${search ? `?${search}` : ''}`;
  }
  if (tab === 'order_tracking') {
    return details.orderId ? `/orders/${encodeURIComponent(details.orderId)}` : '/orders';
  }
  return STATIC_PATHS[tab] || '/';
}

export function getTabForPath(pathname: string): string {
  const path = pathname.replace(/\/+$/, '') || '/';
  const staticTabs: Record<string, string> = {
    '/': 'home',
    '/services': 'services',
    '/how-it-works': 'how_it_works',
    '/about': 'about',
    '/contact': 'contact',
    '/privacy': 'privacy',
    '/terms': 'terms',
    '/refund-policy': 'refund_policy',
    '/login': 'login',
    '/auth': 'register',
    '/auth/login': 'login',
    '/auth/register': 'register',
    '/register': 'register',
    '/forgot-password': 'forgot_password',
    '/reset-password': 'reset_password',
    '/tailors': 'find_tailors',
    '/orders': 'order_tracking',
    '/orders/new': 'create_order',
    '/custom-request': 'custom_request',
    '/dashboard': 'dashboard',
    '/customer/dashboard': 'customer_dashboard',
    '/tailor/dashboard': 'tailor_dashboard',
    '/admin/dashboard': 'admin_dashboard'
  };
  if (staticTabs[path]) return staticTabs[path];
  if (/^\/tailors\/[^/]+$/.test(path)) return 'tailor_profile';
  if (/^\/orders\/[^/]+$/.test(path)) return 'order_tracking';
  return 'not_found';
}
