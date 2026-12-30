import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Boxes,
  CheckCircle2,
  Clock,
  ExternalLink,
  LayoutDashboard,
  Leaf,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Package,
  PackageCheck,
  PackageX,
  Pencil,
  Phone,
  Plus,
  Send,
  ShieldAlert,
  ShoppingBag,
  Sprout,
  Store as StoreIcon,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import farmerHarvestHero from '../assets/images/farmer_harvest_hero_1798276276004.jpg';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SafeImage } from '../components/SafeImage';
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
  fetchFarmerCommissions,
  fetchFarmerPayouts,
  fetchFarmerProducts,
  fetchFarmerSellerOrders,
  fetchOwnFarmerProfile,
  fetchStoreById,
  fetchUserNotifications,
  markNotificationRead,
  updateSellerOrderStatus,
  updateStoreDetails,
} from '../services/marketplaceService';
import {
  markThreadMessagesRead,
  sendFarmerMessage,
  subscribeUserMessages,
} from '../services/messageService';
import {
  computeDiscountPercent,
  type AppRoute,
  type CommissionRecord,
  type FarmerMessage,
  type FarmerProfile,
  type NotificationItem,
  type OrderStatus,
  type PayoutRecord,
  type Product,
  type SellerOrder,
  type Store,
} from '../types';

interface FarmerDashboardProps {
  initialTab?: string;
  navigate: (next: AppRoute) => void;
}

