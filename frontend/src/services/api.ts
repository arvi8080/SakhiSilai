import type { OrderPlacementInput, Review, ServiceCategory, TailorProfile, User } from '../types';

const isLocalFrontend = () =>
  typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname);

const getBaseUrl = () => {
  if (isLocalFrontend()) return 'http://localhost:5000/api/v1';
  if (import.meta.env.VITE_API_URL) {
    const configured = import.meta.env.VITE_API_URL.replace(/\/$/, '');
    return configured.endsWith('/api/v1') ? configured : `${configured}/api/v1`;
  }
  if (typeof window !== 'undefined') {
    return 'https://sakhisilai.onrender.com/api/v1';
  }
  return 'http://localhost:5000/api/v1';
};

const getHealthUrl = () => {
  if (isLocalFrontend()) return 'http://localhost:5000/health';
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL.replace(/\/api\/v1\/?$/, '').replace(/\/$/, '') + '/health';
  }
  if (typeof window !== 'undefined') {
    return 'https://sakhisilai.onrender.com/health';
  }
  return 'http://localhost:5000/health';
};

export const API_BASE_URL = getBaseUrl();

export const BOOKING_API_ENDPOINTS = {
  sakhiServices: {
    method: 'GET',
    mount: '/api/v1/sakhis',
    route: '/:id/services',
    url: (sakhiId: string) => `${API_BASE_URL}/sakhis/${encodeURIComponent(sakhiId)}/services`
  },
  sakhisForService: {
    method: 'GET',
    mount: '/api/v1/services',
    route: '/:id/sakhis',
    url: (serviceId: string, pincode: string) =>
      `${API_BASE_URL}/services/${encodeURIComponent(serviceId)}/sakhis?pincode=${encodeURIComponent(pincode)}`
  },
  quote: {
    method: 'POST',
    mount: '/api/v1/orders',
    route: '/quote',
    url: () => `${API_BASE_URL}/orders/quote`
  },
  createOrder: {
    method: 'POST',
    mount: '/api/v1/orders',
    route: '/',
    url: () => `${API_BASE_URL}/orders`
  }
} as const;
let inMemoryAccessToken = '';
let accessTokenRefresh: Promise<string | null> | null = null;

export function setAccessToken(token: string) {
  inMemoryAccessToken = token;
}

export function clearAccessToken() {
  inMemoryAccessToken = '';
}

export function hasAccessToken() {
  return Boolean(inMemoryAccessToken);
}

async function refreshAccessToken(): Promise<string | null> {
  if (!accessTokenRefresh) {
    accessTokenRefresh = refreshAuthSessionApi()
      .then(({ accessToken }) => {
        setAccessToken(accessToken);
        return accessToken;
      })
      .catch(() => null)
      .finally(() => {
        accessTokenRefresh = null;
      });
  }
  return accessTokenRefresh;
}

export async function authenticatedFetch(url: string, init: RequestInit = {}) {
  const send = (token: string) => {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(url, { ...init, headers, credentials: 'include' });
  };

  const tokenUsed = inMemoryAccessToken;
  let response = await send(tokenUsed);
  if (response.status !== 401) return response;

  let retryToken = inMemoryAccessToken !== tokenUsed ? inMemoryAccessToken : null;
  if (!retryToken) retryToken = await refreshAccessToken();
  if (retryToken) {
    response = await send(retryToken);
    if (response.status !== 401) return response;
  }

  window.dispatchEvent(new Event('sakhisilai-auth-expired'));
  return response;
}

// Health check
export async function checkBackendHealth() {
  try {
    const res = await fetch(getHealthUrl());
    if (!res.ok) return false;
    const data = await res.json();
    return data.status === 'ok';
  } catch (err) {
    return false;
  }
}

// Tailors API
export async function fetchNearbyTailors(state: string = 'Uttar Pradesh', district: string = 'Lucknow', village: string = 'Mohanlalganj'): Promise<TailorProfile[] | null> {
  try {
    const res = await fetch(
      `${API_BASE_URL}/tailors/nearby?state=${encodeURIComponent(state)}&district=${encodeURIComponent(
        district
      )}&village=${encodeURIComponent(village)}`
    );
    if (!res.ok) throw new Error('API server unavailable');
    const result = await res.json();
    if (!Array.isArray(result.data)) throw new Error('Nearby tailor response is invalid');
    return result.data.map((match: unknown) => {
      if (typeof match !== 'object' || match === null) {
        throw new Error('Nearby tailor response contains an invalid profile');
      }
      const record = match as Record<string, unknown>;
      const profile = ('tailor' in record ? record.tailor : record) as Record<string, unknown> | null;
      if (typeof profile !== 'object' || profile === null ||
        typeof profile.id !== 'string') {
        throw new Error('Nearby tailor response contains an invalid profile');
      }
      return {
        ...profile,
        userId: typeof profile.userId === 'string' ? profile.userId : '',
        phone: typeof profile.phone === 'string' ? profile.phone : '',
        addressApprox: typeof profile.addressApprox === 'string' ? profile.addressApprox : String(profile.village ?? '')
      } as TailorProfile;
    });
  } catch (err) {
    console.warn('Backend API connection fallback to local state:', err);
    return null;
  }
}

export async function fetchAdminTailorsApi(): Promise<TailorProfile[]> {
  const res = await authenticatedFetch(`${API_BASE_URL}/admin/tailors`);
  const result = await res.json();
  if (!res.ok || !result.success || !Array.isArray(result.data)) {
    throw new Error(result.message || 'Could not load tailor applications');
  }
  return result.data as TailorProfile[];
}

