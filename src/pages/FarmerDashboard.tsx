import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  Clock,
  Globe,
  IndianRupee,
  Leaf,
  LogOut,
  MapPin,
  Menu,
  Package,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Sprout,
  User,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DashboardSidebar, type SidebarEntry } from '../components/DashboardSidebar';
import { ProductFormSection } from '../components/farmer/ProductFormSection';
import {
  ProductManagementSection,
  type ProductViewFilter,
} from '../components/farmer/ProductManagementSection';
import {
  FARM_TYPES,
  getDistrictsForState,
  INDIAN_STATES,
} from '../constants/indiaLocations';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSidebar } from '../context/SidebarContext';
import { setAppLanguage } from '../i18n';
import {
  fetchFarmerProducts,
  fetchFarmerSellerOrders,
  submitFarmerApplication,
  subscribeFarmerProducts,
  subscribeOwnFarmerProfile,
  subscribeOwnStore,
  updateSellerOrderStatus,
  updateStoreDetails,
} from '../services/marketplaceService';
import type {
  AppRoute,
  FarmerProfile,
  OrderStatus,
  Product,
  SellerOrder,
  Store,
} from '../types';

type FarmerTab = 'add-product' | 'products' | 'stock' | 'price' | 'orders' | 'profile';

interface FarmerDashboardProps {
  initialTab?: string;
  navigate: (next: AppRoute, replace?: boolean) => void;
}

function resolveFarmerTab(raw?: string): FarmerTab {
  if (
    raw === 'products' ||
    raw === 'active-products' ||
    raw === 'out-of-stock'
  ) {
    return 'products';
  }
  if (raw === 'stock') return 'stock';
  if (raw === 'price') return 'price';
  if (raw === 'orders') return 'orders';
  if (raw === 'profile' || raw === 'store') return 'profile';
  return 'add-product';
}

