/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BOOKING_API_ENDPOINTS } from './api';

const backendPath = (path: string) => fileURLToPath(new URL(`../../../backend/src/${path}`, import.meta.url));

describe('booking API endpoint contract', () => {
  const app = readFileSync(backendPath('app.ts'), 'utf8');
  const routers = {
    sakhiServices: readFileSync(backendPath('routes/sakhiRoutes.ts'), 'utf8'),
    sakhisForService: readFileSync(backendPath('routes/categoryRoutes.ts'), 'utf8'),
    quote: readFileSync(backendPath('routes/orderRoutes.ts'), 'utf8'),
    createOrder: readFileSync(backendPath('routes/orderRoutes.ts'), 'utf8')
  };

  it.each(Object.entries(BOOKING_API_ENDPOINTS))('%s is mounted and implemented by the server', (name, endpoint) => {
    expect(app).toContain(`app.use('${endpoint.mount}'`);
    const routerName = name === 'sakhiServices' ? 'sakhiRouter'
      : name === 'sakhisForService' ? 'categoryRouter'
        : 'orderRouter';
    const method = endpoint.method.toLowerCase();
    const route = endpoint.route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    expect(routers[name as keyof typeof routers]).toMatch(
      new RegExp(`${routerName}\\.${method}\\(['"]${route}['"]`)
    );
  });
});
