import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  Boxes,
  CheckCircle2,
  Clock,
  ExternalLink,
  IndianRupee,
  LayoutDashboard,
  Package,
  PackageCheck,
  PackageX,
  Plus,
  ShoppingBag,
  Store as StoreIcon,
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
import type {
  AppRoute,
  CommissionRecord,
  FarmerProfile,
  NotificationItem,
  OrderStatus,
  PayoutRecord,
  Product,
  SellerOrder,
  Store,
} from '../types';

interface FarmerDashboardProps {
  initialTab?: string;
  navigate: (next: AppRoute) => void;
}

export function FarmerDashboard({ initialTab = 'overview', navigate }: FarmerDashboardProps) {
  const { firebaseUser, profile, farmerStatus, isAdmin } = useAuth();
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
  const [farmerProfile, setFarmerProfile] = useState<FarmerProfile | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [commissions, setCommissions] = useState<CommissionRecord[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  const totalGross = useMemo(() => orders.reduce((s, o) => s + o.subtotal, 0), [orders]);
  const totalCommission = useMemo(() => orders.reduce((s, o) => s + o.commissionAmount, 0), [orders]);
  const totalNet = useMemo(() => orders.reduce((s, o) => s + o.netFarmerAmount, 0), [orders]);

  const chartData = useMemo(
    () =>
      products.slice(0, 8).map((p) => ({
        name: p.name.slice(0, 14),
        sold: p.soldCount || 0,
        stock: p.stock || 0,
      })),
    [products]
  );

  if (!firebaseUser) {
    return (
      <main className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold">Farmer Seller Portal</h1>
        <button
          type="button"
          onClick={() => navigate({ page: 'login' })}
          className="px-6 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer"
        >
          Sign In
        </button>
      </main>
    );
  }

  const effectiveStatus = farmerProfile?.verificationStatus || farmerStatus || 'pending';
  const isApproved = isAdmin || effectiveStatus === 'approved';

  const activeProductCount = useMemo(
    () => products.filter((p) => p.status === 'active' && p.stock > 0).length,
    [products]
  );
  const outOfStockCount = useMemo(
    () => products.filter((p) => p.stock <= 0).length,
    [products]
  );

  const handleOpenAddProduct = () => {
    setEditingProduct(null);
    setLastSavedBanner(null);
    setTab('add-product');
  };

  const handleEditProduct = (p: Product) => {
    if (p.sellerId !== firebaseUser.uid && !isAdmin) {
      pushToast('You can only edit your own products.', 'error');
      return;
    }
    setEditingProduct(p);
    setLastSavedBanner(null);
    setTab('add-product');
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
      pushToast(`Your farmer account is ${effectiveStatus}. Store editing is enabled once approved.`, 'error');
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
      pushToast(`Your farmer account is ${effectiveStatus}. Seller order actions require approval.`, 'error');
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

  const navItems = [
    { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
    { id: 'add-product', label: editingProduct ? 'Edit Product' : 'Add New Product', Icon: Plus },
    { id: 'products', label: `My Products (${products.length})`, Icon: Boxes },
    { id: 'active-products', label: `Active Products (${activeProductCount})`, Icon: PackageCheck },
    { id: 'out-of-stock', label: `Out of Stock (${outOfStockCount})`, Icon: PackageX },
    { id: 'orders', label: `Seller Orders (${orders.length})`, Icon: ShoppingBag },
    { id: 'earnings', label: 'Earnings & Payouts', Icon: IndianRupee },
    { id: 'analytics', label: 'Sales Analytics', Icon: BarChart3 },
    { id: 'store', label: 'Store Profile', Icon: StoreIcon },
    { id: 'notifications', label: `Notifications (${notifications.filter((n) => !n.read).length})`, Icon: Bell },
  ];

  return (
    <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-forest-900">
            Farmer Seller Portal
          </h1>
          <p className="text-sm text-charcoal-500 mt-0.5">
            {store?.storeName || farmerProfile?.farmName || 'Set up your verified farm store'}
          </p>
        </div>

        {farmerProfile && (
          <div className="inline-flex items-center gap-2 text-xs font-semibold px-3.5 py-2 rounded-lg bg-white border border-border-hairline shadow-sm">
            {isApproved ? (
              <CheckCircle2 className="w-4 h-4 text-fresh-600" />
            ) : (
              <Clock className="w-4 h-4 text-harvest-500" />
            )}
            <span className="capitalize">Verification: {farmerProfile.verificationStatus}</span>
          </div>
        )}
      </div>

      {!farmerProfile && !isAdmin ? (
        <div className="mb-6 p-4 rounded-xl bg-mint-50 border border-border-hairline flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-fresh-600 shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm text-charcoal-900">
              You can publish and manage your products right away. Complete your farm profile to get the verified farm store badge.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate({ page: 'register', roleType: 'farmer' })}
            className="px-4 py-2 rounded-lg bg-forest-900 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Complete Farm Profile
          </button>
        </div>
      ) : !isApproved && (
        <div className={`mb-6 p-4 rounded-xl border text-xs sm:text-sm ${
          effectiveStatus === 'rejected' || effectiveStatus === 'suspended'
            ? 'bg-red-50 border-red-200 text-red-900'
            : 'bg-mint-50 border-border-hairline text-charcoal-900'
        }`}>
          <p className="font-semibold capitalize">Store Verification Status: {effectiveStatus}</p>
          <p className="text-xs mt-1">
            {effectiveStatus === 'pending'
              ? 'You can add, publish, and manage your products immediately without waiting for admin approval. Store KYC verification is optional for the verified badge.'
              : effectiveStatus === 'rejected'
                ? 'Your store verification badge was rejected, but you may contact support. Review any Admin feedback below.'
                : 'Your store verification is currently suspended. Contact AgriMart support for assistance.'}
          </p>
          {farmerProfile?.adminNote && (
            <p className="text-xs mt-1.5 font-medium">Admin note: {farmerProfile.adminNote}</p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[252px_1fr] gap-8 items-start">
        <aside className="bg-forest-900 text-white rounded-2xl p-3 space-y-1 shadow-md lg:sticky lg:top-24">
          <div className="px-3.5 py-2.5 mb-1 border-b border-white/10">
            <p className="text-xs font-semibold text-mint-100">Farmer Studio</p>
          </div>
          {navItems.map(({ id, label, Icon }) => {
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
                    setProductViewFilter('all');
                    setTab('products');
                  } else if (id === 'active-products') {
                    setProductViewFilter('active');
                    setTab('products');
                  } else if (id === 'out-of-stock') {
                    setProductViewFilter('out-of-stock');
                    setTab('products');
                  } else if (id === 'add-product') {
                    handleOpenAddProduct();
                  } else {
                    setTab(id);
                  }
                }}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer transition-all duration-150 ${
                  isSelected
                    ? 'bg-leaf-500 text-forest-950 font-semibold shadow-sm'
                    : 'text-white/85 hover:bg-forest-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </aside>

        <section className="min-w-0 space-y-6">
          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Active Listings', value: products.filter((p) => p.status === 'active').length },
                  { label: 'Seller Orders', value: orders.length },
                  { label: 'Gross Sales', value: `₹${totalGross.toFixed(0)}` },
                  { label: 'Net Earnings', value: `₹${totalNet.toFixed(0)}` },
                ].map((k) => (
                  <div key={k.label} className="bg-white border border-border-hairline rounded-xl p-5">
                    <p className="text-xs text-charcoal-500">{k.label}</p>
                    <p className="font-display text-2xl font-bold text-charcoal-900 mt-1 tabular-nums">
                      {k.value}
                    </p>
                  </div>
                ))}
              </div>

              {loading ? (
                <div className="h-48 bg-canvas-50 rounded-xl animate-pulse" />
              ) : (
                <div className="bg-white border border-border-hairline rounded-2xl p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-display text-base font-bold">Recent Seller Orders</h2>
                    <button
                      type="button"
                      onClick={() => setTab('orders')}
                      className="text-xs font-semibold text-forest-900 hover:underline cursor-pointer"
                    >
                      Manage all
                    </button>
                  </div>
                  {orders.length === 0 ? (
                    <p className="text-sm text-charcoal-500">No customer orders received yet.</p>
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
                            <tr key={o.id}>
                              <td className="py-3 pr-4 font-mono text-xs font-semibold text-forest-900">
                                {o.sellerOrderNumber}
                              </td>
                              <td className="py-3 pr-4">{o.customerName}</td>
                              <td className="py-3 pr-4 tabular-nums font-medium">₹{o.netFarmerAmount.toFixed(2)}</td>
                              <td className="py-3 text-xs font-semibold text-fresh-600">{o.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'products' && (
            <div className="space-y-4">
              {lastSavedBanner && (
                <div className="p-4 rounded-2xl bg-mint-50 border border-leaf-500/40 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-sm text-forest-900">
                    <CheckCircle2 className="w-5 h-5 text-fresh-600 shrink-0" />
                    <span>
                      <strong>{lastSavedBanner.name}</strong> has been{' '}
                      {lastSavedBanner.mode === 'created'
                        ? 'published to the marketplace.'
                        : 'updated successfully.'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        navigate({ page: 'product', productId: lastSavedBanner.productId })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-forest-900 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      View in Marketplace
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenAddProduct}
                      className="px-3.5 py-1.5 rounded-lg bg-white border border-border-hairline text-forest-900 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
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

          {tab === 'orders' && (
            <div className="space-y-4">
              <h2 className="font-display text-xl font-bold">Incoming Seller Orders</h2>
              {orders.length === 0 ? (
                <div className="bg-white border border-border-hairline rounded-xl p-10 text-center text-sm text-charcoal-500">
                  <Package className="w-8 h-8 mx-auto mb-2 opacity-60" />
                  No seller orders yet.
                </div>
              ) : (
                orders.map((so) => (
                  <article key={so.id} className="bg-white border border-border-hairline rounded-xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border-hairline">
                      <div>
                        <p className="font-mono text-sm font-bold text-forest-900">{so.sellerOrderNumber}</p>
                        <p className="text-xs text-charcoal-500">
                          Customer: {so.customerName} · {so.shippingAddress.city}, {so.shippingAddress.state}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold tabular-nums text-sm">₹{so.netFarmerAmount.toFixed(2)} net</p>
                        <p className="text-[11px] text-charcoal-500 tabular-nums">Gross ₹{so.subtotal} − {so.commissionRate}% fee</p>
                      </div>
                    </div>

                    <ul className="text-xs text-charcoal-700 space-y-1">
                      {so.items.map((item, idx) => (
                        <li key={idx} className="flex justify-between">
                          <span>{item.name} × {item.quantity} {item.unit}</span>
                          <span className="tabular-nums">₹{item.lineTotal.toFixed(2)}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-hairline">
                      <span className="text-xs font-semibold text-fresh-600">Current: {so.status}</span>
                      <div className="flex flex-wrap gap-2">
                        {(['Confirmed', 'Processing', 'Ready for Pickup'] as OrderStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={!isApproved || so.status === st || so.status === 'Cancelled' || so.status === 'Refunded'}
                            onClick={() => void handleOrderStatus(so, st)}
                            className="px-3 py-1.5 rounded-lg bg-forest-900 text-white text-xs font-semibold disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {tab === 'earnings' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border border-border-hairline rounded-xl p-5">
                  <p className="text-xs text-charcoal-500">Gross Order Value</p>
                  <p className="font-display text-2xl font-bold tabular-nums mt-1">₹{totalGross.toFixed(2)}</p>
                </div>
                <div className="bg-white border border-border-hairline rounded-xl p-5">
                  <p className="text-xs text-charcoal-500">Marketplace Commission</p>
                  <p className="font-display text-2xl font-bold tabular-nums text-harvest-600 mt-1">− ₹{totalCommission.toFixed(2)}</p>
                </div>
                <div className="bg-white border border-border-hairline rounded-xl p-5">
                  <p className="text-xs text-charcoal-500">Farmer Gross Settlement</p>
                  <p className="font-display text-2xl font-bold tabular-nums text-fresh-600 mt-1">₹{totalNet.toFixed(2)}</p>
                </div>
              </div>

              <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-3">
                <h2 className="font-display text-base font-bold">Commission Ledger ({commissions.length})</h2>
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
                            <td className="py-2.5 pr-4 font-semibold">₹{c.netSettlement.toFixed(2)}</td>
                            <td className="py-2.5 capitalize">{c.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-3">
                <h2 className="font-display text-base font-bold">Payout History ({payouts.length})</h2>
                {payouts.length === 0 ? (
                  <p className="text-sm text-charcoal-500">No payouts issued yet. Verified settlements appear here once Admin records them.</p>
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

          {tab === 'analytics' && (
            <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-xl font-bold">Product Performance (Units Sold vs Stock)</h2>
              {chartData.length === 0 ? (
                <p className="text-sm text-charcoal-500">Add products to view inventory and sales charts.</p>
              ) : (
                <div className="h-80 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#dce5d8" />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#26352B' }} />
                      <YAxis tick={{ fontSize: 12, fill: '#26352B' }} />
                      <Tooltip />
                      <Bar dataKey="sold" name="Units Sold" fill="#174D32" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="stock" name="Available Stock" fill="#78A85A" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          )}

          {tab === 'store' && (
            <form onSubmit={(e) => void handleSaveStore(e)} className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4 max-w-2xl">
              <h2 className="font-display text-xl font-bold">Store Management</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input required placeholder="Store Name" value={storeName} onChange={(e) => setStoreName(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
                <input required placeholder="Owner Name" value={storeOwner} onChange={(e) => setStoreOwner(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
              </div>
              <textarea rows={3} placeholder="Tell customers about your farm..." value={storeDesc} onChange={(e) => setStoreDesc(e.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select value={storeState} onChange={(e) => { setStoreState(e.target.value); setStoreDistrict(getDistrictsForState(e.target.value)[0] || ''); }} className="px-3 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                  {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <select value={storeDistrict} onChange={(e) => setStoreDistrict(e.target.value)} className="px-3 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                  {getDistrictsForState(storeState).map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <input placeholder="Village / Town" value={storeVillage} onChange={(e) => setStoreVillage(e.target.value)} className="px-3 py-2.5 rounded-lg border border-border-hairline text-sm" />
              </div>
              <button type="submit" disabled={!isApproved} className="px-6 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed">
                Save Store Profile
              </button>
            </form>
          )}

          {tab === 'notifications' && (
            <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-3">
              <h2 className="font-display text-xl font-bold">Notifications</h2>
              {notifications.length === 0 ? (
                <p className="text-sm text-charcoal-500">All caught up.</p>
              ) : (
                notifications.map((n) => (
                  <div key={n.id} className={`p-4 rounded-xl border flex justify-between gap-4 ${n.read ? 'bg-white border-border-hairline' : 'bg-fresh-50 border-fresh-600/30'}`}>
                    <div>
                      <p className="text-sm font-semibold text-charcoal-900">{n.title}</p>
                      <p className="text-xs text-charcoal-500 mt-0.5">{n.message}</p>
                    </div>
                    {!n.read && (
                      <button type="button" onClick={() => void markNotificationRead(n.id).then(loadData)} className="text-xs font-semibold text-forest-900 hover:underline shrink-0 cursor-pointer">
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
  );
}
