import { jest } from '@jest/globals';
import request from 'supertest';

jest.unstable_mockModule('../data/mongo.js', () => ({
  mongoHealthCheck: jest.fn(async () => true),
  connectMongo: jest.fn(async () => undefined),
  collection: jest.fn(() => ({
    find: jest.fn(() => ({ toArray: jest.fn(async () => []) })),
    updateOne: jest.fn(async () => undefined),
    deleteOne: jest.fn(async () => undefined)
  }))
}));

const { createApp } = await import('../app.js');

describe('Phase 1 health and security', () => {
  const app = createApp({
    NODE_ENV: 'test',
    ALLOWED_ORIGINS: [
      'http://localhost:5173',
      'https://sakhisilai.vercel.app',
      'https://sakhisilai-kp5h2qqke-arvindprajapatijan86-gmailcoms-projects.vercel.app'
    ].join(',')
  });

  it('returns a successful root response', async () => {
    const response = await request(app).get('/');
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
  });

  it('reports MongoDB health', async () => {
    const response = await request(app).get('/health');
    expect(response.status).toBe(200);
    expect(response.body.database).toBe('MongoDB');
  });

  it('serves Swagger UI and documents every registered API method', async () => {
    const ui = await request(app).get('/api-docs/');
    expect(ui.status).toBe(200);
    expect(ui.text).toContain('swagger-ui-bundle.js');
    expect(ui.text).toContain('SakhiSilai API');

    const response = await request(app).get('/api-docs.json');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body.openapi).toBe('3.0.3');

    const documentedOperations = [
      'GET /', 'GET /health',
      'POST /api/v1/auth/register', 'POST /api/v1/auth/login', 'POST /api/v1/auth/firebase/session',
      'POST /api/v1/auth/request-otp', 'POST /api/v1/auth/verify-otp',
      'POST /api/v1/auth/password-reset/request', 'POST /api/v1/auth/password-reset/confirm',
      'POST /api/v1/auth/password/change', 'POST /api/v1/auth/admin/login',
      'POST /api/v1/auth/refresh', 'POST /api/v1/auth/logout',
      'POST /api/v1/auth/logout-all',
      'GET /api/v1/auth/me', 'PATCH /api/v1/auth/me',
      'PATCH /api/v1/auth/profile/avatar',
      'GET /api/v1/tailors/me', 'GET /api/v1/tailors/nearby',
      'GET /api/v1/tailors/designs', 'GET /api/v1/tailors/{id}/designs', 'POST /api/v1/tailors/{id}/designs',
      'PATCH /api/v1/tailors/{id}', 'POST /api/v1/tailors/{id}/gallery',
      'DELETE /api/v1/tailors/{id}/gallery/{imageIndex}',
      'PATCH /api/v1/tailors/{id}/designs/{designId}/service', 'DELETE /api/v1/tailors/{id}/designs/{designId}',
      'POST /api/v1/sakhis/applications', 'GET /api/v1/sakhis', 'GET /api/v1/sakhis/me',
      'PATCH /api/v1/sakhis/me', 'GET /api/v1/sakhis/{id}/services',
      'PATCH /api/v1/sakhis/{id}/approval', 'PATCH /api/v1/sakhis/{id}/block',
      'GET /api/v1/sakhis/me/prices', 'PUT /api/v1/sakhis/me/prices',
      'PATCH /api/v1/sakhis/me/service-area',
      'POST /api/v1/orders/quote', 'GET /api/v1/orders', 'POST /api/v1/orders',
      'GET /api/v1/orders/offered', 'GET /api/v1/orders/{id}',
      'PATCH /api/v1/orders/{id}/cancel', 'PATCH /api/v1/orders/{id}/assign',
      'PATCH /api/v1/orders/{id}/accept', 'PATCH /api/v1/orders/{id}/reject',
      'PATCH /api/v1/orders/{id}/cash-payment', 'PATCH /api/v1/orders/{id}/payment-method',
      'PATCH /api/v1/orders/{id}/status',
      'GET /api/v1/custom-requests', 'POST /api/v1/custom-requests',
      'POST /api/v1/custom-requests/{id}/quotes', 'POST /api/v1/custom-requests/{id}/accept-quote',
      'GET /api/v1/locations', 'POST /api/v1/locations/villages',
      'GET /api/v1/notifications', 'POST /api/v1/notifications', 'POST /api/v1/notifications/broadcast',
      'GET /api/v1/admin/tailors', 'GET /api/v1/admin/stats', 'GET /api/v1/admin/users',
      'GET /api/v1/admin/complaints', 'POST /api/v1/admin/users/{id}/block',
      'POST /api/v1/admin/complaints/{id}/resolve',
      'POST /api/v1/admin/tailors/{id}/verify',
      'GET /api/v1/payments/order/{orderId}', 'POST /api/v1/payments/razorpay/orders',
      'POST /api/v1/payments/razorpay/verify', 'POST /api/v1/payments/razorpay/webhook',
      'GET /api/v1/reviews/sakhi/{sakhiId}', 'GET /api/v1/reviews/admin',
      'POST /api/v1/reviews', 'DELETE /api/v1/reviews/{reviewId}',
      'POST /api/v1/payouts', 'PATCH /api/v1/payouts/{id}/paid',
      'GET /api/v1/payouts/me', 'GET /api/v1/payouts/earnings', 'POST /api/v1/waitlist',
      'GET /api/v1/categories/{id}/sakhis', 'GET /api/v1/categories', 'POST /api/v1/categories',
      'GET /api/v1/categories/all', 'PATCH /api/v1/categories/{id}', 'DELETE /api/v1/categories/{id}',
      'PUT /api/v1/categories/commission',
      'GET /api/v1/services/{id}/sakhis', 'GET /api/v1/services', 'POST /api/v1/services',
      'GET /api/v1/services/all', 'PATCH /api/v1/services/{id}', 'DELETE /api/v1/services/{id}',
      'PUT /api/v1/services/commission'
    ];

    const paths = response.body.paths as Record<string, Record<string, unknown>>;
    for (const operation of documentedOperations) {
      const [method, path] = operation.split(' ');
      expect(paths[path]?.[method.toLowerCase()]).toBeDefined();
    }
    expect(documentedOperations).toHaveLength(92);
    const securitySchemes = (response.body.components as { securitySchemes: Record<string, Record<string, string>> }).securitySchemes;
    expect(securitySchemes.BearerAuth.scheme).toBe('bearer');
    expect(securitySchemes.RefreshCookie).toMatchObject({ type: 'apiKey', in: 'cookie', name: 'refreshToken' });
    const refreshOperation = paths['/api/v1/auth/refresh'].post as { security: unknown };
    expect(refreshOperation.security).toEqual([{ RefreshCookie: [] }]);
    const orderCreation = paths['/api/v1/orders'].post as { parameters: Array<{ name: string }> };
    expect(orderCreation.parameters.some(parameter => parameter.name === 'Idempotency-Key')).toBe(true);
  });

  it('returns a consistent 404 response', async () => {
    const response = await request(app).get('/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      success: false,
      code: 'NOT_FOUND'
    });
  });

  it('sets security headers', async () => {
    const response = await request(app).get('/');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  it.each([
    'https://sakhisilai.vercel.app',
    'https://sakhisilai-kp5h2qqke-arvindprajapatijan86-gmailcoms-projects.vercel.app'
  ])('allows the configured frontend origin %s', async origin => {
    const response = await request(app).get('/').set('Origin', origin);
    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe(origin);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it('allows credentialed cross-origin preflight requests for session refresh', async () => {
    const origin = 'https://sakhisilai.vercel.app';
    const response = await request(app)
      .options('/api/v1/auth/refresh')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(origin);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
    expect(response.headers['access-control-allow-methods']).toContain('POST');
  });

  it.each([
    'https://sakhisilai-other.vercel.app',
    'http://sakhisilai.vercel.app',
    'https://evil.example'
  ])('rejects an unconfigured frontend origin %s', async origin => {
    const response = await request(app).get('/').set('Origin', origin);
    expect(response.status).toBe(403);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.body.code).toBe('FORBIDDEN_ORIGIN');
  });

  it('disables Swagger and /debug routes in production and returns 404 for removed legacy routes', async () => {
    const prodApp = createApp({
      NODE_ENV: 'production',
      ALLOWED_ORIGINS: 'https://sakhisilai.vercel.app',
      TRUST_PROXY_DIAGNOSTICS: 'true'
    } as never);
    expect((await request(prodApp).get('/api-docs/')).status).toBe(404);
    expect((await request(prodApp).get('/api-docs.json')).status).toBe(404);
    expect((await request(prodApp).get('/api/v1/debug/proxy')).status).toBe(404);

    // Removed legacy routes return 404
    expect((await request(app).get('/api/v1/tailors')).status).toBe(404);
    expect((await request(app).get('/api/v1/tailors/507f1f77bcf86cd799439011')).status).toBe(404);
    expect((await request(app).post('/api/v1/tailors/507f1f77bcf86cd799439011/capacity')).status).toBe(404);
    expect((await request(app).post('/api/v1/tailors/availability')).status).toBe(404);
    expect((await request(app).post('/api/v1/auth/logout-everywhere')).status).toBe(404);
    expect((await request(app).patch('/api/v1/auth/update-me')).status).toBe(404);
    expect((await request(app).post('/api/v1/payouts/generate')).status).toBe(404);
  });

  it('rejects wildcard and non-origin entries in configuration', () => {
    expect(() => createApp({ NODE_ENV: 'test', ALLOWED_ORIGINS: '*' })).toThrow(/wildcards/);
    expect(() => createApp({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'https://sakhisilai.vercel.app/path' })).toThrow(/exact HTTP\(S\) origins/);
  });
});
