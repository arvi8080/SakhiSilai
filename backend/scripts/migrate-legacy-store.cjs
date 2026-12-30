/*
 * One-off idempotent migration from legacy db.ts proxy collections to Mongoose-compatible schemas.
 * Usage:
 *   node scripts/migrate-legacy-store.cjs --dry-run
 *   node scripts/migrate-legacy-store.cjs
 * Never prints MONGO_URI.
 */
require('dotenv').config();
const mongoose = require('mongoose');

const dryRun = process.argv.includes('--dry-run');

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is required');

  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  const summary = {
    customRequests: 0,
    complaints: 0,
    notifications: 0,
    locations: 0,
    legacyOrdersFlagged: 0
  };

  // 1. customRequests: ensure required string defaults and valid status enum
  const customCursor = db.collection('customRequests').find({});
  for await (const doc of customCursor) {
    const status = ['open', 'quote_accepted', 'closed'].includes(doc.status) ? doc.status : 'open';
    const updates = {
      customerVillage: typeof doc.customerVillage === 'string' ? doc.customerVillage : '',
      customerDistrict: typeof doc.customerDistrict === 'string' ? doc.customerDistrict : '',
      customerState: typeof doc.customerState === 'string' ? doc.customerState : '',
      referenceImage: typeof doc.referenceImage === 'string' ? doc.referenceImage : '',
      specialInstructions: typeof doc.specialInstructions === 'string' ? doc.specialInstructions : '',
      status,
      offers: Array.isArray(doc.offers) ? doc.offers.map(offer => ({ ...offer, tailorPhone: '' })) : []
    };
    summary.customRequests += 1;
    if (!dryRun) {
      await db.collection('customRequests').updateOne({ _id: doc._id }, { $set: updates });
    }
  }

  // 2. complaints: ensure string id, valid status enum, resolutionNote default
  const complaintCursor = db.collection('complaints').find({});
  for await (const doc of complaintCursor) {
    const id = typeof doc.id === 'string' && doc.id.trim() ? doc.id : String(doc._id);
    const status = ['open', 'investigating', 'resolved'].includes(doc.status) ? doc.status : 'open';
    summary.complaints += 1;
    if (!dryRun) {
      await db.collection('complaints').updateOne(
        { _id: doc._id },
        { $set: { id, status, resolutionNote: typeof doc.resolutionNote === 'string' ? doc.resolutionNote : '' } }
      );
    }
  }

  // 3. notifications: ensure valid targetRole and string timestamp
  const notifCursor = db.collection('notifications').find({});
  for await (const doc of notifCursor) {
    const targetRole = ['all', 'customer', 'tailor', 'sakhi', 'admin'].includes(doc.targetRole) ? doc.targetRole : 'all';
    const id = typeof doc.id === 'string' && doc.id.trim() ? doc.id : String(doc._id);
    const timestamp = typeof doc.timestamp === 'string' && doc.timestamp ? doc.timestamp : new Date().toISOString();
    summary.notifications += 1;
    if (!dryRun) {
      await db.collection('notifications').updateOne(
        { _id: doc._id },
        { $set: { id, targetRole, timestamp, isRead: Boolean(doc.isRead) } }
      );
    }
  }

  // 4. locations: ensure districts array shape
  const locCursor = db.collection('locations').find({});
  for await (const doc of locCursor) {
    const districts = Array.isArray(doc.districts)
      ? doc.districts.map(d => ({
          id: String(d.id || d.name || '').trim(),
          name: String(d.name || d.id || '').trim(),
          villages: Array.isArray(d.villages) ? [...new Set(d.villages.map(v => String(v).trim()).filter(Boolean))] : []
        }))
      : [];
    summary.locations += 1;
    if (!dryRun) {
      await db.collection('locations').updateOne({ _id: doc._id }, { $set: { districts } });
    }
  }

  // 5. Inspect legacy orders (db.ts shape used string customerId/tailorId instead of ObjectId customer/sakhi)
  const legacyOrders = await db.collection('orders').find({
    customer: { $exists: false },
    customerId: { $type: 'string' }
  }).toArray();
  summary.legacyOrdersFlagged = legacyOrders.length;

  console.log(JSON.stringify({ event: 'legacy_store_migration', dryRun, summary }));
}

main()
  .catch(error => {
    console.error(`Migration failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
