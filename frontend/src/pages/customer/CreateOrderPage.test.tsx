// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translations } from '../../data/translations';

const mocks = vi.hoisted(() => ({
  fetchSakhiServicesApi: vi.fn(),
  fetchOrderQuoteApi: vi.fn(),
  createOrder: vi.fn(),
  selectedLanguage: 'en',
  designs: [{
    id: 'design-1',
    tailorId: 'sakhi-1',
    categoryId: 'jeans',
    categoryName: 'Jeans',
    serviceId: 'service-1',
    title: 'Jeans',
    price: 450,
    estDays: 1,
    image: '',
    description: '',
    isAvailable: true
  }]
}));

vi.mock('../../context/DataContext', () => ({
  useData: () => ({
    tailors: [{
      id: 'sakhi-1',
      name: 'Arvind Prajapati',
      village: 'Mohanlalganj'
    }],
    designs: mocks.designs,
    measurements: [],
    createOrder: mocks.createOrder,
    selectedVillage: 'Mohanlalganj',
    selectedDistrict: 'Lucknow',
    selectedState: 'Uttar Pradesh'
  })
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ currentUser: { id: 'customer-1', name: 'Customer', phone: '' } })
}));

vi.mock('../../context/LanguageContext', () => ({
  useLanguage: () => ({
    lang: mocks.selectedLanguage,
    t: (key: string) => key
  })
}));

vi.mock('../../services/api', () => ({
  fetchSakhiServicesApi: mocks.fetchSakhiServicesApi,
  fetchOrderQuoteApi: mocks.fetchOrderQuoteApi
}));

import { CreateOrderPage } from './CreateOrderPage';

const service = {
  id: 'service-1',
  category: 'jeans',
  nameEn: 'Jeans stitching',
  nameHi: 'जीन्स सिलाई',
  priceMin: 100,
  priceMax: 2000,
  estimatedDays: 3,
  price: 450
};

const renderPage = () => render(
  <CreateOrderPage tailorId="sakhi-1" preSelectedDesignId="design-1" setActiveTab={vi.fn()} onOrderCreated={vi.fn()} />,
  { wrapper: ({ children }) => <>{children}</> }
);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.selectedLanguage = 'en';
  mocks.designs[0] = {
    id: 'design-1',
    tailorId: 'sakhi-1',
    categoryId: 'jeans',
    categoryName: 'Jeans',
    serviceId: 'service-1',
    title: 'Jeans',
    price: 450,
    estDays: 1,
    image: '',
    description: '',
    isAvailable: true
  };
});

describe('Sakhi order booking', () => {
  it('shows a loading skeleton while service and price data load', async () => {
    let resolveServices!: (value: typeof service[]) => void;
    mocks.fetchSakhiServicesApi.mockReturnValue(new Promise(resolve => { resolveServices = resolve; }));
    renderPage();
    expect(screen.getByRole('status')).toBeTruthy();
    resolveServices([service]);
    await waitFor(() => expect(mocks.fetchOrderQuoteApi).not.toHaveBeenCalled());
  });

  it('shows the API error and retries the quote without losing form values', async () => {
    mocks.fetchSakhiServicesApi.mockResolvedValue([service]);
    mocks.fetchOrderQuoteApi
      .mockRejectedValueOnce(new Error('API endpoint not found'))
      .mockResolvedValue({ unitPrice: 450, quantity: 1, deliveryFee: null, total: 450, estimatedDays: 1 });
    renderPage();
    fireEvent.change(screen.getByLabelText('bookingPincode'), { target: { value: '226301' } });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('bookingQuoteFailed');
      expect(screen.getByRole('alert').textContent).toContain('API endpoint not found');
    }, { timeout: 2000 });
    expect(screen.getByLabelText('bookingPincode')).toHaveProperty('value', '226301');
    fireEvent.click(screen.getByRole('button', { name: 'bookingRetry' }));
    await waitFor(() => expect(screen.getAllByText('₹450').length).toBeGreaterThan(0), { timeout: 2000 });
  });

  it('does not attach an unrelated service when the design has no compatible category', async () => {
    mocks.designs[0] = { ...mocks.designs[0], serviceId: '' };
    mocks.fetchSakhiServicesApi.mockResolvedValue([{ ...service, category: 'blouse' }]);
    mocks.fetchOrderQuoteApi.mockResolvedValue({
      unitPrice: 450,
      quantity: 1,
      deliveryFee: null,
      total: 450,
      estimatedDays: 1
    });
    renderPage();
    fireEvent.change(screen.getByLabelText('bookingPincode'), { target: { value: '226301' } });

    await waitFor(() => expect(mocks.fetchOrderQuoteApi).toHaveBeenCalled(), { timeout: 2000 });
    expect(mocks.fetchOrderQuoteApi.mock.calls[0][0]).not.toHaveProperty('serviceId');
    expect(screen.queryByLabelText('bookingStitchingService')).toBeNull();
  });

  it('re-quotes quantity changes and keeps order submission disabled without a valid quote', async () => {
    mocks.fetchSakhiServicesApi.mockResolvedValue([service]);
    mocks.fetchOrderQuoteApi.mockImplementation(async ({ quantity }: { quantity: number }) => ({
      unitPrice: 450,
      quantity,
      deliveryFee: null,
      total: 450 * quantity,
      estimatedDays: 1
    }));
    renderPage();
    const placeOrder = screen.getByRole('button', { name: /placeOrderBtn/ }) as HTMLButtonElement;
    expect(placeOrder.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('bookingPincode'), { target: { value: '226301' } });
    await waitFor(() => expect(screen.getAllByText('₹450').length).toBeGreaterThan(0), { timeout: 2000 });
    expect(placeOrder.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('bookingAddress'), { target: { value: 'House 4, Mohanlalganj' } });
    expect(placeOrder.disabled).toBe(false);
    fireEvent.change(screen.getByLabelText('bookingQuantity'), { target: { value: '2' } });
    await waitFor(() => expect(screen.getAllByText('₹900').length).toBeGreaterThan(0), { timeout: 2000 });
    expect(mocks.fetchOrderQuoteApi).toHaveBeenCalledWith(expect.objectContaining({ quantity: 2 }));
  });

  it('provides booking copy for English, Hindi, and Marathi', () => {
    const keys = ['bookingTitle', 'bookingQuoteFailed', 'bookingPaymentNote'] as const;
    for (const language of ['en', 'hi', 'mr'] as const) {
      for (const key of keys) {
        expect(translations[language][key]).toBeTruthy();
      }
    }
    for (const key of keys) {
      expect(new Set(['en', 'hi', 'mr'].map(language => translations[language as keyof typeof translations][key])).size).toBe(3);
    }
  });
});
