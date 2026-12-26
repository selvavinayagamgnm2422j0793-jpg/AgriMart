import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BarChart3,
  Boxes,
  FileText,
  IndianRupee,
  LayoutDashboard,
  LifeBuoy,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Sprout,
  Tag,
  Truck,
  Users,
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
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  adminAssignDeliveryPartner,
  adminCreatePayout,
  adminProcessRefund,
  adminReplyTicket,
  adminSaveCategory,
  adminSaveCoupon,
  adminSaveSettings,
  adminSetDeliveryPartnerStatus,
  adminSetFarmerVerification,
  adminUpdatePayoutStatus,
  adminUpdateUserRoleOrStatus,
  deleteProduct,
  fetchAdminCollection,
  seedStarterCatalog,
} from '../services/marketplaceService';
import {
  EXTERNAL_DELIVERY_APP_URL,
  formatDeliveryStatusLabel,
  subscribeAllDeliveryRequestsForAdmin,
} from '../services/deliveryService';
import type {
  AppRoute,
  AuditLog,
  Category,
  CommissionRecord,
  Coupon,
  DeliveryPartner,
  DeliveryRequest,
  FarmerProfile,
  MarketplaceSettings,
  Order,
  PaymentRecord,
  PayoutRecord,
  Product,
  SellerOrder,
  ShipmentRecord,
  SupportTicket,
  UserProfile,
} from '../types';

interface AdminDashboardProps {
  initialTab?: string;
  navigate: (next: AppRoute) => void;
}

