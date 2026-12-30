export type UserRole = 'customer' | 'sakhi' | 'tailor' | 'admin';

export type Language = 'en' | 'hi' | 'mr';

export type TailorAvailability = 'available' | 'limited' | 'unavailable';

export interface User {
  id: string;
  name: string;
  phone: string;
  email?: string;
  role: UserRole;
  village: string;
  district: string;
  state: string;
  avatar?: string;
  createdAt: string;
  isVerified?: boolean;
  isBlocked?: boolean;
}

export interface TailorProfile {
  id: string;
  userId?: string;
  name: string;
  phone: string;
  avatar: string;
  state: string;
  district: string;
  village: string;
  addressApprox: string;
  addressFull?: string;
  bio: string;
  experienceYears: number;
  rating: number;
  reviewCount: number;
  completedOrdersCount: number;
  availability: TailorAvailability;
  maxActiveOrders: number;
  currentActiveOrders: number;
  servicesOffered: string[];
  startingPrice: number;
  estCompletionDays: number;
  skills: string[];
  galleryImages: string[];
  isVerified: boolean;
  applicationStatus?: 'pending' | 'approved' | 'rejected';
  joinedDate: string;
}

export interface ServiceCategory {
  id: string;
  nameEn: string;
  nameHi: string;
  iconName: string;
  descriptionEn: string;
  descriptionHi: string;
  startingPrice: number;
  priceMin?: number;
  priceMax?: number;
  estDays: number;
  popular?: boolean;
}

export interface DesignCatalogItem {
  id: string;
  tailorId: string;
  tailorName?: string;
  categoryId: string;
  categoryName: string;
  serviceId?: string;
  title: string;
  titleHi?: string;
  image: string;
  price: number;
  estDays: number;
  description: string;
  isAvailable: boolean;
}

export type FabricHandoverMethod = 'customer_drop' | 'delivery_pickup';

export interface MeasurementProfile {
  id: string;
  userId: string;
  label: string;
  clothingType: string;
  bustOrChest?: string;
  waist?: string;
  hips?: string;
  length?: string;
  shoulder?: string;
  sleeveLength?: string;
  neckDepth?: string;
  additionalNotes?: string;
}

export const ORDER_STATUSES = [
  'requested',
  'assigned',
  'accepted',
  'fabric_received',
  'cutting_started',
  'stitching',
  'quality_check',
  'ready',
  'delivered',
  'completed',
  'cancelled'
] as const;

export type OrderStatus = typeof ORDER_STATUSES[number];
export type OrderPaymentStatus = 'cash_pending' | 'online_pending' | 'online_processing' | 'advance_paid' | 'fully_paid' | 'cash_received';
export type OrderActionRole = 'customer' | 'sakhi' | 'admin';

export const ORDER_STATUS_LABELS: Record<OrderStatus, { en: string; hi: string }> = {
  requested: { en: 'Order requested', hi: 'ऑर्डर भेजा गया' },
  assigned: { en: 'Waiting for Sakhi', hi: 'सखी की स्वीकृति का इंतज़ार' },
  accepted: { en: 'Accepted by Sakhi', hi: 'सखी ने स्वीकार किया' },
  fabric_received: { en: 'Fabric received', hi: 'कपड़ा प्राप्त हुआ' },
  cutting_started: { en: 'Cutting started', hi: 'कटाई शुरू हुई' },
  stitching: { en: 'Stitching in progress', hi: 'सिलाई जारी है' },
  quality_check: { en: 'Quality check', hi: 'गुणवत्ता जाँच' },
  ready: { en: 'Ready for handover', hi: 'सौंपने के लिए तैयार' },
  delivered: { en: 'Handed over', hi: 'सौंप दिया गया' },
  completed: { en: 'Order completed', hi: 'ऑर्डर पूरा हुआ' },
  cancelled: { en: 'Order cancelled', hi: 'ऑर्डर रद्द हुआ' }
};

const ORDER_TRANSITIONS: Record<OrderStatus, Partial<Record<OrderStatus, OrderActionRole[]>>> = {
  requested: { assigned: ['admin'], cancelled: ['customer', 'admin'] },
  assigned: { accepted: ['sakhi'], requested: ['sakhi'], cancelled: ['customer', 'admin'] },
  accepted: { fabric_received: ['sakhi', 'admin'] },
  fabric_received: { cutting_started: ['sakhi', 'admin'] },
  cutting_started: { stitching: ['sakhi', 'admin'] },
  stitching: { quality_check: ['sakhi', 'admin'] },
  quality_check: { ready: ['sakhi', 'admin'] },
  ready: { delivered: ['sakhi', 'admin'] },
  delivered: { completed: ['customer', 'admin'] },
  completed: {},
  cancelled: {}
};

