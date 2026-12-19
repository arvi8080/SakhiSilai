import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  API_BASE_URL,
  clearAccessToken,
  createApiOrder,
  fetchOrderableServicesApi,
  fetchSakhiServicesApi,
  fetchMyServicePricesApi,
  saveMyServicePricesApi,
  fetchOrderQuoteApi,
  fetchAdminStats,
  fetchAdminServiceCatalogApi,
  saveAdminServiceCatalogApi,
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

    describe('order placement API', () => {
      const orderInput = {
        serviceId: '0123456789abcdef01234567',
        sakhiId: 'abcdef0123456789abcdef01',
        deliveryPincode: '226301',
        deliveryAddress: 'House 4, Mohanlalganj, Lucknow',
        items: [{ quantity: 1, designId: 'design-1', title: 'Blouse design' }],
        measurements: { method: 'fabric-drop' },
        fabricProvidedBy: 'customer' as const,
        deadline: '2026-09-15T23:59:59.999Z',
        notes: 'Requested appointment'
      };

      it('maps MongoDB service fields and loads the server-calculated design quote', async () => {
        const fetchMock = vi.fn()
          .mockResolvedValueOnce(new Response(JSON.stringify({
            success: true,
            data: [{
              _id: orderInput.serviceId,
              category: 'blouse',
              name: { en: 'Blouse stitching', hi: 'ब्लाउज', mr: 'ब्लाउज' },
              priceMin: 250,
              priceMax: 900,
              estimatedDays: 3
            }]
          }), { status: 200 }))
          .mockResolvedValueOnce(new Response(JSON.stringify({
            success: true,
            data: {
              sakhiId: orderInput.sakhiId,
              serviceId: orderInput.serviceId,
              serviceName: 'Custom Design',
              designId: 'design-1',
              stitchingRate: 300,
              designPrice: 450,
              pricingRule: 'design-price-overrides-service',
              designAdjustment: 0,
              totalAmount: 450,
              commissionPercent: 0,
              commissionAmount: 0,
              sakhiAmount: 450
            }
          }), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);

        await expect(fetchOrderableServicesApi()).resolves.toMatchObject([{ id: orderInput.serviceId, category: 'blouse' }]);
        await expect(fetchOrderQuoteApi({
          sakhiId: orderInput.sakhiId,
          deliveryPincode: orderInput.deliveryPincode,
          designId: 'design-1'
        })).resolves.toMatchObject({
          stitchingRate: 300,
          designPrice: 450,
          pricingRule: 'design-price-overrides-service',
          designAdjustment: 0,
          totalAmount: 450,
          commissionPercent: 0,
          commissionAmount: 0,
          sakhiAmount: 450
        });
        expect(fetchMock.mock.calls[1][0]).toBe(
          `${API_BASE_URL}/orders/quote?sakhiId=${orderInput.sakhiId}&deliveryPincode=226301&quantity=1&designId=design-1`
        );
      });

      it('keeps an empty service catalog empty without inventing options or prices', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
          success: true,
          data: []
        }), { status: 200 })));

        await expect(fetchOrderableServicesApi()).resolves.toEqual([]);
      });

      it('loads the selected Sakhi’s active service and actual saved INR price', async () => {
        const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
          success: true,
          data: [{
            serviceId: orderInput.serviceId,
            category: 'blouse',
            name: { en: 'Blouse stitching', hi: 'ब्लाउज', mr: 'ब्लाउज' },
            price: 350,
            priceMin: 250,
            priceMax: 900,
            estimatedDays: 3
          }]
        }), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);

        await expect(fetchSakhiServicesApi(orderInput.sakhiId)).resolves.toMatchObject([
          { id: orderInput.serviceId, price: 350, nameEn: 'Blouse stitching' }
        ]);
        expect(fetchMock).toHaveBeenCalledWith(
          `${API_BASE_URL}/sakhis/${orderInput.sakhiId}/services`,
          { cache: 'no-store' }
        );
      });

      it('uses the authenticated Sakhi price management endpoints', async () => {
        const fetchMock = vi.fn()
          .mockResolvedValueOnce(new Response(JSON.stringify({
            success: true,
            data: [{
              serviceId: orderInput.serviceId,
              category: 'blouse',
              name: { en: 'Blouse stitching', hi: 'ब्लाउज', mr: 'ब्लाउज' },
              price: 350,
              priceMin: 250,
              priceMax: 900,
              estimatedDays: 3,
              isActive: true
            }]
          }), { status: 200 }))
          .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: [] }), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);
        setAccessToken('sakhi-token');

        await expect(fetchMyServicePricesApi()).resolves.toMatchObject([
          { id: orderInput.serviceId, price: 350, isActive: true }
        ]);
        await expect(saveMyServicePricesApi([{
          serviceId: orderInput.serviceId,
          price: 375,
          isActive: true,
          estimatedDays: 3
        }])).resolves.toBeUndefined();
        expect(fetchMock.mock.calls[0][0]).toBe(`${API_BASE_URL}/sakhis/me/prices`);
        expect(fetchMock.mock.calls[1][0]).toBe(`${API_BASE_URL}/sakhis/me/prices`);
        expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
          prices: [{ serviceId: orderInput.serviceId, price: 375, isActive: true, estimatedDays: 3 }]
        });
      });

      it('loads and saves the real admin service catalog', async () => {
        const service = {
          _id: orderInput.serviceId,
          name: { en: 'Blouse stitching', hi: 'ब्लाउज', mr: 'ब्लाउज' },
          category: 'blouse',
          priceMin: 250,
          priceMax: 900,
          estimatedDays: 3,
          isActive: true
        };
        const fetchMock = vi.fn()
          .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: [service] }), { status: 200 }))
          .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: service }), { status: 201 }));
        vi.stubGlobal('fetch', fetchMock);
        setAccessToken('admin-token');

        await expect(fetchAdminServiceCatalogApi()).resolves.toMatchObject([{ id: orderInput.serviceId, category: 'blouse' }]);
        await expect(saveAdminServiceCatalogApi({
          name: service.name,
          category: service.category,
          priceMin: service.priceMin,
          priceMax: service.priceMax,
          estimatedDays: service.estimatedDays,
          isActive: service.isActive
        })).resolves.toMatchObject({ id: orderInput.serviceId, isActive: true });
        expect(fetchMock.mock.calls[0][0]).toBe(`${API_BASE_URL}/services/all`);
        expect(fetchMock.mock.calls[1][0]).toBe(`${API_BASE_URL}/services`);
      });

      it('surfaces a missing current service rate instead of returning a zero quote', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
          success: false,
          message: 'This Sakhi has no valid active price for the selected service.',
          code: 'PRICE_UNAVAILABLE'
        }), { status: 400 })));
        setAccessToken('customer-token');

        await expect(fetchOrderQuoteApi({
          sakhiId: orderInput.sakhiId,
          deliveryPincode: orderInput.deliveryPincode,
          serviceId: orderInput.serviceId
        })).rejects.toThrow('This Sakhi has no valid active price');
      });

      it('posts only the strict backend DTO and uses authenticated POST /orders', async () => {
        const created = {
          _id: 'order-id',
          orderNumber: 'SK-2026-ABC1234567',
          sakhi: orderInput.sakhiId,
          status: 'assigned',
          totalAmount: 450,
          advancePaid: 0,
          createdAt: '2026-09-10T00:00:00.000Z',
          updatedAt: '2026-09-10T00:00:00.000Z'
        };
        const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
          success: true,
          data: created
        }), { status: 201 }));
        vi.stubGlobal('fetch', fetchMock);
        setAccessToken('customer-token');

        await expect(createApiOrder(orderInput, 'order-idempotency-key')).resolves.toEqual(created);

        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
        expect(url).toBe(`${API_BASE_URL}/orders`);
        expect(init.method).toBe('POST');
        expect(JSON.parse(String(init.body))).toEqual(orderInput);
        expect(JSON.parse(String(init.body))).not.toHaveProperty('price');
        expect(new Headers(init.headers).get('authorization')).toBe('Bearer customer-token');
        expect(new Headers(init.headers).get('idempotency-key')).toBe('order-idempotency-key');
      });

      it.each([
        [400, 'Validation failed'],
        [500, 'Order service unavailable']
      ])('surfaces order API failures (%s)', async (status, message) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
          success: false,
          message
        }), { status })));
        setAccessToken('customer-token');

        await expect(createApiOrder(orderInput, 'order-idempotency-key')).rejects.toThrow(message);
      });
    });
  });
});
