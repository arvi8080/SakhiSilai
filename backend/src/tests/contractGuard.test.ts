import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';

const uri = process.env.TEST_MONGO_URI;
const hasTestDb = Boolean(uri && /_test(\?|$)/.test(uri));

const MOUNTS = [
  '/api/v1/auth',
  '/api/v1/tailors',
  '/api/v1/orders',
  '/api/v1/custom-requests',
  '/api/v1/locations',
  '/api/v1/categories',
  '/api/v1/services',
  '/api/v1/notifications',
  '/api/v1/admin',
  '/api/v1/payments',
  '/api/v1/reviews',
  '/api/v1/payouts',
  '/api/v1/sakhis',
  '/api/v1/waitlist'
];

// Single source of truth inventory of all mounted routes (93 routes after legacy cleanup)
const INVENTORY = new Set([
  'GET /',
  'GET /health',
  'GET /api-docs.json',
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/firebase/session',
  'POST /api/v1/auth/request-otp',
  'POST /api/v1/auth/verify-otp',
  'POST /api/v1/auth/password-reset/request',
  'POST /api/v1/auth/password-reset/confirm',
  'POST /api/v1/auth/password/change',
  'POST /api/v1/auth/admin/login',
  'POST /api/v1/auth/refresh',
  'POST /api/v1/auth/logout',
  'POST /api/v1/auth/logout-all',
  'GET /api/v1/auth/me',
  'PATCH /api/v1/auth/profile/avatar',
  'PATCH /api/v1/auth/me',
  'GET /api/v1/tailors/me',
  'GET /api/v1/tailors/nearby',
  'GET /api/v1/tailors/designs',
  'GET /api/v1/tailors/:id/designs',
  'PATCH /api/v1/tailors/:id',
  'POST /api/v1/tailors/:id/gallery',
  'DELETE /api/v1/tailors/:id/gallery/:imageIndex',
  'POST /api/v1/tailors/:id/designs',
  'PATCH /api/v1/tailors/:id/designs/:designId/service',
  'DELETE /api/v1/tailors/:id/designs/:designId',
  'POST /api/v1/orders/quote',
  'POST /api/v1/orders',
  'GET /api/v1/orders',
  'GET /api/v1/orders/offered',
  'GET /api/v1/orders/:id',
  'PATCH /api/v1/orders/:id/cancel',
  'PATCH /api/v1/orders/:id/assign',
  'PATCH /api/v1/orders/:id/accept',
  'PATCH /api/v1/orders/:id/reject',
  'PATCH /api/v1/orders/:id/cash-payment',
  'PATCH /api/v1/orders/:id/payment-method',
  'PATCH /api/v1/orders/:id/status',
  'GET /api/v1/custom-requests',
  'POST /api/v1/custom-requests',
  'POST /api/v1/custom-requests/:id/quotes',
  'POST /api/v1/custom-requests/:id/accept-quote',
  'GET /api/v1/locations',
  'POST /api/v1/locations/villages',
  'GET /api/v1/categories/:id/sakhis',
  'GET /api/v1/categories/all',
  'GET /api/v1/categories',
  'POST /api/v1/categories',
  'PATCH /api/v1/categories/:id',
  'DELETE /api/v1/categories/:id',
  'PUT /api/v1/categories/commission',
  'GET /api/v1/services/:id/sakhis',
  'GET /api/v1/services/all',
  'GET /api/v1/services',
  'POST /api/v1/services',
  'PATCH /api/v1/services/:id',
  'DELETE /api/v1/services/:id',
  'PUT /api/v1/services/commission',
  'GET /api/v1/notifications',
  'POST /api/v1/notifications',
  'POST /api/v1/notifications/broadcast',
  'GET /api/v1/admin/tailors',
  'GET /api/v1/admin/stats',
  'GET /api/v1/admin/users',
  'GET /api/v1/admin/complaints',
  'POST /api/v1/admin/users/:id/block',
  'POST /api/v1/admin/complaints/:id/resolve',
  'POST /api/v1/admin/tailors/:id/verify',
  'GET /api/v1/payments/order/:orderId',
  'POST /api/v1/payments/razorpay/orders',
  'POST /api/v1/payments/razorpay/verify',
  'POST /api/v1/payments/razorpay/webhook',
  'GET /api/v1/reviews/sakhi/:sakhiId',
  'GET /api/v1/reviews/admin',
  'POST /api/v1/reviews',
  'DELETE /api/v1/reviews/:reviewId',
  'POST /api/v1/payouts',
  'PATCH /api/v1/payouts/:id/paid',
  'GET /api/v1/payouts/me',
  'GET /api/v1/payouts/earnings',
  'POST /api/v1/sakhis/applications',
  'GET /api/v1/sakhis',
  'GET /api/v1/sakhis/me',
  'PATCH /api/v1/sakhis/me',
  'GET /api/v1/sakhis/:id/services',
  'PATCH /api/v1/sakhis/:id/approval',
  'PATCH /api/v1/sakhis/:id/block',
  'PUT /api/v1/sakhis/me/prices',
  'GET /api/v1/sakhis/me/prices',
  'PATCH /api/v1/sakhis/me/service-area',
  'POST /api/v1/waitlist'
]);

