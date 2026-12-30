import React, { createContext, useContext, useState, useEffect } from 'react';
import { useAuth } from './AuthContext';
import type {
  User,
  TailorProfile,
  ServiceCategory,
  DesignCatalogItem,
  Order,
  OrderPlacementInput,
  OrderStatus,
  CustomDesignRequest,
  StateLocation,
  Review,
  SystemNotification,
  MeasurementProfile,
  TailorAvailability,
  QuoteOffer,
  Complaint
} from '../types';
import { ORDER_STATUS_LABELS } from '../types';
import {
  INITIAL_LOCATIONS,
  INITIAL_CATEGORIES
} from '../data/mockSeedData';
import {
  fetchNearbyTailors,
  fetchAdminTailorsApi,
  fetchMyTailorProfileApi,
  fetchTailorDesignsApi,
  fetchOrdersApi,
  fetchCustomRequestsApi,
  createApiOrder,
  updateApiOrderStatus,
  rejectApiOrder,
  createApiCustomRequest,
  submitApiQuoteOffer,
  acceptApiQuoteOffer,
  verifyTailorApi,
  updateTailorAvailabilityApi,
  updateTailorProfileApi,
  addTailorGalleryImageApi,
  deleteTailorGalleryImageApi,
  updateTailorCapacityApi,
  createTailorDesignApi,
  updateTailorDesignServiceApi,
  deleteTailorDesignApi,
  registerTailorApi,
  fetchLocationsApi,
  fetchCategoriesApi,
  fetchNotificationsApi,
  createCategoryApi,
  updateCategoryApi,
  deleteCategoryApi,
  addVillageApi,
  fetchComplaintsApi,
  fetchAdminUsersApi,
  blockUserApi,
  resolveComplaintApi,
  confirmCashPaymentApi,
  hasAccessToken,
  fetchSakhiReviewsApi,
  fetchAdminReviewsApi,
  createReviewApi,
  deleteReviewApi
} from '../services/api';

function mapServerOrderStatus(status: string): OrderStatus {
  const statuses: Record<string, OrderStatus> = {
    placed: 'requested',
    requested: 'requested',
    assigned: 'assigned',
    accepted: 'accepted',
    fabric_received: 'fabric_received',
    cutting_started: 'cutting_started',
    stitching: 'stitching',
    quality_check: 'quality_check',
    ready: 'ready',
    delivered: 'delivered',
    completed: 'completed',
    cancelled: 'cancelled',
    rejected: 'requested'
  };
  const mapped = statuses[status];
  if (!mapped) throw new Error(`Unsupported order status: ${status}`);
  return mapped;
}

