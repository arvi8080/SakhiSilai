import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  API_BASE_URL,
  clearAccessToken,
  fetchAdminStats,
  loginUserApi,
  registerTailorApi,
  registerUserApi,
  setAccessToken,
  updateUserAvatarApi,
  authenticatedFetch
} from './api';

afterEach(() => {
  vi.unstubAllGlobals();
  clearAccessToken();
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

  describe('authenticated API requests', () => {
    it('refreshes an expired access token once and retries without logging out', async () => {
      const authExpired = vi.fn();
      const fetchMock = vi.fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Invalid access token' }), { status: 401 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, accessToken: 'fresh-token' }), { status: 200 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }));
      vi.stubGlobal('window', { dispatchEvent: authExpired });
      vi.stubGlobal('fetch', fetchMock);
      setAccessToken('expired-token');

      await expect(authenticatedFetch(`${API_BASE_URL}/orders`)).resolves.toMatchObject({ status: 200 });

      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(new Headers(fetchMock.mock.calls[0][1].headers).get('authorization')).toBe('Bearer expired-token');
      expect(fetchMock.mock.calls[1][0]).toBe(`${API_BASE_URL}/auth/refresh`);
      expect(new Headers(fetchMock.mock.calls[2][1].headers).get('authorization')).toBe('Bearer fresh-token');
      expect(authExpired).not.toHaveBeenCalled();
    });

    it('sends profile avatar changes to the authenticated versioned endpoint', async () => {
      const user = { id: 'user-id', avatar: 'data:image/jpeg;base64,YQ==' };
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
        success: true,
        data: user
      }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      setAccessToken('profile-token');

      await expect(updateUserAvatarApi(user.avatar)).resolves.toEqual(user);

      expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/auth/profile/avatar`, expect.objectContaining({
        method: 'PATCH',
        credentials: 'include',
        body: JSON.stringify({ avatar: user.avatar })
      }));
      expect(new Headers(fetchMock.mock.calls[0][1].headers).get('authorization')).toBe('Bearer profile-token');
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

  describe('tailor application API', () => {
    const application = {
      bio: 'Experienced blouse and suit tailor.',
      experienceYears: 5,
      startingPrice: 450,
      skills: ['Blouse stitching', 'Suit stitching']
    };

    it('submits to the versioned authenticated Sakhi application endpoint', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
        success: true,
        data: { id: 'application-id', applicationStatus: 'pending' }
      }), { status: 201 }));
      vi.stubGlobal('fetch', fetchMock);
      setAccessToken('customer-token');

      await expect(registerTailorApi(application)).resolves.toMatchObject({
        id: 'application-id',
        applicationStatus: 'pending'
      });
      expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/sakhis/applications`, expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(application),
        cache: 'no-store',
        credentials: 'include'
      }));
      const requestInit = fetchMock.mock.calls[0][1] as RequestInit;
      expect(new Headers(requestInit.headers).get('authorization')).toBe('Bearer customer-token');
      expect(new Headers(requestInit.headers).get('content-type')).toBe('application/json');
    });

    it.each([
      [400, 'Validation failed'],
      [401, 'Authentication required'],
      [409, 'A tailor application is already pending'],
      [500, 'Internal server error']
    ])('surfaces API errors for status %s', async (status, message) => {
      vi.stubGlobal('window', { dispatchEvent: vi.fn() });
      vi.stubGlobal('fetch', vi.fn().mockImplementation(() => new Response(JSON.stringify({
        success: false,
        message
      }), { status })));

      await expect(registerTailorApi(application)).rejects.toThrow(message);
    });
  });
});
