import React, { createContext, useContext, useState, useEffect } from 'react';
import type { User, UserRole } from '../types';
import type { RegistrationInput } from '../services/api';
import {
  fetchCurrentUserApi,
  refreshAuthSessionApi,
  loginUserApi,
  registerUserApi,
  exchangeFirebaseTokenApi,
  requestPasswordResetApi,
  confirmPasswordResetApi,
  changePasswordApi,
  updateUserAvatarApi,
  logoutApi,
  setAccessToken,
  clearAccessToken,
  hasAccessToken
} from '../services/api';

interface AuthContextType {
  currentUser: User;
  currentRole: UserRole;
  isLoggedIn: boolean;
  isAuthReady: boolean;
  loginWithCredentials: (emailOrPhone: string, password?: string) => Promise<{ success: boolean; role?: UserRole; message?: string }>;
  loginWithFirebaseToken: (idToken: string, profile: {
    name?: string;
    role: 'customer' | 'sakhi';
    village?: string;
    district?: string;
    state?: string;
  }) => Promise<{ success: boolean; role?: UserRole; message?: string }>;
  registerWithCredentials: (userData: RegistrationInput) => Promise<{ success: boolean; role?: UserRole; message?: string }>;
  forgotPassword: (phone: string) => Promise<{ success: boolean; message?: string; requestId?: string; devCode?: string }>;
  resetPassword: (phone: string, requestId: string, code: string, newPassword: string) => Promise<{ success: boolean; message?: string }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => void;
  updateUserProfile: (updates: Partial<User>) => void;
  updateUserAvatar: (avatar: string) => Promise<void>;
  pendingRedirectTab: string | null;
  setPendingRedirectTab: (tab: string | null) => void;
  pendingTailorId: string | null;
  setPendingTailorId: (id: string | null) => void;
  redirectNotice: string | null;
  setRedirectNotice: (notice: string | null) => void;
}

const NEW_CUSTOMER: User = {
  id: 'u_customer',
  name: 'Customer',
  phone: '',
  email: '',
  role: 'customer',
  state: 'Uttar Pradesh',
  district: 'Lucknow',
  village: 'Mohanlalganj',
  avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80',
  createdAt: new Date().toISOString().split('T')[0]
};

