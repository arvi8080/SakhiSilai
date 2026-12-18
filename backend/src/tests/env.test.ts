import { validateEnv } from '../config/env.js';

const productionEnvironment: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  MONGO_URI: 'mongodb://localhost/sakhisilai',
  FIREBASE_PROJECT_ID: 'sakhisilai-test',
  FIREBASE_CLIENT_EMAIL: 'firebase-admin@sakhisilai-test.iam.gserviceaccount.com',
  FIREBASE_PRIVATE_KEY: 'test-private-key',
  JWT_SECRET: 'production-test-secret-that-is-at-least-32-characters',
  ALLOWED_ORIGINS: 'https://sakhisilai.example',
  ADMIN_NAME: 'Initial Admin',
  ADMIN_EMAIL: 'admin@sakhisilai.example',
  ADMIN_PASSWORD: 'Strong-Initial-Admin-Password-123'
};

describe('production environment validation', () => {
  it('allows Firebase Phone Auth without a paid backend SMS provider', () => {
    const config = validateEnv(productionEnvironment);

    expect(config.OTP_PROVIDER).toBe('console');
  });

  it('requires all Firebase Admin credentials in production', () => {
    const {
      FIREBASE_PROJECT_ID: _projectId,
      FIREBASE_CLIENT_EMAIL: _clientEmail,
      FIREBASE_PRIVATE_KEY: _privateKey,
      ...missingFirebaseCredentials
    } = productionEnvironment;

    expect(() => validateEnv(missingFirebaseCredentials)).toThrow('required in production');
  });

  it('rejects partially configured Firebase Admin credentials', () => {
    const { FIREBASE_CLIENT_EMAIL: _clientEmail, ...partialCredentials } = productionEnvironment;

    expect(() => validateEnv(partialCredentials)).toThrow('must be configured together');
  });
});