export async function fetchMyTailorProfileApi(): Promise<TailorProfile> {
  const res = await authenticatedFetch(`${API_BASE_URL}/tailors/me`);
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Could not load your tailor profile');
  }
  return result.data as TailorProfile;
}

export async function fetchMySakhiProfileApi(): Promise<{ fullAddress?: string }> {
  const res = await authenticatedFetch(`${API_BASE_URL}/sakhis/me`, { cache: 'no-store' });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Could not load your Sakhi profile');
  }
  return { fullAddress: typeof result.data.fullAddress === 'string' ? result.data.fullAddress : '' };
}

export async function updateMySakhiAddressApi(fullAddress: string): Promise<void> {
  const res = await authenticatedFetch(`${API_BASE_URL}/sakhis/me`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fullAddress })
  });
  const result = await res.json();
  if (!res.ok || !result.success) {
    throw new Error(result.message || 'Could not update your Sakhi address');
  }
}

export async function updateUserAvatarApi(avatar: string): Promise<User> {
  const res = await authenticatedFetch(`${API_BASE_URL}/auth/profile/avatar`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ avatar })
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Profile photo update failed');
  }
  return result.data as User;
}

export async function fetchTailorDesignsApi() {
  try {
    const res = await fetch(`${API_BASE_URL}/tailors/designs`);
    if (!res.ok) throw new Error('Failed to fetch tailor services');
    const result = await res.json();
    return result.data;
  } catch (err) {
    console.warn('Backend API tailor services fallback to local state:', err);
    return null;
  }
}

export interface OrderableService {
  id: string;
  category: string;
  nameEn: string;
  nameHi: string;
  priceMin: number | null;
  priceMax: number | null;
  estimatedDays: number;
  price?: number | null;
}

export interface SakhiServicePriceOption extends OrderableService {
  price: number | null;
  isActive: boolean;
}

export interface AdminServiceCatalogItem {
  id: string;
  name: { en: string; hi: string; mr: string };
  category: string;
  priceMin: number;
  priceMax: number;
  estimatedDays: number;
  isActive: boolean;
}

export type AdminServiceCatalogInput = Omit<AdminServiceCatalogItem, 'id'>;

export interface OrderPriceQuote {
  unitPrice: number;
  quantity: number;
  deliveryFee: number | null;
  total: number;
  estimatedDays: number;
}

export async function fetchOrderableServicesApi(): Promise<OrderableService[]> {
  const res = await fetch(`${API_BASE_URL}/categories`);
  const result = await res.json();
  if (!res.ok || !result.success || !Array.isArray(result.data)) {
    throw new Error(result.message || 'Could not load available stitching services');
  }
  return result.data.map(mapOrderableService);
}

function mapOrderableService(item: Record<string, unknown>): OrderableService {
    const name = item.name as Record<string, unknown> | undefined;
    const service: OrderableService = {
      id: String(item.serviceId ?? item._id ?? item.id ?? ''),
      category: String(item.category ?? ''),
      nameEn: String(name?.en ?? ''),
      nameHi: String(name?.hi ?? ''),
      priceMin: item.priceMin === null || item.priceMin === undefined ? null : Number(item.priceMin),
      priceMax: item.priceMax === null || item.priceMax === undefined ? null : Number(item.priceMax),
      estimatedDays: Number(item.estimatedDays)
    };
    if (
      !/^[a-f0-9]{24}$/i.test(service.id)
      || !service.category
      || !service.nameEn
    ) {
      throw new Error('Available stitching service response is invalid');
    }
    if (service.priceMin !== null && !Number.isFinite(service.priceMin)) service.priceMin = null;
    if (service.priceMax !== null && !Number.isFinite(service.priceMax)) service.priceMax = null;
    if (item.price !== null && item.price !== undefined) {
      service.price = Number(item.price);
      if (!Number.isFinite(service.price) || service.price <= 0) {
        throw new Error('Available stitching service response has an invalid Sakhi price');
      }
    }
    return service;
}

export async function fetchSakhiServicesApi(sakhiId: string): Promise<OrderableService[]> {
  const res = await fetch(BOOKING_API_ENDPOINTS.sakhiServices.url(sakhiId), { cache: 'no-store' });
  const result = await res.json();
  if (!res.ok || !result.success || !Array.isArray(result.data)) {
    throw new Error(result.message || 'Could not load this Sakhi’s active stitching services');
  }
  return result.data.map((item: Record<string, unknown>) => {
    const service = mapOrderableService(item);
    if (service.price === undefined || service.price === null) {
      throw new Error('Active stitching service response is missing the Sakhi’s price');
    }
    return service;
  });
}

export async function fetchSakhisForServiceApi(serviceId: string, pincode: string): Promise<string[]> {
  const res = await fetch(BOOKING_API_ENDPOINTS.sakhisForService.url(serviceId, pincode), { cache: 'no-store' });
  const result = await res.json();
  if (!res.ok || !result.success || !Array.isArray(result.data)) {
    throw new Error(result.message || 'Could not load Sakhis for this service and pincode');
  }
  return result.data.map((item: Record<string, unknown>) => String(item.sakhiId));
}

export async function fetchMyServicePricesApi(): Promise<SakhiServicePriceOption[]> {
  const res = await authenticatedFetch(`${API_BASE_URL}/sakhis/me/prices`, { cache: 'no-store' });
  const result = await res.json();
  if (!res.ok || !result.success || !Array.isArray(result.data)) {
    throw new Error(result.message || 'Could not load your service prices');
  }
  return result.data.map((item: Record<string, unknown>) => {
    const service = mapOrderableService(item);
    const price = item.price === null || item.price === undefined ? null : Number(item.price);
    if (price !== null && (!Number.isFinite(price) || price <= 0)) {
      throw new Error('Your service price response is invalid');
    }
    return { ...service, price, isActive: Boolean(item.isActive) };
  });
}

