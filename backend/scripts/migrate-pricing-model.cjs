require('dotenv').config();
const mongoose = require('mongoose');

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is required');
  await mongoose.connect(uri);
  const db = mongoose.connection.db;

  const services = db.collection('services');
  const cursor = services.find({ $or: [{ priceMin: { $exists: false } }, { priceMax: { $exists: false } }], basePrice: { $exists: true } });
  let migrated = 0;
  for await (const service of cursor) {
    const price = Number(service.basePrice);
    if (!Number.isFinite(price) || price < 0) continue;
    await services.updateOne(
      { _id: service._id },
      { $set: { priceMin: price, priceMax: price, basePriceMigrationComplete: true } }
    );
    migrated++;
  }

  await db.collection('orders').updateMany(
    { pricingSource: { $exists: false }, unitPrice: { $exists: false } },
    [{ $set: { pricingSource: 'legacy', unitPrice: { $ifNull: ['$totalAmount', 0] } } }]
  );
  console.log(`Pricing migration completed: ${migrated} services migrated; existing orders marked legacy`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(async () => mongoose.disconnect());
