import mongoose from 'mongoose';

let connectPromise: Promise<typeof mongoose> | null = null;

export function mongoUri(): string {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    throw new Error('MONGO_URI is required');
  }
  return uri;
}

export function connectMongo(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve(mongoose);
  }
  if (!connectPromise) {
    connectPromise = mongoose.connect(mongoUri(), {
      maxPoolSize: 20,
      minPoolSize: 2,
      serverSelectionTimeoutMS: 10_000,
      socketTimeoutMS: 30_000
    });
  }
  return connectPromise;
}

export function collection(name: string) {
  return mongoose.connection.collection(name);
}

export async function mongoHealthCheck(): Promise<boolean> {
  await connectMongo();
  const result = await mongoose.connection.db?.admin().ping();
  return result?.ok === 1;
}
