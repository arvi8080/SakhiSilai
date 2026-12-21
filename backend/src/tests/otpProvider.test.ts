import request from 'supertest';
import { createApp } from '../app.js';
import { isBackendOtpDeliveryAvailable } from '../services/otpService.js';

describe('backend OTP provider selection', () => {
  it('allows the console provider outside production and disables it in production', () => {
    expect(isBackendOtpDeliveryAvailable({ NODE_ENV: 'development', OTP_PROVIDER: 'console' })).toBe(true);
    expect(isBackendOtpDeliveryAvailable({ NODE_ENV: 'staging', OTP_PROVIDER: 'console' })).toBe(false);
    expect(isBackendOtpDeliveryAvailable({ NODE_ENV: 'production', OTP_PROVIDER: 'console' })).toBe(false);
    expect(isBackendOtpDeliveryAvailable({ NODE_ENV: 'production', OTP_PROVIDER: 'twilio' })).toBe(false);
    expect(isBackendOtpDeliveryAvailable({
      NODE_ENV: 'production',
      OTP_PROVIDER: 'twilio',
      TWILIO_ACCOUNT_SID: 'sid',
      TWILIO_AUTH_TOKEN: 'token',
      TWILIO_FROM_NUMBER: '+15005550006'
    })).toBe(true);
    expect(isBackendOtpDeliveryAvailable({
      NODE_ENV: 'production',
      OTP_PROVIDER: 'msg91',
      MSG91_AUTH_KEY: 'key',
      MSG91_TEMPLATE_ID: 'template',
      MSG91_SENDER_ID: 'sender'
    })).toBe(true);
    expect(isBackendOtpDeliveryAvailable({ NODE_ENV: 'production', OTP_PROVIDER: 'unknown' })).toBe(false);
  });

  it('fails explicitly when legacy production SMS OTP has no delivery provider', async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalOtpProvider = process.env.OTP_PROVIDER;
    process.env.NODE_ENV = 'production';
    process.env.OTP_PROVIDER = 'console';

    try {
      const app = createApp({ NODE_ENV: 'test', ALLOWED_ORIGINS: 'http://localhost' });
      const response = await request(app)
        .post('/api/v1/auth/request-otp')
        .send({ phone: '+919876543210' });

      expect(response.status).toBe(503);
      expect(response.body.code).toBe('OTP_DELIVERY_UNAVAILABLE');
    } finally {
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalNodeEnv;
      if (originalOtpProvider === undefined) delete process.env.OTP_PROVIDER;
      else process.env.OTP_PROVIDER = originalOtpProvider;
    }
  });
});
