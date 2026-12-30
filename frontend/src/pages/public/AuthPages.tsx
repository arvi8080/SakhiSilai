import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { getPathForTab } from '../../routing/routes';
import {
  Scissors,
  CheckCircle,
  ArrowRight,
  UserPlus,
  LogIn,
  Lock,
  Mail,
  KeyRound,
  RefreshCw,
  ArrowLeft
} from 'lucide-react';
import { UP_DISTRICTS } from '../../data/upDistricts';
import { PhoneOtpForm } from '../../components/auth/PhoneOtpForm';

interface AuthPagesProps {
  setActiveTab: (tab: string) => void;
  initialMode?: 'login' | 'register' | 'forgot_password' | 'reset_password' | 'change_password';
}

export const AuthPages: React.FC<AuthPagesProps> = ({ setActiveTab, initialMode = 'login' }) => {
  const {
    loginWithCredentials,
    loginWithFirebaseToken,
    registerWithCredentials,
    forgotPassword,
    resetPassword,
    changePassword,
    pendingRedirectTab,
    setPendingRedirectTab,
    redirectNotice,
    setRedirectNotice,
  } = useAuth();
  const { lang } = useLanguage();

  const completeAuthRedirect = (role: string = 'customer') => {
    if (pendingRedirectTab) {
      const target = pendingRedirectTab;
      setPendingRedirectTab(null);
      setRedirectNotice(null);
      setActiveTab(target);
    } else {
      if (role === 'admin') {
        setActiveTab('admin_dashboard');
      } else if (role === 'tailor' || role === 'sakhi') {
        setActiveTab('tailor_dashboard');
      } else {
        setActiveTab('customer_dashboard');
      }
    }
  };

  const authMode = initialMode;

  // Authentication form fields
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [resetPhone, setResetPhone] = useState('');
  const [resetRequestId, setResetRequestId] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [developmentResetCode, setDevelopmentResetCode] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [village, setVillage] = useState('Mohanlalganj');
  const [district, setDistrict] = useState('Lucknow');
  const [stateVal] = useState('Uttar Pradesh');

  // Status & Messages
  const [regSuccess, setRegSuccess] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [forgotNotice, setForgotNotice] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [changeNotice, setChangeNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // SINGLE UNIFIED LOGIN SUBMIT HANDLER
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsSubmitting(true);

    try {
      const result = await loginWithCredentials(email, password);
      if (result.success && result.role) {
        completeAuthRedirect(result.role);
      } else {
        setLoginError(result.message || (lang === 'hi' ? 'गलत ईमेल या पासवर्ड।' : 'Invalid email address or password.'));
      }
    } catch (err) {
      setLoginError(lang === 'hi' ? 'गलत ईमेल या पासवर्ड।' : 'Invalid email address or password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // UNIFIED SIGNUP HANDLER (EMAIL-ONLY SIGNUP)
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsSubmitting(true);
    try {
      const result = await registerWithCredentials({ name, email, phone, password, village, district, state: stateVal });
      if (!result.success) {
        setLoginError(result.message || 'Registration could not be completed.');
        return;
      }
      setRegSuccess(true);
      setTimeout(() => completeAuthRedirect('customer'), 600);
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Registration could not be completed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // FORGOT PASSWORD HANDLER
  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setForgotNotice(null);
    if (!/^[6-9]\d{9}$/.test(resetPhone)) {
      setLoginError(lang === 'hi' ? 'कृपया 10 अंकों का सही मोबाइल नंबर दर्ज करें।' : 'Enter a valid 10-digit mobile number.');
      return;
    }
    setIsSubmitting(true);

    try {
      const result = await forgotPassword(`+91${resetPhone}`);
      if (result.success && result.requestId) {
        setResetRequestId(result.requestId);
        setDevelopmentResetCode(result.devCode || '');
        setResetCode('');
        setForgotNotice(lang === 'hi'
          ? 'यदि इस नंबर से सक्रिय खाता जुड़ा है और SMS सेवा उपलब्ध है, तो OTP आ सकता है। OTP न आए तो सहायता से संपर्क करें।'
          : 'If an active account uses this number and SMS is available, a code may arrive. Contact support if it does not.');
      } else {
        setLoginError(result.message || (lang === 'hi' ? 'OTP अनुरोध नहीं हो पाया। कृपया पुनः प्रयास करें।' : 'Could not request a code. Please try again.'));
      }
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : (lang === 'hi' ? 'त्रुटि हुई। कृपया पुनः प्रयास करें।' : 'An error occurred. Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // RESET PASSWORD HANDLER
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setResetNotice(null);

    if (newPassword !== confirmPassword) {
      setLoginError(lang === 'hi' ? 'दोनों पासवर्ड मेल नहीं खाते!' : 'Passwords do not match!');
      return;
    }

    if (newPassword.length < 12) {
      setLoginError(lang === 'hi' ? 'पासवर्ड कम से कम 12 अक्षरों का होना चाहिए।' : 'Password must be at least 12 characters long.');
      return;
    }
    if (!resetRequestId || !/^[0-9]{6}$/.test(resetCode)) {
      setLoginError(lang === 'hi' ? 'कृपया SMS में मिला 6 अंकों का OTP दर्ज करें।' : 'Enter the 6-digit code sent by SMS.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await resetPassword(`+91${resetPhone}`, resetRequestId, resetCode, newPassword);
      if (result.success) {
        setResetNotice(lang === 'hi'
          ? '✅ पासवर्ड सफलतापूर्वक अपडेट हो गया! अब अपने नए पासवर्ड से लॉगिन करें।'
          : '✅ Password updated successfully! Please login with your new password.');
        setPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setResetCode('');
        setResetRequestId('');
        setTimeout(() => {
          setActiveTab('login');
        }, 1500);
      } else {
        setLoginError(result.message || (lang === 'hi' ? 'पासवर्ड अपडेट नहीं हो पाया। कृपया पुनः प्रयास करें।' : 'Password could not be updated. Please try again.'));
      }
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : (lang === 'hi' ? 'त्रुटि हुई। कृपया पुनः प्रयास करें।' : 'An error occurred. Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setChangeNotice(null);
    if (newPassword !== confirmPassword) {
      setLoginError(lang === 'hi' ? 'दोनों पासवर्ड मेल नहीं खाते!' : 'Passwords do not match!');
      return;
    }
    if (newPassword.length < 12 || newPassword === currentPassword) {
      setLoginError(lang === 'hi'
        ? 'नया पासवर्ड कम से कम 12 अक्षरों का और पुराने से अलग होना चाहिए।'
        : 'Choose a new password of at least 12 characters that differs from the current password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await changePassword(currentPassword, newPassword);
      if (!result.success) {
        setLoginError(result.message || 'Password could not be updated.');
        return;
      }
      setChangeNotice(result.message || (lang === 'hi' ? 'पासवर्ड अपडेट हो गया।' : 'Password updated.'));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Password could not be updated.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-4 space-y-6 animate-fade-in pb-16 pt-6 sm:pt-8 scroll-mt-28">
      {/* AUTH REDIRECT NOTICE BANNER */}
      {redirectNotice && (
        <div role="status" className="bg-[#FFF1F6] text-[#2A1B3D] p-4 rounded-3xl border border-pink-200 space-y-1">
          <div className="flex items-center gap-2 font-black text-xs sm:text-sm text-[#D43A72]">
            <Lock className="w-5 h-5 shrink-0" />
            <span>{redirectNotice}</span>
          </div>
          <p className="text-xs text-stone-600 font-medium leading-relaxed pl-7">
            {lang === 'hi'
              ? 'सफलतापूर्वक लॉगिन करने के बाद आप स्वचालित रूप से अपने गंतव्य पर पहुँच जाएंगे।'
              : 'After successful login, you will be automatically returned to your destination.'}
          </p>
        </div>
      )}
      {/* BRAND BANNER HEADER */}
      <div className="text-center space-y-2">
        <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-[#E91E63] to-[#FF4081] text-white flex items-center justify-center mx-auto shadow-lg shadow-pink-500/25">
          <Scissors className="w-7 h-7 rotate-45" />
        </div>
        <h1 className="text-3xl font-black text-[#2A1B3D]">
          Sakhi<span className="text-[#E91E63]">Silai</span>
        </h1>
        <p className="text-xs font-extrabold text-[#E91E63] tracking-wide italic">
          “Ghar Se Hunar, Apni Kamai.”
        </p>
      </div>
      {authMode === 'change_password' && (
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-pink-100 shadow-xl space-y-6">
          <div className="text-center space-y-1">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-2">
              <KeyRound className="w-6 h-6" />
            </div>
            <h2 className="text-2xl font-black text-[#2A1B3D]">
              {lang === 'hi' ? 'पासवर्ड बदलें' : 'Change Password'}
            </h2>
            <p className="text-xs text-stone-500">
              {lang === 'hi' ? 'पासवर्ड बदलने पर दूसरे डिवाइस से साइन आउट होगा।' : 'Changing your password signs out your other sessions.'}
            </p>
          </div>

          {loginError && (
            <div role="alert" className="bg-red-50 p-4 rounded-2xl border border-red-200 text-xs font-bold text-red-700 text-center">
              ❌ {loginError}
            </div>
          )}
          {changeNotice && (
            <div role="status" className="bg-emerald-50 p-4 rounded-2xl border border-emerald-200 text-xs font-bold text-emerald-700 text-center">
              {changeNotice}
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-4 text-xs font-bold">
            <div>
              <label htmlFor="currentPassword" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'मौजूदा पासवर्ड' : 'Current Password'}
              </label>
              <input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" maxLength={128}
                value={currentPassword} onChange={event => setCurrentPassword(event.target.value)}
                className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3.5 text-sm text-[#2A1B3D]" required />
            </div>
            <div>
              <label htmlFor="newPassword" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'नया पासवर्ड' : 'New Password'}
              </label>
              <input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128}
                value={newPassword} onChange={event => setNewPassword(event.target.value)}
                className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3.5 text-sm text-[#2A1B3D]" required />
            </div>
            <div>
              <label htmlFor="confirmPassword" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'नए पासवर्ड की पुष्टि करें' : 'Confirm New Password'}
              </label>
              <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128}
                value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)}
                className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3.5 text-sm text-[#2A1B3D]" required />
            </div>
            <button type="submit" disabled={isSubmitting} className="w-full py-4 bg-[#E91E63] hover:bg-[#D81B60] text-white font-black rounded-2xl shadow-lg transition disabled:opacity-50">
              {isSubmitting ? (lang === 'hi' ? 'अपडेट हो रहा है...' : 'Updating...') : (lang === 'hi' ? 'पासवर्ड अपडेट करें' : 'Update Password')}
            </button>
          </form>
        </div>
      )}

      {/* TOP TOGGLE: LOGIN vs CREATE ACCOUNT */}
      {(authMode === 'login' || authMode === 'register') && (
        <div className="flex bg-stone-100 p-1.5 rounded-full border border-stone-200 shadow-inner">
          <Link
            to={getPathForTab('login')}
            onClick={() => setLoginError(null)}
            className={`flex-1 py-3 rounded-full font-black text-xs transition flex items-center justify-center gap-2 ${
              authMode === 'login'
                ? 'bg-white text-[#2A1B3D] shadow-md border border-stone-200'
                : 'text-stone-500 hover:text-[#2A1B3D]'
            }`}
          >
            <LogIn className="w-4 h-4 text-[#E91E63]" />
            <span>{lang === 'hi' ? 'लॉगिन' : 'Login'}</span>
          </Link>

          <Link
            to={getPathForTab('register')}
            onClick={() => setLoginError(null)}
            className={`flex-1 py-3 rounded-full font-black text-xs transition flex items-center justify-center gap-2 ${
              authMode === 'register'
                ? 'bg-[#E91E63] text-white shadow-lg shadow-pink-500/25'
                : 'text-stone-500 hover:text-[#2A1B3D]'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>{lang === 'hi' ? 'खाता बनाएं' : 'Create Account'}</span>
          </Link>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 1. LOGIN MODE FORM (EMAIL ONLY) */}
      {/* ========================================================================= */}
      {authMode === 'login' && (
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-pink-100 shadow-xl space-y-6">
          <div className="text-center space-y-1">
            <h2 className="text-2xl font-black text-[#2A1B3D]">
              {lang === 'hi' ? 'वापसी पर स्वागत है!' : 'Welcome Back!'}
            </h2>
            <p className="text-xs text-stone-500">
              {lang === 'hi'
                ? 'अपना ईमेल पता और पासवर्ड दर्ज करें'
                : 'Enter your Email Address & Password to login'}
            </p>
          </div>

          {loginError && (
            <div className="bg-red-50 p-4 rounded-2xl border border-red-200 text-xs font-bold text-red-700 text-center animate-shake">
              ❌ {loginError}
            </div>
          )}

          {resetNotice && (
            <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-200 text-xs font-bold text-emerald-900 text-center">
              {resetNotice}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4 text-xs font-bold">
            <div>
              <label htmlFor="loginEmail" className="block text-stone-700 mb-1.5">
                {lang === 'hi' ? 'ईमेल पता (Email Address)' : 'Email Address'}
              </label>
              <div className="relative">
                <input
                  id="loginEmail"
                  name="loginEmail"
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="e.g. user@example.com"
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3.5 pl-10 text-sm text-[#2A1B3D] focus:ring-2 focus:ring-[#E91E63] focus:outline-none font-bold"
                  required
                />
                <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-4" />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="loginPassword" className="block text-stone-700">
                  {lang === 'hi' ? 'पासवर्ड (Password)' : 'Password'}
                </label>
                <Link
                  to={getPathForTab('forgot_password')}
                  onClick={() => setLoginError(null)}
                  className="text-[11px] text-[#E91E63] hover:underline font-extrabold"
                >
                  {lang === 'hi' ? 'पासवर्ड भूल गए? (Forgot Password?)' : 'Forgot Password?'}
                </Link>
              </div>

              <div className="relative">
                <input
                  id="loginPassword"
                  name="loginPassword"
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="******"
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3.5 text-sm text-[#2A1B3D] focus:ring-2 focus:ring-[#E91E63] focus:outline-none"
                  required
                />
                <Lock className="w-4 h-4 text-stone-400 absolute right-4 top-4" />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-4 bg-[#E91E63] hover:bg-[#D81B60] text-white font-black rounded-2xl shadow-lg shadow-pink-500/25 transition active:scale-95 text-xs flex items-center justify-center gap-2"
            >
              <span>{isSubmitting ? (lang === 'hi' ? 'सत्यापित हो रहा है...' : 'Verifying...') : (lang === 'hi' ? 'लॉगिन करें (Login)' : 'Login')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <PhoneOtpForm
            signup={false}
            initialPhone={phone}
            initialName={name}
            onNameChange={setName}
            village={village}
            district={district}
            state={stateVal}
            onPhoneChange={setPhone}
            onAuthenticate={loginWithFirebaseToken}
            onAuthenticated={completeAuthRedirect}
          />

          <div className="text-center pt-2 border-t border-stone-100">
            <p className="text-xs text-stone-500 font-medium">
              {lang === 'hi' ? 'खाता नहीं है?' : "Don't have an account?"}{' '}
              <Link
                to={getPathForTab('register')}
                className="text-[#E91E63] font-black underline hover:text-[#D81B60]"
              >
                {lang === 'hi' ? 'पंजीकरण करें (Register)' : 'Register'}
              </Link>
            </p>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. UNIFIED CREATE ACCOUNT FORM (EMAIL ONLY SIGNUP) */}
      {/* ========================================================================= */}
      {authMode === 'register' && (
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-pink-100 shadow-xl space-y-6">
          <div className="text-center space-y-1">
            <h2 className="text-2xl font-black text-[#2A1B3D]">
              {lang === 'hi' ? 'नया खाता बनाएं' : 'Create Account'}
            </h2>
            <p className="text-xs text-stone-500">
              {lang === 'hi'
                ? 'ईमेल से खाता बनाएं — बाद में आप दर्जी (Tailor) के रूप में आवेदन कर सकते हैं'
                : 'Sign up with email — Later apply to become a tailor from your dashboard'}
            </p>
          </div>

          {regSuccess && (
            <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-200 text-xs font-bold text-emerald-900 flex items-center gap-2 animate-bounce">
              <CheckCircle className="w-5 h-5 text-emerald-600" />
              <span>खाता सफलतापूर्वक बन गया! ग्राहक डैशबोर्ड पर रिडायरेक्ट हो रहे हैं...</span>
            </div>
          )}

          {loginError && (
            <div role="alert" className="bg-red-50 p-4 rounded-2xl border border-red-200 text-xs font-bold text-red-700 text-center">
              {loginError}
            </div>
          )}

          <form onSubmit={handleRegister} className="space-y-4 text-xs font-bold">
            <div>
              <label htmlFor="regName" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'आपका पूरा नाम (Full Name)' : 'Full Name'}
              </label>
              <input
                id="regName"
                name="regName"
                type="text"
                placeholder="उदा. अरविंद कुमार / प्रिया सिंह"
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3.5 text-sm text-[#2A1B3D]"
                required
              />
            </div>

            <div>
              <label htmlFor="regEmail" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'ईमेल पता (Email Address)' : 'Email Address'}
              </label>
              <div className="relative">
                <input
                  id="regEmail"
                  name="regEmail"
                  type="email"
                  placeholder="e.g. user@example.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3.5 pl-10 text-sm text-[#2A1B3D]"
                  required
                />
                <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-4" />
              </div>
            </div>

            <div>
              <label htmlFor="regPassword" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'पासवर्ड (Password)' : 'Password'}
              </label>
              <input
                id="regPassword"
                name="regPassword"
                type="password"
                placeholder="At least 12 characters"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3.5 text-sm text-[#2A1B3D]"
                minLength={12}
                maxLength={128}
                required
              />
            </div>

            <div>
              <label htmlFor="regPhone" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'मोबाइल नंबर' : 'Mobile number'}
              </label>
              <input
                id="regPhone"
                name="regPhone"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                pattern="\+?[0-9]{10,15}"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3.5 text-sm text-[#2A1B3D]"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="regVillage" className="block text-stone-700 mb-1">
                  {lang === 'hi' ? 'गाँव / क्षेत्र (Village)' : 'Village'}
                </label>
                <input
                  id="regVillage"
                  name="regVillage"
                  type="text"
                  value={village}
                  onChange={e => setVillage(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-sm text-[#2A1B3D]"
                  required
                />
              </div>

              <div>
                <label htmlFor="regDistrict" className="block text-stone-700 mb-1">
                  {lang === 'hi' ? 'ज़िला (Uttar Pradesh District)' : 'District (Uttar Pradesh)'}
                </label>
                <select
                  id="regDistrict"
                  name="regDistrict"
                  value={district}
                  onChange={e => setDistrict(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3 text-sm text-[#2A1B3D] font-bold focus:ring-2 focus:ring-[#E91E63] focus:outline-none"
                  required
                >
                  {UP_DISTRICTS.map(dist => (
                    <option key={dist} value={dist}>
                      {dist}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-4 bg-[#E91E63] hover:bg-[#D81B60] text-white font-black rounded-2xl shadow-lg shadow-pink-500/25 transition active:scale-95 text-xs flex items-center justify-center gap-2"
            >
              <span>{lang === 'hi' ? 'खाता बनाएं (Register)' : 'Register Account'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <PhoneOtpForm
            signup
            initialPhone={phone}
            initialName={name}
            onNameChange={setName}
            village={village}
            district={district}
            state={stateVal}
            onPhoneChange={setPhone}
            onAuthenticate={loginWithFirebaseToken}
            onAuthenticated={completeAuthRedirect}
          />

          <div className="text-center pt-2 border-t border-stone-100">
            <p className="text-xs text-stone-500 font-medium">
              {lang === 'hi' ? 'पहले से खाता है?' : 'Already have an account?'}{' '}
              <Link
                to={getPathForTab('login')}
                className="text-[#E91E63] font-black underline hover:text-[#D81B60]"
              >
                {lang === 'hi' ? 'लॉगिन करें (Login)' : 'Login'}
              </Link>
            </p>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. FORGOT PASSWORD VIEW */}
      {/* ========================================================================= */}
      {authMode === 'forgot_password' && (
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-pink-100 shadow-xl space-y-6">
          <div className="text-center space-y-1">
            <div className="w-12 h-12 rounded-2xl bg-pink-50 text-[#E91E63] flex items-center justify-center mx-auto mb-2">
              <KeyRound className="w-6 h-6" />
            </div>
            <h2 className="text-2xl font-black text-[#2A1B3D]">
              {lang === 'hi' ? 'पासवर्ड भूल गए?' : 'Forgot Password?'}
            </h2>
            <p className="text-xs text-stone-500">
              {lang === 'hi'
                ? 'पंजीकरण के समय दिया गया मोबाइल नंबर दर्ज करें।'
                : 'Enter the mobile number you used to register.'}
            </p>
          </div>

          {loginError && (
            <div className="bg-red-50 p-4 rounded-2xl border border-red-200 text-xs font-bold text-red-700 text-center">
              ❌ {loginError}
            </div>
          )}

          {forgotNotice ? (
            <div className="space-y-4">
              <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-200 text-xs font-bold text-emerald-900 text-center leading-relaxed">
                {forgotNotice}
              </div>
              {import.meta.env.DEV && developmentResetCode && (
                <p className="text-center text-xs font-bold text-amber-800">
                  Development OTP: <span className="font-black">{developmentResetCode}</span>
                </p>
              )}
              <Link
                to={getPathForTab('reset_password')}
                className="w-full py-4 bg-[#1B4D3E] hover:bg-[#133A2E] text-white font-black rounded-2xl shadow-lg transition active:scale-95 text-xs flex items-center justify-center gap-2"
              >
                <RefreshCw className="w-4 h-4 text-amber-300" />
                <span>{lang === 'hi' ? 'नया पासवर्ड सेट करें (Reset Password)' : 'Proceed to Set New Password'}</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setForgotNotice(null);
                  setResetRequestId('');
                  setDevelopmentResetCode('');
                }}
                className="w-full text-xs font-bold text-stone-600 underline"
              >
                {lang === 'hi' ? 'दूसरा OTP मंगाएं' : 'Request another code'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleForgotPassword} className="space-y-4 text-xs font-bold">
              <div>
                <label htmlFor="forgotPhone" className="block text-stone-700 mb-1.5">
                  {lang === 'hi' ? 'पंजीकृत मोबाइल नंबर' : 'Registered mobile number'}
                </label>
                <div className="flex items-center rounded-2xl border border-stone-200 bg-stone-50 focus-within:ring-2 focus-within:ring-[#E91E63]">
                  <span className="border-r border-stone-200 px-3.5 py-3.5 text-sm text-stone-600" aria-hidden="true">+91</span>
                  <input
                    id="forgotPhone"
                    name="forgotPhone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    pattern="[6-9][0-9]{9}"
                    maxLength={10}
                    value={resetPhone}
                    onChange={e => setResetPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="9876543210"
                    className="min-w-0 flex-1 bg-transparent p-3.5 text-sm text-[#2A1B3D] focus:outline-none"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-4 bg-[#E91E63] hover:bg-[#D81B60] text-white font-black rounded-2xl shadow-lg shadow-pink-500/25 transition active:scale-95 text-xs flex items-center justify-center gap-2"
              >
                <span>{isSubmitting ? (lang === 'hi' ? 'OTP भेजा जा रहा है...' : 'Requesting code...') : (lang === 'hi' ? 'OTP भेजें' : 'Send code')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          <div className="text-center pt-2 border-t border-stone-100">
            <Link
              to={getPathForTab('login')}
              onClick={() => setLoginError(null)}
              className="inline-flex items-center gap-1 text-xs text-stone-600 font-bold hover:text-[#E91E63]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'लॉगिन पर वापस जाएं' : 'Back to Login'}</span>
            </Link>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. RESET PASSWORD VIEW */}
      {/* ========================================================================= */}
      {authMode === 'reset_password' && (
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-pink-100 shadow-xl space-y-6">
          <div className="text-center space-y-1">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-2">
              <RefreshCw className="w-6 h-6" />
            </div>
            <h2 className="text-2xl font-black text-[#2A1B3D]">
              {lang === 'hi' ? 'नया पासवर्ड बनाएं' : 'Create New Password'}
            </h2>
            <p className="text-xs text-stone-500">
              {resetRequestId
                ? `${lang === 'hi' ? 'मोबाइल नंबर' : 'Mobile number'}: +91 ${resetPhone}`
                : (lang === 'hi' ? 'पहले अपने मोबाइल पर OTP मंगाएं।' : 'Request a code to your phone first.')}
            </p>
          </div>

          {loginError && (
            <div className="bg-red-50 p-4 rounded-2xl border border-red-200 text-xs font-bold text-red-700 text-center">
              ❌ {loginError}
            </div>
          )}
          {!resetRequestId ? (
            <Link
              to={getPathForTab('forgot_password')}
              className="block w-full py-4 bg-[#E91E63] text-white text-center font-black rounded-2xl text-xs"
            >
              {lang === 'hi' ? 'OTP मंगाएं' : 'Request a code'}
            </Link>
          ) : (
          <form onSubmit={handleResetPassword} className="space-y-4 text-xs font-bold">
            <div>
              <label htmlFor="resetCode" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'SMS से मिला 6 अंकों का OTP' : '6-digit code from SMS'}
              </label>
              <input
                id="resetCode"
                name="resetCode"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={resetCode}
                onChange={e => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3.5 text-sm tracking-[0.3em] text-[#2A1B3D]"
                required
              />
              <p className="mt-1 text-[11px] font-medium text-stone-500">
                {lang === 'hi' ? 'OTP 5 मिनट तक मान्य है।' : 'The code is valid for 5 minutes.'}
              </p>
            </div>
            <div>
              <label htmlFor="newPassword" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'नया पासवर्ड (New Password)' : 'New Password'}
              </label>
              <div className="relative">
                <input
                  id="newPassword"
                  name="newPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="******"
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3.5 text-sm text-[#2A1B3D]"
                  required
                />
                <Lock className="w-4 h-4 text-stone-400 absolute right-4 top-4" />
              </div>
            </div>

            <div>
              <label htmlFor="confirmPassword" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'पासवर्ड की पुष्टि करें (Confirm New Password)' : 'Confirm New Password'}
              </label>
              <div className="relative">
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="******"
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl p-3.5 text-sm text-[#2A1B3D]"
                  required
                />
                <Lock className="w-4 h-4 text-stone-400 absolute right-4 top-4" />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-4 bg-[#E91E63] hover:bg-[#D81B60] text-white font-black rounded-2xl shadow-lg shadow-pink-500/25 transition active:scale-95 text-xs flex items-center justify-center gap-2"
            >
              <span>{isSubmitting ? (lang === 'hi' ? 'अपडेट हो रहा है...' : 'Updating...') : (lang === 'hi' ? 'पासवर्ड अपडेट करें' : 'Update Password')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
          )}

          <div className="text-center pt-2 border-t border-stone-100">
            <Link
              to={getPathForTab('login')}
              onClick={() => setLoginError(null)}
              className="inline-flex items-center gap-1 text-xs text-stone-600 font-bold hover:text-[#E91E63]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'लॉगिन पर वापस जाएं' : 'Back to Login'}</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};