export function AdminDashboard({ initialTab = 'overview', navigate }: AdminDashboardProps) {
  const { firebaseUser, isAdmin } = useAuth();
  const { settings: liveSettings, refreshCatalog, pushToast } = useMarketplace();
  const [tab, setTab] = useState(initialTab);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [users, setUsers] = useState<Array<UserProfile & { id: string }>>([]);
  const [farmers, setFarmers] = useState<Array<FarmerProfile & { id: string }>>([]);
  const [partners, setPartners] = useState<Array<DeliveryPartner>>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [deliveryRequests, setDeliveryRequests] = useState<DeliveryRequest[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [commissions, setCommissions] = useState<CommissionRecord[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Forms
  const [stgForm, setStgForm] = useState<MarketplaceSettings>(liveSettings);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponVal, setNewCouponVal] = useState('10');
  const [newCouponMin, setNewCouponMin] = useState('500');
  const [payoutSellerId, setPayoutSellerId] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutPeriod, setPayoutPeriod] = useState('Dec 2026');
  const [payoutMethod, setPayoutMethod] = useState('Bank NEFT');
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});
  const [pendingUserAction, setPendingUserAction] = useState<{
    user: UserProfile & { id: string };
    nextStatus: 'active' | 'suspended';
  } | null>(null);
  const [pendingFarmerSuspend, setPendingFarmerSuspend] = useState<(FarmerProfile & { id: string }) | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [u, f, dp, p, cat, o, so, sh, pay, com, po, cp, tk, aud] = await Promise.all([
        fetchAdminCollection<UserProfile>('users'),
        fetchAdminCollection<FarmerProfile>('farmerProfiles'),
        fetchAdminCollection<Omit<DeliveryPartner, 'id'>>('deliveryPartners'),
        fetchAdminCollection<Omit<Product, 'id'>>('products'),
        fetchAdminCollection<Omit<Category, 'id'>>('categories'),
        fetchAdminCollection<Omit<Order, 'id'>>('orders'),
        fetchAdminCollection<Omit<SellerOrder, 'id'>>('sellerOrders'),
        fetchAdminCollection<Omit<ShipmentRecord, 'id'>>('shipments'),
        fetchAdminCollection<Omit<PaymentRecord, 'id'>>('payments'),
        fetchAdminCollection<Omit<CommissionRecord, 'id'>>('commissions'),
        fetchAdminCollection<Omit<PayoutRecord, 'id'>>('payouts'),
        fetchAdminCollection<Omit<Coupon, 'id'>>('coupons'),
        fetchAdminCollection<Omit<SupportTicket, 'id'>>('supportTickets'),
        fetchAdminCollection<Omit<AuditLog, 'id'>>('auditLogs'),
      ]);
      setUsers(u);
      setFarmers(f);
      setPartners(dp);
      setProducts(p);
      setCategories(cat.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)));
      setOrders(o);
      setSellerOrders(so);
      setShipments(sh);
      setPayments(pay);
      setCommissions(com);
      setPayouts(po);
      setCoupons(cp);
      setTickets(tk);
      setAuditLogs(aud.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    void loadAll();
    const unsub = subscribeAllDeliveryRequestsForAdmin(setDeliveryRequests);
    return () => unsub();
  }, [isAdmin]);

  useEffect(() => {
    setStgForm(liveSettings);
  }, [liveSettings]);

  const metrics = useMemo(() => {
    const totalRevenue = orders.reduce((s, o) => s + (o.total || 0), 0);
    const totalCommission = commissions.reduce((s, c) => s + (c.commissionAmount || 0), 0);
    const pendingFarmers = farmers.filter((f) => f.verificationStatus === 'pending').length;
    const approvedFarmers = farmers.filter((f) => f.verificationStatus === 'approved').length;
    const activeProducts = products.filter((p) => p.status === 'active').length;
    const pendingPayments = orders.filter((o) => o.paymentStatus === 'pending').length;
    const refundRequests = sellerOrders.filter((s) => s.status === 'Return Requested').length;
    return {
      totalCustomers: users.filter((u) => u.role === 'customer').length,
      totalFarmers: farmers.length,
      pendingFarmers,
      approvedFarmers,
      totalProducts: products.length,
      activeProducts,
      totalOrders: orders.length,
      totalRevenue,
      totalCommission,
      pendingPayments,
      refundRequests,
    };
  }, [users, farmers, products, orders, commissions, sellerOrders]);

  const statusChartData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of sellerOrders) {
      counts.set(s.status, (counts.get(s.status) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([status, count]) => ({ status, count }));
  }, [sellerOrders]);

  if (!firebaseUser || !isAdmin) {
    return (
      <main className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-red-600 mx-auto" />
        <h1 className="font-display text-2xl font-bold">Admin authorization required</h1>
        <p className="text-sm text-charcoal-500">
          This dashboard is restricted strictly to verified AgriMart administrators.
        </p>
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

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const res = await seedStarterCatalog();
      pushToast(
        `Seeded ${res.categories} categories, ${res.stores} approved farms, and ${res.products} products.`,
        'success'
      );
      await Promise.all([loadAll(), refreshCatalog()]);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Seeding failed.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const slug = newCatName.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
    await adminSaveCategory({
      id: slug,
      name: newCatName.trim(),
      slug,
      description: newCatDesc.trim(),
      active: true,
      sortOrder: categories.length + 1,
    });
    setNewCatName('');
    setNewCatDesc('');
    await Promise.all([loadAll(), refreshCatalog()]);
    pushToast('Category saved.', 'success');
  };

  const handleSaveCoupon = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCouponCode.trim()) return;
    await adminSaveCoupon({
      id: newCouponCode.trim().toUpperCase(),
      code: newCouponCode.trim().toUpperCase(),
      discountType: 'percent',
      discountValue: Number(newCouponVal),
      minOrder: Number(newCouponMin),
      maxDiscount: 300,
      active: true,
      description: `${newCouponVal}% off orders above ₹${newCouponMin}`,
    });
    setNewCouponCode('');
    await loadAll();
    pushToast('Coupon saved.', 'success');
  };

  const handleCreatePayout = async (e: FormEvent) => {
    e.preventDefault();
    const f = farmers.find((x) => x.userId === payoutSellerId);
    if (!f || !Number(payoutAmount)) {
      pushToast('Select a farmer and valid payout amount.', 'error');
      return;
    }
    await adminCreatePayout(
      f.userId,
      f.farmName,
      Number(payoutAmount),
      payoutPeriod,
      payoutMethod,
      'Recorded via Admin ledger — verify bank transfer reference before marking paid.'
    );
    setPayoutAmount('');
    await loadAll();
    pushToast('Pending payout record created.', 'success');
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    await adminSaveSettings(stgForm);
    await refreshCatalog();
    pushToast('Marketplace settings updated.', 'success');
  };

  const navItems = [
    { id: 'overview', label: 'Analytics Overview', Icon: LayoutDashboard },
    { id: 'farmers', label: `Farmers (${metrics.pendingFarmers} pending)`, Icon: Sprout },
    { id: 'orders', label: `Orders & Refunds (${orders.length})`, Icon: ShoppingBag },
    { id: 'delivery', label: `Delivery Partners (${partners.length})`, Icon: Truck },
    { id: 'products', label: `Products (${products.length})`, Icon: Boxes },
    { id: 'categories', label: `Categories (${categories.length})`, Icon: BarChart3 },
    { id: 'finance', label: 'Commissions & Payouts', Icon: IndianRupee },
    { id: 'coupons', label: 'Coupons', Icon: Tag },
    { id: 'users', label: `Users (${users.length})`, Icon: Users },
    { id: 'support', label: `Support (${tickets.length})`, Icon: LifeBuoy },
    { id: 'settings', label: 'Settings & Setup', Icon: Settings },
    { id: 'audit', label: 'Audit Logs', Icon: FileText },
  ];

  return (
    <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-forest-900">
            Admin Marketplace Console
          </h1>
          <p className="text-sm text-charcoal-500 mt-0.5">
            Verify farmers, manage orders, configure commissions, and oversee AgriMart operations.
          </p>
        </div>

        <button
          type="button"
          disabled={seeding}
          onClick={() => void handleSeed()}
          className="px-4 py-2.5 rounded-xl bg-harvest-500 hover:bg-harvest-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 transition-all active:scale-[0.98]"
        >
          {seeding ? 'Populating...' : 'Seed Starter Catalog (13 Cats · 3 Farms · 8 Items)'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[252px_1fr] gap-8 items-start">
        <aside className="bg-forest-900 text-white rounded-2xl p-3 space-y-1 shadow-md lg:sticky lg:top-24">
          <div className="px-3.5 py-2.5 mb-1 border-b border-white/10">
            <p className="text-xs font-semibold text-mint-100">Admin Navigation</p>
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
          {loading ? (
            <div className="h-64 bg-canvas-50 rounded-2xl animate-pulse" />
          ) : (
            <>
              {tab === 'overview' && (
                <>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                      { label: 'Total Customers', value: metrics.totalCustomers },
                      { label: 'Approved / Total Farmers', value: `${metrics.approvedFarmers} / ${metrics.totalFarmers}` },
                      { label: 'Pending Approvals', value: metrics.pendingFarmers },
                      { label: 'Active / Total Products', value: `${metrics.activeProducts} / ${metrics.totalProducts}` },
                      { label: 'Total Orders', value: metrics.totalOrders },
                      { label: 'Total Revenue', value: `₹${metrics.totalRevenue.toFixed(0)}` },
                      { label: 'Marketplace Commission', value: `₹${metrics.totalCommission.toFixed(0)}` },
                      { label: 'Pending Payments / Returns', value: `${metrics.pendingPayments} / ${metrics.refundRequests}` },
                    ].map((k) => (
                      <div key={k.label} className="bg-white border border-border-hairline rounded-xl p-4">
                        <p className="text-xs text-charcoal-500">{k.label}</p>
                        <p className="font-display text-2xl font-bold text-charcoal-900 mt-1 tabular-nums">
                          {k.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                    <h2 className="font-display text-base font-bold">Seller Order Status Distribution</h2>
                    {statusChartData.length === 0 ? (
                      <p className="text-sm text-charcoal-500">Order fulfillment charts appear once customer orders are placed.</p>
                    ) : (
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={statusChartData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#dce5d8" />
                            <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#26352B' }} />
                            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#26352B' }} />
                            <Tooltip />
                            <Bar dataKey="count" fill="#78A85A" radius={[6, 6, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>
                </>
              )}

              {tab === 'farmers' && (
                <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                  <h2 className="font-display text-xl font-bold">Farmer Verification & Sellers</h2>
                  {farmers.length === 0 ? (
                    <p className="text-sm text-charcoal-500">No farmer registrations submitted yet.</p>
                  ) : (
                    <div className="space-y-4">
                      {farmers.map((f) => {
                        const statusLabel =
                          f.verificationStatus === 'approved'
                            ? 'Approved'
                            : f.verificationStatus === 'suspended'
                              ? 'Suspended'
                              : f.verificationStatus === 'rejected'
                                ? 'Rejected'
                                : 'Pending Approval';
                        const statusStyle =
                          f.verificationStatus === 'approved'
                            ? 'bg-fresh-50 border-fresh-600/30 text-forest-900'
                            : f.verificationStatus === 'suspended' || f.verificationStatus === 'rejected'
                              ? 'bg-red-50 border-red-200 text-red-800'
                              : 'bg-amber-50 border-amber-300 text-amber-900';
                        return (
                          <div key={f.id} className="p-4 rounded-xl bg-canvas-50 border border-border-hairline flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="text-sm space-y-1">
                              <p className="font-bold text-charcoal-900">
                                {f.farmName} <span className="text-xs font-normal text-charcoal-500">· {f.fullName}</span>
                              </p>
                              <p className="text-xs text-charcoal-500">
                                {f.farmType} · {f.village}, {f.district}, {f.state} ({f.pinCode}) · {f.mobile}
                              </p>
                              <span className={`inline-block mt-1 px-2.5 py-0.5 rounded-md border text-xs font-semibold ${statusStyle}`}>
                                {statusLabel}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void adminSetFarmerVerification(f, 'approved', 'Approved by Admin').then(() => Promise.all([loadAll(), refreshCatalog()]))}
                                className="px-3 py-1.5 rounded-lg bg-fresh-600 text-white text-xs font-semibold cursor-pointer"
                              >
                                {f.verificationStatus === 'suspended' ? 'Reactivate & Approve' : 'Approve'}
                              </button>
                              {f.verificationStatus === 'suspended' && (
                                <button
                                  type="button"
                                  onClick={() => void adminSetFarmerVerification(f, 'pending', 'Moved back to pending review by Admin').then(() => Promise.all([loadAll(), refreshCatalog()]))}
                                  className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold cursor-pointer"
                                >
                                  Move to Pending
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void adminSetFarmerVerification(f, 'rejected', 'Rejected — verify farm docs').then(loadAll)}
                                className="px-3 py-1.5 rounded-lg bg-red-700 text-white text-xs font-semibold cursor-pointer"
                              >
                                Reject
                              </button>
                              {f.verificationStatus !== 'suspended' && (
                                <button
                                  type="button"
                                  onClick={() => setPendingFarmerSuspend(f)}
                                  className="px-3 py-1.5 rounded-lg border border-border-hairline bg-white text-charcoal-700 text-xs font-semibold cursor-pointer"
                                >
                                  Suspend
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'orders' && (
                <div className="space-y-4">
                  <h2 className="font-display text-xl font-bold">Orders, Delivery Assignment & Refunds</h2>
                  {orders.length === 0 ? (
                    <p className="text-sm text-charcoal-500">No orders placed yet.</p>
                  ) : (
                    orders.map((ord) => {
                      const children = sellerOrders.filter((s) => s.mainOrderId === ord.id);
                      return (
                        <div key={ord.id} className="bg-white border border-border-hairline rounded-2xl p-5 space-y-3">
                          <div className="flex flex-wrap justify-between gap-2 pb-2 border-b border-border-hairline">
                            <div>
                              <p className="font-mono text-sm font-bold text-forest-900">{ord.orderNumber}</p>
                              <p className="text-xs text-charcoal-500">
                                {ord.customerName} ({ord.customerEmail}) · {ord.paymentMethod.toUpperCase()} ({ord.paymentStatus})
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-display font-bold tabular-nums">₹{ord.total.toFixed(2)}</span>
                              {ord.paymentStatus !== 'refunded' && (
                                <button
                                  type="button"
                                  onClick={() => void adminProcessRefund(ord).then(loadAll)}
                                  className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold cursor-pointer hover:bg-red-50"
                                >
                                  Mark Refunded
                                </button>
                              )}
                            </div>
                          </div>
                          {children.map((so) => {
                            const shp = shipments.find((x) => x.sellerOrderId === so.id);
                            return (
                              <div key={so.id} className="p-3 rounded-lg bg-canvas-50 flex flex-wrap items-center justify-between gap-3 text-xs">
                                <div>
                                  <span className="font-mono font-semibold">{so.sellerOrderNumber}</span> · {so.storeName} · <span className="font-semibold text-fresh-600">{so.status}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <select
                                    value={so.deliveryPartnerId || ''}
                                    onChange={(e) => {
                                      const dp = partners.find((x) => x.userId === e.target.value);
                                      if (dp) {
                                        void adminAssignDeliveryPartner(so, shp, dp).then(() => {
                                          pushToast(`Assigned ${dp.fullName}`, 'success');
                                          void loadAll();
                                        });
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded border border-border-hairline bg-white text-xs"
                                  >
                                    <option value="">Assign delivery partner...</option>
                                    {partners.filter((dp) => dp.verificationStatus === 'approved').map((dp) => (
                                      <option key={dp.id} value={dp.userId}>{dp.fullName} ({dp.district})</option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {tab === 'delivery' && (
                <div className="space-y-6">
                  <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="font-display text-xl font-bold text-forest-900">
                        Live Delivery Requests ({deliveryRequests.length})
                      </h2>
                      <a
                        href={EXTERNAL_DELIVERY_APP_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3.5 py-2 rounded-lg bg-harvest-500 hover:bg-harvest-600 text-white text-xs font-semibold"
                      >
                        Open Delivery Web App →
                      </a>
                    </div>
                    {deliveryRequests.length === 0 ? (
                      <p className="text-sm text-charcoal-500">No delivery requests dispatched yet.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {deliveryRequests.map((req) => (
                          <div key={req.id} className="p-3.5 rounded-xl bg-earth-50/70 border border-earth-200 flex flex-wrap justify-between items-center gap-3 text-xs">
                            <div>
                              <p className="font-mono font-bold text-forest-900">
                                {req.sellerOrderNumber} · {req.trackingCode}
                              </p>
                              <p className="text-charcoal-700 mt-0.5">
                                {req.storeName} → {req.deliveryAddress.city}, {req.deliveryAddress.district} · Fee ₹{Number(req.deliveryFee || 0).toFixed(2)}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="font-semibold text-leaf-700">
                                {formatDeliveryStatusLabel(req.status)}
                              </p>
                              <p className="text-charcoal-500">
                                {req.assignedPartnerName
                                  ? `Partner: ${req.assignedPartnerName}${req.assignedPartnerPhone ? ` (${req.assignedPartnerPhone})` : ''}`
                                  : `Open · ${req.rejectedBy.length} declined`}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                    <h2 className="font-display text-xl font-bold text-forest-900">Delivery Partner Approvals</h2>
                    {partners.length === 0 ? (
                      <p className="text-sm text-charcoal-500">No delivery partner applications yet.</p>
                    ) : (
                      partners.map((dp) => (
                        <div key={dp.id} className="p-4 rounded-xl bg-canvas-50 border border-border-hairline flex flex-wrap justify-between items-center gap-3">
                          <div className="text-sm">
                            <p className="font-bold">{dp.fullName}</p>
                            <p className="text-xs text-charcoal-500">
                              {dp.vehicleType} · {dp.district}, {dp.state} · {dp.phone} · Status: {dp.verificationStatus} · {dp.isAvailable === false ? 'Offline' : 'Available'}
                            </p>
                          </div>
                          <div className="flex gap-2">
                            <button type="button" onClick={() => void adminSetDeliveryPartnerStatus(dp, 'approved').then(loadAll)} className="px-3 py-1.5 rounded-lg bg-fresh-600 text-white text-xs font-semibold cursor-pointer">Approve</button>
                            <button type="button" onClick={() => void adminSetDeliveryPartnerStatus(dp, 'suspended').then(loadAll)} className="px-3 py-1.5 rounded-lg border border-border-hairline bg-white text-xs font-semibold cursor-pointer">Suspend</button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {tab === 'products' && (
                <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                  <h2 className="font-display text-xl font-bold">Manage Marketplace Products</h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="text-charcoal-500 border-b border-border-hairline">
                        <tr>
                          <th className="py-2 pr-4">Name</th>
                          <th className="py-2 pr-4">Store</th>
                          <th className="py-2 pr-4">Price</th>
                          <th className="py-2 pr-4">Stock</th>
                          <th className="py-2 pr-4">Status</th>
                          <th className="py-2 text-right">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline">
                        {products.map((p) => (
                          <tr key={p.id}>
                            <td className="py-2.5 pr-4 font-semibold">{p.name}</td>
                            <td className="py-2.5 pr-4">{p.storeName}</td>
                            <td className="py-2.5 pr-4 tabular-nums">₹{p.price}/{p.unit}</td>
                            <td className="py-2.5 pr-4 tabular-nums">{p.stock}</td>
                            <td className="py-2.5 pr-4 capitalize">{p.status}</td>
                            <td className="py-2.5 text-right">
                              <button type="button" onClick={() => void deleteProduct(p.id).then(() => Promise.all([loadAll(), refreshCatalog()]))} className="text-red-700 hover:underline cursor-pointer">Delete</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {tab === 'categories' && (
                <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6 items-start">
                  <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-3">
                    <h2 className="font-display text-xl font-bold">Agriculture Categories</h2>
                    {categories.map((c) => (
                      <div key={c.id} className="flex items-center justify-between py-2.5 border-b last:border-b-0 border-border-hairline text-sm">
                        <div>
                          <p className="font-semibold">{c.name}</p>
                          <p className="text-xs text-charcoal-500">{c.description}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void adminSaveCategory({ ...c, active: !c.active }).then(() => Promise.all([loadAll(), refreshCatalog()]))}
                          className={`text-xs font-semibold cursor-pointer ${c.active ? 'text-fresh-600' : 'text-charcoal-500'}`}
                        >
                          {c.active ? 'Active' : 'Disabled'}
                        </button>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={(e) => void handleSaveCategory(e)} className="bg-canvas-50 border border-border-hairline rounded-xl p-5 space-y-3">
                    <h3 className="font-display text-base font-bold">Add Category</h3>
                    <input required placeholder="Category Name" value={newCatName} onChange={(e) => setNewCatName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                    <textarea rows={2} placeholder="Short description" value={newCatDesc} onChange={(e) => setNewCatDesc(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                    <button type="submit" className="w-full py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer">Save Category</button>
                  </form>
                </div>
              )}

              {tab === 'finance' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-white border border-border-hairline rounded-xl p-5">
                      <p className="text-xs text-charcoal-500">Total Verified Payments</p>
                      <p className="font-display text-2xl font-bold tabular-nums">
                        ₹{payments.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amount, 0).toFixed(2)}
                      </p>
                    </div>
                    <div className="bg-white border border-border-hairline rounded-xl p-5">
                      <p className="text-xs text-charcoal-500">Marketplace Commission</p>
                      <p className="font-display text-2xl font-bold tabular-nums text-fresh-600">
                        ₹{metrics.totalCommission.toFixed(2)}
                      </p>
                    </div>
                    <div className="bg-white border border-border-hairline rounded-xl p-5">
                      <p className="text-xs text-charcoal-500">Current Rate</p>
                      <p className="font-display text-2xl font-bold tabular-nums">{liveSettings.commissionRatePercent}%</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6 items-start">
                    <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-3">
                      <h2 className="font-display text-base font-bold">Farmer Payout Ledger</h2>
                      <p className="text-xs text-charcoal-500">
                        Record real bank/UPI transfers with a verified payment reference ID after settlement.
                      </p>
                      {payouts.length === 0 ? (
                        <p className="text-sm text-charcoal-500">No payouts recorded yet.</p>
                      ) : (
                        payouts.map((po) => (
                          <div key={po.id} className="p-3 rounded-lg bg-canvas-50 flex flex-wrap justify-between items-center gap-2 text-xs">
                            <div>
                              <p className="font-semibold">{po.storeName} · ₹{po.amount.toFixed(2)}</p>
                              <p className="text-charcoal-500">{po.period} · {po.method} · Status: {po.status}</p>
                            </div>
                            {po.status !== 'paid' && (
                              <button
                                type="button"
                                onClick={() => void adminUpdatePayoutStatus(po.id, 'paid', `REF_${Date.now().toString(36).toUpperCase()}`).then(loadAll)}
                                className="px-3 py-1.5 rounded bg-forest-900 text-white font-semibold cursor-pointer"
                              >
                                Record Settled
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    <form onSubmit={(e) => void handleCreatePayout(e)} className="bg-canvas-50 border border-border-hairline rounded-xl p-5 space-y-3">
                      <h3 className="font-display text-base font-bold">Create Payout Entry</h3>
                      <select required value={payoutSellerId} onChange={(e) => setPayoutSellerId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm">
                        <option value="">Select Farmer...</option>
                        {farmers.map((f) => <option key={f.userId} value={f.userId}>{f.farmName}</option>)}
                      </select>
                      <input required type="number" min={1} placeholder="Amount (₹)" value={payoutAmount} onChange={(e) => setPayoutAmount(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm tabular-nums" />
                      <input required placeholder="Period" value={payoutPeriod} onChange={(e) => setPayoutPeriod(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                      <input required placeholder="Method (NEFT / UPI)" value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                      <button type="submit" className="w-full py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer">Save Pending Payout</button>
                    </form>
                  </div>
                </div>
              )}

              {tab === 'coupons' && (
                <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6 items-start">
                  <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-3">
                    <h2 className="font-display text-xl font-bold">Active & Saved Coupons</h2>
                    {coupons.map((c) => (
                      <div key={c.id} className="p-3 rounded-lg bg-canvas-50 flex justify-between items-center text-sm">
                        <div>
                          <p className="font-mono font-bold text-forest-900">{c.code}</p>
                          <p className="text-xs text-charcoal-500">{c.discountValue}{c.discountType === 'percent' ? '%' : '₹'} off · Min ₹{c.minOrder}</p>
                        </div>
                        <button type="button" onClick={() => void adminSaveCoupon({ ...c, active: !c.active }).then(loadAll)} className="text-xs font-semibold cursor-pointer text-fresh-600">
                          {c.active ? 'Active' : 'Disabled'}
                        </button>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={(e) => void handleSaveCoupon(e)} className="bg-canvas-50 border border-border-hairline rounded-xl p-5 space-y-3">
                    <h3 className="font-display text-base font-bold">Create Coupon</h3>
                    <input required placeholder="Code (e.g. FRESH15)" value={newCouponCode} onChange={(e) => setNewCouponCode(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm uppercase" />
                    <input required type="number" min={1} max={50} placeholder="Discount %" value={newCouponVal} onChange={(e) => setNewCouponVal(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                    <input required type="number" min={0} placeholder="Min Order ₹" value={newCouponMin} onChange={(e) => setNewCouponMin(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                    <button type="submit" className="w-full py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer">Save Coupon</button>
                  </form>
                </div>
              )}

              {tab === 'users' && (
                <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-xl font-bold">User Accounts</h2>
                    <p className="text-xs text-charcoal-500 mt-1">
                      Only an explicit administrator action suspends an account. Pending farmer verification is managed separately under Farmers &amp; Sellers.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="text-charcoal-500 border-b border-border-hairline">
                        <tr>
                          <th className="py-2 pr-4">Name</th>
                          <th className="py-2 pr-4">Email</th>
                          <th className="py-2 pr-4">Role</th>
                          <th className="py-2 pr-4">Account Status</th>
                          <th className="py-2">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline">
                        {users.map((u) => {
                          const isSuspended = u.status === 'suspended';
                          const isAdminUser = u.role === 'admin';
                          return (
                            <tr key={u.uid}>
                              <td className="py-2.5 pr-4 font-semibold">{u.fullName}</td>
                              <td className="py-2.5 pr-4">{u.email}</td>
                              <td className="py-2.5 pr-4 capitalize">{u.role}</td>
                              <td className="py-2.5 pr-4">
                                <span className={`inline-block px-2 py-0.5 rounded-md border font-semibold ${
                                  isSuspended
                                    ? 'bg-red-50 border-red-200 text-red-800'
                                    : 'bg-fresh-50 border-fresh-600/30 text-forest-900'
                                }`}>
                                  {isSuspended ? 'Suspended' : 'Active'}
                                </span>
                              </td>
                              <td className="py-2.5">
                                {isAdminUser ? (
                                  <span className="text-charcoal-500">Protected</span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingUserAction({
                                        user: u,
                                        nextStatus: isSuspended ? 'active' : 'suspended',
                                      })
                                    }
                                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                                      isSuspended
                                        ? 'bg-fresh-600 text-white hover:bg-forest-900'
                                        : 'border border-red-200 bg-white text-red-700 hover:bg-red-50'
                                    }`}
                                  >
                                    {isSuspended ? 'Reactivate' : 'Suspend'}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {tab === 'support' && (
                <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                  <h2 className="font-display text-xl font-bold">Customer Support Tickets</h2>
                  {tickets.length === 0 ? (
                    <p className="text-sm text-charcoal-500">No support tickets yet.</p>
                  ) : (
                    tickets.map((t) => (
                      <div key={t.id} className="p-4 rounded-xl bg-canvas-50 space-y-2 text-sm">
                        <div className="flex justify-between">
                          <span className="font-bold">{t.subject} <span className="font-normal text-xs text-charcoal-500">· {t.userName}</span></span>
                          <span className="text-xs font-semibold capitalize text-fresh-600">{t.status}</span>
                        </div>
                        <p className="text-xs text-charcoal-700">{t.message}</p>
                        <div className="flex gap-2">
                          <input
                            placeholder="Write reply..."
                            value={ticketReplies[t.id] ?? t.adminReply ?? ''}
                            onChange={(e) => setTicketReplies((prev) => ({ ...prev, [t.id]: e.target.value }))}
                            className="flex-1 px-3 py-1.5 rounded-lg border border-border-hairline bg-white text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void adminReplyTicket(t.id, 'resolved', ticketReplies[t.id] || '').then(loadAll)}
                            className="px-3 py-1.5 rounded-lg bg-forest-900 text-white text-xs font-semibold cursor-pointer"
                          >
                            Resolve
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'settings' && (
                <form onSubmit={(e) => void handleSaveSettings(e)} className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4 max-w-2xl">
                  <h2 className="font-display text-xl font-bold">Marketplace Settings & Banners</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold">Commission %</label>
                      <input type="number" step="0.5" min={0} max={50} value={stgForm.commissionRatePercent} onChange={(e) => setStgForm({ ...stgForm, commissionRatePercent: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-border-hairline text-sm tabular-nums" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold">Tax / GST %</label>
                      <input type="number" step="0.5" min={0} max={40} value={stgForm.taxRatePercent} onChange={(e) => setStgForm({ ...stgForm, taxRatePercent: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-border-hairline text-sm tabular-nums" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold">Free Ship ₹</label>
                      <input type="number" min={0} value={stgForm.freeShippingThreshold} onChange={(e) => setStgForm({ ...stgForm, freeShippingThreshold: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-border-hairline text-sm tabular-nums" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold">Ship Fee ₹</label>
                      <input type="number" min={0} value={stgForm.defaultShippingFee} onChange={(e) => setStgForm({ ...stgForm, defaultShippingFee: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-border-hairline text-sm tabular-nums" />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={stgForm.codEnabled} onChange={(e) => setStgForm({ ...stgForm, codEnabled: e.target.checked })} className="w-4 h-4 accent-forest-900" />
                    Enable Cash on Delivery (COD) at checkout
                  </label>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">Homepage Hero Title</label>
                    <input value={stgForm.heroTitle || ''} onChange={(e) => setStgForm({ ...stgForm, heroTitle: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-border-hairline text-sm" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">Homepage Hero Subtitle</label>
                    <textarea rows={2} value={stgForm.heroSubtitle || ''} onChange={(e) => setStgForm({ ...stgForm, heroSubtitle: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-border-hairline text-sm" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">Top Promo Banner Text</label>
                    <input value={stgForm.promoBanner || ''} onChange={(e) => setStgForm({ ...stgForm, promoBanner: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-border-hairline text-sm" />
                  </div>
                  <button type="submit" className="px-6 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer">Save Settings</button>
                </form>
              )}

              {tab === 'audit' && (
                <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-3">
                  <h2 className="font-display text-xl font-bold">Audit Logs</h2>
                  {auditLogs.length === 0 ? (
                    <p className="text-sm text-charcoal-500">Privileged admin actions are logged here automatically.</p>
                  ) : (
                    auditLogs.map((a) => (
                      <div key={a.id} className="py-2.5 border-b last:border-b-0 border-border-hairline text-xs flex flex-wrap justify-between gap-2">
                        <div>
                          <span className="font-mono font-semibold text-forest-900">{a.action}</span>
                          <span className="mx-1.5 text-charcoal-500">·</span>
                          <span>{a.summary}</span>
                        </div>
                        <span className="text-charcoal-500">{a.actorEmail}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {pendingUserAction && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-border-hairline rounded-2xl p-6 max-w-md w-full space-y-4 shadow-xl">
            <h3 className="font-display text-lg font-bold text-charcoal-900">
              {pendingUserAction.nextStatus === 'suspended' ? 'Confirm Account Suspension' : 'Confirm Account Reactivation'}
            </h3>
            <p className="text-sm text-charcoal-600 leading-relaxed">
              {pendingUserAction.nextStatus === 'suspended'
                ? `Suspend ${pendingUserAction.user.fullName} (${pendingUserAction.user.email})? They will be blocked from signing in until reactivated by an administrator.`
                : `Reactivate ${pendingUserAction.user.fullName} (${pendingUserAction.user.email})? They will regain account sign-in access.`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setPendingUserAction(null)}
                className="px-4 py-2 rounded-lg border border-border-hairline text-xs font-semibold text-charcoal-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => {
                  const target = pendingUserAction;
                  setActionBusy(true);
                  void adminUpdateUserRoleOrStatus(target.user, { status: target.nextStatus })
                    .then(() => loadAll())
                    .then(() => {
                      pushToast(
                        target.nextStatus === 'suspended'
                          ? `${target.user.fullName} suspended.`
                          : `${target.user.fullName} reactivated.`,
                        'success'
                      );
                      setPendingUserAction(null);
                    })
                    .finally(() => setActionBusy(false));
                }}
                className={`px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50 ${
                  pendingUserAction.nextStatus === 'suspended' ? 'bg-red-700' : 'bg-fresh-600'
                }`}
              >
                {pendingUserAction.nextStatus === 'suspended' ? 'Suspend Account' : 'Reactivate Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingFarmerSuspend && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-border-hairline rounded-2xl p-6 max-w-md w-full space-y-4 shadow-xl">
            <h3 className="font-display text-lg font-bold text-charcoal-900">
              Confirm Farmer Suspension
            </h3>
            <p className="text-sm text-charcoal-600 leading-relaxed">
              Suspend farm store <strong>{pendingFarmerSuspend.farmName}</strong> ({pendingFarmerSuspend.fullName})? The farmer will see an Account Suspended screen until an administrator reactivates or approves their store.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setPendingFarmerSuspend(null)}
                className="px-4 py-2 rounded-lg border border-border-hairline text-xs font-semibold text-charcoal-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => {
                  const target = pendingFarmerSuspend;
                  setActionBusy(true);
                  void adminSetFarmerVerification(target, 'suspended', 'Suspended by Admin')
                    .then(() => Promise.all([loadAll(), refreshCatalog()]))
                    .then(() => {
                      pushToast(`${target.farmName} suspended.`, 'success');
                      setPendingFarmerSuspend(null);
                    })
                    .finally(() => setActionBusy(false));
                }}
                className="px-4 py-2 rounded-lg bg-red-700 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                Suspend Farmer
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