function normalizeApiUser(user: User): User {
  return user.role === 'sakhi' ? { ...user, role: 'tailor' } : user;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User>(() => {
    localStorage.removeItem('sakhisilai_auth_user');
    return NEW_CUSTOMER;
  });

  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(
    () => localStorage.getItem('sakhisilai_is_logged_in') === 'true'
  );
  const [isAuthReady, setIsAuthReady] = useState(
    () => localStorage.getItem('sakhisilai_is_logged_in') !== 'true'
  );
  const [currentRole, setCurrentRoleState] = useState<UserRole>(currentUser.role || 'customer');
  const [pendingRedirectTab, setPendingRedirectTab] = useState<string | null>(null);
  const [pendingTailorId, setPendingTailorId] = useState<string | null>(null);
  const [redirectNotice, setRedirectNotice] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem('sakhisilai_is_logged_in', isLoggedIn ? 'true' : 'false');
  }, [currentUser, isLoggedIn]);

  useEffect(() => {
    const handleExpiredSession = () => {
      clearAccessToken();
      setIsLoggedIn(false);
      setCurrentUser(NEW_CUSTOMER);
      setCurrentRoleState('customer');
    };
    window.addEventListener('sakhisilai-auth-expired', handleExpiredSession);
    return () => window.removeEventListener('sakhisilai-auth-expired', handleExpiredSession);
  }, []);

  useEffect(() => {
    if (localStorage.getItem('sakhisilai_is_logged_in') !== 'true') return;

    let active = true;
    refreshAuthSessionApi()
      .then(async refreshed => {
        if (!active) return;
        setAccessToken(refreshed.accessToken);
        const result = await fetchCurrentUserApi();
        if (!active) return;
        const user = normalizeApiUser(result.data);
        setCurrentUser(user);
        setCurrentRoleState(user.role);
        setIsLoggedIn(true);
      })
      .catch(() => {
        if (!active) return;
        clearAccessToken();
        localStorage.setItem('sakhisilai_is_logged_in', 'false');
        setIsLoggedIn(false);
        setCurrentUser(NEW_CUSTOMER);
        setCurrentRoleState('customer');
      })
      .finally(() => {
        if (active) setIsAuthReady(true);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!isLoggedIn) return;
    if (!hasAccessToken()) return;

    let active = true;
    let refreshing = false;
    const refreshCurrentUser = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const result = await fetchCurrentUserApi();
        if (!active) return;
        setAccessToken(result.token);
        const user = normalizeApiUser(result.data);
        setCurrentUser(user);
        setCurrentRoleState(user.role);
        setIsLoggedIn(true);
      } catch (error) {
        if (active) console.error('Could not refresh the current user session:', error);
      } finally {
        refreshing = false;
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshCurrentUser();
    };

    void refreshCurrentUser();
    window.addEventListener('focus', refreshCurrentUser);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    const refreshInterval = window.setInterval(refreshWhenVisible, 30_000);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshCurrentUser);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.clearInterval(refreshInterval);
    };
  }, [isLoggedIn, isAuthReady]);

  const loginWithCredentials = async (emailOrPhone: string, password?: string): Promise<{ success: boolean; role?: UserRole; message?: string }> => {
    const cleanInput = (emailOrPhone || '').trim().toLowerCase();

    // 1. Try Backend API Verification
    const res = await loginUserApi(cleanInput, password);
    if (res && res.success && res.data && res.token) {
      const userRecord = normalizeApiUser(res.data as User);
      setAccessToken(res.token);
      setIsLoggedIn(true);
      setCurrentUser(userRecord);
      setCurrentRoleState(userRecord.role);
      return { success: true, role: userRecord.role };
    }

    return { success: false, message: res?.message || 'Invalid email or password.' };
  };

  const loginWithFirebaseToken = async (
    idToken: string,
    profile: { name?: string; role: 'customer' | 'sakhi'; village?: string; district?: string; state?: string }
  ): Promise<{ success: boolean; role?: UserRole; message?: string }> => {
    try {
      const result = await exchangeFirebaseTokenApi(idToken, profile);
      const user = normalizeApiUser(result.data);
      setAccessToken(result.token);
      setCurrentUser(user);
      setCurrentRoleState(user.role);
      setIsLoggedIn(true);
      return { success: true, role: user.role };
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Phone sign-in could not be completed.'
      };
    }
  };

  const registerWithCredentials = async (userData: RegistrationInput) => {
    const res = await registerUserApi(userData);
    if (!res?.success || !res.data || !res.token) {
      return { success: false, message: res?.message || 'Registration could not be completed.' };
    }
    const user = normalizeApiUser(res.data as User);
    setAccessToken(res.token);
    setCurrentUser(user);
    setCurrentRoleState(user.role);
    setIsLoggedIn(true);
    return { success: true, role: user.role };
  };

  const forgotPassword = async (phone: string): Promise<{ success: boolean; message?: string; requestId?: string; devCode?: string }> => {
    const result = await requestPasswordResetApi(phone);
    return {
      success: true,
      message: result.message,
      requestId: result.requestId,
      devCode: result.devCode
    };
  };

  const resetPassword = async (phone: string, requestId: string, code: string, newPassword: string): Promise<{ success: boolean; message?: string }> => {
    const result = await confirmPasswordResetApi({ phone, requestId, code, newPassword });
    return { success: true, message: result.message };
  };

  const changePassword = async (currentPassword: string, newPassword: string): Promise<{ success: boolean; message?: string }> => {
    try {
      const result = await changePasswordApi(currentPassword, newPassword);
      return { success: true, message: result.message };
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Password could not be updated.'
      };
    }
  };

  const logout = () => {
    void logoutApi();
    setIsLoggedIn(false);
    setCurrentUser(NEW_CUSTOMER);
    setCurrentRoleState('customer');
    clearAccessToken();
    localStorage.setItem('sakhisilai_is_logged_in', 'false');
    localStorage.removeItem('sakhisilai_auth_user');
    [
      'sakhisilai_tailors',
      'sakhisilai_customers',
      'sakhisilai_complaints',
      'sakhisilai_designs',
      'sakhisilai_orders',
      'sakhisilai_custom_requests',
      'sakhisilai_reviews',
      'sakhisilai_notifications',
      'sakhisilai_measurements'
    ].forEach(key => localStorage.removeItem(key));
  };

  const updateUserProfile = (updates: Partial<User>) => {
    setIsLoggedIn(true);
    setCurrentUser(prev => ({ ...prev, ...updates }));
  };

  const updateUserAvatar = async (avatar: string) => {
    const updatedUser = normalizeApiUser(await updateUserAvatarApi(avatar));
    setCurrentUser(updatedUser);
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        currentRole,
        isLoggedIn,
        isAuthReady,
        loginWithCredentials,
        loginWithFirebaseToken,
        registerWithCredentials,
        forgotPassword,
        resetPassword,
        changePassword,
        logout,
        updateUserProfile,
        updateUserAvatar,
        pendingRedirectTab,
        setPendingRedirectTab,
        pendingTailorId,
        setPendingTailorId,
        redirectNotice,
        setRedirectNotice
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
