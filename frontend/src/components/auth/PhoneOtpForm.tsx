import React, { useEffect, useRef, useState } from 'react';
import type { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import { ArrowRight, LoaderCircle, RefreshCw } from 'lucide-react';
import { firebaseConfigured, firebaseProjectId, getFirebaseAuth } from '../../config/firebase';
import { firebaseErrorMessage, logFirebaseAuthError } from './firebaseAuthErrors';
import { useLanguage } from '../../context/LanguageContext';
import type { UserRole } from '../../types';

interface PhoneOtpFormProps {
  signup: boolean;
  initialPhone: string;
  initialName: string;
  onNameChange: (name: string) => void;
  village: string;
  district: string;
  state: string;
  onPhoneChange: (phone: string) => void;
  onAuthenticate: (idToken: string, profile: {
    name?: string;
    role: 'customer' | 'sakhi';
    village?: string;
    district?: string;
    state?: string;
  }) => Promise<{ success: boolean; role?: UserRole; message?: string }>;
  onAuthenticated: (role: UserRole) => void;
}

function normalizeIndianPhone(input: string): string | null {
  const compact = input.trim().replace(/[\s()-]/g, '');
  if (!/^\+?\d+$/.test(compact)) return null;
  const digits = compact.replace(/^\+/, '');
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  return null;
}

export const PhoneOtpForm: React.FC<PhoneOtpFormProps> = ({
  signup,
  initialPhone,
  initialName,
  onNameChange,
  village,
  district,
  state,
  onPhoneChange,
  onAuthenticate,
  onAuthenticated
}) => {
  const { lang } = useLanguage();
  const isHi = lang === 'hi';
  const phone = initialPhone;
  const name = initialName;
  const [code, setCode] = useState('');
  const [role, setRole] = useState<'customer' | 'sakhi'>('customer');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const verifierRef = useRef<RecaptchaVerifier | null>(null);
  const recaptchaContainerRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);
  const verifyingRef = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => () => {
    verifierRef.current?.clear();
    verifierRef.current = null;
  }, []);

  const clearVerifier = () => {
    verifierRef.current?.clear();
    verifierRef.current = null;
  };

  const sendCode = async () => {
    if (sendingRef.current || cooldown > 0) return;
    setError(null);
    const normalizedPhone = normalizeIndianPhone(phone);
    if (!normalizedPhone) {
      setError('Enter a valid 10-digit Indian mobile number, with or without +91.');
      return;
    }
    if (signup && name.trim().length < 2) {
      setError('Enter your full name before requesting an OTP.');
      return;
    }
    if (!firebaseConfigured || !recaptchaContainerRef.current) {
      setError('Phone sign-in is not configured. Please contact the site administrator.');
      return;
    }

    sendingRef.current = true;
    setIsSending(true);
    try {
      const [firebaseAuth, { RecaptchaVerifier, signInWithPhoneNumber }] = await Promise.all([
        getFirebaseAuth(),
        import('firebase/auth')
      ]);
      clearVerifier();
      const verifier = new RecaptchaVerifier(firebaseAuth, recaptchaContainerRef.current, { size: 'invisible' });
      verifierRef.current = verifier;
      const result = await signInWithPhoneNumber(firebaseAuth, normalizedPhone, verifier);
      onPhoneChange(normalizedPhone);
      setConfirmation(result);
      setCooldown(30);
      setCode('');
    } catch (sendError) {
      clearVerifier();
      logFirebaseAuthError(sendError, 'send-otp', firebaseProjectId);
      setError(firebaseErrorMessage(sendError, firebaseProjectId));
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  const verifyCode = async (event: React.FormEvent) => {
    event.preventDefault();
    if (verifyingRef.current || !confirmation) return;
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the six-digit OTP.');
      return;
    }

    verifyingRef.current = true;
    setIsVerifying(true);
    setError(null);
    try {
      const credential = await confirmation.confirm(code);
      const idToken = await credential.user.getIdToken();
      const [firebaseAuth, { signOut }] = await Promise.all([
        getFirebaseAuth(),
        import('firebase/auth')
      ]);
      await signOut(firebaseAuth);
      const result = await onAuthenticate(idToken, {
        ...(signup ? { name: name.trim(), role, village, district, state } : { role: 'customer' })
      });
      if (!result.success || !result.role) {
        setError(result.message || 'Sign-in could not be completed.');
        return;
      }
      clearVerifier();
      onAuthenticated(result.role);
    } catch (verificationError) {
      logFirebaseAuthError(verificationError, 'verify-otp', firebaseProjectId);
      setError(firebaseErrorMessage(verificationError, firebaseProjectId));
      const codeValue = (verificationError as { code?: string })?.code;
      if (codeValue === 'auth/code-expired' || codeValue === 'auth/session-expired') {
        setConfirmation(null);
        setCooldown(0);
        clearVerifier();
      }
    } finally {
      verifyingRef.current = false;
      setIsVerifying(false);
    }
  };

  const changePhone = () => {
    setConfirmation(null);
    setCode('');
    setError(null);
    setCooldown(0);
    clearVerifier();
  };

  return (
    <section className="space-y-4 border-t border-stone-100 pt-5" aria-label={isHi ? 'फ़ोन OTP लॉगिन' : 'Phone OTP sign in'}>
      <div className="text-center">
        <p className="text-[11px] font-black uppercase tracking-wide text-stone-400">
          {isHi ? 'या मोबाइल नंबर से जारी रखें' : 'Or continue with phone'}
        </p>
        <h3 className="mt-1 text-lg font-black text-[#2A1B3D]">
          {isHi ? 'मोबाइल नंबर OTP' : 'Phone number OTP'}
        </h3>
        <p className="mt-1 text-xs text-stone-500">
          {isHi ? 'Firebase द्वारा आपके नंबर पर एक सुरक्षित OTP भेजा जाएगा।' : 'A secure verification code will be sent by Firebase.'}
        </p>
      </div>

      {!firebaseConfigured && (
        <p role="status" className="rounded-xl bg-amber-50 p-3 text-center text-xs font-bold text-amber-800">
          {isHi ? 'Firebase कॉन्फ़िगर न होने के कारण अभी OTP लॉगिन उपलब्ध नहीं है।' : 'Phone OTP is unavailable until Firebase web settings are configured.'}
        </p>
      )}

      {signup && (
        <div className="space-y-3">
          <label className="block text-xs font-bold text-stone-700">
            {isHi ? 'आपका नाम (ऊपर वाले फॉर्म से जुड़ा)' : 'Your name (synced with form above)'}
            <input
              type="text"
              value={name}
              onChange={event => {
                onNameChange(event.target.value);
              }}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-[#2A1B3D]"
            />
          </label>
          <label className="block text-xs font-bold text-stone-700">
            {isHi ? 'खाता प्रकार' : 'Account type'}
            <select
              value={role}
              onChange={event => setRole(event.target.value as 'customer' | 'sakhi')}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-[#2A1B3D]"
            >
              <option value="customer">{isHi ? 'ग्राहक (Customer)' : 'Customer'}</option>
              <option value="sakhi">{isHi ? 'सखी / दर्जी (Sakhi / Tailor)' : 'Sakhi / tailor'}</option>
            </select>
          </label>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-center text-xs font-bold text-red-700">
          {error}
        </p>
      )}

      {!confirmation ? (
        <form onSubmit={event => { event.preventDefault(); void sendCode(); }} className="space-y-3">
          <label htmlFor="firebasePhone" className="block text-xs font-bold text-stone-700">
            {isHi ? 'भारतीय मोबाइल नंबर' : 'Indian mobile number'}
          </label>
          <div className="flex gap-2">
            <span className="flex items-center rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm font-bold text-stone-500">+91</span>
            <input
              id="firebasePhone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              maxLength={16}
              value={phone.replace(/^\+91/, '')}
              onChange={event => {
                const nextPhone = event.target.value;
                onPhoneChange(nextPhone);
              }}
              placeholder="9876543210"
              className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-[#2A1B3D] focus:outline-none focus:ring-2 focus:ring-[#E91E63]"
              disabled={!firebaseConfigured || isSending}
              required
            />
          </div>
          <button
            type="submit"
            disabled={!firebaseConfigured || isSending || cooldown > 0}
            className="w-full rounded-2xl bg-[#1B4D3E] py-3.5 text-xs font-black text-white transition hover:bg-[#133A2E] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSending
              ? <span className="inline-flex items-center gap-2"><LoaderCircle className="h-4 w-4 animate-spin" /> {isHi ? 'OTP भेजा जा रहा है...' : 'Sending code...'}</span>
              : (isHi ? 'OTP भेजें' : 'Send OTP')}
          </button>
        </form>
      ) : (
        <form onSubmit={verifyCode} className="space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <p className="font-bold text-stone-600">
              {isHi ? 'OTP भेजा गया:' : 'Code sent to'} <strong className="text-[#2A1B3D]">{phone}</strong>
            </p>
            <button type="button" onClick={changePhone} className="font-black text-[#E91E63] underline">
              {isHi ? 'नंबर बदलें' : 'Change number'}
            </button>
          </div>
          <label htmlFor="firebaseOtp" className="block text-xs font-bold text-stone-700">
            {isHi ? '6 अंकों का OTP' : 'Six-digit OTP'}
          </label>
          <input
            id="firebaseOtp"
            type="text"
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="123456"
            className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3 text-center text-lg font-black tracking-[0.4em] text-[#2A1B3D] focus:outline-none focus:ring-2 focus:ring-[#E91E63]"
            required
          />
          <button
            type="submit"
            disabled={isVerifying || code.length !== 6}
            className="w-full rounded-2xl bg-[#E91E63] py-3.5 text-xs font-black text-white transition hover:bg-[#D81B60] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isVerifying
              ? <span className="inline-flex items-center gap-2"><LoaderCircle className="h-4 w-4 animate-spin" /> {isHi ? 'सत्यापित हो रहा है...' : 'Verifying...'}</span>
              : <span className="inline-flex items-center gap-2">{isHi ? 'OTP सत्यापित करें' : 'Verify OTP'} <ArrowRight className="h-4 w-4" /></span>}
          </button>
          <button
            type="button"
            onClick={() => void sendCode()}
            disabled={cooldown > 0 || isSending || isVerifying}
            className="flex w-full items-center justify-center gap-2 py-2 text-xs font-bold text-stone-600 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {cooldown > 0
              ? (isHi ? `${cooldown} सेकंड में फिर भेजें` : `Resend OTP in ${cooldown}s`)
              : (isHi ? 'OTP फिर भेजें' : 'Resend OTP')}
          </button>
        </form>
      )}
      <div ref={recaptchaContainerRef} aria-hidden="true" />
    </section>
  );
};