export function mapServerOrder(input: unknown): Order {
  if (typeof input !== 'object' || input === null) throw new Error('Order response contains an invalid order.');
  const raw = input as Record<string, unknown>;
  const status = mapServerOrderStatus(String(raw.status ?? ''));
  const item = Array.isArray(raw.items) && typeof raw.items[0] === 'object' && raw.items[0] !== null
    ? raw.items[0] as Record<string, unknown>
    : undefined;
  const service = typeof raw.service === 'object' && raw.service !== null
    ? raw.service as Record<string, unknown>
    : undefined;
  const serviceName = typeof service?.name === 'object' && service.name !== null
    ? (service.name as Record<string, unknown>).en
    : undefined;
  const measurements = raw.measurements ?? {};
  if (typeof measurements !== 'object' || Array.isArray(measurements)) {
    throw new Error('Order response contains invalid measurements.');
  }
  if (typeof raw.deadline !== 'string') throw new Error('Order response contains an invalid required date.');
  const deadline = new Date(raw.deadline);
  if (!Number.isFinite(deadline.getTime())) throw new Error('Order response contains an invalid required date.');
  const statusHistory = Array.isArray(raw.statusHistory) ? raw.statusHistory.flatMap(entry => {
    if (typeof entry !== 'object' || entry === null) return [];
    const history = entry as Record<string, unknown>;
    const mappedStatus = mapServerOrderStatus(String(history.status ?? ''));
    return [{
      status: mappedStatus,
      labelEn: ORDER_STATUS_LABELS[mappedStatus].en,
      labelHi: ORDER_STATUS_LABELS[mappedStatus].hi,
      timestamp: String(history.at ?? '')
    }];
  }) : [];
  return {
    id: String(raw._id ?? raw.id ?? ''),
    orderNumber: String(raw.orderNumber ?? ''),
    customerId: String(raw.customer ?? ''),
    customerName: String(raw.customerName ?? 'Customer'),
    customerPhone: '',
    customerVillage: String(raw.customerVillage ?? ''),
    customerDistrict: '',
    customerState: '',
    tailorId: String(raw.sakhi ?? raw.tailorId ?? ''),
    tailorName: String(raw.sakhiName ?? raw.tailorName ?? 'Sakhi'),
    tailorVillage: String(raw.sakhiVillage ?? raw.tailorVillage ?? ''),
    tailorPhone: typeof raw.sakhiPhone === 'string' ? raw.sakhiPhone : '',
    sakhiPhone: typeof raw.sakhiPhone === 'string' ? raw.sakhiPhone : undefined,
    sakhiAddress: typeof raw.sakhiAddress === 'string' ? raw.sakhiAddress : undefined,
    categoryId: String(service?._id ?? raw.service ?? ''),
    categoryName: String(serviceName ?? item?.title ?? ''),
    designTitle: String(item?.title ?? 'Stitching'),
    price: Number(raw.totalAmount ?? 0),
    ...(typeof raw.sakhiAmount === 'number' && Number.isFinite(raw.sakhiAmount)
      ? { sakhiAmount: raw.sakhiAmount }
      : {}),
    advancePaid: Number(raw.advancePaid ?? 0),
    paymentMethod: raw.paymentMethod === 'upi' || raw.paymentMethod === 'partial_advance'
      ? raw.paymentMethod
      : 'cod',
    paymentStatus: raw.paymentStatus === 'cash_pending'
      || raw.paymentStatus === 'online_pending'
      || raw.paymentStatus === 'online_processing'
      || raw.paymentStatus === 'advance_paid'
      || raw.paymentStatus === 'fully_paid'
      || raw.paymentStatus === 'cash_received'
      ? raw.paymentStatus
      : Number(raw.advancePaid ?? 0) > 0
        ? 'advance_paid'
        : raw.paymentMethod === 'upi' || raw.paymentMethod === 'partial_advance'
          ? 'online_pending'
          : 'cash_pending',
    status,
    handoverMethod: 'customer_drop',
    hasDeliveryAvailable: false,
    measurements: Object.fromEntries(Object.entries(measurements)),
    specialInstructions: String(raw.notes ?? ''),
    requiredDate: deadline.toISOString().slice(0, 10),
    createdAt: String(raw.createdAt ?? ''),
    updatedAt: String(raw.updatedAt ?? ''),
    statusHistory
  };
}

const normalizeCategories = (categories: ServiceCategory[], includeFallback = false): ServiceCategory[] => {
  if (!includeFallback && categories.length > 0) {
    return categories.map(category =>
      category.id === 'kids' && category.nameEn === 'Kids Clothing'
        ? { ...category, nameEn: 'Kids' }
        : category
    );
  }
  const merged = new Map(INITIAL_CATEGORIES.map(category => [category.id, category]));
  categories.forEach(category => {
    const normalized = category.id === 'kids' && category.nameEn === 'Kids Clothing'
      ? { ...category, nameEn: 'Kids' }
      : category;
    merged.set(normalized.id, normalized);
  });
  return [...merged.values()];
};

interface DataContextType {
  locations: StateLocation[];
  categories: ServiceCategory[];
  tailors: TailorProfile[];
  tailorsLoading: boolean;
  designs: DesignCatalogItem[];
  orders: Order[];
  customRequests: CustomDesignRequest[];
  reviews: Review[];
  notifications: SystemNotification[];
  measurements: MeasurementProfile[];
  customers: User[];
  complaints: Complaint[];

  // User location filter selection
  selectedState: string;
  selectedDistrict: string;
  selectedVillage: string;
  setSelectedLocation: (state: string, district: string, village: string) => void;

  // Actions
  createOrder: (orderData: Omit<Partial<Order>, 'measurements'> & OrderPlacementInput, idempotencyKey?: string) => Promise<Order>;
  updateOrderPayment: (orderId: string, paymentStatus: Order['paymentStatus'], advancePaid: number) => void;
  updateOrderPaymentMethod: (orderId: string, paymentMethod: Order['paymentMethod']) => void;
  updateOrderStatus: (orderId: string, newStatus: OrderStatus, note?: string) => Promise<void>;
  rejectOrder: (orderId: string) => Promise<void>;
  confirmCashPayment: (orderId: string) => Promise<void>;
  updateTailorAvailability: (tailorId: string, status: TailorAvailability) => Promise<void>;
  updateTailorCapacity: (tailorId: string, maxOrders: number) => void;
  updateTailorProfile: (tailorId: string, updates: Partial<TailorProfile>) => void;
  addTailorGalleryImage: (tailorId: string, image: string) => Promise<void>;
  deleteTailorGalleryImage: (tailorId: string, imageIndex: number) => Promise<void>;
  
