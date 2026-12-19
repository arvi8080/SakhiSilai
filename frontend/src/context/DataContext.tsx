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
  deleteCategoryApi,
  addVillageApi,
  fetchComplaintsApi,
  blockUserApi,
  resolveComplaintApi,
  hasAccessToken
} from '../services/api';

function mapServerOrderStatus(status: string): OrderStatus {
  const statuses: Record<string, OrderStatus> = {
    placed: 'requested',
    assigned: 'requested',
    requested: 'requested',
    accepted: 'accepted',
    fabric_received: 'fabric_received',
    cutting_started: 'cutting_started',
    stitching: 'stitching',
    quality_check: 'quality_check',
    ready: 'ready',
    delivered: 'ready',
    completed: 'completed',
    cancelled: 'cancelled',
    rejected: 'cancelled'
  };
  const mapped = statuses[status];
  if (!mapped) throw new Error(`Unsupported order status: ${status}`);
  return mapped;
}

function mapServerOrder(input: unknown): Order {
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
  if (typeof raw.measurements !== 'object' || raw.measurements === null) {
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
      labelEn: mappedStatus,
      labelHi: mappedStatus,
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
    advancePaid: Number(raw.advancePaid ?? 0),
    paymentMethod: 'cod',
    paymentStatus: 'pending',
    status,
    handoverMethod: 'customer_drop',
    hasDeliveryAvailable: false,
    measurements: Object.fromEntries(Object.entries(raw.measurements)),
    specialInstructions: String(raw.notes ?? ''),
    requiredDate: deadline.toISOString().slice(0, 10),
    createdAt: String(raw.createdAt ?? ''),
    updatedAt: String(raw.updatedAt ?? ''),
    statusHistory
  };
}