export function getAllowedOrderTransitions(status: OrderStatus, role: OrderActionRole): OrderStatus[] {
  return Object.entries(ORDER_TRANSITIONS[status])
    .filter(([, roles]) => roles?.includes(role))
    .map(([target]) => target as OrderStatus);
}

export interface StatusHistoryEntry {
  status: OrderStatus;
  labelEn: string;
  labelHi: string;
  timestamp: string;
  note?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerVillage: string;
  customerDistrict: string;
  customerState: string;
  tailorId: string;
  tailorName: string;
  tailorVillage: string;
  tailorPhone: string;
  categoryId: string;
  categoryName: string;
  designTitle: string;
  designImage?: string;
  price: number;
  sakhiAmount?: number;
  advancePaid: number;
  paymentMethod: 'cod' | 'upi' | 'partial_advance';
  paymentStatus: OrderPaymentStatus;
  status: OrderStatus;
  handoverMethod: FabricHandoverMethod;
  hasDeliveryAvailable: boolean;
  measurements: MeasurementProfile | string | Record<string, unknown>;
  specialInstructions: string;
  requiredDate: string;
  createdAt: string;
  updatedAt: string;
  statusHistory: StatusHistoryEntry[];
  rating?: number;
  reviewText?: string;
  sakhiPhone?: string;
  sakhiAddress?: string;
}

export interface OrderPlacementInput {
  serviceId?: string;
  sakhiId: string;
  deliveryPincode: string;
  deliveryAddress: string;
  items: Array<{ quantity: number; designId?: string; title?: string }>;
  measurements: Record<string, unknown>;
  fabricProvidedBy: 'customer' | 'sakhi';
  deadline: string;
  notes?: string;
}

export interface QuoteOffer {
  id: string;
  tailorId: string;
  tailorName: string;
  tailorVillage: string;
  tailorRating: number;
  tailorPhone: string;
  price: number;
  estDays: number;
  note: string;
  createdAt: string;
}

export interface CustomDesignRequest {
  id: string;
  customerId: string;
  customerName: string;
  customerVillage: string;
  customerDistrict: string;
  customerState: string;
  requestTitle: string;
  clothingCategory: string;
  referenceImage: string;
  specialInstructions: string;
  requiredDate: string;
  createdAt: string;
  status: 'open' | 'quote_accepted' | 'closed';
  acceptedQuoteId?: string;
  offers: QuoteOffer[];
}

export interface VillageLocation {
  name: string;
  pincode?: string;
}

export interface DistrictLocation {
  id: string;
  name: string;
  villages: string[];
}

export interface StateLocation {
  id: string;
  name: string;
  districts: DistrictLocation[];
}

export interface Review {
  id: string;
  orderId: string;
  customerId: string;
  customerName: string;
  customerVillage: string;
  tailorId: string;
  rating: number;
  comment: string;
  date: string;
  isModerated?: boolean;
}

export interface SystemNotification {
  id: string;
  targetRole: 'all' | 'customer' | 'tailor' | 'admin';
  recipientId?: string;
  titleEn: string;
  titleHi: string;
  messageEn: string;
  messageHi: string;
  timestamp: string;
  isRead: boolean;
  type: 'order' | 'quote' | 'admin' | 'info';
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  customerId: string;
  tailorId: string;
  amount: number;
  paymentMethod: 'cod' | 'upi' | 'partial_advance';
  paymentStatus: Extract<OrderPaymentStatus, 'advance_paid' | 'fully_paid'>;
  transactionId: string;
  timestamp: string;
  receiptUrl?: string;
}

export interface Complaint {
  id: string;
  orderId?: string;
  orderNumber?: string;
  complainantName: string;
  complainantRole: 'customer' | 'tailor';
  complainantPhone: string;
  againstName: string;
  category: 'delay' | 'fabric' | 'stitching' | 'payment' | 'cancellation';
  subject: string;
  description: string;
  status: 'open' | 'investigating' | 'resolved';
  createdAt: string;
  resolutionNote?: string;
}


