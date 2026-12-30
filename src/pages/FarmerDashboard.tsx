import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  Clock,
  IndianRupee,
  Leaf,
  LogOut,
  MapPin,
  Menu,
  Package,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Sprout,
  User,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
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
import {
  fetchFarmerProducts,
  fetchFarmerSellerOrders,
  fetchOwnFarmerProfile,
  fetchStoreById,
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
  const [highlightProductId, setHighlightProductId] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const [farmerProfile, setFarmerProfile] = useState<FarmerProfile | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [loading, setLoading] = useState(true);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [lastSavedNotice, setLastSavedNotice] = useState<{
    name: string;
    mode: 'created' | 'updated';
  } | null>(null);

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
    setMobileNavOpen(false);
    navigate({ page: 'farmer', tab: next === 'add-product' ? undefined : next });
  };

  const loadData = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const [fp, st, prods, ords] = await Promise.all([
        fetchOwnFarmerProfile(firebaseUser.uid),
        fetchStoreById(firebaseUser.uid).catch(() => null),
        fetchFarmerProducts(firebaseUser.uid),
        fetchFarmerSellerOrders(firebaseUser.uid),
      ]);
      setFarmerProfile(fp);
      setStore(st);
      setProducts(prods);
      setOrders(ords);
      if (st) {
        setStoreName(st.storeName);
        setStoreOwner(st.ownerName);
        setStoreDesc(st.description || '');
        setStoreState(st.state);
        setStoreDistrict(st.district);
        setStoreVillage(st.village || '');
        setStoreType(st.farmType);
      } else if (fp) {
        setStoreName(fp.farmName || '');
        setStoreOwner(fp.fullName || '');
        setStoreState(fp.state || 'Tamil Nadu');
        setStoreDistrict(fp.district || getDistrictsForState(fp.state || 'Tamil Nadu')[0] || '');
        setStoreVillage(fp.village || '');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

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

  const effectiveStatus = farmerProfile?.verificationStatus || farmerStatus || 'pending';
  const isAccountSuspended =
    !isAdmin && (profile?.status === 'suspended' || effectiveStatus === 'suspended');
  const isApproved = isAdmin || effectiveStatus === 'approved';
  const isPendingApproval = !isAdmin && effectiveStatus === 'pending';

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
    setMobileNavOpen(false);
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
        `Your farmer account is ${effectiveStatus}. Profile updates are enabled once approved.`,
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

  const handleOrderStatus = async (so: SellerOrder, status: OrderStatus) => {
    if (!isApproved) {
      pushToast(
        `Your farmer account is ${effectiveStatus}. Order updates require admin approval.`,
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

  // EXACTLY the 7 requested farmer navigation items
  const navItems: {
    id: FarmerTab;
    label: string;
    count?: number;
    Icon: typeof Plus;
  }[] = [
    { id: 'add-product', label: 'Add Product', Icon: Plus },
    { id: 'products', label: 'My Products', count: nonArchivedProducts.length, Icon: Boxes },
    { id: 'stock', label: 'Manage Stock', Icon: Package },
    { id: 'price', label: 'Manage Price', Icon: IndianRupee },
    { id: 'orders', label: 'View Orders', count: orders.length, Icon: ShoppingBag },
    { id: 'profile', label: 'My Profile', Icon: User },
  ];

  const activeTitle =
    tab === 'add-product'
      ? editingProduct
        ? 'Edit Product'
        : 'Add Product'
      : navItems.find((i) => i.id === tab)?.label || 'Farmer Dashboard';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#174D32] text-white">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-white/10">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#78A85A] text-white flex items-center justify-center shrink-0">
              <Leaf className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display text-base font-bold leading-none">AgriMart</p>
              <p className="text-[11px] text-[#DCEED8]/80 mt-0.5">Farmer Portal</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close menu"
            className="lg:hidden p-1.5 rounded-lg text-white/80 hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 flex items-center gap-3 p-3 rounded-2xl bg-white/10 border border-white/10">
          <div className="w-10 h-10 rounded-xl bg-[#F4E9D2] text-[#174D32] font-display font-bold text-sm flex items-center justify-center shrink-0">
            {farmerInitials || 'FM'}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white truncate">{farmerDisplayName}</p>
            <p className="text-[11px] text-[#DCEED8]/80 truncate">{farmDisplayName}</p>
          </div>
        </div>
      </div>

      {/* Focused Farmer Navigation */}
      <nav aria-label="Farmer Dashboard navigation" className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
        {navItems.map(({ id, label, count, Icon }) => {
          const isSelected = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => switchTab(id, id === 'products' ? 'all' : undefined)}
              className={`w-full flex items-center justify-between gap-2 px-4 py-3 rounded-xl text-sm font-semibold cursor-pointer transition-all ${
                isSelected
                  ? 'bg-[#DCEED8] text-[#174D32] shadow-sm'
                  : 'text-white/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isSelected ? 'text-[#174D32]' : 'text-[#78A85A]'
                  }`}
                />
                <span className="truncate">{label}</span>
              </span>
              {typeof count === 'number' && (
                <span
                  className={`px-2 py-0.5 rounded-lg text-xs font-bold tabular-nums ${
                    isSelected ? 'bg-[#174D32] text-white' : 'bg-white/15 text-white'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Logout Button */}
      <div className="p-3 border-t border-white/10">
        <button
          type="button"
          onClick={() => setLogoutConfirmOpen(true)}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-[#78A85A]" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#DCEED8]/35 text-[#174D32]">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen shadow-lg shadow-[#174D32]/10">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#174D32]/50 backdrop-blur-[2px]"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-72 max-w-[85vw] h-full shadow-2xl z-10"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Minimal Dedicated Farmer Header (NO customer cart, wishlist, search, categories, support) */}
        <header className="sticky top-0 z-30 bg-white border-b border-[#174D32]/15 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open farmer navigation"
              className="lg:hidden p-2 rounded-xl bg-[#DCEED8]/70 text-[#174D32] hover:bg-[#DCEED8] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-[#174D32] truncate leading-tight">
                {activeTitle}
              </h1>
              {farmLocationText && (
                <p className="hidden sm:flex items-center gap-1 text-[11px] text-[#174D32]/65 truncate">
                  <MapPin className="w-3 h-3 text-[#78A85A] shrink-0" />
                  <span>{farmDisplayName} · {farmLocationText}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {!isAdmin && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border ${
                  isApproved
                    ? 'bg-[#DCEED8]/70 border-[#78A85A]/40 text-[#174D32]'
                    : isPendingApproval
                      ? 'bg-[#F4E9D2] border-amber-300 text-[#7a4f01]'
                      : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {isApproved ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#78A85A]" />
                ) : isPendingApproval ? (
                  <Clock className="w-3.5 h-3.5 text-amber-700" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-red-700" />
                )}
                <span className="hidden sm:inline">
                  {isApproved
                    ? 'Approved Farmer'
                    : isPendingApproval
                      ? 'Pending Approval'
                      : 'Rejected'}
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setLogoutConfirmOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#174D32]/20 bg-white hover:bg-[#F4E9D2]/60 text-xs font-semibold text-[#174D32] cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto space-y-6">
          {/* Account Verification Status Notice */}
          {!isApproved && !isAdmin && (
            <div
              className={`p-4 rounded-2xl border text-xs sm:text-sm ${
                effectiveStatus === 'rejected'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-[#F4E9D2] border-amber-300 text-[#5f3d00]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {effectiveStatus === 'rejected' ? (
                  <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                ) : (
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-semibold">
                    {effectiveStatus === 'rejected'
                      ? 'Verification Rejected'
                      : 'Pending Admin Approval'}
                  </p>
                  <p className="text-xs mt-1">
                    {effectiveStatus === 'rejected'
                      ? 'Your farmer verification was rejected. Review the admin note below.'
                      : 'Your farmer account is active (not suspended) and awaiting admin verification. You can prepare and publish your product listings below.'}
                  </p>
                  {farmerProfile?.adminNote && (
                    <p className="text-xs mt-1 font-medium">Admin note: {farmerProfile.adminNote}</p>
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
