import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  API_BASE_URL,
  categoryApiPayload,
  clearAccessToken,
  createApiOrder,
  rejectApiOrder,
  fetchOrderableServicesApi,
  fetchSakhiServicesApi,
  fetchMyServicePricesApi,
  saveMyServicePricesApi,
  fetchOrderQuoteApi,
  fetchAdminStats,
  fetchAdminServiceCatalogApi,
  saveAdminServiceCatalogApi,
  loginUserApi,
  changePasswordApi,
  requestPasswordResetApi,
  confirmPasswordResetApi,
  registerTailorApi,
  registerUserApi,
  setAccessToken,
  updateUserAvatarApi,
  authenticatedFetch,
  fetchSakhiReviewsApi,
  fetchAdminReviewsApi,
  createReviewApi,
  deleteReviewApi
} from './api';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  clearAccessToken();
});

describe('API URL selection', () => {
  it('uses the local backend for a localhost frontend even when a remote URL is configured', async () => {
    vi.stubEnv('VITE_API_URL', 'https://sakhisilai.onrender.com/api/v1');
    vi.stubGlobal('window', { location: { hostname: 'localhost' } });
    vi.resetModules();
    const localApi = await import('./api');
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    expect(localApi.API_BASE_URL).toBe('http://localhost:5000/api/v1');
    await expect(localApi.checkBackendHealth()).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:5000/health');
  });

  it('keeps the configured API URL for a deployed frontend', async () => {
    vi.stubEnv('VITE_API_URL', 'https://sakhisilai.onrender.com/api/v1');
    vi.stubGlobal('window', { location: { hostname: 'sakhisilai.vercel.app' } });
    vi.resetModules();

    const deployedApi = await import('./api');

    expect(deployedApi.API_BASE_URL).toBe('https://sakhisilai.onrender.com/api/v1');
  });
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

  it('changes the authenticated password and replaces the in-memory access token', async () => {
    setAccessToken('old-access-token');
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      message: 'Password updated.',
      accessToken: 'replacement-access-token'
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(changePasswordApi('old-password', 'new-password-long-enough'))
      .resolves.toEqual({ message: 'Password updated.' });
    expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/auth/password/change`, expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ currentPassword: 'old-password', newPassword: 'new-password-long-enough' }),
      credentials: 'include'
    }));
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get('authorization'))
      .toBe('Bearer old-access-token');
  });

  describe('phone OTP password recovery API', () => {
    it('requests a recovery code with a generic success response', async () => {
      const responseData = {
        success: true,
        message: 'If an active account uses this number, a password reset code will be sent.',
        requestId: '0123456789abcdef01234567',
        expiresAt: '2026-10-10T12:05:00.000Z'
      };
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(responseData), { status: 202 }));
      vi.stubGlobal('fetch', fetchMock);

      await expect(requestPasswordResetApi('+919876543210')).resolves.toEqual({
        message: responseData.message,
        requestId: responseData.requestId,
        expiresAt: responseData.expiresAt
      });
      expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/auth/password-reset/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '+919876543210' })
      });
    });

    it('confirms the code and surfaces delivery or verification failures', async () => {
      const input = {
        phone: '+919876543210',
        requestId: '0123456789abcdef01234567',
        code: '123456',
        newPassword: 'New-Password-Strong-123'
      };
      const fetchMock = vi.fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, message: 'Password updated.' }), { status: 200 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ success: false, message: 'SMS password recovery is unavailable.' }), { status: 503 }));
      vi.stubGlobal('fetch', fetchMock);

      await expect(confirmPasswordResetApi(input)).resolves.toEqual({ message: 'Password updated.' });
      expect(fetchMock.mock.calls[0]).toEqual([
        `${API_BASE_URL}/auth/password-reset/confirm`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input)
        }
      ]);
      await expect(requestPasswordResetApi(input.phone)).rejects.toThrow('SMS password recovery is unavailable.');
    });
  });

  describe('order lifecycle API', () => {
    it('uses the dedicated tailor rejection endpoint and surfaces a rejected request', async () => {
      setAccessToken('tailor-token');
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
        success: true,
        data: { _id: 'order-1', status: 'requested', sakhi: null }
      }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      await expect(rejectApiOrder('order-1')).resolves.toMatchObject({
        success: true,
        data: { status: 'requested', sakhi: null }
      });
      expect(fetchMock.mock.calls[0][0]).toBe(`${API_BASE_URL}/orders/order-1/reject`);
      expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'PATCH', credentials: 'include' });
      expect(new Headers(fetchMock.mock.calls[0][1].headers).get('authorization')).toBe('Bearer tailor-token');
    });
  });

  describe('persisted customer reviews API', () => {
    const savedReview = {
      id: 'review-id',
      orderId: '0123456789abcdef01234567',
      customerId: 'abcdef0123456789abcdef01',
      customerName: 'Customer',
      customerVillage: '',
      tailorId: '1123456789abcdef01234567',
      rating: 5,
      comment: 'Great stitching.',
      date: '2026-09-10'
    };

    it('loads public reviews from the server with normalized fields', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
        success: true,
        data: [savedReview]
      }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      await expect(fetchSakhiReviewsApi(savedReview.tailorId)).resolves.toEqual([savedReview]);
      expect(fetchMock).toHaveBeenCalledWith(
        `${API_BASE_URL}/reviews/sakhi/${savedReview.tailorId}`,
        { cache: 'no-store' }
      );
    });

    it('creates feedback through authenticated API and returns saved rating summary', async () => {
      setAccessToken('customer-token');
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
        success: true,
        data: { review: savedReview, rating: 4.5, ratingCount: 2 }
      }), { status: 201 }));
      vi.stubGlobal('fetch', fetchMock);

      await expect(createReviewApi(savedReview.orderId, 5, savedReview.comment)).resolves.toEqual({
        review: savedReview,
        rating: 4.5,
        ratingCount: 2
      });
      expect(fetchMock.mock.calls[0][1]).toMatchObject({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ orderId: savedReview.orderId, rating: 5, comment: savedReview.comment })
      });
    });

    it('uses admin endpoints for review moderation and surfaces API failures', async () => {
      setAccessToken('admin-token');
      const fetchMock = vi.fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: [savedReview] }), { status: 200 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { rating: 0, ratingCount: 0 } }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      await expect(fetchAdminReviewsApi()).resolves.toEqual([savedReview]);
      await expect(deleteReviewApi(savedReview.id)).resolves.toEqual({ rating: 0, ratingCount: 0 });
      expect(fetchMock.mock.calls[1][0]).toBe(`${API_BASE_URL}/reviews/${savedReview.id}`);
      expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'DELETE', credentials: 'include' });

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
        success: false,
        message: 'Review could not be removed'
      }), { status: 500 })));
      await expect(deleteReviewApi(savedReview.id)).rejects.toThrow('Review could not be removed');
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
            unitPrice: 450,
            quantity: 1,
            deliveryFee: null,
            total: 450,
            estimatedDays: 3
            }
          }), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);

        await expect(fetchOrderableServicesApi()).resolves.toMatchObject([{ id: orderInput.serviceId, category: 'blouse' }]);
        await expect(fetchOrderQuoteApi({
          sakhiId: orderInput.sakhiId,
          pincode: orderInput.deliveryPincode,
          designId: 'design-1',
          quantity: 1
        })).resolves.toMatchObject({
          unitPrice: 450,
          quantity: 1,
          deliveryFee: null,
          total: 450,
          estimatedDays: 3
        });
        expect(fetchMock.mock.calls[1][0]).toBe(`${API_BASE_URL}/orders/quote`);
        expect(fetchMock.mock.calls[1][1]).toMatchObject({
          method: 'POST',
          body: JSON.stringify({
            sakhiId: orderInput.sakhiId,
            pincode: orderInput.deliveryPincode,
            quantity: 1,
            designId: 'design-1'
          })
        });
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

      it('preserves separate priceMin/priceMax on category update and never derives priceMax from startingPrice', () => {
        const renameOnly = categoryApiPayload({ nameEn: 'Designer Blouse', nameHi: 'डिजाइनर ब्लाउज', startingPrice: 250 }, true);
        expect(renameOnly).not.toHaveProperty('priceMin');
        expect(renameOnly).not.toHaveProperty('priceMax');

        const explicitBand = categoryApiPayload({ nameEn: 'Blouse', priceMin: 250, priceMax: 900, startingPrice: 250 }, true);
        expect(explicitBand.priceMin).toBe(250);
        expect(explicitBand.priceMax).toBe(900);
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
          pincode: orderInput.deliveryPincode,
          serviceId: orderInput.serviceId,
          quantity: 1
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