  addDesign: (design: Omit<DesignCatalogItem, 'id'>) => Promise<void>;
  updateDesign: (id: string, updates: Partial<DesignCatalogItem>) => void;
  updateDesignService: (tailorId: string, designId: string, serviceId: string | null) => Promise<void>;
  deleteDesign: (id: string) => void;

  addCategory: (category: Omit<ServiceCategory, 'id'>) => Promise<void>;
  updateCategory: (id: string, updates: Partial<ServiceCategory>) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;

  addVillageToDistrict: (stateId: string, districtId: string, villageName: string) => Promise<void>;
  addDistrictToState: (stateId: string, districtName: string) => void;
  addState: (stateName: string) => void;

  submitCustomRequest: (req: Omit<CustomDesignRequest, 'id' | 'createdAt' | 'status' | 'offers'>) => Promise<CustomDesignRequest>;
  submitQuoteOffer: (requestId: string, offer: Omit<QuoteOffer, 'id' | 'createdAt'>) => Promise<void>;
  acceptQuoteOffer: (requestId: string, offerId: string) => Promise<Order | undefined>;

  verifyTailor: (tailorId: string, isVerified: boolean) => Promise<void>;
  registerTailor: (tailorData: Omit<TailorProfile, 'id' | 'rating' | 'reviewCount' | 'completedOrdersCount' | 'currentActiveOrders' | 'joinedDate'>) => Promise<void>;

  saveMeasurement: (m: Omit<MeasurementProfile, 'id'>) => void;
  addReview: (orderId: string, rating: number, comment: string) => Promise<void>;
  deleteReview: (reviewId: string) => Promise<void>;
  sendNotification: (n: Omit<SystemNotification, 'id' | 'timestamp' | 'isRead'>) => void;
  markNotificationRead: (id: string) => void;