export async function saveMyServicePricesApi(prices: Array<{
  serviceId: string;
  price: number;
  isActive: boolean;
  estimatedDays?: number;
}>): Promise<void> {
  const res = await authenticatedFetch(`${API_BASE_URL}/sakhis/me/prices`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prices })
  });
  const result = await res.json();
  if (!res.ok || !result.success) {
    throw new Error(result.message || 'Could not save your service prices');
  }
}

export async function fetchAdminServiceCatalogApi(): Promise<AdminServiceCatalogItem[]> {
  const res = await authenticatedFetch(`${API_BASE_URL}/services/all`, { cache: 'no-store' });
  const result = await res.json();
  if (!res.ok || !result.success || !Array.isArray(result.data)) {
    throw new Error(result.message || 'Could not load service catalog');
  }
  return result.data.map(mapAdminServiceCatalogItem);
}

function mapAdminServiceCatalogItem(item: Record<string, unknown>): AdminServiceCatalogItem {
  const name = item.name as Record<string, unknown> | undefined;
  const service: AdminServiceCatalogItem = {
    id: String(item._id ?? ''),
    name: {
      en: String(name?.en ?? ''),
      hi: String(name?.hi ?? ''),
      mr: String(name?.mr ?? '')
    },
    category: String(item.category ?? ''),
    priceMin: Number(item.priceMin),
    priceMax: Number(item.priceMax),
    estimatedDays: Number(item.estimatedDays),
    isActive: Boolean(item.isActive)
  };
  if (
    !/^[a-f0-9]{24}$/i.test(service.id)
    || !service.name.en || !service.name.hi || !service.name.mr
    || !service.category
    || !Number.isFinite(service.priceMin) || service.priceMin <= 0
    || !Number.isFinite(service.priceMax) || service.priceMax < service.priceMin
    || !Number.isInteger(service.estimatedDays) || service.estimatedDays < 1
  ) {
    throw new Error('Service catalog response is invalid');
  }
  return service;
}

export async function saveAdminServiceCatalogApi(
  input: AdminServiceCatalogInput,
  serviceId?: string
): Promise<AdminServiceCatalogItem> {
  const res = await authenticatedFetch(
    `${API_BASE_URL}/services${serviceId ? `/${encodeURIComponent(serviceId)}` : ''}`,
    {
      method: serviceId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    }
  );
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Could not save service catalog entry');
  }
  return mapAdminServiceCatalogItem(result.data as Record<string, unknown>);
}

export async function fetchOrderQuoteApi(input: {
  sakhiId: string;
  pincode: string;
  serviceId?: string;
  designId?: string;
  quantity: number;
  signal?: AbortSignal;
}): Promise<OrderPriceQuote> {
  const body = {
    sakhiId: input.sakhiId,
    pincode: input.pincode,
    quantity: input.quantity,
    ...(input.serviceId ? { serviceId: input.serviceId } : {}),
    ...(input.designId ? { designId: input.designId } : {})
  };
  const res = await authenticatedFetch(BOOKING_API_ENDPOINTS.quote.url(), {
    method: BOOKING_API_ENDPOINTS.quote.method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: input.signal
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Price unavailable for this tailor and selection');
  }
  const quote = result.data as Record<string, unknown>;
  const mapped: OrderPriceQuote = {
    unitPrice: Number(quote.unitPrice),
    quantity: Number(quote.quantity),
    deliveryFee: quote.deliveryFee === null ? null : Number(quote.deliveryFee),
    total: Number(quote.total),
    estimatedDays: Number(quote.estimatedDays)
  };
  if (
    !Number.isFinite(mapped.unitPrice) || mapped.unitPrice <= 0
    || mapped.quantity !== input.quantity
    || (mapped.deliveryFee !== null && (!Number.isFinite(mapped.deliveryFee) || mapped.deliveryFee < 0))
    || !Number.isFinite(mapped.total) || mapped.total !== mapped.unitPrice * mapped.quantity + (mapped.deliveryFee ?? 0)
    || !Number.isInteger(mapped.estimatedDays) || mapped.estimatedDays < 1
  ) {
    throw new Error('Price unavailable: the server returned an invalid price quote');
  }
  return mapped;
}

export async function updateTailorAvailabilityApi(tailorId: string, availability: string) {
  const res = await authenticatedFetch(`${API_BASE_URL}/sakhis/me`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ availability })
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data || String(result.data._id) !== tailorId) {
    throw new Error(result.message || 'Availability could not be updated');
  }
  return { availability: result.data.availability };
}

export async function updateTailorProfileApi(tailorId: string, updates: Record<string, unknown>) {
  try {
    const res = await authenticatedFetch(`${API_BASE_URL}/tailors/${tailorId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
    const result = await res.json();
    if (!res.ok || !result.success) throw new Error(result.message || 'Profile update failed');
    return result.data;
  } catch (err) {
    throw err instanceof Error ? err : new Error('Profile update failed');
  }
}

export async function addTailorGalleryImageApi(tailorId: string, image: string) {
  try {
    const res = await authenticatedFetch(`${API_BASE_URL}/tailors/${tailorId}/gallery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image })
    });
    const result = await res.json();
    if (!res.ok || !result.success) throw new Error(result.message || 'Gallery photo upload failed');
    return result.data;
  } catch (err) {
    throw err instanceof Error ? err : new Error('Gallery photo upload failed');
  }
}

