import type { Auth } from 'firebase/auth';

export const firebaseProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: firebaseProjectId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

export const firebaseConfigured = Object.values(firebaseConfig).every(value => typeof value === 'string' && value.length > 0);

class FirebaseProjectMismatchError extends Error {
  readonly code = 'app/project-mismatch';

  constructor() {
    super('Firebase default app project does not match the frontend configuration.');
    this.name = 'FirebaseProjectMismatchError';
  }
}

export async function getFirebaseAuth(): Promise<Auth> {
  if (!firebaseConfigured) throw new Error('Firebase web configuration is missing');
  const [{ getApps, initializeApp }, { getAuth }] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth')
  ]);
  const defaultApp = getApps().find(existing => existing.name === '[DEFAULT]');
  if (defaultApp && defaultApp.options.projectId !== firebaseProjectId) {
    throw new FirebaseProjectMismatchError();
  }
  const app = defaultApp ?? initializeApp(firebaseConfig);
  return getAuth(app);
}