const normalizeCategories = (categories: ServiceCategory[]): ServiceCategory[] => {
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
  updateOrderStatus: (orderId: string, newStatus: OrderStatus, note?: string) => void;
  updateTailorAvailability: (tailorId: string, status: TailorAvailability) => void;
  updateTailorCapacity: (tailorId: string, maxOrders: number) => void;
  updateTailorProfile: (tailorId: string, updates: Partial<TailorProfile>) => void;
  addTailorGalleryImage: (tailorId: string, image: string) => Promise<void>;
  deleteTailorGalleryImage: (tailorId: string, imageIndex: number) => Promise<void>;
  
  addDesign: (design: Omit<DesignCatalogItem, 'id'>) => Promise<void>;
  updateDesign: (id: string, updates: Partial<DesignCatalogItem>) => void;
  updateDesignService: (tailorId: string, designId: string, serviceId: string | null) => Promise<void>;
  deleteDesign: (id: string) => void;

  addCategory: (category: Omit<ServiceCategory, 'id'>) => void;
  updateCategory: (id: string, updates: Partial<ServiceCategory>) => void;
  deleteCategory: (id: string) => void;

  addVillageToDistrict: (stateId: string, districtId: string, villageName: string) => void;
  addDistrictToState: (stateId: string, districtName: string) => void;
  addState: (stateName: string) => void;

  submitCustomRequest: (req: Omit<CustomDesignRequest, 'id' | 'createdAt' | 'status' | 'offers'>) => CustomDesignRequest;
  submitQuoteOffer: (requestId: string, offer: Omit<QuoteOffer, 'id' | 'createdAt'>) => void;
  acceptQuoteOffer: (requestId: string, offerId: string) => Promise<Order | undefined>;

  verifyTailor: (tailorId: string, isVerified: boolean) => Promise<void>;
  registerTailor: (tailorData: Omit<TailorProfile, 'id' | 'rating' | 'reviewCount' | 'completedOrdersCount' | 'currentActiveOrders' | 'joinedDate'>) => Promise<void>;

  saveMeasurement: (m: Omit<MeasurementProfile, 'id'>) => void;
  addReview: (orderId: string, rating: number, comment: string) => void;
  deleteReview: (reviewId: string) => void;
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

  const [designs, setDesigns] = useState<DesignCatalogItem[]>([]);

  const [orders, setOrders] = useState<Order[]>([]);

  const [customRequests, setCustomRequests] = useState<CustomDesignRequest[]>([]);

  const [reviews, setReviews] = useState<Review[]>([]);

  const [notifications, setNotifications] = useState<SystemNotification[]>([]);

  const [measurements, setMeasurements] = useState<MeasurementProfile[]>(() => {
    const s = localStorage.getItem('sakhisilai_measurements');
    return s
      ? JSON.parse(s)
      : [];
  });

  const [customers, setCustomers] = useState<User[]>([]);

  const [complaints, setComplaints] = useState<Complaint[]>([]);

  // User location state
  const [selectedState, setSelectedState] = useState<string>('Uttar Pradesh');
  const [selectedDistrict, setSelectedDistrict] = useState<string>('Lucknow');
  const [selectedVillage, setSelectedVillage] = useState<string>('Mohanlalganj');

  // Persistence helpers
  useEffect(() => localStorage.setItem('sakhisilai_locations', JSON.stringify(locations)), [locations]);
  useEffect(() => localStorage.setItem('sakhisilai_categories', JSON.stringify(categories)), [categories]);
  useEffect(() => localStorage.setItem('sakhisilai_tailors', JSON.stringify(tailors)), [tailors]);
  useEffect(() => localStorage.setItem('sakhisilai_customers', JSON.stringify(customers)), [customers]);
  useEffect(() => localStorage.setItem('sakhisilai_complaints', JSON.stringify(complaints)), [complaints]);
  useEffect(() => localStorage.setItem('sakhisilai_designs', JSON.stringify(designs)), [designs]);
  useEffect(() => localStorage.setItem('sakhisilai_orders', JSON.stringify(orders)), [orders]);
  useEffect(() => localStorage.setItem('sakhisilai_custom_requests', JSON.stringify(customRequests)), [customRequests]);
  useEffect(() => localStorage.setItem('sakhisilai_reviews', JSON.stringify(reviews)), [reviews]);
  useEffect(() => localStorage.setItem('sakhisilai_notifications', JSON.stringify(notifications)), [notifications]);
  useEffect(() => localStorage.setItem('sakhisilai_measurements', JSON.stringify(measurements)), [measurements]);

  // Fetch from the MongoDB-backed Express API
  useEffect(() => {
    let active = true;
    let currentTailorProfile: TailorProfile | undefined;
    const isApiAuthenticated = isLoggedIn && hasAccessToken();

    // 1. Initial sync with the MongoDB-backed Express API
    const syncTailors = async (): Promise<boolean> => {
      let profiles: TailorProfile[] | null;
      if (isApiAuthenticated && currentUser.role === 'admin') {
        try {
          profiles = await fetchAdminTailorsApi();
        } catch (error) {
          console.error('Could not load tailor applications for admin:', error);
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
          return false;
        }
      }

      if (!profiles && currentTailorProfile) profiles = [currentTailorProfile];
      if (!profiles) return false;
      setTailors(previous => {
        const ownTailor = currentTailorProfile
          ?? profiles.find(tailor => tailor.userId === currentUser.id)
          ?? previous.find(tailor => tailor.userId === currentUser.id);
        return ownTailor
          ? [ownTailor, ...profiles.filter(tailor => tailor.id !== ownTailor.id)]
          : profiles;
      });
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

        const [ordersData, requestsData, notificationsData] = await Promise.all([
          fetchOrdersApi(),
          fetchCustomRequestsApi(),
          fetchNotificationsApi()
        ]);
        if (!active) return;
        setOrders(Array.isArray(ordersData) ? ordersData.map(mapServerOrder) : []);
        setCustomRequests(Array.isArray(requestsData) ? requestsData : []);
        setNotifications(Array.isArray(notificationsData) ? notificationsData : []);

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
      paymentStatus: orderData.paymentStatus || 'pending',
      status: 'requested',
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
      status: savedRecord.status === 'assigned' ? 'requested' : newOrder.status,
      createdAt: savedRecord.createdAt,
      updatedAt: savedRecord.updatedAt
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

  const updateOrderStatus = (orderId: string, newStatus: OrderStatus, note?: string) => {
    const now = new Date().toISOString();

    const statusLabels: Record<OrderStatus, { en: string; hi: string }> = {
      requested: { en: 'Order Requested', hi: 'ऑर्डर भेजा गया' },
      accepted: { en: 'Tailor Accepted', hi: 'दर्जी ने स्वीकार किया' },
      fabric_received: { en: 'Fabric Received', hi: 'कपड़ा प्राप्त हुआ' },
      cutting_started: { en: 'Cutting Started', hi: 'कटाई शुरू हुई' },
      stitching: { en: 'Stitching in Progress', hi: 'सिलाई जारी है' },
      quality_check: { en: 'Quality Check Passed', hi: 'गुणवत्ता जाँच पास' },
      ready: { en: 'Ready', hi: 'तैयार' },
      completed: { en: 'Order Completed', hi: 'ऑर्डर पूरा हुआ' },
      cancelled: { en: 'Order Cancelled', hi: 'ऑर्डर रद्द किया गया' }
    };

    setOrders(prev =>
      prev.map(ord => {
        if (ord.id !== orderId) return ord;

        const newEntry = {
          status: newStatus,
          labelEn: statusLabels[newStatus].en,
          labelHi: statusLabels[newStatus].hi,
          timestamp: now,
          note
        };

        const updatedOrder: Order = {
          ...ord,
          status: newStatus,
          updatedAt: now,
          statusHistory: [...ord.statusHistory, newEntry]
        };

        if (newStatus === 'completed') {
          updatedOrder.paymentStatus = 'fully_paid';
        }

        // Notify customer
        sendNotification({
          targetRole: 'customer',
          recipientId: ord.customerId,
          titleEn: `Order Status Updated: ${ord.orderNumber}`,
          titleHi: `ऑर्डर स्थिति अपडेट: ${ord.orderNumber}`,
          messageEn: `Your order is now: ${statusLabels[newStatus].en}.`,
          messageHi: `आपके ऑर्डर की नई स्थिति: ${statusLabels[newStatus].hi}`,
          type: 'order'
        });

        return updatedOrder;
      })
    );

    // Sync status update with the MongoDB-backed Express API
    updateApiOrderStatus(orderId, newStatus, statusLabels[newStatus].en, statusLabels[newStatus].hi);

    if (newStatus === 'completed' || newStatus === 'cancelled') {
      const targetOrd = orders.find(o => o.id === orderId);
      if (targetOrd) {
        setTailors(prev =>
          prev.map(t =>
            t.id === targetOrd.tailorId
              ? {
                  ...t,
                  currentActiveOrders: Math.max(0, t.currentActiveOrders - 1),
                  completedOrdersCount: newStatus === 'completed' ? t.completedOrdersCount + 1 : t.completedOrdersCount
                }
              : t
          )
        );
      }
    }
  };

  const updateOrderPayment = (orderId: string, paymentStatus: Order['paymentStatus'], advancePaid: number) => {
    setOrders(prev => prev.map(order => order.id === orderId ? { ...order, paymentStatus, advancePaid } : order));
  };

  const updateTailorAvailability = (tailorId: string, availability: TailorAvailability) => {
    setTailors(prev => prev.map(t => (t.id === tailorId ? { ...t, availability } : t)));
    updateTailorAvailabilityApi(tailorId, availability).catch(() => undefined);
  };

  const updateTailorCapacity = async (tailorId: string, maxActiveOrders: number) => {
    try {
      const updated = await updateTailorCapacityApi(tailorId, maxActiveOrders);
      setTailors(prev => prev.map(t => (t.id === tailorId ? { ...t, ...updated } : t)));
    } catch {
      setTailors(prev => prev.map(t => (t.id === tailorId ? { ...t, maxActiveOrders } : t)));
    }
  };

  const updateTailorProfile = async (tailorId: string, updates: Partial<TailorProfile>) => {
    try {
      const updated = await updateTailorProfileApi(tailorId, updates);
      setTailors(prev => prev.map(t => (t.id === tailorId ? { ...t, ...updated } : t)));
    } catch {
      setTailors(prev => prev.map(t => (t.id === tailorId ? { ...t, ...updates } : t)));
    }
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
      try {
        await deleteTailorDesignApi(target.tailorId, id);
      } catch {
        // fallback to local state even if API fails
      }
    }
    setDesigns(prev => prev.filter(d => d.id !== id));
  };

  const addCategory = (cat: Omit<ServiceCategory, 'id'>) => {
    const newCat: ServiceCategory = {
      ...cat,
      id: 'cat_' + Date.now()
    };
    setCategories(prev => [...prev, newCat]);
    createCategoryApi(newCat);
  };

  const updateCategory = (id: string, updates: Partial<ServiceCategory>) => {
    setCategories(prev => prev.map(c => (c.id === id ? { ...c, ...updates } : c)));
  };

  const deleteCategory = (id: string) => {
    setCategories(prev => prev.filter(c => c.id !== id));
    deleteCategoryApi(id);
  };

  const addVillageToDistrict = (stateId: string, districtId: string, villageName: string) => {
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
    addVillageApi(stateId, districtId, villageName);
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

  const submitCustomRequest = (req: Omit<CustomDesignRequest, 'id' | 'createdAt' | 'status' | 'offers'>) => {
    const newReq: CustomDesignRequest = {
      ...req,
      id: 'req_' + Date.now(),
      createdAt: new Date().toISOString(),
      status: 'open',
      offers: []
    };
    setCustomRequests(prev => [newReq, ...prev]);

    // Send to backend API
    createApiCustomRequest(newReq);

    // Notify nearby tailors
    sendNotification({
      targetRole: 'tailor',
      titleEn: 'New Custom Design Request!',
      titleHi: 'नया विशेष डिज़ाइन अनुरोध!',
      messageEn: `${newReq.customerName} uploaded a design photo for bidding in ${newReq.customerVillage}.`,
      messageHi: `${newReq.customerVillage} में ${newReq.customerName} ने डिज़ाइन फोटो अपलोड किया है।`,
      type: 'quote'
    });

    return newReq;
  };

  const submitQuoteOffer = (requestId: string, offer: Omit<QuoteOffer, 'id' | 'createdAt'>) => {
    const newOffer: QuoteOffer = {
      ...offer,
      id: 'off_' + Date.now(),
      createdAt: new Date().toISOString()
    };

    setCustomRequests(prev =>
      prev.map(r => (r.id === requestId ? { ...r, offers: [...r.offers, newOffer] } : r))
    );

    // Send to backend API
    submitApiQuoteOffer(requestId, newOffer);

    const targetReq = customRequests.find(r => r.id === requestId);
    if (targetReq) {
      sendNotification({
        targetRole: 'customer',
        recipientId: targetReq.customerId,
        titleEn: `New Price Quote from ${offer.tailorName}`,
        titleHi: `${offer.tailorName} की ओर से नया सिलाई प्रस्ताव`,
        messageEn: `Tailor quoted ₹${offer.price} for your custom design.`,
        messageHi: `दर्जी ने आपके डिज़ाइन के लिए ₹${offer.price} की दर बताई है।`,
        type: 'quote'
      });
    }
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

  const addReview = (orderId: string, rating: number, comment: string) => {
    const targetOrd = orders.find(o => o.id === orderId);
    if (!targetOrd) return;

    const newRev: Review = {
      id: 'rev_' + Date.now(),
      orderId,
      customerId: targetOrd.customerId,
      customerName: targetOrd.customerName,
      customerVillage: targetOrd.customerVillage,
      tailorId: targetOrd.tailorId,
      rating,
      comment,
      date: new Date().toISOString().split('T')[0]
    };

    setReviews(prev => [newRev, ...prev]);

    // Update order with rating
    setOrders(prev => prev.map(o => (o.id === orderId ? { ...o, rating, reviewText: comment } : o)));

    // Recalculate tailor rating average
    const tailorReviews = [...reviews.filter(r => r.tailorId === targetOrd.tailorId), newRev];
    const avg = tailorReviews.reduce((sum, r) => sum + r.rating, 0) / tailorReviews.length;

    setTailors(prev =>
      prev.map(t => (t.id === targetOrd.tailorId ? { ...t, rating: Number(avg.toFixed(1)), reviewCount: tailorReviews.length } : t))
    );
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

  const deleteReview = (reviewId: string) => {
    setReviews(prev => prev.filter(r => r.id !== reviewId));
  };

  const toggleBlockUser = async (userId: string) => {
    const targetUser = customers.find(c => c.id === userId);
    if (!targetUser) return;

    const nextState = !targetUser.isBlocked;
    try {
      const updated = await blockUserApi(userId, nextState);
      setCustomers(prev => prev.map(c => (c.id === userId ? { ...c, isBlocked: Boolean(updated?.isBlocked ?? nextState) } : c)));
    } catch {
      setCustomers(prev => prev.map(c => (c.id === userId ? { ...c, isBlocked: nextState } : c)));
    }
  };

  const resolveComplaint = async (complaintId: string, status: 'investigating' | 'resolved', note?: string) => {
    try {
      const updated = await resolveComplaintApi(complaintId, status, note);
      setComplaints(prev => prev.map(cmp => (cmp.id === complaintId ? { ...cmp, status: updated?.status || status, resolutionNote: updated?.resolutionNote || note } : cmp)));
    } catch {
      setComplaints(prev => prev.map(cmp => (cmp.id === complaintId ? { ...cmp, status, resolutionNote: note } : cmp)));
    }
  };

  return (
    <DataContext.Provider
      value={{
        locations,
        categories,
        tailors,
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
        updateOrderStatus,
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