export async function deleteTailorGalleryImageApi(tailorId: string, imageIndex: number) {
  try {
    const res = await authenticatedFetch(`${API_BASE_URL}/tailors/${tailorId}/gallery/${imageIndex}`, {
      method: 'DELETE'
    });
    const result = await res.json();
    if (!res.ok || !result.success) throw new Error(result.message || 'Gallery photo deletion failed');
    return result.data;
  } catch (err) {
    throw err instanceof Error ? err : new Error('Gallery photo deletion failed');
  }
}

export async function updateTailorCapacityApi(tailorId: string, maxActiveOrders: number) {
  try {
    const res = await authenticatedFetch(`${API_BASE_URL}/sakhis/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ capacityPerWeek: maxActiveOrders })
    });
    const result = await res.json();
    if (!res.ok || !result.success || !result.data || String(result.data._id) !== tailorId) {
      throw new Error(result.message || 'Capacity update failed');
    }
    return {
      maxActiveOrders: Number(result.data.capacityPerWeek),
      currentActiveOrders: Number(result.data.reservedCount || 0)
    };
  } catch (err) {
    throw err instanceof Error ? err : new Error('Capacity update failed');
  }
}

export async function createTailorDesignApi(tailorId: string, designData: Record<string, unknown>) {
  try {
    const res = await authenticatedFetch(`${API_BASE_URL}/tailors/${tailorId}/designs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(designData)
    });
    const result = await res.json();
    if (!res.ok || !result.success) throw new Error(result.message || 'Design creation failed');
    return result.data;
  } catch (err) {
    throw err instanceof Error ? err : new Error('Design creation failed');
  }
}

export async function updateTailorDesignServiceApi(tailorId: string, designId: string, serviceId: string | null) {
  const res = await authenticatedFetch(`${API_BASE_URL}/tailors/${encodeURIComponent(tailorId)}/designs/${encodeURIComponent(designId)}/service`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ serviceId })
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Could not link the design to this service');
  }
  return result.data;
}

export async function deleteTailorDesignApi(tailorId: string, designId: string) {
  try {
    const res = await authenticatedFetch(`${API_BASE_URL}/tailors/${tailorId}/designs/${designId}`, {
      method: 'DELETE'
    });
    const result = await res.json();
    if (!res.ok || !result.success) throw new Error(result.message || 'Design deletion failed');
    return result;
  } catch (err) {
    throw err instanceof Error ? err : new Error('Design deletion failed');
  }
}

// Orders API
export async function fetchOrdersApi(customerId?: string, tailorId?: string) {
  let url = `${API_BASE_URL}/orders`;
  const params = new URLSearchParams();
  if (customerId) params.append('customerId', customerId);
  if (tailorId) params.append('tailorId', tailorId);
  if (params.toString()) url += `?${params.toString()}`;

  const res = await authenticatedFetch(url);
  const result = await res.json();
  if (!res.ok || !result.success || !Array.isArray(result.data)) {
    throw new Error(result.message || 'Orders could not be loaded');
  }
  return result.data;
}

function mapReviewResponse(raw: Record<string, unknown>): Review {
  const customer = raw.customer && typeof raw.customer === 'object'
    ? raw.customer as Record<string, unknown>
    : undefined;
  const createdAt = String(raw.date ?? raw.createdAt ?? '');
  return {
    id: String(raw.id ?? raw._id ?? ''),
    orderId: String(raw.orderId ?? raw.order ?? ''),
    customerId: String(raw.customerId ?? customer?._id ?? raw.customer ?? ''),
    customerName: String(raw.customerName ?? customer?.name ?? 'Customer'),
    customerVillage: String(raw.customerVillage ?? ''),
    tailorId: String(raw.tailorId ?? raw.sakhi ?? ''),
    rating: Number(raw.rating),
    comment: String(raw.comment ?? ''),
    date: createdAt.slice(0, 10)
  };
}

export async function fetchSakhiReviewsApi(sakhiId: string): Promise<Review[]> {
  const res = await fetch(`${API_BASE_URL}/reviews/sakhi/${encodeURIComponent(sakhiId)}`, { cache: 'no-store' });
  const result = await res.json();
  if (!res.ok || !result.success || !Array.isArray(result.data)) {
    throw new Error(result.message || 'Reviews could not be loaded');
  }
  return result.data.map((review: Record<string, unknown>) => mapReviewResponse(review));
}

export async function fetchAdminReviewsApi(): Promise<Review[]> {
  const res = await authenticatedFetch(`${API_BASE_URL}/reviews/admin`, { cache: 'no-store' });
  const result = await res.json();
  if (!res.ok || !result.success || !Array.isArray(result.data)) {
    throw new Error(result.message || 'Reviews could not be loaded');
  }
  return result.data.map((review: Record<string, unknown>) => mapReviewResponse(review));
}

export async function createReviewApi(orderId: string, rating: number, comment: string): Promise<{
  review: Review;
  rating: number;
  ratingCount: number;
}> {
  const res = await authenticatedFetch(`${API_BASE_URL}/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId, rating, comment })
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data?.review) {
    throw new Error(result.message || 'Review could not be saved');
  }
  return {
    review: mapReviewResponse(result.data.review as Record<string, unknown>),
    rating: Number(result.data.rating),
    ratingCount: Number(result.data.ratingCount)
  };
}

export async function deleteReviewApi(reviewId: string): Promise<{ rating: number; ratingCount: number }> {
  const res = await authenticatedFetch(`${API_BASE_URL}/reviews/${encodeURIComponent(reviewId)}`, {
    method: 'DELETE'
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Review could not be removed');
  }
  return { rating: Number(result.data.rating), ratingCount: Number(result.data.ratingCount) };
}

export async function createApiOrder(orderData: OrderPlacementInput, idempotencyKey: string) {
  const res = await authenticatedFetch(BOOKING_API_ENDPOINTS.createOrder.url(), {
    method: BOOKING_API_ENDPOINTS.createOrder.method,
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(orderData)
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Order could not be saved. Please try again.');
  }
  return result.data as {
    _id: string;
    orderNumber: string;
    sakhi: string;
    status: string;
    totalAmount: number;
    advancePaid: number;
    paymentStatus?: string;
    statusHistory?: Array<{ status: string; at: string }>;
    createdAt: string;
    updatedAt: string;
  };
}

export async function updateApiOrderStatus(orderId: string, status: string, note?: string) {
  const res = await authenticatedFetch(`${API_BASE_URL}/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, note })
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Order status could not be updated');
  }
  return result;
}

