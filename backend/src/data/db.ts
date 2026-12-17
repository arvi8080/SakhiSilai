import { collection, connectMongo } from './mongo.js';
import type {
  User, TailorProfile, ServiceCategory, DesignCatalogItem, Order,
  CustomDesignRequest, QuoteOffer, LocationState, Review,
  SystemNotification, PaymentRecord
} from '../types/index.js';

const state = {
  users: [] as (User & { password?: string; isBlocked?: boolean })[],
  complaints: [] as any[],
  tailors: [] as TailorProfile[],
  categories: [] as ServiceCategory[],
  designs: [] as DesignCatalogItem[],
  orders: [] as Order[],
  customRequests: [] as CustomDesignRequest[],
  reviews: [] as Review[],
  notifications: [] as SystemNotification[],
  locations: [] as LocationState[],
  measurements: [] as any[],
  payments: [] as PaymentRecord[],
  paymentIntents: [] as any[],
  idempotency: [] as { scope: string; idempotencyKey: string; ownerId: string; responseJson: string }[]
};

async function loadCollection<T>(name: string): Promise<T[]> {
  const rows = await collection(name).find({}).toArray();
  return rows.map(row => {
    const { _id, ...data } = row;
    return data as T;
  });
}

function persist(name: string, id: string, document: unknown, remove = false) {
  const operation = remove
    ? collection(name).deleteOne({ id })
    : collection(name).updateOne({ id }, { $set: document as object }, { upsert: true });
  void operation.catch(error => {
    console.error(JSON.stringify({ level: 'error', event: 'mongo_write_failed', collection: name, id, message: error.message }));
  });
}

export async function initMongoDatabase(): Promise<void> {
  await connectMongo();
  const [users, complaints, tailors, categories, designs, orders, customRequests, reviews, notifications, locations, measurements, payments, paymentIntents, idempotency] =
    await Promise.all([
      loadCollection<User & { password?: string; isBlocked?: boolean }>('users'),
      loadCollection<any>('complaints'),
      loadCollection<TailorProfile>('tailors'),
      loadCollection<ServiceCategory>('categories'),
      loadCollection<DesignCatalogItem>('designs'),
      loadCollection<Order>('orders'),
      loadCollection<CustomDesignRequest>('customRequests'),
      loadCollection<Review>('reviews'),
      loadCollection<SystemNotification>('notifications'),
      loadCollection<LocationState>('locations'),
      loadCollection<any>('measurements'),
      loadCollection<PaymentRecord>('payments'),
      loadCollection<any>('paymentIntents'),
      loadCollection<{ scope: string; idempotencyKey: string; ownerId: string; responseJson: string }>('idempotency')
    ]);

  Object.assign(state, { users, complaints, tailors, categories, designs, orders, customRequests, reviews, notifications, locations, measurements, payments, paymentIntents, idempotency });

  if (state.categories.length === 0) {
    state.categories = [
      { id: 'blouse', nameEn: 'Blouse Stitching', nameHi: 'Ã Â¤Â¬Ã Â¥ÂÃ Â¤Â²Ã Â¤Â¾Ã Â¤â€°Ã Â¤Å“ Ã Â¤Â¸Ã Â¤Â¿Ã Â¤Â²Ã Â¤Â¾Ã Â¤Ë†', iconName: 'Scissors', descriptionEn: 'Custom blouse stitching', descriptionHi: 'Ã Â¤â€¢Ã Â¤Â¸Ã Â¥ÂÃ Â¤Å¸Ã Â¤Â® Ã Â¤Â¬Ã Â¥ÂÃ Â¤Â²Ã Â¤Â¾Ã Â¤â€°Ã Â¤Å“ Ã Â¤Â¸Ã Â¤Â¿Ã Â¤Â²Ã Â¤Â¾Ã Â¤Ë†', startingPrice: 300, estDays: 3, popular: true },
      { id: 'suit', nameEn: 'Suit & Salwar Stitching', nameHi: 'Ã Â¤Â¸Ã Â¥â€šÃ Â¤Å¸ Ã Â¤ÂÃ Â¤ÂµÃ Â¤â€š Ã Â¤Â¸Ã Â¤Â²Ã Â¤ÂµÃ Â¤Â¾Ã Â¤Â° Ã Â¤Â¸Ã Â¤Â¿Ã Â¤Â²Ã Â¤Â¾Ã Â¤Ë†', iconName: 'Shirt', descriptionEn: 'Suit and salwar stitching', descriptionHi: 'Ã Â¤Â¸Ã Â¥â€šÃ Â¤Å¸ Ã Â¤â€Ã Â¤Â° Ã Â¤Â¸Ã Â¤Â²Ã Â¤ÂµÃ Â¤Â¾Ã Â¤Â° Ã Â¤Â¸Ã Â¤Â¿Ã Â¤Â²Ã Â¤Â¾Ã Â¤Ë†', startingPrice: 450, estDays: 4, popular: true },
      { id: 'dress', nameEn: 'Dress & Kurti', nameHi: 'Ã Â¤Â¡Ã Â¥ÂÃ Â¤Â°Ã Â¥â€¡Ã Â¤Â¸ Ã Â¤ÂÃ Â¤ÂµÃ Â¤â€š Ã Â¤â€¢Ã Â¥ÂÃ Â¤Â°Ã Â¥ÂÃ Â¤Â¤Ã Â¥â‚¬', iconName: 'Sparkles', descriptionEn: 'Dress and kurti stitching', descriptionHi: 'Ã Â¤Â¡Ã Â¥ÂÃ Â¤Â°Ã Â¥â€¡Ã Â¤Â¸ Ã Â¤â€Ã Â¤Â° Ã Â¤â€¢Ã Â¥ÂÃ Â¤Â°Ã Â¥ÂÃ Â¤Â¤Ã Â¥â‚¬ Ã Â¤Â¸Ã Â¤Â¿Ã Â¤Â²Ã Â¤Â¾Ã Â¤Ë†', startingPrice: 500, estDays: 4 }
    ];
    for (const category of state.categories) persist('categories', category.id, category);
  }

  if (state.locations.length === 0) {
    state.locations = [{ id: 'uttar_pradesh', name: 'Uttar Pradesh', districts: [{ id: 'lucknow', name: 'Lucknow', villages: ['Mohanlalganj'] }] }];
    for (const location of state.locations) persist('locations', location.id, location);
  }
}

