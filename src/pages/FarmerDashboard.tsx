import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  CheckCircle2,
  Clock,
  IndianRupee,
  LayoutDashboard,
  Package,
  Pencil,
  Plus,
  ShoppingBag,
  Store as StoreIcon,
  Trash2,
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
import { SafeImage } from '../components/SafeImage';
import {
  FARM_TYPES,
  getDistrictsForState,
  INDIAN_STATES,
  PRODUCT_UNITS,
} from '../constants/indiaLocations';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  createProduct,
  deleteProduct,
  fetchFarmerCommissions,
  fetchFarmerPayouts,
  fetchFarmerProducts,
  fetchFarmerSellerOrders,
  fetchOwnFarmerProfile,
  fetchStoreById,
  fetchUserNotifications,
  markNotificationRead,
  updateProduct,
  updateSellerOrderStatus,
  updateStoreDetails,
  uploadFileToStorage,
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
  const { firebaseUser, farmerStatus, isAdmin } = useAuth();
  const { categories, refreshCatalog, pushToast } = useMarketplace();
  const [tab, setTab] = useState(initialTab);
  const [farmerProfile, setFarmerProfile] = useState<FarmerProfile | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [commissions, setCommissions] = useState<CommissionRecord[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Add/Edit product form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodCatId, setProdCatId] = useState(categories[0]?.id || 'fresh-vegetables');
  const [prodPrice, setProdPrice] = useState('');
  const [prodMrp, setProdMrp] = useState('');
  const [prodUnit, setProdUnit] = useState('kg');
  const [prodStock, setProdStock] = useState('25');
  const [prodMinQty, setProdMinQty] = useState('1');
  const [prodMaxQty, setProdMaxQty] = useState('15');
  const [prodHarvest, setProdHarvest] = useState('');
  const [prodOrganic, setProdOrganic] = useState(true);
  const [prodState, setProdState] = useState('Tamil Nadu');
  const [prodDistrict, setProdDistrict] = useState('Thanjavur');
  const [prodDelivery, setProdDelivery] = useState(true);
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [prodFile, setProdFile] = useState<File | null>(null);
  const [savingProd, setSavingProd] = useState(false);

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
      } else if (fp) {
        setProdState(fp.state);
        setProdDistrict(fp.district);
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

  const resetProductForm = () => {
    setEditingId(null);
    setProdName('');
    setProdDesc('');
    setProdPrice('');
    setProdMrp('');
    setProdStock('25');
    setProdHarvest('');
    setProdImageUrl('');
    setProdFile(null);
  };

  const handleEditProduct = (p: Product) => {
    setEditingId(p.id);
    setProdName(p.name);
    setProdDesc(p.description);
    setProdCatId(p.categoryId);
    setProdPrice(String(p.price));
    setProdMrp(p.mrp ? String(p.mrp) : '');
    setProdUnit(p.unit);
    setProdStock(String(p.stock));
    setProdMinQty(String(p.minOrderQty || 1));
    setProdMaxQty(String(p.maxOrderQty || 15));
    setProdHarvest(p.harvestDate || '');
    setProdOrganic(p.organic);
    setProdState(p.state);
    setProdDistrict(p.district);
    setProdDelivery(p.deliveryAvailable);
    setProdImageUrl(p.images[0] || '');
    setTab('add-product');
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!isApproved) {
      pushToast(`Your farmer account is ${effectiveStatus}. Only approved farmers can publish or update products.`, 'error');
      return;
    }
    setSavingProd(true);
    try {
      const cat = categories.find((c) => c.id === prodCatId);
      let imageList = prodImageUrl.trim() ? [prodImageUrl.trim()] : [];
      if (prodFile) {
        const uploadedUrl = await uploadFileToStorage('products', firebaseUser.uid, prodFile);
        imageList = [uploadedUrl, ...imageList];
      }
      if (imageList.length === 0 && cat?.imageUrl) {
        imageList = [cat.imageUrl];
      }

      const payload = {
        name: prodName.trim(),
        description: prodDesc.trim(),
        categoryId: prodCatId,
        categoryName: cat?.name || 'Farm Products',
        images: imageList,
        price: Number(prodPrice),
        mrp: prodMrp ? Number(prodMrp) : undefined,
        unit: prodUnit,
        stock: Number(prodStock),
        minOrderQty: Number(prodMinQty || 1),
        maxOrderQty: Number(prodMaxQty || Math.max(10, Number(prodStock))),
        harvestDate: prodHarvest || undefined,
        organic: prodOrganic,
        state: prodState,
        district: prodDistrict,
        deliveryAvailable: prodDelivery,
        status: isApproved ? ('active' as const) : ('draft' as const),
      };

      if (editingId) {
        await updateProduct(editingId, payload);
        pushToast('Product updated.', 'success');
      } else {
        await createProduct(
          firebaseUser.uid,
          store?.storeName || farmerProfile?.farmName || 'My Farm Store',
          payload
        );
        pushToast(
          isApproved
            ? 'Product published to live marketplace.'
            : 'Product saved as draft (publishes once farm is approved).',
          'success'
        );
      }

      resetProductForm();
      await loadData();
      void refreshCatalog();
      setTab('products');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save product.', 'error');
    } finally {
      setSavingProd(false);
    }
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
    { id: 'products', label: `Manage Products (${products.length})`, Icon: Boxes },
    { id: 'add-product', label: editingId ? 'Edit Product' : 'Add New Product', Icon: Plus },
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
        <div className="mb-6 p-5 rounded-xl bg-harvest-50 border border-harvest-400/40 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-charcoal-900">
            Submit your farm KYC details so Admin can approve your store to sell live products.
          </p>
          <button
            type="button"
            onClick={() => navigate({ page: 'register', roleType: 'farmer' })}
            className="px-4 py-2 rounded-lg bg-forest-900 text-white text-xs font-semibold cursor-pointer"
          >
            Complete Farm Registration
          </button>
        </div>
      ) : !isApproved && (
        <div className={`mb-6 p-5 rounded-xl border text-sm ${
          effectiveStatus === 'rejected' || effectiveStatus === 'suspended'
            ? 'bg-red-50 border-red-200 text-red-900'
            : 'bg-harvest-50 border-harvest-400/40 text-charcoal-900'
        }`}>
          <p className="font-semibold capitalize">Account Status: {effectiveStatus}</p>
          <p className="text-xs mt-1">
            {effectiveStatus === 'pending'
              ? 'Your farmer application is awaiting Admin verification. Product publishing and seller operations are locked until approved.'
              : effectiveStatus === 'rejected'
                ? 'Your farmer verification was rejected. Please review Admin feedback or contact AgriMart support.'
                : 'Your farmer account is currently suspended. Product publishing and seller operations are disabled.'}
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
          {navItems.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer transition-all duration-150 ${
                tab === id
                  ? 'bg-leaf-500 text-forest-950 font-semibold shadow-sm'
                  : 'text-white/85 hover:bg-forest-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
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
            <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold">My Products & Inventory</h2>
                <button
                  type="button"
                  disabled={!isApproved}
                  onClick={() => {
                    resetProductForm();
                    setTab('add-product');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-forest-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Plus className="w-4 h-4" />
                  Add Product
                </button>
              </div>

              {products.length === 0 ? (
                <p className="text-sm text-charcoal-500 py-8 text-center">
                  You have not added any products yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-charcoal-500 border-b border-border-hairline">
                      <tr>
                        <th className="py-2.5 pr-4">Product</th>
                        <th className="py-2.5 pr-4">Price</th>
                        <th className="py-2.5 pr-4">Stock</th>
                        <th className="py-2.5 pr-4">Sold</th>
                        <th className="py-2.5 pr-4">Status</th>
                        <th className="py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-hairline">
                      {products.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 pr-4">
                            <div className="flex items-center gap-3">
                              <SafeImage src={p.images[0]} alt={p.name} className="w-11 h-11 rounded-lg object-cover shrink-0 bg-canvas-50" />
                              <div className="min-w-0">
                                <p className="font-semibold text-charcoal-900 truncate max-w-[200px]">{p.name}</p>
                                <p className="text-xs text-charcoal-500">{p.categoryName}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 pr-4 tabular-nums font-medium">₹{p.price} / {p.unit}</td>
                          <td className="py-3 pr-4 tabular-nums">{p.stock}</td>
                          <td className="py-3 pr-4 tabular-nums">{p.soldCount || 0}</td>
                          <td className="py-3 pr-4">
                            <button
                              type="button"
                              disabled={!isApproved}
                              onClick={() =>
                                void updateProduct(p.id, {
                                  status: p.status === 'active' ? 'inactive' : 'active',
                                }).then(() => {
                                  void loadData();
                                  void refreshCatalog();
                                })
                              }
                              className="text-xs font-semibold capitalize text-forest-900 hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {p.status}
                            </button>
                          </td>
                          <td className="py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={!isApproved}
                              onClick={() => handleEditProduct(p)}
                              className="p-2 text-charcoal-500 hover:text-forest-900 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              aria-label="Edit product"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={!isApproved}
                              onClick={() =>
                                void deleteProduct(p.id).then(() => {
                                  pushToast('Product deleted.', 'info');
                                  void loadData();
                                  void refreshCatalog();
                                })
                              }
                              className="p-2 text-charcoal-500 hover:text-red-600 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              aria-label="Delete product"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'add-product' && (
            <form onSubmit={(e) => void handleSaveProduct(e)} className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold">
                  {editingId ? 'Edit Product' : 'Add New Product'}
                </h2>
                {editingId && (
                  <button type="button" onClick={resetProductForm} className="text-xs text-charcoal-500 hover:underline cursor-pointer">
                    Cancel edit
                  </button>
                )}
              </div>

              {!isApproved && (
                <div className="p-3 rounded-lg bg-harvest-50 border border-harvest-400/40 text-xs text-charcoal-900">
                  Product publishing is locked until your farmer account status is <strong>approved</strong> (current status: <span className="capitalize">{effectiveStatus}</span>).
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-charcoal-700">Product Name</label>
                  <input required value={prodName} onChange={(e) => setProdName(e.target.value)} placeholder="Organic Country Tomatoes" className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-charcoal-700">Category</label>
                  <select value={prodCatId} onChange={(e) => setProdCatId(e.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                    {categories.filter((c) => c.active).map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-charcoal-700">Description</label>
                <textarea required rows={3} value={prodDesc} onChange={(e) => setProdDesc(e.target.value)} placeholder="Describe freshness, farming practice, aroma, and ideal uses..." className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-charcoal-700">Selling Price (₹)</label>
                  <input required type="number" min={1} value={prodPrice} onChange={(e) => setProdPrice(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-border-hairline text-sm tabular-nums" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-charcoal-700">MRP (Optional)</label>
                  <input type="number" min={0} value={prodMrp} onChange={(e) => setProdMrp(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-border-hairline text-sm tabular-nums" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-charcoal-700">Unit</label>
                  <select value={prodUnit} onChange={(e) => setProdUnit(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                    {PRODUCT_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-charcoal-700">Stock Qty</label>
                  <input required type="number" min={0} value={prodStock} onChange={(e) => setProdStock(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-border-hairline text-sm tabular-nums" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-charcoal-700">Min Order Qty</label>
                  <input required type="number" min={1} value={prodMinQty} onChange={(e) => setProdMinQty(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-border-hairline text-sm tabular-nums" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-charcoal-700">Max Order Qty</label>
                  <input required type="number" min={1} value={prodMaxQty} onChange={(e) => setProdMaxQty(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-border-hairline text-sm tabular-nums" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-charcoal-700">Harvest Date</label>
                  <input type="date" value={prodHarvest} onChange={(e) => setProdHarvest(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-border-hairline text-sm" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <select value={prodState} onChange={(e) => { setProdState(e.target.value); setProdDistrict(getDistrictsForState(e.target.value)[0] || ''); }} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                  {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <select value={prodDistrict} onChange={(e) => setProdDistrict(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                  {getDistrictsForState(prodState).map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-charcoal-700">Upload Image (Firebase Storage)</label>
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setProdFile(e.target.files?.[0] || null)} className="w-full text-xs text-charcoal-700 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-fresh-50 file:text-forest-900 file:font-semibold" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-charcoal-700">Or Image URL (Optional)</label>
                  <input value={prodImageUrl} onChange={(e) => setProdImageUrl(e.target.value)} placeholder="https://..." className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-1 text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={prodOrganic} onChange={(e) => setProdOrganic(e.target.checked)} className="w-4 h-4 accent-forest-900" />
                  Organic Certified / Natural
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={prodDelivery} onChange={(e) => setProdDelivery(e.target.checked)} className="w-4 h-4 accent-forest-900" />
                  Delivery Available
                </label>
              </div>

              <button type="submit" disabled={savingProd || !isApproved} className="px-6 py-3 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed">
                {savingProd ? 'Saving...' : editingId ? 'Update Product' : 'Publish Product'}
              </button>
            </form>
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
