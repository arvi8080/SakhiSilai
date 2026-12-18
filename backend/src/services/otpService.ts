import { createHash, randomInt } from 'crypto';
import { OtpRequest } from '../models/OtpRequest.js';

export interface OtpService {
  issue(phone: string, purpose: 'login' | 'verify', ip: string): Promise<{ requestId: string; expiresAt: Date; devCode?: string }>;
  verify(requestId: string, phone: string, code: string): Promise<boolean>;
  send(phone: string, code: string): Promise<void>;
}

function phoneKey(phone: string) {
  return createHash('sha256').update(phone).digest('hex');
}

export function isBackendOtpDeliveryAvailable(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV !== 'production' || (env.OTP_PROVIDER || 'console') !== 'console';
}

export class ConsoleOtpService implements OtpService {
  async issue(phone: string, purpose: 'login' | 'verify', ip: string) {
    const code = String(randomInt(100000, 1000000));
    if (process.env.NODE_ENV !== 'production' && process.env.OTP_PROVIDER === 'console') {
      // Stable development code keeps local testing predictable.
      const developmentCode = '123456';
      return this.persist(phone, purpose, ip, developmentCode);
    }
    await this.send(phone, code);
    return this.persist(phone, purpose, ip, code);
  }

  private async persist(phone: string, purpose: 'login' | 'verify', ip: string, code: string) {
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    const request = await OtpRequest.create({
      phone: phoneKey(phone),
      otpHash: createHash('sha256').update(code).digest('hex'),
      purpose,
      expiresAt,
      ipHash: createHash('sha256').update(ip).digest('hex')
    });

    return {
      requestId: String(request._id),
      expiresAt,
      devCode: process.env.NODE_ENV === 'production' ? undefined : code
    };
  }

  async send(phone: string, code: string): Promise<void> {
    const provider = process.env.OTP_PROVIDER || 'console';
    if (provider === 'console') return;
    if (provider === 'twilio') {
      const sid = process.env.TWILIO_ACCOUNT_SID;
      const token = process.env.TWILIO_AUTH_TOKEN;
      const from = process.env.TWILIO_FROM_NUMBER;
      if (!sid || !token || !from) throw new Error('Twilio OTP configuration is incomplete');
      const body = new URLSearchParams({ To: phone, From: from, Body: `Your SakhiSilai verification code is ${code}` });
      const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      });
      if (!response.ok) throw new Error('Twilio OTP delivery failed');
      return;
    }
    if (provider === 'msg91') {
      const authKey = process.env.MSG91_AUTH_KEY;
      const templateId = process.env.MSG91_TEMPLATE_ID;
      const senderId = process.env.MSG91_SENDER_ID;
      if (!authKey || !templateId || !senderId) throw new Error('MSG91 OTP configuration is incomplete');
      const response = await fetch('https://api.msg91.com/api/v5/flow/', {
        method: 'POST',
        headers: { authkey: authKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ template_id: templateId, sender: senderId, mobiles: phone, OTP: code })
      });
      if (!response.ok) throw new Error('MSG91 OTP delivery failed');
    }
  }

  async verify(requestId: string, phone: string, code: string) {
    const request = await OtpRequest.findOne({
      _id: requestId,
      phone: phoneKey(phone),
      expiresAt: { $gt: new Date() },
      usedAt: null
    }).select('+otpHash');

    if (!request) return false;
    if (request.attempts >= 5) return false;

    request.attempts += 1;
    const matches = request.otpHash === createHash('sha256').update(code).digest('hex');
    if (!matches) {
      await request.save();
      return false;
    }

    request.usedAt = new Date();
    await request.save();
    return true;
  }
}

export const otpService: OtpService = new ConsoleOtpService();