  // Admin Actions
  toggleBlockUser: (userId: string) => void;
  resolveComplaint: (complaintId: string, status: 'investigating' | 'resolved', note?: string) => void;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, isLoggedIn } = useAuth();
  const [locations, setLocations] = useState<StateLocation[]>(() => {
    const s = localStorage.getItem('sakhisilai_locations');
    return s ? JSON.parse(s) : INITIAL_LOCATIONS;
  });

  const [categories, setCategories] = useState<ServiceCategory[]>(() => {
    const s = localStorage.getItem('sakhisilai_categories');
    return s ? normalizeCategories(JSON.parse(s)) : INITIAL_CATEGORIES;
  });

  const [tailors, setTailors] = useState<TailorProfile[]>([]);
  const [tailorsLoading, setTailorsLoading] = useState<boolean>(true);

  const [designs, setDesigns] = useState<DesignCatalogItem[]>([]);

  const [orders, setOrders] = useState<Order[]>([]);

  const [customRequests, setCustomRequests] = useState<CustomDesignRequest[]>([]);

  const [reviews, setReviews] = useState<Review[]>([]);

  const [notifications, setNotifications] = useState<SystemNotification[]>([]);

  const [measurements, setMeasurements] = useState<MeasurementProfile[]>([]);

  const [customers, setCustomers] = useState<User[]>([]);

  const [complaints, setComplaints] = useState<Complaint[]>([]);

  // User location state
  const [selectedState, setSelectedState] = useState<string>('Uttar Pradesh');
  const [selectedDistrict, setSelectedDistrict] = useState<string>('Lucknow');
  const [selectedVillage, setSelectedVillage] = useState<string>('Mohanlalganj');

  // Persistence helpers
  useEffect(() => localStorage.setItem('sakhisilai_locations', JSON.stringify(locations)), [locations]);
  useEffect(() => localStorage.setItem('sakhisilai_categories', JSON.stringify(categories)), [categories]);
  const previousAccount = React.useRef({ id: currentUser.id, isLoggedIn });
  useEffect(() => {
    const accountChanged = previousAccount.current.id !== currentUser.id
      || previousAccount.current.isLoggedIn !== isLoggedIn;
    if (accountChanged) {
      [
        'sakhisilai_tailors',
        'sakhisilai_customers',
        'sakhisilai_complaints',
        'sakhisilai_designs',
        'sakhisilai_orders',
        'sakhisilai_custom_requests',
        'sakhisilai_reviews',
        'sakhisilai_notifications',
        'sakhisilai_measurements'
      ].forEach(key => localStorage.removeItem(key));
      setTailors([]);
      setDesigns([]);
      setOrders([]);
      setCustomRequests([]);
      setReviews([]);
      setNotifications([]);
      setMeasurements([]);
      setCustomers([]);
      setComplaints([]);
      previousAccount.current = { id: currentUser.id, isLoggedIn };
    }
  }, [currentUser.id, isLoggedIn]);

  // Fetch from the MongoDB-backed Express API
  useEffect(() => {
    let active = true;
    let currentTailorProfile: TailorProfile | undefined;
    const isApiAuthenticated = isLoggedIn && hasAccessToken();

    // 1. Initial sync with the MongoDB-backed Express API
    const syncTailors = async (): Promise<boolean> => {
      if (active) setTailorsLoading(true);
      let profiles: TailorProfile[] | null;
      if (isApiAuthenticated && currentUser.role === 'admin') {
        try {
          profiles = await fetchAdminTailorsApi();
        } catch (error) {
          console.error('Could not load tailor applications for admin:', error);
          if (active) setTailorsLoading(false);
          return false;
        }
      } else {
        profiles = await fetchNearbyTailors(selectedState, selectedDistrict, selectedVillage);
      }
      if (!active) return false;

      if (isApiAuthenticated && currentUser.role === 'tailor') {
        try {
          currentTailorProfile = await fetchMyTailorProfileApi();
        } catch (error) {
          console.error('Could not load the signed-in tailor profile:', error);
          if (active) setTailorsLoading(false);
          return false;
        }
      }

      if (!profiles && currentTailorProfile) profiles = [currentTailorProfile];
      if (!profiles) {
        setTailorsLoading(false);
        return false;
      }
      setTailors(previous => {
        const ownTailor = currentTailorProfile
          ?? profiles.find(tailor => tailor.userId === currentUser.id)
          ?? previous.find(tailor => tailor.userId === currentUser.id);
        return ownTailor
          ? [ownTailor, ...profiles.filter(tailor => tailor.id !== ownTailor.id)]
          : profiles;
      });
      setTailorsLoading(false);
      return currentUser.role !== 'tailor' || Boolean(currentTailorProfile);
    };
    const tailorsReady = syncTailors();

    fetchTailorDesignsApi().then(data => {
      if (Array.isArray(data)) setDesigns(data);
    });

    if (isApiAuthenticated) {
      void (async () => {
        if (currentUser.role === 'tailor' && !(await tailorsReady)) {
          if (active) {
            setOrders([]);
            setCustomRequests([]);
            setNotifications([]);
          }
          return;
        }

        const [ordersData, requestsData, notificationsData, adminUsersData] = await Promise.all([
          fetchOrdersApi(),
          fetchCustomRequestsApi(),
          fetchNotificationsApi(),
          currentUser.role === 'admin' ? fetchAdminUsersApi() : Promise.resolve(null)
        ]);
        if (!active) return;
        setOrders(Array.isArray(ordersData) ? ordersData.map(mapServerOrder) : []);
        setCustomRequests(Array.isArray(requestsData) ? requestsData : []);
        setNotifications(Array.isArray(notificationsData) ? notificationsData : []);
        if (Array.isArray(adminUsersData)) setCustomers(adminUsersData);

        if (currentUser.role === 'admin') {
          const complaintsData = await fetchComplaintsApi();
          if (active) setComplaints(Array.isArray(complaintsData) ? complaintsData : []);
        }
      })().catch(error => console.error('Could not load account data:', error));
    } else {
      setComplaints([]);
      setOrders([]);
      setCustomRequests([]);
      setNotifications([]);
    }

    fetchLocationsApi().then(data => {
      if (data && Array.isArray(data) && data.length > 0) {
        setLocations(data);
      }
    });

    fetchCategoriesApi().then(data => {
      if (data && Array.isArray(data) && data.length > 0) {
        setCategories(normalizeCategories(data));
      }
    });

    return () => {
      active = false;
    };
  }, [selectedState, selectedDistrict, selectedVillage, isLoggedIn, currentUser.id, currentUser.role]);

  const reviewSakhiIds = [...new Set([
    ...tailors.map(tailor => tailor.id),
    ...orders.map(order => order.tailorId)
  ].filter(Boolean))].sort().join(',');

  useEffect(() => {
    let active = true;
    const loadReviews = async () => {
      try {
        const loadedReviews = isLoggedIn && currentUser.role === 'admin' && hasAccessToken()
          ? await fetchAdminReviewsApi()
          : reviewSakhiIds
            ? (await Promise.all(reviewSakhiIds.split(',').map(fetchSakhiReviewsApi))).flat()
            : [];
        if (active) setReviews(loadedReviews);
      } catch (error) {
        console.error('Could not load persisted reviews:', error);
      }
    };
    void loadReviews();
    return () => { active = false; };
  }, [currentUser.id, currentUser.role, isLoggedIn, reviewSakhiIds]);

  const setSelectedLocation = (state: string, district: string, village: string) => {
    setSelectedState(state);
    setSelectedDistrict(district);
    setSelectedVillage(village);
  };

  // Actions implementation
  const createOrder = async (orderData: Omit<Partial<Order>, 'measurements'> & OrderPlacementInput, idempotencyKey: string = crypto.randomUUID()): Promise<Order> => {
    const newId = 'ord_' + Date.now();
    const orderNum = 'SK-2026-' + Math.floor(100 + Math.random() * 900);
    const now = new Date().toISOString();
    const selectedTailor = tailors.find(tailor => tailor.id === orderData.tailorId);
    const selectedCategory = categories.find(category => category.id === orderData.categoryId);

    const newOrder: Order = {
      id: newId,
      orderNumber: orderNum,
      customerId: currentUser.id,
      customerName: currentUser.name,
      customerPhone: currentUser.phone,
      customerVillage: orderData.customerVillage || currentUser.village || selectedVillage,
      customerDistrict: orderData.customerDistrict || currentUser.district || selectedDistrict,
      customerState: orderData.customerState || currentUser.state || selectedState,
      tailorId: orderData.tailorId || '',
      tailorName: orderData.tailorName || selectedTailor?.name || '',
      tailorVillage: orderData.tailorVillage || selectedTailor?.village || '',
      tailorPhone: orderData.tailorPhone || selectedTailor?.phone || '',
      categoryId: orderData.categoryId || '',
      categoryName: orderData.categoryName || selectedCategory?.nameEn || '',
      designTitle: orderData.designTitle || '',
      designImage: orderData.designImage || '',
      price: orderData.price ?? 0,
      advancePaid: orderData.advancePaid || 0,
      paymentMethod: orderData.paymentMethod || 'cod',
      paymentStatus: orderData.paymentStatus || 'cash_pending',
      status: 'assigned',
      handoverMethod: orderData.handoverMethod || 'customer_drop',
      hasDeliveryAvailable: orderData.hasDeliveryAvailable ?? false,
      measurements: orderData.measurements || '',
      specialInstructions: orderData.specialInstructions || '',
      requiredDate: orderData.requiredDate || '2026-09-15',
      createdAt: now,
      updatedAt: now,
      statusHistory: [
        {
          status: 'requested',
          labelEn: 'Order Requested',
          labelHi: 'ऑर्डर भेजा गया',
          timestamp: now
        }
      ]
    };

    const savedRecord = await createApiOrder({
      serviceId: orderData.serviceId,
      sakhiId: orderData.sakhiId,
      deliveryPincode: orderData.deliveryPincode,
      deliveryAddress: orderData.deliveryAddress,
      items: orderData.items,
      measurements: orderData.measurements,
      fabricProvidedBy: orderData.fabricProvidedBy,
      deadline: orderData.deadline,
      notes: orderData.notes
    }, idempotencyKey);
    const savedOrder: Order = {
      ...newOrder,
      id: savedRecord._id,
      orderNumber: savedRecord.orderNumber,
      tailorId: savedRecord.sakhi,
      price: savedRecord.totalAmount,
      advancePaid: savedRecord.advancePaid,
      status: mapServerOrderStatus(savedRecord.status),
      paymentStatus: savedRecord.paymentStatus === 'cash_pending'
        || savedRecord.paymentStatus === 'online_pending'
        || savedRecord.paymentStatus === 'online_processing'
        || savedRecord.paymentStatus === 'advance_paid'
        || savedRecord.paymentStatus === 'fully_paid'
        || savedRecord.paymentStatus === 'cash_received'
        ? savedRecord.paymentStatus
        : 'cash_pending',
      createdAt: savedRecord.createdAt,
      updatedAt: savedRecord.updatedAt,
      ...(Array.isArray(savedRecord.statusHistory)
        ? {
          statusHistory: savedRecord.statusHistory.map(entry => {
            const status = mapServerOrderStatus(entry.status);
            return {
              status,
              labelEn: ORDER_STATUS_LABELS[status].en,
              labelHi: ORDER_STATUS_LABELS[status].hi,
              timestamp: entry.at
            };
          })
        }
        : {})
    };
    setOrders(prev => [savedOrder, ...prev.filter(order => order.id !== savedOrder.id)]);

    // Update tailor current active count
    setTailors(prev =>
      prev.map(t => (t.id === savedOrder.tailorId ? { ...t, currentActiveOrders: t.currentActiveOrders + 1 } : t))
    );

    // Send Notification to Tailor
    sendNotification({
      targetRole: 'tailor',
      recipientId: savedOrder.tailorId,
      titleEn: `New Order Request ${savedOrder.orderNumber}`,
      titleHi: `नया सिलाई अनुरोध ${savedOrder.orderNumber}`,
      messageEn: `${savedOrder.customerName} from ${savedOrder.customerVillage} requested ${savedOrder.designTitle}.`,
      messageHi: `${savedOrder.customerVillage} से ${savedOrder.customerName} ने ${savedOrder.designTitle} का ऑर्डर दिया है।`,
      type: 'order'
    });

    return savedOrder;
  };

  const applyOrderStatusUpdate = (orderId: string, result: { success: boolean; message?: string; data: Record<string, unknown> }): void => {
    if (!result?.success || !result.data) {
      throw new Error(result?.message || 'Order status could not be updated. Please try again.');
    }

    const savedStatus = mapServerOrderStatus(String(result.data.status ?? ''));
    const history = Array.isArray(result.data.statusHistory)
      ? result.data.statusHistory.flatMap((entry: Record<string, unknown>) => {
          const status = mapServerOrderStatus(String(entry.status ?? ''));
          return [{
            status,
            labelEn: ORDER_STATUS_LABELS[status].en,
            labelHi: ORDER_STATUS_LABELS[status].hi,
            timestamp: String(entry.at ?? entry.timestamp ?? ''),
            ...(typeof entry.note === 'string' ? { note: entry.note } : {})
          }];
        })
      : undefined;
    const previousOrder = orders.find(order => order.id === orderId);
    const releaseCapacity = Boolean(previousOrder && (
      (previousOrder.status === 'assigned' && savedStatus === 'requested')
      || (previousOrder.status !== 'cancelled' && savedStatus === 'cancelled')
    ));
    const releasedTailorId = releaseCapacity ? previousOrder?.tailorId : '';
    setOrders(previous => previous.map(order => order.id === orderId
      ? {
          ...order,
          ...(order.status === 'assigned' && savedStatus === 'requested'
            ? { tailorId: '', tailorName: '', tailorVillage: '', tailorPhone: '' }
            : {}),
          status: savedStatus,
          updatedAt: String(result.data.updatedAt ?? new Date().toISOString()),
          ...(history ? { statusHistory: history } : {})
        }
      : order));
    if (releasedTailorId) {
      setTailors(previous => previous.map(tailor => tailor.id === releasedTailorId
        ? { ...tailor, currentActiveOrders: Math.max(0, tailor.currentActiveOrders - 1) }
        : tailor));
    }
  };

  const updateOrderStatus = async (orderId: string, newStatus: OrderStatus, note?: string): Promise<void> => {
    const result = await updateApiOrderStatus(orderId, newStatus, note);
    applyOrderStatusUpdate(orderId, result);
  };

  const rejectOrder = async (orderId: string): Promise<void> => {
    const result = await rejectApiOrder(orderId);
    applyOrderStatusUpdate(orderId, result);
  };

  const updateOrderPayment = (orderId: string, paymentStatus: Order['paymentStatus'], advancePaid: number) => {
    setOrders(prev => prev.map(order => order.id === orderId ? { ...order, paymentStatus, advancePaid } : order));
  };

  const updateOrderPaymentMethod = (orderId: string, paymentMethod: Order['paymentMethod']) => {
    setOrders(prev => prev.map(order => order.id === orderId ? { ...order, paymentMethod } : order));
  };

  const confirmCashPayment = async (orderId: string): Promise<void> => {
    const updated = await confirmCashPaymentApi(orderId);
    setOrders(previous => previous.map(order => order.id === orderId
      ? { ...order, paymentStatus: updated.paymentStatus, paymentMethod: 'cod' }
      : order));
  };

  const updateTailorAvailability = async (tailorId: string, availability: TailorAvailability): Promise<void> => {
    const updated = await updateTailorAvailabilityApi(tailorId, availability);
    setTailors(prev => prev.map(t => (t.id === tailorId ? { ...t, ...updated } : t)));
  };

  const updateTailorCapacity = async (tailorId: string, maxActiveOrders: number) => {
    const updated = await updateTailorCapacityApi(tailorId, maxActiveOrders);
    setTailors(prev => prev.map(t => (t.id === tailorId ? { ...t, ...updated } : t)));
  };

  const updateTailorProfile = async (tailorId: string, updates: Partial<TailorProfile>) => {
    const updated = await updateTailorProfileApi(tailorId, updates);
    setTailors(prev => prev.map(t => (t.id === tailorId ? { ...t, ...updated } : t)));
  };

  const addTailorGalleryImage = async (tailorId: string, image: string) => {
    const updated = await addTailorGalleryImageApi(tailorId, image);
    setTailors(prev => prev.map(tailor => (tailor.id === tailorId ? { ...tailor, ...updated } : tailor)));
  };

  const deleteTailorGalleryImage = async (tailorId: string, imageIndex: number) => {
    const updated = await deleteTailorGalleryImageApi(tailorId, imageIndex);
    setTailors(prev => prev.map(tailor => (tailor.id === tailorId ? { ...tailor, ...updated } : tailor)));
  };

  const addDesign = async (design: Omit<DesignCatalogItem, 'id'>) => {
    const saved = await createTailorDesignApi(design.tailorId, {
      title: design.title,
      categoryId: design.categoryId,
      categoryName: design.categoryName,
      serviceId: design.serviceId,
      image: design.image,
      price: design.price,
      estDays: design.estDays,
      description: design.description
    });
    setDesigns(prev => [saved, ...prev.filter(item => item.id !== saved.id)]);
  };

  const updateDesign = (id: string, updates: Partial<DesignCatalogItem>) => {
    setDesigns(prev => prev.map(d => (d.id === id ? { ...d, ...updates } : d)));
  };

  const updateDesignService = async (tailorId: string, designId: string, serviceId: string | null) => {
    const saved = await updateTailorDesignServiceApi(tailorId, designId, serviceId);
    setDesigns(prev => prev.map(design => design.id === designId ? { ...design, serviceId: saved.serviceId } : design));
  };

  const deleteDesign = async (id: string) => {
    const target = designs.find(d => d.id === id);
    if (target) {
      await deleteTailorDesignApi(target.tailorId, id);
    }
    setDesigns(prev => prev.filter(d => d.id !== id));
  };

  const addCategory = async (cat: Omit<ServiceCategory, 'id'>): Promise<void> => {
    const saved = await createCategoryApi(cat);
    setCategories(prev => [...prev.filter(category => category.id !== saved.id), saved]);
  };

  const updateCategory = async (id: string, updates: Partial<ServiceCategory>): Promise<void> => {
    const current = categories.find(category => category.id === id);
    if (!current) throw new Error('Category is no longer available.');
    const saved = await updateCategoryApi(id, updates);
    setCategories(prev => prev.map(category => category.id === id ? saved : category));
  };

  const deleteCategory = async (id: string): Promise<void> => {
    await deleteCategoryApi(id);
    setCategories(prev => prev.filter(c => c.id !== id));
  };

  const addVillageToDistrict = async (stateId: string, districtId: string, villageName: string): Promise<void> => {
    await addVillageApi(stateId, districtId, villageName);
    setLocations(prev =>
      prev.map(st => {
        if (st.id !== stateId && st.name !== stateId) return st;
        return {
          ...st,
          districts: st.districts.map(dist => {
            if (dist.id !== districtId && dist.name !== districtId) return dist;
            if (dist.villages.includes(villageName)) return dist;
            return { ...dist, villages: [...dist.villages, villageName] };
          })
        };
      })
    );
  };

  const addDistrictToState = (stateId: string, districtName: string) => {
    setLocations(prev =>
      prev.map(st => {
        if (st.id !== stateId && st.name !== stateId) return st;
        const distId = districtName.toLowerCase().replace(/\s+/g, '_');
        return {
          ...st,
          districts: [...st.districts, { id: distId, name: districtName, villages: ['Main Market'] }]
        };
      })
    );
  };

  const addState = (stateName: string) => {
    const stId = stateName.toLowerCase().replace(/\s+/g, '_');
    setLocations(prev => [
      ...prev,
      {
        id: stId,
        name: stateName,
        districts: [{ id: 'central', name: 'Central District', villages: ['Main Village'] }]
      }
    ]);
  };

  const submitCustomRequest = async (req: Omit<CustomDesignRequest, 'id' | 'createdAt' | 'status' | 'offers'>): Promise<CustomDesignRequest> => {
    const newReq = await createApiCustomRequest(req) as CustomDesignRequest;
    setCustomRequests(prev => [newReq, ...prev]);
    return newReq;
  };

  const submitQuoteOffer = async (requestId: string, offer: Omit<QuoteOffer, 'id' | 'createdAt'>): Promise<void> => {
    const newOffer = await submitApiQuoteOffer(requestId, offer) as QuoteOffer;
    setCustomRequests(prev =>
      prev.map(r => (r.id === requestId ? { ...r, offers: [...r.offers, newOffer] } : r))
    );
  };

  const acceptQuoteOffer = async (requestId: string, offerId: string): Promise<Order | undefined> => {
    const targetReq = customRequests.find(r => r.id === requestId);
    if (!targetReq) return undefined;

    const offer = targetReq.offers.find(o => o.id === offerId);
    if (!offer) return undefined;

    const result = await acceptApiQuoteOffer(requestId, offerId);
    const createdOrder = result.data as Order;

    setCustomRequests(prev =>
      prev.map(r => (r.id === requestId ? { ...r, status: 'quote_accepted', acceptedQuoteId: offerId } : r))
    );
    setOrders(prev => [createdOrder, ...prev.filter(order => order.id !== createdOrder.id)]);

    return createdOrder;
  };

  const verifyTailor = async (tailorId: string, isVerified: boolean) => {
    const updatedTailor = await verifyTailorApi(tailorId, isVerified);
    setTailors(prev => prev.map(t => (t.id === tailorId ? updatedTailor : t)));
  };

  const registerTailor = async (
    tailorData: Omit<TailorProfile, 'id' | 'rating' | 'reviewCount' | 'completedOrdersCount' | 'currentActiveOrders' | 'joinedDate'>
  ): Promise<void> => {
    const newTailor: TailorProfile = {
      ...tailorData,
      id: 't_' + Date.now(),
      rating: 5.0,
      reviewCount: 0,
      completedOrdersCount: 0,
      currentActiveOrders: 0,
      joinedDate: new Date().toISOString().split('T')[0]
    };

    const savedTailor = await registerTailorApi({
      bio: newTailor.bio,
      experienceYears: newTailor.experienceYears,
      startingPrice: newTailor.startingPrice,
      skills: newTailor.skills
    });
    setTailors(prev => [savedTailor, ...prev.filter(tailor => tailor.id !== savedTailor.id)]);
  };

  const saveMeasurement = (m: Omit<MeasurementProfile, 'id'>) => {
    const newM: MeasurementProfile = {
      ...m,
      id: 'm_' + Date.now()
    };
    setMeasurements(prev => [newM, ...prev]);
  };

  const addReview = async (orderId: string, rating: number, comment: string) => {
    const targetOrd = orders.find(o => o.id === orderId);
    if (!targetOrd) throw new Error('Order is not available for review.');

    const saved = await createReviewApi(orderId, rating, comment);
    setReviews(prev => [saved.review, ...prev.filter(review => review.id !== saved.review.id)]);
    setOrders(prev => prev.map(order => order.id === orderId
      ? { ...order, rating: saved.review.rating, reviewText: saved.review.comment }
      : order));
    setTailors(prev => prev.map(tailor => tailor.id === saved.review.tailorId
      ? { ...tailor, rating: saved.rating, reviewCount: saved.ratingCount }
      : tailor));
  };

  const sendNotification = (n: Omit<SystemNotification, 'id' | 'timestamp' | 'isRead'>) => {
    const newNotif: SystemNotification = {
      ...n,
      id: 'n_' + Date.now(),
      timestamp: new Date().toISOString(),
      isRead: false
    };
    setNotifications(prev => [newNotif, ...prev]);
  };

  const markNotificationRead = (id: string) => {
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const deleteReview = async (reviewId: string) => {
    const removed = reviews.find(review => review.id === reviewId);
    const summary = await deleteReviewApi(reviewId);
    setReviews(prev => prev.filter(r => r.id !== reviewId));
    if (removed) {
      setTailors(prev => prev.map(tailor => tailor.id === removed.tailorId
        ? { ...tailor, rating: summary.rating, reviewCount: summary.ratingCount }
        : tailor));
    }
  };

  const toggleBlockUser = async (userId: string) => {
    const targetUser = customers.find(c => c.id === userId);
    if (!targetUser) return;

    const nextState = !targetUser.isBlocked;
    const updated = await blockUserApi(userId, nextState);
    setCustomers(prev => prev.map(c => (c.id === userId ? { ...c, isBlocked: Boolean(updated?.isBlocked) } : c)));
  };

  const resolveComplaint = async (complaintId: string, status: 'investigating' | 'resolved', note?: string) => {
    const updated = await resolveComplaintApi(complaintId, status, note);
    setComplaints(prev => prev.map(cmp => (cmp.id === complaintId ? { ...cmp, status: updated.status, resolutionNote: updated.resolutionNote } : cmp)));
  };

  return (
    <DataContext.Provider
      value={{
        locations,
        categories,
        tailors,
        tailorsLoading,
        designs,
        orders,
        customRequests,
        reviews,
        notifications,
        measurements,
        customers,
        complaints,

        selectedState,
        selectedDistrict,
        selectedVillage,
        setSelectedLocation,

        createOrder,
        updateOrderPayment,
        updateOrderPaymentMethod,
        updateOrderStatus,
        rejectOrder,
        confirmCashPayment,
        updateTailorAvailability,
        updateTailorCapacity,
        updateTailorProfile,
        addTailorGalleryImage,
        deleteTailorGalleryImage,

        addDesign,
        updateDesign,
        updateDesignService,
        deleteDesign,

        addCategory,
        updateCategory,
        deleteCategory,

        addVillageToDistrict,
        addDistrictToState,
        addState,

        submitCustomRequest,
        submitQuoteOffer,
        acceptQuoteOffer,

        verifyTailor,
        registerTailor,

        saveMeasurement,
        addReview,
        deleteReview,
        sendNotification,
        markNotificationRead,

        toggleBlockUser,
        resolveComplaint
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};
