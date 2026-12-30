import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Loader2, MapPin, Minus, Plus, Ruler, Scissors } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../context/LanguageContext';
import { fetchOrderQuoteApi, fetchSakhiServicesApi, type OrderPriceQuote, type OrderableService } from '../../services/api';
import type { OrderPlacementInput, TailorProfile } from '../../types';

interface CreateOrderPageProps {
  tailorId: string;
  preSelectedDesignId?: string;
  initialPincode?: string;
  setActiveTab: (tab: string, details?: { categoryId?: string; pincode?: string }) => void;
  onOrderCreated: (orderId: string) => void;
}

const tomorrow = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
};

const CreateOrderForm: React.FC<CreateOrderPageProps & { sakhi: TailorProfile }> = ({
  tailorId,
  preSelectedDesignId,
  initialPincode,
  setActiveTab,
  onOrderCreated,
  sakhi
}) => {
  const { designs, measurements, createOrder, selectedVillage, selectedDistrict, selectedState } = useData();
  const { currentUser } = useAuth();
  const { t, lang } = useLanguage();
  const availableDesigns = useMemo(
    () => designs.filter(design => design.tailorId === sakhi.id && design.isAvailable),
    [designs, sakhi.id]
  );
  const [designId, setDesignId] = useState(preSelectedDesignId || availableDesigns[0]?.id || '');
  const [services, setServices] = useState<OrderableService[]>([]);
  const [serviceId, setServiceId] = useState('');
  const [servicesLoading, setServicesLoading] = useState(true);
  const [servicesUnavailable, setServicesUnavailable] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [quantityDraft, setQuantityDraft] = useState('1');
  const [pincode, setPincode] = useState(initialPincode || '');
  const [address, setAddress] = useState('');
  const [requiredDate, setRequiredDate] = useState(tomorrow);
  const [notes, setNotes] = useState('');
  const [measurementId, setMeasurementId] = useState('');
  const [manualMeasurements, setManualMeasurements] = useState({ chest: '', waist: '', hip: '', length: '' });
  const [quote, setQuote] = useState<OrderPriceQuote | null>(null);
  const [quoteFailed, setQuoteFailed] = useState(false);
  const [quoteErrorMessage, setQuoteErrorMessage] = useState('');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteRetry, setQuoteRetry] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitFailed, setSubmitFailed] = useState(false);
  const [submitErrorMessage, setSubmitErrorMessage] = useState('');
  const requestId = useRef(0);
  const idempotencyKey = useRef(crypto.randomUUID());
  const selectedDesign = availableDesigns.find(design => design.id === designId);
  const compatibleServices = selectedDesign
    ? services.filter(service => selectedDesign.serviceId
      ? service.id === selectedDesign.serviceId
      : service.category.toLowerCase() === selectedDesign.categoryId.toLowerCase())
    : services;
  const selectedService = services.find(service => service.id === serviceId);

  useEffect(() => {
    let active = true;
    fetchSakhiServicesApi(tailorId)
      .then(items => {
        if (!active) return;
        setServices(items);
      })
      .catch(() => {
        if (active) setServicesUnavailable(true);
      })
      .finally(() => {
        if (active) setServicesLoading(false);
      });
    return () => { active = false; };
  }, [tailorId]);

  useEffect(() => {
    const design = availableDesigns.find(item => item.id === designId);
    const compatible = design
      ? services.filter(service => design.serviceId
        ? service.id === design.serviceId
        : service.category.toLowerCase() === design.categoryId.toLowerCase())
      : services;
    const recommended = design
      ? compatible[0]?.id
      : services[0]?.id;
    setServiceId(current => compatible.some(service => service.id === current) ? current : recommended || '');
  }, [availableDesigns, designId, services]);

  useEffect(() => {
    const activeDesign = availableDesigns.find(item => item.id === designId);
    if (servicesLoading || !/^\d{6}$/.test(pincode) || (!serviceId && !activeDesign)) {
      setQuote(null);
      setQuoteLoading(false);
      setQuoteFailed(false);
      setQuoteErrorMessage('');
      return;
    }

    const controller = new AbortController();
    const currentRequestId = ++requestId.current;
    setQuote(null);
    setQuoteLoading(true);
    setQuoteFailed(false);
    setQuoteErrorMessage('');
    const timer = window.setTimeout(() => {
      fetchOrderQuoteApi({
        sakhiId: sakhi.id,
        pincode,
        quantity,
        ...(serviceId ? { serviceId } : activeDesign?.serviceId ? { serviceId: activeDesign.serviceId } : {}),
        ...(activeDesign ? { designId: activeDesign.id } : {}),
        signal: controller.signal
      }).then(value => {
        if (!controller.signal.aborted && requestId.current === currentRequestId) setQuote(value);
      }).catch(error => {
        if (!controller.signal.aborted && requestId.current === currentRequestId) {
          setQuoteFailed(true);
          setQuoteErrorMessage(error instanceof Error ? error.message : '');
        }
      }).finally(() => {
        if (!controller.signal.aborted && requestId.current === currentRequestId) setQuoteLoading(false);
      });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [availableDesigns, designId, pincode, quantity, sakhi.id, serviceId, servicesLoading, quoteRetry]);

  const placeOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || !quote || quote.quantity !== quantity || !/^\d{6}$/.test(pincode) || address.trim().length < 5) return;
    setSubmitting(true);
    setSubmitFailed(false);
    const savedMeasurement = measurements.find(item => item.id === measurementId);
    const measurementValues = savedMeasurement
      ? Object.fromEntries(Object.entries(savedMeasurement).filter(([key]) => !['id', 'userId'].includes(key)))
      : Object.fromEntries(Object.entries(manualMeasurements).filter(([, value]) => value.trim()).map(([key, value]) => [key, Number(value)]));
    const payload: OrderPlacementInput = {
      ...(serviceId ? { serviceId } : {}),
      sakhiId: sakhi.id,
      deliveryPincode: pincode,
      deliveryAddress: address.trim(),
      items: [{
        quantity,
        ...(selectedDesign ? { designId: selectedDesign.id, title: selectedDesign.title } : { title: selectedService?.nameEn })
      }],
      measurements: { ...measurementValues },
      fabricProvidedBy: 'customer',
      deadline: new Date(`${requiredDate}T23:59:59.999Z`).toISOString(),
      ...(notes.trim() ? { notes: notes.trim() } : {})
    };

    try {
      const order = await createOrder({
        ...payload,
        customerId: currentUser.id,
        customerName: currentUser.name,
        customerPhone: currentUser.phone,
        customerVillage: selectedVillage,
        customerDistrict: selectedDistrict,
        customerState: selectedState,
        tailorId: sakhi.id,
        tailorName: sakhi.name,
        tailorVillage: sakhi.village,
        tailorPhone: '',
        categoryId: selectedService?.category || selectedDesign?.categoryId || 'custom',
        categoryName: selectedService?.nameEn || selectedDesign?.categoryName || 'Stitching',
        designTitle: selectedDesign?.title || selectedService?.nameEn || 'Stitching',
        designImage: selectedDesign?.image,
        price: quote.total,
        advancePaid: 0,
        paymentMethod: 'cod',
        paymentStatus: 'cash_pending',
        handoverMethod: 'customer_drop',
        hasDeliveryAvailable: false,
        specialInstructions: notes.trim(),
        requiredDate
      }, idempotencyKey.current);
      onOrderCreated(order.id);
    } catch (error) {
      setSubmitFailed(true);
      setSubmitErrorMessage(error instanceof Error ? error.message : '');
    } finally {
      setSubmitting(false);
    }
  };

  const backToSakhiList = () => setActiveTab('find_tailors', {
    ...(selectedService?.id
      ? { categoryId: selectedService.id }
      : selectedDesign ? { categoryId: selectedDesign.serviceId || selectedDesign.categoryId } : {}),
    ...(pincode ? { pincode } : {})
  });

  return (
    <main className="mx-auto max-w-2xl px-4 pb-12">
      <button type="button" onClick={backToSakhiList} className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-stone-700 hover:bg-stone-100">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" /> {t('bookingBackToSakhis')}
      </button>
      <form onSubmit={placeOrder} className="space-y-5 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-7">
        <header className="border-b border-stone-100 pb-4">
          <h1 className="text-2xl font-black text-stone-900">{t('bookingTitle')} {sakhi.name.split(/\s+/)[0]}</h1>
          <p className="mt-1 flex items-center gap-1 text-sm text-stone-600">
            <MapPin aria-hidden="true" className="h-4 w-4" /> {sakhi.village}
          </p>
        </header>

        <section aria-labelledby="booking-service-heading" className="space-y-3">
          <h2 id="booking-service-heading" className="flex items-center gap-2 text-lg font-extrabold">
            <Scissors aria-hidden="true" className="h-5 w-5" /> {t('bookingService')}
          </h2>
          {availableDesigns.length > 0 && (
            <div>
              <label htmlFor="booking-design" className="mb-1 block text-sm font-semibold">{t('bookingDesign')}</label>
              <select id="booking-design" value={designId} onChange={event => {
                setDesignId(event.target.value);
                setServiceId('');
              }} className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3 text-base">
                {availableDesigns.map(item => <option key={item.id} value={item.id}>{lang === 'hi' ? item.titleHi || item.title : item.title}</option>)}
              </select>
            </div>
          )}
          {compatibleServices.length > 0 && (
            <div>
              <label htmlFor="booking-service" className="mb-1 block text-sm font-semibold">{t('bookingStitchingService')}</label>
              <select id="booking-service" value={serviceId} onChange={event => setServiceId(event.target.value)} className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3 text-base">
                {compatibleServices.map(service => <option key={service.id} value={service.id}>{lang === 'hi' ? service.nameHi : service.nameEn}</option>)}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="booking-quantity" className="mb-1 block text-sm font-semibold">{t('bookingQuantity')}</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={lang === 'hi' ? 'संख्या घटाएं' : 'Decrease quantity'}
                disabled={quantity <= 1}
                onClick={() => {
                  const next = Math.max(1, quantity - 1);
                  setQuantity(next);
                  setQuantityDraft(String(next));
                }}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-300 bg-stone-50 text-stone-800 hover:bg-stone-100 disabled:opacity-40"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                id="booking-quantity"
                type="number"
                inputMode="numeric"
                min={1}
                max={100}
                step={1}
                value={quantityDraft}
                onChange={event => {
                  const raw = event.target.value;
                  setQuantityDraft(raw);
                  const next = Number(raw);
                  if (raw !== '' && Number.isInteger(next) && next >= 1 && next <= 100) {
                    setQuantity(next);
                  }
                }}
                onBlur={() => {
                  const parsed = Number(quantityDraft);
                  const clamped = Number.isFinite(parsed) && parsed >= 1
                    ? Math.min(100, Math.round(parsed))
                    : 1;
                  setQuantity(clamped);
                  setQuantityDraft(String(clamped));
                }}
                className="min-h-12 w-full rounded-xl border border-stone-300 px-3 text-center text-base font-bold"
              />
              <button
                type="button"
                aria-label={lang === 'hi' ? 'संख्या बढ़ाएं' : 'Increase quantity'}
                disabled={quantity >= 100}
                onClick={() => {
                  const next = Math.min(100, quantity + 1);
                  setQuantity(next);
                  setQuantityDraft(String(next));
                }}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-300 bg-stone-50 text-stone-800 hover:bg-stone-100 disabled:opacity-40"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          {servicesLoading || quoteLoading ? (
            <div role="status" aria-live="polite" className="space-y-2 rounded-xl bg-stone-100 p-4">
              <span className="sr-only">{t('bookingLoadingPrice')}</span>
              <div className="h-4 w-2/3 animate-pulse rounded bg-stone-200" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-stone-200" />
            </div>
          ) : quote ? (
            <dl className="grid grid-cols-2 gap-2 rounded-xl bg-emerald-50 p-4 text-sm">
              <dt>{t('bookingPricePerItem')}</dt><dd className="text-right font-bold">₹{quote.unitPrice}</dd>
              <dt>{t('bookingQuantity')}</dt><dd className="text-right font-bold">{quote.quantity}</dd>
              {quote.deliveryFee !== null && <><dt>{t('bookingDeliveryFee')}</dt><dd className="text-right font-bold">₹{quote.deliveryFee}</dd></>}
              <dt>{t('bookingEstimatedDays')}</dt><dd className="text-right font-bold">{quote.estimatedDays} {t('days')}</dd>
              <dt className="font-extrabold">{t('bookingTotal')}</dt><dd className="text-right text-lg font-black">₹{quote.total}</dd>
            </dl>
          ) : quoteFailed ? (
            <div role="alert" aria-live="polite" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
              <span>{t('bookingQuoteFailed')}{quoteErrorMessage ? `: ${quoteErrorMessage}` : ''}</span>
              <button type="button" onClick={() => setQuoteRetry(value => value + 1)} className="min-h-11 rounded-lg bg-white px-4 font-bold">{t('bookingRetry')}</button>
            </div>
          ) : servicesUnavailable && !selectedDesign ? (
            <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t('bookingServicesUnavailable')}</p>
          ) : (
            <p className="rounded-xl bg-stone-50 p-3 text-sm text-stone-700">{t('bookingEnterPincode')}</p>
          )}
          {selectedDesign && (
            <p className="text-xs text-stone-600">{t('bookingDesignPriceRule')}</p>
          )}
        </section>

        <section aria-labelledby="booking-measurements-heading" className="space-y-3 border-t border-stone-100 pt-4">
          <h2 id="booking-measurements-heading" className="flex items-center gap-2 text-lg font-extrabold"><Ruler aria-hidden="true" className="h-5 w-5" />{t('bookingMeasurements')}</h2>
          {measurements.length > 0 && (
            <div>
              <label htmlFor="booking-saved-measurements" className="mb-1 block text-sm font-semibold">{t('bookingSavedMeasurements')}</label>
              <select id="booking-saved-measurements" value={measurementId} onChange={event => setMeasurementId(event.target.value)} className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3 text-base">
                <option value="">{t('bookingEnterMeasurements')}</option>
                {measurements.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </div>
          )}
          {!measurementId && (
            <div className="grid grid-cols-2 gap-3">
              {([
                ['chest', 'bookingMeasureChest'],
                ['waist', 'bookingMeasureWaist'],
                ['hip', 'bookingMeasureHip'],
                ['length', 'bookingMeasureLength']
              ] as const).map(([field, labelKey]) => (
                <div key={field}>
                  <label htmlFor={`measurement-${field}`} className="mb-1 block text-sm font-semibold">{t(labelKey)}</label>
                  <input id={`measurement-${field}`} inputMode="decimal" type="number" min="0" step="0.1" value={manualMeasurements[field]} onChange={event => setManualMeasurements(current => ({ ...current, [field]: event.target.value }))} className="min-h-12 w-full rounded-xl border border-stone-300 px-3 text-base" />
                </div>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="booking-fabric-heading" className="space-y-2 border-t border-stone-100 pt-4">
          <h2 id="booking-fabric-heading" className="text-lg font-extrabold">{t('bookingFabric')}</h2>
          <p className="rounded-xl bg-stone-50 p-3 text-sm text-stone-700">{t('bookingCustomerProvidesFabric')}</p>
        </section>

        <section aria-labelledby="booking-address-heading" className="space-y-3 border-t border-stone-100 pt-4">
          <h2 id="booking-address-heading" className="text-lg font-extrabold">{t('bookingDeliveryAddress')}</h2>
          <div>
            <label htmlFor="booking-pincode" className="mb-1 block text-sm font-semibold">{t('bookingPincode')}</label>
            <input id="booking-pincode" inputMode="numeric" autoComplete="postal-code" maxLength={6} pattern="[0-9]{6}" value={pincode} onChange={event => setPincode(event.target.value.replace(/\D/g, '').slice(0, 6))} className="min-h-12 w-full rounded-xl border border-stone-300 px-3 text-base" required />
          </div>
          <div>
            <label htmlFor="booking-address" className="mb-1 block text-sm font-semibold">{t('bookingAddress')}</label>
            <textarea id="booking-address" value={address} onChange={event => setAddress(event.target.value)} minLength={5} maxLength={500} rows={3} className="w-full rounded-xl border border-stone-300 p-3 text-base" required />
          </div>
        </section>

        <section aria-labelledby="booking-date-heading" className="space-y-3 border-t border-stone-100 pt-4">
          <h2 id="booking-date-heading" className="text-lg font-extrabold">{t('bookingRequiredDate')}</h2>
          <input aria-label={t('bookingRequiredDate')} type="date" min={tomorrow()} value={requiredDate} onChange={event => setRequiredDate(event.target.value)} className="min-h-12 w-full rounded-xl border border-stone-300 px-3 text-base" required />
        </section>

        <section aria-labelledby="booking-notes-heading" className="space-y-2 border-t border-stone-100 pt-4">
          <h2 id="booking-notes-heading" className="text-lg font-extrabold">{t('bookingNotes')}</h2>
          <textarea value={notes} onChange={event => setNotes(event.target.value)} maxLength={2000} rows={3} className="w-full rounded-xl border border-stone-300 p-3 text-base" />
          <p className="text-sm text-stone-600">{t('bookingPaymentNote')}</p>
        </section>

        {submitFailed && (
          <p role="alert" aria-live="polite" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">
            {t('bookingOrderFailed')}{submitErrorMessage ? `: ${submitErrorMessage}` : ''}
          </p>
        )}
        {(!quote || !/^\d{6}$/.test(pincode) || address.trim().length < 5 || requiredDate < tomorrow()) && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
            {lang === 'hi'
              ? 'ऑर्डर पूरा करने के लिए: 6 अंकों का पिनकोड, सही कोटेशन मूल्य, कम से कम 5 अक्षरों का पूरा पता, और आगे की तारीख चुनें।'
              : 'To place your order: enter a valid 6-digit pincode, wait for the price quote, add a full address (min 5 characters), and pick a future date.'}
          </p>
        )}
        <button type="submit" disabled={submitting || !quote || quote.quantity !== quantity || !/^\d{6}$/.test(pincode) || address.trim().length < 5 || requiredDate < tomorrow()} className="flex min-h-14 w-full items-center justify-between rounded-2xl bg-[#D9534F] px-5 text-base font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-50">
          <span>{submitting ? t('bookingSubmitting') : t('placeOrderBtn')}</span>
          <span className="flex items-center gap-2">₹{quote?.total ?? '—'}{submitting ? <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" /> : <ArrowRight aria-hidden="true" className="h-5 w-5" />}</span>
        </button>
      </form>
    </main>
  );
};

export const CreateOrderPage: React.FC<CreateOrderPageProps> = props => {
  const { tailors, tailorsLoading } = useData();
  const sakhi = tailors.find(item => item.id === props.tailorId);
  const { t, lang } = useLanguage();
  if (!sakhi && tailorsLoading) {
    return (
      <div role="status" className="mx-auto max-w-xl rounded-2xl border border-stone-200 bg-white p-8 text-center font-bold text-stone-600">
        {lang === 'hi' ? 'सखी की जानकारी लोड हो रही है...' : 'Loading Sakhi details...'}
      </div>
    );
  }
  if (!sakhi) {
    return <div role="alert" className="mx-auto max-w-xl rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center">
      <p className="font-bold text-stone-900">{t('bookingSakhiUnavailable')}</p>
      <button type="button" onClick={() => props.setActiveTab('find_tailors')} className="mt-4 min-h-11 rounded-xl bg-[#1B4D3E] px-5 py-3 font-bold text-white">{t('bookingBackToSakhis')}</button>
    </div>;
  }
  return <CreateOrderForm {...props} sakhi={sakhi} />;
};
