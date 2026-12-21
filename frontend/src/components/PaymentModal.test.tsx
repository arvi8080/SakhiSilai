// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentModal } from './PaymentModal';

const mocks = vi.hoisted(() => ({
  createRazorpayOrderApi: vi.fn(),
  selectCashPaymentApi: vi.fn(),
  verifyRazorpayPaymentApi: vi.fn()
}));

vi.mock('../services/api', () => mocks);

function TestModal() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>Open payment</button>
      <PaymentModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        orderId="order-1"
        orderNumber="SK-1"
        amount={450}
        tailorName="Sakhi"
      />
    </>
  );
}

describe('PaymentModal', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: () => 'idempotency-key-12345678' });
    mocks.createRazorpayOrderApi.mockReset();
    mocks.selectCashPaymentApi.mockReset();
    mocks.verifyRazorpayPaymentApi.mockReset();
    mocks.selectCashPaymentApi.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('announces a modal dialog, traps focus, and restores focus after Escape', async () => {
    render(<TestModal />);
    const opener = screen.getByRole('button', { name: 'Open payment' });
    opener.focus();
    fireEvent.click(opener);

    const dialog = screen.getByRole('dialog', { name: 'SakhiSilai Payment' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const closeButton = screen.getByRole('button', { name: 'Close payment dialog' });
    await waitFor(() => expect(document.activeElement).toBe(closeButton));

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Continue to secure checkout/ }));

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leaves cash payment pending until the tailor confirms receipt', async () => {
    const onClose = vi.fn();
    render(
      <PaymentModal
        isOpen
        onClose={onClose}
        orderId="order-1"
        orderNumber="SK-1"
        amount={450}
        tailorName="Sakhi"
        initialMethod="cod"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Confirm cash due at handover' }));
    await waitFor(() => expect(mocks.selectCashPaymentApi).toHaveBeenCalledWith('order-1'));
    expect((await screen.findByRole('status')).textContent).toContain('Cash payment is pending');
    expect(screen.queryByText(/Paid Successfully/)).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('prevents duplicate cash submissions and surfaces a server failure', async () => {
    let rejectCash: ((error: Error) => void) | undefined;
    mocks.selectCashPaymentApi.mockReturnValue(new Promise((_, reject) => {
      rejectCash = reject;
    }));
    render(
      <PaymentModal
        isOpen
        onClose={vi.fn()}
        orderId="order-1"
        orderNumber="SK-1"
        amount={450}
        tailorName="Sakhi"
        initialMethod="cod"
      />
    );

    const submit = screen.getByRole('button', { name: 'Confirm cash due at handover' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(mocks.selectCashPaymentApi).toHaveBeenCalledTimes(1);

    rejectCash?.(new Error('Server rejected cash selection'));
    expect((await screen.findByRole('alert')).textContent).toContain('Server rejected cash selection');
    expect(screen.queryByText('Cash payment is pending')).toBeNull();
  });

  it('does not close while a payment request is in progress', async () => {
    let finishCreate: ((value: { data: { keyId: string; amount: number; currency: string; orderId: string } }) => void) | undefined;
    mocks.createRazorpayOrderApi.mockReturnValue(new Promise(resolve => {
      finishCreate = resolve;
    }));
    const onClose = vi.fn();
    class MockCheckout {
      open() {}
    }
    vi.stubGlobal('Razorpay', MockCheckout);
    render(
      <PaymentModal
        isOpen
        onClose={onClose}
        orderId="order-1"
        orderNumber="SK-1"
        amount={450}
        tailorName="Sakhi"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Continue to secure checkout/ }));
    await waitFor(() => expect(mocks.createRazorpayOrderApi).toHaveBeenCalled());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    finishCreate?.({ data: { keyId: 'public-key', amount: 45000, currency: 'INR', orderId: 'provider-order' } });
  });

  it('uses a distinct idempotency key when the customer changes online payment method', async () => {
    const randomUUID = vi.fn()
      .mockReturnValueOnce('upi-idempotency-key-123456')
      .mockReturnValueOnce('advance-idempotency-key-12345');
    vi.stubGlobal('crypto', { randomUUID });
    mocks.createRazorpayOrderApi
      .mockRejectedValueOnce(new Error('Checkout initialization failed'))
      .mockResolvedValueOnce({ data: { keyId: 'public-key', amount: 20000, currency: 'INR', orderId: 'provider-order' } });
    class MockCheckout {
      open() {}
    }
    vi.stubGlobal('Razorpay', MockCheckout);
    render(
      <PaymentModal
        isOpen
        onClose={vi.fn()}
        orderId="order-1"
        orderNumber="SK-1"
        amount={450}
        tailorName="Sakhi"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Continue to secure checkout/ }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: /₹200 Advance/ }));
    fireEvent.click(screen.getByRole('button', { name: /Continue to secure checkout/ }));
    await waitFor(() => expect(mocks.createRazorpayOrderApi).toHaveBeenCalledTimes(2));

    expect(mocks.createRazorpayOrderApi.mock.calls.map(call => call[1])).toEqual(['upi', 'partial_advance']);
    expect(mocks.createRazorpayOrderApi.mock.calls[0][2]).not.toBe(mocks.createRazorpayOrderApi.mock.calls[1][2]);
  });
});