export async function rejectApiOrder(orderId: string): Promise<{ success: boolean; data: Record<string, unknown> }> {
  const res = await authenticatedFetch(`${API_BASE_URL}/orders/${encodeURIComponent(orderId)}/reject`, {
    method: 'PATCH'
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Order request could not be declined');
  }
  return result;
}

export async function confirmCashPaymentApi(orderId: string): Promise<{ paymentStatus: 'cash_received' }> {
  const res = await authenticatedFetch(`${API_BASE_URL}/orders/${encodeURIComponent(orderId)}/cash-payment`, {
    method: 'PATCH'
  });
  const result = await res.json();
  if (!res.ok || !result.success || result.data?.paymentStatus !== 'cash_received') {
    throw new Error(result.message || 'Cash receipt could not be confirmed');
  }
  return { paymentStatus: 'cash_received' };
}

export async function selectCashPaymentApi(orderId: string): Promise<void> {
  const res = await authenticatedFetch(`${API_BASE_URL}/orders/${encodeURIComponent(orderId)}/payment-method`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paymentMethod: 'cod' })
  });
  const result = await res.json();
  if (!res.ok || !result.success || result.data?.paymentStatus !== 'cash_pending') {
    throw new Error(result.message || 'Cash payment could not be selected');
  }
}

// Custom Requests API
export async function fetchCustomRequestsApi(village?: string) {
  try {
    const url = village
      ? `${API_BASE_URL}/custom-requests?village=${encodeURIComponent(village)}`
      : `${API_BASE_URL}/custom-requests`;
    const res = await authenticatedFetch(url);
    if (!res.ok) throw new Error('Failed to fetch custom requests');
    const data = await res.json();
    return data.data;
  } catch (err) {
    return null;
  }
}

export async function createApiCustomRequest(reqData: any) {
  const res = await authenticatedFetch(`${API_BASE_URL}/custom-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reqData)
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Custom design request could not be saved');
  }
  return result.data;
}

export async function submitApiQuoteOffer(requestId: string, offerData: any) {
  const res = await authenticatedFetch(`${API_BASE_URL}/custom-requests/${requestId}/quotes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(offerData)
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Quote could not be sent');
  }
  return result.data;
}

export async function acceptApiQuoteOffer(requestId: string, offerId: string) {
  const res = await authenticatedFetch(`${API_BASE_URL}/custom-requests/${requestId}/accept-quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ offerId })
  });
  const result = await res.json();
  if (!res.ok || !result.success) {
    throw new Error(result.message || 'Quote could not be accepted. Please try again.');
  }
  return result;
}

// Admin API
export interface AdminStats {
  totalCustomers: number;
  verifiedCustomers: number;
  unverifiedCustomers: number;
  verifiedCustomerPercentage: number;
}

export async function verifyTailorApi(tailorId: string, isVerified: boolean) {
  const res = await authenticatedFetch(`${API_BASE_URL}/admin/tailors/${tailorId}/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isVerified })
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Tailor approval could not be saved');
  }
  return result.data as TailorProfile;
}

export async function fetchAdminStats(): Promise<AdminStats> {
  const res = await authenticatedFetch(`${API_BASE_URL}/admin/stats`, { cache: 'no-store' });
  const result = await res.json();
  const stats = result?.data;
  if (
    !res.ok
    || !result?.success
    || !stats
    || !Number.isInteger(stats.totalCustomers)
    || !Number.isInteger(stats.verifiedCustomers)
    || !Number.isInteger(stats.unverifiedCustomers)
    || !Number.isFinite(stats.verifiedCustomerPercentage)
  ) {
    throw new Error(result?.message || 'Could not load dashboard statistics');
  }
  return stats as AdminStats;
}

export async function fetchAdminUsersApi(): Promise<User[]> {
  const res = await authenticatedFetch(`${API_BASE_URL}/admin/users`, { cache: 'no-store' });
  const result = await res.json();
  if (!res.ok || !result.success || !Array.isArray(result.data)) {
    throw new Error(result.message || 'Could not load customer accounts');
  }
  return result.data.map((raw: unknown) => {
    if (typeof raw !== 'object' || raw === null) {
      throw new Error('Customer account response contains an invalid user');
    }
    const user = raw as Record<string, unknown>;
    if (typeof user.id !== 'string' || typeof user.name !== 'string' ||
      typeof user.phone !== 'string' || typeof user.createdAt !== 'string') {
      throw new Error('Customer account response contains an invalid user');
    }
    return {
      id: user.id,
      name: user.name,
      phone: user.phone,
      ...(typeof user.email === 'string' ? { email: user.email } : {}),
      role: 'customer',
      village: typeof user.village === 'string' ? user.village : '',
      district: typeof user.district === 'string' ? user.district : '',
      state: typeof user.state === 'string' ? user.state : '',
      ...(typeof user.avatar === 'string' ? { avatar: user.avatar } : {}),
      createdAt: user.createdAt,
      isVerified: user.isVerified === true,
      isBlocked: user.isBlocked === true
    };
  });
}

