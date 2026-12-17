require('dotenv').config();

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is required');
  if (process.env.NODE_ENV === 'production' && !process.env.SEED_ADMIN_PASSWORD) {
    throw new Error('SEED_ADMIN_PASSWORD is required in production');
  }

  await mongoose.connect(uri);
  const db = mongoose.connection.db;

  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Development-Only-Admin-123';
  const adminPasswordHash = await bcrypt.hash(adminPassword, 12);
  await db.collection('users').updateOne(
    { role: 'admin', $or: [{ phone: '+919999900001' }, { email: 'admin@sakhisilai.org' }] },
    {
      $set: {
        name: 'SakhiSilai Admin',
        phone: '+919999900001',
        email: 'admin@sakhisilai.org',
        passwordHash: adminPasswordHash,
        role: 'admin',
        isActive: true,
        isBlocked: false,
        language: 'hi',
        lastLoginAt: null,
        failedLoginAttempts: 0
      },
      $setOnInsert: { createdAt: new Date() }
    },
    { upsert: true }
  );

  const services = [
    ['blouse', 'ब्लाउज सिलाई', 'Blouse Stitching', 'Blouse Stitching', 'blouse', 250, 900, 3],
    ['suit', 'सूट एवं सलवार सिलाई', 'Suit and Salwar Stitching', 'Suit and Salwar Stitching', 'suit', 450, 1400, 4],
    ['dress', 'ड्रेस एवं कुर्ती', 'Dress and Kurti', 'Dress and Kurti', 'dress', 400, 1600, 4],
    ['kids', 'बच्चों के कपड़े', 'Kids Clothing', 'Kids Clothing', 'kids', 200, 700, 2],
    ['anarkali', 'अनारकली ड्रेस', 'Anarkali Dress', 'Anarkali Dress', 'anarkali', 500, 1800, 5],
    ['alterations', 'अल्टरेशन एवं फिटिंग', 'Alterations and Fitting', 'Alterations and Fitting', 'alterations', 80, 500, 1]
  ];

  for (const [id, hi, en, mr, category, priceMin, priceMax, estimatedDays] of services) {
    await db.collection('services').updateOne(
      { category },
      {
        $set: {
          name: { hi, en, mr },
          category,
          priceMin,
          priceMax,
          estimatedDays,
          isActive: true
        },
        $setOnInsert: { createdAt: new Date() }
      },
      { upsert: true }
    );
  }

  if (process.env.NODE_ENV !== 'production') {
    console.log('Development mode: demo Sakhi records are not created by this production-safe seed.');
  }

  await db.collection('commissionconfigs').updateOne(
    {},
    {
      $setOnInsert: {
        percent: Number(process.env.COMMISSION_PERCENT || 5),
        createdAt: new Date()
      }
    },
    { upsert: true }
  );

  console.log(`Seed completed: 1 admin and ${services.length} services${process.env.NODE_ENV === 'production' ? '' : '; no demo users'}`);
}

main()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
