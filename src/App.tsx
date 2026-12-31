import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ExternalLink, Loader2, ShieldCheck, Truck } from 'lucide-react';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { CartDrawer } from './components/CartDrawer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FloatingSupportWidget } from './components/FloatingSupportWidget';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { ToastStack } from './components/ToastStack';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MarketplaceProvider, useMarketplace } from './context/MarketplaceContext';
import { SidebarProvider } from './context/SidebarContext';
import { AdminDashboard } from './pages/AdminDashboard';
import { CatalogPage } from './pages/CatalogPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { CustomerDashboard } from './pages/CustomerDashboard';
import { FarmerDashboard } from './pages/FarmerDashboard';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { RegisterPage } from './pages/RegisterPage';
import { StorePage } from './pages/StorePage';
import { EXTERNAL_DELIVERY_APP_URL } from './services/deliveryService';
import {
  getDashboardRouteForRole,
  pathToRoute,
  routeToPath,
  type AppRoute,
  type UserRole,
} from './types';

const PROTECTED_PAGES = new Set<UserRole>(['admin', 'farmer', 'customer']);

function DeliveryPortalRedirect({ onBackHome }: { onBackHome: () => void }) {
  useEffect(() => {
    try {
      if (window.self === window.top) {
        window.location.replace(EXTERNAL_DELIVERY_APP_URL);
      }
    } catch {
      // Running inside a cross-origin iframe; show clickable handoff card
    }
  }, []);

  return (
    <main className="min-h-[calc(100vh-140px)] flex items-center justify-center px-4 py-12 bg-canvas-50">
      <div className="max-w-lg w-full bg-white border border-border-hairline rounded-2xl p-8 text-center space-y-5 shadow-xs">
        <div className="w-14 h-14 rounded-2xl bg-fresh-50 text-forest-900 flex items-center justify-center mx-auto border border-mint-200">
          <Truck className="w-7 h-7" />
        </div>
        <h1 className="font-display text-2xl font-bold text-forest-900">
          Delivery Agent Portal
        </h1>
        <p className="text-sm text-charcoal-600 leading-relaxed">
          Delivery agents register, sign in, accept orders, and update live delivery progress exclusively through the dedicated Uzhavan Direct Delivery website. All existing delivery agent accounts remain active and preserved.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-1">
          <a
            href={EXTERNAL_DELIVERY_APP_URL}
            target="_top"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold"
          >
            Continue to Delivery Website
            <ExternalLink className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={onBackHome}
            className="px-5 py-3 rounded-xl border border-border-hairline bg-white hover:bg-canvas-50 text-charcoal-900 text-sm font-semibold cursor-pointer"
          >
            Back to AgriMart
          </button>
        </div>
      </div>
    </main>
  );
}

function AuthGateScreen({
  message,
  onGoToLogin,
}: {
  message: string;
  onGoToLogin?: () => void;
}) {
  const [showEscape, setShowEscape] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowEscape(true), 4500);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <main className="min-h-[calc(100vh-180px)] flex items-center justify-center px-4 bg-canvas-50">
      <div className="flex flex-col items-center gap-4 text-center max-w-sm">
        <div className="w-12 h-12 rounded-xl bg-forest-900 text-white flex items-center justify-center">
          <ShieldCheck className="w-6 h-6 text-harvest-400" />
        </div>
        <div className="flex items-center gap-2 text-sm font-semibold text-charcoal-900">
          <Loader2 className="w-4 h-4 animate-spin text-forest-900" />
          <span>{message}</span>
        </div>
        <p className="text-xs text-charcoal-500">
          Checking your authentication session and authorized role with AgriMart.
        </p>
        {showEscape && onGoToLogin && (
          <button
            type="button"
            onClick={onGoToLogin}
            className="mt-2 px-4 py-2 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer transition-colors"
          >
            Continue to Login Page
          </button>
        )}
      </div>
    </main>
  );
}