export async function fetchComplaintsApi() {
  try {
    const res = await authenticatedFetch(`${API_BASE_URL}/admin/complaints`);
    if (!res.ok) throw new Error('Failed to fetch complaints');
    const data = await res.json();
    return data.data;
  } catch (err) {
    return null;
  }
}

export async function blockUserApi(userId: string, isBlocked: boolean) {
  try {
    const res = await authenticatedFetch(`${API_BASE_URL}/admin/users/${userId}/block`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isBlocked })
    });
    const result = await res.json();
    if (!res.ok || !result.success) throw new Error(result.message || 'User block state update failed');
    return result.data;
  } catch (err) {
    throw err instanceof Error ? err : new Error('User block state update failed');
  }
}

export async function resolveComplaintApi(complaintId: string, status: 'investigating' | 'resolved', note?: string) {
  try {
    const res = await authenticatedFetch(`${API_BASE_URL}/admin/complaints/${complaintId}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, resolutionNote: note })
    });
    const result = await res.json();
    if (!res.ok || !result.success) throw new Error(result.message || 'Complaint update failed');
    return result.data;
  } catch (err) {
    throw err instanceof Error ? err : new Error('Complaint update failed');
  }
}

// Auth API
export async function requestOtpApi(phone: string, purpose: 'login' | 'verify' = 'login') {
  const res = await fetch(`${API_BASE_URL}/auth/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, purpose }),
    credentials: 'include'
  });
  return res.json();
}

export async function verifyOtpApi(input: {
  requestId: string;
  phone: string;
  code: string;
  role: 'customer' | 'sakhi';
  name?: string;
  village?: string;
  district?: string;
  state?: string;
}) {
  const res = await fetch(`${API_BASE_URL}/auth/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    credentials: 'include'
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.message || 'OTP verification failed');
  return result as { success: true; accessToken: string; data: User };
}

export async function exchangeFirebaseTokenApi(
  idToken: string,
  profile: {
    name?: string;
    role: 'customer' | 'sakhi';
    village?: string;
    district?: string;
    state?: string;
  }
): Promise<{ success: true; token: string; data: User }> {
  const res = await fetch(`${API_BASE_URL}/auth/firebase/session`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`
    },
    body: JSON.stringify(profile),
    credentials: 'include'
  });
  const result = await res.json();
  if (!res.ok || !result.success) {
    throw new Error(result.message || 'Phone sign-in could not be completed.');
  }
  return { success: true, token: result.accessToken as string, data: result.data as User };
}

export async function refreshAuthSessionApi() {
  const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include'
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.message || 'Session refresh failed');
  return result as { success: true; accessToken: string };
}

export async function changePasswordApi(currentPassword: string, newPassword: string): Promise<{ message: string }> {
  const res = await authenticatedFetch(`${API_BASE_URL}/auth/password/change`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword })
  });
  const result = await res.json();
  if (!res.ok || !result.success || typeof result.accessToken !== 'string' || typeof result.message !== 'string') {
    throw new Error(result.message || 'Password could not be updated.');
  }
  setAccessToken(result.accessToken);
  return { message: result.message };
}

export async function logoutApi() {
  await fetch(`${API_BASE_URL}/auth/logout`, {
    method: 'POST',
    credentials: 'include'
  });
}

export async function fetchCurrentUserApi(): Promise<{ success: true; token: string; data: User }> {
  const res = await authenticatedFetch(`${API_BASE_URL}/auth/me`);
  const result = await res.json();
  if (!res.ok || !result.success || !result.data || !inMemoryAccessToken) {
    throw new Error(result.message || 'Could not refresh the current user session');
  }
  return { success: true, token: inMemoryAccessToken, data: result.data as User };
}

export async function loginUserApi(emailOrPhone: string, password?: string) {
  try {
    if (!password) {
      return { success: false, message: 'Password is required.' };
    }
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emailOrPhone, password }),
      credentials: 'include'
    });
    const result = await res.json();
    return res.ok ? { ...result, token: result.accessToken } : result;
  } catch (err) {
    return null;
  }
}

export interface RegistrationInput {
  name: string;
  email: string;
  phone: string;
  password: string;
  village: string;
  district: string;
  state: string;
}

export async function registerUserApi(userData: RegistrationInput) {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData),
      credentials: 'include'
    });
    const result = await res.json();
    return res.ok ? { ...result, token: result.accessToken } : result;
  } catch (err) {
    return null;
  }
}

export async function registerTailorApi(application: {
  bio: string;
  experienceYears: number;
  startingPrice: number;
  skills: string[];
}) {
  const res = await authenticatedFetch(`${API_BASE_URL}/sakhis/applications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(application),
    cache: 'no-store'
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Tailor application could not be submitted.');
  }
  return result.data;
}

export interface PasswordResetRequestResult {
  message: string;
  requestId: string;
  expiresAt: string;
  devCode?: string;
}

export async function requestPasswordResetApi(phone: string): Promise<PasswordResetRequestResult> {
  const res = await fetch(`${API_BASE_URL}/auth/password-reset/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone })
  });
  const result = await res.json();
  if (!res.ok || !result.success || typeof result.requestId !== 'string' ||
    typeof result.message !== 'string' || typeof result.expiresAt !== 'string') {
    throw new Error(result.message || 'Password recovery could not be started.');
  }
  return {
    message: result.message,
    requestId: result.requestId,
    expiresAt: result.expiresAt,
    ...(typeof result.devCode === 'string' ? { devCode: result.devCode } : {})
  };
}

export async function confirmPasswordResetApi(input: {
  phone: string;
  requestId: string;
  code: string;
  newPassword: string;
}): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE_URL}/auth/password-reset/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
  const result = await res.json();
  if (!res.ok || !result.success || typeof result.message !== 'string') {
    throw new Error(result.message || 'Password could not be updated.');
  }
  return { message: result.message };
}

