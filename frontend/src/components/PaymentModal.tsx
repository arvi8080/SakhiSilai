import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  QrCode,
  CreditCard,
  Banknote,
  CheckCircle2,
  ShieldCheck,
  Loader2,
  X,
  ArrowRight
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { createRazorpayOrderApi, selectCashPaymentApi, verifyRazorpayPaymentApi } from '../services/api';

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  handler: (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void;
  modal: { ondismiss: () => void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => { open: () => void };
  }
}

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderId: string;
  orderNumber: string;
  amount: number;
  tailorName: string;
  initialMethod?: 'cod' | 'upi' | 'partial_advance';
  lang?: 'en' | 'hi' | 'mr';
  onPaymentSuccess?: (paymentRecord: any) => void;
  onCashPaymentSelected?: () => void;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  isOpen,
  onClose,
  orderId,
  orderNumber,
  amount,
  tailorName,
  initialMethod = 'upi',
  lang = 'en',
  onPaymentSuccess,
  onCashPaymentSelected
}) => {
  const isHi = lang === 'hi';
  const [selectedMethod, setSelectedMethod] = useState<'cod' | 'upi' | 'partial_advance'>(initialMethod);
  const [isProcessing, setIsProcessing] = useState(false);
  const [completedReceipt, setCompletedReceipt] = useState<any>(null);
  const [paymentError, setPaymentError] = useState('');
  const [cashPending, setCashPending] = useState(false);
  const paymentIdempotencyKeys = useRef(new Map<string, string>());
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const closeCallbackRef = useRef(onClose);
  const processingRef = useRef(isProcessing);
  closeCallbackRef.current = onClose;
  processingRef.current = isProcessing;

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusFrame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!processingRef.current) closeCallbackRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )).filter(element => element.getAttribute('aria-hidden') !== 'true');
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const advanceAmount = 200;
  const currentPayableAmount =
    selectedMethod === 'partial_advance' ? Math.min(advanceAmount, amount) : amount;

  const setProcessing = (processing: boolean) => {
    processingRef.current = processing;
    setIsProcessing(processing);
  };

  const handleConfirmPayment = async () => {
    if (processingRef.current) return;
    setProcessing(true);
    if (selectedMethod === 'cod') {
      setPaymentError('');
      try {
        await selectCashPaymentApi(orderId);
        setCashPending(true);
        onCashPaymentSelected?.();
      } catch (error) {
        setPaymentError(error instanceof Error ? error.message : 'Cash payment could not be selected.');
      } finally {
        setProcessing(false);
      }
      return;
    }
    setPaymentError('');

    try {
      if (!window.Razorpay) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://checkout.razorpay.com/v1/checkout.js';
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('Secure payment checkout could not be loaded.'));
          document.body.appendChild(script);
        });
      }

      let idempotencyKey = paymentIdempotencyKeys.current.get(selectedMethod);
      if (!idempotencyKey) {
        idempotencyKey = crypto.randomUUID();
        paymentIdempotencyKeys.current.set(selectedMethod, idempotencyKey);
      }
      const result = await createRazorpayOrderApi(orderId, selectedMethod, idempotencyKey);
      if (!window.Razorpay) throw new Error('Secure payment checkout is unavailable.');

      const checkout = new window.Razorpay({
        key: result.data.keyId,
        amount: result.data.amount,
        currency: result.data.currency,
        name: 'SakhiSilai',
        description: `Order ${orderNumber} with ${tailorName}`,
        order_id: result.data.orderId,
        handler: async paymentResponse => {
          try {
            const verified = await verifyRazorpayPaymentApi({
              razorpayOrderId: paymentResponse.razorpay_order_id,
              razorpayPaymentId: paymentResponse.razorpay_payment_id,
              razorpaySignature: paymentResponse.razorpay_signature
            });
            const receipt = verified.data.payment;
            setCompletedReceipt(receipt);
            confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
            onPaymentSuccess?.(verified.data);
          } catch (error) {
            setPaymentError(error instanceof Error ? error.message : 'Payment could not be confirmed.');
          } finally {
            setProcessing(false);
          }
        },
        modal: { ondismiss: () => setProcessing(false) }
      });
      checkout.open();
    } catch (err) {
      setProcessing(false);
      setPaymentError(err instanceof Error ? err.message : 'Payment processing failed. Please try again.');
    }
  };

  const modalContent = (
    <div
      onClick={event => {
        if (event.target === event.currentTarget && !isProcessing) onClose();
      }}
      className="fixed inset-0 bg-black/70 backdrop-blur-md flex items-center justify-center p-4 z-[100] animate-fade-in"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-dialog-title"
        aria-describedby="payment-dialog-description"
        tabIndex={-1}
        className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-stone-200 overflow-hidden relative max-h-[92vh] flex flex-col"
      >
        {/* Modal Header */}
        <div className="bg-linear-to-r from-[#1B4D3E] via-stone-900 to-[#D9534F] text-white p-5 sm:p-6 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-amber-400 text-stone-900 font-extrabold text-[10px] px-2.5 py-0.5 rounded-full uppercase">
                {isHi ? 'ऑर्डर' : 'Order'} {orderNumber.startsWith('#') ? orderNumber : `#${orderNumber}`}
              </span>
              <span className="text-amber-200 text-xs font-bold flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                {isHi ? 'सुरक्षित भुगतान' : 'Secure Checkout'}
              </span>
            </div>
            <h3 id="payment-dialog-title" className="text-xl font-black text-white mt-1">
              {isHi ? 'सखीसिलाई भुगतान' : 'SakhiSilai Payment'}
            </h3>
            <p id="payment-dialog-description" className="text-xs text-stone-300">
              {isHi ? `सिलाई सखी: ${tailorName}` : `Stitching by ${tailorName}`}
            </p>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => { if (!isProcessing) onClose(); }}
            disabled={isProcessing}
            aria-label={isHi ? 'भुगतान विंडो बंद करें' : 'Close payment dialog'}
            className="w-9 h-9 bg-white/15 hover:bg-white/30 text-white rounded-full flex items-center justify-center transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6 flex-1">
          {completedReceipt ? (
            /* RECEIPT VIEW */
            <div role="status" aria-live="polite" className="space-y-6 text-center animate-fade-in py-2">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle2 className="w-10 h-10" />
              </div>

              <div>
                <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-3 py-1 rounded-full uppercase">
                  {isHi ? 'भुगतान सत्यापित' : 'Payment Verified'}
                </span>
                <h4 className="text-2xl font-black text-stone-900 mt-2">
                  {isHi ? `₹${completedReceipt.amount} का भुगतान सफल रहा` : `₹${completedReceipt.amount} Paid Successfully`}
                </h4>
                <p className="text-xs text-stone-500 mt-0.5">
                  {isHi ? 'रसीद संख्या:' : 'Receipt Ref:'} <strong>{completedReceipt.transactionId}</strong>
                </p>
              </div>

              <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 text-xs text-left space-y-2">
                <div className="flex justify-between border-b border-stone-200 pb-2">
                  <span className="text-stone-500 font-bold">{isHi ? 'भुगतान माध्यम' : 'Payment Method'}</span>
                  <span className="font-extrabold text-stone-900 uppercase">
                    {completedReceipt.paymentMethod}
                  </span>
                </div>
                <div className="flex justify-between border-b border-stone-200 pb-2">
                  <span className="text-stone-500 font-bold">{isHi ? 'भुगतान स्थिति' : 'Payment Status'}</span>
                  <span className="font-extrabold text-emerald-700 uppercase">
                    {completedReceipt.paymentStatus === 'advance_paid'
                      ? (isHi ? 'अग्रिम भुगतान हुआ' : 'Advance Paid')
                      : (isHi ? 'पूरा भुगतान हुआ' : 'Fully Paid')}
                  </span>
                </div>
                <div className="flex justify-between border-b border-stone-200 pb-2">
                  <span className="text-stone-500 font-bold">{isHi ? 'तारीख व समय' : 'Date & Time'}</span>
                  <span className="font-medium text-stone-700">
                    {new Date(completedReceipt.timestamp).toLocaleString()}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-3.5 bg-[#1B4D3E] hover:bg-[#133A2E] text-white font-extrabold text-xs rounded-2xl shadow-lg transition"
              >
                {isHi ? 'पूर्ण और वापस जाएं' : 'Done & Return to Dashboard'}
              </button>
            </div>
          ) : cashPending ? (
            <div role="status" aria-live="polite" className="space-y-5 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center">
              <Banknote className="mx-auto h-10 w-10 text-amber-700" aria-hidden="true" />
              <h4 className="text-lg font-extrabold text-amber-950">
                {isHi ? 'नकद भुगतान बाकी है' : 'Cash payment is pending'}
              </h4>
              <p className="text-sm text-amber-900">
                {isHi
                  ? `₹${amount} नकद सीधे ${tailorName} को कपड़ा सौंपते समय देना है। यह अभी प्राप्त भुगतान के रूप में दर्ज नहीं है।`
                  : `Cash of ₹${amount} is due directly to ${tailorName} at handover. This is not recorded as received.`}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 w-full rounded-xl bg-[#1B4D3E] px-4 py-3 text-sm font-bold text-white"
              >
                {isHi ? 'ठीक है' : 'Done'}
              </button>
            </div>
          ) : (
            /* PAYMENT SELECTION & GATEWAY FORM */
            <>
              {/* PRICE BANNER */}
              <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-stone-400 font-bold uppercase block">
                    {isHi ? 'अभी देय राशि' : 'Amount Payable Now'}
                  </span>
                  <span className="text-2xl font-black text-[#D9534F]">
                    ₹{currentPayableAmount}
                  </span>
                </div>
                {selectedMethod === 'partial_advance' && (
                  <span className="text-[10px] font-extrabold bg-amber-100 text-amber-900 px-3 py-1 rounded-full">
                    {isHi ? `बाकी ₹${amount - currentPayableAmount} सौंपते समय` : `Balance ₹${amount - currentPayableAmount} upon handover`}
                  </span>
                )}
              </div>

              {/* METHOD SELECTOR TABS */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-stone-900 block">
                  {isHi ? 'भुगतान विकल्प चुनें:' : 'Select Payment Option:'}
                </label>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedMethod('upi')}
                    aria-pressed={selectedMethod === 'upi'}
                    className={`p-3 rounded-2xl border text-center transition flex flex-col items-center gap-1.5 ${
                      selectedMethod === 'upi'
                        ? 'bg-emerald-50 border-emerald-600 ring-2 ring-emerald-600/20 font-bold text-emerald-900'
                        : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <QrCode className="w-5 h-5 text-emerald-700" />
                    <span className="text-[11px]">{isHi ? 'UPI / ऑनलाइन' : 'UPI Instant QR'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedMethod('partial_advance')}
                    aria-pressed={selectedMethod === 'partial_advance'}
                    className={`p-3 rounded-2xl border text-center transition flex flex-col items-center gap-1.5 ${
                      selectedMethod === 'partial_advance'
                        ? 'bg-amber-50 border-amber-600 ring-2 ring-amber-600/20 font-bold text-amber-900'
                        : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <CreditCard className="w-5 h-5 text-amber-600" />
                    <span className="text-[11px]">{isHi ? '₹200 अग्रिम' : '₹200 Advance'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedMethod('cod')}
                    aria-pressed={selectedMethod === 'cod'}
                    className={`p-3 rounded-2xl border text-center transition flex flex-col items-center gap-1.5 ${
                      selectedMethod === 'cod'
                        ? 'bg-stone-800 text-white border-stone-900 font-bold'
                        : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <Banknote className="w-5 h-5" />
                    <span className="text-[11px]">{isHi ? 'नकद भुगतान' : 'Cash Handover'}</span>
                  </button>
                </div>
              </div>

              {/* METHOD DETAILS */}
              {selectedMethod === 'cod' ? (
                <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 text-xs space-y-2 text-stone-700">
                  <h4 className="font-bold text-stone-900 text-sm flex items-center gap-1.5">
                    <Banknote className="w-4 h-4 text-emerald-700" />
                    <span>{isHi ? 'कपड़ा सौंपते समय नकद भुगतान करें' : 'Pay Cash Directly on Fabric Handover / Delivery'}</span>
                  </h4>
                  <p className="leading-relaxed text-stone-600">
                    {isHi
                      ? `₹${amount} नकद सीधे ${tailorName} को देना होगा। नकद विकल्प चुनने से भुगतान प्राप्त माना नहीं जाएगा।`
                      : `Cash of ₹${amount} is due directly to ${tailorName} at fabric handover. Selecting cash does not confirm that payment was received.`}
                  </p>
                </div>
              ) : (
                <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-200 text-sm text-emerald-950 space-y-2">
                  <h4 className="font-bold">{isHi ? 'सुरक्षित ऑनलाइन भुगतान' : 'Verified checkout'}</h4>
                  <p className="text-xs leading-relaxed text-emerald-900">
                    {isHi
                      ? 'Razorpay सुरक्षित चेकआउट पर जारी रखें। अपना UPI PIN या OTP कभी किसी के साथ साझा न करें।'
                      : "Continue to Razorpay's secure checkout to choose an available payment method. SakhiSilai confirms payment directly with the provider; never share your UPI PIN or OTP."}
                  </p>
                </div>
              )}

              {paymentError && <p role="alert" aria-live="assertive" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{paymentError}</p>}

              {/* ACTION BUTTON */}
              <button
                type="button"
                onClick={handleConfirmPayment}
                disabled={isProcessing}
                className="w-full py-4 bg-[#D9534F] hover:bg-[#C93B37] disabled:opacity-50 text-white font-extrabold text-sm rounded-2xl shadow-xl transition active:scale-95 flex items-center justify-center gap-2"
              >
                {isProcessing ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    {isHi ? 'भुगतान जाँचा जा रहा है...' : 'Processing Payment Verification...'}
                  </span>
                ) : (
                  <>
                    <span>
                      {selectedMethod === 'cod'
                        ? (isHi ? 'सौंपते समय नकद भुगतान चुनें' : 'Confirm cash due at handover')
                        : (isHi ? `सुरक्षित भुगतान करें · ₹${currentPayableAmount}` : `Continue to secure checkout · ₹${currentPayableAmount}`)}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