export function FarmerDashboard({ initialTab, navigate }: FarmerDashboardProps) {
  const { firebaseUser, profile, farmerStatus, isAdmin, logout } = useAuth();
  const { categories, refreshCatalog, pushToast } = useMarketplace();

  const [tab, setTab] = useState<FarmerTab>(() => resolveFarmerTab(initialTab));
  const [productViewFilter, setProductViewFilter] = useState<ProductViewFilter>(
    initialTab === 'active-products'
      ? 'active'
      : initialTab === 'out-of-stock'
        ? 'out-of-stock'
        : 'all'
  );
  const { t, i18n } = useTranslation();
  const { handleHeaderToggle, mobileOpen: sidebarMobileOpen, closeMobile, collapsed: sidebarCollapsed } =
    useSidebar();
  const currentLang = i18n.language === 'ta' ? 'ta' : 'en';
  const [highlightProductId, setHighlightProductId] = useState<string | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const [farmerProfile, setFarmerProfile] = useState<FarmerProfile | null>(null);
  const [farmerProfileLoaded, setFarmerProfileLoaded] = useState(false);
  const [farmerProfileError, setFarmerProfileError] = useState('');
  const [profileSubKey, setProfileSubKey] = useState(0);
  const [store, setStore] = useState<Store | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [loading, setLoading] = useState(true);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [lastSavedNotice, setLastSavedNotice] = useState<{
    name: string;
    mode: 'created' | 'updated';
  } | null>(null);

  // Missing-profile Farm Verification recovery form (never pre-fills invented farm details)
  const [verifyFullName, setVerifyFullName] = useState('');
  const [verifyMobile, setVerifyMobile] = useState('');
  const [verifyFarmName, setVerifyFarmName] = useState('');
  const [verifyFarmAddress, setVerifyFarmAddress] = useState('');
  const [verifyState, setVerifyState] = useState('Tamil Nadu');
  const [verifyDistrict, setVerifyDistrict] = useState('Thanjavur');
  const [verifyVillage, setVerifyVillage] = useState('');
  const [verifyPinCode, setVerifyPinCode] = useState('');
  const [verifyFarmType, setVerifyFarmType] = useState(FARM_TYPES[0]);
  const [verifySubmitting, setVerifySubmitting] = useState(false);
  const [verifyError, setVerifyError] = useState('');

  // My Profile / Farm Store Form
  const [storeName, setStoreName] = useState('');
  const [storeOwner, setStoreOwner] = useState('');
  const [storeDesc, setStoreDesc] = useState('');
  const [storeState, setStoreState] = useState('Tamil Nadu');
  const [storeDistrict, setStoreDistrict] = useState('Thanjavur');
  const [storeVillage, setStoreVillage] = useState('');
  const [storeType, setStoreType] = useState(FARM_TYPES[0]);
  const [savingProfile, setSavingProfile] = useState(false);

  // Sync tab when browser Back/Forward updates URL query parameter
  useEffect(() => {
    setTab(resolveFarmerTab(initialTab));
    if (initialTab === 'active-products') setProductViewFilter('active');
    else if (initialTab === 'out-of-stock') setProductViewFilter('out-of-stock');
  }, [initialTab]);

  const switchTab = (next: FarmerTab, filter?: ProductViewFilter) => {
    if (next === 'add-product') {
      setEditingProduct(null);
      setLastSavedNotice(null);
    }
    if (filter) setProductViewFilter(filter);
    setHighlightProductId(null);
    setTab(next);
    closeMobile();
    navigate({ page: 'farmer', tab: next === 'add-product' ? undefined : next });
  };

  const loadData = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const [prods, ords] = await Promise.all([
        fetchFarmerProducts(firebaseUser.uid),
        fetchFarmerSellerOrders(firebaseUser.uid),
      ]);
      setProducts(prods);
      setOrders(ords);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  // Real-time listener for farmer's own products so stock and price changes sync immediately
  useEffect(() => {
    if (!firebaseUser?.uid) return;
    const unsubProducts = subscribeFarmerProducts(
      firebaseUser.uid,
      (list) => {
        setProducts(list);
      },
      (err) => {
        console.warn('Farmer products live sync warning:', err.message);
      }
    );
    return () => {
      unsubProducts();
    };
  }, [firebaseUser?.uid]);

  // Seed only real identity fields into recovery form when available
  useEffect(() => {
    if (profile?.fullName && !verifyFullName) {
      setVerifyFullName(profile.fullName);
    } else if (firebaseUser?.displayName && !verifyFullName) {
      setVerifyFullName(firebaseUser.displayName);
    }
    if (profile?.phone && !verifyMobile) {
      setVerifyMobile(profile.phone);
    } else if (firebaseUser?.phoneNumber && !verifyMobile) {
      setVerifyMobile(firebaseUser.phoneNumber);
    }
  }, [profile?.fullName, profile?.phone, firebaseUser?.displayName, firebaseUser?.phoneNumber, verifyFullName, verifyMobile]);

  // Real-time listeners for farmerProfiles/{uid} and stores/{uid}
  useEffect(() => {
    if (!firebaseUser) return;
    setFarmerProfileError('');
    setFarmerProfileLoaded(false);

    const unsubProfile = subscribeOwnFarmerProfile(
      firebaseUser.uid,
      (fp) => {
        setFarmerProfile(fp);
        setFarmerProfileLoaded(true);
        setFarmerProfileError('');
        if (fp) {
          setStoreName((prev) => prev || fp.farmName || '');
          setStoreOwner((prev) => prev || fp.fullName || '');
          setStoreState((prev) => prev || fp.state || 'Tamil Nadu');
          setStoreDistrict(
            (prev) => prev || fp.district || getDistrictsForState(fp.state || 'Tamil Nadu')[0] || ''
          );
          setStoreVillage((prev) => prev || fp.village || '');
          setStoreType((prev) => prev || fp.farmType || FARM_TYPES[0]);
        }
      },
      (err) => {
        setFarmerProfileError(err.message || 'Unable to load your farmer verification status.');
        setFarmerProfileLoaded(true);
      }
    );

    const unsubStore = subscribeOwnStore(
      firebaseUser.uid,
      (st) => {
        setStore(st);
        if (st) {
          setStoreName(st.storeName);
          setStoreOwner(st.ownerName);
          setStoreDesc(st.description || '');
          setStoreState(st.state);
          setStoreDistrict(st.district);
          setStoreVillage(st.village || '');
          setStoreType(st.farmType);
        }
      },
      () => {
        // Non-blocking until verification record exists
      }
    );

    return () => {
      unsubProfile();
      unsubStore();
    };
  }, [firebaseUser, profileSubKey]);

  const nonArchivedProducts = useMemo(
    () => products.filter((p) => p.status !== 'archived'),
    [products]
  );

  if (!firebaseUser) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#DCEED8]/45 px-4">
        <div className="max-w-md w-full bg-white border border-[#174D32]/15 rounded-3xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-[#DCEED8] text-[#174D32] flex items-center justify-center mx-auto">
            <Sprout className="w-7 h-7" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[#174D32]">
            Farmer Portal Sign In
          </h1>
          <p className="text-sm text-[#174D32]/75">
            Sign in with your verified farmer account to add products, manage stock and pricing, and view orders.
          </p>
          <button
            type="button"
            onClick={() => navigate({ page: 'login' }, true)}
            className="px-6 py-2.5 rounded-xl bg-[#174D32] hover:bg-[#174D32]/90 text-white text-sm font-semibold cursor-pointer transition-colors"
          >
            Go to Login
          </button>
        </div>
      </main>
    );
  }

  const hasMissingVerificationProfile =
    !isAdmin && farmerProfileLoaded && !farmerProfileError && farmerProfile === null;
  const effectiveStatus = farmerProfile?.verificationStatus || farmerStatus || null;
  const isAccountSuspended =
    !isAdmin && (profile?.status === 'suspended' || effectiveStatus === 'suspended');
  const isApproved = isAdmin || effectiveStatus === 'approved';
  const isPendingApproval = !isAdmin && !hasMissingVerificationProfile && effectiveStatus === 'pending';
  const isRejected = !isAdmin && !hasMissingVerificationProfile && effectiveStatus === 'rejected';

  if (!loading && isAccountSuspended) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#F4E9D2]/50 px-4">
        <div className="max-w-xl w-full bg-white border border-red-200 rounded-3xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-full bg-red-50 text-red-700 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-red-700">
              Account Status: Suspended
            </p>
            <h1 className="font-display text-2xl font-bold text-[#174D32]">
              Your account has been suspended
            </h1>
            <p className="text-sm text-[#174D32]/75 leading-relaxed">
              An administrator has suspended this farmer account. Access to the Farmer Dashboard is paused until reactivated.
            </p>
          </div>
          {farmerProfile?.adminNote && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 text-left">
              <span className="font-semibold">Admin note:</span> {farmerProfile.adminNote}
            </div>
          )}
          <div className="pt-2 flex justify-center">
            <button
              type="button"
              onClick={() => {
                void logout().then(() => navigate({ page: 'login' }, true));
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#174D32] hover:bg-[#174D32]/90 text-white text-sm font-semibold cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </div>
        </div>
      </main>
    );
  }

  const farmerDisplayName =
    farmerProfile?.fullName || profile?.fullName || firebaseUser.displayName || 'Farmer Partner';
  const farmDisplayName =
    store?.storeName || farmerProfile?.farmName || `${farmerDisplayName}'s Farm`;
  const farmLocationText = [
    farmerProfile?.village || store?.village,
    farmerProfile?.district || store?.district,
    farmerProfile?.state || store?.state,
  ]
    .filter(Boolean)
    .join(', ');
  const farmerInitials = farmerDisplayName
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleEditProduct = (p: Product) => {
    if (p.sellerId !== firebaseUser.uid && !isAdmin) {
      pushToast('You can only edit your own products.', 'error');
      return;
    }
    setEditingProduct(p);
    setLastSavedNotice(null);
    setTab('add-product');
    closeMobile();
    navigate({ page: 'farmer' });
  };

  const handleProductSaved = async (
    _productId: string,
    mode: 'created' | 'updated',
    productName: string
  ) => {
    setEditingProduct(null);
    setLastSavedNotice({ name: productName, mode });
    pushToast(
      mode === 'created'
        ? `"${productName}" published successfully.`
        : `"${productName}" updated successfully.`,
      'success'
    );
    await Promise.all([loadData(), refreshCatalog()]);
    setProductViewFilter('all');
    setTab('products');
    navigate({ page: 'farmer', tab: 'products' });
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!isApproved) {
      pushToast(
        `Your farmer verification is ${effectiveStatus || 'incomplete'}. Profile updates are enabled once approved.`,
        'error'
      );
      return;
    }
    setSavingProfile(true);
    try {
      await updateStoreDetails(firebaseUser.uid, {
        storeName,
        ownerName: storeOwner,
        description: storeDesc,
        state: storeState,
        district: storeDistrict,
        village: storeVillage,
        farmType: storeType,
      });
      await loadData();
      void refreshCatalog();
      pushToast('Farm profile updated successfully.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSubmitMissingVerification = async (e: FormEvent) => {
    e.preventDefault();
    setVerifyError('');
    const cleanName = verifyFullName.trim();
    const cleanMobile = verifyMobile.trim();
    const cleanFarmName = verifyFarmName.trim();
    const cleanAddress = verifyFarmAddress.trim();
    const cleanVillage = verifyVillage.trim();
    const cleanPin = verifyPinCode.replace(/\D/g, '').slice(0, 6);

    if (cleanName.length < 2) {
      setVerifyError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (cleanMobile.length < 7) {
      setVerifyError('Please enter a valid mobile number (at least 7 digits).');
      return;
    }
    if (cleanFarmName.length < 2) {
      setVerifyError('Please enter your Farm / Store Name.');
      return;
    }
    if (cleanAddress.length < 4) {
      setVerifyError('Please enter your full Farm Address (at least 4 characters).');
      return;
    }
    if (cleanVillage.length < 1) {
      setVerifyError('Please enter your Village / Town.');
      return;
    }
    if (!/^\d{6}$/.test(cleanPin)) {
      setVerifyError('Please enter a valid 6-digit Indian PIN code.');
      return;
    }

    setVerifySubmitting(true);
    try {
      await submitFarmerApplication(
        firebaseUser.uid,
        (firebaseUser.email || profile?.email || '').trim().toLowerCase(),
        {
          fullName: cleanName,
          mobile: cleanMobile,
          farmName: cleanFarmName,
          farmAddress: cleanAddress,
          state: verifyState,
          district: verifyDistrict,
          village: cleanVillage,
          pinCode: cleanPin,
          farmType: verifyFarmType,
        }
      );
      pushToast('Farm verification submitted! It is now visible to Admin in real time.', 'success');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not submit farm verification details. Please check your connection and try again.';
      setVerifyError(msg);
      pushToast('Verification submission failed.', 'error');
    } finally {
      setVerifySubmitting(false);
    }
  };

  const handleOrderStatus = async (so: SellerOrder, status: OrderStatus) => {
    if (!isApproved) {
      pushToast(
        `Your farmer verification is ${effectiveStatus || 'incomplete'}. Order updates require admin approval.`,
        'error'
      );
      return;
    }
    try {
      await updateSellerOrderStatus(so.id, status);
      await loadData();
      pushToast(`Order ${so.sellerOrderNumber} marked ${status}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  // EXACTLY the requested farmer navigation items
  const navItems: SidebarEntry[] = [
    { id: 'add-product', label: t('addProduct'), Icon: Plus },
    { id: 'products', label: t('myProducts'), badge: nonArchivedProducts.length, Icon: Boxes },
    { id: 'stock', label: t('manageStock'), Icon: Package },
    { id: 'price', label: t('managePrice'), Icon: IndianRupee },
    { id: 'orders', label: t('viewOrders'), badge: orders.length, Icon: ShoppingBag },
    { id: 'profile', label: t('myProfile'), Icon: User },
  ];

  const activeTitle =
    tab === 'add-product'
      ? editingProduct
        ? t('editProduct')
        : t('addProduct')
      : navItems.find((i) => i.id === tab)?.label || t('farmerDashboard');

  return (
    <div className="min-h-screen flex bg-[#DCEED8]/35 text-[#174D32] overflow-x-clip">
      <DashboardSidebar
        ariaLabel={t('farmerNavigation')}
        title="AgriMart"
        subtitle={t('farmerPortal')}
        items={navItems}
        activeId={tab}
        onSelect={(nextId) => {
          const typed = nextId as FarmerTab;
          switchTab(typed, typed === 'products' ? 'all' : undefined);
        }}
        variant="portal"
        headerSlot={(isCollapsedMode, isMobileDrawer) => (
          <div className="space-y-3">
            <div
              className={`flex items-center gap-2 ${
                isCollapsedMode ? 'justify-center' : 'justify-between'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-leaf-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Leaf className="w-5 h-5" />
                </div>
                {!isCollapsedMode && (
                  <div className="min-w-0">
                    <p className="font-display text-base font-bold leading-none text-white">
                      AgriMart
                    </p>
                    <p className="text-[11px] text-mint-100/80 mt-0.5 truncate">
                      {t('farmerPortal')}
                    </p>
                  </div>
                )}
              </div>
              {isMobileDrawer && (
                <button
                  type="button"
                  onClick={closeMobile}
                  aria-label={t('closeMenu')}
                  className="p-1.5 rounded-xl bg-white/10 text-white hover:bg-white/20 cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {isCollapsedMode ? (
              <div
                title={`${farmerDisplayName} · ${farmDisplayName}`}
                className="w-10 h-10 mx-auto rounded-xl bg-earth-100 text-forest-900 font-display font-bold text-xs flex items-center justify-center shadow-sm"
              >
                {farmerInitials || 'FM'}
              </div>
            ) : (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/10 border border-white/10">
                <div className="w-10 h-10 rounded-xl bg-earth-100 text-forest-900 font-display font-bold text-sm flex items-center justify-center shrink-0">
                  {farmerInitials || 'FM'}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-white truncate">{farmerDisplayName}</p>
                  <p className="text-[11px] text-mint-100/80 truncate">{farmDisplayName}</p>
                </div>
              </div>
            )}
          </div>
        )}
        footerSlot={(isCollapsedMode) => (
          <button
            type="button"
            onClick={() => setLogoutConfirmOpen(true)}
            aria-label={t('logout')}
            title={isCollapsedMode ? t('logout') : undefined}
            className={`w-full h-11 rounded-xl flex items-center text-sm font-semibold text-white/85 hover:text-white hover:bg-white/10 transition-all duration-200 cursor-pointer ${
              isCollapsedMode ? 'justify-center px-0' : 'gap-3 px-3'
            }`}
          >
            <LogOut className="w-[18px] h-[18px] text-leaf-400 shrink-0" />
            {!isCollapsedMode && <span className="truncate">{t('logout')}</span>}
          </button>
        )}
      />

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col transition-all duration-300">
        {/* Minimal Dedicated Farmer Header with universal hamburger toggle & language switcher */}
        <header className="sticky top-0 z-30 bg-white border-b border-forest-900/15 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleHeaderToggle}
              aria-label={sidebarMobileOpen ? t('closeMenu') : t('openMenu')}
              title={sidebarCollapsed ? t('expandSidebar') : t('collapseSidebar')}
              className="btn-press w-10 h-10 rounded-xl bg-mint-100/80 text-forest-900 hover:bg-mint-100 flex items-center justify-center cursor-pointer shrink-0 transition-all duration-200"
            >
              {sidebarMobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-forest-900 truncate leading-tight">
                {activeTitle}
              </h1>
              {farmLocationText && (
                <p className="hidden sm:flex items-center gap-1 text-[11px] text-forest-900/65 truncate">
                  <MapPin className="w-3 h-3 text-leaf-500 shrink-0" />
                  <span>{farmDisplayName} · {farmLocationText}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAppLanguage(currentLang === 'en' ? 'ta' : 'en')}
              title="Switch Language / மொழி மாற்றுக"
              aria-label="Toggle language"
              className="btn-press inline-flex items-center gap-1 h-9 px-2.5 rounded-xl border border-forest-900/15 bg-earth-50 hover:bg-mint-100/60 text-xs font-semibold text-forest-900 cursor-pointer whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-leaf-600" />
              <span>{currentLang === 'en' ? 'தமிழ்' : 'EN'}</span>
            </button>
            {!isAdmin && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border ${
                  isApproved
                    ? 'bg-[#DCEED8]/70 border-[#78A85A]/40 text-[#174D32]'
                    : isRejected || farmerProfileError
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-[#F4E9D2] border-amber-300 text-[#7a4f01]'
                }`}
              >
                {isApproved ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#78A85A]" />
                ) : isRejected ? (
                  <AlertCircle className="w-3.5 h-3.5 text-red-700" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-amber-700" />
                )}
                <span className="hidden sm:inline">
                  {isApproved
                    ? 'Approved Farmer'
                    : hasMissingVerificationProfile
                      ? 'Verification Required'
                      : farmerProfileError
                        ? 'Status Error'
                        : isPendingApproval
                          ? 'Pending Approval'
                          : isRejected
                            ? 'Rejected'
                            : 'Checking Status'}
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setLogoutConfirmOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#174D32]/20 bg-white hover:bg-[#F4E9D2]/60 text-xs font-semibold text-[#174D32] cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t('logout')}
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto space-y-6">
          {/* Explicit Firestore Read Error Banner */}
          {!isAdmin && farmerProfileError && (
            <div className="p-4 rounded-2xl border border-red-200 bg-red-50 text-red-900 text-xs sm:text-sm space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">Unable to verify your farmer profile status</p>
                  <p className="text-xs break-all">
                    Could not read your <code>farmerProfiles</code> record from Firestore: {farmerProfileError}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileSubKey((k) => k + 1)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Status Check
              </button>
            </div>
          )}

          {/* Missing Farmer Verification Profile Recovery Flow (No duplicate accounts, no invented farm data) */}
          {hasMissingVerificationProfile && (
            <form
              onSubmit={(e) => void handleSubmitMissingVerification(e)}
              className="p-5 sm:p-6 rounded-2xl border border-amber-300 bg-[#F4E9D2]/75 text-[#174D32] space-y-4 shadow-sm"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-display text-base font-bold text-[#174D32]">
                    Complete Farm Verification to Appear in Admin Review
                  </p>
                  <p className="text-xs text-[#5f3d00] leading-relaxed">
                    Your account status is <strong>{profile?.status === 'suspended' ? 'Suspended' : 'Active'}</strong>, but your farm verification record is missing from Firestore — so it does not yet appear in the Admin Farmer Verification list. Enter your real farm details below to submit your application under your existing account ({firebaseUser.email}).
                  </p>
                </div>
              </div>

              {verifyError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                  {verifyError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <input
                  required
                  value={verifyFullName}
                  onChange={(e) => setVerifyFullName(e.target.value)}
                  placeholder="Farmer Full Name"
                  className="px-3.5 py-2.5 rounded-xl border border-[#174D32]/20 bg-white text-sm text-[#174D32]"
                />
                <input
                  required
                  value={verifyMobile}
                  onChange={(e) => setVerifyMobile(e.target.value)}
                  placeholder="Mobile Number"
                  className="px-3.5 py-2.5 rounded-xl border border-[#174D32]/20 bg-white text-sm text-[#174D32]"
                />
                <input
                  required
                  value={verifyFarmName}
                  onChange={(e) => setVerifyFarmName(e.target.value)}
                  placeholder="Farm / Store Name"
                  className="px-3.5 py-2.5 rounded-xl border border-[#174D32]/20 bg-white text-sm text-[#174D32]"
                />
                <input
                  required
                  value={verifyFarmAddress}
                  onChange={(e) => setVerifyFarmAddress(e.target.value)}
                  placeholder="Full Farm Address"
                  className="px-3.5 py-2.5 rounded-xl border border-[#174D32]/20 bg-white text-sm text-[#174D32] sm:col-span-2"
                />
                <select
                  value={verifyFarmType}
                  onChange={(e) => setVerifyFarmType(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl border border-[#174D32]/20 bg-white text-sm text-[#174D32]"
                >
                  {FARM_TYPES.map((ft) => (
                    <option key={ft} value={ft}>
                      {ft}
                    </option>
                  ))}
                </select>
                <select
                  value={verifyState}
                  onChange={(e) => {
                    const next = e.target.value;
                    setVerifyState(next);
                    setVerifyDistrict(getDistrictsForState(next)[0] || '');
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-[#174D32]/20 bg-white text-sm text-[#174D32]"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <select
                  value={verifyDistrict}
                  onChange={(e) => setVerifyDistrict(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl border border-[#174D32]/20 bg-white text-sm text-[#174D32]"
                >
                  {getDistrictsForState(verifyState).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    value={verifyVillage}
                    onChange={(e) => setVerifyVillage(e.target.value)}
                    placeholder="Village / Town"
                    className="px-3 py-2.5 rounded-xl border border-[#174D32]/20 bg-white text-sm text-[#174D32]"
                  />
                  <input
                    required
                    maxLength={6}
                    value={verifyPinCode}
                    onChange={(e) => setVerifyPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="PIN Code"
                    className="px-3 py-2.5 rounded-xl border border-[#174D32]/20 bg-white text-sm text-[#174D32] tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-[11px] text-[#5f3d00]">
                  Submitting creates your official <code>farmerProfiles</code> &amp; pending store records linked to UID <span className="font-mono">{firebaseUser.uid.slice(0, 10)}…</span>.
                </span>
                <button
                  type="submit"
                  disabled={verifySubmitting}
                  className="px-5 py-2.5 rounded-xl bg-[#174D32] hover:bg-[#174D32]/90 text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {verifySubmitting ? 'Submitting...' : 'Submit Farm Verification'}
                </button>
              </div>
            </form>
          )}

          {/* Account Verification Status Notice (only when farmerProfile exists) */}
          {!isApproved && !isAdmin && !hasMissingVerificationProfile && !farmerProfileError && farmerProfile && (
            <div
              className={`p-4 rounded-2xl border text-xs sm:text-sm ${
                isRejected
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-[#F4E9D2] border-amber-300 text-[#5f3d00]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {isRejected ? (
                  <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                ) : (
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <p className="font-semibold">
                    {isRejected
                      ? 'Verification Rejected'
                      : 'Pending Admin Approval'}
                  </p>
                  <p className="text-xs">
                    {isRejected
                      ? 'Your farmer verification was rejected. Review the admin note below.'
                      : 'Your farm verification application is submitted and awaiting admin review. Status updates here automatically in real time once reviewed.'}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-0.5 text-[11px] font-semibold">
                    <span className="px-2 py-0.5 rounded bg-white/80 border border-current/20">
                      Account Status: {profile?.status === 'suspended' ? 'Suspended' : 'Active'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white/80 border border-current/20">
                      Verification Status: {isRejected ? 'Rejected' : 'Pending'}
                    </span>
                  </div>
                  {farmerProfile?.adminNote && (
                    <p className="text-xs pt-0.5 font-medium">Admin note: {farmerProfile.adminNote}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Smooth Animated Content Transitions */}
          <AnimatePresence mode="wait">
            <motion.div
              key={`${tab}-${editingProduct?.id || 'new'}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-5"
            >
              {/* DEFAULT VIEW: ADD / EDIT PRODUCT */}
              {tab === 'add-product' && (
                <ProductFormSection
                  key={editingProduct?.id || 'new'}
                  sellerId={firebaseUser.uid}
                  store={store}
                  farmerProfile={farmerProfile}
                  fallbackFarmerName={
                    profile?.fullName || firebaseUser.displayName || 'Local Farmer'
                  }
                  categories={categories}
                  editingProduct={editingProduct}
                  onCancelEdit={() => {
                    setEditingProduct(null);
                    switchTab('products', 'all');
                  }}
                  onSaved={(id, mode, productName) => {
                    void handleProductSaved(id, mode, productName);
                  }}
                  onNotify={pushToast}
                />
              )}

              {/* MY PRODUCTS */}
              {tab === 'products' && (
                <div className="space-y-4">
                  {lastSavedNotice && (
                    <div className="p-4 rounded-2xl bg-[#DCEED8] border border-[#78A85A]/50 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 text-sm font-semibold text-[#174D32]">
                        <CheckCircle2 className="w-5 h-5 text-[#174D32] shrink-0" />
                        <span>
                          &ldquo;{lastSavedNotice.name}&rdquo;{' '}
                          {lastSavedNotice.mode === 'created'
                            ? 'published successfully.'
                            : 'updated successfully.'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => switchTab('add-product')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#174D32] hover:bg-[#174D32]/90 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Another Product
                      </button>
                    </div>
                  )}

                  <ProductManagementSection
                    mode="products"
                    products={products}
                    loading={loading}
                    viewFilter={productViewFilter}
                    onChangeViewFilter={setProductViewFilter}
                    onAddNew={() => switchTab('add-product')}
                    onEdit={handleEditProduct}
                    onJumpToStock={(id) => {
                      setHighlightProductId(id);
                      setTab('stock');
                      navigate({ page: 'farmer', tab: 'stock' });
                    }}
                    onJumpToPrice={(id) => {
                      setHighlightProductId(id);
                      setTab('price');
                      navigate({ page: 'farmer', tab: 'price' });
                    }}
                    onRefresh={async () => {
                      await Promise.all([loadData(), refreshCatalog()]);
                    }}
                    onNotify={pushToast}
                  />
                </div>
              )}

              {/* MANAGE STOCK */}
              {tab === 'stock' && (
                <ProductManagementSection
                  mode="stock"
                  products={products}
                  loading={loading}
                  viewFilter="all"
                  onChangeViewFilter={setProductViewFilter}
                  onAddNew={() => switchTab('add-product')}
                  onEdit={handleEditProduct}
                  onRefresh={async () => {
                    await Promise.all([loadData(), refreshCatalog()]);
                  }}
                  onNotify={pushToast}
                  highlightProductId={highlightProductId}
                />
              )}

              {/* MANAGE PRICE */}
              {tab === 'price' && (
                <ProductManagementSection
                  mode="price"
                  products={products}
                  loading={loading}
                  viewFilter="all"
                  onChangeViewFilter={setProductViewFilter}
                  onAddNew={() => switchTab('add-product')}
                  onEdit={handleEditProduct}
                  onRefresh={async () => {
                    await Promise.all([loadData(), refreshCatalog()]);
                  }}
                  onNotify={pushToast}
                  highlightProductId={highlightProductId}
                />
              )}

              {/* VIEW ORDERS (FARMER'S OWN SELLER ORDERS ONLY) */}
              {tab === 'orders' && (
                <div className="space-y-4">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#174D32]">
                      View Orders
                    </h2>
                    <p className="text-sm text-[#174D32]/70 mt-0.5">
                      Orders containing your farm products. Mark orders ready once packed for pickup.
                    </p>
                  </div>

                  {orders.length === 0 ? (
                    <div className="bg-white border border-[#174D32]/15 rounded-2xl p-12 text-center shadow-sm">
                      <ShoppingBag className="w-10 h-10 mx-auto mb-3 text-[#78A85A]" />
                      <p className="text-sm font-bold text-[#174D32]">No orders yet</p>
                      <p className="text-xs text-[#174D32]/65 mt-1">
                        Customer orders for your listed products will appear here automatically.
                      </p>
                    </div>
                  ) : (
                    orders.map((so) => (
                      <article
                        key={so.id}
                        className="bg-white border border-[#174D32]/15 rounded-2xl p-5 space-y-3 shadow-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#174D32]/10">
                          <div>
                            <p className="font-mono text-sm font-bold text-[#174D32]">
                              {so.sellerOrderNumber}
                            </p>
                            <p className="text-xs text-[#174D32]/65">
                              Customer: {so.customerName} · {so.shippingAddress.city},{' '}
                              {so.shippingAddress.state}
                            </p>
                          </div>
                          <div className="text-right tabular-nums">
                            <p className="font-display text-base font-bold text-[#174D32]">
                              ₹{so.netFarmerAmount.toFixed(2)} net
                            </p>
                            <p className="text-[11px] text-[#174D32]/60">
                              Subtotal ₹{so.subtotal.toFixed(2)} − {so.commissionRate}% fee
                            </p>
                          </div>
                        </div>

                        <ul className="text-xs text-[#174D32] space-y-1.5">
                          {so.items.map((item, idx) => (
                            <li key={idx} className="flex justify-between gap-3">
                              <span className="font-medium">
                                {item.name} × {item.quantity} {item.unit}
                              </span>
                              <span className="tabular-nums font-semibold">
                                ₹{item.lineTotal.toFixed(2)}
                              </span>
                            </li>
                          ))}
                        </ul>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#174D32]/75 bg-[#F4F8F2] border border-[#174D32]/10 rounded-xl px-3 py-2">
                          <span>
                            Tracking:{' '}
                            <strong className="font-mono text-[#174D32]">
                              {so.trackingCode || 'Pending'}
                            </strong>
                          </span>
                          <span>
                            Delivery Partner:{' '}
                            <strong className="text-[#174D32]">
                              {so.deliveryPartnerName
                                ? `${so.deliveryPartnerName}${so.deliveryPartnerPhone ? ` (${so.deliveryPartnerPhone})` : ''}`
                                : 'Awaiting assignment'}
                            </strong>
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#174D32]/10">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#DCEED8] text-[#174D32] text-xs font-bold">
                            Status: {so.status}
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {(['Confirmed', 'Processing', 'Ready for Pickup'] as OrderStatus[]).map(
                              (st) => (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={
                                    !isApproved ||
                                    so.status === st ||
                                    so.status === 'Cancelled' ||
                                    so.status === 'Refunded'
                                  }
                                  onClick={() => void handleOrderStatus(so, st)}
                                  className="px-3.5 py-1.5 rounded-xl bg-[#174D32] hover:bg-[#174D32]/90 text-white text-xs font-semibold disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                                >
                                  {st}
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      </article>
                    ))
                  )}
                </div>
              )}

              {/* MY PROFILE */}
              {tab === 'profile' && (
                <form
                  onSubmit={(e) => void handleSaveProfile(e)}
                  className="bg-white border border-[#174D32]/15 rounded-2xl p-6 space-y-5 max-w-2xl shadow-sm"
                >
                  <div className="flex items-center gap-3 pb-4 border-b border-[#174D32]/10">
                    <div className="w-12 h-12 rounded-2xl bg-[#F4E9D2] text-[#174D32] font-display font-bold text-base flex items-center justify-center shrink-0">
                      {farmerInitials || 'FM'}
                    </div>
                    <div>
                      <h2 className="font-display text-xl font-bold text-[#174D32]">My Profile</h2>
                      <p className="text-xs text-[#174D32]/65">
                        {firebaseUser.email || 'Registered farmer account'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-[#174D32]">Farm / Store Name</span>
                      <input
                        required
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        placeholder="Enter farm name"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#174D32]/20 text-sm text-[#174D32] bg-white focus:outline-none focus:border-[#174D32]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-[#174D32]">Farmer Name</span>
                      <input
                        required
                        value={storeOwner}
                        onChange={(e) => setStoreOwner(e.target.value)}
                        placeholder="Enter full name"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#174D32]/20 text-sm text-[#174D32] bg-white focus:outline-none focus:border-[#174D32]"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-[#174D32]">Farm Description</span>
                    <textarea
                      rows={3}
                      value={storeDesc}
                      onChange={(e) => setStoreDesc(e.target.value)}
                      placeholder="Brief description of your farm and produce..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#174D32]/20 text-sm text-[#174D32] bg-white focus:outline-none focus:border-[#174D32]"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-[#174D32]">Farm Type</span>
                    <select
                      value={storeType}
                      onChange={(e) => setStoreType(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#174D32]/20 text-sm text-[#174D32] bg-white focus:outline-none focus:border-[#174D32] cursor-pointer"
                    >
                      {FARM_TYPES.map((ft) => (
                        <option key={ft} value={ft}>
                          {ft}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-[#174D32]">State</span>
                      <select
                        value={storeState}
                        onChange={(e) => {
                          setStoreState(e.target.value);
                          setStoreDistrict(getDistrictsForState(e.target.value)[0] || '');
                        }}
                        className="w-full px-3 py-2.5 rounded-xl border border-[#174D32]/20 text-sm text-[#174D32] bg-white focus:outline-none focus:border-[#174D32] cursor-pointer"
                      >
                        {INDIAN_STATES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-[#174D32]">District</span>
                      <select
                        value={storeDistrict}
                        onChange={(e) => setStoreDistrict(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-[#174D32]/20 text-sm text-[#174D32] bg-white focus:outline-none focus:border-[#174D32] cursor-pointer"
                      >
                        {getDistrictsForState(storeState).map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-[#174D32]">Village</span>
                      <input
                        value={storeVillage}
                        onChange={(e) => setStoreVillage(e.target.value)}
                        placeholder="Village / Town"
                        className="w-full px-3 py-2.5 rounded-xl border border-[#174D32]/20 text-sm text-[#174D32] bg-white focus:outline-none focus:border-[#174D32]"
                      />
                    </label>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={!isApproved || savingProfile}
                      className="px-6 py-2.5 rounded-xl bg-[#174D32] hover:bg-[#174D32]/90 text-white text-sm font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                    >
                      {savingProfile ? 'Saving...' : 'Save Profile'}
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Logout from Farmer Portal?"
        description="Are you sure you want to sign out of your Farmer Dashboard?"
        confirmLabel="Logout"
        cancelLabel="Stay Signed In"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          void logout().then(() => navigate({ page: 'login' }, true));
        }}
      />
    </div>
  );
}