// Payment API
export async function createRazorpayOrderApi(orderId: string, paymentMethod: 'upi' | 'partial_advance', idempotencyKey: string) {
  const res = await authenticatedFetch(`${API_BASE_URL}/payments/razorpay/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ orderId, paymentMethod })
  });
  const result = await res.json();
  if (!res.ok || !result.success) {
    throw new Error(result.message || 'Secure payment checkout could not be started.');
  }
  return result;
}

export async function verifyRazorpayPaymentApi(payment: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}) {
  const res = await authenticatedFetch(`${API_BASE_URL}/payments/razorpay/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payment)
  });
  const result = await res.json();
  if (!res.ok || !result.success) {
    throw new Error(result.message || 'Payment could not be confirmed.');
  }
  return result;
}

export async function fetchPaymentsByOrderApi(orderId: string) {
  try {
    const res = await authenticatedFetch(`${API_BASE_URL}/payments/order/${orderId}`);
    if (!res.ok) throw new Error('Failed to fetch payments');
    const data = await res.json();
    return data.data;
  } catch (err) {
    return null;
  }
}

// Locations API
export async function fetchLocationsApi() {
  try {
    const res = await fetch(`${API_BASE_URL}/locations`);
    if (!res.ok) throw new Error('Failed to fetch locations');
    const data = await res.json();
    return data.data;
  } catch (err) {
    return null;
  }
}

