import React, { useEffect, useRef, useState } from 'react';
import { BrowserRouter, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { Navbar } from './components/common/Navbar';
import { Footer } from './components/common/Footer';
import { getPathForTab, getTabForPath } from './routing/routes';
import { hasAccessToken } from './services/api';

// Pages
import { HomeLanding as Home } from './pages/public/HomeLanding';
import { ServicesPage } from './pages/public/ServicesPage';
import { HowItWorksPage } from './pages/public/HowItWorksPage';
import { AboutPage } from './pages/public/AboutPage';
import { ContactPage } from './pages/public/ContactPage';
import { PrivacyPolicyPage, TermsPage, RefundPolicyPage } from './pages/public/LegalPages';
import { AuthPages } from './pages/public/AuthPages';
import { FindTailorsPage } from './pages/customer/FindTailorsPage';
import { TailorProfilePage } from './pages/customer/TailorProfilePage';
import { CreateOrderPage } from './pages/customer/CreateOrderPage';
import { OrderTrackingPage } from './pages/customer/OrderTrackingPage';
import { CustomDesignRequestPage } from './pages/customer/CustomDesignRequestPage';
import { CustomerDashboardPage } from './pages/customer/CustomerDashboardPage';
import { TailorDashboardPage } from './pages/tailor/TailorDashboardPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';

const PROTECTED_TABS = [
  'create_order',
  'custom_request',
  'order_tracking',
  'dashboard',
  'customer_dashboard',
  'tailor_dashboard',
  'admin_dashboard',
  'change_password'
];
const AUTH_TABS = ['login', 'register', 'forgot_password', 'reset_password', 'change_password'];

const decodePathSegment = (segment: string) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

const AppContent: React.FC = () => {
  const {
    currentRole,
    isLoggedIn,
    isAuthReady,
    pendingTailorId,
    setPendingRedirectTab,
    setPendingTailorId,
    setRedirectNotice
  } = useAuth();
  const { lang } = useLanguage();

  const location = useLocation();
  const navigate = useNavigate();
  const activeTab = getTabForPath(location.pathname);
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);
  const previousRole = useRef(currentRole);
  const [isDarkMode, setIsDarkMode] = useState(() => localStorage.getItem('sakhisilai-theme') === 'dark');
  const [selectedTailorId, setSelectedTailorId] = useState<string>('');
  const [selectedDesignId, setSelectedDesignId] = useState<string | undefined>(undefined);
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const searchParams = new URLSearchParams(location.search);
  const pathSegments = location.pathname.split('/').filter(Boolean);
  const routeTailorId = activeTab === 'tailor_profile' ? decodePathSegment(pathSegments[1] || '') : '';
  const routeOrderId = activeTab === 'order_tracking' && pathSegments[1]
    ? decodePathSegment(pathSegments[1])
    : '';
  const selectedTailorIdForRoute = routeTailorId
    || (activeTab === 'create_order' ? searchParams.get('tailorId') || '' : '')
    || (activeTab === 'tailor_profile' || activeTab === 'create_order' ? pendingTailorId || selectedTailorId : selectedTailorId);
  const selectedDesignIdForRoute = activeTab === 'create_order'
    ? searchParams.get('designId') || selectedDesignId
    : selectedDesignId;
  const selectedOrderIdForRoute = routeOrderId || searchParams.get('orderId') || selectedOrderId;
  const categoryFilterForRoute = searchParams.get('category') || undefined;
  const pincodeFilterForRoute = searchParams.get('pincode') || undefined;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    localStorage.setItem('sakhisilai-theme', isDarkMode ? 'dark' : 'light');
  }, [isDarkMode]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (
      previousRole.current === 'customer'
      && currentRole === 'tailor'
      && !AUTH_TABS.includes(activeTab)
      && location.pathname !== getPathForTab('tailor_dashboard')
    ) {
      navigate(getPathForTab('tailor_dashboard'));
    }
    previousRole.current = currentRole;
  }, [activeTab, currentRole, location.pathname, navigate]);

  useEffect(() => {
    if (!isAuthReady || isLoggedIn || !PROTECTED_TABS.includes(activeTab)) return;

    setPendingRedirectTab(activeTab);
    if (selectedTailorIdForRoute) {
      setPendingTailorId(selectedTailorIdForRoute);
      setSelectedTailorId(selectedTailorIdForRoute);
    }
    if (selectedDesignIdForRoute) setSelectedDesignId(selectedDesignIdForRoute);
    if (selectedOrderIdForRoute) setSelectedOrderId(selectedOrderIdForRoute);
    setRedirectNotice("🔐 आगे बढ़ने के लिए कृपया पहले लॉगिन या पंजीकरण करें (Please login or register to continue)");
    navigate('/register', { replace: true });
  }, [
    activeTab,
    isAuthReady,
    isLoggedIn,
    navigate,
    selectedDesignIdForRoute,
    selectedOrderIdForRoute,
    selectedTailorIdForRoute,
    setPendingRedirectTab,
    setPendingTailorId,
    setRedirectNotice
  ]);

  const handleNavigate = (tab: string, extraData?: { tailorId?: string; designId?: string; orderId?: string; categoryId?: string; pincode?: string }) => {
    const hasAuthenticatedSession = isLoggedIn || hasAccessToken();

    // Unified Join / Become a Tailor routing logic
    if (tab === 'become_tailor' || tab === 'join_tailor') {
      if (!hasAuthenticatedSession) {
        setPendingRedirectTab('dashboard');
        setRedirectNotice("🔐 दर्जी बनने / जुड़ने (Join as a Tailor) के लिए कृपया पहले लॉगिन या खाता बनाएं (Please login or register to become a tailor partner)");
        navigate(getPathForTab('register'));
        return;
      }
      if (currentRole === 'tailor') {
        navigate(getPathForTab('tailor_dashboard'));
        return;
      }
      navigate(getPathForTab('dashboard'));
      return;
    }

    // Check if target tab is protected and user is not logged in
    if (!hasAuthenticatedSession && PROTECTED_TABS.includes(tab)) {
      setPendingRedirectTab(tab);
      if (extraData?.tailorId) {
        setPendingTailorId(extraData.tailorId);
        setSelectedTailorId(extraData.tailorId);
      } else if (selectedTailorId) {
        setPendingTailorId(selectedTailorId);
      }
      if (extraData?.designId) {
        setSelectedDesignId(extraData.designId);
      }
      
      let noticeMsg = "🔐 आगे बढ़ने के लिए कृपया पहले लॉगिन या पंजीकरण करें (Please login or register to continue)";
      if (tab === 'create_order') {
        noticeMsg = "🔐 'Book Now' / सिलाई ऑर्डर बुक करने के लिए कृपया पहले लॉगिन या खाता बनाएं (Please login to book an order)";
      } else if (tab === 'custom_request') {
        noticeMsg = "🔐 कस्टम डिज़ाइन अपलोड करने के लिए कृपया पहले लॉगिन करें (Please login to upload custom design)";
      } else if (tab === 'order_tracking') {
        noticeMsg = "🔐 अपने पर्सनल ऑर्डर ट्रैक करने के लिए कृपया लॉगिन करें (Please login to track your orders)";
      } else if (tab === 'dashboard') {
        noticeMsg = "🔐 डैशबोर्ड या प्रोफ़ाइल देखने के लिए कृपया लॉगिन करें (Please login to access dashboard)";
      }
      setRedirectNotice(noticeMsg);
      navigate(getPathForTab('register'));
      return;
    }

    // Direct navigation if public or logged in
    if (extraData?.tailorId) setSelectedTailorId(extraData.tailorId);
    if (extraData?.designId !== undefined) setSelectedDesignId(extraData.designId);
    if (extraData?.orderId) setSelectedOrderId(extraData.orderId);

    navigate(getPathForTab(tab, {
      ...extraData,
      tailorId: extraData?.tailorId
        || (tab === 'tailor_profile' || tab === 'create_order'
          ? selectedTailorIdForRoute || pendingTailorId || undefined
          : undefined),
      designId: extraData?.designId
        || (tab === 'create_order' ? selectedDesignIdForRoute : undefined),
      orderId: extraData?.orderId
        || (tab === 'order_tracking' ? selectedOrderIdForRoute || undefined : undefined)
    }));
  };

  const handleSelectTailor = (tailorId: string, pincode?: string) => {
    setSelectedTailorId(tailorId);
    handleNavigate('tailor_profile', { tailorId, pincode });
  };

  const handleBookDesign = (tailorId: string, designId?: string) => {
    handleNavigate('create_order', { tailorId, designId, pincode: pincodeFilterForRoute });
  };

  const handleOrderCreated = (orderId: string) => {
    setSelectedOrderId(orderId);
    handleNavigate('order_tracking', { orderId });
  };

  const handleTrackOrder = (orderId: string) => {
    setSelectedOrderId(orderId);
    handleNavigate('order_tracking', { orderId });
  };

  const handleSelectCategory = (catId: string) => {
    handleNavigate('find_tailors', { categoryId: catId });
  };

  const protectedRouteNeedsAuth = PROTECTED_TABS.includes(activeTab) && (!isAuthReady || !isLoggedIn);
  const authMode = activeTab as 'login' | 'register' | 'forgot_password' | 'reset_password' | 'change_password';

  return (
    <div className="min-h-screen bg-[#FFFDF7] text-[#24324A] flex flex-col justify-between selection:bg-[#D89B24] selection:text-[#24324A]">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      {isOffline && (
        <div role="status" aria-live="polite" className="network-banner">
          You are offline. Saved information is still available; reconnect to continue.
        </div>
      )}
      <div>
        {/* Navigation Bar */}
        <Navbar
          setActiveTab={handleNavigate}
          isDarkMode={isDarkMode}
          onToggleTheme={() => setIsDarkMode(current => !current)}
        />
        {/* Main Content Area */}
        <main id="main-content" className="pt-4 md:pt-6" tabIndex={-1}>
          {protectedRouteNeedsAuth ? (
            <div role="status" className="mx-auto my-12 max-w-md rounded-2xl bg-white p-6 text-center text-sm font-bold text-stone-600 shadow">
              Checking your session…
            </div>
          ) : <>
          {activeTab === 'home' && (
            <Home
              setActiveTab={handleNavigate}
              onSelectTailor={handleSelectTailor}
              onSelectCategory={handleSelectCategory}
            />
          )}

          {activeTab === 'services' && (
            <ServicesPage
              onSelectCategory={handleSelectCategory}
              onBookDesign={handleBookDesign}
            />
          )}

          {activeTab === 'how_it_works' && (
            <HowItWorksPage
              setActiveTab={handleNavigate}
            />
          )}

          {activeTab === 'about' && (
            <AboutPage setActiveTab={handleNavigate} />
          )}

          {activeTab === 'contact' && (
            <ContactPage />
          )}
          {activeTab === 'privacy' && <PrivacyPolicyPage />}
          {activeTab === 'terms' && <TermsPage />}
          {activeTab === 'refund_policy' && <RefundPolicyPage />}

          {AUTH_TABS.includes(activeTab) && (
            <AuthPages
              setActiveTab={handleNavigate}
              initialMode={authMode}
            />
          )}

          {activeTab === 'find_tailors' && (
            <FindTailorsPage
              key={categoryFilterForRoute ?? 'all'}
              onSelectTailor={handleSelectTailor}
              selectedCategoryFilter={categoryFilterForRoute}
              selectedPincodeFilter={pincodeFilterForRoute}
            />
          )}

          {activeTab === 'tailor_profile' && (
            <TailorProfilePage
              tailorId={selectedTailorIdForRoute}
              setActiveTab={handleNavigate}
              onBookDesign={handleBookDesign}
            />
          )}

          {activeTab === 'create_order' && (
            <CreateOrderPage
              tailorId={selectedTailorIdForRoute}
              preSelectedDesignId={selectedDesignIdForRoute}
              initialPincode={pincodeFilterForRoute}
              setActiveTab={handleNavigate}
              onOrderCreated={handleOrderCreated}
            />
          )}

          {activeTab === 'order_tracking' && (
            <OrderTrackingPage
              orderId={selectedOrderIdForRoute}
              setActiveTab={handleNavigate}
            />
          )}

          {activeTab === 'custom_request' && (
            <CustomDesignRequestPage
              setActiveTab={handleNavigate}
              onOrderCreated={handleOrderCreated}
            />
          )}

          {activeTab === 'dashboard' && (
            <>
              {currentRole === 'customer' && (
                <CustomerDashboardPage
                  setActiveTab={handleNavigate}
                  onTrackOrder={handleTrackOrder}
                />
              )}

              {currentRole === 'tailor' && (
                <TailorDashboardPage
                  setActiveTab={handleNavigate}
                />
              )}

              {currentRole === 'admin' && (
                <AdminDashboardPage
                  setActiveTab={handleNavigate}
                />
              )}
            </>
          )}

          {activeTab === 'admin_dashboard' && (
            currentRole === 'admin' ? (
              <AdminDashboardPage setActiveTab={handleNavigate} />
            ) : (
              <AccessDeniedBanner targetRole="Admin" currentRole={currentRole} setActiveTab={handleNavigate} />
            )
          )}

          {activeTab === 'tailor_dashboard' && (
            currentRole === 'tailor' ? (
              <TailorDashboardPage setActiveTab={handleNavigate} />
            ) : (
              <AccessDeniedBanner targetRole="Tailor" currentRole={currentRole} setActiveTab={handleNavigate} />
            )
          )}

          {activeTab === 'customer_dashboard' && (
            currentRole === 'customer' ? (
              <CustomerDashboardPage setActiveTab={handleNavigate} onTrackOrder={handleTrackOrder} />
            ) : (
              <AccessDeniedBanner targetRole="Customer" currentRole={currentRole} setActiveTab={handleNavigate} />
            )
          )}
          {activeTab === 'not_found' && (
            <div className="mx-auto my-16 max-w-xl space-y-4 px-4 text-center">
              <h1 className="text-3xl font-black text-stone-900">
                {lang === 'hi' ? 'पेज नहीं मिला' : 'Page not found'}
              </h1>
              <button
                type="button"
                onClick={() => handleNavigate('home')}
                className="rounded-xl bg-[#1B4D3E] px-5 py-3 font-bold text-white"
              >
                {lang === 'hi' ? 'होम पर वापस जाएं' : 'Return home'}
              </button>
            </div>
          )}
          </>}
        </main>
      </div>

      {/* Global Footer */}
      <Footer setActiveTab={handleNavigate} />
    </div>
  );
};

