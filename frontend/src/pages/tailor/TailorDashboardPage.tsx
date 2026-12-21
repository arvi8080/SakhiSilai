import React, { useEffect, useState } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { ProfilePhotoControl } from '../../components/common/ProfilePhotoControl';
import { imageSource } from '../../utils/imageSource';
import { profileImageFileToDataUrl } from '../../utils/profileImage';
import {
  fetchMyServicePricesApi,
  fetchMySakhiProfileApi,
  saveMyServicePricesApi,
  updateMySakhiAddressApi,
  type SakhiServicePriceOption
} from '../../services/api';

import {
  Scissors,
  CheckCircle,
  Clock,
  TrendingUp,
  Sliders,
  Sparkles,
  PlusCircle,
  MapPin,
  Trash2,
  Edit,
  UserCheck,
  XCircle,
  Lock
} from 'lucide-react';
import { getAllowedOrderTransitions, ORDER_STATUS_LABELS, type OrderStatus } from '../../types';

interface TailorDashboardPageProps {
  setActiveTab: (tab: string) => void;
}

export const TailorDashboardPage: React.FC<TailorDashboardPageProps> = () => {
  const { tailors, designs, orders, customRequests,   updateOrderStatus,
  rejectOrder, confirmCashPayment, updateTailorAvailability, updateTailorCapacity, updateTailorProfile, addTailorGalleryImage, deleteTailorGalleryImage, addDesign, updateDesignService, deleteDesign, submitQuoteOffer } = useData();
  const { currentUser } = useAuth();
  const { lang, t } = useLanguage();

  const [activeTabSub, setActiveTabSub] = useState<'requests' | 'active' | 'catalog' | 'prices' | 'earnings'>('requests');
  const [servicePrices, setServicePrices] = useState<Array<Omit<SakhiServicePriceOption, 'price'> & { price: number | string | null }>>([]);
  const [pricesLoaded, setPricesLoaded] = useState(false);
  const [priceMessage, setPriceMessage] = useState('');
  const [isLoadingPrices, setIsLoadingPrices] = useState(false);
  const [isSavingPrices, setIsSavingPrices] = useState(false);
  const [designLinkError, setDesignLinkError] = useState('');
  const [savingDesignLinkId, setSavingDesignLinkId] = useState<string | null>(null);
  const [fullHomeAddress, setFullHomeAddress] = useState('');
  const [addressSaveError, setAddressSaveError] = useState('');
  const [orderActionError, setOrderActionError] = useState('');
  const [savingOrderId, setSavingOrderId] = useState<string | null>(null);
  const [tailorSettingsSaving, setTailorSettingsSaving] = useState(false);
  const [tailorSettingsError, setTailorSettingsError] = useState('');

  useEffect(() => {
    let active = true;
    fetchMySakhiProfileApi()
      .then(profile => { if (active) setFullHomeAddress(profile.fullAddress || ''); })
      .catch(() => { if (active) setAddressSaveError(lang === 'hi' ? 'पूरा पता लोड नहीं हो सका।' : 'Could not load your full address.'); });
    return () => { active = false; };
  }, [lang]);

  const loadServicePrices = async () => {
    setIsLoadingPrices(true);
    setPriceMessage('');
    try {
      const prices = await fetchMyServicePricesApi();
      setServicePrices(prices);
      setPricesLoaded(true);
    } catch (error) {
      setPriceMessage(error instanceof Error ? error.message : 'Could not load prices');
    } finally {
      setIsLoadingPrices(false);
    }
  };

  const saveServicePrices = async () => {
    const prices = servicePrices
      .filter(item => item.price !== null && item.price !== '')
      .map(item => ({ serviceId: item.id, price: Number(item.price), isActive: item.isActive, estimatedDays: item.estimatedDays }));
    if (!prices.length || prices.some(item => !Number.isFinite(item.price) || item.price <= 0)) {
      setPriceMessage('Enter a valid rate for each service you want to configure.');
      return;
    }
    setIsSavingPrices(true);
    setPriceMessage('');
    try {
      await saveMyServicePricesApi(prices);
      setServicePrices(await fetchMyServicePricesApi());
      setPricesLoaded(true);
      setPriceMessage('Service prices saved.');
    } catch (error) {
      setPriceMessage(error instanceof Error ? error.message : 'Could not save prices.');
    } finally {
      setIsSavingPrices(false);
    }
  };

  const saveAvailability = async (availability: 'available' | 'limited' | 'unavailable') => {
    if (tailorSettingsSaving) return;
    setTailorSettingsSaving(true);
    setTailorSettingsError('');
    try {
      await updateTailorAvailability(tailor.id, availability);
    } catch (error) {
      setTailorSettingsError(error instanceof Error ? error.message : 'Availability could not be updated.');
    } finally {
      setTailorSettingsSaving(false);
    }
  };

  const saveCapacity = async (capacity: number) => {
    if (tailorSettingsSaving) return;
    setTailorSettingsSaving(true);
    setTailorSettingsError('');
    try {
      await updateTailorCapacity(tailor.id, capacity);
    } catch (error) {
      setTailorSettingsError(error instanceof Error ? error.message : 'Workload capacity could not be updated.');
    } finally {
      setTailorSettingsSaving(false);
    }
  };
  const [showAddDesignModal, setShowAddDesignModal] = useState(false);
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [quoteModalReqId, setQuoteModalReqId] = useState<string | null>(null);

  const matchedTailor = tailors.find(t => t.userId === currentUser.id);
  const tailor = matchedTailor
    ?? {
      id: 't_placeholder',
      userId: currentUser.id,
      name: currentUser.name || 'Your Tailor Profile',
      phone: currentUser.phone || '',
      avatar: currentUser.avatar || 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&auto=format&fit=crop&q=80',
      state: currentUser.state || 'Uttar Pradesh',
      district: currentUser.district || 'Lucknow',
      village: currentUser.village || 'Mohanlalganj',
      addressApprox: 'Home studio',
      bio: 'Home tailor profile pending setup.',
      experienceYears: 1,
      rating: 5,
      reviewCount: 0,
      completedOrdersCount: 0,
      availability: 'available',
      maxActiveOrders: 5,
      currentActiveOrders: 0,
      servicesOffered: ['Blouse Stitching'],
      startingPrice: 300,
      estCompletionDays: 3,
      skills: ['Blouse Stitching'],
      galleryImages: [],
      isVerified: false,
      joinedDate: new Date().toISOString().split('T')[0]
    };

  // Profile Edit Form State
  const [profileName, setProfileName] = useState(tailor.name);
  const [profilePhone, setProfilePhone] = useState(tailor.phone);
  const [profileVillage, setProfileVillage] = useState(tailor.village);
  const [profileDistrict, setProfileDistrict] = useState(tailor.district);
  const [profileAddress, setProfileAddress] = useState(tailor.addressApprox);
  const [profileBio, setProfileBio] = useState(tailor.bio);
  const [profileExperience, setProfileExperience] = useState(tailor.experienceYears);
  const [profileStartingPrice, setProfileStartingPrice] = useState(tailor.startingPrice);
  const [profileSkills, setProfileSkills] = useState(tailor.skills.join(', '));
  const [profileAvatar, setProfileAvatar] = useState(tailor.avatar);

  // Quote Form
  const [quotePrice, setQuotePrice] = useState<number>(550);
  const [quoteDays, setQuoteDays] = useState<number>(3);
  const [quoteNote, setQuoteNote] = useState<string>('I can stitch this exact style for you!');

  // New Design Form
  const [designTitle, setDesignTitle] = useState('');
  const [designPrice, setDesignPrice] = useState<number | ''>('');
  const [designDays, setDesignDays] = useState<number>(3);
  const [designDesc, setDesignDesc] = useState('');
  const [designCategory, setDesignCategory] = useState('Blouse Stitching');
  const [designServiceId, setDesignServiceId] = useState('');
  const [designImage, setDesignImage] = useState('');
  const [designImageError, setDesignImageError] = useState('');
  const [isPreparingDesignImage, setIsPreparingDesignImage] = useState(false);
  const [designSaveError, setDesignSaveError] = useState('');
  const [galleryError, setGalleryError] = useState('');
  const [isSavingGalleryImage, setIsSavingGalleryImage] = useState(false);
  const [deletingGalleryImageIndex, setDeletingGalleryImageIndex] = useState<number | null>(null);

  const tailorOrders = orders.filter(o => o.tailorId === tailor.id);
  const newRequests = tailorOrders.filter(o => o.status === 'assigned');
  const activeOrders = tailorOrders.filter(
    o => o.status !== 'requested' && o.status !== 'assigned' && o.status !== 'completed' && o.status !== 'cancelled'
  );
  const completedOrders = tailorOrders.filter(o => o.status === 'completed');

  // Custom Bidding requests in tailor village
  const villageRequests = customRequests.filter(
    r => r.customerVillage.toLowerCase() === tailor.village.toLowerCase() && r.status === 'open'
  );

  const totalEarned = completedOrders.reduce((sum, order) => sum + (order.sakhiAmount ?? 0), 0);

  if (!matchedTailor) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-black text-[#2A1B3D]">Your tailor profile is loading</h1>
        <p className="mt-3 text-sm text-stone-600">
          We could not find a tailor profile linked to this account yet. Please refresh the page or sign in again. If the issue continues, contact the admin who approved your application.
        </p>
      </div>
    );
  }

  const tailorDesigns = designs.filter(d => d.tailorId === tailor.id);
  const tailorGalleryImages = tailor.galleryImages || [];
  const activeServicePrices = servicePrices.filter(item => item.isActive && Number(item.price) > 0);

  const handleAddGalleryImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;

    try {
      setGalleryError('');
      setIsSavingGalleryImage(true);
      const image = await profileImageFileToDataUrl(file);
      await addTailorGalleryImage(tailor.id, image);
    } catch (error) {
      setGalleryError(error instanceof Error ? error.message : 'Could not add the photo to your gallery.');
    } finally {
      setIsSavingGalleryImage(false);
    }
  };

  const handleDeleteGalleryImage = async (imageIndex: number) => {
    const confirmed = window.confirm(lang === 'hi'
      ? 'क्या आप इस फोटो को अपनी सार्वजनिक गैलरी से हटाना चाहते हैं?'
      : 'Remove this photo from your public tailor gallery?');
    if (!confirmed) return;

    try {
      setGalleryError('');
      setDeletingGalleryImageIndex(imageIndex);
      await deleteTailorGalleryImage(tailor.id, imageIndex);
    } catch (error) {
      setGalleryError(error instanceof Error ? error.message : 'Could not remove the photo from your gallery.');
    } finally {
      setDeletingGalleryImageIndex(null);
    }
  };

  const handleCreateDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreparingDesignImage) return;
    if (!designImage.trim()) {
      setDesignImageError(lang === 'hi' ? 'डिज़ाइन फोटो चुनें या उसका URL दर्ज करें।' : 'Choose a design photo or enter its URL.');
      return;
    }
    if (typeof designPrice !== 'number' || !Number.isFinite(designPrice) || designPrice <= 0) {
      setDesignSaveError('Enter a valid final design price in INR.');
      return;
    }

    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const keepAdding = submitter instanceof HTMLButtonElement && submitter.dataset.addAnother === 'true';
    const categoryIds: Record<string, string> = {
      'Blouse Stitching': 'blouse',
      'Suit & Salwar Stitching': 'suit',
      'Dress & Kurti': 'dress',
      Kids: 'kids',
      'Kids Clothing': 'kids',
      Alterations: 'alterations',
      'Custom Design': 'custom'
    };
    const normalizedCategory = designCategory.trim();
    const linkedService = servicePrices.find(item => item.id === designServiceId && item.isActive && Number(item.price) > 0);
    try {
      setDesignSaveError('');
      await addDesign({
        tailorId: tailor.id,
        tailorName: tailor.name,
        categoryId: linkedService?.category || categoryIds[normalizedCategory] || Object.entries(categoryIds).find(([name]) => name.toLowerCase() === normalizedCategory.toLowerCase())?.[1] || 'custom',
        categoryName: linkedService?.nameEn || normalizedCategory || 'Custom Design',
        ...(linkedService ? { serviceId: linkedService.id } : {}),
        title: designTitle || (lang === 'hi' ? 'विशेष सिलाई डिज़ाइन' : 'Custom Designer Style'),
        image: designImage.trim(),
        price: designPrice,
        estDays: Number(designDays) || 3,
        description: designDesc || (lang === 'hi' ? 'उच्च गुणवत्ता सिलाई, परफेक्ट फिटिंग और सुंदर फिनिशिंग।' : 'High quality custom stitching with perfect fitting.'),
        isAvailable: true
      });
    } catch (error) {
      setDesignSaveError(error instanceof Error ? error.message : 'Could not save the design. Please try again.');
      return;
    }
    setDesignTitle('');
    setDesignDesc('');
    setDesignPrice('');
    setDesignServiceId('');
    if (!keepAdding) setShowAddDesignModal(false);
  };

  const handleDesignServiceChange = async (designId: string, serviceId: string) => {
    setDesignLinkError('');
    setSavingDesignLinkId(designId);
    try {
      await updateDesignService(tailor.id, designId, serviceId || null);
    } catch (error) {
      setDesignLinkError(error instanceof Error ? error.message : 'Could not link the design to this service.');
    } finally {
      setSavingDesignLinkId(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddressSaveError('');
    try {
      await updateTailorProfile(tailor.id, {
      name: profileName,
      phone: profilePhone,
      village: profileVillage,
      district: profileDistrict,
      addressApprox: profileAddress,
      bio: profileBio,
      experienceYears: Number(profileExperience),
      startingPrice: Number(profileStartingPrice),
      skills: profileSkills.split(',').map(s => s.trim()).filter(Boolean),
      avatar: profileAvatar
      });
      if (fullHomeAddress.trim()) await updateMySakhiAddressApi(fullHomeAddress.trim());
      setShowEditProfileModal(false);
    } catch (error) {
      setAddressSaveError(error instanceof Error ? error.message : 'Could not save your full address.');
    }
  };

  const saveOrderTransition = async (orderId: string, status: OrderStatus, note?: string) => {
    setSavingOrderId(orderId);
    setOrderActionError('');
    try {
      if (status === 'requested') await rejectOrder(orderId);
      else await updateOrderStatus(orderId, status, note);
    } catch (error) {
      setOrderActionError(error instanceof Error ? error.message : 'Order status could not be updated.');
    } finally {
      setSavingOrderId(null);
    }
  };

  const saveCashReceipt = async (orderId: string) => {
    setSavingOrderId(orderId);
    setOrderActionError('');
    try {
      await confirmCashPayment(orderId);
    } catch (error) {
      setOrderActionError(error instanceof Error ? error.message : 'Cash receipt could not be confirmed.');
    } finally {
      setSavingOrderId(null);
    }
  };

  const handleSendQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quoteModalReqId) return;

    try {
      await submitQuoteOffer(quoteModalReqId, {
        tailorId: tailor.id,
        tailorName: tailor.name,
        tailorVillage: tailor.village,
        tailorRating: tailor.rating,
        tailorPhone: tailor.phone,
        price: Number(quotePrice),
        estDays: Number(quoteDays),
        note: quoteNote
      });
      setQuoteModalReqId(null);
    } catch (error) {
      setOrderActionError(error instanceof Error ? error.message : 'Quote could not be sent.');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8 animate-fade-in pb-16">
      {/* TAILOR WORK CENTER HEADER */}
      <div className="bg-linear-to-r from-[#1B4D3E] via-[#133A2E] to-stone-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div className="flex items-center gap-4">
            <ProfilePhotoControl className="h-20 w-20 rounded-2xl border-amber-400" />
            <div>
              <div className="flex items-center gap-2">
                <span className="bg-amber-400 text-stone-900 font-extrabold text-[10px] px-2.5 py-0.5 rounded-full uppercase">
                  Registered Sakhi Tailor
                </span>
                <button
                  onClick={() => setShowEditProfileModal(true)}
                  className="bg-white/15 hover:bg-white/25 text-white font-bold text-xs px-2.5 py-1 rounded-full border border-white/20 flex items-center gap-1 transition"
                  title="Edit Tailor Profile"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>{lang === 'hi' ? 'प्रोफ़ाइल संपादित करें' : 'Edit Profile'}</span>
                </button>
              </div>
              <h1 className="text-2xl font-black text-white mt-1">{tailor.name}</h1>
              <p className="text-xs text-stone-300 flex items-center gap-1 mt-0.5">
                <MapPin className="w-3.5 h-3.5 text-amber-400" />
                <span>{tailor.village}, {tailor.district} • Starting ₹{tailor.startingPrice} • {tailor.experienceYears}y Exp</span>
              </p>
            </div>
          </div>

          {/* Quick Stats Pill */}
          <div className="bg-white/10 backdrop-blur-md p-4 rounded-2xl border border-white/15 text-right w-full sm:w-auto flex sm:block justify-between items-center">
            <span className="text-[10px] text-stone-300 font-bold uppercase block">Total Earnings (server-calculated)</span>
            <span className="font-extrabold text-2xl text-emerald-400">₹{totalEarned}</span>
          </div>
        </div>

        <button
          onClick={() => {
            setActiveTabSub('catalog');
            setDesignSaveError('');
            setShowAddDesignModal(true);
          }}
          className="w-full sm:w-auto px-5 py-3 bg-[#E91E63] hover:bg-[#D81B60] text-white font-extrabold text-sm rounded-2xl flex items-center justify-center gap-2 shadow-lg transition active:scale-95"
        >
          <PlusCircle className="w-4 h-4" />
          <span>{lang === 'hi' ? 'नया डिज़ाइन जोड़ें' : 'Add a Design'}</span>
        </button>

        {/* TOUCH-FRIENDLY CONTROLS: AVAILABILITY & CAPACITY */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Availability Toggle */}
          <div className="bg-black/30 p-4 rounded-2xl border border-white/10 space-y-2">
            <label className="text-xs font-bold text-stone-300 block">{t('availabilityStatus')}</label>
            <div className="flex gap-2">
              <button
                onClick={() => void saveAvailability('available')}
                disabled={tailorSettingsSaving}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 ${
                  tailor.availability === 'available' ? 'bg-emerald-500 text-white shadow-lg' : 'bg-white/10 text-stone-300'
                }`}
              >
                <span>🟢 {t('availableNow')}</span>
              </button>
              <button
                onClick={() => void saveAvailability('limited')}
                disabled={tailorSettingsSaving}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 ${
                  tailor.availability === 'limited' ? 'bg-amber-500 text-white shadow-lg' : 'bg-white/10 text-stone-300'
                }`}
              >
                <span>🟡 {t('limitedSlots')}</span>
              </button>
              <button
                onClick={() => void saveAvailability('unavailable')}
                disabled={tailorSettingsSaving}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 ${
                  tailor.availability === 'unavailable' ? 'bg-red-500 text-white shadow-lg' : 'bg-white/10 text-stone-300'
                }`}
              >
                <span>🔴 {t('currentlyBusy')}</span>
              </button>
            </div>
          </div>

          {/* Workload Capacity Meter */}
          <div className="bg-black/30 p-4 rounded-2xl border border-white/10 space-y-2">
            <div className="flex items-center justify-between text-xs text-stone-300 font-bold">
              <span>{t('capacityLimit')}</span>
              <span className="text-amber-300">
                {tailor.currentActiveOrders} / {tailor.maxActiveOrders} Active Orders
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex-1 bg-stone-800 h-3 rounded-full overflow-hidden p-0.5 border border-stone-700">
                <div
                  className="bg-emerald-400 h-full rounded-full transition-all"
                  style={{ width: `${Math.min(100, (tailor.currentActiveOrders / tailor.maxActiveOrders) * 100)}%` }}
                ></div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => void saveCapacity(Math.max(1, tailor.maxActiveOrders - 1))}
                  disabled={tailorSettingsSaving}
                  className="w-7 h-7 bg-white/20 hover:bg-white/30 rounded-lg text-white font-bold disabled:opacity-50"
                >
                  -
                </button>
                <button
                  onClick={() => void saveCapacity(tailor.maxActiveOrders + 1)}
                  disabled={tailorSettingsSaving}
                  className="w-7 h-7 bg-white/20 hover:bg-white/30 rounded-lg text-white font-bold disabled:opacity-50"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </div>
        {tailorSettingsError && <p role="alert" className="text-sm text-red-200">{tailorSettingsError}</p>}
      </div>

      {/* DASHBOARD TABS */}
      <div className="flex border-b border-stone-200 text-sm font-bold gap-6 overflow-x-auto">
        <button
          onClick={() => setActiveTabSub('requests')}
          className={`pb-3 border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
            activeTabSub === 'requests' ? 'border-[#1B4D3E] text-[#1B4D3E]' : 'border-transparent text-stone-500'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>New Requests ({newRequests.length})</span>
        </button>

        <button
          onClick={() => setActiveTabSub('active')}
          className={`pb-3 border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
            activeTabSub === 'active' ? 'border-[#1B4D3E] text-[#1B4D3E]' : 'border-transparent text-stone-500'
          }`}
        >
          <Scissors className="w-4 h-4 rotate-45" />
          <span>Active Orders ({activeOrders.length})</span>
        </button>

        <button
          onClick={() => { setActiveTabSub('catalog'); if (!pricesLoaded) void loadServicePrices(); }}
          className={`pb-3 border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
            activeTabSub === 'catalog' ? 'border-[#1B4D3E] text-[#1B4D3E]' : 'border-transparent text-stone-500'
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span>My Pricing Catalog</span>
        </button>

        <button
          onClick={() => setActiveTabSub('earnings')}
          className={`pb-3 border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
            activeTabSub === 'earnings' ? 'border-[#1B4D3E] text-[#1B4D3E]' : 'border-transparent text-stone-500'
          }`}
        >
          <TrendingUp className="w-4 h-4 text-emerald-600" />
          <span>Earnings & History</span>
        </button>
        <button
          onClick={() => { setActiveTabSub('prices'); if (!pricesLoaded) void loadServicePrices(); }}
          className={`pb-3 border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
            activeTabSub === 'prices' ? 'border-[#1B4D3E] text-[#1B4D3E]' : 'border-transparent text-stone-500'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          <span>{lang === 'hi' ? 'मेरी दरें' : lang === 'mr' ? 'माझे दर' : 'My prices'}</span>
        </button>
      </div>

      {activeTabSub === 'prices' && (
        <section className="space-y-5">
          <h2 className="text-2xl font-black">{lang === 'hi' ? 'मेरी दरें' : lang === 'mr' ? 'माझे दर' : 'My prices'}</h2>
          <p className="text-sm text-stone-600">Choose platform services, set your own rate in INR, and activate only the services you currently offer.</p>
          {priceMessage && <p className="text-sm font-bold text-[#1B4D3E]" role="status">{priceMessage}</p>}
          {isLoadingPrices ? (
            <p role="status" className="rounded-xl bg-white p-5 text-sm text-stone-600">Loading service catalog…</p>
          ) : servicePrices.length === 0 ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
              No active platform stitching services are configured yet. Ask an administrator to add the service catalog before setting your rates.
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
            {servicePrices.map((item, index) => (
              <article key={item.id} className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
                <h3 className="font-black">{lang === 'hi' ? item.nameHi : item.nameEn}</h3>
                <p className="text-sm text-stone-600">Allowed: ₹{item.priceMin}–₹{item.priceMax}</p>
                <label className="block text-sm font-bold">Price (₹)
                  <input
                    inputMode="numeric"
                    type="number"
                    min={item.priceMin ?? 1}
                    max={item.priceMax ?? 100000}
                    step="0.01"
                    value={item.price ?? ''}
                    onChange={event => setServicePrices(current => current.map((row, rowIndex) => rowIndex === index ? { ...row, price: event.target.value } : row))}
                    className="mt-2 min-h-12 w-full rounded-xl border border-stone-300 px-4 text-lg"
                  />
                </label>
                <label className="flex min-h-12 items-center gap-3 text-sm font-bold">
                  <input
                    type="checkbox"
                    checked={Boolean(item.isActive)}
                    onChange={event => setServicePrices(current => current.map((row, rowIndex) => rowIndex === index ? { ...row, isActive: event.target.checked } : row))}
                    className="h-5 w-5"
                  />
                  Active
                </label>
              </article>
            ))}
            </div>
          )}
          {servicePrices.length > 0 && (
            <button type="button" onClick={() => void saveServicePrices()} disabled={isLoadingPrices || isSavingPrices} className="min-h-12 rounded-xl bg-[#1B4D3E] px-6 font-black text-white disabled:opacity-50">
              {isSavingPrices ? 'Saving…' : lang === 'hi' ? 'सेव करें' : 'Save prices'}
            </button>
          )}
        </section>
      )}

      {/* TAB 1: NEW REQUESTS & CUSTOM BIDS */}
      {activeTabSub === 'requests' && (
        <div className="space-y-8">
          {/* Incoming Direct Orders */}
          <div className="space-y-4">
            <h3 className="font-extrabold text-lg text-stone-900">Direct Customer Booking Requests ({newRequests.length})</h3>

            {newRequests.length === 0 ? (
              <p className="text-xs text-stone-400 bg-white p-6 rounded-2xl border border-stone-200 text-center">
                No new direct order requests pending right now.
              </p>
            ) : (
              newRequests.map(ord => (
                <div key={ord.id} className="bg-white p-6 rounded-3xl border border-stone-200 shadow-md space-y-4">
                  <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                    <div>
                      <span className="font-bold text-xs text-[#D9534F]">{ord.orderNumber}</span>
                      <h4 className="font-black text-base text-stone-900">{ord.designTitle}</h4>
                      <p className="text-xs text-stone-500">Customer: <strong>{ord.customerName}</strong> (📍 {ord.customerVillage} — Approx Location)</p>
                    </div>
                    <span className="font-extrabold text-xl text-[#1B4D3E]">₹{ord.price}</span>
                  </div>

                  <div className="bg-amber-50/80 p-3.5 rounded-2xl border border-amber-200 text-xs space-y-1 text-amber-950 font-medium">
                    <div className="flex items-center gap-1.5 font-extrabold text-amber-900">
                      <Lock className="w-3.5 h-3.5 text-amber-700" />
                      <span>गोपनीयता सुरक्षा (Contact Privacy Protected):</span>
                    </div>
                    <p>
                      Customer phone and order details are shared after you accept this request.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-stone-50 p-3 rounded-2xl font-bold text-stone-700">
                    <div>
                      <span className="block text-stone-400 text-[10px] uppercase">Fabric</span>
                      <span>Customer-provided</span>
                    </div>
                    <div>
                      <span className="block text-stone-400 text-[10px] uppercase">Required Completion Date</span>
                      <span>{ord.requiredDate}</span>
                    </div>
                  </div>

                  {/* TOUCH ACTION BUTTONS */}
                  <div className="flex gap-3 pt-2">
                    <button
                      disabled={savingOrderId === ord.id}
                      onClick={() => void saveOrderTransition(ord.id, 'accepted', 'Tailor accepted order')}
                      className="flex-1 py-3 bg-[#1B4D3E] hover:bg-[#133A2E] text-white font-extrabold text-xs rounded-xl shadow transition flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle className="w-4 h-4" />
                      <span>{t('acceptOrder')} & Unlock Contact 🔓</span>
                    </button>

                    <button
                      disabled={savingOrderId === ord.id}
                      onClick={() => void saveOrderTransition(ord.id, 'requested', 'Sakhi declined the request')}
                      className="py-3 px-5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl transition"
                    >
                      {t('declineOrder')}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Custom Village Bidding Requests */}
          <div className="space-y-4 pt-6 border-t border-stone-200">
            <h3 className="font-extrabold text-lg text-stone-900 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-500" />
              <span>Custom Photo Design Requests in {tailor.village} ({villageRequests.length})</span>
            </h3>

            {villageRequests.map(req => (
              <div key={req.id} className="bg-white p-5 rounded-3xl border border-amber-200 shadow-md flex flex-col sm:flex-row items-start justify-between gap-4">
                <div className="flex gap-4">
                  <img src={imageSource(req.referenceImage)} alt={req.requestTitle} className="w-20 h-24 rounded-2xl object-cover" />
                  <div className="space-y-1">
                    <span className="bg-amber-100 text-amber-900 font-bold text-[9px] px-2 py-0.5 rounded uppercase">{req.clothingCategory}</span>
                    <h4 className="font-bold text-sm text-stone-900">{req.requestTitle}</h4>
                    <p className="text-xs text-stone-500">From {req.customerName} ({req.customerVillage})</p>
                    <p className="text-xs text-stone-600 font-medium italic">"{req.specialInstructions}"</p>
                  </div>
                </div>

                <button
                  onClick={() => setQuoteModalReqId(req.id)}
                  className="w-full sm:w-auto px-5 py-3 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl shadow"
                >
                  {t('submitQuote')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: ACTIVE ORDERS WORKFLOW STATUS UPDATER */}
      {activeTabSub === 'active' && (
        <div className="space-y-6">
          <h3 className="font-extrabold text-lg text-stone-900">Active Work Orders ({activeOrders.length})</h3>
          {orderActionError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{orderActionError}</p>}

          {activeOrders.length === 0 ? (
            <p className="text-xs text-stone-400 bg-white p-6 rounded-2xl border border-stone-200 text-center">
              No active orders in progress right now.
            </p>
          ) : (
            activeOrders.map(ord => (
              <div key={ord.id} className="bg-white p-6 rounded-3xl border border-stone-200 shadow-md space-y-4">
                <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                  <div>
                    <span className="font-bold text-xs text-stone-400">{ord.orderNumber}</span>
                    <h4 className="font-extrabold text-base text-stone-900">{ord.designTitle}</h4>
                    <p className="text-xs text-stone-500">
                      Customer: <strong>{ord.customerName}</strong> ({ord.customerVillage}) • <a href={`tel:${ord.customerPhone}`} className="text-[#D9534F] underline font-bold">Call Customer</a> • <span className="text-[#1B4D3E] font-extrabold">Required date: {ord.requiredDate}</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="font-black text-xl text-[#D9534F] block">₹{ord.price}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded uppercase inline-block bg-emerald-100 text-emerald-800">
                      {ord.paymentStatus === 'fully_paid'
                        ? '✅ Fully Paid'
                        : ord.paymentStatus === 'advance_paid'
                        ? `⚡ Advance ₹${ord.advancePaid} Paid (Due ₹${ord.price - (ord.advancePaid || 0)})`
                        : ord.paymentStatus === 'cash_received'
                          ? 'Cash received'
                          : ord.paymentMethod === 'cod'
                            ? `Cash due ₹${ord.price}`
                            : 'Online payment pending'}
                    </span>
                  </div>
                </div>


                {/* WORKFLOW STATUS STEPPER UPDATE BUTTONS */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-stone-700 block">Update Stitching Stage (Real-Time Customer Notification):</label>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <button
                      disabled={savingOrderId === ord.id || !getAllowedOrderTransitions(ord.status, 'sakhi').includes('fabric_received')}
                      onClick={() => void saveOrderTransition(ord.id, 'fabric_received')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${
                        ord.status === 'fabric_received'
                          ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      1. Fabric Received
                    </button>

                    <button
                      disabled={savingOrderId === ord.id || !getAllowedOrderTransitions(ord.status, 'sakhi').includes('cutting_started')}
                      onClick={() => void saveOrderTransition(ord.id, 'cutting_started')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${
                        ord.status === 'cutting_started'
                          ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      2. Cutting Started
                    </button>

                    <button
                      disabled={savingOrderId === ord.id || !getAllowedOrderTransitions(ord.status, 'sakhi').includes('stitching')}
                      onClick={() => void saveOrderTransition(ord.id, 'stitching')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${
                        ord.status === 'stitching'
                          ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      3. Stitching
                    </button>

                    <button
                      disabled={savingOrderId === ord.id || !getAllowedOrderTransitions(ord.status, 'sakhi').includes('quality_check')}
                      onClick={() => void saveOrderTransition(ord.id, 'quality_check')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${
                        ord.status === 'quality_check'
                          ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      4. Quality Check
                    </button>

                    <button
                      disabled={savingOrderId === ord.id || !getAllowedOrderTransitions(ord.status, 'sakhi').includes('ready')}
                      onClick={() => void saveOrderTransition(ord.id, 'ready')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${
                        ord.status === 'ready'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      5. Ready for Handover
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-stone-100 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-stone-600">
                    {lang === 'hi'
                      ? `वर्तमान स्थिति: ${ORDER_STATUS_LABELS[ord.status].hi}`
                      : `Current status: ${ORDER_STATUS_LABELS[ord.status].en}`}
                  </p>
                  {ord.status === 'ready' && (
                    <button
                      type="button"
                      disabled={savingOrderId === ord.id}
                      onClick={() => void saveOrderTransition(ord.id, 'delivered', 'Order handed over')}
                      className="min-h-11 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                    >
                      {lang === 'hi' ? 'ऑर्डर सौंप दिया' : 'Mark handed over'}
                    </button>
                  )}
                  {ord.status === 'delivered' && ord.paymentMethod === 'cod' && ord.paymentStatus === 'cash_pending' && (
                    <button
                      type="button"
                      disabled={savingOrderId === ord.id}
                      onClick={() => void saveCashReceipt(ord.id)}
                      className="min-h-11 rounded-xl border border-emerald-700 px-5 py-2.5 text-sm font-bold text-emerald-800 disabled:opacity-50"
                    >
                      {lang === 'hi' ? 'नकद भुगतान मिलने की पुष्टि करें' : 'Confirm cash received'}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: PRICING & MULTIPLE DESIGN CATALOG EDITOR */}
      {activeTabSub === 'catalog' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-black text-xl text-stone-900">
                {lang === 'hi' ? 'मेरी सिलाई डिज़ाइन दर सूची (Design Catalog)' : 'My Stitching Design Catalog & Rates'}
              </h3>
              <p className="text-xs text-stone-500">
                {lang === 'hi'
                  ? `${tailorDesigns.length} डिज़ाइन सूचीबद्ध • अपने सभी डिज़ाइन, फोटो, विवरण और दरें जोड़ें`
                  : `${tailorDesigns.length} designs listed • Add as many styles, photos, details, and prices as you offer`}
              </p>
            </div>
            <button
              onClick={() => {
                setDesignSaveError('');
                setShowAddDesignModal(true);
              }}
              className="px-5 py-2.5 bg-[#E91E63] hover:bg-[#D81B60] text-white font-extrabold text-xs rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-pink-500/25 transition active:scale-95"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{lang === 'hi' ? '+ नया डिज़ाइन जोड़ें' : '+ Add New Design'}</span>
            </button>
          </div>

          <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="font-extrabold text-stone-900">
                  {lang === 'hi' ? 'मेरे काम की फोटो गैलरी' : 'Portfolio photo gallery'}
                </h4>
                <p className="mt-1 text-xs text-stone-500">
                  {lang === 'hi'
                    ? 'यहाँ जोड़ी गई तस्वीरें आपकी सार्वजनिक दर्जी प्रोफ़ाइल पर दिखेंगी।'
                    : 'Photos added here appear in your public tailor profile.'}
                </p>
              </div>
              <label className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white transition ${
                isSavingGalleryImage ? 'cursor-wait bg-stone-400' : 'bg-[#1B4D3E] hover:bg-[#133A2E]'
              }`}>
                <PlusCircle className="h-4 w-4" />
                <span>
                  {isSavingGalleryImage
                    ? (lang === 'hi' ? 'फोटो जोड़ रहे हैं…' : 'Adding photo…')
                    : (lang === 'hi' ? 'गैलरी से फोटो चुनें' : 'Choose from gallery')}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAddGalleryImage}
                  className="sr-only"
                  disabled={isSavingGalleryImage}
                  aria-label={lang === 'hi' ? 'गैलरी से फोटो चुनें' : 'Choose a portfolio photo from your device'}
                />
              </label>
            </div>

            {galleryError && <p role="alert" className="mt-3 text-xs font-semibold text-red-600">{galleryError}</p>}
            {tailorGalleryImages.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-stone-200 bg-stone-50 p-5 text-center text-xs text-stone-500">
                {lang === 'hi' ? 'अभी कोई फोटो नहीं है। अपने सिलाई के काम की पहली फोटो जोड़ें।' : 'No photos yet. Add a photo of your stitching work to get started.'}
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {tailorGalleryImages.map((image, index) => (
                  <div key={`${index}-${image.slice(0, 32)}`} className="group relative aspect-square overflow-hidden rounded-xl bg-stone-100">
                    <img src={imageSource(image)} alt={`Portfolio work ${index + 1}`} className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => handleDeleteGalleryImage(index)}
                      disabled={deletingGalleryImageIndex === index}
                      className="absolute right-2 top-2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-red-600/90 text-white shadow transition hover:bg-red-700 disabled:cursor-wait disabled:opacity-60 sm:opacity-0 sm:group-hover:opacity-100"
                      aria-label={lang === 'hi' ? `फोटो ${index + 1} हटाएँ` : `Remove portfolio photo ${index + 1}`}
                      title={lang === 'hi' ? 'फोटो हटाएँ' : 'Remove photo'}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* DESIGN CATALOG GRID */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {tailorDesigns.map(d => (
              <div key={d.id} className="bg-white rounded-3xl border border-stone-200 shadow-md hover:shadow-xl transition overflow-hidden flex flex-col justify-between group">
                <div>
                  <div className="relative h-44 overflow-hidden bg-stone-100">
                    <img src={imageSource(d.image)} alt={d.title} className="w-full h-full object-cover group-hover:scale-105 transition" />
                    <div className="absolute top-3 left-3 bg-[#2A1B3D]/80 backdrop-blur-md text-white font-extrabold text-[10px] px-2.5 py-0.5 rounded-full shadow">
                      {d.categoryName}
                    </div>
                    <button
                      onClick={() => deleteDesign(d.id)}
                      className="absolute top-3 right-3 p-2 bg-red-600/90 hover:bg-red-600 text-white rounded-full shadow transition"
                      title="Delete Design"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-4 space-y-2">
                    <h4 className="font-black text-base text-[#2A1B3D]">{lang === 'hi' ? (d.titleHi || d.title) : d.title}</h4>
                    <p className="text-xs text-stone-600 line-clamp-2 leading-relaxed">{d.description}</p>
                  </div>
                </div>

                <div className="p-4 bg-stone-50 border-t border-stone-100 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-stone-400 font-bold block">{lang === 'hi' ? 'अंतिम डिज़ाइन मूल्य' : 'Final design price'}</span>
                    <span className="font-black text-lg text-[#E91E63]">₹{d.price}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-stone-400 font-bold block">{lang === 'hi' ? 'समय' : 'Turnaround'}</span>
                    <span className="font-extrabold text-xs text-stone-800">~{d.estDays} {lang === 'hi' ? 'दिन' : 'Days'}</span>
                  </div>
                </div>
                <div className="space-y-2 border-t border-stone-100 p-4">
                  <label htmlFor={`design-service-${d.id}`} className="block text-[10px] font-bold text-stone-600">Linked active stitching service</label>
                  <select
                    id={`design-service-${d.id}`}
                    value={d.serviceId || ''}
                    disabled={savingDesignLinkId === d.id}
                    onChange={event => void handleDesignServiceChange(d.id, event.target.value)}
                    className="min-h-10 w-full rounded-lg border border-stone-300 bg-white px-2 text-xs"
                  >
                    <option value="">Design price only (no linked service)</option>
                    {activeServicePrices.map(item => (
                      <option key={item.id} value={item.id}>{item.nameEn} — ₹{item.price}</option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
          {designLinkError && <p role="alert" className="text-xs font-semibold text-red-700">{designLinkError}</p>}
        </div>
      )}

      {/* TAB 4: EARNINGS DASHBOARD */}
      {activeTabSub === 'earnings' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white p-6 rounded-3xl border border-stone-200 shadow-md space-y-1">
              <span className="text-xs font-bold text-stone-400 uppercase">{t('earningsTitle')}</span>
              <p className="text-3xl font-black text-emerald-700">₹{totalEarned}</p>
              <span className="text-[10px] text-stone-400 block">Based on completed orders and the server-calculated Sakhi share.</span>
            </div>
            <div className="bg-white p-6 rounded-3xl border border-stone-200 shadow-md space-y-1">
              <span className="text-xs font-bold text-stone-400 uppercase">{t('completedOrders')}</span>
              <p className="text-3xl font-black text-stone-900">{completedOrders.length + tailor.completedOrdersCount}</p>
              <span className="text-[10px] text-stone-400 block">Delivered on time</span>
            </div>
          </div>
        </div>
      )}

      {/* SUBMIT QUOTE MODAL */}
      {quoteModalReqId && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <h3 className="font-bold text-base text-stone-900">Send Price & ETA Quote</h3>
            <form onSubmit={handleSendQuote} className="space-y-3 text-xs">
              <div>
                <label htmlFor="quotePrice" className="block font-bold text-stone-700 mb-1">Your Stitching Price (₹)</label>
                <input
                  id="quotePrice"
                  name="quotePrice"
                  type="number"
                  value={quotePrice}
                  onChange={e => setQuotePrice(Number(e.target.value))}
                  className="w-full bg-stone-50 border border-stone-300 rounded-xl p-2.5 font-bold"
                  required
                />
              </div>

              <div>
                <label htmlFor="quoteDays" className="block font-bold text-stone-700 mb-1">Estimated Days</label>
                <input
                  id="quoteDays"
                  name="quoteDays"
                  type="number"
                  value={quoteDays}
                  onChange={e => setQuoteDays(Number(e.target.value))}
                  className="w-full bg-stone-50 border border-stone-300 rounded-xl p-2.5 font-bold"
                  required
                />
              </div>

              <div>
                <label htmlFor="quoteNote" className="block font-bold text-stone-700 mb-1">Note for Customer</label>
                <input
                  id="quoteNote"
                  name="quoteNote"
                  type="text"
                  value={quoteNote}
                  onChange={e => setQuoteNote(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-300 rounded-xl p-2.5 font-medium"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setQuoteModalReqId(null)} className="flex-1 py-2.5 border rounded-xl font-bold">Cancel</button>
                <button type="submit" className="flex-1 py-2.5 bg-[#1B4D3E] text-white rounded-xl font-bold shadow">Send Quote</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD CATALOG DESIGN MODAL WITH IMAGE, DESCRIPTION & PRICE */}
      {showAddDesignModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-5 border border-pink-100 max-h-[90vh] overflow-y-auto">
            <div className="text-center space-y-1">
              <h3 className="font-black text-xl text-[#2A1B3D]">
                {lang === 'hi' ? 'नया सिलाई डिज़ाइन जोड़ें' : 'Add New Design Catalog'}
              </h3>
              <p className="text-xs text-stone-500">
                {lang === 'hi' ? 'डिज़ाइन का नाम, फोटो, अंतिम मूल्य और विवरण भरें' : 'Enter design title, photo, final price & description'}
              </p>
            </div>

            <form onSubmit={handleCreateDesign} className="space-y-4 text-xs font-bold">
              <div>
                <label htmlFor="newDesignTitle" className="block text-stone-700 mb-1">
                  {lang === 'hi' ? 'डिज़ाइन का नाम (Design Title)' : 'Design Title'}
                </label>
                <input
                  id="newDesignTitle"
                  name="newDesignTitle"
                  type="text"
                  placeholder={lang === 'hi' ? 'उदा. प्रिंसेस कट ब्लाउज / डिजाइनर सूट' : 'e.g. Designer Cutwork Blouse'}
                  value={designTitle}
                  onChange={e => setDesignTitle(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-sm text-[#2A1B3D]"
                  required
                />
              </div>

              <div>
                <label htmlFor="newDesignService" className="block text-stone-700 mb-1">Related active stitching service</label>
                <select
                  id="newDesignService"
                  value={designServiceId}
                  onChange={event => {
                    const selected = activeServicePrices.find(item => item.id === event.target.value);
                    setDesignServiceId(event.target.value);
                    if (selected) setDesignCategory(selected.nameEn);
                  }}
                  className="w-full rounded-2xl border border-stone-200 bg-stone-50 p-3 text-xs"
                >
                  <option value="">No linked service — use this design's final price</option>
                  {activeServicePrices.map(item => (
                    <option key={item.id} value={item.id}>{item.nameEn} — ₹{item.price}</option>
                  ))}
                </select>
                {activeServicePrices.length === 0 && (
                  <p className="mt-1 text-[10px] font-medium text-stone-500">Configure an active service and rate in My prices first.</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="newDesignCategory" className="block text-stone-700 mb-1">
                    {lang === 'hi' ? 'श्रेणी (Category)' : 'Category'}
                  </label>
                  <input
                    id="newDesignCategory"
                    name="newDesignCategory"
                    type="text"
                    value={designCategory}
                    onChange={e => setDesignCategory(e.target.value)}
                    list="designCategoryOptions"
                    placeholder={lang === 'hi' ? 'अपनी सेवा श्रेणी लिखें' : 'Enter your service category'}
                    className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-[#2A1B3D] font-bold"
                  />
                  <datalist id="designCategoryOptions">
                    <option value="Blouse Stitching" />
                    <option value="Suit & Salwar Stitching" />
                    <option value="Dress & Kurti" />
                    <option value="Kids" />
                    <option value="Alterations" />
                    <option value="Custom Design" />
                  </datalist>
                </div>

                <div>
                  <label htmlFor="newDesignPrice" className="block text-stone-700 mb-1">
                    {lang === 'hi' ? 'अंतिम डिज़ाइन मूल्य (₹)' : 'Final design price (₹)'}
                  </label>
                  <input
                    id="newDesignPrice"
                    name="newDesignPrice"
                    type="number"
                    min="1"
                    max="100000"
                    step="0.01"
                    value={designPrice}
                    onChange={e => setDesignPrice(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-[#2A1B3D]"
                    required
                  />
                </div>
              </div>
              <p className="text-[10px] font-medium text-stone-500">A saved design price is the final per-piece price. It replaces the linked service rate; it is not added to it.</p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="newDesignDays" className="block text-stone-700 mb-1">
                    {lang === 'hi' ? 'अनुमानित दिन (Days)' : 'Est. Completion Days'}
                  </label>
                  <input
                    id="newDesignDays"
                    name="newDesignDays"
                    type="number"
                    value={designDays}
                    onChange={e => setDesignDays(Number(e.target.value))}
                    className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-[#2A1B3D]"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="designImageFile" className="block text-stone-700 mb-1">
                    {lang === 'hi' ? 'डिज़ाइन फोटो' : 'Design photo'}
                  </label>
                  <input
                    id="designImageFile"
                    name="designImageFile"
                    type="file"
                    accept="image/*"
                    disabled={isPreparingDesignImage}
                    onChange={async e => {
                      const file = e.currentTarget.files?.[0];
                      if (!file) return;
                      e.currentTarget.value = '';
                      try {
                        setDesignImageError('');
                        setDesignImage('');
                        setIsPreparingDesignImage(true);
                        const image = await profileImageFileToDataUrl(file);
                        setDesignImage(image);
                      } catch (error) {
                        setDesignImage('');
                        setDesignImageError(error instanceof Error ? error.message : 'Image could not be prepared');
                      } finally {
                        setIsPreparingDesignImage(false);
                      }
                    }}
                    className="w-full text-xs text-stone-600 file:mr-2 file:rounded-lg file:border-0 file:bg-pink-50 file:px-3 file:py-2 file:text-xs file:font-bold file:text-[#D43A72]"
                  />
                  {isPreparingDesignImage && (
                    <p className="mt-1 text-xs font-semibold text-stone-500">
                      {lang === 'hi' ? 'फोटो तैयार हो रही है…' : 'Preparing selected photo…'}
                    </p>
                  )}
                  <input
                    id="newDesignImage"
                    name="newDesignImage"
                    type="text"
                    value={designImage}
                    onChange={e => {
                      setDesignImage(e.target.value);
                      setDesignImageError('');
                    }}
                    disabled={isPreparingDesignImage}
                    className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-[#2A1B3D]"
                    aria-label={lang === 'hi' ? 'या फोटो URL दर्ज करें' : 'Or enter an image URL'}
                  />
                  {designImageError && <p role="alert" className="mt-1 text-xs font-semibold text-red-600">{designImageError}</p>}
                  {designImage ? (
                    <img
                      src={designImage}
                      alt={lang === 'hi' ? 'डिज़ाइन फोटो का पूर्वावलोकन' : 'Design image preview'}
                      className="mt-2 h-64 w-full rounded-lg border border-stone-200 bg-stone-50 object-contain"
                      onError={() => {
                        setDesignImageError(lang === 'hi' ? 'फोटो URL लोड नहीं हो सका।' : 'The selected image could not be loaded.');
                      }}
                    />
                  ) : (
                    <div className="mt-2 flex h-64 items-center justify-center rounded-lg border border-dashed border-stone-300 bg-stone-50 text-center text-xs font-medium text-stone-500">
                      {lang === 'hi' ? 'चुनी गई फोटो का पूर्वावलोकन यहां दिखेगा' : 'Your selected photo preview will appear here'}
                    </div>
                  )}
                </div>
              </div>

              {/* SAMPLE PHOTO SELECTOR PRESETS */}
              <div className="space-y-1.5">
                <label className="block text-[11px] text-stone-500">
                  {lang === 'hi' ? 'या फोटो सैंपल चुनें (Sample Photos):' : 'Or Pick Sample Photo:'}
                </label>
                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    disabled={isPreparingDesignImage}
                    onClick={() => {
                      setDesignImageError('');
                      setDesignImage('https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=600&auto=format&fit=crop&q=80');
                    }}
                    className="p-1 border rounded-xl hover:border-[#E91E63] overflow-hidden text-[10px] text-center"
                  >
                    👚 Blouse
                  </button>
                  <button
                    type="button"
                    disabled={isPreparingDesignImage}
                    onClick={() => {
                      setDesignImageError('');
                      setDesignImage('https://images.unsplash.com/photo-1583391733956-3750e0ff4e8b?w=600&auto=format&fit=crop&q=80');
                    }}
                    className="p-1 border rounded-xl hover:border-[#E91E63] overflow-hidden text-[10px] text-center"
                  >
                    👗 Suit
                  </button>
                  <button
                    type="button"
                    disabled={isPreparingDesignImage}
                    onClick={() => {
                      setDesignImageError('');
                      setDesignImage('https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?w=600&auto=format&fit=crop&q=80');
                    }}
                    className="p-1 border rounded-xl hover:border-[#E91E63] overflow-hidden text-[10px] text-center"
                  >
                    👘 Dress
                  </button>
                  <button
                    type="button"
                    disabled={isPreparingDesignImage}
                    onClick={() => {
                      setDesignImageError('');
                      setDesignImage('https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?w=600&auto=format&fit=crop&q=80');
                    }}
                    className="p-1 border rounded-xl hover:border-[#E91E63] overflow-hidden text-[10px] text-center"
                  >
                    🧒 Kids
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="newDesignDesc" className="block text-stone-700 mb-1">
                  {lang === 'hi' ? 'विवरण एवं विशेषताएं (Description & Details)' : 'Description & Details'}
                </label>
                <textarea
                  id="newDesignDesc"
                  name="newDesignDesc"
                  rows={2}
                  placeholder={lang === 'hi' ? 'उदा. बैक नेक डोरी, प्रिंसेंस कट, अस्तर/लाइनिंग के साथ' : 'e.g. Princess cut blouse with back neck dori & lining'}
                  value={designDesc}
                  onChange={e => setDesignDesc(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-[#2A1B3D] font-medium"
                ></textarea>
              </div>

              {designSaveError && <p role="alert" className="text-sm font-semibold text-red-600">{designSaveError}</p>}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddDesignModal(false)}
                  className="flex-1 py-3.5 border border-stone-300 rounded-2xl font-black text-stone-600 hover:bg-stone-50"
                >
                  {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  data-add-another="true"
                  disabled={isPreparingDesignImage || !designImage.trim()}
                  className="flex-1 py-3.5 border border-[#D43A72] text-[#D43A72] font-black rounded-2xl transition hover:bg-pink-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {lang === 'hi' ? 'सहेजें और अगला जोड़ें' : 'Save & Add Another'}
                </button>
                <button
                  type="submit"
                  disabled={isPreparingDesignImage || !designImage.trim()}
                  className="flex-1 py-3.5 bg-[#E91E63] hover:bg-[#D81B60] text-white font-black rounded-2xl shadow-lg shadow-pink-500/25 transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {lang === 'hi' ? 'डिज़ाइन सहेजें (Save Design)' : 'Save Design Catalog'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT TAILOR PROFILE MODAL */}
      {showEditProfileModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-5 border border-amber-200 max-h-[90vh] overflow-y-auto">
            <div className="text-center space-y-1">
              <h3 className="font-black text-xl text-stone-900">
                {lang === 'hi' ? 'दर्जी प्रोफ़ाइल संपादित करें' : 'Edit Tailor Profile'}
              </h3>
              <p className="text-xs text-stone-500">
                {lang === 'hi' ? 'नाम, स्थान, शुरुआती सिलाई दर एवं अनुभव विवरण बदलें' : 'Update your personal details, stitching base rate & bio'}
              </p>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4 text-xs font-bold">
              <div>
                <label htmlFor="editProfileName" className="block text-stone-700 mb-1">
                  {lang === 'hi' ? 'पूरा नाम (Full Name)' : 'Full Name'}
                </label>
                <input
                  id="editProfileName"
                  name="editProfileName"
                  type="text"
                  value={profileName}
                  onChange={e => setProfileName(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-sm text-stone-900"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="editProfilePhone" className="block text-stone-700 mb-1">
                    {lang === 'hi' ? 'मोबाइल नंबर (Phone)' : 'Phone Number'}
                  </label>
                  <input
                    id="editProfilePhone"
                    name="editProfilePhone"
                    type="tel"
                    value={profilePhone}
                    onChange={e => setProfilePhone(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-stone-900"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="editProfileStartingPrice" className="block text-stone-700 mb-1">
                    {lang === 'hi' ? 'शुरुआती सिलाई दर (₹)' : 'Starting Rate (₹)'}
                  </label>
                  <input
                    id="editProfileStartingPrice"
                    name="editProfileStartingPrice"
                    type="number"
                    value={profileStartingPrice}
                    onChange={e => setProfileStartingPrice(Number(e.target.value))}
                    className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-stone-900"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="editProfileVillage" className="block text-stone-700 mb-1">
                    {lang === 'hi' ? 'गाँव / शहर (Village)' : 'Village / Location'}
                  </label>
                  <input
                    id="editProfileVillage"
                    name="editProfileVillage"
                    type="text"
                    value={profileVillage}
                    onChange={e => setProfileVillage(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-stone-900"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="editProfileDistrict" className="block text-stone-700 mb-1">
                    {lang === 'hi' ? 'ज़िला (District)' : 'District'}
                  </label>
                  <input
                    id="editProfileDistrict"
                    name="editProfileDistrict"
                    type="text"
                    value={profileDistrict}
                    onChange={e => setProfileDistrict(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-stone-900"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="editProfileExperience" className="block text-stone-700 mb-1">
                    {lang === 'hi' ? 'अनुभव (वर्ष)' : 'Experience (Years)'}
                  </label>
                  <input
                    id="editProfileExperience"
                    name="editProfileExperience"
                    type="number"
                    value={profileExperience}
                    onChange={e => setProfileExperience(Number(e.target.value))}
                    className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-stone-900"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="editProfileAddress" className="block text-stone-700 mb-1">
                    {lang === 'hi' ? 'पता / लैंडमार्क' : 'Address / Landmark'}
                  </label>
                  <input
                    id="editProfileAddress"
                    name="editProfileAddress"
                    type="text"
                    value={profileAddress}
                    onChange={e => setProfileAddress(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-stone-900"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="editFullHomeAddress" className="block text-stone-700 mb-1">
                  {lang === 'hi' ? 'पूरा घर का पता (ऑर्डर स्वीकार करने के बाद ही ग्राहक को दिखेगा)' : 'Full home address (shown to a customer only after you accept the order)'}
                </label>
                <textarea
                  id="editFullHomeAddress"
                  name="editFullHomeAddress"
                  value={fullHomeAddress}
                  onChange={event => setFullHomeAddress(event.target.value)}
                  minLength={5}
                  maxLength={500}
                  rows={2}
                  className="w-full rounded-2xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-900"
                />
              </div>
              {addressSaveError && <p role="alert" className="text-sm font-semibold text-red-700">{addressSaveError}</p>}

              <div>
                <label htmlFor="editProfileSkills" className="block text-stone-700 mb-1">
                  {lang === 'hi' ? 'विशेषज्ञता कौशल (Skills, comma separated)' : 'Specialized Skills (Comma separated)'}
                </label>
                <input
                  id="editProfileSkills"
                  name="editProfileSkills"
                  type="text"
                  placeholder="उदा. प्रिंसेंस कट, राजपूती सूट, अल्टरेशन"
                  value={profileSkills}
                  onChange={e => setProfileSkills(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-stone-900"
                />
              </div>

              <div>
                <label htmlFor="editProfileAvatar" className="block text-stone-700 mb-1">
                  {lang === 'hi' ? 'प्रोफ़ाइल फोटो URL' : 'Profile Avatar URL'}
                </label>
                <input
                  id="editProfileAvatar"
                  name="editProfileAvatar"
                  type="text"
                  value={profileAvatar}
                  onChange={e => setProfileAvatar(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-stone-900"
                />
              </div>

              <div>
                <label htmlFor="editProfileBio" className="block text-stone-700 mb-1">
                  {lang === 'hi' ? 'विशेषज्ञता एवं विवरण (About Bio)' : 'Bio / Short Introduction'}
                </label>
                <textarea
                  id="editProfileBio"
                  name="editProfileBio"
                  rows={3}
                  value={profileBio}
                  onChange={e => setProfileBio(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-stone-900 font-medium"
                ></textarea>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditProfileModal(false)}
                  className="flex-1 py-3.5 border border-stone-300 rounded-2xl font-black text-stone-600 hover:bg-stone-50 flex items-center justify-center gap-1.5"
                >
                  <XCircle className="w-4 h-4" />
                  <span>{lang === 'hi' ? 'रद्द करें' : 'Cancel'}</span>
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3.5 bg-[#1B4D3E] hover:bg-[#133A2E] text-white font-black rounded-2xl shadow-lg transition active:scale-95 flex items-center justify-center gap-1.5"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>{lang === 'hi' ? 'प्रोफ़ाइल सहेजें' : 'Save Profile Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
