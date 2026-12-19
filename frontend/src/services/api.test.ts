import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, fetchAdminStats, loginUserApi, registerUserApi } from './api';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Phase 4 frontend foundation', () => {
  it('exports a runnable test suite', () => {
    expect(true).toBe(true);
  });
});

describe('email and password auth API paths', () => {
  it('posts registration to the versioned auth endpoint with credentials enabled', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      accessToken: 'test-access-token',
      data: { id: 'user-id' }
    }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const registration = {
      name: 'Test Customer',
      email: 'test@example.com',
      phone: '+919876543210',
      password: 'Test-Password-123',
      village: 'Mohanlalganj',
      district: 'Lucknow',
      state: 'Uttar Pradesh'
    };

    const result = await registerUserApi(registration);

    expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(registration),
      credentials: 'include'
    });

    expect(result).toMatchObject({ success: true, token: 'test-access-token' });
  });

  it('uses the standard versioned login route, not the admin-only route', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      accessToken: 'test-access-token',
      data: { id: 'user-id' }
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await loginUserApi('test@example.com', 'Test-Password-123');

    expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emailOrPhone: 'test@example.com', password: 'Test-Password-123' }),
      credentials: 'include'
    });
  });

  describe('admin statistics API', () => {
    it('returns customer counts and verification percentage without using cached data', async () => {
      const stats = {
        totalCustomers: 1,
        verifiedCustomers: 0,
        unverifiedCustomers: 1,
        verifiedCustomerPercentage: 0
      };
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
        success: true,
        data: stats
      }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      await expect(fetchAdminStats()).resolves.toEqual(stats);
      expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/admin/stats`, expect.objectContaining({
        cache: 'no-store',
        credentials: 'include'
      }));
    });

    it('surfaces a malformed statistics response instead of falling back to local state', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
        success: true,
        data: { totalCustomers: 0 }
      }), { status: 200 })));

      await expect(fetchAdminStats()).rejects.toThrow('Could not load dashboard statistics');
    });
  });
});