// Explicit allow-list of public routes (no Bearer JWT required)
const PUBLIC_ALLOW_LIST = new Set([
  'GET /',
  'GET /health',
  'GET /api-docs.json',
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/firebase/session',
  'POST /api/v1/auth/request-otp',
  'POST /api/v1/auth/verify-otp',
  'POST /api/v1/auth/password-reset/request',
  'POST /api/v1/auth/password-reset/confirm',
  'POST /api/v1/auth/admin/login',
  'POST /api/v1/auth/refresh',
  'POST /api/v1/auth/logout',
  'GET /api/v1/tailors/nearby',
  'GET /api/v1/tailors/designs',
  'GET /api/v1/tailors/:id/designs',
  'GET /api/v1/locations',
  'GET /api/v1/categories/:id/sakhis',
  'GET /api/v1/categories',
  'GET /api/v1/services/:id/sakhis',
  'GET /api/v1/services',
  'POST /api/v1/payments/razorpay/webhook',
  'GET /api/v1/reviews/sakhi/:sakhiId',
  'GET /api/v1/sakhis/:id/services',
  'POST /api/v1/waitlist'
]);

const FORBIDDEN_PUBLIC_FIELDS = [
  'passwordHash',
  'tokenVersion',
  'failedLoginAttempts',
  'failedLogins',
  'lockUntil',
  'otpHash',
  'refreshToken',
  'idempotencyKey',
  'idempotencyFingerprint',
  'commissionAmount',
  'commissionPercent',
  'sakhiAmount',
  'phone',
  'userId',
  'email',
  'addressApprox',
  'fullAddress',
  'deliveryAddress'
];

function collectMountedRoutes(app: ReturnType<typeof createApp>): string[] {
  const routes: string[] = [];
  let mi = 0;
  const stack = (app as unknown as { router?: { stack?: Array<Record<string, unknown>> } }).router?.stack ?? [];
  for (const layer of stack) {
    const route = layer.route as { path?: string; methods?: Record<string, boolean> } | undefined;
    const handle = layer.handle as { stack?: Array<{ route?: { path?: string; methods?: Record<string, boolean> } }> } | undefined;
    if (route?.path && route.methods) {
      for (const m of Object.keys(route.methods)) {
        if (route.methods[m]) routes.push(`${m.toUpperCase()} ${route.path}`);
      }
    } else if (layer.name === 'router' && handle?.stack) {
      const prefix = MOUNTS[mi++];
      for (const sub of handle.stack) {
        if (sub.route?.path && sub.route.methods) {
          for (const m of Object.keys(sub.route.methods)) {
            if (sub.route.methods[m]) {
              const p = sub.route.path === '/' ? '' : sub.route.path;
              routes.push(`${m.toUpperCase()} ${prefix}${p}`);
            }
          }
        }
      }
    }
  }
  return routes;
}

export function extractFrontendManifest(source: string): string[] {
  const match = source.match(/export const FRONTEND_API_MANIFEST\s*=\s*\[([\s\S]*?)\]\s*as const/);
  if (!match) throw new Error('FRONTEND_API_MANIFEST not found in frontend/src/services/api.ts');
  return [...match[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
}

function routeMatches(pattern: string, target: string): boolean {
  const [pMethod, pPath] = pattern.split(' ');
  const [tMethod, tPath] = target.split(' ');
  if (pMethod !== tMethod) return false;
  const regex = new RegExp(`^${pPath.replace(/:[^/]+/g, '[^/]+').replace(/\//g, '\\/')}$`);
  return regex.test(tPath);
}

describe('API Contract Guard', () => {
  const app = createApp({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'http://localhost' });
  const mountedRoutes = collectMountedRoutes(app);
  const sampleId = '507f1f77bcf86cd799439011';

  beforeAll(async () => {
    if (hasTestDb && mongoose.connection.readyState === 0) {
      process.env.MONGO_URI = uri!;
      await mongoose.connect(uri!);
    }
  });

  afterAll(async () => {
    if (hasTestDb && mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  test('every mounted route is listed in the inventory (no undocumented drift)', () => {
    const unlisted = mountedRoutes.filter(route => !INVENTORY.has(route));
    const missing = [...INVENTORY].filter(route => !mountedRoutes.includes(route));
    expect(unlisted).toEqual([]);
    expect(missing).toEqual([]);
  });

  test('every typed entry in FRONTEND_API_MANIFEST matches a mounted server route (method + path)', () => {
    const apiFile = fileURLToPath(new URL('../../../frontend/src/services/api.ts', import.meta.url));
    const source = readFileSync(apiFile, 'utf8');
    const manifest = extractFrontendManifest(source);
    expect(manifest.length).toBeGreaterThan(50);

    const unmatched = manifest.filter(entry => !mountedRoutes.some(r => routeMatches(r, entry)));
    expect(unmatched).toEqual([]);
  });

  test('every non-public mounted route rejects unauthenticated requests with 401', async () => {
    const protectedRoutes = mountedRoutes.filter(route => !PUBLIC_ALLOW_LIST.has(route));
    const failures: Array<{ route: string; status: number }> = [];
    for (const route of protectedRoutes) {
      const [method, rawPath] = route.split(' ');
      const url = rawPath.replace(/:[^/]+/g, sampleId);
      const res = await (request(app) as any)[method.toLowerCase()](url).send({});
      if (res.status !== 401) {
        failures.push({ route, status: res.status });
      }
    }
    expect(failures).toEqual([]);
  });

  test('public GET endpoints return no forbidden sensitive or PII fields', async () => {
    if (!hasTestDb) return;
    const publicGets = [
      '/',
      '/health',
      '/api/v1/tailors/nearby?state=Uttar%20Pradesh&district=Lucknow&village=Mohanlalganj',
      '/api/v1/tailors/designs',
      '/api/v1/locations',
      '/api/v1/categories',
      '/api/v1/services'
    ];
    for (const url of publicGets) {
      const res = await request(app).get(url);
      expect(res.status).toBe(200);
      for (const field of FORBIDDEN_PUBLIC_FIELDS) {
        expect(res.text).not.toContain(`"${field}"`);
      }
    }
  });
});
