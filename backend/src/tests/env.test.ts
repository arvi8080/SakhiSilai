import { validateEnv } from '../config/env.js';

const productionEnvironment: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  MONGO_URI: 'mongodb://localhost/sakhisilai',
  FIREBASE_PROJECT_ID: 'sakhisilai-test',
  FIREBASE_CLIENT_EMAIL: 'firebase-admin@sakhisilai-test.iam.gserviceaccount.com',
  FIREBASE_PRIVATE_KEY: 'test-private-key',
  JWT_SECRET: 'k9f8d7s6a5z4x3c2v1b0n9m8q7w6e5r4',
  ALLOWED_ORIGINS: 'https://sakhisilai.example',
  ADMIN_NAME: 'Initial Admin',
  ADMIN_EMAIL: 'admin@sakhisilai.example',
  ADMIN_PASSWORD: 'Strong-Initial-Admin-Password-123',
  OTP_PROVIDER: 'twilio',
  TWILIO_ACCOUNT_SID: 'AC-test-sid',
  TWILIO_AUTH_TOKEN: 'test-auth-token',
  TWILIO_FROM_NUMBER: '+15005550006'
};

describe('production environment validation', () => {
  it('accepts a valid production config with a configured SMS provider', () => {
    const config = validateEnv(productionEnvironment);
    expect(config.OTP_PROVIDER).toBe('twilio');
    expect(config.RAZORPAY_LIVE_MODE).toBe('false');
  });

  it('refuses console OTP_PROVIDER in production', () => {
    expect(() => validateEnv({ ...productionEnvironment, OTP_PROVIDER: 'console' }))
      .toThrow(/OTP_PROVIDER cannot be console in production/);
  });

  it('refuses weak placeholder JWT_SECRET in production', () => {
    expect(() => validateEnv({ ...productionEnvironment, JWT_SECRET: 'local-development-change-me-32-characters-long' }))
      .toThrow(/strong random secret/);
  });

  it('refuses file-based or SQLite stores in production', () => {
    expect(() => validateEnv({ ...productionEnvironment, USE_FILE_DB: 'true' }))
      .toThrow(/forbidden in production/);
    expect(() => validateEnv({ ...productionEnvironment, SQLITE_PATH: './local.sqlite' }))
      .toThrow(/forbidden in production/);
    expect(() => validateEnv({ ...productionEnvironment, MONGO_URI: 'file:./db.json' }))
      .toThrow(/forbidden in production/);
  });

  it('blocks live Razorpay keys unless RAZORPAY_LIVE_MODE=true', () => {
    expect(() => validateEnv({
      ...productionEnvironment,
      RAZORPAY_ENABLED: 'true',
      RAZORPAY_KEY_ID: 'rzp_live_123456',
      RAZORPAY_KEY_SECRET: 'rzp-secret',
      RAZORPAY_WEBHOOK_SECRET: 'rzp-webhook'
    })).toThrow(/RAZORPAY_LIVE_MODE=true/);

    const allowedTest = validateEnv({
      ...productionEnvironment,
      RAZORPAY_ENABLED: 'true',
      RAZORPAY_LIVE_MODE: 'false',
      RAZORPAY_KEY_ID: 'rzp_test_123456',
      RAZORPAY_KEY_SECRET: 'rzp-secret',
      RAZORPAY_WEBHOOK_SECRET: 'rzp-webhook'
    });
    expect(allowedTest.RAZORPAY_LIVE_MODE).toBe('false');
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
