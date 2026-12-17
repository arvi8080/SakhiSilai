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
    ALLOWED_ORIGINS: 'http://localhost:5173'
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
});