export async function addVillageApi(stateId: string, districtId: string, villageName: string) {
  const res = await authenticatedFetch(`${API_BASE_URL}/locations/villages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stateId, districtId, villageName })
  });
  const result = await res.json();
  if (!res.ok || !result.success || !Array.isArray(result.data)) {
    throw new Error(result.message || 'Village could not be added');
  }
  return result.data;
}

// Typed manifest of every API route this frontend module calls (used by contractGuard.test.ts)
export const FRONTEND_API_MANIFEST = [
  'GET /health',
  'GET /api/v1/tailors/nearby',
  'GET /api/v1/tailors/me',
  'GET /api/v1/tailors/designs',
  'PATCH /api/v1/tailors/:id',
  'POST /api/v1/tailors/:id/gallery',
  'DELETE /api/v1/tailors/:id/gallery/:imageIndex',
  'POST /api/v1/tailors/:id/designs',
  'PATCH /api/v1/tailors/:id/designs/:designId/service',
  'DELETE /api/v1/tailors/:id/designs/:designId',
  'POST /api/v1/sakhis/applications',
  'GET /api/v1/sakhis/me',
  'PATCH /api/v1/sakhis/me',
  'GET /api/v1/sakhis/:id/services',
  'GET /api/v1/sakhis/me/prices',
  'PUT /api/v1/sakhis/me/prices',
  'GET /api/v1/services/:id/sakhis',
  'GET /api/v1/services/all',
  'POST /api/v1/services',
  'PATCH /api/v1/services/:id',
  'GET /api/v1/categories',
  'POST /api/v1/categories',
  'PATCH /api/v1/categories/:id',
  'DELETE /api/v1/categories/:id',
  'POST /api/v1/orders/quote',
  'POST /api/v1/orders',
  'GET /api/v1/orders',
  'PATCH /api/v1/orders/:id/status',
  'PATCH /api/v1/orders/:id/reject',
  'PATCH /api/v1/orders/:id/cash-payment',
  'PATCH /api/v1/orders/:id/payment-method',
  'GET /api/v1/custom-requests',
  'POST /api/v1/custom-requests',
  'POST /api/v1/custom-requests/:id/quotes',
  'POST /api/v1/custom-requests/:id/accept-quote',
  'GET /api/v1/admin/tailors',
  'POST /api/v1/admin/tailors/:id/verify',
  'GET /api/v1/admin/stats',
  'GET /api/v1/admin/users',
  'POST /api/v1/admin/users/:id/block',
  'GET /api/v1/admin/complaints',
  'POST /api/v1/admin/complaints/:id/resolve',
  'GET /api/v1/reviews/sakhi/:sakhiId',
  'GET /api/v1/reviews/admin',
  'POST /api/v1/reviews',
  'DELETE /api/v1/reviews/:reviewId',
  'POST /api/v1/auth/request-otp',
  'POST /api/v1/auth/verify-otp',
  'POST /api/v1/auth/firebase/session',
  'POST /api/v1/auth/refresh',
  'POST /api/v1/auth/password/change',
  'POST /api/v1/auth/logout',
  'GET /api/v1/auth/me',
  'PATCH /api/v1/auth/profile/avatar',
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/password-reset/request',
  'POST /api/v1/auth/password-reset/confirm',
  'POST /api/v1/payments/razorpay/orders',
  'POST /api/v1/payments/razorpay/verify',
  'GET /api/v1/payments/order/:orderId',
  'GET /api/v1/locations',
  'POST /api/v1/locations/villages',
  'GET /api/v1/notifications',
  'POST /api/v1/notifications/broadcast'
] as const;

// Categories API
export async function fetchCategoriesApi() {
  try {
    const res = await fetch(`${API_BASE_URL}/categories`);
    if (!res.ok) throw new Error('Failed to fetch categories');
    const result = await res.json();
    if (!result.success || !Array.isArray(result.data)) throw new Error('Category response is invalid');
    return (result.data as Array<Record<string, unknown>>).map((item): ServiceCategory => {
      const name = item.name as Record<string, unknown> | undefined;
      const description = item.description as Record<string, unknown> | undefined;
      const priceMin = item.priceMin !== undefined && item.priceMin !== null ? Number(item.priceMin) : undefined;
      const priceMax = item.priceMax !== undefined && item.priceMax !== null ? Number(item.priceMax) : undefined;
      return {
        id: String(item._id ?? item.id ?? ''),
        nameEn: String(name?.en ?? ''),
        nameHi: String(name?.hi ?? ''),
        iconName: 'Scissors',
        descriptionEn: String(description?.en ?? ''),
        descriptionHi: String(description?.hi ?? ''),
        startingPrice: Number(item.basePrice ?? item.priceMin ?? 0),
        ...(priceMin !== undefined && Number.isFinite(priceMin) ? { priceMin } : {}),
        ...(priceMax !== undefined && Number.isFinite(priceMax) ? { priceMax } : {}),
        estDays: Number(item.estimatedDays ?? 0),
        popular: false
      };
    }).filter(category => Boolean(category.id && category.nameEn));
  } catch (err) {
    return null;
  }
}

export function categoryApiPayload(
  category: Partial<Pick<ServiceCategory, 'nameEn' | 'nameHi' | 'descriptionEn' | 'descriptionHi' | 'startingPrice' | 'priceMin' | 'priceMax' | 'estDays'>>,
  isUpdate = false
) {
  const payload: Record<string, unknown> = {};
  if (category.nameEn !== undefined || category.nameHi !== undefined) {
    payload.name = { en: category.nameEn, hi: category.nameHi, mr: category.nameHi };
    if (category.nameEn !== undefined) payload.category = category.nameEn;
  }
  if (category.descriptionEn !== undefined || category.descriptionHi !== undefined) {
    payload.description = { en: category.descriptionEn, hi: category.descriptionHi, mr: category.descriptionHi };
  }
  if (category.estDays !== undefined) {
    payload.estimatedDays = category.estDays;
  }
  if (!isUpdate) {
    const min = category.priceMin ?? category.startingPrice;
    const max = category.priceMax ?? min;
    payload.priceMin = min;
    payload.priceMax = max;
    payload.isActive = true;
  } else {
    // Never derive priceMax from startingPrice on update; send priceMin/priceMax only as explicit separate fields
    if (category.priceMin !== undefined) payload.priceMin = category.priceMin;
    if (category.priceMax !== undefined) payload.priceMax = category.priceMax;
  }
  return payload;
}

function mapCategoryApiResponse(item: Record<string, unknown>): ServiceCategory {
  const name = item.name as Record<string, unknown> | undefined;
  const description = item.description as Record<string, unknown> | undefined;
  const priceMin = item.priceMin !== undefined && item.priceMin !== null ? Number(item.priceMin) : undefined;
  const priceMax = item.priceMax !== undefined && item.priceMax !== null ? Number(item.priceMax) : undefined;
  const category: ServiceCategory = {
    id: String(item._id ?? item.id ?? ''),
    nameEn: String(name?.en ?? ''),
    nameHi: String(name?.hi ?? ''),
    iconName: 'Scissors',
    descriptionEn: String(description?.en ?? ''),
    descriptionHi: String(description?.hi ?? ''),
    startingPrice: Number(item.basePrice ?? item.priceMin ?? 0),
    ...(priceMin !== undefined && Number.isFinite(priceMin) ? { priceMin } : {}),
    ...(priceMax !== undefined && Number.isFinite(priceMax) ? { priceMax } : {}),
    estDays: Number(item.estimatedDays ?? 0),
    popular: false
  };
  if (!category.id || !category.nameEn) throw new Error('Category response is invalid');
  return category;
}

export async function createCategoryApi(category: Omit<ServiceCategory, 'id'>): Promise<ServiceCategory> {
  const res = await authenticatedFetch(`${API_BASE_URL}/categories`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(categoryApiPayload(category, false))
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Category could not be saved');
  }
  return mapCategoryApiResponse(result.data);
}

export async function updateCategoryApi(
  categoryId: string,
  category: Partial<ServiceCategory> & { confirmOutOfBand?: boolean }
): Promise<ServiceCategory> {
  const { confirmOutOfBand, ...fields } = category;
  const payload = {
    ...categoryApiPayload(fields, true),
    ...(confirmOutOfBand ? { confirmOutOfBand: true } : {})
  };
  const res = await authenticatedFetch(`${API_BASE_URL}/categories/${encodeURIComponent(categoryId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const result = await res.json();
  if (!res.ok || !result.success || !result.data) {
    throw new Error(result.message || 'Category could not be updated');
  }
  return mapCategoryApiResponse(result.data);
}

export async function deleteCategoryApi(categoryId: string): Promise<void> {
  const res = await authenticatedFetch(`${API_BASE_URL}/categories/${encodeURIComponent(categoryId)}`, {
    method: 'DELETE'
  });
  const result = await res.json();
  if (!res.ok || !result.success) {
    throw new Error(result.message || 'Category could not be deleted');
  }
}

// Notifications API
export async function fetchNotificationsApi(role?: string, recipientId?: string) {
  try {
    let url = `${API_BASE_URL}/notifications`;
    const params = new URLSearchParams();
    if (role) params.append('role', role);
    if (recipientId) params.append('recipientId', recipientId);
    if (params.toString()) url += `?${params.toString()}`;

    const res = await authenticatedFetch(url);
    if (!res.ok) throw new Error('Failed to fetch notifications');
    const data = await res.json();
    return data.data;
  } catch (err) {
    return null;
  }
}

export async function broadcastNotificationApi(notifData: any) {
  const res = await authenticatedFetch(`${API_BASE_URL}/notifications/broadcast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(notifData)
  });
  const result = await res.json();
  if (!res.ok || !result.success) {
    throw new Error(result.message || 'Broadcast notification could not be sent');
  }
  return result.data;
}
