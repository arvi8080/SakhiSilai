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

  it('rejects wildcard and non-origin entries in configuration', () => {
    expect(() => createApp({ NODE_ENV: 'test', ALLOWED_ORIGINS: '*' })).toThrow(/wildcards/);
    expect(() => createApp({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'https://sakhisilai.vercel.app/path' })).toThrow(/exact HTTP\(S\) origins/);
  });
});
