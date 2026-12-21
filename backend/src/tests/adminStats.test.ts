import request from 'supertest';
import { jest } from '@jest/globals';
import { createApp } from '../app.js';
import { User } from '../models/User.js';
import { SakhiProfile } from '../models/SakhiProfile.js';
import { Order } from '../models/Order.js';
import { issueAccessToken } from '../middleware/auth.js';

const app = createApp({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'http://localhost' });

async function requestStats(customerStats: { totalCustomers: number; verifiedCustomers: number }[] = []) {
  jest.spyOn(User, 'findById').mockReturnValue({
    select: () => ({
      lean: async () => ({ role: 'admin', isActive: true, isBlocked: false, tokenVersion: 0 })
    })
  } as never);
  const aggregate = jest.spyOn(User, 'aggregate').mockResolvedValue(customerStats as never);
  const sakhiCounts = [3, 2, 1];
  let sakhiCountIndex = 0;
  jest.spyOn(SakhiProfile, 'countDocuments').mockImplementation(() =>
    Promise.resolve(sakhiCounts[sakhiCountIndex++]) as never
  );
  const orderCounts = [6, 3, 2];
  let orderCountIndex = 0;
  jest.spyOn(Order, 'countDocuments').mockImplementation(() =>
    Promise.resolve(orderCounts[orderCountIndex++]) as never
  );
  jest.spyOn(Order, 'aggregate').mockResolvedValue([{ totalRevenue: 1200 }] as never);

  const response = await request(app)
    .get('/api/v1/admin/stats')
    .set('Authorization', `Bearer ${issueAccessToken('507f1f77bcf86cd799439011', 'admin')}`);

  return { response, aggregate };
}

describe('admin customer statistics', () => {
  beforeAll(() => {
    process.env.JWT_SECRET = 'admin-stats-test-secret-at-least-32-characters';
  });

  afterEach(() => jest.restoreAllMocks());

  it('returns zero counts and percentage when there are no customers', async () => {
    const { response } = await requestStats();

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      totalCustomers: 0,
      verifiedCustomers: 0,
      unverifiedCustomers: 0,
      verifiedCustomerPercentage: 0
    });
  });

  it('counts one newly registered, unverified customer', async () => {
    const { response } = await requestStats([{ totalCustomers: 1, verifiedCustomers: 0 }]);

    expect(response.body.data).toMatchObject({
      totalCustomers: 1,
      verifiedCustomers: 0,
      unverifiedCustomers: 1,
      verifiedCustomerPercentage: 0
    });
  });

  it('reports a verified customer as 100 percent verified', async () => {
    const { response } = await requestStats([{ totalCustomers: 1, verifiedCustomers: 1 }]);

    expect(response.body.data).toMatchObject({
      totalCustomers: 1,
      verifiedCustomers: 1,
      unverifiedCustomers: 0,
      verifiedCustomerPercentage: 100
    });
  });

  it('calculates the verified percentage for multiple customers', async () => {
    const { response } = await requestStats([{ totalCustomers: 3, verifiedCustomers: 2 }]);

    expect(response.body.data).toMatchObject({
      totalCustomers: 3,
      verifiedCustomers: 2,
      unverifiedCustomers: 1,
      verifiedCustomerPercentage: 67
    });
  });

  it('filters the MongoDB aggregation to customer accounts, excluding tailors and admins', async () => {
    const { response, aggregate } = await requestStats([{ totalCustomers: 2, verifiedCustomers: 1 }]);

    expect(aggregate).toHaveBeenCalledWith(expect.arrayContaining([
      { $match: { role: 'customer' } }
    ]));
    expect(response.body.data.totalCustomers).toBe(2);
  });

  it('prevents clients and proxies from caching the statistics response', async () => {
    const { response } = await requestStats();

    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('uses Mongo-backed tailor, order, and completed-order revenue totals', async () => {
    const { response } = await requestStats();

    expect(response.body.data).toMatchObject({
      totalTailors: 3,
      verifiedTailors: 2,
      pendingTailors: 1,
      totalOrders: 6,
      activeOrders: 3,
      completedOrders: 2,
      totalRevenue: 1200
    });
  });
});