class MongoDatabaseProxy {
  get users() { return state.users; }
  get complaints() { return state.complaints; }
  get tailors() { return state.tailors; }
  get categories() { return state.categories; }
  get designs() { return state.designs; }
  get orders() { return state.orders; }
  get customRequests() { return state.customRequests; }
  get reviews() { return state.reviews; }
  get notifications() { return state.notifications; }
  get locations() { return state.locations; }
  get payments() { return state.payments; }

  listOrders(customerId?: string, tailorId?: string) {
    return state.orders.filter(order => (!customerId || order.customerId === customerId) && (!tailorId || order.tailorId === tailorId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  getOrderById(orderId: string) { return state.orders.find(order => order.id === orderId); }
  listReviews(customerId?: string) { return state.reviews.filter(review => !customerId || review.customerId === customerId).sort((a, b) => b.date.localeCompare(a.date)); }
  listMeasurements(userId: string) { return state.measurements.filter(item => item.userId === userId); }

  addUser(user: User & { password?: string }) { state.users = state.users.filter(item => item.id !== user.id); state.users.push(user); persist('users', user.id, user); }
  updateUserPasswordById(userId: string, passwordHash: string) { const user = state.users.find(item => item.id === userId); if (user) { user.password = passwordHash; persist('users', userId, user); } }
  updateUserPassword(email: string, passwordHash: string) { const clean = email.trim().toLowerCase(); const user = state.users.find(item => item.email?.toLowerCase() === clean || item.phone === clean); if (user) { user.password = passwordHash; persist('users', user.id, user); } }
  updateUserAvatarById(userId: string, avatar: string) { const user = state.users.find(item => item.id === userId); if (user) { user.avatar = avatar; persist('users', userId, user); } }
  updateTailorAvatarByUserId(userId: string, avatar: string) { const tailor = state.tailors.find(item => item.userId === userId); if (tailor) { tailor.avatar = avatar; persist('tailors', tailor.id, tailor); } }
  getIdempotencyRecord(scope: string, key: string) { return state.idempotency.find(item => item.scope === scope && item.idempotencyKey === key); }
  addIdempotencyRecord(scope: string, key: string, ownerId: string, response: unknown) { const record = { scope, idempotencyKey: key, ownerId, responseJson: JSON.stringify(response) }; state.idempotency.push(record); persist('idempotency', `${scope}:${key}`, record); }
  addTailor(tailor: TailorProfile) { state.tailors.push(tailor); persist('tailors', tailor.id, tailor); }
  verifyTailor(tailorId: string, isVerified: boolean) {
    const tailor = state.tailors.find(item => item.id === tailorId);
    if (tailor) { tailor.isVerified = isVerified; persist('tailors', tailorId, tailor); const user = state.users.find(item => item.id === tailor.userId); if (user) { user.isVerified = isVerified; user.role = isVerified ? 'tailor' : 'customer'; persist('users', user.id, user); } }
  }
  addOrder(order: Order) { state.orders.push(order); persist('orders', order.id, order); }
  updateOrderStatus(orderId: string, status: string, historyEntry?: any) {
    const order = state.orders.find(item => item.id === orderId);
    if (!order) return;
    order.status = status as Order['status']; order.updatedAt = new Date().toISOString(); if (historyEntry) order.statusHistory.push(historyEntry); persist('orders', orderId, order);
  }
  addCustomRequest(request: CustomDesignRequest) { state.customRequests.unshift(request); persist('customRequests', request.id, request); }
  acceptCustomRequestQuote(requestId: string, offerId: string) { const request = state.customRequests.find(item => item.id === requestId); if (!request || request.status !== 'open') return false; request.status = 'quote_accepted'; request.acceptedQuoteId = offerId; persist('customRequests', requestId, request); return true; }
  addOfferToCustomRequest(requestId: string, offer: QuoteOffer) { const request = state.customRequests.find(item => item.id === requestId); if (request) { request.offers.push(offer); persist('customRequests', requestId, request); } }
  updateTailorAvailability(tailorId: string, availability: string) { const tailor = state.tailors.find(item => item.id === tailorId); if (tailor) { tailor.availability = availability as TailorProfile['availability']; persist('tailors', tailorId, tailor); } }
  updateTailorProfile(tailorId: string, updates: Partial<TailorProfile>) { const tailor = state.tailors.find(item => item.id === tailorId); if (tailor) { Object.assign(tailor, updates); persist('tailors', tailorId, tailor); } }
  updateTailorCapacity(tailorId: string, maxActiveOrders: number) { const tailor = state.tailors.find(item => item.id === tailorId); if (tailor) { tailor.maxActiveOrders = maxActiveOrders; persist('tailors', tailorId, tailor); } }
  updateDesign(id: string, updates: Partial<DesignCatalogItem>) { const design = state.designs.find(item => item.id === id); if (design) { Object.assign(design, updates); persist('designs', id, design); } }
  deleteDesign(id: string) { state.designs = state.designs.filter(item => item.id !== id); persist('designs', id, {}, true); }
  toggleUserBlock(userId: string, isBlocked: boolean) { const user = state.users.find(item => item.id === userId); if (user) { user.isBlocked = isBlocked; persist('users', userId, user); } }
  resolveComplaint(complaintId: string, status: 'investigating' | 'resolved', note?: string) { const complaint = state.complaints.find(item => item.id === complaintId); if (complaint) { complaint.status = status; complaint.resolutionNote = note || ''; persist('complaints', complaintId, complaint); } }
  addComplaint(complaint: any) { state.complaints.unshift(complaint); persist('complaints', complaint.id, complaint); }
  addDesign(design: DesignCatalogItem) { state.designs.push(design); persist('designs', design.id, design); }
  addCategory(category: ServiceCategory) { state.categories.push(category); persist('categories', category.id, category); }
  updateCategory(id: string, updates: Partial<ServiceCategory>) { const category = state.categories.find(item => item.id === id); if (category) { Object.assign(category, updates); persist('categories', id, category); } }
  deleteCategory(id: string) { state.categories = state.categories.filter(item => item.id !== id); persist('categories', id, {}, true); }
  addVillage(stateId: string, districtId: string, villageName: string) {
    const location = state.locations.find(item => item.id === stateId || item.name === stateId);
    if (!location) return false;
    const district = location.districts.find(item => item.id === districtId || item.name === districtId);
    if (!district) return false;
    if (!district.villages.includes(villageName)) district.villages.push(villageName);
    persist('locations', location.id, location);
    return true;
  }
  addNotification(notification: SystemNotification) { state.notifications.unshift(notification); persist('notifications', notification.id, notification); }
  getPaymentsByOrder(orderId: string) { return state.payments.filter(payment => payment.orderId === orderId); }
  addPayment(payment: PaymentRecord) { state.payments.push(payment); persist('payments', payment.id, payment); }
  updateOrderPayment(orderId: string, paymentStatus: string, advancePaid: number) { const order = state.orders.find(item => item.id === orderId); if (order) { order.paymentStatus = paymentStatus as Order['paymentStatus']; order.advancePaid = advancePaid; persist('orders', orderId, order); } }
  getPaymentIntentByKey(key: string) { return state.paymentIntents.find(intent => intent.idempotencyKey === key); }
  getPaymentIntentByRazorpayOrderId(orderId: string) { return state.paymentIntents.find(intent => intent.razorpayOrderId === orderId); }
  upsertPaymentIntent(intent: any) {
    const index = state.paymentIntents.findIndex(item => item.idempotencyKey === intent.idempotencyKey);
    if (index >= 0) state.paymentIntents[index] = { ...state.paymentIntents[index], ...intent };
    else state.paymentIntents.push(intent);
    persist('paymentIntents', intent.idempotencyKey, intent);
  }
}

export const db = new MongoDatabaseProxy();
