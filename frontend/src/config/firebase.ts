import type { Auth } from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

export const firebaseConfigured = Object.values(firebaseConfig).every(value => typeof value === 'string' && value.length > 0);

export async function getFirebaseAuth(): Promise<Auth> {
  if (!firebaseConfigured) throw new Error('Firebase web configuration is missing');
  const [{ getApp, getApps, initializeApp }, { getAuth }] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth')
  ]);
  const app = getApps().some(existing => existing.name === '[DEFAULT]')
    ? getApp()
    : initializeApp(firebaseConfig);
  return getAuth(app);
}
