import React, { useEffect, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import type { FabricHandoverMethod, Order, OrderPlacementInput, TailorProfile } from '../../types';
import { PaymentModal } from '../../components/PaymentModal';
import { imageSource } from '../../utils/imageSource';
import { fetchSakhiServicesApi, fetchOrderQuoteApi, type OrderableService, type OrderPriceQuote } from '../../services/api';
import {
  Scissors,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Truck,
  UserCheck,
  Ruler,
  ArrowRight,
  ArrowLeft,
  Calendar,
  Clock,
  Loader2
} from 'lucide-react';

interface CreateOrderPageProps {
  tailorId: string;
  preSelectedDesignId?: string;
  setActiveTab: (tab: string) => void;
  onOrderCreated: (orderId: string) => void;
}

export const CreateOrderPage: React.FC<CreateOrderPageProps> = props => {
  const { tailors } = useData();
  const tailor = tailors.find(item => item.id === props.tailorId);
  if (!tailor) {
    return (
      <div role="alert" className="mx-auto max-w-xl rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center">
        <p className="font-bold text-stone-900">Tailor profile unavailable. Please return to the tailor list and select an available profile.</p>
        <button
          type="button"
          onClick={() => props.setActiveTab('find_tailors')}
          className="mt-4 rounded-xl bg-[#1B4D3E] px-5 py-3 font-bold text-white"
        >
          Return to tailor list
        </button>
      </div>
    );
  }
  return <CreateOrderForm {...props} tailor={tailor} />;
};

interface CreateOrderFormProps extends CreateOrderPageProps {
  tailor: TailorProfile;
}

const CreateOrderForm: React.FC<CreateOrderFormProps> = ({
  tailor,
  preSelectedDesignId,
  setActiveTab,
  onOrderCreated
}) => {
  const { designs, measurements, createOrder, updateOrderPayment, selectedVillage, selectedDistrict, selectedState } = useData();
  const { currentUser } = useAuth();
  const { t, lang } = useLanguage();

  const selectedDesign = preSelectedDesignId
    ? designs.find(d => d.id === preSelectedDesignId && d.tailorId === tailor.id)
    : designs.find(d => d.tailorId === tailor.id);

  // Form State
  const [selectedDesignId, setSelectedDesignId] = useState<string>(selectedDesign?.id || '');
  const [orderableServices, setOrderableServices] = useState<OrderableService[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [serviceCatalogError, setServiceCatalogError] = useState('');
  const [deliveryPincode, setDeliveryPincode] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [serviceError, setServiceError] = useState('');
  const [orderQuote, setOrderQuote] = useState<OrderPriceQuote | null>(null);
  const [isLoadingServices, setIsLoadingServices] = useState(true);
  const [isLoadingQuote, setIsLoadingQuote] = useState(false);
  const [handoverMethod, setHandoverMethod] = useState<FabricHandoverMethod>('customer_drop');
  const [measurementType, setMeasurementType] = useState<'saved' | 'manual' | 'drop'>('drop');
  const [selectedMeasurementId, setSelectedMeasurementId] = useState<string>(measurements[0]?.id || '');
  const [specialNotes, setSpecialNotes] = useState<string>('');
  const [requiredDate, setRequiredDate] = useState<string>(() =>
    new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  );
  const [appointmentDate, setAppointmentDate] = useState<string>(() =>
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  );
  const [appointmentTimeSlot, setAppointmentTimeSlot] = useState<string>('Morning (10:00 AM - 01:00 PM)');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'upi' | 'partial_advance'>('cod');
  const [createdOrderData, setCreatedOrderData] = useState<Order | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const orderIdempotencyKey = useRef(crypto.randomUUID());

  const activeDesign = designs.find(d => d.id === selectedDesignId) || selectedDesign;
  const price = orderQuote?.totalAmount ?? null;
  const selectedService = orderableServices.find(service => service.id === selectedServiceId);
  const compatibleServices = activeDesign
    ? orderableServices.filter(service => activeDesign.serviceId
      ? service.id === activeDesign.serviceId
      : service.category.toLowerCase() === activeDesign.categoryId.toLowerCase())
    : orderableServices;
  const isDesignPricingSelection = selectedServiceId.startsWith('design:');
  const isSameVillage = tailor.village.toLowerCase() === selectedVillage.toLowerCase();

  // Delivery Availability simulation: Available if delivery runner active in district
  const isDeliveryAvailable = selectedDistrict === 'Lucknow';

  useEffect(() => {
    let active = true;
    fetchSakhiServicesApi(tailor.id)
      .then(services => {
        if (!active) return;
        setOrderableServices(services);
      })
      .catch(error => {
        if (active) setServiceCatalogError(error instanceof Error ? error.message : 'Could not load available stitching services');
      })
      .finally(() => {
        if (active) setIsLoadingServices(false);
      });
    return () => { active = false; };
  }, [tailor.id]);

  useEffect(() => {
    if (isLoadingServices || serviceCatalogError) return;
    const categoryMatch = activeDesign
      ? compatibleServices[0]
      : undefined;
    const designOption = activeDesign && !categoryMatch
      ? `design:${activeDesign.id}`
      : '';
    const recommended = categoryMatch?.id || designOption || orderableServices[0]?.id || '';
    setSelectedServiceId(current => {
      if (current.startsWith('design:') && designOption) return designOption;
      if (current && orderableServices.some(service => service.id === current)) return current;
      return recommended;
    });
  }, [isLoadingServices, serviceCatalogError, orderableServices, activeDesign?.categoryId, activeDesign?.id, activeDesign?.serviceId]);

  useEffect(() => {
    if (!selectedServiceId || !/^\d{6}$/.test(deliveryPincode)) {
      setOrderQuote(null);
      setIsLoadingQuote(false);
      setServiceError('');
      return;
    }

    let active = true;
    setOrderQuote(null);
    setIsLoadingQuote(true);
    setServiceError('');
    const designId = activeDesign?.tailorId === tailor.id ? activeDesign.id : undefined;
    fetchOrderQuoteApi({
      sakhiId: tailor.id,
      deliveryPincode,
      ...(isDesignPricingSelection ? {} : { serviceId: selectedServiceId }),
      ...(designId ? { designId } : {})
    })
      .then(quote => {
        if (!active) return;
        if (quote.sakhiId !== tailor.id) {
          throw new Error('The price quote does not belong to the selected tailor.');
        }
        setOrderQuote(quote);
      })
      .catch(error => {
        if (active) setServiceError(error instanceof Error ? error.message : 'Price unavailable for this selection');
      })
      .finally(() => {
        if (active) setIsLoadingQuote(false);
      });
    return () => { active = false; };
  }, [selectedServiceId, deliveryPincode, tailor.id, activeDesign?.id, activeDesign?.tailorId, isDesignPricingSelection]);

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!orderQuote || (!selectedService && !isDesignPricingSelection) || !/^\d{6}$/.test(deliveryPincode) || deliveryAddress.trim().length < 5) {
      setSubmitError('Price unavailable. Select a valid service or design, enter a valid six-digit pincode, and provide a delivery address.');
      return;
    }
    const quotedPrice = orderQuote.totalAmount;
    setIsSubmitting(true);
    setSubmitError('');

    try {
      let measurementData: Record<string, unknown> = { method: 'fabric-drop' };
      if (measurementType === 'saved') {
        const foundM = measurements.find(m => m.id === selectedMeasurementId);
        if (!foundM) throw new Error('Select a saved measurement profile or choose fabric drop.');
        const profileMeasurements = Object.fromEntries(
          Object.entries(foundM).filter(([key]) => key !== 'id' && key !== 'userId')
        );
        measurementData = { method: 'saved-profile', ...profileMeasurements };
      }

      const placement: OrderPlacementInput = {
        ...(selectedService ? { serviceId: selectedService.id } : {}),
        sakhiId: tailor.id,
        deliveryPincode,
        deliveryAddress: deliveryAddress.trim(),
        items: [{
          quantity: 1,
          ...(activeDesign
            ? { designId: activeDesign.id, title: activeDesign.title }
            : { title: selectedService?.nameEn || 'Custom stitching' })
        }],
        measurements: measurementData,
        fabricProvidedBy: 'customer',
        deadline: new Date(`${requiredDate}T23:59:59.999Z`).toISOString(),
        notes: [
          specialNotes.trim(),
          `Handover method: ${handoverMethod}`,
          `Requested appointment: ${appointmentDate}, ${appointmentTimeSlot}`
        ].filter(Boolean).join('\n')
      };

      const created = await createOrder({
      ...placement,
      customerId: currentUser.id,
      customerName: currentUser.name,
      customerPhone: currentUser.phone,
      customerVillage: selectedVillage,
      customerDistrict: selectedDistrict,
      customerState: selectedState,
      tailorId: tailor.id,
      tailorName: tailor.name,
      tailorVillage: tailor.village,
      tailorPhone: tailor.phone,
      categoryId: selectedService?.category || activeDesign?.categoryId || 'custom',
      categoryName: selectedService?.nameEn || activeDesign?.categoryName || 'Design-specific stitching',
      designTitle: activeDesign ? activeDesign.title : selectedService?.nameEn || 'Custom Stitching',
      designImage: activeDesign?.image,
      price: quotedPrice,
      paymentMethod,
      advancePaid: paymentMethod === 'partial_advance' ? 200 : paymentMethod === 'upi' ? quotedPrice : 0,
      paymentStatus: paymentMethod === 'upi' ? 'fully_paid' : paymentMethod === 'partial_advance' ? 'advance_paid' : 'pending',
      handoverMethod,
      hasDeliveryAvailable: isDeliveryAvailable,
      specialInstructions: specialNotes,
      requiredDate,
      appointmentDate,
      appointmentTimeSlot
      }, orderIdempotencyKey.current);
      orderIdempotencyKey.current = crypto.randomUUID();

      setCreatedOrderData(created);
      if (paymentMethod === 'upi' || paymentMethod === 'partial_advance') {
        setShowPaymentModal(true);
      } else {
        onOrderCreated(created.id);
      }
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Order could not be saved. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };


  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-8 animate-fade-in pb-16">
      <button
        onClick={() => setActiveTab('tailor_profile')}
        className="inline-flex items-center gap-1 text-xs font-bold text-stone-600 hover:text-stone-900 bg-white px-3 py-1.5 rounded-full border border-stone-200"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Tailor Profile</span>
      </button>

      <div className="bg-white rounded-3xl border border-stone-200 shadow-xl p-6 sm:p-8 space-y-8">
        {/* Order Header */}
        <div className="border-b border-stone-100 pb-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <span className="bg-amber-100 text-[#1B4D3E] text-[10px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wider">
              Step-by-Step Order Booking
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-stone-900 mt-1">
              Book Stitching with {tailor.name}
            </h1>
            <p className="text-xs text-stone-500 flex items-center gap-1 mt-0.5">
              <MapPin className="w-3.5 h-3.5 text-[#D9534F]" />
              <span>Tailor Location: {tailor.village}, {tailor.district}</span>
            </p>
          </div>

          <div className="bg-stone-50 p-3 rounded-2xl border border-stone-200 text-right">
            <span className="text-[10px] text-stone-400 font-bold uppercase block">Total Price</span>
            <span className="font-black text-2xl text-[#D9534F]">
              {isLoadingQuote ? 'Checking rate…' : price === null ? 'Price unavailable' : `₹${price}`}
            </span>
          </div>
        </div>

        <form onSubmit={handlePlaceOrder} className="space-y-8">
          {/* STEP 1: SELECT DESIGN / SERVICE */}
          <div className="space-y-3">
            <label className="font-extrabold text-sm text-stone-900 flex items-center gap-2">
              <Scissors className="w-4 h-4 text-[#D9534F] rotate-45" />
              <span>1. Choose Design or Service</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {designs.filter(d => d.tailorId === tailor.id).map(d => (
                <div
                  key={d.id}
                  onClick={() => setSelectedDesignId(d.id)}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition flex items-center gap-3 ${
                    selectedDesignId === d.id
                      ? 'bg-amber-50/80 border-[#D9534F] ring-2 ring-[#D9534F]/20'
                      : 'bg-stone-50 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  <img src={imageSource(d.image)} alt={d.title} className="w-14 h-16 rounded-xl object-cover" />
                  <div className="flex-1">
                    <h4 className="font-bold text-xs text-stone-900">{lang === 'hi' ? (d.titleHi || d.title) : d.title}</h4>
                    <p className="text-[10px] text-stone-500 mt-0.5">Saved final price ₹{d.price} • {d.estDays} Days</p>
                  </div>
                  {selectedDesignId === d.id && <CheckCircle2 className="w-5 h-5 text-[#D9534F]" />}
                </div>
              ))}
            </div>
            <div className="max-w-xl space-y-1.5">
              <label htmlFor="orderService" className="block text-xs font-bold text-stone-700">Stitching service and tailor rate</label>
              <select
                id="orderService"
                name="orderService"
                required
                value={selectedServiceId}
                onChange={event => {
                  setSelectedServiceId(event.target.value);
                  setOrderQuote(null);
                }}
                disabled={isLoadingServices || (orderableServices.length === 0 && !activeDesign)}
                className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-medium"
              >
                <option value="">{isLoadingServices ? 'Loading services…' : 'Choose a stitching service'}</option>
                {compatibleServices.map(service => (
                  <option key={service.id} value={service.id}>
                    {lang === 'hi' ? service.nameHi : service.nameEn} — ₹{service.price}
                  </option>
                ))}
                {isDesignPricingSelection && activeDesign && (
                  <option value={`design:${activeDesign.id}`}>
                    {activeDesign.categoryName} — {activeDesign.title}
                  </option>
                )}
              </select>
              {!isLoadingServices && !serviceCatalogError && orderableServices.length === 0 && activeDesign && (
                <p className="text-[10px] text-stone-500">
                  This Sakhi has no active service rates configured. A saved design can still be ordered at its stored final price.
                </p>
              )}
              {serviceCatalogError && <p role="alert" className="text-xs font-semibold text-red-700">{serviceCatalogError}</p>}
              {serviceError && <p role="alert" className="text-xs font-semibold text-red-700">{serviceError}</p>}
              {orderQuote && (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl bg-stone-50 p-3 text-xs">
                  <dt>Stitching service</dt><dd className="text-right font-semibold">{orderQuote.serviceName}</dd>
                  {orderQuote.serviceId && (
                    <>
                      <dt>Tailor&apos;s active service rate</dt><dd className="text-right font-semibold">₹{orderQuote.stitchingRate}</dd>
                    </>
                  )}
                  {orderQuote.designPrice !== null && (
                    <>
                      <dt>Design price (final; replaces service rate)</dt><dd className="text-right font-semibold">₹{orderQuote.designPrice}</dd>
                    </>
                  )}
                  <dt className="font-bold">Final total</dt><dd className="text-right font-black">₹{orderQuote.totalAmount}</dd>
                  <dt>Platform commission ({orderQuote.commissionPercent}%)</dt><dd className="text-right font-semibold">₹{orderQuote.commissionAmount}</dd>
                  <dt className="font-bold">Sakhi payout</dt><dd className="text-right font-black">₹{orderQuote.sakhiAmount}</dd>
                </dl>
              )}
            </div>
          </div>

          {/* STEP 2: FABRIC HANDOVER METHOD */}
          <div className="space-y-3 pt-4 border-t border-stone-100">
            <label className="font-extrabold text-sm text-stone-900 flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#1B4D3E]" />
              <span>2. Choose Fabric Handover Option</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Option A: Customer Drop */}
              <div
                onClick={() => setHandoverMethod('customer_drop')}
                className={`p-4 rounded-2xl border cursor-pointer transition space-y-2 ${
                  handoverMethod === 'customer_drop'
                    ? 'bg-emerald-50/80 border-emerald-600 ring-2 ring-emerald-600/20'
                    : 'bg-stone-50 border-stone-200 hover:bg-stone-100'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-stone-900 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-emerald-700" />
                    <span>Option A: Direct Drop to Tailor</span>
                  </span>
                  {handoverMethod === 'customer_drop' && <CheckCircle2 className="w-4 h-4 text-emerald-700" />}
                </div>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  {t('dropAtTailorDesc')}
                </p>
                {isSameVillage && (
                  <span className="inline-block bg-emerald-200 text-emerald-900 font-bold text-[9px] px-2 py-0.5 rounded">
                    Recommended for same village ({tailor.village})
                  </span>
                )}
              </div>

              {/* Option B: Delivery / Pickup */}
              <div
                onClick={() => {
                  if (isDeliveryAvailable) setHandoverMethod('delivery_pickup');
                }}
                className={`p-4 rounded-2xl border transition space-y-2 ${
                  !isDeliveryAvailable
                    ? 'bg-stone-100 border-stone-200 opacity-60 cursor-not-allowed'
                    : handoverMethod === 'delivery_pickup'
                    ? 'bg-amber-50/80 border-amber-600 ring-2 ring-amber-600/20 cursor-pointer'
                    : 'bg-stone-50 border-stone-200 hover:bg-stone-100 cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-stone-900 flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-amber-700" />
                    <span>Option B: Home Pickup & Delivery</span>
                  </span>
                  {handoverMethod === 'delivery_pickup' && <CheckCircle2 className="w-4 h-4 text-amber-700" />}
                </div>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  {t('deliveryPickupDesc')}
                </p>
                {!isDeliveryAvailable && (
                  <p className="text-[10px] font-bold italic flex items-center gap-1 text-amber-700">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{t('noDeliveryWarning')}</span>
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* STEP 3: MEASUREMENTS */}
          <div className="space-y-3 pt-4 border-t border-stone-100">
            <label className="font-extrabold text-sm text-stone-900 flex items-center gap-2">
              <Ruler className="w-4 h-4 text-amber-600" />
              <span>3. Provide Measurements</span>
            </label>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setMeasurementType('drop')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                  measurementType === 'drop' ? 'bg-[#1B4D3E] text-white' : 'bg-stone-100 text-stone-700'
                }`}
              >
                Handover during fabric drop
              </button>
              <button
                type="button"
                onClick={() => setMeasurementType('saved')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                  measurementType === 'saved' ? 'bg-[#1B4D3E] text-white' : 'bg-stone-100 text-stone-700'
                }`}
              >
                Use Saved Measurement Profile
              </button>
            </div>

            {measurementType === 'saved' && (
              <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 space-y-2">
                <label htmlFor="selectedMeasurementProfile" className="block text-xs font-bold text-stone-700">Select Saved Profile</label>
                <select
                  id="selectedMeasurementProfile"
                  name="selectedMeasurementProfile"
                  value={selectedMeasurementId}
                  onChange={e => setSelectedMeasurementId(e.target.value)}
                  className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-medium"
                >
                  {measurements.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.clothingType}) - Bust: {m.bustOrChest}, Waist: {m.waist}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* STEP 4: SCHEDULE VISIT APPOINTMENT */}
          <div className="space-y-4 pt-4 border-t border-stone-100">
            <div className="flex items-center justify-between">
              <label className="font-extrabold text-sm text-stone-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#E91E63]" />
                <span>4. Schedule Visit & Drop-off Appointment (सिलाई अपॉइंटमेंट समय)</span>
              </label>
              <span className="bg-pink-100 text-[#E91E63] text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase">
                Visit Confirmation
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="appointmentDate" className="font-bold text-xs text-stone-700 block mb-1">
                  Appointment Date (विज़िट की तारीख)
                </label>
                <input
                  id="appointmentDate"
                  name="appointmentDate"
                  type="date"
                  value={appointmentDate}
                  onChange={e => setAppointmentDate(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-300 rounded-xl p-2.5 text-xs font-bold text-stone-900"
                />
              </div>

              <div>
                <label htmlFor="appointmentTimeSlot" className="font-bold text-xs text-stone-700 block mb-1">
                  Preferred Time Slot (उपयुक्त समय)
                </label>
                <select
                  id="appointmentTimeSlot"
                  name="appointmentTimeSlot"
                  value={appointmentTimeSlot}
                  onChange={e => setAppointmentTimeSlot(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-300 rounded-xl p-2.5 text-xs font-bold text-[#1B4D3E]"
                >
                  <option value="Morning (10:00 AM - 01:00 PM)">🌅 Morning Slot (10:00 AM – 01:00 PM)</option>
                  <option value="Afternoon (02:00 PM - 05:00 PM)">☀️ Afternoon Slot (02:00 PM – 05:00 PM)</option>
                  <option value="Evening (05:00 PM - 08:00 PM)">🌆 Evening Slot (05:00 PM – 08:00 PM)</option>
                </select>
              </div>
            </div>

            <div className="bg-pink-50/70 p-3.5 rounded-2xl border border-pink-200/70 text-xs text-pink-950 flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-[#E91E63] shrink-0 mt-0.5" />
              <div>
                <span className="font-extrabold text-[#E91E63] block">How Appointment Booking Works:</span>
                <p className="text-[11px] text-stone-600 font-medium">
                  {lang === 'hi'
                    ? `आपके अनुरोध भेजते ही दर्जी बहन को अपॉइंटमेंट प्राप्त होगा। दर्जी द्वारा स्वीकार किए जाते ही विज़िट अपॉइंटमेंट (${appointmentDate}, ${appointmentTimeSlot}) की पुष्टि हो जाएगी और दर्जी का पूरा पता अनलॉक हो जाएगा।`
                    : `Your visit appointment will be sent to ${tailor.name}. As soon as tailor accepts your request, your visit appointment for ${appointmentDate} (${appointmentTimeSlot}) is confirmed and full tailor home address/phone will be unlocked.`}
                </p>
              </div>
            </div>
          </div>

          {/* DELIVERY ADDRESS FOR SERVER-SIDE ELIGIBILITY */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-stone-100">
            <div>
              <label htmlFor="deliveryPincode" className="font-extrabold text-xs text-stone-900 block mb-1">
                Delivery Pincode
              </label>
              <input
                id="deliveryPincode"
                name="deliveryPincode"
                type="text"
                inputMode="numeric"
                autoComplete="postal-code"
                maxLength={6}
                pattern="[0-9]{6}"
                required
                value={deliveryPincode}
                onChange={event => {
                  setDeliveryPincode(event.target.value.replace(/\D/g, '').slice(0, 6));
                  setOrderQuote(null);
                }}
                placeholder="Six-digit pincode"
                className="w-full bg-stone-50 border border-stone-300 rounded-xl p-2.5 text-xs font-semibold"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="deliveryAddress" className="font-extrabold text-xs text-stone-900 block mb-1">
                Delivery Address
              </label>
              <textarea
                id="deliveryAddress"
                name="deliveryAddress"
                required
                minLength={5}
                maxLength={500}
                value={deliveryAddress}
                onChange={event => setDeliveryAddress(event.target.value)}
                placeholder="House or street, village/locality, district"
                rows={2}
                className="w-full bg-stone-50 border border-stone-300 rounded-xl p-2.5 text-xs font-medium"
              />
            </div>
          </div>

          {/* STEP 5: REQUIRED DATE & PAYMENT */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-stone-100">
            <div>
              <label htmlFor="requiredDate" className="font-extrabold text-xs text-stone-900 block mb-1">
                Required Completion Date
              </label>
              <input
                id="requiredDate"
                name="requiredDate"
                type="date"
                value={requiredDate}
                onChange={e => setRequiredDate(e.target.value)}
                className="w-full bg-stone-50 border border-stone-300 rounded-xl p-2.5 text-xs font-semibold"
              />
            </div>

            <div>
              <label htmlFor="orderPaymentMethod" className="font-extrabold text-xs text-stone-900 block mb-1">
                Payment Method
              </label>
              <select
                id="orderPaymentMethod"
                name="orderPaymentMethod"
                value={paymentMethod}
                onChange={e => setPaymentMethod(e.target.value as any)}
                  className="w-full bg-stone-50 border border-stone-300 rounded-xl p-2.5 text-xs font-semibold text-[#1B4D3E]"
              >
                <option value="upi">Pay online with UPI / cards</option>
                <option value="partial_advance">Pay ₹200 booking advance online</option>
                <option value="cod">Cash on completion</option>
              </select>
            </div>

            <div>
              <label htmlFor="specialInstructions" className="font-extrabold text-xs text-stone-900 block mb-1">
                Special Instructions (Optional)
              </label>
              <input
                id="specialInstructions"
                name="specialInstructions"
                type="text"
                placeholder="e.g. Add red piping, back dori, extra seam margin..."
                value={specialNotes}
                onChange={e => setSpecialNotes(e.target.value)}
                className="w-full bg-stone-50 border border-stone-300 rounded-xl p-2.5 text-xs font-medium"
              />
            </div>
          </div>

          {/* CONFIRM ORDER BUTTON */}
          <div className="pt-6 border-t border-stone-100 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-xs text-stone-500">
              {orderQuote
                ? `Platform commission (${orderQuote.commissionPercent}%): ₹${orderQuote.commissionAmount}. Tailor payout (${100 - orderQuote.commissionPercent}%): ₹${orderQuote.sakhiAmount}.`
                : 'Price unavailable. Commission and payout will appear after a valid price quote is loaded.'}
            </div>

            {submitError && <p role="alert" className="w-full text-sm font-semibold text-red-700 sm:w-auto">{submitError}</p>}

            <button
              type="submit"
              disabled={isSubmitting || !orderQuote || (!selectedService && !isDesignPricingSelection) || !/^\d{6}$/.test(deliveryPincode) || deliveryAddress.trim().length < 5}
              className="w-full sm:w-auto px-8 py-4 bg-[#D9534F] hover:bg-[#C93B37] disabled:cursor-wait disabled:opacity-70 text-white font-extrabold text-base rounded-2xl shadow-xl transition active:scale-95 flex items-center justify-center gap-2"
            >
              {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <ArrowRight className="w-5 h-5" />}
              <span>{isSubmitting ? 'Saving order...' : paymentMethod === 'cod' ? t('placeOrderBtn') : 'Proceed to Payment & Confirm'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* PAYMENT MODAL */}
      {createdOrderData && (
        <PaymentModal
          isOpen={showPaymentModal}
          onClose={() => {
            setShowPaymentModal(false);
            onOrderCreated(createdOrderData.id);
          }}
          orderId={createdOrderData.id}
          orderNumber={createdOrderData.orderNumber}
          amount={createdOrderData.price}
          tailorName={tailor.name}
          initialMethod={paymentMethod}
          onPaymentSuccess={result => {
            const paidOrder = result?.order;
            if (paidOrder) updateOrderPayment(paidOrder.id, paidOrder.paymentStatus, paidOrder.advancePaid);
            setShowPaymentModal(false);
            onOrderCreated(createdOrderData.id);
          }}
        />
      )}
    </div>
  );
};