function AgriMartShell() {
  const { firebaseUser, role, authReady, roleLoading, authIssue } = useAuth();
  const { pushToast } = useMarketplace();
  const [route, setRoute] = useState<AppRoute>(() =>
    pathToRoute(window.location.pathname, window.location.search)
  );
  const lastRedirectNoticeRef = useRef<string | null>(null);

  const navigate = useCallback((next: AppRoute, replace = false) => {
    const targetPath = routeToPath(next);
    const currentPath = `${window.location.pathname}${window.location.search}`;
    if (targetPath !== currentPath) {
      if (replace) {
        window.history.replaceState({}, '', targetPath);
      } else {
        window.history.pushState({}, '', targetPath);
      }
    }
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(pathToRoute(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const isProtectedDashboard = PROTECTED_PAGES.has(route.page as UserRole);
  const isCheckingAuth = !authReady || roleLoading;

  useEffect(() => {
    if (isCheckingAuth) return;

    if (isProtectedDashboard) {
      const requiredRole = route.page as UserRole;

      if (!firebaseUser || !role || authIssue !== null) {
        const notice =
          authIssue === 'suspended'
            ? 'Your account is suspended. Please contact AgriMart support.'
            : authIssue === 'missing_profile'
              ? 'Your AgriMart user profile was not found. Please register or contact support.'
              : authIssue === 'email_unverified'
                ? 'Please verify your email address before accessing your dashboard.'
                : authIssue === 'timeout'
                  ? 'Could not verify your account status in time. Please check your connection and sign in again.'
                  : 'Please sign in to access your AgriMart dashboard.';
        if (lastRedirectNoticeRef.current !== `${route.page}:${notice}`) {
          lastRedirectNoticeRef.current = `${route.page}:${notice}`;
        }
        navigate({ page: 'login', redirectNotice: notice }, true);
        return;
      }

      if (role !== requiredRole) {
        const noticeKey = `mismatch:${role}:${requiredRole}`;
        if (lastRedirectNoticeRef.current !== noticeKey) {
          lastRedirectNoticeRef.current = noticeKey;
          pushToast('Access restricted. Redirected to your authorized dashboard.', 'error');
        }
        navigate(getDashboardRouteForRole(role), true);
        return;
      }

      lastRedirectNoticeRef.current = null;
      return;
    }

    if (route.page === 'login' && firebaseUser && role && !authIssue) {
      navigate(getDashboardRouteForRole(role), true);
    }
  }, [isCheckingAuth, isProtectedDashboard, route.page, firebaseUser, role, authIssue, navigate, pushToast]);

  const renderPage = () => {
    const goToLogin = () => navigate({ page: 'login' }, true);

    // Only gate protected dashboards while auth is resolving.
    // The Login Page must always remain reachable without hanging on a loading screen.
    if (isCheckingAuth && isProtectedDashboard) {
      return <AuthGateScreen message="Verifying access permissions..." onGoToLogin={goToLogin} />;
    }

    // Never flash unauthorized dashboard content while redirect effect runs
    if (isProtectedDashboard) {
      const requiredRole = route.page as UserRole;
      if (!firebaseUser || !role || authIssue !== null || role !== requiredRole) {
        return <AuthGateScreen message="Redirecting to your authorized page..." onGoToLogin={goToLogin} />;
      }
    }

    if (route.page === 'login' && !isCheckingAuth && firebaseUser && role && !authIssue) {
      return <AuthGateScreen message="Opening your dashboard..." onGoToLogin={goToLogin} />;
    }

    switch (route.page) {
      case 'home':
        return <HomePage navigate={navigate} />;
      case 'catalog':
        return (
          <CatalogPage
            key={`${route.categoryId || ''}-${route.query || ''}-${route.state || ''}`}
            route={route}
            navigate={navigate}
          />
        );
      case 'product':
        return <ProductDetailPage productId={route.productId} navigate={navigate} />;
      case 'store':
        return <StorePage storeId={route.storeId} navigate={navigate} />;
      case 'checkout':
        return <CheckoutPage navigate={navigate} />;
      case 'login':
        return <LoginPage redirectNotice={route.redirectNotice} navigate={navigate} />;
      case 'register':
        return (
          <RegisterPage
            initialRole={route.roleType}
            redirectToDelivery={route.redirectToDelivery}
            navigate={navigate}
          />
        );
      case 'customer':
        return <CustomerDashboard key={route.tab || 'orders'} initialTab={route.tab} navigate={navigate} />;
      case 'farmer':
        return <FarmerDashboard initialTab={route.tab} navigate={navigate} />;
      case 'delivery':
        return <DeliveryPortalRedirect onBackHome={() => navigate({ page: 'home' })} />;
      case 'admin':
        return <AdminDashboard key={route.tab || 'overview'} initialTab={route.tab} navigate={navigate} />;
      default:
        return <HomePage navigate={navigate} />;
    }
  };

  const isFarmerPortal = route.page === 'farmer';
  const transitionKey = `${route.page}-${'productId' in route ? route.productId : ''}-${'storeId' in route ? route.storeId : ''}`;

  if (isFarmerPortal) {
    return (
      <div className="min-h-screen flex flex-col bg-[#DCEED8]/45 text-[#174D32]">
        <div className="flex-1">{renderPage()}</div>
        <ToastStack />
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen flex flex-col text-charcoal-900 dark:text-[#e9f2eb] ${
        isProtectedDashboard ? 'bg-earth-50 dark:bg-[#0b1610]' : 'bg-white dark:bg-[#0b1610]'
      }`}
    >
      <Navbar route={route} navigate={navigate} />
      <div className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={transitionKey}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            {renderPage()}
          </motion.div>
        </AnimatePresence>
      </div>
      <Footer navigate={navigate} />
      <CartDrawer
        onCheckout={() => navigate({ page: 'checkout' })}
        onBrowse={() => navigate({ page: 'catalog' })}
      />
      <AiAssistantDrawer
        onOpenProduct={(productId) => navigate({ page: 'product', productId })}
      />
      <FloatingSupportWidget navigate={navigate} />
      <ToastStack />
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <AuthProvider>
          <MarketplaceProvider>
            <SidebarProvider>
              <AgriMartShell />
            </SidebarProvider>
          </MarketplaceProvider>
        </AuthProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
