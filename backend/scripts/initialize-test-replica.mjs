import mongoose from 'mongoose';

const replicaSetName = 'rs0';
const testUri = process.env.TEST_MONGO_URI;

if (!testUri) {
  throw new Error('TEST_MONGO_URI is required to initialize the CI MongoDB replica set.');
}

const standaloneUrl = new URL(testUri);
standaloneUrl.pathname = '/admin';
standaloneUrl.search = '?directConnection=true';
const replicaMember = `${standaloneUrl.hostname}:${standaloneUrl.port || '27017'}`;

try {
  await mongoose.connect(standaloneUrl.toString(), { serverSelectionTimeoutMS: 5_000 });
  const admin = mongoose.connection.db.admin();
  const hello = await admin.command({ hello: 1 });

  if (hello.setName && hello.setName !== replicaSetName) {
    throw new Error(`MongoDB is already configured for replica set "${hello.setName}".`);
  }
  if (!hello.setName) {
    await admin.command({
      replSetInitiate: {
        _id: replicaSetName,
        members: [{ _id: 0, host: replicaMember }]
      }
    });
  }
} finally {
  await mongoose.disconnect();
}

const deadline = Date.now() + 30_000;
let lastError;
let replicaSetReady = false;

while (Date.now() < deadline) {
  try {
    await mongoose.connect(testUri, { serverSelectionTimeoutMS: 2_000 });
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (hello.setName === replicaSetName && hello.isWritablePrimary) {
      console.log(`MongoDB replica set "${replicaSetName}" is ready.`);
      replicaSetReady = true;
      break;
    }
    lastError = new Error(`MongoDB replica set is not primary yet: ${JSON.stringify(hello)}`);
  } catch (error) {
    lastError = error;
  } finally {
    await mongoose.disconnect();
  }

  await new Promise(resolve => setTimeout(resolve, 500));
}

if (!replicaSetReady) {
  throw new Error(`MongoDB replica set "${replicaSetName}" did not become primary within 30 seconds.`, {
    cause: lastError
  });
}
