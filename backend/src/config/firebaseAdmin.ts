import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const APP_NAME = 'sakhisilai-firebase-auth';

export class FirebaseAdminConfigurationError extends Error {
  constructor() {
    super('Firebase Admin credentials are not configured');
    this.name = 'FirebaseAdminConfigurationError';
  }
}

export function getFirebaseAdminAuth() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    throw new FirebaseAdminConfigurationError();
  }

  const existingApp = getApps().find(app => app.name === APP_NAME);
  const app = existingApp || initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
    projectId
  }, APP_NAME);

  return getAuth(app);
}
