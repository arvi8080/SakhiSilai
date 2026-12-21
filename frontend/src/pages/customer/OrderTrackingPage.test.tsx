// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  addReview: vi.fn(),
  updateOrderStatus: vi.fn(),
  reviews: [] as Array<Record<string, unknown>>
}));

vi.mock('../../context/DataContext', () => ({
  useData: () => ({
    orders: [{
      id: 'order-1',
      orderNumber: 'SK-1',
      status: 'completed',
      statusHistory: [],
      paymentStatus: 'cash_pending',
      categoryName: 'Jeans',
      designTitle: 'Jeans',
      tailorName: 'Sakhi',
      tailorVillage: 'Mohanlalganj',
      price: 450,
      requiredDate: 'Tomorrow'
    }],
    reviews: mocks.reviews,
    addReview: mocks.addReview,
    updateOrderStatus: mocks.updateOrderStatus
  })
}));

vi.mock('../../context/LanguageContext', () => ({
  useLanguage: () => ({ t: (key: string) => key, lang: 'en' })
}));

vi.mock('canvas-confetti', () => ({ default: vi.fn() }));

import { OrderTrackingPage } from './OrderTrackingPage';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.reviews = [];
});

describe('completed order feedback', () => {
  it('submits the rating and required comment through the persisted review action', async () => {
    mocks.addReview.mockResolvedValue(undefined);
    render(<OrderTrackingPage orderId="order-1" setActiveTab={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Your Review Comment'), { target: { value: 'Great fit and stitching.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Review' }));

    await waitFor(() => expect(mocks.addReview).toHaveBeenCalledWith(
      'order-1',
      5,
      'Great fit and stitching.'
    ));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('surfaces server failures without claiming the review was saved', async () => {
    mocks.addReview.mockRejectedValue(new Error('Only completed orders can be reviewed.'));
    render(<OrderTrackingPage orderId="order-1" setActiveTab={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Your Review Comment'), { target: { value: 'Great fit.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Review' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Only completed orders can be reviewed.');
    expect(screen.queryByText(/Thank you!/)).toBeNull();
  });

  it('shows confirmation only when a persisted review exists for this order', () => {
    mocks.reviews = [{
      id: 'review-1',
      orderId: 'order-1',
      rating: 4,
      comment: 'Great fit.'
    }];
    render(<OrderTrackingPage orderId="order-1" setActiveTab={vi.fn()} />);

    expect(screen.getByText(/Your rating \(4 Stars\) has been published/)).toBeTruthy();
    expect(screen.queryByLabelText('Your Review Comment')).toBeNull();
  });

  it('does not show a different order when the requested order is unavailable', () => {
    render(<OrderTrackingPage orderId="missing-order" setActiveTab={vi.fn()} />);

    expect(screen.getByRole('status').textContent).toContain('This order is not available');
    expect(screen.queryByText('SK-1')).toBeNull();
  });
});
