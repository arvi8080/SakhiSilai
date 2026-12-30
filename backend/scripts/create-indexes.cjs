require('dotenv').config();
const mongoose = require('mongoose');

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  await db.collection('users').createIndex({ phone: 1 }, { unique: true, sparse: true });
  await db.collection('users').createIndex({ email: 1 }, { unique: true, sparse: true });
  await db.collection('users').createIndex({ role: 1, isBlocked: 1 });
  await db.collection('users').createIndex({ isActive: 1, isBlocked: 1 });
  await db.collection('orders').createIndex({ customer: 1, status: 1, createdAt: -1 });
  await db.collection('orders').createIndex({ sakhi: 1, status: 1, createdAt: -1 });
  await db.collection('orders').createIndex({ status: 1, createdAt: -1 });
  await db.collection('orders').createIndex({ payout: 1 }, { sparse: true });
  await db.collection('sakhiprofiles').createIndex({ user: 1 }, { unique: true });
  await db.collection('sakhiprofiles').createIndex({ isApproved: 1, isBlocked: 1 });
  await db.collection('reviews').createIndex({ order: 1 }, { unique: true });
  await db.collection('reviews').createIndex({ sakhi: 1, createdAt: -1 });
  await db.collection('payouts').createIndex({ sakhi: 1, status: 1, createdAt: -1 });
  await db.collection('payouts').createIndex({ orders: 1 });
  await db.collection('services').createIndex({ category: 1 });
  await db.collection('services').createIndex({ isActive: 1 });
  await db.collection('sakhiserviceprices').createIndex({ sakhi: 1, service: 1 }, { unique: true });
  await db.collection('sakhiserviceprices').createIndex({ service: 1, isActive: 1 });
  await db.collection('sakhiprofiles').createIndex({ servicePincodes: 1, isApproved: 1 });
  await db.collection('waitlistrequests').createIndex({ pincode: 1, createdAt: -1 });
  await db.collection('auditlogs').createIndex({ createdAt: -1 });
  await db.collection('refreshtokens').createIndex({ user: 1, revokedAt: 1 });
  await db.collection('refreshtokens').createIndex({ familyId: 1 });
  await db.collection('refreshtokens').createIndex({ tokenHash: 1 }, { unique: true });
  await db.collection('refreshtokens').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection('otprequests').createIndex({ phone: 1, createdAt: -1 });
  await db.collection('otprequests').createIndex({ ipHash: 1, createdAt: -1 });
  await db.collection('otprequests').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection('customRequests').createIndex({ id: 1 }, { unique: true });
  await db.collection('customRequests').createIndex({ customerId: 1, status: 1 });
  await db.collection('complaints').createIndex({ id: 1 }, { unique: true });
  await db.collection('complaints').createIndex({ status: 1, createdAt: -1 });
  await db.collection('notifications').createIndex({ id: 1 }, { unique: true });
  await db.collection('notifications').createIndex({ targetRole: 1, timestamp: -1 });
  await db.collection('locations').createIndex({ id: 1 }, { unique: true });
  console.log('Database indexes created');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(async () => mongoose.disconnect());