const AccessDeniedBanner: React.FC<{ targetRole: string; currentRole: string; setActiveTab: (tab: string) => void }> = ({ targetRole, currentRole, setActiveTab }) => {
  return (
    <div className="max-w-md mx-auto my-12 p-8 bg-white rounded-3xl border border-red-200 shadow-2xl text-center space-y-4 animate-fade-in">
      <div className="w-16 h-16 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto text-3xl shadow-sm">
        🚫
      </div>
      <div className="space-y-1">
        <span className="bg-red-100 text-red-700 font-extrabold text-[10px] px-3 py-1 rounded-full uppercase tracking-wider">
          Access Denied (अभिगम अस्वीकृत)
        </span>
        <h2 className="text-xl font-black text-stone-900">Permission Restricted</h2>
        <p className="text-xs text-stone-600 leading-relaxed">
          You are currently signed in as <strong>{currentRole.toUpperCase()}</strong>. You do not have permission to access {targetRole.toUpperCase()} features.
        </p>
      </div>
      <button
        onClick={() => setActiveTab('dashboard')}
        className="w-full py-3.5 bg-[#E91E63] hover:bg-[#D81B60] text-white font-black text-xs rounded-2xl shadow-md transition active:scale-95"
      >
        Go to My Workspace
      </button>
    </div>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <AuthProvider>
          <DataProvider>
            <AppContent />
          </DataProvider>
        </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}
