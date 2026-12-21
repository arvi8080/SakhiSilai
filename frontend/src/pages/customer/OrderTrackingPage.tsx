import React, { useEffect, useState } from 'react';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../context/LanguageContext';
import { ORDER_STATUS_LABELS, ORDER_STATUSES, type Order, type OrderStatus } from '../../types';
import { PaymentModal } from '../../components/PaymentModal';
import confetti from 'canvas-confetti';
import {
  Clock,
  CheckCircle,
  MapPin,
  Star,
  ArrowLeft,
  Sparkles,
  Lock
} from 'lucide-react';

interface OrderTrackingPageProps {
  orderId: string;
  setActiveTab: (tab: string) => void;
}

export const OrderTrackingPage: React.FC<OrderTrackingPageProps> = ({ orderId, setActiveTab }) => {
  const { orders, reviews, addReview, updateOrderStatus, updateOrderPayment, updateOrderPaymentMethod } = useData();
  const { t, lang } = useLanguage();

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [completionSaving, setCompletionSaving] = useState(false);
  const [completionError, setCompletionError] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  const order = orders.find(o => o.id === orderId);
  const existingReview = reviews.find(review => review.orderId === order?.id);
  const steps = ORDER_STATUSES.filter(
    (status): status is Exclude<OrderStatus, 'cancelled'> => status !== 'cancelled'
  );
  const contactUnlocked = order
    ? ['accepted', 'fabric_received', 'cutting_started', 'stitching', 'quality_check', 'ready', 'delivered', 'completed'].includes(order.status)
    : false;
  const currentStepIndex = order ? steps.findIndex(status => status === order.status) : -1;
  const paymentStatusLabels = {
    cash_pending: { en: 'Cash due at handover', hi: 'सौंपते समय नकद देना है' },
    cash_received: { en: 'Cash received by Sakhi', hi: 'सखी ने नकद प्राप्त किया' },
    online_pending: { en: 'Online payment pending', hi: 'ऑनलाइन भुगतान बाकी है' },
    online_processing: { en: 'Online payment being verified', hi: 'ऑनलाइन भुगतान की पुष्टि हो रही है' },
    advance_paid: { en: 'Advance paid; balance due at handover', hi: 'अग्रिम भुगतान हुआ; बाकी सौंपते समय देना है' },
    fully_paid: { en: 'Fully paid', hi: 'पूरा भुगतान हुआ' }
  };

  useEffect(() => {
    if (order?.status === 'completed') {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 }
      });
    }
  }, [order?.status]);

  const confirmCompletion = async () => {
    if (!order) return;
    setCompletionSaving(true);
    setCompletionError('');
    try {
      await updateOrderStatus(order.id, 'completed', 'Customer confirmed handover');
    } catch (error) {
      setCompletionError(error instanceof Error ? error.message : 'Order completion could not be confirmed.');
    } finally {
      setCompletionSaving(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || reviewSubmitting) return;
    setReviewSubmitting(true);
    setReviewError('');
    try {
      await addReview(order.id, rating, comment);
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : 'Review could not be saved.');
    } finally {
      setReviewSubmitting(false);
    }
  };

  if (!order) {
    return (
      <div role="status" className="mx-auto max-w-2xl rounded-2xl border border-stone-200 bg-white p-6 text-center text-stone-700">
        {lang === 'hi' ? 'यह ऑर्डर अभी उपलब्ध नहीं है।' : 'This order is not available yet.'}
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-8 animate-fade-in pb-16">
      <button
        onClick={() => setActiveTab('dashboard')}
        className="inline-flex items-center gap-1 text-xs font-bold text-stone-600 hover:text-stone-900 bg-white px-3 py-1.5 rounded-full border border-stone-200"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to My Dashboard</span>
      </button>

      {/* HEADER SUMMARY CARD */}
      <div className="bg-linear-to-r from-stone-900 via-stone-800 to-[#1B4D3E] text-white rounded-3xl p-6 sm:p-8 shadow-xl border border-stone-800 space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-[#D9534F] text-white text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase">
                {order.orderNumber}
              </span>
              <span className="text-amber-300 text-xs font-bold">
                {order.categoryName}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white mt-1">{order.designTitle}</h1>
            <p className="text-xs text-stone-300">Stitching by Sakhi: <strong>{order.tailorName}</strong> ({order.tailorVillage})</p>
          </div>

          <div className="bg-white/10 backdrop-blur-md p-3.5 rounded-2xl border border-white/15 text-right flex flex-col items-end gap-1 w-full sm:w-auto">
            <span className="text-[10px] text-stone-300 block font-bold uppercase">Order total</span>
            <span className="font-extrabold text-xl text-amber-400">Total: ₹{order.price}</span>
            <span className="max-w-56 text-left text-[10px] text-stone-300">{t('bookingPaymentNote')}</span>
            <span role="status" className="max-w-56 text-left text-[10px] font-bold text-emerald-200">
              {lang === 'hi' ? paymentStatusLabels[order.paymentStatus].hi : paymentStatusLabels[order.paymentStatus].en}
            </span>
            {order.paymentStatus === 'advance_paid' && (
              <span className="max-w-56 text-left text-[10px] text-stone-200">
                ₹{Math.max(order.price - order.advancePaid, 0)} balance due at handover
              </span>
            )}
            {['cash_pending', 'online_pending'].includes(order.paymentStatus) && order.status !== 'cancelled' && (
              <button
                type="button"
                onClick={() => setPaymentModalOpen(true)}
                className="mt-2 rounded-lg bg-white px-3 py-2 text-xs font-extrabold text-stone-900"
              >
                Choose payment method
              </button>
            )}
          </div>
        </div>
      </div>


      {/* VISUAL TIMELINE TRACKER */}
      <div className="bg-white rounded-3xl border border-stone-200 shadow-md p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between border-b border-stone-100 pb-4">
          <h3 className="font-extrabold text-lg text-stone-900 flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#D9534F]" />
            <span>{t('orderTrackerTitle')}</span>
          </h3>
          <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
            {lang === 'hi' ? 'वर्तमान स्थिति:' : 'Current status:'}{' '}
            {lang === 'hi' ? ORDER_STATUS_LABELS[order.status].hi : ORDER_STATUS_LABELS[order.status].en}
          </span>
        </div>

        {/* STEPPER PROGRESS */}
        <div className="relative pl-6 sm:pl-8 space-y-6 border-l-2 border-stone-200">
          {steps.map((status, idx) => {
            const isDone = idx <= currentStepIndex;
            const isCurrent = idx === currentStepIndex;
            const labels = ORDER_STATUS_LABELS[status];

            return (
              <div key={status} className="relative flex items-start gap-4">
                {/* Step Circle Indicator */}
                <div
                  className={`absolute -left-[31px] sm:-left-[39px] w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                    isCurrent
                      ? 'bg-[#D9534F] text-white ring-4 ring-red-100 scale-110 shadow'
                      : isDone
                      ? 'bg-emerald-600 text-white'
                      : 'bg-stone-200 text-stone-500'
                  }`}
                >
                  {isDone ? <CheckCircle className="w-4 h-4" /> : idx + 1}
                </div>

                <div className="flex-1 bg-stone-50 p-3.5 rounded-2xl border border-stone-100">
                  <div className="flex items-center justify-between">
                    <h4 className={`font-bold text-xs sm:text-sm ${isDone ? 'text-stone-900' : 'text-stone-400'}`}>
                      {lang === 'hi' ? labels.hi : labels.en}
                    </h4>
                    {isCurrent && (
                      <span className="bg-amber-100 text-amber-800 text-[9px] font-bold px-2 py-0.5 rounded uppercase animate-pulse">
                        In Progress Now
                      </span>
                    )}
                  </div>

                  {/* History Timestamp note if matched */}
                  {order.statusHistory.find(h => h.status === status) && (
                    <span className="text-[10px] text-stone-400 mt-1 block">
                      {lang === 'hi' ? 'अपडेट:' : 'Updated:'} {new Date(order.statusHistory.find(h => h.status === status)!.timestamp).toLocaleString()}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {order.status === 'delivered' && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <p className="text-sm text-emerald-950">
            {lang === 'hi'
              ? 'कपड़े मिलने के बाद ऑर्डर पूरा होने की पुष्टि करें। नकद भुगतान की पुष्टि सखी अलग से करेगी।'
              : 'After you receive the clothes, confirm that the order is complete. Cash receipt is confirmed separately by the Sakhi.'}
          </p>
          {completionError && <p role="alert" className="mt-3 text-sm text-red-800">{completionError}</p>}
          <button
            type="button"
            disabled={completionSaving}
            onClick={() => void confirmCompletion()}
            className="mt-4 min-h-11 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
          >
            {completionSaving
              ? (lang === 'hi' ? 'सहेज रहे हैं…' : 'Saving…')
              : (lang === 'hi' ? 'ऑर्डर पूरा होने की पुष्टि करें' : 'Confirm order complete')}
          </button>
        </div>
      )}

      <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
        <h3 className="font-extrabold text-stone-900">{t('bookingRequiredDate')}: {order.requiredDate}</h3>
      </div>

      {/* FABRIC HANDOVER & PRIVACY CONTACT DETAILS CARD */}
      <div className="bg-white rounded-3xl border border-stone-200 shadow-md p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-base text-stone-900 flex items-center gap-2">
            <MapPin className="w-5 h-5 text-emerald-700" />
            <span>Fabric Handover & Contact Information</span>
          </h3>

          {!contactUnlocked ? (
            <span className="bg-amber-100 text-amber-900 text-[10px] font-extrabold px-3 py-1 rounded-full uppercase flex items-center gap-1">
              <Lock className="w-3 h-3 text-amber-700" />
              <span>Sakhi reviewing request</span>
            </span>
          ) : (
            <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-3 py-1 rounded-full uppercase flex items-center gap-1">
              <CheckCircle className="w-3 h-3 text-emerald-600" />
              <span>🔓 Details Unlocked</span>
            </span>
          )}
        </div>

        {!contactUnlocked ? (
          /* Contact details remain hidden until the Sakhi accepts. */
          <div className="bg-amber-50/80 p-5 rounded-2xl border border-amber-200 text-xs space-y-3 text-amber-950">
            <div className="flex items-center gap-2 font-black text-amber-900 text-sm">
              <Lock className="w-4 h-4 text-amber-600" />
              <span>Contact and location details are private</span>
            </div>
            <p className="font-medium text-amber-900 leading-relaxed">
              The Sakhi's contact details are shared only after she accepts your order.
            </p>
            <div className="bg-white p-3 rounded-xl border border-amber-200 font-bold space-y-1 text-stone-700">
              <p><strong>Sakhi:</strong> {order.tailorName}</p>
              <p><strong>Village:</strong> {order.tailorVillage}</p>
            </div>
            <div className="inline-flex items-center gap-2 bg-stone-200 text-stone-600 font-bold text-xs px-4 py-2.5 rounded-xl cursor-not-allowed">
              <Lock className="w-4 h-4" />
              <span>Contact details are shared after Sakhi acceptance</span>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
              <p className="font-bold text-emerald-900">Sakhi contact details</p>
              {order.sakhiPhone && <p>Phone: <a href={`tel:${order.sakhiPhone}`} className="underline">{order.sakhiPhone}</a></p>}
              {order.sakhiAddress && <p>Address: {order.sakhiAddress}</p>}
              {!order.sakhiPhone && !order.sakhiAddress && <p>Contact details are not available for this order.</p>}
            </div>
          </div>
        )}
      </div>

      {/* REVIEW FORM IF COMPLETED */}
      {order.status === 'completed' && (
        <div className="bg-white rounded-3xl border border-amber-200 shadow-lg p-6 space-y-4 bg-gradient-to-br from-white to-amber-50/40">
          <div className="flex items-center gap-2 text-amber-600">
            <Sparkles className="w-5 h-5 fill-amber-400" />
            <h3 className="font-bold text-lg text-stone-900">Rate & Review Your Sakhi</h3>
          </div>

          {existingReview ? (
            <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-200 text-xs text-emerald-900 font-semibold">
              Thank you! Your rating ({existingReview.rating} Stars) has been published on {order.tailorName}'s profile.
            </div>
          ) : (
            <form onSubmit={handleReviewSubmit} className="space-y-4">
              {reviewError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{reviewError}</p>}
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">Star Rating</label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map(s => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setRating(s)}
                      className="p-1 text-amber-400 hover:scale-110 transition"
                    >
                      <Star className={`w-6 h-6 ${s <= rating ? 'fill-amber-400' : 'text-stone-300'}`} />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="reviewComment" className="block text-xs font-bold text-stone-700 mb-1">Your Review Comment</label>
                <textarea
                  id="reviewComment"
                  name="reviewComment"
                  rows={3}
                  placeholder="How was the fitting, stitching quality, and timing?"
                  value={comment}
                  onChange={e => setComment(e.target.value)}
                  className="w-full bg-white border border-stone-300 rounded-xl p-3 text-xs font-medium focus:ring-2 focus:ring-[#D9534F] focus:outline-none"
                  required
                ></textarea>
              </div>

              <button
                type="submit"
                disabled={reviewSubmitting}
                className="px-6 py-2.5 bg-[#D9534F] hover:bg-[#C93B37] disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow"
              >
                {reviewSubmitting ? 'Submitting…' : 'Submit Review'}
              </button>
            </form>
          )}
        </div>
      )}

      <PaymentModal
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        orderId={order.id}
        orderNumber={order.orderNumber}
        amount={order.price}
        tailorName={order.tailorName}
        initialMethod={order.paymentMethod}
        onCashPaymentSelected={() => updateOrderPaymentMethod(order.id, 'cod')}
        onPaymentSuccess={(result: {
          order?: { paymentStatus?: Order['paymentStatus']; advancePaid?: number };
        }) => {
          if (result.order?.paymentStatus) {
            updateOrderPayment(order.id, result.order.paymentStatus, result.order.advancePaid ?? 0);
          }
        }}
      />
    </div>
  );
};

