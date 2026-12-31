import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ChevronDown,
  Globe,
  Heart,
  Home,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Moon,
  Search,
  ShoppingCart,
  Store,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { INDIAN_STATES } from '../constants/indiaLocations';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSidebar } from '../context/SidebarContext';
import { useTheme } from '../context/ThemeContext';
import { setAppLanguage } from '../i18n';
import type { AppRoute } from '../types';
import { BrandLogo } from './BrandLogo';
import { ConfirmDialog } from './ConfirmDialog';
import { NotificationBell } from './NotificationBell';

interface NavbarProps {
  route: AppRoute;
  navigate: (next: AppRoute, replace?: boolean) => void;
}

export function Navbar({ route, navigate }: NavbarProps) {
  const { t, i18n } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const { handleHeaderToggle, mobileOpen: sidebarMobileOpen, collapsed: sidebarCollapsed } =
    useSidebar();
  const { firebaseUser, profile, role, isAdmin, logout } = useAuth();
  const {
    categories,
    products,
    settings,
    cartCount,
    wishlist,
    selectedState,
    setSelectedState,
    setCartDrawerOpen,
    setAssistantOpen,
  } = useMarketplace();

  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [promoDismissed, setPromoDismissed] = useState(false);
  const [cartBump, setCartBump] = useState(0);
  const prevCartCount = useRef(cartCount);

  const currentLang = i18n.language === 'ta' ? 'ta' : 'en';

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchText), 180);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    if (cartCount > prevCartCount.current) {
      setCartBump((n) => n + 1);
    }
    prevCartCount.current = cartCount;
  }, [cartCount]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.active).slice(0, 10),
    [categories]
  );

  const suggestions = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return [];
    const prodHits = products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.storeName.toLowerCase().includes(q) ||
          (p.farmerName || '').toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.district.toLowerCase().includes(q) ||
          p.state.toLowerCase().includes(q)
      )
      .slice(0, 6)
      .map((p) => ({
        type: 'product' as const,
        id: p.id,
        label: p.name,
        sub: `${p.storeName} · ${p.district} · ₹${p.price}/${p.unit}`,
      }));
    const catHits = categories
      .filter((c) => c.active && c.name.toLowerCase().includes(q))
      .slice(0, 2)
      .map((c) => ({ type: 'category' as const, id: c.id, label: c.name, sub: 'Category' }));
    return [...catHits, ...prodHits];
  }, [debouncedSearch, products, categories]);

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    setSearchFocused(false);
    navigate({ page: 'catalog', query: searchText.trim() });
  };

  const handleSafeBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      navigate({ page: 'home' });
    }
  };

  const openDashboard = () => {
    setAccountMenuOpen(false);
    if (isAdmin) navigate({ page: 'admin' });
    else if (role === 'farmer') navigate({ page: 'farmer' });
    else if (role === 'delivery') navigate({ page: 'delivery' });
    else navigate({ page: 'customer' });
  };

  const isDashboardPage =
    route.page === 'admin' ||
    route.page === 'farmer' ||
    route.page === 'customer' ||
    route.page === 'delivery';

  return (
    <header className="sticky top-0 z-40 bg-forest-900 text-white border-b border-forest-800 shadow-sm">
      {!promoDismissed && !isDashboardPage && settings.promoBanner && (
        <div className="bg-forest-950 text-mint-100 text-xs py-1.5 px-4 hidden sm:flex items-center justify-center relative">
          <p className="truncate pr-8">{settings.promoBanner}</p>
          <button
            type="button"
            onClick={() => setPromoDismissed(true)}
            className="absolute right-3 opacity-75 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss announcement"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Forest Green Header Row */}
      <div className="max-w-[1440px] mx-auto px-3 lg:px-6 h-16 flex items-center gap-2 sm:gap-3 lg:gap-4">
        <div className="flex items-center gap-1.5 shrink-0">
          {isDashboardPage && (route.page === 'admin' || route.page === 'customer') ? (
            <button
              type="button"
              onClick={handleHeaderToggle}
              aria-label={sidebarMobileOpen ? t('closeMenu') : t('openMenu')}
              title={sidebarCollapsed ? t('expandSidebar') : t('collapseSidebar')}
              className="btn-press w-10 h-10 rounded-xl bg-forest-800/80 hover:bg-forest-700 flex items-center justify-center text-white cursor-pointer border border-white/10 transition-all duration-200"
            >
              {sidebarMobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden w-10 h-10 rounded-xl hover:bg-forest-800 flex items-center justify-center text-white cursor-pointer transition-colors"
              aria-label={mobileMenuOpen ? t('closeMenu') : t('openMenu')}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          )}

          {route.page !== 'home' && (
            <button
              type="button"
              onClick={handleSafeBack}
              aria-label={t('back')}
              title={t('back')}
              className="btn-press hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-forest-800 text-mint-100 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}

          <BrandLogo light onClick={() => navigate({ page: 'home' })} />

          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            aria-label={t('home')}
            className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-mint-100 hover:bg-forest-800 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" />
            {t('home')}
          </button>
        </div>

        {/* Location Selector */}
        <div className="hidden 2xl:flex items-center gap-1.5 text-xs shrink-0 border-l border-white/15 pl-3">
          <MapPin className="w-4 h-4 text-harvest-400 shrink-0" />
          <label className="sr-only" htmlFor="delivery-state-select">
            Delivery State
          </label>
          <select
            id="delivery-state-select"
            value={selectedState}
            onChange={(e) => setSelectedState(e.target.value)}
            className="bg-forest-900 font-semibold text-white cursor-pointer focus:outline-none max-w-[120px] truncate"
          >
            <option value="All India">All India</option>
            {INDIAN_STATES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        {/* Search Bar with debounced live suggestions & clear button */}
        <form onSubmit={submitSearch} className="relative flex-1 max-w-xl hidden md:block">
          <div className="flex items-center h-10 rounded-xl border border-white/20 bg-white focus-within:ring-2 focus-within:ring-leaf-400 transition-shadow overflow-hidden">
            <input
              type="text"
              value={searchText}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="flex-1 px-3.5 bg-transparent text-sm text-charcoal-900 placeholder:text-charcoal-500 focus:outline-none"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => {
                  setSearchText('');
                  setDebouncedSearch('');
                }}
                aria-label="Clear search"
                className="px-2 text-charcoal-400 hover:text-charcoal-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              className="h-full px-3.5 bg-harvest-500 text-white hover:bg-harvest-600 transition-colors cursor-pointer flex items-center justify-center shrink-0"
              aria-label={t('search')}
            >
              <Search className="w-4 h-4" />
            </button>
          </div>

          {searchFocused && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white border border-border-hairline rounded-xl shadow-xl overflow-hidden z-50">
              {suggestions.map((s) => (
                <button
                  key={`${s.type}-${s.id}`}
                  type="button"
                  onMouseDown={() => {
                    setSearchFocused(false);
                    if (s.type === 'product') navigate({ page: 'product', productId: s.id });
                    else navigate({ page: 'catalog', categoryId: s.id });
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-fresh-50 flex items-center justify-between gap-3 cursor-pointer border-b last:border-b-0 border-border-hairline"
                >
                  <span className="text-sm font-medium text-charcoal-900 truncate">{s.label}</span>
                  <span className="text-xs text-charcoal-500 shrink-0">{s.sub}</span>
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Right Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 ml-auto shrink-0">
          {/* Language Switcher */}
          <button
            type="button"
            onClick={() => setAppLanguage(currentLang === 'en' ? 'ta' : 'en')}
            title="Switch Language / மொழி மாற்றுக"
            aria-label="Toggle language"
            className="btn-press inline-flex items-center gap-1 h-9 px-2.5 rounded-lg hover:bg-forest-800 text-xs font-semibold text-mint-100 border border-white/15 cursor-pointer whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 text-leaf-400" />
            <span>{currentLang === 'en' ? 'தமிழ்' : 'EN'}</span>
          </button>

          {/* Dark / Light Mode Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? t('lightMode') : t('darkMode')}
            aria-label={theme === 'dark' ? t('lightMode') : t('darkMode')}
            className="btn-press w-9 h-9 rounded-lg hover:bg-forest-800 flex items-center justify-center text-mint-100 cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-harvest-400" />
            ) : (
              <Moon className="w-4 h-4 text-mint-100" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setAssistantOpen(true)}
            className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-mint-100 hover:bg-forest-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4 text-leaf-400" />
            Assistant
          </button>

          <button
            type="button"
            onClick={() =>
              firebaseUser
                ? navigate({ page: 'customer', tab: 'wishlist' })
                : navigate({ page: 'login' })
            }
            className="relative w-9 h-9 rounded-lg hover:bg-forest-800 flex items-center justify-center text-white cursor-pointer transition-colors"
            aria-label={`${t('wishlist')} (${wishlist.length})`}
          >
            <Heart className="w-4.5 h-4.5" />
            {wishlist.length > 0 && (
              <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-leaf-500 text-forest-950 text-[10px] font-bold flex items-center justify-center tabular-nums">
                {wishlist.length}
              </span>
            )}
          </button>

          <NotificationBell navigate={navigate} />

          <motion.button
            key={cartBump}
            type="button"
            onClick={() => setCartDrawerOpen(true)}
            initial={cartBump > 0 ? { scale: 1 } : false}
            animate={cartBump > 0 ? { scale: [1, 1.18, 0.96, 1] } : undefined}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="btn-press relative inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg hover:bg-forest-800 text-white font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            aria-label={`Open cart (${cartCount} items)`}
          >
            <ShoppingCart className="w-4.5 h-4.5 text-mint-100" />
            <span className="hidden sm:inline">{t('cart')}</span>
            <span className="min-w-[18px] h-4.5 px-1 rounded-full bg-harvest-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
              {cartCount}
            </span>
          </motion.button>

          {firebaseUser ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen(!accountMenuOpen)}
                className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl bg-forest-800 hover:bg-forest-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 border border-white/15 transition-colors"
              >
                <User className="w-4 h-4 shrink-0 text-mint-100" />
                <span className="max-w-[84px] truncate hidden sm:inline">
                  {profile?.fullName?.split(' ')[0] || 'Account'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              </button>

              {accountMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setAccountMenuOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-56 bg-white border border-border-hairline rounded-xl shadow-xl py-2 z-50 text-charcoal-900">
                    <div className="px-4 py-2 border-b border-border-hairline">
                      <p className="text-sm font-semibold text-forest-900 truncate">
                        {profile?.fullName || 'Account'}
                      </p>
                      <p className="text-xs text-charcoal-500 truncate">{profile?.email}</p>
                      <p className="text-[11px] font-medium text-fresh-600 mt-0.5 capitalize">
                        Role: {isAdmin ? 'Admin' : role || 'Customer'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openDashboard}
                      className="w-full px-4 py-2 text-left text-sm text-charcoal-900 hover:bg-fresh-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Store className="w-4 h-4 text-fresh-600" />
                      {isAdmin
                        ? 'Admin Dashboard'
                        : role === 'farmer'
                          ? 'Farmer Dashboard'
                          : role === 'delivery'
                            ? 'Delivery Dashboard'
                            : 'My Account'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setLogoutConfirmOpen(true);
                      }}
                      className="w-full px-4 py-2 text-left text-sm text-red-700 hover:bg-red-50 flex items-center gap-2 cursor-pointer mt-1 border-t border-border-hairline pt-2"
                    >
                      <LogOut className="w-4 h-4" />
                      {t('logout')}
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => navigate({ page: 'login' })}
              className="btn-press h-9 px-3.5 rounded-xl bg-harvest-500 text-white hover:bg-harvest-600 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              {t('signIn')}
            </button>
          )}
        </div>
      </div>

      {/* Category Strip (Storefront pages only) */}
      {!isDashboardPage && (
        <nav
          className="border-t border-border-hairline bg-earth-50 text-charcoal-900 hidden lg:block"
          aria-label="Product categories"
        >
          <div className="max-w-[1440px] mx-auto px-6 h-10 flex items-center gap-6 overflow-x-auto no-scrollbar text-xs font-medium text-charcoal-700">
            <button
              type="button"
              onClick={() => navigate({ page: 'catalog' })}
              className="font-semibold text-forest-900 hover:text-harvest-600 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('allProducts')}
            </button>
            {activeCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => navigate({ page: 'catalog', categoryId: cat.id })}
                className={`whitespace-nowrap shrink-0 hover:text-forest-900 transition-colors cursor-pointer ${
                  route.page === 'catalog' && route.categoryId === cat.id
                    ? 'text-forest-900 font-semibold underline underline-offset-4 decoration-leaf-500'
                    : ''
                }`}
              >
                {cat.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => navigate({ page: 'register', roleType: 'farmer' })}
              className="ml-auto text-harvest-600 font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sell on Uzhavan Harvest
            </button>
          </div>
        </nav>
      )}

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-border-hairline bg-white text-charcoal-900 px-4 py-4 space-y-4">
          <form
            onSubmit={(e) => {
              submitSearch(e);
              setMobileMenuOpen(false);
            }}
            className="flex gap-2"
          >
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="flex-1 px-3 py-2 rounded-lg border border-border-hairline text-sm bg-earth-50"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer"
            >
              Go
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                navigate({ page: 'home' });
              }}
              className="px-3 py-1.5 rounded-lg bg-mint-100 text-forest-900 text-xs font-semibold cursor-pointer"
            >
              {t('home')}
            </button>
            {route.page !== 'home' && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleSafeBack();
                }}
                className="px-3 py-1.5 rounded-lg bg-earth-100 text-charcoal-900 text-xs font-medium cursor-pointer"
              >
                {t('back')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                navigate({ page: 'catalog' });
              }}
              className="px-3 py-1.5 rounded-lg bg-mint-100 text-forest-900 text-xs font-semibold cursor-pointer"
            >
              {t('allProducts')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setAssistantOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-earth-100 text-charcoal-900 text-xs font-medium cursor-pointer"
            >
              Shopping Assistant
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                navigate({ page: 'register', roleType: 'farmer' });
              }}
              className="px-3 py-1.5 rounded-lg bg-harvest-50 text-harvest-600 text-xs font-semibold cursor-pointer"
            >
              Sell as Farmer
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-border-hairline">
            {categories
              .filter((c) => c.active)
              .map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate({ page: 'catalog', categoryId: cat.id });
                  }}
                  className="text-left text-xs py-1.5 text-charcoal-700 hover:text-forest-900 truncate cursor-pointer"
                >
                  {cat.name}
                </button>
              ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={logoutConfirmOpen}
        title={t('logout')}
        description={t('logoutConfirm')}
        confirmLabel={t('logout')}
        cancelLabel={t('cancel')}
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          void logout().then(() => navigate({ page: 'login' }, true));
        }}
      />
    </header>
  );
}