export function FarmerDashboard({ initialTab = 'add-product', navigate }: FarmerDashboardProps) {
  const { firebaseUser, profile, farmerStatus, isAdmin, logout } = useAuth();
  const { categories, refreshCatalog, pushToast } = useMarketplace();
  const [tab, setTab] = useState(
    initialTab === 'active-products' || initialTab === 'out-of-stock' ? 'products' : initialTab
  );
  const [productViewFilter, setProductViewFilter] = useState<ProductViewFilter>(
    initialTab === 'active-products'
      ? 'active'
      : initialTab === 'out-of-stock'
        ? 'out-of-stock'
        : 'all'
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [farmerProfile, setFarmerProfile] = useState<FarmerProfile | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [commissions, setCommissions] = useState<CommissionRecord[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [messages, setMessages] = useState<FarmerMessage[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [lastSavedBanner, setLastSavedBanner] = useState<{
    productId: string;
    name: string;
    mode: 'created' | 'updated';
  } | null>(null);

  // Store management form
  const [storeName, setStoreName] = useState('');
  const [storeOwner, setStoreOwner] = useState('');
  const [storeDesc, setStoreDesc] = useState('');
  const [storeState, setStoreState] = useState('Tamil Nadu');
  const [storeDistrict, setStoreDistrict] = useState('Thanjavur');
  const [storeVillage, setStoreVillage] = useState('');
  const [storeType, setStoreType] = useState(FARM_TYPES[0]);

  const loadData = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const [fp, st, prods, ords, comms, pays, ntfs] = await Promise.all([
        fetchOwnFarmerProfile(firebaseUser.uid),
        fetchStoreById(firebaseUser.uid).catch(() => null),
        fetchFarmerProducts(firebaseUser.uid),
        fetchFarmerSellerOrders(firebaseUser.uid),
        fetchFarmerCommissions(firebaseUser.uid),
        fetchFarmerPayouts(firebaseUser.uid),
        fetchUserNotifications(firebaseUser.uid),
      ]);
      setFarmerProfile(fp);
      setStore(st);
      setProducts(prods);
      setOrders(ords);
      setCommissions(comms);
      setPayouts(pays);
      setNotifications(ntfs);
      if (st) {
        setStoreName(st.storeName);
        setStoreOwner(st.ownerName);
        setStoreDesc(st.description || '');
        setStoreState(st.state);
        setStoreDistrict(st.district);
        setStoreVillage(st.village || '');
        setStoreType(st.farmType);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    if (!firebaseUser) return;
    const unsubMessages = subscribeUserMessages(firebaseUser.uid, 'farmer', setMessages);
    return () => unsubMessages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  const totalGross = useMemo(() => orders.reduce((s, o) => s + o.subtotal, 0), [orders]);
  const totalCommission = useMemo(() => orders.reduce((s, o) => s + o.commissionAmount, 0), [orders]);
  const totalNet = useMemo(() => orders.reduce((s, o) => s + o.netFarmerAmount, 0), [orders]);

  const nonArchivedProducts = useMemo(
    () => products.filter((p) => p.status !== 'archived'),
    [products]
  );

  const chartData = useMemo(
    () =>
      nonArchivedProducts.slice(0, 8).map((p) => ({
        name: p.name.slice(0, 14),
        sold: p.soldCount || 0,
        stock: p.stock || 0,
      })),
    [nonArchivedProducts]
  );

  const activeProductCount = useMemo(
    () => nonArchivedProducts.filter((p) => p.status === 'active' && p.stock > 0).length,
    [nonArchivedProducts]
  );
  const outOfStockCount = useMemo(
    () => nonArchivedProducts.filter((p) => p.stock <= 0).length,
    [nonArchivedProducts]
  );
  const recentProducts = useMemo(
    () =>
      [...nonArchivedProducts]
        .sort(
          (a, b) =>
            (b.updatedAt?.seconds || b.createdAt?.seconds || 0) -
            (a.updatedAt?.seconds || a.createdAt?.seconds || 0)
        )
        .slice(0, 6),
    [nonArchivedProducts]
  );

  const messageThreads = useMemo(() => {
    const map = new Map<
      string,
      {
        threadId: string;
        customerId: string;
        customerName: string;
        productId?: string;
        productName?: string;
        orderId?: string;
        unread: number;
        items: FarmerMessage[];
        lastSec: number;
      }
    >();
    for (const m of messages) {
      const existing = map.get(m.threadId);
      const sec = m.createdAt?.seconds || 0;
      const isUnread = !m.readByFarmer && m.senderRole === 'customer';
      if (existing) {
        existing.items.push(m);
        if (isUnread) existing.unread += 1;
        if (sec > existing.lastSec) existing.lastSec = sec;
      } else {
        map.set(m.threadId, {
          threadId: m.threadId,
          customerId: m.customerId,
          customerName: m.customerName,
          productId: m.productId,
          productName: m.productName,
          orderId: m.orderId,
          unread: isUnread ? 1 : 0,
          items: [m],
          lastSec: sec,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.lastSec - a.lastSec);
  }, [messages]);

  const unreadMessageCount = useMemo(
    () => messageThreads.reduce((s, th) => s + th.unread, 0),
    [messageThreads]
  );

  const activeThread = useMemo(
    () => messageThreads.find((th) => th.threadId === selectedThreadId) || messageThreads[0] || null,
    [messageThreads, selectedThreadId]
  );

  useEffect(() => {
    if (tab === 'messages' && activeThread && activeThread.unread > 0) {
      void markThreadMessagesRead(activeThread.items, 'farmer');
    }
  }, [tab, activeThread]);

  if (!firebaseUser) {
    return (
      <main className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-fresh-50 text-forest-900 flex items-center justify-center mx-auto">
          <Sprout className="w-7 h-7" />
        </div>
        <h1 className="font-display text-2xl font-bold text-forest-900">
          Welcome to Farmer Dashboard
        </h1>
        <p className="text-sm text-charcoal-500">
          Sign in with your farmer account to add products and manage your harvest listings.
        </p>
        <button
          type="button"
          onClick={() => navigate({ page: 'login' })}
          className="px-6 py-2.5 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold cursor-pointer transition-colors"
        >
          Sign In
        </button>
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
      <main className="max-w-xl mx-auto px-4 py-16">
        <div className="bg-white border border-red-200 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-full bg-red-50 text-red-700 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-red-700">
              Account Status: Suspended
            </p>
            <h1 className="font-display text-2xl font-bold text-charcoal-900">
              Your account has been suspended
            </h1>
            <p className="text-sm text-charcoal-600 leading-relaxed">
              An administrator has temporarily suspended this farmer account. Access to the Farmer Dashboard is paused until an administrator reviews and reactivates your account.
            </p>
          </div>
          {farmerProfile?.adminNote && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 text-left">
              <span className="font-semibold">Admin note:</span> {farmerProfile.adminNote}
            </div>
          )}
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate({ page: 'home' })}
              className="px-5 py-2.5 rounded-xl border border-border-hairline bg-white hover:bg-fresh-50 text-sm font-semibold text-charcoal-900 cursor-pointer"
            >
              Return Home
            </button>
            <button
              type="button"
              onClick={() => {
                void logout().then(() => navigate({ page: 'login' }));
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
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
  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  const handleOpenAddProduct = () => {
    setEditingProduct(null);
    setLastSavedBanner(null);
    setTab('add-product');
    setMobileNavOpen(false);
  };

  const handleOpenProducts = (filter: ProductViewFilter) => {
    setProductViewFilter(filter);
    setTab('products');
    setMobileNavOpen(false);
  };

  const handleEditProduct = (p: Product) => {
    if (p.sellerId !== firebaseUser.uid && !isAdmin) {
      pushToast('You can only edit your own products.', 'error');
      return;
    }
    setEditingProduct(p);
    setLastSavedBanner(null);
    setTab('add-product');
    setMobileNavOpen(false);
  };

  const handleProductSaved = async (
    productId: string,
    mode: 'created' | 'updated',
    productName: string
  ) => {
    setEditingProduct(null);
    setLastSavedBanner({ productId, name: productName, mode });
    pushToast(
      mode === 'created'
        ? `"${productName}" published to the live marketplace.`
        : `"${productName}" updated successfully.`,
      'success'
    );
    await Promise.all([loadData(), refreshCatalog()]);
    setProductViewFilter('all');
    setTab('products');
  };

  const handleSaveStore = async (e: FormEvent) => {
    e.preventDefault();
    if (!isApproved) {
      pushToast(
        `Your farmer account is ${effectiveStatus}. Store editing is enabled once approved.`,
        'error'
      );
      return;
    }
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
      pushToast('Store profile updated.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update store.', 'error');
    }
  };

  const handleOrderStatus = async (so: SellerOrder, status: OrderStatus) => {
    if (!isApproved) {
      pushToast(
        `Your farmer account is ${effectiveStatus}. Seller order actions require approval.`,
        'error'
      );
      return;
    }
    try {
      await updateSellerOrderStatus(so.id, status);
      await loadData();
      pushToast(`Order ${so.sellerOrderNumber} marked ${status}`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const handleSendFarmerReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyDraft.trim() || !firebaseUser) return;
    setSendingReply(true);
    try {
      await sendFarmerMessage({
        threadId: activeThread.threadId,
        customerId: activeThread.customerId,
        customerName: activeThread.customerName,
        farmerId: firebaseUser.uid,
        farmerName: farmDisplayName,
        productId: activeThread.productId,
        productName: activeThread.productName,
        orderId: activeThread.orderId,
        senderId: firebaseUser.uid,
        senderRole: 'farmer',
        text: replyDraft.trim(),
      });
      setReplyDraft('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Reply failed.', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  const primaryNav = [
    { id: 'products', label: 'My Products', count: nonArchivedProducts.length, Icon: Boxes },
    { id: 'active-products', label: 'Active Products', count: activeProductCount, Icon: PackageCheck },
    { id: 'out-of-stock', label: 'Out of Stock', count: outOfStockCount, Icon: PackageX },
  ];

  const secondaryNav = [
    { id: 'orders', label: 'View Orders', count: orders.length, Icon: ShoppingBag },
    { id: 'messages', label: 'Customer Messages', count: unreadMessageCount, Icon: MessageCircle },
    { id: 'store', label: 'Farm Profile', Icon: StoreIcon },
    { id: 'notifications', label: 'Notifications', count: unreadNotifCount, Icon: Bell },
    { id: 'overview', label: 'Summary', Icon: LayoutDashboard },
  ];

  const renderNavButton = ({
    id,
    label,
    count,
    Icon,
  }: {
    id: string;
    label: string;
    count?: number;
    Icon: typeof LayoutDashboard;
  }) => {
    const isSelected =
      id === 'products'
        ? tab === 'products' && productViewFilter === 'all'
        : id === 'active-products'
          ? tab === 'products' && productViewFilter === 'active'
          : id === 'out-of-stock'
            ? tab === 'products' && productViewFilter === 'out-of-stock'
            : tab === id;

    return (
      <button
        key={id}
        type="button"
        onClick={() => {
          if (id === 'products') {
            handleOpenProducts('all');
          } else if (id === 'active-products') {
            handleOpenProducts('active');
          } else if (id === 'out-of-stock') {
            handleOpenProducts('out-of-stock');
          } else {
            setTab(id);
            setMobileNavOpen(false);
          }
        }}
        className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer transition-all duration-200 ${
          isSelected
            ? 'bg-white text-forest-900 font-semibold shadow-sm'
            : 'text-white/85 hover:bg-forest-800/90 hover:text-white hover:translate-x-0.5'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Icon className={`w-4 h-4 shrink-0 ${isSelected ? 'text-leaf-600' : 'text-leaf-400'}`} />
          <span className="truncate">{label}</span>
        </span>
        {typeof count === 'number' && (
          <span
            className={`text-xs font-semibold tabular-nums px-2 py-0.5 rounded-md ${
              isSelected ? 'bg-fresh-50 text-forest-900' : 'bg-white/10 text-white/90'
            }`}
          >
            {count}
          </span>
        )}
      </button>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Farmer Profile Card in Sidebar */}
      <div className="p-4 border-b border-white/10 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-leaf-400 tracking-wide">
            <Leaf className="w-4 h-4" />
            <span>Uzhavan Direct</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1 rounded-lg text-white/80 hover:bg-forest-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-3 p-3 rounded-xl bg-forest-950/60 border border-white/10">
          <div className="w-11 h-11 rounded-xl bg-leaf-500 text-forest-950 font-display font-bold text-sm flex items-center justify-center shrink-0">
            {farmerInitials || 'FM'}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white truncate">{farmerDisplayName}</p>
            <p className="text-xs text-white/70 truncate">{farmDisplayName}</p>
          </div>
        </div>
      </div>

      {/* Primary Add New Product Button */}
      <div className="p-3.5 pb-2">
        <button
          type="button"
          onClick={handleOpenAddProduct}
          className={`w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-display text-sm font-bold transition-all duration-200 cursor-pointer shadow-md hover:shadow-lg hover:-translate-y-0.5 ${
            tab === 'add-product'
              ? 'bg-leaf-400 text-forest-950 ring-2 ring-white/60'
              : 'bg-leaf-500 hover:bg-leaf-400 text-forest-950'
          }`}
        >
          <Plus className="w-5 h-5 stroke-[2.5]" />
          <span>{editingProduct && tab === 'add-product' ? 'Edit Product' : 'Add New Product'}</span>
        </button>
      </div>

      {/* Navigation Sections */}
      <nav aria-label="Farmer dashboard navigation" className="flex-1 px-3 py-2 space-y-5 overflow-y-auto">
        <div className="space-y-1">
          <p className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-white/50 mb-1.5">
            Products
          </p>
          {primaryNav.map(renderNavButton)}
        </div>

        <div className="space-y-1 pt-3 border-t border-white/10">
          <p className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-white/50 mb-1.5">
            Manage Farm
          </p>
          {secondaryNav.map(renderNavButton)}
        </div>
      </nav>

      {/* Bottom Sign Out */}
      <div className="p-3 border-t border-white/10">
        <button
          type="button"
          onClick={() => setLogoutConfirmOpen(true)}
          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium text-white/75 hover:text-white hover:bg-forest-800 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-leaf-400" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-80px)] bg-gradient-to-b from-fresh-50/70 via-white to-fresh-50/40">
      <main className="max-w-[1440px] mx-auto px-4 lg:px-6 py-6 lg:py-8">
        {/* Mobile Top Bar */}
        <div className="lg:hidden flex items-center justify-between gap-3 mb-4 bg-white border border-border-hairline rounded-2xl p-3 shadow-sm">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-forest-900 text-white text-xs font-semibold cursor-pointer"
          >
            <Menu className="w-4 h-4" />
            Menu
          </button>
          <p className="text-xs font-bold text-forest-900 truncate">{farmDisplayName}</p>
          <button
            type="button"
            onClick={handleOpenAddProduct}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-leaf-500 text-forest-950 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            Add
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-forest-950/50 backdrop-blur-[2px]"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative w-72 max-w-[85vw] bg-forest-900 text-white h-full shadow-2xl z-10">
              {sidebarContent}
            </aside>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[272px_1fr] gap-6 lg:gap-8 items-start">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:block bg-forest-900 text-white rounded-3xl shadow-lg shadow-forest-950/10 lg:sticky lg:top-24 overflow-hidden">
            {sidebarContent}
          </aside>

          {/* Main Content Area */}
          <section className="min-w-0 space-y-6">
            {/* Compact Header Row */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-forest-900 tracking-tight">
                  Welcome to Farmer Dashboard
                </h1>
                <p className="text-sm text-charcoal-500 mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="font-semibold text-forest-900">{farmDisplayName}</span>
                  {farmLocationText && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-leaf-600" />
                        {farmLocationText}
                      </span>
                    </>
                  )}
                </p>
              </div>

              {!isAdmin && (
                <div
                  className={`inline-flex items-center gap-2 text-xs font-semibold px-3.5 py-2 rounded-xl border shadow-sm ${
                    isApproved
                      ? 'bg-white border-leaf-500/40 text-forest-900'
                      : isPendingApproval
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {isApproved ? (
                    <CheckCircle2 className="w-4 h-4 text-fresh-600" />
                  ) : isPendingApproval ? (
                    <Clock className="w-4 h-4 text-amber-600" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-red-700" />
                  )}
                  <span>
                    {isApproved
                      ? 'Approved Farmer'
                      : isPendingApproval
                        ? 'Pending Admin Approval'
                        : 'Verification Rejected'}
                  </span>
                </div>
              )}
            </div>

            {/* Verification Status Banner */}
            {!farmerProfile && !isAdmin ? (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="text-xs sm:text-sm text-amber-950">
                    <p className="font-semibold">Pending Admin Approval</p>
                    <p className="text-xs mt-0.5 text-amber-900">
                      Your farmer account is active (not suspended). Complete your farm profile to submit it for admin verification.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'register', roleType: 'farmer' })}
                  className="px-4 py-2 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
                >
                  Complete Farm Profile
                </button>
              </div>
            ) : !isApproved ? (
              <div
                className={`p-4 rounded-2xl border text-xs sm:text-sm ${
                  effectiveStatus === 'rejected'
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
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
                      {effectiveStatus === 'pending'
                        ? 'Pending Admin Approval'
                        : 'Verification Rejected'}
                    </p>
                    <p className="text-xs mt-1">
                      {effectiveStatus === 'pending'
                        ? 'Your farmer account is active and awaiting admin verification — it is not suspended. You can add and manage your product listings while your store awaits admin approval.'
                        : 'Your store verification application was rejected by an administrator. Review the note below or contact AgriMart support.'}
                    </p>
                    {farmerProfile?.adminNote && (
                      <p className="text-xs mt-1.5 font-medium">Admin note: {farmerProfile.adminNote}</p>
                    )}
                  </div>
                </div>
              </div>
            ) : null}

            {/* OVERVIEW TAB — Add Product First */}
            {tab === 'overview' && (
              <div className="space-y-6">
                {/* Large Featured "Add New Product" Hero Card with Editorial Farm Produce Photo */}
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="relative overflow-hidden rounded-3xl bg-forest-950 text-white shadow-xl shadow-forest-950/15 border border-forest-800/60"
                >
                  <img
                    src={farmerHarvestHero}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full object-cover object-right opacity-85"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-r from-forest-950 via-forest-950/90 to-forest-900/40"
                    aria-hidden="true"
                  />

                  <div className="relative z-10 p-6 sm:p-9 lg:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-7">
                    <div className="space-y-3 max-w-xl">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-leaf-400 tracking-wide">
                        <Leaf className="w-4 h-4" />
                        Primary Action · Direct Farm Listing
                      </span>
                      <h2 className="font-display text-2xl sm:text-4xl font-bold leading-tight text-white">
                        Add your fresh harvest and start selling today
                      </h2>
                      <p className="text-sm sm:text-[15px] text-white/85 leading-relaxed">
                        Upload photos, set your selling price and market price, track available quantity, and reach Uzhavan Direct customers directly.
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={handleOpenAddProduct}
                        className="group inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-2xl bg-leaf-500 hover:bg-leaf-400 text-forest-950 font-display text-base font-bold shadow-lg shadow-black/20 transition-all duration-200 hover:-translate-y-0.5 cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-5 h-5 stroke-[2.5] transition-transform duration-200 group-hover:rotate-90" />
                        <span>Add New Product</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenProducts('all')}
                        className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-white/10 hover:bg-white/20 backdrop-blur-sm border border-white/25 text-white text-sm font-semibold transition-all duration-200 cursor-pointer whitespace-nowrap"
                      >
                        <span>View My Products</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </motion.div>

                {/* 3 Simple Product Statistics Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <button
                    type="button"
                    onClick={() => handleOpenProducts('all')}
                    className="group text-left bg-white border border-border-hairline hover:border-forest-900/40 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all duration-200 hover:-translate-y-0.5 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-charcoal-500">Total Products</p>
                        <p className="font-display text-3xl font-bold text-forest-900 mt-1.5 tabular-nums">
                          {products.length}
                        </p>
                        <p className="text-xs text-charcoal-500 mt-1">All listings you added</p>
                      </div>
                      <div className="w-12 h-12 rounded-2xl bg-fresh-50 text-forest-900 flex items-center justify-center transition-transform duration-200 group-hover:scale-110">
                        <Boxes className="w-6 h-6" />
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenProducts('active')}
                    className="group text-left bg-white border border-border-hairline hover:border-leaf-500 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all duration-200 hover:-translate-y-0.5 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-charcoal-500">Active Products</p>
                        <p className="font-display text-3xl font-bold text-fresh-600 mt-1.5 tabular-nums">
                          {activeProductCount}
                        </p>
                        <p className="text-xs text-charcoal-500 mt-1">Live &amp; in stock now</p>
                      </div>
                      <div className="w-12 h-12 rounded-2xl bg-fresh-100 text-fresh-600 flex items-center justify-center transition-transform duration-200 group-hover:scale-110">
                        <PackageCheck className="w-6 h-6" />
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenProducts('out-of-stock')}
                    className="group text-left bg-white border border-border-hairline hover:border-red-300 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all duration-200 hover:-translate-y-0.5 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-charcoal-500">Out of Stock</p>
                        <p className="font-display text-3xl font-bold text-red-700 mt-1.5 tabular-nums">
                          {outOfStockCount}
                        </p>
                        <p className="text-xs text-charcoal-500 mt-1">Needs quantity refill</p>
                      </div>
                      <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center transition-transform duration-200 group-hover:scale-110">
                        <PackageX className="w-6 h-6" />
                      </div>
                    </div>
                  </button>
                </div>

                {/* Farmer Profile Summary Card */}
                <div className="bg-white border border-border-hairline rounded-2xl p-5 sm:p-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-forest-900 to-leaf-600 text-white font-display font-bold text-lg flex items-center justify-center shrink-0 shadow-sm">
                        {farmerInitials || 'FM'}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <p className="font-display text-lg font-bold text-forest-900 truncate">
                          {farmerDisplayName}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-charcoal-500">
                          <span className="inline-flex items-center gap-1.5">
                            <StoreIcon className="w-3.5 h-3.5 text-leaf-600" />
                            {store?.farmType || farmerProfile?.farmType || 'Direct Farm Seller'}
                          </span>
                          {(farmerProfile?.mobile || profile?.phone) && (
                            <span className="inline-flex items-center gap-1.5 tabular-nums">
                              <Phone className="w-3.5 h-3.5 text-leaf-600" />
                              {farmerProfile?.mobile || profile?.phone}
                            </span>
                          )}
                          {(farmerProfile?.email || profile?.email || firebaseUser.email) && (
                            <span className="inline-flex items-center gap-1.5">
                              <Mail className="w-3.5 h-3.5 text-leaf-600" />
                              {farmerProfile?.email || profile?.email || firebaseUser.email}
                            </span>
                          )}
                          {farmLocationText && (
                            <span className="inline-flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-leaf-600" />
                              {farmLocationText}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('store')}
                      className="px-4 py-2 rounded-xl border border-border-hairline bg-white hover:bg-fresh-50 hover:border-leaf-500 text-xs font-semibold text-forest-900 transition-colors cursor-pointer"
                    >
                      Edit Farm Profile
                    </button>
                  </div>
                </div>

                {/* My Products Preview Grid */}
                <div className="bg-white border border-border-hairline rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-bold text-forest-900">
                        My Products
                      </h2>
                      <p className="text-xs text-charcoal-500 mt-0.5">
                        Products you have listed on Uzhavan Direct (only your own listings appear here).
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {products.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleOpenProducts('all')}
                          className="px-3.5 py-2 rounded-xl border border-border-hairline hover:bg-fresh-50 text-xs font-semibold text-forest-900 cursor-pointer transition-colors"
                        >
                          Manage All ({products.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleOpenAddProduct}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add New Product
                      </button>
                    </div>
                  </div>

                  {loading ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                      {[1, 2, 3].map((i) => (
                        <div key={i} className="h-56 rounded-2xl bg-fresh-50 animate-pulse" />
                      ))}
                    </div>
                  ) : recentProducts.length === 0 ? (
                    <div className="py-12 px-6 rounded-2xl border-2 border-dashed border-leaf-500/35 bg-fresh-50/50 text-center space-y-4">
                      <div className="w-14 h-14 rounded-2xl bg-white text-forest-900 border border-border-hairline flex items-center justify-center mx-auto shadow-sm">
                        <Sprout className="w-7 h-7 text-leaf-600" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="font-display text-lg font-bold text-forest-900">
                          No products listed yet
                        </h3>
                        <p className="text-sm text-charcoal-500 max-w-md mx-auto">
                          Add your first vegetable, fruit, grain, spice, or dairy product to start receiving customer orders directly.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenAddProduct}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold shadow-sm hover:-translate-y-0.5 transition-all cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Add Your First Product
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                      {recentProducts.map((p) => {
                        const isOut = p.stock <= 0;
                        const discountPct =
                          p.discountPercent ?? computeDiscountPercent(p.price, p.mrp);
                        return (
                          <article
                            key={p.id}
                            className="group bg-white border border-border-hairline hover:border-leaf-500 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all duration-200 hover:-translate-y-0.5 flex flex-col"
                          >
                            <div className="relative aspect-[16/10] bg-fresh-50 overflow-hidden">
                              <SafeImage
                                src={p.images[0]}
                                alt={p.name}
                                fallbackLabel={p.categoryName}
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                              <span
                                className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold shadow-sm ${
                                  isOut
                                    ? 'bg-red-700 text-white'
                                    : p.status === 'active'
                                      ? 'bg-forest-900 text-white'
                                      : 'bg-white text-charcoal-700 border border-border-hairline'
                                }`}
                              >
                                {isOut ? 'Out of Stock' : p.status === 'active' ? 'Active' : p.status}
                              </span>
                              {discountPct > 0 && (
                                <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-lg bg-leaf-500 text-forest-950 text-[11px] font-bold tabular-nums shadow-sm">
                                  {discountPct}% off
                                </span>
                              )}
                            </div>

                            <div className="p-4 flex flex-col flex-1 gap-2">
                              <div className="flex items-center gap-1.5 text-[11px] text-charcoal-500 truncate">
                                <span className="font-medium text-fresh-600">{p.categoryName}</span>
                                <span aria-hidden="true">·</span>
                                <span>{p.farmingMethod || (p.organic ? 'Organic' : 'Natural')}</span>
                              </div>
                              <h3 className="font-display text-[15px] font-bold text-forest-900 line-clamp-1">
                                {p.name}
                              </h3>
                              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                                <div className="flex items-baseline gap-1.5">
                                  <span className="font-display text-lg font-bold text-forest-900">
                                    ₹{p.price}
                                  </span>
                                  <span className="text-xs text-charcoal-500">/ {p.unit}</span>
                                  {p.mrp && p.mrp > p.price && (
                                    <span className="text-xs text-charcoal-500 line-through">
                                      ₹{p.mrp}
                                    </span>
                                  )}
                                </div>
                                <span
                                  className={`text-xs font-semibold ${
                                    isOut ? 'text-red-700' : 'text-fresh-600'
                                  }`}
                                >
                                  {isOut ? '0 left' : `${p.stock} ${p.unit}`}
                                </span>
                              </div>

                              <div className="pt-3 mt-auto border-t border-border-hairline flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleEditProduct(p)}
                                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-fresh-50 hover:bg-fresh-100 text-forest-900 text-xs font-semibold transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => navigate({ page: 'product', productId: p.id })}
                                  className="p-2 rounded-xl border border-border-hairline hover:border-forest-900 text-charcoal-700 hover:text-forest-900 transition-colors cursor-pointer"
                                  title="View in Marketplace"
                                  aria-label={`View ${p.name} in marketplace`}
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Compact Recent Orders Snapshot */}
                <div className="bg-white border border-border-hairline rounded-2xl p-5 sm:p-6 shadow-sm">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div>
                      <h2 className="font-display text-base font-bold text-forest-900">
                        Recent Seller Orders
                      </h2>
                      <p className="text-xs text-charcoal-500 mt-0.5 tabular-nums">
                        {orders.length} orders · Net earnings ₹{totalNet.toFixed(0)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('orders')}
                      className="text-xs font-semibold text-forest-900 hover:text-fresh-600 hover:underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  {orders.length === 0 ? (
                    <p className="text-sm text-charcoal-500">
                      No customer orders received yet. Once customers buy your products, orders appear here.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="text-xs text-charcoal-500 border-b border-border-hairline">
                          <tr>
                            <th className="py-2.5 pr-4">Order ID</th>
                            <th className="py-2.5 pr-4">Customer</th>
                            <th className="py-2.5 pr-4">Net</th>
                            <th className="py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-hairline">
                          {orders.slice(0, 5).map((o) => (
                            <tr key={o.id} className="hover:bg-fresh-50/40 transition-colors">
                              <td className="py-3 pr-4 font-mono text-xs font-semibold text-forest-900">
                                {o.sellerOrderNumber}
                              </td>
                              <td className="py-3 pr-4">{o.customerName}</td>
                              <td className="py-3 pr-4 tabular-nums font-medium">
                                ₹{o.netFarmerAmount.toFixed(2)}
                              </td>
                              <td className="py-3 text-xs font-semibold text-fresh-600">{o.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* MY PRODUCTS MANAGEMENT TAB */}
            {tab === 'products' && (
              <div className="space-y-4">
                {lastSavedBanner && (
                  <div className="p-4 rounded-2xl bg-fresh-50 border border-leaf-500/50 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-center gap-2.5 text-sm text-forest-900">
                      <CheckCircle2 className="w-5 h-5 text-fresh-600 shrink-0" />
                      <span>
                        <strong>{lastSavedBanner.name}</strong> has been{' '}
                        {lastSavedBanner.mode === 'created'
                          ? 'added and published to the marketplace.'
                          : 'updated successfully.'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          navigate({ page: 'product', productId: lastSavedBanner.productId })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        View in Marketplace
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenAddProduct}
                        className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white border border-border-hairline hover:border-leaf-500 text-forest-900 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Another
                      </button>
                    </div>
                  </div>
                )}

                <ProductManagementSection
                  products={products}
                  loading={loading}
                  viewFilter={productViewFilter}
                  onChangeViewFilter={setProductViewFilter}
                  onAddNew={handleOpenAddProduct}
                  onEdit={handleEditProduct}
                  onViewInMarketplace={(id) => navigate({ page: 'product', productId: id })}
                  onRefresh={async () => {
                    await Promise.all([loadData(), refreshCatalog()]);
                  }}
                  onNotify={pushToast}
                />
              </div>
            )}

            {/* ADD / EDIT PRODUCT TAB */}
            {tab === 'add-product' && (
              <ProductFormSection
                key={editingProduct?.id || 'new'}
                sellerId={firebaseUser.uid}
                store={store}
                farmerProfile={farmerProfile}
                fallbackFarmerName={profile?.fullName || firebaseUser.displayName || 'Local Farmer'}
                categories={categories}
                editingProduct={editingProduct}
                onCancelEdit={() => {
                  setEditingProduct(null);
                  setTab('products');
                }}
                onSaved={(id, mode, productName) => {
                  void handleProductSaved(id, mode, productName);
                }}
                onNotify={pushToast}
              />
            )}

            {/* ORDERS TAB */}
            {tab === 'orders' && (
              <div className="space-y-4">
                <h2 className="font-display text-xl font-bold text-forest-900">
                  Incoming Seller Orders
                </h2>
                {orders.length === 0 ? (
                  <div className="bg-white border border-border-hairline rounded-2xl p-10 text-center text-sm text-charcoal-500">
                    <Package className="w-8 h-8 mx-auto mb-2 text-leaf-600/60" />
                    No seller orders yet.
                  </div>
                ) : (
                  orders.map((so) => (
                    <article
                      key={so.id}
                      className="bg-white border border-border-hairline rounded-2xl p-5 space-y-3 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border-hairline">
                        <div>
                          <p className="font-mono text-sm font-bold text-forest-900">
                            {so.sellerOrderNumber}
                          </p>
                          <p className="text-xs text-charcoal-500">
                            Customer: {so.customerName} · {so.shippingAddress.city},{' '}
                            {so.shippingAddress.state}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold tabular-nums text-sm">
                            ₹{so.netFarmerAmount.toFixed(2)} net
                          </p>
                          <p className="text-[11px] text-charcoal-500 tabular-nums">
                            Gross ₹{so.subtotal} − {so.commissionRate}% fee
                          </p>
                        </div>
                      </div>

                      <ul className="text-xs text-charcoal-700 space-y-1">
                        {so.items.map((item, idx) => (
                          <li key={idx} className="flex justify-between">
                            <span>
                              {item.name} × {item.quantity} {item.unit}
                            </span>
                            <span className="tabular-nums">₹{item.lineTotal.toFixed(2)}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-hairline">
                        <span className="text-xs font-semibold text-fresh-600">
                          Current: {so.status}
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
                                className="px-3 py-1.5 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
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

            {/* EARNINGS TAB */}
            {tab === 'earnings' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white border border-border-hairline rounded-2xl p-5 shadow-sm">
                    <p className="text-xs text-charcoal-500">Gross Order Value</p>
                    <p className="font-display text-2xl font-bold text-forest-900 tabular-nums mt-1">
                      ₹{totalGross.toFixed(2)}
                    </p>
                  </div>
                  <div className="bg-white border border-border-hairline rounded-2xl p-5 shadow-sm">
                    <p className="text-xs text-charcoal-500">Marketplace Commission</p>
                    <p className="font-display text-2xl font-bold tabular-nums text-charcoal-700 mt-1">
                      − ₹{totalCommission.toFixed(2)}
                    </p>
                  </div>
                  <div className="bg-white border border-border-hairline rounded-2xl p-5 shadow-sm">
                    <p className="text-xs text-charcoal-500">Farmer Gross Settlement</p>
                    <p className="font-display text-2xl font-bold tabular-nums text-fresh-600 mt-1">
                      ₹{totalNet.toFixed(2)}
                    </p>
                  </div>
                </div>

                <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-3 shadow-sm">
                  <h2 className="font-display text-base font-bold text-forest-900">
                    Commission Ledger ({commissions.length})
                  </h2>
                  {commissions.length === 0 ? (
                    <p className="text-sm text-charcoal-500">No commission records accrued yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="text-charcoal-500 border-b border-border-hairline">
                          <tr>
                            <th className="py-2 pr-4">Gross</th>
                            <th className="py-2 pr-4">Rate</th>
                            <th className="py-2 pr-4">Commission</th>
                            <th className="py-2 pr-4">Gateway Fee</th>
                            <th className="py-2 pr-4">Net Settlement</th>
                            <th className="py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-hairline tabular-nums">
                          {commissions.map((c) => (
                            <tr key={c.id}>
                              <td className="py-2.5 pr-4">₹{c.grossAmount.toFixed(2)}</td>
                              <td className="py-2.5 pr-4">{c.ratePercent}%</td>
                              <td className="py-2.5 pr-4">₹{c.commissionAmount.toFixed(2)}</td>
                              <td className="py-2.5 pr-4">₹{c.gatewayFee.toFixed(2)}</td>
                              <td className="py-2.5 pr-4 font-semibold">
                                ₹{c.netSettlement.toFixed(2)}
                              </td>
                              <td className="py-2.5 capitalize">{c.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-3 shadow-sm">
                  <h2 className="font-display text-base font-bold text-forest-900">
                    Payout History ({payouts.length})
                  </h2>
                  {payouts.length === 0 ? (
                    <p className="text-sm text-charcoal-500">
                      No payouts issued yet. Verified settlements appear here once Admin records them.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="text-charcoal-500 border-b border-border-hairline">
                          <tr>
                            <th className="py-2 pr-4">Period</th>
                            <th className="py-2 pr-4">Method</th>
                            <th className="py-2 pr-4">Reference</th>
                            <th className="py-2 pr-4">Amount</th>
                            <th className="py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-hairline tabular-nums">
                          {payouts.map((po) => (
                            <tr key={po.id}>
                              <td className="py-2.5 pr-4">{po.period}</td>
                              <td className="py-2.5 pr-4">{po.method}</td>
                              <td className="py-2.5 pr-4 font-mono">{po.referenceId || 'Pending'}</td>
                              <td className="py-2.5 pr-4 font-semibold">₹{po.amount.toFixed(2)}</td>
                              <td className="py-2.5 capitalize">{po.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ANALYTICS TAB */}
            {tab === 'analytics' && (
              <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4 shadow-sm">
                <h2 className="font-display text-xl font-bold text-forest-900">
                  Product Performance (Units Sold vs Stock)
                </h2>
                {chartData.length === 0 ? (
                  <p className="text-sm text-charcoal-500">
                    Add products to view inventory and sales charts.
                  </p>
                ) : (
                  <div className="h-80 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#dce5d8" />
                        <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#26352B' }} />
                        <YAxis tick={{ fontSize: 12, fill: '#26352B' }} />
                        <Tooltip />
                        <Bar dataKey="sold" name="Units Sold" fill="#174D32" radius={[6, 6, 0, 0]} />
                        <Bar
                          dataKey="stock"
                          name="Available Stock"
                          fill="#78A85A"
                          radius={[6, 6, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            )}

            {/* STORE PROFILE TAB */}
            {tab === 'store' && (
              <form
                onSubmit={(e) => void handleSaveStore(e)}
                className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4 max-w-2xl shadow-sm"
              >
                <h2 className="font-display text-xl font-bold text-forest-900">Farm Profile</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-charcoal-700">Farm / Store Name</label>
                    <input
                      required
                      placeholder="Store Name"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-border-hairline text-sm focus:outline-none focus:border-forest-900"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-charcoal-700">Farmer Name</label>
                    <input
                      required
                      placeholder="Owner Name"
                      value={storeOwner}
                      onChange={(e) => setStoreOwner(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-border-hairline text-sm focus:outline-none focus:border-forest-900"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-charcoal-700">About Your Farm</label>
                  <textarea
                    rows={3}
                    placeholder="Tell customers about your farm..."
                    value={storeDesc}
                    onChange={(e) => setStoreDesc(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border-hairline text-sm focus:outline-none focus:border-forest-900"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    value={storeState}
                    onChange={(e) => {
                      setStoreState(e.target.value);
                      setStoreDistrict(getDistrictsForState(e.target.value)[0] || '');
                    }}
                    className="px-3 py-2.5 rounded-xl border border-border-hairline text-sm bg-white focus:outline-none focus:border-forest-900"
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <select
                    value={storeDistrict}
                    onChange={(e) => setStoreDistrict(e.target.value)}
                    className="px-3 py-2.5 rounded-xl border border-border-hairline text-sm bg-white focus:outline-none focus:border-forest-900"
                  >
                    {getDistrictsForState(storeState).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <input
                    placeholder="Village / Town"
                    value={storeVillage}
                    onChange={(e) => setStoreVillage(e.target.value)}
                    className="px-3 py-2.5 rounded-xl border border-border-hairline text-sm focus:outline-none focus:border-forest-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!isApproved}
                  className="px-6 py-2.5 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                >
                  Save Farm Profile
                </button>
              </form>
            )}

            {/* CUSTOMER MESSAGES TAB */}
            {tab === 'messages' && (
              <div className="space-y-4">
                <h2 className="font-display text-xl font-bold text-forest-900">
                  Customer Messages
                </h2>
                {messageThreads.length === 0 ? (
                  <div className="bg-white border border-border-hairline rounded-2xl p-10 text-center space-y-2 shadow-sm">
                    <MessageCircle className="w-8 h-8 mx-auto text-leaf-600/60" />
                    <p className="text-sm font-semibold text-forest-900">No messages yet</p>
                    <p className="text-xs text-charcoal-500">
                      Customer questions about your products and orders will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] bg-white border border-border-hairline rounded-2xl overflow-hidden shadow-sm min-h-[440px]">
                    <div className="border-r border-border-hairline divide-y divide-border-hairline overflow-y-auto max-h-[520px]">
                      {messageThreads.map((th) => {
                        const selected = activeThread?.threadId === th.threadId;
                        return (
                          <button
                            key={th.threadId}
                            type="button"
                            onClick={() => {
                              setSelectedThreadId(th.threadId);
                              void markThreadMessagesRead(th.items, 'farmer');
                            }}
                            className={`w-full p-3.5 text-left transition-colors cursor-pointer ${
                              selected ? 'bg-fresh-50' : 'hover:bg-canvas-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-bold text-forest-900 truncate">
                                {th.customerName}
                              </p>
                              {th.unread > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-harvest-500 text-white text-[10px] font-bold">
                                  {th.unread}
                                </span>
                              )}
                            </div>
                            {th.productName && (
                              <p className="text-[11px] text-leaf-700 truncate mt-0.5">
                                {th.productName}
                              </p>
                            )}
                            <p className="text-[11px] text-charcoal-500 truncate mt-0.5">
                              {th.items[th.items.length - 1]?.text}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {activeThread && (
                      <div className="flex flex-col h-[520px]">
                        <div className="px-4 py-3 border-b border-border-hairline bg-canvas-50">
                          <p className="text-sm font-bold text-forest-900">
                            {activeThread.customerName}
                          </p>
                          {activeThread.productName && (
                            <p className="text-xs text-charcoal-500">{activeThread.productName}</p>
                          )}
                        </div>
                        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-canvas-50/40">
                          {activeThread.items.map((m) => {
                            const mine = m.senderRole === 'farmer';
                            return (
                              <div
                                key={m.id}
                                className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                              >
                                <div
                                  className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                                    mine
                                      ? 'bg-forest-900 text-white rounded-br-sm'
                                      : 'bg-white border border-border-hairline text-charcoal-900 rounded-bl-sm'
                                  }`}
                                >
                                  <p>{m.text}</p>
                                  {m.createdAt?.seconds && (
                                    <p
                                      className={`text-[10px] mt-1 ${
                                        mine ? 'text-mint-100/75' : 'text-charcoal-400'
                                      }`}
                                    >
                                      {new Date(m.createdAt.seconds * 1000).toLocaleString('en-IN', {
                                        day: 'numeric',
                                        month: 'short',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </p>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <form
                          onSubmit={(e) => void handleSendFarmerReply(e)}
                          className="p-3 border-t border-border-hairline flex items-center gap-2 bg-white"
                        >
                          <input
                            value={replyDraft}
                            onChange={(e) => setReplyDraft(e.target.value)}
                            placeholder="Reply to customer inquiry..."
                            className="flex-1 px-3 py-2 rounded-xl border border-border-hairline text-xs focus:outline-none focus:border-forest-900"
                          />
                          <button
                            type="submit"
                            disabled={sendingReply || !replyDraft.trim()}
                            className="btn-press p-2.5 rounded-xl bg-forest-900 text-white disabled:opacity-40 cursor-pointer"
                            aria-label="Send reply"
                          >
                            {sendingReply ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Send className="w-4 h-4" />
                            )}
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* NOTIFICATIONS TAB */}
            {tab === 'notifications' && (
              <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-3 shadow-sm">
                <h2 className="font-display text-xl font-bold text-forest-900">Notifications</h2>
                {notifications.length === 0 ? (
                  <p className="text-sm text-charcoal-500">All caught up.</p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-4 rounded-xl border flex justify-between gap-4 ${
                        n.read
                          ? 'bg-white border-border-hairline'
                          : 'bg-fresh-50 border-leaf-500/40'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-semibold text-charcoal-900">{n.title}</p>
                        <p className="text-xs text-charcoal-500 mt-0.5">{n.message}</p>
                      </div>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => void markNotificationRead(n.id).then(loadData)}
                          className="text-xs font-semibold text-forest-900 hover:underline shrink-0 cursor-pointer"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        </div>
      </main>

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Sign Out?"
        description="Are you sure you want to sign out of your Farmer Dashboard?"
        confirmLabel="Sign Out"
        cancelLabel="Stay Signed In"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          void logout().then(() => navigate({ page: 'login' }));
        }}
      />
    </div>
  );
}
