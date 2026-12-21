import React, { useEffect, useState } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { ProfilePhotoControl } from '../../components/common/ProfilePhotoControl';
import {
  LayoutDashboard,
  Users,
  UserCheck,
  Package,
  AlertTriangle,
  MapPin,
  Layers,
  Star,
  Bell,
  BarChart3,
  Settings,
  ShieldCheck,
  CheckCircle,
  XCircle,
  Lock
} from 'lucide-react';
import { getAllowedOrderTransitions, ORDER_STATUS_LABELS, type OrderStatus } from '../../types';
import {
  broadcastNotificationApi,
  fetchAdminStats,
  fetchAdminServiceCatalogApi,
  saveAdminServiceCatalogApi,
  type AdminServiceCatalogInput,
  type AdminServiceCatalogItem,
  type AdminStats
} from '../../services/api';
import { imageSource } from '../../utils/imageSource';

interface AdminDashboardPageProps {
  setActiveTab: (tab: string) => void;
}

type AdminTab =
  | 'dashboard'
  | 'tailors'
  | 'customers'
  | 'orders'
  | 'complaints'
  | 'locations'
  | 'categories'
  | 'reviews'
  | 'notifications'
  | 'analytics'
  | 'settings';

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = () => {
  const {
    tailors,
    orders,
    categories,
    locations,
    customers,
    complaints,
    reviews,
    verifyTailor,
    addVillageToDistrict,
    addDistrictToState,
    addState,
    sendNotification,
    toggleBlockUser,
    resolveComplaint,
    deleteReview,
    updateOrderStatus
  } = useData();
  const { currentUser } = useAuth();
  const { lang } = useLanguage();

  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>('dashboard');
  const [tailorVerificationError, setTailorVerificationError] = useState<string | null>(null);
  const [verifyingTailorId, setVerifyingTailorId] = useState<string | null>(null);
  const [adminStats, setAdminStats] = useState<AdminStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [orderActionError, setOrderActionError] = useState('');
  const [reviewActionError, setReviewActionError] = useState('');
  const [savingOrderId, setSavingOrderId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadStats = async () => {
      try {
        const stats = await fetchAdminStats();
        if (active) {
          setAdminStats(stats);
          setStatsError(null);
        }
      } catch (error) {
        if (active) {
          console.error('Could not load admin dashboard statistics:', error);
          setAdminStats(null);
          setStatsError('Could not load dashboard statistics');
        }
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void loadStats();
    };

    void loadStats();
    const intervalId = window.setInterval(() => void loadStats(), 30_000);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, []);

  // Filters & State
  const [tailorSubFilter, setTailorSubFilter] = useState<'all' | 'pending' | 'verified' | 'suspended'>('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');

  const [serviceCatalog, setServiceCatalog] = useState<AdminServiceCatalogItem[]>([]);
  const [serviceCatalogLoading, setServiceCatalogLoading] = useState(false);
  const [serviceCatalogError, setServiceCatalogError] = useState('');
  const [serviceCatalogSaving, setServiceCatalogSaving] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [serviceDraft, setServiceDraft] = useState({
    name: { en: '', hi: '', mr: '' },
    category: '',
    priceMin: '',
    priceMax: '',
    estimatedDays: '',
    isActive: true
  });

  // Location Form
  const [targetStateId, setTargetStateId] = useState('up');
  const [targetDistId, setTargetDistId] = useState('lucknow');
  const [newVillageName, setNewVillageName] = useState('');
  const [newDistrictName, setNewDistrictName] = useState('');
  const [newStateName, setNewStateName] = useState('');
  const [locationMutationError, setLocationMutationError] = useState('');
  const [locationMutationLoading, setLocationMutationLoading] = useState(false);

  // Broadcast Form
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [broadcastRole, setBroadcastRole] = useState<'all' | 'customer' | 'tailor'>('all');
  const [broadcastSent, setBroadcastSent] = useState(false);
  const [broadcastError, setBroadcastError] = useState<string | null>(null);

  // Complaint Modal/Note state
  const [resolvingCmpId, setResolvingCmpId] = useState<string | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');

  // Derived Statistics
  const pendingTailors = tailors.filter(t => !t.isVerified);
  const verifiedTailors = tailors.filter(t => t.isVerified);
  const activeOrders = orders.filter(o => o.status !== 'completed' && o.status !== 'cancelled');
  const openComplaints = complaints.filter(c => c.status !== 'resolved');

  const handleVerifyTailor = async (tailorId: string, isVerified: boolean) => {
    setTailorVerificationError(null);
    setVerifyingTailorId(tailorId);
    try {
      await verifyTailor(tailorId, isVerified);
    } catch (error) {
      setTailorVerificationError(error instanceof Error ? error.message : 'Could not update tailor approval. Please try again.');
    } finally {
      setVerifyingTailorId(null);
    }
  };

  const handleOrderStatusChange = async (orderId: string, status: OrderStatus) => {
    setSavingOrderId(orderId);
    setOrderActionError('');
    try {
      await updateOrderStatus(orderId, status, 'Admin status update');
    } catch (error) {
      setOrderActionError(error instanceof Error ? error.message : 'Order status could not be updated.');
    } finally {
      setSavingOrderId(null);
    }
  };

  const totalVillagesCount = locations.reduce(
    (sum, st) => sum + st.districts.reduce((dSum, d) => dSum + d.villages.length, 0),
    0
  );

  useEffect(() => {
    if (activeAdminTab !== 'categories') return;
    let active = true;
    setServiceCatalogLoading(true);
    setServiceCatalogError('');
    fetchAdminServiceCatalogApi()
      .then(items => { if (active) setServiceCatalog(items); })
      .catch(error => {
        if (active) setServiceCatalogError(error instanceof Error ? error.message : 'Could not load service catalog.');
      })
      .finally(() => { if (active) setServiceCatalogLoading(false); });
    return () => { active = false; };
  }, [activeAdminTab]);

  const resetServiceDraft = () => {
    setServiceDraft({
      name: { en: '', hi: '', mr: '' },
      category: '',
      priceMin: '',
      priceMax: '',
      estimatedDays: '',
      isActive: true
    });
    setEditingServiceId(null);
  };

  const handleSaveService = async (event: React.FormEvent) => {
    event.preventDefault();
    const priceMin = Number(serviceDraft.priceMin);
    const priceMax = Number(serviceDraft.priceMax);
    const estimatedDays = Number(serviceDraft.estimatedDays);
    if (
      !Number.isFinite(priceMin) || priceMin <= 0 ||
      !Number.isFinite(priceMax) || priceMax < priceMin ||
      !Number.isInteger(estimatedDays) || estimatedDays < 1
    ) {
      setServiceCatalogError('Enter a valid positive price range and at least one estimated day.');
      return;
    }

    const input: AdminServiceCatalogInput = {
      name: serviceDraft.name,
      category: serviceDraft.category.trim(),
      priceMin,
      priceMax,
      estimatedDays,
      isActive: serviceDraft.isActive
    };
    setServiceCatalogSaving(true);
    setServiceCatalogError('');
    try {
      const saved = await saveAdminServiceCatalogApi(input, editingServiceId || undefined);
      setServiceCatalog(current => editingServiceId
        ? current.map(item => item.id === saved.id ? saved : item)
        : [saved, ...current]);
      resetServiceDraft();
    } catch (error) {
      setServiceCatalogError(error instanceof Error ? error.message : 'Could not save service catalog entry.');
    } finally {
      setServiceCatalogSaving(false);
    }
  };

  const handleEditService = (service: AdminServiceCatalogItem) => {
    setServiceDraft({
      name: { ...service.name },
      category: service.category,
      priceMin: String(service.priceMin),
      priceMax: String(service.priceMax),
      estimatedDays: String(service.estimatedDays),
      isActive: service.isActive
    });
    setEditingServiceId(service.id);
    setServiceCatalogError('');
  };

  const handleToggleService = async (service: AdminServiceCatalogItem) => {
    setServiceCatalogSaving(true);
    setServiceCatalogError('');
    try {
      const input: AdminServiceCatalogInput = {
        name: service.name,
        category: service.category,
        priceMin: service.priceMin,
        priceMax: service.priceMax,
        estimatedDays: service.estimatedDays,
        isActive: !service.isActive
      };
      const saved = await saveAdminServiceCatalogApi(input, service.id);
      setServiceCatalog(current => current.map(item => item.id === saved.id ? saved : item));
    } catch (error) {
      setServiceCatalogError(error instanceof Error ? error.message : 'Could not update service status.');
    } finally {
      setServiceCatalogSaving(false);
    }
  };

  // Submit Village
  const handleAddVillage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVillageName || locationMutationLoading) return;
    setLocationMutationLoading(true);
    setLocationMutationError('');
    try {
      await addVillageToDistrict(targetStateId, targetDistId, newVillageName);
      setNewVillageName('');
    } catch (error) {
      setLocationMutationError(error instanceof Error ? error.message : 'Village could not be added.');
    } finally {
      setLocationMutationLoading(false);
    }
  };

  // Submit District
  const handleAddDistrict = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDistrictName) return;
    addDistrictToState(targetStateId, newDistrictName);
    setNewDistrictName('');
  };

  // Submit State
  const handleAddState = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStateName) return;
    addState(newStateName);
    setNewStateName('');
  };

  // Submit Broadcast
  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setBroadcastError(null);
    try {
      await broadcastNotificationApi({
        targetRole: broadcastRole,
        titleEn: broadcastTitle,
        titleHi: broadcastTitle,
        messageEn: broadcastMsg,
        messageHi: broadcastMsg
      });
      sendNotification({
        targetRole: broadcastRole,
        titleEn: broadcastTitle,
        titleHi: broadcastTitle,
        messageEn: broadcastMsg,
        messageHi: broadcastMsg,
        type: 'admin'
      });
      setBroadcastSent(true);
      setBroadcastTitle('');
      setBroadcastMsg('');
      setTimeout(() => setBroadcastSent(false), 4000);
    } catch (error) {
      setBroadcastError(error instanceof Error ? error.message : 'Could not send broadcast. Please try again.');
    }
  };

  // Handle Complaint Resolution
  const handleResolveSubmit = (cmpId: string) => {
    resolveComplaint(cmpId, 'resolved', resolutionNote || 'Resolved by SakhiSilai Platform Admin.');
    setResolvingCmpId(null);
    setResolutionNote('');
  };

  const navItems = [
    { id: 'dashboard', label: lang === 'hi' ? 'डैशबोर्ड' : 'Dashboard', icon: LayoutDashboard, badge: null },
    { id: 'tailors', label: lang === 'hi' ? 'दर्जी प्रबंधन' : 'Tailors', icon: UserCheck, badge: pendingTailors.length },
    { id: 'customers', label: lang === 'hi' ? 'ग्राहक' : 'Customers', icon: Users, badge: adminStats?.totalCustomers ?? 0 },
    { id: 'orders', label: lang === 'hi' ? 'ऑर्डर्स' : 'Orders', icon: Package, badge: activeOrders.length },
    { id: 'complaints', label: lang === 'hi' ? 'शिकायतें' : 'Complaints', icon: AlertTriangle, badge: openComplaints.length, highlight: openComplaints.length > 0 },
    { id: 'locations', label: lang === 'hi' ? 'सेवा क्षेत्र (Locations)' : 'Locations', icon: MapPin, badge: null },
    { id: 'categories', label: lang === 'hi' ? 'सिलाई सेवाएं (Stitching Services)' : 'Stitching Services', icon: Layers, badge: serviceCatalog.length },
    { id: 'reviews', label: lang === 'hi' ? 'समीक्षाएं (Reviews)' : 'Reviews', icon: Star, badge: reviews.length },
    { id: 'notifications', label: lang === 'hi' ? 'सूचनाएं (Broadcast)' : 'Notifications', icon: Bell, badge: null },
    { id: 'analytics', label: lang === 'hi' ? 'एनालिटिक्स' : 'Analytics', icon: BarChart3, badge: null },
    { id: 'settings', label: lang === 'hi' ? 'सुरक्षा व सेटिंग्स' : 'Settings & Security', icon: Settings, badge: null }
  ];

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-4 pb-20 pt-2 animate-fade-in">
      {/* BRAND & HEADER BANNER */}
      <div className="bg-linear-to-r from-stone-900 via-stone-800 to-[#2A1B3D] text-white rounded-3xl p-5 sm:p-7 shadow-2xl border border-stone-700 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="bg-amber-500 text-stone-900 font-extrabold text-[10px] px-3 py-1 rounded-full uppercase tracking-wider">
              👑 Platform Super Admin Console
            </span>
            <span className="bg-emerald-500/20 text-emerald-300 font-bold text-[10px] px-2.5 py-0.5 rounded-full border border-emerald-500/30">
              Live DB Sync Active
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-amber-400">
            Sakhi<span className="text-white">Silai</span> Central Control Room
          </h1>
          <p className="text-xs text-stone-300 font-medium mt-1">
            Full platform administration: Tailors approval, rural service expansion, complaint resolution & order monitoring.
          </p>
        </div>

        <div className="flex items-center gap-3 bg-stone-800/80 p-2.5 rounded-2xl border border-stone-700">
          <ProfilePhotoControl className="h-10 w-10" />
          <div className="text-xs">
            <h4 className="font-extrabold text-stone-100">{currentUser.name}</h4>
            <p className="text-[10px] text-amber-400 font-semibold">Chief Admin Manager</p>
          </div>
        </div>
      </div>

      {/* LAYOUT CONTAINER: SIDEBAR + MAIN WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* SIDEBAR NAVIGATION */}
        <aside className="lg:col-span-3 space-y-2">
          {/* Mobile Scrollable Horizontal Bar */}
          <div className="lg:hidden flex overflow-x-auto gap-2 pb-2 scrollbar-none border-b border-stone-200">
            {navItems.map(item => {
              const Icon = item.icon;
              const isActive = activeAdminTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveAdminTab(item.id as AdminTab)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-2xl text-xs font-bold whitespace-nowrap transition ${
                    isActive
                      ? 'bg-[#E91E63] text-white shadow-md'
                      : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.badge !== null && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                        item.highlight ? 'bg-amber-400 text-stone-900 animate-pulse' : isActive ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                  {broadcastError && (
                    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                      {broadcastError}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {/* Desktop Vertical Menu Card */}
          <div className="hidden lg:block bg-white p-3 rounded-3xl border border-stone-200 shadow-md space-y-1">
            <div className="px-3 py-2 text-[11px] font-extrabold text-stone-400 uppercase tracking-wider border-b border-stone-100 mb-1">
              Admin Menu Options
            </div>
            {navItems.map(item => {
              const Icon = item.icon;
              const isActive = activeAdminTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveAdminTab(item.id as AdminTab)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-xs font-black transition ${
                    isActive
                      ? 'bg-[#2A1B3D] text-amber-400 shadow-md'
                      : 'text-stone-700 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-amber-400' : 'text-stone-400'}`} />
                    <span>{item.label}</span>
                  </div>

                  {item.badge !== null && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        item.highlight
                          ? 'bg-red-500 text-white animate-bounce'
                          : isActive
                          ? 'bg-amber-400 text-stone-900'
                          : 'bg-stone-100 text-stone-600'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* MAIN DISPLAY WORKSPACE */}
        <main className="lg:col-span-9 space-y-6">
          {/* ========================================================================= */}
          {/* 1. DASHBOARD & ANALYTICS OVERVIEW */}
          {/* ========================================================================= */}
          {activeAdminTab === 'dashboard' && (
            <div className="space-y-6">
              {/* TOP METRIC CARDS */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white p-4 sm:p-5 rounded-3xl border border-stone-200 shadow-sm space-y-1">
                  <div className="flex justify-between items-center text-stone-400">
                    <span className="text-[11px] font-extrabold uppercase">Total Customers</span>
                    <Users className="w-4 h-4 text-blue-500" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-black text-stone-900">{adminStats?.totalCustomers ?? '—'}</p>
                  <span className={`text-[10px] font-bold block ${statsError ? 'text-red-600' : 'text-emerald-600'}`}>
                    {statsError
                      ? 'Statistics unavailable'
                      : adminStats
                        ? `${adminStats.verifiedCustomerPercentage}% Verified Users`
                        : 'Loading statistics...'}
                  </span>
                </div>

                <div className="bg-white p-4 sm:p-5 rounded-3xl border border-stone-200 shadow-sm space-y-1">
                  <div className="flex justify-between items-center text-stone-400">
                    <span className="text-[11px] font-extrabold uppercase">Verified Tailors</span>
                    <UserCheck className="w-4 h-4 text-emerald-500" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-black text-stone-900">{verifiedTailors.length}</p>
                  <span className="text-[10px] text-amber-600 font-bold block">{pendingTailors.length} pending approval</span>
                </div>

                <div className="bg-white p-4 sm:p-5 rounded-3xl border border-stone-200 shadow-sm space-y-1">
                  <div className="flex justify-between items-center text-stone-400">
                    <span className="text-[11px] font-extrabold uppercase">Total Orders</span>
                    <Package className="w-4 h-4 text-[#E91E63]" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-black text-[#E91E63]">{orders.length}</p>
                  <span className="text-[10px] text-stone-500 font-bold block">{activeOrders.length} currently active</span>
                </div>

                <div className="bg-white p-4 sm:p-5 rounded-3xl border border-stone-200 shadow-sm space-y-1">
                  <div className="flex justify-between items-center text-stone-400">
                    <span className="text-[11px] font-extrabold uppercase">Villages Covered</span>
                    <MapPin className="w-4 h-4 text-amber-600" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-black text-[#1B4D3E]">{totalVillagesCount}</p>
                  <span className="text-[10px] text-stone-400 font-bold block">3 States Active</span>
                </div>
              </div>

              {/* ACTIONABLE ALERT CARDS */}
              {pendingTailors.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 p-4 rounded-3xl flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-black">
                      👩🧵
                    </div>
                    <div>
                      <h4 className="font-black text-xs text-amber-900">
                        {pendingTailors.length} दर्जी प्रोफ़ाइल सत्यापन के लिए लंबित (Pending Approvals)
                      </h4>
                      <p className="text-[11px] text-amber-800 font-medium">
                        New tailor registrations require SakhiSilai Admin verification before appearing to customers.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setActiveAdminTab('tailors');
                      setTailorSubFilter('pending');
                    }}
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs rounded-xl shadow shrink-0"
                  >
                    Review Queue ➔
                  </button>
                </div>
              )}

              {/* QUICK DISPUTE ALERT */}
              {openComplaints.length > 0 && (
                <div className="bg-red-50 border border-red-200 p-4 rounded-3xl flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center font-black">
                      🚨
                    </div>
                    <div>
                      <h4 className="font-black text-xs text-red-900">
                        {openComplaints.length} खुला विवाद / शिकायत समाधान आवश्यक (Open Complaints)
                      </h4>
                      <p className="text-[11px] text-red-800 font-medium">
                        Unresolved order disputes require admin investigation to protect customers and tailors.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setActiveAdminTab('complaints')}
                    className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs rounded-xl shadow shrink-0"
                  >
                    Resolve Disputes ➔
                  </button>
                </div>
              )}

              {/* RECENT ORDERS OVERSIGHT SNAPSHOT */}
              <div className="bg-white p-5 sm:p-6 rounded-3xl border border-stone-200 shadow-md space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-base text-[#2A1B3D] flex items-center gap-2">
                    <Package className="w-5 h-5 text-[#E91E63]" />
                    <span>हाल के सिलाई ऑर्डर्स (Live Order Oversight)</span>
                  </h3>
                  <button
                    onClick={() => setActiveAdminTab('orders')}
                    className="text-xs text-[#E91E63] font-bold hover:underline"
                  >
                    View All ({orders.length})
                  </button>
                </div>

                <div className="divide-y divide-stone-100 text-xs">
                  {orders.slice(0, 5).map(ord => (
                    <div key={ord.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-black text-stone-900">{ord.orderNumber}</span>
                          <span className="text-stone-400">•</span>
                          <span className="font-bold text-stone-700">{ord.designTitle}</span>
                        </div>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          Customer: <strong className="text-stone-800">{ord.customerName}</strong> ({ord.customerVillage}) ➔ Tailor: <strong className="text-stone-800">{ord.tailorName}</strong>
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-black text-stone-900 block">₹{ord.price}</span>
                        <span className="text-[10px] font-extrabold text-[#E91E63] uppercase bg-pink-50 px-2 py-0.5 rounded-full border border-pink-100">
                          {ord.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 2. TAILOR MANAGEMENT (VERIFY, APPROVE, REJECT, SUSPEND) */}
          {/* ========================================================================= */}
          {activeAdminTab === 'tailors' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white p-4 rounded-3xl border border-stone-200 shadow-sm">
                <div>
                  <h3 className="font-black text-lg text-[#2A1B3D]">👩🧵 दर्जी प्रबंधन (Tailor Management)</h3>
                  <p className="text-xs text-stone-500">Approve new tailor registrations, block suspended accounts, and inspect performance.</p>
                </div>

                {/* SUB FILTER BUTTONS */}
                <div className="flex bg-stone-100 p-1 rounded-2xl text-xs font-bold">
                  <button
                    onClick={() => setTailorSubFilter('all')}
                    className={`px-3 py-1.5 rounded-xl transition ${tailorSubFilter === 'all' ? 'bg-white shadow text-stone-900' : 'text-stone-500'}`}
                  >
                    All ({tailors.length})
                  </button>
                  <button
                    onClick={() => setTailorSubFilter('pending')}
                    className={`px-3 py-1.5 rounded-xl transition ${tailorSubFilter === 'pending' ? 'bg-amber-500 text-stone-900 font-extrabold shadow' : 'text-stone-500'}`}
                  >
                    Pending ({pendingTailors.length})
                  </button>
                  <button
                    onClick={() => setTailorSubFilter('verified')}
                    className={`px-3 py-1.5 rounded-xl transition ${tailorSubFilter === 'verified' ? 'bg-emerald-600 text-white shadow' : 'text-stone-500'}`}
                  >
                    Verified ({verifiedTailors.length})
                  </button>
                </div>
              </div>

              {/* TAILOR PROFILES GRID */}
              <div className="space-y-4">
                {tailorVerificationError && (
                  <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                    {tailorVerificationError}
                  </p>
                )}
                {tailors
                  .filter(t => {
                    if (tailorSubFilter === 'pending') return !t.isVerified;
                    if (tailorSubFilter === 'verified') return t.isVerified;
                    return true;
                  })
                  .map(tProfile => (
                    <div
                      key={tProfile.id}
                      className={`bg-white p-5 sm:p-6 rounded-3xl border transition shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
                        !tProfile.isVerified ? 'border-amber-300 bg-amber-50/20' : 'border-stone-200'
                      }`}
                    >
                      <div className="flex gap-4 items-start sm:items-center">
                        <img
                          src={imageSource(tProfile.avatar)}
                          alt={tProfile.name}
                          className="w-16 h-16 rounded-2xl object-cover border-2 border-stone-200 shrink-0"
                        />
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <h4 className="font-extrabold text-sm text-[#2A1B3D]">{tProfile.name}</h4>
                            {tProfile.isVerified ? (
                              <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1">
                                <CheckCircle className="w-3 h-3 text-emerald-600" /> verified
                              </span>
                            ) : (
                              <span className="bg-amber-100 text-amber-800 text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1">
                                ⏳ Pending Approval
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-stone-500 font-medium">
                            📞 {tProfile.phone} • {tProfile.village}, {tProfile.district} ({tProfile.state})
                          </p>
                          <p className="text-xs text-stone-600 font-medium leading-snug">{tProfile.bio}</p>
                          <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-bold text-stone-500">
                            <span>⭐ {tProfile.rating || 5.0} ({tProfile.reviewCount || 0} reviews)</span>
                            <span>•</span>
                            <span>📦 {tProfile.completedOrdersCount} orders completed</span>
                            <span>•</span>
                            <span>Experience: {tProfile.experienceYears} Years</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap sm:flex-col gap-2 shrink-0 self-end sm:self-center">
                        {!tProfile.isVerified ? (
                          <>
                            <button
                              onClick={() => void handleVerifyTailor(tProfile.id, true)}
                              disabled={verifyingTailorId === tProfile.id}
                              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl shadow flex items-center gap-1.5"
                            >
                              <CheckCircle className="w-4 h-4" />
                              <span>स्वीकृत करें (Approve)</span>
                            </button>
                            <button
                              onClick={() => void handleVerifyTailor(tProfile.id, false)}
                              disabled={verifyingTailorId === tProfile.id}
                              className="px-4 py-2 bg-red-100 hover:bg-red-200 text-red-700 font-bold text-xs rounded-xl flex items-center gap-1.5"
                            >
                              <XCircle className="w-4 h-4" />
                              <span>अस्वीकार (Reject)</span>
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => void handleVerifyTailor(tProfile.id, false)}
                            disabled={verifyingTailorId === tProfile.id}
                            className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl flex items-center gap-1.5"
                          >
                            <Lock className="w-4 h-4 text-stone-500" />
                            <span>सत्यापन हटाएं (Unverify)</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 3. CUSTOMER MANAGEMENT */}
          {/* ========================================================================= */}
          {activeAdminTab === 'customers' && (
            <div className="space-y-6">
              <div className="bg-white p-5 rounded-3xl border border-stone-200 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div>
                  <h3 className="font-black text-lg text-[#2A1B3D]">👥 ग्राहक प्रबंधन (Customer Directory)</h3>
                  <p className="text-xs text-stone-500">View customer profiles, monitor activity, and manage block status.</p>
                </div>
                <span className="text-xs font-bold bg-stone-100 px-3 py-1.5 rounded-full text-stone-700">
                  Total Customers: {adminStats?.totalCustomers ?? '—'}
                </span>
              </div>

              <div className="bg-white rounded-3xl border border-stone-200 shadow-md overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 font-extrabold text-stone-500 uppercase tracking-wider">
                      <th className="p-4">Customer Name</th>
                      <th className="p-4">Mobile / Email</th>
                      <th className="p-4">Location</th>
                      <th className="p-4">Joined Date</th>
                      <th className="p-4">Account Status</th>
                      <th className="p-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 font-medium text-stone-800">
                    {customers.map(c => (
                      <tr key={c.id} className="hover:bg-stone-50/60 transition">
                        <td className="p-4 font-bold flex items-center gap-2">
                          <img
                            src={c.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80'}
                            alt={c.name}
                            className="w-8 h-8 rounded-full object-cover border"
                          />
                          <span>{c.name}</span>
                        </td>
                        <td className="p-4 font-semibold text-stone-600">
                          <div>{c.phone}</div>
                          <div className="text-[10px] text-stone-400">{c.email || 'No email registered'}</div>
                        </td>
                        <td className="p-4">
                          {c.village}, {c.district}
                        </td>
                        <td className="p-4 text-stone-500">{c.createdAt}</td>
                        <td className="p-4">
                          {c.isBlocked ? (
                            <span className="bg-red-100 text-red-700 font-extrabold px-2.5 py-0.5 rounded-full text-[10px]">
                              🚫 Blocked
                            </span>
                          ) : (
                            <span className="bg-emerald-100 text-emerald-800 font-extrabold px-2.5 py-0.5 rounded-full text-[10px]">
                              ✅ Active
                            </span>
                          )}
                        </td>
                        <td className="p-4 text-right">
                          <button
                            onClick={() => toggleBlockUser(c.id)}
                            className={`px-3 py-1.5 rounded-xl font-extrabold text-xs transition ${
                              c.isBlocked
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
                            }`}
                          >
                            {c.isBlocked ? 'Unblock User' : 'Block User 🚫'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 4. ORDER MANAGEMENT */}
          {/* ========================================================================= */}
          {activeAdminTab === 'orders' && (
            <div className="space-y-6">
              <div className="bg-white p-5 rounded-3xl border border-stone-200 shadow-sm space-y-3">
                <div className="flex justify-between items-center">
                  <h3 className="font-black text-lg text-[#2A1B3D]">📦 प्लेटफॉर्म सिलाई ऑर्डर (Order Monitoring)</h3>
                  <span className="text-xs font-bold text-stone-500">Showing {orders.length} total orders</span>
                </div>

                {/* STATUS FILTER PILLS */}
                <div className="flex gap-2 overflow-x-auto pb-1 text-xs font-bold scrollbar-none">
                  {['all', 'requested', 'assigned', 'accepted', 'fabric_received', 'cutting_started', 'stitching', 'quality_check', 'ready', 'delivered', 'completed', 'cancelled'].map(st => (
                    <button
                      key={st}
                      onClick={() => setOrderStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-xl capitalize whitespace-nowrap transition ${
                        orderStatusFilter === st
                          ? 'bg-[#E91E63] text-white shadow-md'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      {st.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>

              {/* ORDERS LIST */}
              {orderActionError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{orderActionError}</p>}
              <div className="space-y-4">
                {orders
                  .filter(o => orderStatusFilter === 'all' || o.status === orderStatusFilter)
                  .map(ord => (
                    <div key={ord.id} className="bg-white p-5 rounded-3xl border border-stone-200 shadow-md space-y-3">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-stone-100 pb-3">
                        <div>
                          <span className="font-black text-sm text-[#2A1B3D]">{ord.orderNumber}</span>
                          <span className="text-stone-400 mx-2">•</span>
                          <span className="text-xs font-bold text-stone-700">{ord.categoryName}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-stone-900">₹{ord.price}</span>
                          <span className="bg-pink-100 text-[#E91E63] font-black text-[10px] uppercase px-3 py-1 rounded-full">
                            {lang === 'hi' ? ORDER_STATUS_LABELS[ord.status].hi : ORDER_STATUS_LABELS[ord.status].en}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-medium text-stone-700">
                        <div className="bg-stone-50 p-3 rounded-2xl border border-stone-100 space-y-1">
                          <span className="font-extrabold text-stone-900 block text-[11px]">👤 Customer Info:</span>
                          <p>{ord.customerName} ({ord.customerPhone})</p>
                          <p className="text-stone-500">{ord.customerVillage}, {ord.customerDistrict}</p>
                        </div>

                        <div className="bg-stone-50 p-3 rounded-2xl border border-stone-100 space-y-1">
                          <span className="font-extrabold text-stone-900 block text-[11px]">👩🧵 Tailor Info:</span>
                          <p>{ord.tailorName} ({ord.tailorPhone})</p>
                          <p className="text-stone-500">{ord.tailorVillage}</p>
                        </div>
                      </div>

                      {/* ADMIN FORCE OVERRIDE STATUS ACTION */}
                      <div className="flex items-center justify-between pt-2 text-xs font-bold">
                        <span className="text-stone-400 text-[11px]">Required Date: {ord.requiredDate}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-stone-500 text-[11px]">Force Admin Update:</span>
                          <select
                            value={ord.status}
                            disabled={savingOrderId === ord.id}
                            onChange={e => void handleOrderStatusChange(ord.id, e.target.value as OrderStatus)}
                            className="bg-stone-100 border border-stone-300 rounded-xl px-2.5 py-1 text-xs font-bold text-stone-800"
                          >
                            <option value={ord.status}>{lang === 'hi' ? ORDER_STATUS_LABELS[ord.status].hi : ORDER_STATUS_LABELS[ord.status].en}</option>
                            {getAllowedOrderTransitions(ord.status, 'admin').map(status => (
                              <option key={status} value={status}>
                                {lang === 'hi' ? ORDER_STATUS_LABELS[status].hi : ORDER_STATUS_LABELS[status].en}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 5. DISPUTE & COMPLAINT MANAGEMENT */}
          {/* ========================================================================= */}
          {activeAdminTab === 'complaints' && (
            <div className="space-y-6">
              <div className="bg-white p-5 rounded-3xl border border-red-200 shadow-sm space-y-1">
                <h3 className="font-black text-lg text-red-900 flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-red-600" />
                  <span>🚨 विवाद एवं शिकायत निवारण (Dispute Resolution Center)</span>
                </h3>
                <p className="text-xs text-stone-600">
                  Handle complaints from customers and tailors regarding stitching quality, delays, fabric drop, or payments.
                </p>
              </div>

              <div className="space-y-4">
                {complaints.length === 0 ? (
                  <div className="bg-white p-8 rounded-3xl border border-stone-200 text-center space-y-2">
                    <CheckCircle className="w-10 h-10 text-emerald-500 mx-auto" />
                    <p className="font-bold text-sm text-stone-800">No open complaints or disputes at this time!</p>
                  </div>
                ) : (
                  complaints.map(cmp => (
                    <div key={cmp.id} className="bg-white p-6 rounded-3xl border border-amber-200 shadow-md space-y-3">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-stone-100 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="bg-red-100 text-red-700 font-extrabold text-[10px] px-2.5 py-0.5 rounded-full uppercase">
                            Category: {cmp.category}
                          </span>
                          <span className="font-black text-sm text-stone-900">{cmp.subject}</span>
                        </div>
                        <span
                          className={`font-black text-[10px] px-3 py-1 rounded-full uppercase ${
                            cmp.status === 'resolved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : cmp.status === 'investigating'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-red-100 text-red-700 animate-pulse'
                          }`}
                        >
                          {cmp.status}
                        </span>
                      </div>

                      <p className="text-xs text-stone-700 font-medium leading-relaxed bg-stone-50 p-3 rounded-2xl border border-stone-100">
                        "{cmp.description}"
                      </p>

                      <div className="flex flex-wrap justify-between items-center gap-2 text-xs font-bold text-stone-600 pt-1">
                        <div>
                          Complainant: <strong className="text-stone-900">{cmp.complainantName}</strong> ({cmp.complainantPhone}) ➔ Against: <strong className="text-stone-900">{cmp.againstName}</strong>
                        </div>

                        {cmp.status !== 'resolved' && (
                          <div className="flex gap-2">
                            {resolvingCmpId === cmp.id ? (
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  placeholder="Resolution Note..."
                                  value={resolutionNote}
                                  onChange={e => setResolutionNote(e.target.value)}
                                  className="bg-stone-50 border border-stone-300 rounded-xl px-3 py-1.5 text-xs"
                                />
                                <button
                                  onClick={() => handleResolveSubmit(cmp.id)}
                                  className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold"
                                >
                                  Confirm Resolve
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => setResolvingCmpId(cmp.id)}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow"
                              >
                                Mark Resolved ✅
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 6. LOCATION MANAGEMENT (STATE -> DISTRICT -> VILLAGE) */}
          {/* ========================================================================= */}
          {activeAdminTab === 'locations' && (
            <div className="bg-white p-6 rounded-3xl border border-stone-200 shadow-md space-y-6">
              <div>
                <h3 className="font-black text-lg text-[#2A1B3D]">📍 सेवा क्षेत्र पदानुक्रम (Location Hierarchy)</h3>
                <p className="text-xs text-stone-500">Expand SakhiSilai coverage area: Add State, Add District, and Add Village.</p>
              </div>

              {/* FORMS GRID */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-stone-50 p-4 rounded-3xl border border-stone-200 text-xs font-bold">
                {/* Add State Form */}
                <form onSubmit={handleAddState} className="space-y-2">
                  <label className="block text-stone-700">+ Add New State</label>
                  <input
                    type="text"
                    placeholder="e.g. Madhya Pradesh"
                    value={newStateName}
                    onChange={e => setNewStateName(e.target.value)}
                    className="w-full bg-white border border-stone-300 rounded-xl p-2.5"
                    required
                  />
                  <button type="submit" className="w-full py-2 bg-[#2A1B3D] text-white rounded-xl shadow">
                    Add State
                  </button>
                </form>

                {/* Add District Form */}
                <form onSubmit={handleAddDistrict} className="space-y-2">
                  <label className="block text-stone-700">+ Add District to State</label>
                  <select
                    value={targetStateId}
                    onChange={e => setTargetStateId(e.target.value)}
                    className="w-full bg-white border border-stone-300 rounded-xl p-2"
                  >
                    {locations.map(st => (
                      <option key={st.id} value={st.id}>{st.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="New District Name"
                    value={newDistrictName}
                    onChange={e => setNewDistrictName(e.target.value)}
                    className="w-full bg-white border border-stone-300 rounded-xl p-2.5"
                    required
                  />
                  <button type="submit" className="w-full py-2 bg-[#E91E63] text-white rounded-xl shadow">
                    Add District
                  </button>
                </form>

                {/* Add Village Form */}
                <form onSubmit={handleAddVillage} className="space-y-2">
                  <label className="block text-stone-700">+ Add Village to District</label>
                  {locationMutationError && <p role="alert" className="text-sm text-red-700">{locationMutationError}</p>}
                  <select
                    value={targetDistId}
                    onChange={e => setTargetDistId(e.target.value)}
                    className="w-full bg-white border border-stone-300 rounded-xl p-2"
                  >
                    {locations.find(st => st.id === targetStateId)?.districts.map(d => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="New Village Name (e.g. Kakori)"
                    value={newVillageName}
                    onChange={e => setNewVillageName(e.target.value)}
                    className="w-full bg-white border border-stone-300 rounded-xl p-2.5"
                    required
                  />
                  <button type="submit" disabled={locationMutationLoading} className="w-full py-2 bg-emerald-700 text-white rounded-xl shadow disabled:opacity-50">
                    {locationMutationLoading ? 'Saving...' : 'Add Village'}
                  </button>
                </form>
              </div>

              {/* TREE DISPLAY */}
              <div className="space-y-4 pt-2">
                {locations.map(st => (
                  <div key={st.id} className="bg-stone-50 p-4 rounded-2xl border border-stone-200 space-y-3 text-xs">
                    <h4 className="font-extrabold text-stone-900 text-sm flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-[#E91E63]" />
                      <span>{st.name} State</span>
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-4">
                      {st.districts.map(d => (
                        <div key={d.id} className="bg-white p-3.5 rounded-xl border border-stone-200 space-y-2">
                          <span className="font-bold text-stone-900">{d.name} District</span>
                          <div className="flex flex-wrap gap-1.5">
                            {d.villages.map((v, idx) => (
                              <span key={idx} className="bg-amber-100 text-amber-900 text-[10px] font-extrabold px-2.5 py-1 rounded-md">
                                📍 {v}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 7. SERVICE CATALOG MANAGEMENT */}
          {/* ========================================================================= */}
          {activeAdminTab === 'categories' && (
            <section className="space-y-5">
              <div>
                <h3 className="font-black text-xl text-[#2A1B3D]">Stitching service catalog</h3>
                <p className="mt-1 text-sm text-stone-600">
                  Manage platform service definitions and allowed rate bands. Approved Sakhis set their own actual rate and availability for each service.
                </p>
              </div>
              {serviceCatalogError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{serviceCatalogError}</p>}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <form onSubmit={handleSaveService} className="space-y-3 rounded-3xl border border-stone-200 bg-white p-6 shadow-md">
                  <h4 className="font-black text-base text-[#2A1B3D]">{editingServiceId ? 'Edit service' : 'Add service'}</h4>
                  {(['en', 'hi', 'mr'] as const).map(language => (
                    <label key={language} className="block text-xs font-bold text-stone-700">
                      {language === 'en' ? 'Service name (English)' : language === 'hi' ? 'सेवा का नाम (हिंदी)' : 'सेवेचे नाव (मराठी)'}
                      <input
                        type="text"
                        value={serviceDraft.name[language]}
                        onChange={event => setServiceDraft(current => ({
                          ...current,
                          name: { ...current.name, [language]: event.target.value }
                        }))}
                        className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 bg-stone-50 px-3"
                        required
                      />
                    </label>
                  ))}
                  <label className="block text-xs font-bold text-stone-700">
                    Category key
                    <input
                      type="text"
                      value={serviceDraft.category}
                      onChange={event => setServiceDraft(current => ({ ...current, category: event.target.value }))}
                      className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 bg-stone-50 px-3"
                      required
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-xs font-bold text-stone-700">
                      Minimum allowed rate (₹)
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        value={serviceDraft.priceMin}
                        onChange={event => setServiceDraft(current => ({ ...current, priceMin: event.target.value }))}
                        className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 bg-stone-50 px-3"
                        required
                      />
                    </label>
                    <label className="block text-xs font-bold text-stone-700">
                      Maximum allowed rate (₹)
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        value={serviceDraft.priceMax}
                        onChange={event => setServiceDraft(current => ({ ...current, priceMax: event.target.value }))}
                        className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 bg-stone-50 px-3"
                        required
                      />
                    </label>
                  </div>
                  <label className="block text-xs font-bold text-stone-700">
                    Estimated days
                    <input
                      type="number"
                      min="1"
                      max="365"
                      step="1"
                      value={serviceDraft.estimatedDays}
                      onChange={event => setServiceDraft(current => ({ ...current, estimatedDays: event.target.value }))}
                      className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 bg-stone-50 px-3"
                      required
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-stone-700">
                    <input
                      type="checkbox"
                      checked={serviceDraft.isActive}
                      onChange={event => setServiceDraft(current => ({ ...current, isActive: event.target.checked }))}
                      className="h-4 w-4"
                    />
                    Active for Sakhi service catalogs
                  </label>
                  <div className="flex gap-2">
                    <button type="submit" disabled={serviceCatalogSaving} className="min-h-11 flex-1 rounded-xl bg-[#1B4D3E] px-4 font-black text-white disabled:opacity-50">
                      {serviceCatalogSaving ? 'Saving…' : editingServiceId ? 'Save changes' : 'Create service'}
                    </button>
                    {editingServiceId && (
                      <button type="button" onClick={resetServiceDraft} className="min-h-11 rounded-xl border border-stone-300 px-4 font-bold text-stone-700">
                        Cancel
                      </button>
                    )}
                  </div>
                </form>

                <div className="space-y-3">
                  <h4 className="font-black text-base text-stone-900">
                    Catalog entries ({serviceCatalog.length})
                  </h4>
                  {serviceCatalogLoading ? (
                    <p role="status" className="rounded-xl bg-white p-5 text-sm text-stone-600">Loading catalog…</p>
                  ) : serviceCatalog.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-stone-300 bg-white p-5 text-sm text-stone-600">No service definitions are configured yet.</p>
                  ) : serviceCatalog.map(service => (
                    <article key={service.id} className="flex items-start justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4 text-xs">
                      <div>
                        <h5 className="font-black text-stone-900">{service.name.en}</h5>
                        <p className="text-stone-500">{service.name.hi} · {service.name.mr}</p>
                        <p className="mt-1 text-stone-600">
                          {service.category} · ₹{service.priceMin}–₹{service.priceMax} · {service.estimatedDays} days
                        </p>
                        <span className={`mt-2 inline-flex rounded-full px-2 py-1 font-bold ${service.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-100 text-stone-600'}`}>
                          {service.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <div className="flex shrink-0 flex-col gap-2">
                        <button type="button" onClick={() => handleEditService(service)} className="rounded-lg border border-stone-300 px-3 py-2 font-bold">Edit</button>
                        <button type="button" disabled={serviceCatalogSaving} onClick={() => void handleToggleService(service)} className="rounded-lg border border-stone-300 px-3 py-2 font-bold disabled:opacity-50">
                          {service.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* ========================================================================= */}
          {/* 8. REVIEW MODERATION */}
          {/* ========================================================================= */}
          {activeAdminTab === 'reviews' && (
            <div className="space-y-4">
              <div className="bg-white p-5 rounded-3xl border border-stone-200 shadow-sm flex justify-between items-center">
                <h3 className="font-black text-lg text-[#2A1B3D]">⭐ समीक्षा प्रबंधन (Review Moderation)</h3>
                <span className="text-xs font-bold text-stone-500">Total Reviews: {reviews.length}</span>
              </div>
              {reviewActionError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{reviewActionError}</p>}

              <div className="space-y-3">
                {reviews.map(rev => (
                  <div key={rev.id} className="bg-white p-5 rounded-3xl border border-stone-200 shadow-sm flex items-start justify-between gap-4 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-stone-900">{rev.customerName}</span>
                        <span className="text-amber-500 font-bold">{"⭐".repeat(rev.rating)}</span>
                        <span className="text-stone-400 text-[10px]">• {rev.date}</span>
                      </div>
                      <p className="text-stone-700 font-medium leading-relaxed">"{rev.comment}"</p>
                    </div>

                    <button
                      onClick={async () => {
                        setReviewActionError('');
                        try {
                          await deleteReview(rev.id);
                        } catch (error) {
                          setReviewActionError(error instanceof Error ? error.message : 'Review could not be removed.');
                        }
                      }}
                      className="px-3 py-1.5 bg-red-50 text-red-600 hover:bg-red-100 rounded-xl font-bold transition shrink-0"
                    >
                      Remove Review 🗑️
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 9. NOTIFICATION BROADCAST */}
          {/* ========================================================================= */}
          {activeAdminTab === 'notifications' && (
            <div className="bg-white p-6 rounded-3xl border border-stone-200 shadow-md max-w-xl space-y-4">
              <h3 className="font-black text-lg text-[#2A1B3D]">🔔 सिस्टम घोषणा भेजें (Broadcast Alert)</h3>

              {broadcastSent && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-xs rounded-xl flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  <span>घोषणा सफलतापूर्वक भेज दी गई! (Notification Broadcast Sent)</span>
                </div>
              )}

              <form onSubmit={handleSendBroadcast} className="space-y-3 text-xs font-bold">
                <div>
                  <label className="block text-stone-700 mb-1">Target Audience</label>
                  <select
                    value={broadcastRole}
                    onChange={e => setBroadcastRole(e.target.value as any)}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl p-3"
                  >
                    <option value="all">All Users (Customers & Tailors)</option>
                    <option value="customer">Customers Only</option>
                    <option value="tailor">Tailors Only</option>
                  </select>
                </div>

                <div>
                  <label className="block text-stone-700 mb-1">Title</label>
                  <input
                    type="text"
                    placeholder="e.g. 🎉 SakhiSilai is now available in Kakori village!"
                    value={broadcastTitle}
                    onChange={e => setBroadcastTitle(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl p-3"
                    required
                  />
                </div>

                <div>
                  <label className="block text-stone-700 mb-1">Message Content</label>
                  <textarea
                    rows={3}
                    placeholder="Enter message body..."
                    value={broadcastMsg}
                    onChange={e => setBroadcastMsg(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl p-3 font-medium"
                    required
                  ></textarea>
                </div>

                <button type="submit" className="w-full py-3.5 bg-amber-600 hover:bg-amber-700 text-white font-black rounded-2xl shadow">
                  Send Broadcast Push Notification
                </button>
              </form>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 10. ANALYTICS & EXPANSION INSIGHTS */}
          {/* ========================================================================= */}
          {activeAdminTab === 'analytics' && (
            <div className="space-y-6">
              <div className="bg-white p-5 rounded-3xl border border-stone-200 shadow-sm space-y-1">
                <h3 className="font-black text-lg text-[#2A1B3D]">📈 मंच विस्तार एनालिटिक्स (Growth Analytics)</h3>
                <p className="text-xs text-stone-500">Analyze order density per village to decide next expansion locations.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white p-5 rounded-3xl border border-stone-200 shadow-md space-y-3 text-xs">
                  <h4 className="font-black text-stone-900">गाँव अनुसार ऑर्डर वितरण (Orders by Village)</h4>
                  <div className="space-y-2">
                    {['Mohanlalganj', 'Bakshi Ka Talab', 'Sanganer', 'Kakori'].map(v => {
                      const count = orders.filter(o => o.customerVillage === v || o.tailorVillage === v).length;
                      return (
                        <div key={v} className="flex justify-between items-center p-2.5 bg-stone-50 rounded-xl font-bold">
                          <span>📍 {v}</span>
                          <span className="bg-pink-100 text-[#E91E63] px-2.5 py-0.5 rounded-full">{count} Orders</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white p-5 rounded-3xl border border-stone-200 shadow-md space-y-3 text-xs">
                  <h4 className="font-black text-stone-900">लोकप्रिय सिलाई श्रेणियां (Category Demand)</h4>
                  <div className="space-y-2">
                    {categories.map(c => {
                      const count = orders.filter(o => o.categoryId === c.id).length;
                      return (
                        <div key={c.id} className="flex justify-between items-center p-2.5 bg-stone-50 rounded-xl font-bold">
                          <span>👗 {c.nameEn}</span>
                          <span className="bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full">{count} Requests</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 11. SECURITY & ACCESS CONTROL */}
          {/* ========================================================================= */}
          {activeAdminTab === 'settings' && (
            <div className="bg-white p-6 rounded-3xl border border-stone-200 shadow-md space-y-6">
              <div className="space-y-1">
                <h3 className="font-black text-lg text-[#2A1B3D] flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-amber-500" />
                  <span>🛡️ प्लेटफॉर्म सुरक्षा व एक्सेस कंट्रोल (Security & Access Control)</span>
                </h3>
                <p className="text-xs text-stone-500">Super admin privilege management & role assignment policy.</p>
              </div>

              <div className="bg-amber-50 p-4 rounded-2xl border border-amber-200 text-amber-900 space-y-1 text-xs font-bold">
                <p>⚠️ <strong>Important Role Security Policy:</strong></p>
                <p className="font-medium text-amber-800">
                  Only authorized SakhiSilai Platform Admins are permitted to modify or assign high-privilege roles (e.g. Tailor verification, Admin elevation).
                </p>
              </div>

              <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 space-y-2 text-xs font-bold text-stone-800">
                <h4 className="text-stone-900 font-black">Active Admin Accounts:</h4>
                <div className="flex justify-between items-center p-2 bg-white rounded-xl border border-stone-200">
                  <span>Seema Sharma (Chief Platform Admin)</span>
                  <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded text-[10px]">Super Admin</span>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
