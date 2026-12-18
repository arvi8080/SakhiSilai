import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGO_URI: z.string().min(1),
  ADMIN_NAME: z.preprocess(value => value === '' ? undefined : value, z.string().trim().min(2).max(100).optional()),
  ADMIN_EMAIL: z.preprocess(value => value === '' ? undefined : value, z.string().trim().email().transform(value => value.toLowerCase()).optional()),
  ADMIN_PASSWORD: z.preprocess(value => value === '' ? undefined : value, z.string().min(12).max(128).optional()),
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
  JWT_SECRET: z.string().min(32),
  ALLOWED_ORIGINS: z.string().min(1),
  COMMISSION_PERCENT: z.coerce.number().min(0).max(100).default(5),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  OTP_PROVIDER: z.enum(['console', 'twilio', 'msg91']).default('console'),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM_NUMBER: z.string().optional(),
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_TEMPLATE_ID: z.string().optional(),
  MSG91_SENDER_ID: z.string().optional(),
  NOTIFICATION_PROVIDER: z.enum(['console', 'twilio', 'msg91']).default('console'),
  TWILIO_WHATSAPP_FROM: z.string().optional(),
  RAZORPAY_ENABLED: z.enum(['true', 'false']).default('false'),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  SENTRY_DSN: z.string().optional()
  ,
  TRUST_PROXY: z.string().optional(),
  TRUST_PROXY_DIAGNOSTICS: z.enum(['true', 'false']).default('false')
});

export type Environment = z.infer<typeof envSchema>;

export function validateEnv(env: NodeJS.ProcessEnv = process.env): Environment {
  const result = envSchema.safeParse(env);

  if (!result.success) {
    const issues = result.error.issues
      .map(issue => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const config = result.data;
  const adminCredentials = [config.ADMIN_NAME, config.ADMIN_EMAIL, config.ADMIN_PASSWORD];
  if (adminCredentials.some(Boolean) && !adminCredentials.every(Boolean)) {
    throw new Error('ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD must be configured together');
  }
  if (config.NODE_ENV === 'production' && !adminCredentials.every(Boolean)) {
    throw new Error('ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD are required in production');
  }

  const firebaseCredentials = [config.FIREBASE_PROJECT_ID, config.FIREBASE_CLIENT_EMAIL, config.FIREBASE_PRIVATE_KEY];
  if (firebaseCredentials.some(Boolean) && !firebaseCredentials.every(Boolean)) {
    throw new Error('FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY must be configured together');
  }
  if (config.NODE_ENV === 'production' && !firebaseCredentials.every(Boolean)) {
    throw new Error('FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY are required in production');
  }
  if (config.RAZORPAY_ENABLED === 'true') {
    if (!config.RAZORPAY_KEY_ID || !config.RAZORPAY_KEY_SECRET || !config.RAZORPAY_WEBHOOK_SECRET) {
      throw new Error('Razorpay credentials are required when RAZORPAY_ENABLED=true');
    }
  }
  if (config.OTP_PROVIDER === 'twilio' || config.NOTIFICATION_PROVIDER === 'twilio') {
    if (!config.TWILIO_ACCOUNT_SID || !config.TWILIO_AUTH_TOKEN || (config.OTP_PROVIDER === 'twilio' && !config.TWILIO_FROM_NUMBER)) {
      throw new Error('Twilio credentials are required when Twilio is selected');
    }
  }
  if (config.OTP_PROVIDER === 'msg91') {
    if (!config.MSG91_AUTH_KEY || !config.MSG91_TEMPLATE_ID || !config.MSG91_SENDER_ID) {
      throw new Error('MSG91 credentials are required when MSG91 is selected');
    }
  }
  return config;
}
