import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Archive,
  BarChart3,
  Boxes,
  FileDown,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  LayoutDashboard,
  LifeBuoy,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Sprout,
  Tag,
  Trash2,
  Truck,
  Users,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DashboardSidebar, type SidebarEntry } from '../components/DashboardSidebar';
import { auth } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  adminAssignDeliveryPartner,
  adminCreatePayout,
  adminDeleteCategory,
  adminDeleteUserAccount,
  adminProcessRefund,
  adminReplyTicket,
  adminSaveCategory,
  adminSaveCoupon,
  adminSaveSettings,
  adminSetDeliveryPartnerStatus,
  adminSetFarmerVerification,
  adminUpdatePayoutStatus,
  adminUpdateUserRoleOrStatus,
  archiveProduct,
  CATEGORY_DELETE_ASSOCIATED_ERROR,
  CATEGORY_DELETE_FAILED_ERROR,
  countProductsInCategory,
  deleteProduct,
  deleteProductImageAsset,
  fetchAdminCollection,
  seedStarterCatalog,
  subscribeAdminProducts,
  subscribeCategories,
  subscribeDeliveryPartnersForAdmin,
  subscribeFarmerProfilesForAdmin,
  subscribeOrdersForAdmin,
  subscribeSellerOrdersForAdmin,
  subscribeUsersForAdmin,
  updateProduct,
} from '../services/marketplaceService';
import {
  exportAdminReportCsv,
  exportAdminReportPdf,
  type AdminReportPayload,
} from '../utils/pdfExport';
import {
  EXTERNAL_DELIVERY_APP_URL,
  formatDeliveryStatusLabel,
  subscribeAllDeliveryAssignmentsForAdmin,
  subscribeAllDeliveryRequestsForAdmin,
} from '../services/deliveryService';
import type {
  AppRoute,
  AuditLog,
  Category,
  CommissionRecord,
  Coupon,
  DeliveryAssignment,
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
  const { t } = useTranslation();
  const { firebaseUser, profile, isAdmin } = useAuth();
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
  const [deliveryAssignments, setDeliveryAssignments] = useState<DeliveryAssignment[]>([]);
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
  const [ticketStatuses, setTicketStatuses] = useState<Record<string, SupportTicket['status']>>({});
  const [pendingUserAction, setPendingUserAction] = useState<{
    user: UserProfile & { id: string };
    nextStatus: 'active' | 'suspended';
  } | null>(null);
  const [pendingUserDelete, setPendingUserDelete] = useState<(UserProfile & { id: string }) | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [pendingFarmerSuspend, setPendingFarmerSuspend] = useState<(FarmerProfile & { id: string }) | null>(null);
  const [pendingProductDelete, setPendingProductDelete] = useState<Product | null>(null);
  const [pendingCategoryDelete, setPendingCategoryDelete] = useState<{
    category: Category;
    productCount: number;
    checking: boolean;
  } | null>(null);
  const [deletingCategory, setDeletingCategory] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [productSearch, setProductSearch] = useState('');
  const [productStatusFilter, setProductStatusFilter] = useState('all');
  const [reportRange, setReportRange] = useState<'all' | '7d' | '30d' | '90d' | 'year'>('all');
  const [actionBusy, setActionBusy] = useState(false);
  const [farmersLoadError, setFarmersLoadError] = useState('');
  const [usersLoadError, setUsersLoadError] = useState('');
  const [deliveryPartnersLoadError, setDeliveryPartnersLoadError] = useState('');
  const [deliveryRequestsLoadError, setDeliveryRequestsLoadError] = useState('');
  const [deliveryAssignmentsLoadError, setDeliveryAssignmentsLoadError] = useState('');
  const [farmerActionUid, setFarmerActionUid] = useState<string | null>(null);
  const [farmerActionError, setFarmerActionError] = useState('');
  const [partnerActionId, setPartnerActionId] = useState<string | null>(null);
  const [partnerActionError, setPartnerActionError] = useState('');
  const [liveSubKey, setLiveSubKey] = useState(0);

  const duplicateAccountWarnings = useMemo(() => {
    const emailMap = new Map<string, Array<UserProfile & { id: string }>>();
    for (const u of users) {
      const normalized = (u.email || '').trim().toLowerCase();
      if (!normalized) continue;
      const list = emailMap.get(normalized) || [];
      list.push(u);
      emailMap.set(normalized, list);
    }
    const duplicateEmails = Array.from(emailMap.entries()).filter(([, list]) => list.length > 1);
    const farmerProfileUids = new Set(farmers.map((f) => f.userId));
    const partnerUids = new Set(partners.map((dp) => dp.userId));
    const roleMismatches = users.filter((u) => {
      if (u.role === 'farmer' && !farmerProfileUids.has(u.uid)) return true;
      if (u.role === 'delivery' && !partnerUids.has(u.uid)) return true;
      return false;
    });
    return { duplicateEmails, roleMismatches };
  }, [users, farmers, partners]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [o, so, sh, pay, com, po, cp, tk, aud] = await Promise.all([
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
    const unsubCategories = subscribeCategories(
      (list) => {
        setCategories(list);
      },
      (err) => {
        console.warn('Admin categories live sync warning:', err.message);
      }
    );
    const unsubProducts = subscribeAdminProducts(
      200,
      (list) => {
        setProducts(list);
      },
      (err) => {
        console.warn('Admin products live sync warning:', err.message);
      }
    );
    return () => {
      unsubCategories();
      unsubProducts();
    };
  }, [isAdmin]);

  // Real-time listeners for farmerProfiles, users, deliveryPartners, deliveryRequests, and deliveryAssignments
  useEffect(() => {
    if (!isAdmin) return;
    setFarmersLoadError('');
    setUsersLoadError('');
    setDeliveryPartnersLoadError('');
    setDeliveryRequestsLoadError('');
    setDeliveryAssignmentsLoadError('');

    const unsubFarmers = subscribeFarmerProfilesForAdmin(
      (list) => {
        setFarmers(list);
        setFarmersLoadError('');
      },
      (err) => {
        setFarmersLoadError(err.message || 'Unable to load farmer verification records.');
      }
    );
    const unsubUsers = subscribeUsersForAdmin(
      (list) => {
        setUsers(list);
        setUsersLoadError('');
      },
      (err) => {
        setUsersLoadError(err.message || 'Unable to load user accounts.');
      }
    );
    const unsubPartners = subscribeDeliveryPartnersForAdmin(
      (list) => {
        setPartners(list);
        setDeliveryPartnersLoadError('');
      },
      (err) => {
        setDeliveryPartnersLoadError(
          err.message || 'Missing or insufficient permissions for deliveryPartners.'
        );
      }
    );
    const unsubDeliveryRequests = subscribeAllDeliveryRequestsForAdmin(
      (list) => {
        setDeliveryRequests(list);
        setDeliveryRequestsLoadError('');
      },
      (err) => {
        setDeliveryRequestsLoadError(
          err.message || 'Missing or insufficient permissions for deliveryRequests.'
        );
      }
    );
    const unsubDeliveryAssignments = subscribeAllDeliveryAssignmentsForAdmin(
      (list) => {
        setDeliveryAssignments(list);
        setDeliveryAssignmentsLoadError('');
      },
      (err) => {
        setDeliveryAssignmentsLoadError(
          err.message || 'Missing or insufficient permissions for deliveryAssignments.'
        );
      }
    );
    const unsubOrders = subscribeOrdersForAdmin(
      (list) => {
        setOrders(list);
      },
      (err) => {
        console.warn('Admin orders live sync warning:', err.message);
      }
    );
    const unsubSellerOrders = subscribeSellerOrdersForAdmin(
      (list) => {
        setSellerOrders(list);
      },
      (err) => {
        console.warn('Admin sellerOrders live sync warning:', err.message);
      }
    );
    return () => {
      unsubFarmers();
      unsubUsers();
      unsubPartners();
      unsubDeliveryRequests();
      unsubDeliveryAssignments();
      unsubOrders();
      unsubSellerOrders();
    };
  }, [isAdmin, liveSubKey]);

  useEffect(() => {
    setStgForm(liveSettings);
  }, [liveSettings]);

  const metrics = useMemo(() => {
    const totalRevenue = orders.reduce((s, o) => s + (o.total || 0), 0);
    const totalCommission = commissions.reduce((s, c) => s + (c.commissionAmount || 0), 0);
    const pendingFarmers = farmers.filter((f) => f.verificationStatus === 'pending').length;
    const approvedFarmers = farmers.filter((f) => f.verificationStatus === 'approved').length;
    const pendingPartners = partners.filter((dp) => dp.verificationStatus === 'pending').length;
    const approvedPartners = partners.filter((dp) => dp.verificationStatus === 'approved').length;
    const activeProducts = products.filter((p) => p.status === 'active').length;
    const pendingPayments = orders.filter((o) => o.paymentStatus === 'pending').length;
    const refundRequests = sellerOrders.filter((s) => s.status === 'Return Requested').length;
    return {
      totalCustomers: users.filter((u) => u.role === 'customer').length,
      totalFarmers: farmers.length,
      pendingFarmers,
      approvedFarmers,
      totalPartners: partners.length,
      pendingPartners,
      approvedPartners,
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

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (
        q &&
        !u.fullName.toLowerCase().includes(q) &&
        !u.email.toLowerCase().includes(q) &&
        !(u.phone || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [users, userSearch, userRoleFilter]);

  const filteredAdminProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (productStatusFilter !== 'all' && p.status !== productStatusFilter) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.storeName.toLowerCase().includes(q) &&
        !p.categoryName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [products, productSearch, productStatusFilter]);

  const reportPayload: AdminReportPayload = useMemo(() => {
    const nowSec = Math.floor(Date.now() / 1000);
    const rangeStartSec =
      reportRange === '7d'
        ? nowSec - 7 * 86400
        : reportRange === '30d'
          ? nowSec - 30 * 86400
          : reportRange === '90d'
            ? nowSec - 90 * 86400
            : reportRange === 'year'
              ? Math.floor(new Date(new Date().getFullYear(), 0, 1).getTime() / 1000)
              : 0;

    const rangeLabel =
      reportRange === '7d'
        ? 'Last 7 Days'
        : reportRange === '30d'
          ? 'Last 30 Days'
          : reportRange === '90d'
            ? 'Last 90 Days'
            : reportRange === 'year'
              ? `Year ${new Date().getFullYear()}`
              : 'All Time';

    const scopedOrders = orders.filter((o) => (o.createdAt?.seconds || nowSec) >= rangeStartSec);
    const scopedSellerOrders = sellerOrders.filter(
      (s) => (s.createdAt?.seconds || nowSec) >= rangeStartSec
    );

    const completedOrders = scopedOrders.filter(
      (o) => o.orderStatus === 'Delivered' || o.deliveryStatus === 'delivered'
    ).length;
    const cancelledOrders = scopedOrders.filter(
      (o) => o.orderStatus === 'Cancelled' || o.deliveryStatus === 'cancelled'
    ).length;
    const totalRevenue = scopedOrders
      .filter((o) => o.orderStatus !== 'Cancelled')
      .reduce((sum, o) => sum + Number(o.total || 0), 0);

    const monthlyMap = new Map<string, { month: string; revenue: number; orders: number; sortKey: number }>();
    for (const o of scopedOrders) {
      if (o.orderStatus === 'Cancelled') continue;
      const d = o.createdAt?.seconds ? new Date(o.createdAt.seconds * 1000) : new Date();
      const sortKey = d.getFullYear() * 100 + d.getMonth();
      const label = d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
      const prev = monthlyMap.get(label) || { month: label, revenue: 0, orders: 0, sortKey };
      prev.revenue += Number(o.total || 0);
      prev.orders += 1;
      monthlyMap.set(label, prev);
    }
    const monthlySales = Array.from(monthlyMap.values())
      .sort((a, b) => a.sortKey - b.sortKey)
      .map(({ month, revenue, orders: ordCnt }) => ({
        month,
        revenue: Number(revenue.toFixed(2)),
        orders: ordCnt,
      }));

    const prodMap = new Map<string, { name: string; sold: number; revenue: number }>();
    const catMap = new Map<string, { category: string; revenue: number; count: number }>();
    const productCatLookup = new Map(products.map((p) => [p.id, p.categoryName]));

    for (const so of scopedSellerOrders) {
      if (so.status === 'Cancelled' || so.status === 'Refunded') continue;
      for (const item of so.items || []) {
        const pEntry = prodMap.get(item.productId) || { name: item.name, sold: 0, revenue: 0 };
        pEntry.sold += Number(item.quantity || 0);
        pEntry.revenue += Number(item.lineTotal || 0);
        prodMap.set(item.productId, pEntry);

        const catName = productCatLookup.get(item.productId) || 'General';
        const cEntry = catMap.get(catName) || { category: catName, revenue: 0, count: 0 };
        cEntry.count += Number(item.quantity || 0);
        cEntry.revenue += Number(item.lineTotal || 0);
        catMap.set(catName, cEntry);
      }
    }

    return {
      dateRangeLabel: rangeLabel,
      totalCustomers: users.filter((u) => u.role === 'customer').length,
      totalFarmers: users.filter((u) => u.role === 'farmer').length || farmers.length,
      totalProducts: products.filter((p) => p.status !== 'archived').length,
      totalOrders: scopedOrders.length,
      completedOrders,
      cancelledOrders,
      totalRevenue: Number(totalRevenue.toFixed(2)),
      monthlySales,
      bestSellers: Array.from(prodMap.values())
        .sort((a, b) => b.sold - a.sold)
        .slice(0, 10),
      categorySales: Array.from(catMap.values()).sort((a, b) => b.revenue - a.revenue),
    };
  }, [orders, sellerOrders, products, users, farmers, reportRange]);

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

  const handleRequestDeleteCategory = (category: Category) => {
    const initialCount = products.filter(
      (p) =>
        p.categoryId === category.id ||
        p.categoryName.toLowerCase() === category.name.toLowerCase()
    ).length;
    setPendingCategoryDelete({ category, productCount: initialCount, checking: true });
    void countProductsInCategory(category.id, category.name)
      .then((exactCount) => {
        setPendingCategoryDelete((prev) =>
          prev && prev.category.id === category.id
            ? { ...prev, productCount: exactCount, checking: false }
            : prev
        );
      })
      .catch(() => {
        setPendingCategoryDelete((prev) =>
          prev && prev.category.id === category.id ? { ...prev, checking: false } : prev
        );
      });
  };

  const handleConfirmDeleteCategory = async () => {
    if (!pendingCategoryDelete || !isAdmin) return;
    const { category, productCount } = pendingCategoryDelete;
    if (productCount > 0) {
      pushToast(CATEGORY_DELETE_ASSOCIATED_ERROR, 'error');
      return;
    }
    setDeletingCategory(true);
    try {
      await adminDeleteCategory(category.id, category.name);
      setPendingCategoryDelete(null);
      pushToast('Category deleted successfully.', 'success');
      void loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : CATEGORY_DELETE_FAILED_ERROR;
      if (msg === CATEGORY_DELETE_ASSOCIATED_ERROR) {
        setPendingCategoryDelete((prev) =>
          prev && prev.category.id === category.id
            ? { ...prev, productCount: Math.max(prev.productCount, 1), checking: false }
            : prev
        );
        pushToast(CATEGORY_DELETE_ASSOCIATED_ERROR, 'error');
      } else {
        pushToast(CATEGORY_DELETE_FAILED_ERROR, 'error');
      }
    } finally {
      setDeletingCategory(false);
    }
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

  const navItems: SidebarEntry[] = [
    { id: 'overview', label: t('analyticsOverview'), Icon: LayoutDashboard },
    { id: 'reports', label: t('viewReports'), Icon: FileText },
    {
      type: 'group',
      id: 'marketplace',
      label: t('navGroupMarketplace'),
      Icon: Sprout,
      badge: metrics.pendingFarmers > 0 ? metrics.pendingFarmers : undefined,
      badgeAlert: metrics.pendingFarmers > 0,
      children: [
        {
          id: 'farmers',
          label: t('farmersLabel'),
          Icon: Sprout,
          badge: metrics.pendingFarmers > 0 ? metrics.pendingFarmers : undefined,
          badgeAlert: metrics.pendingFarmers > 0,
        },
        {
          id: 'products',
          label: t('manageProducts'),
          Icon: Boxes,
          badge: products.length > 0 ? products.length : undefined,
        },
        {
          id: 'categories',
          label: t('categoriesLabel'),
          Icon: BarChart3,
          badge: categories.length > 0 ? categories.length : undefined,
        },
      ],
    },
    {
      type: 'group',
      id: 'orders-delivery',
      label: t('navGroupOrders'),
      Icon: Truck,
      badge: metrics.pendingPartners > 0 ? metrics.pendingPartners : undefined,
      badgeAlert: metrics.pendingPartners > 0,
      children: [
        {
          id: 'orders',
          label: t('ordersRefunds'),
          Icon: ShoppingBag,
          badge: orders.length > 0 ? orders.length : undefined,
        },
        {
          id: 'delivery',
          label: t('deliveryPartners'),
          Icon: Truck,
          badge: metrics.pendingPartners > 0 ? metrics.pendingPartners : partners.length,
          badgeAlert: metrics.pendingPartners > 0,
        },
      ],
    },
    {
      type: 'group',
      id: 'finance-offers',
      label: t('navGroupFinance'),
      Icon: Wallet,
      children: [
        { id: 'finance', label: t('commissionsPayouts'), Icon: IndianRupee },
        { id: 'coupons', label: t('couponsLabel'), Icon: Tag },
      ],
    },
    {
      type: 'group',
      id: 'administration',
      label: t('navGroupSystem'),
      Icon: ShieldCheck,
      children: [
        {
          id: 'users',
          label: t('manageUsers'),
          Icon: Users,
          badge: users.length > 0 ? users.length : undefined,
        },
        {
          id: 'support',
          label: t('support'),
          Icon: LifeBuoy,
          badge: tickets.length > 0 ? tickets.length : undefined,
        },
        { id: 'settings', label: t('settingsSetup'), Icon: Settings },
        { id: 'audit', label: t('auditLogs'), Icon: FileText },
      ],
    },
  ];

  return (
    <main className="max-w-[1440px] mx-auto px-4 lg:px-6 py-6 sm:py-8 overflow-x-clip">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-forest-900">
            {t('adminConsole')}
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

      <div className="flex flex-col md:flex-row gap-6 lg:gap-7 items-start min-w-0">
        <DashboardSidebar
          ariaLabel={t('adminNavigation')}
          title={t('adminNavigation')}
          subtitle={profile?.fullName || 'AgriMart Console'}
          items={navItems}
          activeId={tab}
          onSelect={(nextId) => setTab(nextId)}
          variant="embedded"
        />

        <section className="flex-1 min-w-0 w-full space-y-6 transition-all duration-300">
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
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-base font-bold">Seller Order Status Distribution</h2>
                      <button
                        type="button"
                        onClick={() => setTab('reports')}
                        className="text-xs font-semibold text-forest-900 hover:underline cursor-pointer"
                      >
                        Open Full Business Reports →
                      </button>
                    </div>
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

              {tab === 'reports' && (
                <div className="space-y-6">
                  <div className="bg-white border border-border-hairline rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-xl font-bold text-forest-900">
                        Business Reports & Analytics
                      </h2>
                      <p className="text-xs text-charcoal-500 mt-0.5">
                        Real-time metrics calculated directly from live Firestore records ({reportPayload.dateRangeLabel}).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={reportRange}
                        onChange={(e) =>
                          setReportRange(e.target.value as 'all' | '7d' | '30d' | '90d' | 'year')
                        }
                        aria-label="Report date range"
                        className="px-3 py-2 rounded-xl border border-border-hairline bg-white text-xs font-semibold cursor-pointer"
                      >
                        <option value="all">All Time</option>
                        <option value="7d">Last 7 Days</option>
                        <option value="30d">Last 30 Days</option>
                        <option value="90d">Last 90 Days</option>
                        <option value="year">This Year</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          exportAdminReportCsv(reportPayload);
                          pushToast('CSV report exported.', 'success');
                        }}
                        className="btn-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border-hairline bg-white hover:bg-fresh-50 text-xs font-semibold text-forest-900 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-fresh-600" />
                        Export CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          exportAdminReportPdf(reportPayload);
                          pushToast('PDF report downloaded.', 'success');
                        }}
                        className="btn-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        Export PDF
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                      { label: 'Registered Customers', value: reportPayload.totalCustomers },
                      { label: 'Registered Farmers', value: reportPayload.totalFarmers },
                      { label: 'Active Catalog Products', value: reportPayload.totalProducts },
                      { label: 'Total Orders', value: reportPayload.totalOrders },
                      { label: 'Completed Orders', value: reportPayload.completedOrders },
                      { label: 'Cancelled Orders', value: reportPayload.cancelledOrders },
                      { label: 'Total Sales Revenue', value: `₹${reportPayload.totalRevenue.toFixed(2)}` },
                    ].map((kpi) => (
                      <div key={kpi.label} className="bg-white border border-border-hairline rounded-xl p-4">
                        <p className="text-xs text-charcoal-500">{kpi.label}</p>
                        <p className="font-display text-2xl font-bold text-forest-900 mt-1 tabular-nums">
                          {kpi.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                    <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                      <h3 className="font-display text-base font-bold text-forest-900">
                        Monthly Sales Revenue
                      </h3>
                      {reportPayload.monthlySales.length === 0 ? (
                        <p className="text-xs text-charcoal-500 py-8 text-center">
                          No completed or confirmed orders in this date range yet.
                        </p>
                      ) : (
                        <div className="h-64 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={reportPayload.monthlySales}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#dce5d8" />
                              <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#26352B' }} />
                              <YAxis tick={{ fontSize: 11, fill: '#26352B' }} />
                              <Tooltip />
                              <Bar dataKey="revenue" name="Revenue (₹)" fill="#174D32" radius={[6, 6, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>

                    <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                      <h3 className="font-display text-base font-bold text-forest-900">
                        Category-Wise Sales
                      </h3>
                      {reportPayload.categorySales.length === 0 ? (
                        <p className="text-xs text-charcoal-500 py-8 text-center">
                          No category sales recorded in this date range yet.
                        </p>
                      ) : (
                        <div className="h-64 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={reportPayload.categorySales}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#dce5d8" />
                              <XAxis dataKey="category" tick={{ fontSize: 10, fill: '#26352B' }} />
                              <YAxis tick={{ fontSize: 11, fill: '#26352B' }} />
                              <Tooltip />
                              <Bar dataKey="revenue" name="Sales (₹)" fill="#78A85A" radius={[6, 6, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                    <h3 className="font-display text-base font-bold text-forest-900">
                      Best-Selling Products
                    </h3>
                    {reportPayload.bestSellers.length === 0 ? (
                      <p className="text-xs text-charcoal-500">
                        No product sales recorded in this date range yet.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="text-charcoal-500 border-b border-border-hairline">
                            <tr>
                              <th className="py-2 pr-4">Product</th>
                              <th className="py-2 pr-4">Units Sold</th>
                              <th className="py-2 text-right">Revenue</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border-hairline tabular-nums">
                            {reportPayload.bestSellers.map((p) => (
                              <tr key={p.name}>
                                <td className="py-2.5 pr-4 font-semibold text-charcoal-900">
                                  {p.name}
                                </td>
                                <td className="py-2.5 pr-4">{p.sold}</td>
                                <td className="py-2.5 text-right font-semibold text-forest-900">
                                  ₹{p.revenue.toFixed(2)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === 'farmers' && (() => {
                const formatDate = (ts?: { seconds?: number } | null): string => {
                  if (!ts || typeof ts.seconds !== 'number') return 'Date pending';
                  return new Date(ts.seconds * 1000).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  });
                };

                const userByUid = new Map(users.map((u) => [u.uid, u]));
                const farmerProfileUids = new Set(farmers.map((f) => f.userId));
                const missingProfileFarmers = users.filter(
                  (u) => u.role === 'farmer' && !farmerProfileUids.has(u.uid)
                );

                const sortedFarmers = [...farmers].sort((a, b) => {
                  const priority = (st: FarmerProfile['verificationStatus']) =>
                    st === 'pending' ? 0 : st === 'rejected' ? 1 : st === 'approved' ? 2 : 3;
                  const diff = priority(a.verificationStatus) - priority(b.verificationStatus);
                  if (diff !== 0) return diff;
                  return (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0);
                });

                const handleFarmerDecision = async (
                  farmer: FarmerProfile & { id: string },
                  nextStatus: FarmerProfile['verificationStatus'],
                  note: string
                ) => {
                  setFarmerActionError('');
                  setFarmerActionUid(farmer.userId);
                  try {
                    await adminSetFarmerVerification(farmer, nextStatus, note);
                    await refreshCatalog();
                    pushToast(
                      `${farmer.farmName} marked ${nextStatus}.`,
                      nextStatus === 'approved' ? 'success' : 'info'
                    );
                  } catch (err) {
                    const msg =
                      err instanceof Error
                        ? err.message
                        : `Failed to update verification status for ${farmer.farmName}.`;
                    setFarmerActionError(msg);
                    pushToast(`Could not update ${farmer.farmName}: check permissions.`, 'error');
                  } finally {
                    setFarmerActionUid(null);
                  }
                };

                return (
                  <div className="space-y-5">
                    <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="font-display text-xl font-bold text-charcoal-900">
                            Farmer Verification &amp; Sellers
                          </h2>
                          <p className="text-xs text-charcoal-500 mt-0.5">
                            Live Firestore updates · {metrics.pendingFarmers} pending · {metrics.approvedFarmers} approved · {farmers.length} total applications
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLiveSubKey((k) => k + 1)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-hairline bg-white hover:bg-canvas-50 text-xs font-semibold text-charcoal-700 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Refresh Live Sync
                        </button>
                      </div>

                      {farmerActionError && (
                        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2.5">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <p className="font-semibold">Unable to update farmer verification status</p>
                            <p className="break-all">{farmerActionError}</p>
                          </div>
                        </div>
                      )}

                      {farmersLoadError ? (
                        <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 space-y-3">
                          <div className="flex items-start gap-2.5">
                            <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                            <div className="space-y-1">
                              <p className="font-bold">Failed to load farmer verification records</p>
                              <p className="text-xs text-red-800 break-all">
                                Firestore denied or could not complete the read on <code>farmerProfiles</code>: {farmersLoadError}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setLiveSubKey((k) => k + 1)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Retry Connection
                          </button>
                        </div>
                      ) : sortedFarmers.length === 0 ? (
                        <div className="p-5 rounded-xl bg-canvas-50 border border-border-hairline text-sm text-charcoal-600 space-y-1">
                          <p className="font-semibold text-charcoal-900">
                            No completed farmer verification records found in <code>farmerProfiles</code>.
                          </p>
                          <p className="text-xs text-charcoal-500">
                            {missingProfileFarmers.length > 0
                              ? `${missingProfileFarmers.length} registered farmer account(s) are listed below without submitted farm verification details.`
                              : 'Newly registered farmers will appear here automatically once they submit their farm verification details.'}
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {sortedFarmers.map((f) => {
                            const linkedUser = userByUid.get(f.userId);
                            const accountStatus = linkedUser?.status;
                            const isRowBusy = farmerActionUid === f.userId;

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
                              <div
                                key={f.id}
                                className="p-4 rounded-xl bg-canvas-50 border border-border-hairline flex flex-col lg:flex-row lg:items-start justify-between gap-4"
                              >
                                <div className="text-sm space-y-1.5 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-bold text-charcoal-900">{f.farmName}</p>
                                    <span className="text-xs font-medium text-charcoal-600">
                                      · {f.fullName}
                                    </span>
                                    <span className={`inline-block px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${statusStyle}`}>
                                      Verification: {statusLabel}
                                    </span>
                                    <span
                                      className={`inline-block px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${
                                        accountStatus === 'suspended'
                                          ? 'bg-red-50 border-red-200 text-red-800'
                                          : accountStatus === 'active'
                                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                            : 'bg-white border-border-hairline text-charcoal-600'
                                      }`}
                                    >
                                      Account: {accountStatus === 'suspended' ? 'Suspended' : accountStatus === 'active' ? 'Active' : 'Unlinked'}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-charcoal-700 pt-1">
                                    <p>
                                      <span className="font-semibold text-charcoal-900">Email:</span>{' '}
                                      {f.email || linkedUser?.email || 'Not provided'}
                                    </p>
                                    <p>
                                      <span className="font-semibold text-charcoal-900">Mobile:</span>{' '}
                                      {f.mobile || linkedUser?.phone || 'Not provided'}
                                    </p>
                                    <p className="sm:col-span-2">
                                      <span className="font-semibold text-charcoal-900">Farm Address:</span>{' '}
                                      {f.farmAddress ? `${f.farmAddress}, ` : ''}
                                      {f.village}, {f.district}, {f.state} ({f.pinCode})
                                    </p>
                                    <p>
                                      <span className="font-semibold text-charcoal-900">Farm Type:</span>{' '}
                                      {f.farmType}
                                    </p>
                                    <p>
                                      <span className="font-semibold text-charcoal-900">Registered:</span>{' '}
                                      {formatDate(f.createdAt)}
                                    </p>
                                  </div>

                                  {f.documentName && (
                                    <p className="text-xs text-charcoal-600">
                                      <span className="font-semibold text-charcoal-900">Document:</span>{' '}
                                      {f.documentUrl ? (
                                        <a
                                          href={f.documentUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="text-forest-900 underline font-medium"
                                        >
                                          {f.documentName}
                                        </a>
                                      ) : (
                                        f.documentName
                                      )}
                                    </p>
                                  )}

                                  {f.adminNote && (
                                    <p className="text-xs text-charcoal-600 italic">
                                      Admin note: {f.adminNote}
                                    </p>
                                  )}
                                </div>

                                <div className="flex flex-wrap gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={isRowBusy || f.verificationStatus === 'approved'}
                                    onClick={() =>
                                      void handleFarmerDecision(f, 'approved', 'Approved by Admin')
                                    }
                                    className="px-3 py-1.5 rounded-lg bg-fresh-600 hover:bg-forest-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                                  >
                                    {isRowBusy
                                      ? 'Saving...'
                                      : f.verificationStatus === 'suspended'
                                        ? 'Reactivate & Approve'
                                        : 'Approve'}
                                  </button>
                                  {(f.verificationStatus === 'suspended' || f.verificationStatus === 'rejected') && (
                                    <button
                                      type="button"
                                      disabled={isRowBusy}
                                      onClick={() =>
                                        void handleFarmerDecision(
                                          f,
                                          'pending',
                                          'Moved back to pending review by Admin'
                                        )
                                      }
                                      className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold cursor-pointer disabled:opacity-45"
                                    >
                                      Move to Pending
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isRowBusy || f.verificationStatus === 'rejected'}
                                    onClick={() =>
                                      void handleFarmerDecision(
                                        f,
                                        'rejected',
                                        'Rejected — please review and verify farm details'
                                      )
                                    }
                                    className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                                  >
                                    Reject
                                  </button>
                                  {f.verificationStatus !== 'suspended' && (
                                    <button
                                      type="button"
                                      disabled={isRowBusy}
                                      onClick={() => setPendingFarmerSuspend(f)}
                                      className="px-3 py-1.5 rounded-lg border border-border-hairline bg-white hover:bg-canvas-100 text-charcoal-700 text-xs font-semibold cursor-pointer disabled:opacity-45"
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

                    {(usersLoadError || missingProfileFarmers.length > 0) && (
                      <div className="bg-white border border-amber-300 rounded-2xl p-6 space-y-3">
                        <div className="flex items-start gap-2.5">
                          <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                          <div>
                            <h3 className="font-display text-base font-bold text-charcoal-900">
                              Farmer Accounts Missing Verification Profile ({missingProfileFarmers.length})
                            </h3>
                            <p className="text-xs text-charcoal-600 mt-0.5">
                              These user accounts have <code>role: farmer</code> in <code>users</code>, but do not yet have a corresponding <code>farmerProfiles</code> document. No farm details have been invented; ask the farmer to sign in and complete their Farm Verification form inside the Farmer Dashboard.
                            </p>
                          </div>
                        </div>

                        {usersLoadError && (
                          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 break-all">
                            Users listener error: {usersLoadError}
                          </div>
                        )}

                        {missingProfileFarmers.length > 0 && (
                          <div className="space-y-2.5">
                            {missingProfileFarmers.map((u) => (
                              <div
                                key={u.uid}
                                className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                              >
                                <div className="space-y-1">
                                  <p className="font-bold text-charcoal-900">
                                    {u.fullName}{' '}
                                    <span className="font-normal text-charcoal-600">· {u.email}</span>
                                  </p>
                                  <p className="text-charcoal-700">
                                    Mobile: {u.phone || 'Not provided'} · Registered: {formatDate(u.createdAt)} · UID: <span className="font-mono">{u.uid}</span>
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-2 shrink-0">
                                  <span className="px-2.5 py-0.5 rounded-md border border-amber-300 bg-white text-amber-900 font-semibold">
                                    Verification: Missing Record
                                  </span>
                                  <span
                                    className={`px-2.5 py-0.5 rounded-md border font-semibold ${
                                      u.status === 'suspended'
                                        ? 'border-red-200 bg-red-50 text-red-800'
                                        : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                    }`}
                                  >
                                    Account: {u.status === 'suspended' ? 'Suspended' : 'Active'}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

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
                                        void adminAssignDeliveryPartner(so, shp, dp)
                                          .then(() => {
                                            pushToast(`Assigned ${dp.fullName}`, 'success');
                                            void loadAll();
                                          })
                                          .catch((err) => {
                                            pushToast(
                                              err instanceof Error
                                                ? err.message
                                                : `Failed to assign ${dp.fullName}.`,
                                              'error'
                                            );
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

              {tab === 'delivery' && (() => {
                const sortedPartners = [...partners].sort((a, b) => {
                  const rank: Record<string, number> = {
                    pending: 0,
                    approved: 1,
                    rejected: 2,
                    suspended: 3,
                  };
                  const diff = (rank[a.verificationStatus] ?? 4) - (rank[b.verificationStatus] ?? 4);
                  if (diff !== 0) return diff;
                  return (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0);
                });

                const handlePartnerDecision = async (
                  dp: DeliveryPartner,
                  nextStatus: DeliveryPartner['verificationStatus']
                ) => {
                  const targetId = dp.id || dp.userId;
                  setPartnerActionError('');
                  setPartnerActionId(targetId);
                  try {
                    await adminSetDeliveryPartnerStatus(dp, nextStatus);
                    pushToast(
                      `${dp.fullName} marked ${nextStatus}.`,
                      nextStatus === 'approved' ? 'success' : 'info'
                    );
                  } catch (err) {
                    const msg =
                      err instanceof Error
                        ? err.message
                        : `Failed to update verification status for ${dp.fullName}.`;
                    setPartnerActionError(msg);
                    pushToast(`Could not update ${dp.fullName}: check permissions.`, 'error');
                  } finally {
                    setPartnerActionId(null);
                  }
                };

                return (
                  <div className="space-y-6">
                    <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="font-display text-xl font-bold text-forest-900">
                            Live Delivery Requests ({deliveryRequests.length})
                          </h2>
                          <p className="text-xs text-charcoal-500 mt-0.5">
                            Live Firestore updates · {deliveryRequests.filter((r) => r.status === 'pending').length} open · {deliveryRequests.filter((r) => r.status !== 'pending' && r.status !== 'delivered' && r.status !== 'cancelled').length} in progress
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setLiveSubKey((k) => k + 1)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border-hairline bg-white hover:bg-canvas-50 text-xs font-semibold text-charcoal-700 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Refresh Live Sync
                          </button>
                          <a
                            href={EXTERNAL_DELIVERY_APP_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3.5 py-2 rounded-lg bg-harvest-500 hover:bg-harvest-600 text-white text-xs font-semibold"
                          >
                            Open Delivery Web App →
                          </a>
                        </div>
                      </div>

                      {deliveryRequestsLoadError ? (
                        <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 space-y-3">
                          <div className="flex items-start gap-2.5">
                            <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                            <div className="space-y-1">
                              <p className="font-bold">Failed to load live delivery requests</p>
                              <p className="text-xs text-red-800 break-all">
                                Firestore denied or could not complete the read on <code>deliveryRequests</code>: {deliveryRequestsLoadError}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setLiveSubKey((k) => k + 1)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Retry Connection
                          </button>
                        </div>
                      ) : deliveryRequests.length === 0 ? (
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
                      <div>
                        <h2 className="font-display text-xl font-bold text-forest-900">
                          Assigned Deliveries ({deliveryAssignments.length})
                        </h2>
                        <p className="text-xs text-charcoal-500 mt-0.5">
                          Real-time status from <code>deliveryAssignments</code>
                        </p>
                      </div>

                      {deliveryAssignmentsLoadError ? (
                        <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 space-y-3">
                          <div className="flex items-start gap-2.5">
                            <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                            <div className="space-y-1">
                              <p className="font-bold">Failed to load assigned deliveries</p>
                              <p className="text-xs text-red-800 break-all">
                                Firestore denied or could not complete the read on <code>deliveryAssignments</code>: {deliveryAssignmentsLoadError}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setLiveSubKey((k) => k + 1)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Retry Connection
                          </button>
                        </div>
                      ) : deliveryAssignments.length === 0 ? (
                        <p className="text-sm text-charcoal-500">No deliveries assigned to partners yet.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {deliveryAssignments.map((a) => (
                            <div key={a.id} className="p-3.5 rounded-xl bg-canvas-50 border border-border-hairline flex flex-wrap justify-between items-center gap-3 text-xs">
                              <div>
                                <p className="font-semibold text-forest-900">
                                  {a.partnerName} ({a.partnerPhone})
                                </p>
                                <p className="text-charcoal-600 mt-0.5">
                                  Store: {a.storeName} · Request: <span className="font-mono">{a.requestId}</span> · Fee ₹{Number(a.deliveryFee || 0).toFixed(2)}
                                </p>
                              </div>
                              <span className="inline-block px-2.5 py-0.5 rounded-md border border-border-hairline bg-white font-semibold text-leaf-700">
                                {formatDeliveryStatusLabel(a.status)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="font-display text-xl font-bold text-forest-900">
                            Delivery Partner Approvals
                          </h2>
                          <p className="text-xs text-charcoal-500 mt-0.5">
                            Live Firestore updates · {metrics.pendingPartners} pending · {metrics.approvedPartners} approved · {partners.length} total registered
                          </p>
                        </div>
                      </div>

                      {partnerActionError && (
                        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-900">
                          <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <p className="font-semibold">Unable to update delivery partner status</p>
                            <p className="break-all">{partnerActionError}</p>
                          </div>
                        </div>
                      )}

                      {deliveryPartnersLoadError ? (
                        <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 space-y-3">
                          <div className="flex items-start gap-2.5">
                            <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                            <div className="space-y-1">
                              <p className="font-bold">Failed to load delivery partner applications</p>
                              <p className="text-xs text-red-800 break-all">
                                Firestore denied or could not complete the read on <code>deliveryPartners</code>: {deliveryPartnersLoadError}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setLiveSubKey((k) => k + 1)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Retry Connection
                          </button>
                        </div>
                      ) : sortedPartners.length === 0 ? (
                        <p className="text-sm text-charcoal-500">No delivery partner applications yet.</p>
                      ) : (
                        sortedPartners.map((dp) => {
                          const rowId = dp.id || dp.userId;
                          const isRowBusy = partnerActionId === rowId;
                          const statusLabel =
                            dp.verificationStatus === 'approved'
                              ? 'Approved'
                              : dp.verificationStatus === 'rejected'
                                ? 'Rejected'
                                : dp.verificationStatus === 'suspended'
                                  ? 'Suspended'
                                  : 'Pending Approval';
                          const statusStyle =
                            dp.verificationStatus === 'approved'
                              ? 'bg-fresh-50 border-fresh-600/30 text-forest-900'
                              : dp.verificationStatus === 'rejected' || dp.verificationStatus === 'suspended'
                                ? 'bg-red-50 border-red-200 text-red-800'
                                : 'bg-amber-50 border-amber-300 text-amber-900';

                          return (
                            <div key={rowId} className="p-4 rounded-xl bg-canvas-50 border border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="text-sm space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="font-bold text-charcoal-900">{dp.fullName}</p>
                                  <span className={`inline-block px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${statusStyle}`}>
                                    {statusLabel}
                                  </span>
                                </div>
                                <p className="text-xs text-charcoal-500">
                                  {dp.vehicleType} · {dp.district}, {dp.state} · {dp.phone} · {dp.isAvailable === false ? 'Offline' : 'Available'}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={isRowBusy || dp.verificationStatus === 'approved'}
                                  onClick={() => void handlePartnerDecision(dp, 'approved')}
                                  className="px-3 py-1.5 rounded-lg bg-fresh-600 hover:bg-forest-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                                >
                                  {isRowBusy ? 'Saving...' : 'Approve'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isRowBusy || dp.verificationStatus === 'rejected'}
                                  onClick={() => void handlePartnerDecision(dp, 'rejected')}
                                  className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                                >
                                  Reject
                                </button>
                                {dp.verificationStatus !== 'suspended' && (
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() => void handlePartnerDecision(dp, 'suspended')}
                                    className="px-3 py-1.5 rounded-lg border border-border-hairline bg-white hover:bg-canvas-100 text-charcoal-700 text-xs font-semibold cursor-pointer disabled:opacity-45"
                                  >
                                    Suspend
                                  </button>
                                )}
                                {(dp.verificationStatus === 'rejected' || dp.verificationStatus === 'suspended') && (
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() => void handlePartnerDecision(dp, 'pending')}
                                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold cursor-pointer disabled:opacity-45"
                                  >
                                    Move to Pending
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })()}

              {tab === 'products' && (
                <div className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-display text-xl font-bold">Manage Marketplace Products</h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-charcoal-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                          placeholder="Search name, farm, category..."
                          className="pl-8 pr-3 py-1.5 rounded-lg border border-border-hairline text-xs"
                        />
                      </div>
                      <select
                        value={productStatusFilter}
                        onChange={(e) => setProductStatusFilter(e.target.value)}
                        className="px-3 py-1.5 rounded-lg border border-border-hairline bg-white text-xs cursor-pointer"
                      >
                        <option value="all">All Statuses</option>
                        <option value="active">Active</option>
                        <option value="draft">Draft</option>
                        <option value="inactive">Inactive</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left min-w-[680px]">
                      <thead className="text-charcoal-500 border-b border-border-hairline">
                        <tr>
                          <th className="py-2 pr-4">Product</th>
                          <th className="py-2 pr-4">Category</th>
                          <th className="py-2 pr-4">Farmer / Store</th>
                          <th className="py-2 pr-4">Price</th>
                          <th className="py-2 pr-4">Stock</th>
                          <th className="py-2 pr-4">Status</th>
                          <th className="py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline">
                        {filteredAdminProducts.map((p) => (
                          <tr key={p.id}>
                            <td className="py-2.5 pr-4 font-semibold">{p.name}</td>
                            <td className="py-2.5 pr-4">{p.categoryName}</td>
                            <td className="py-2.5 pr-4">{p.storeName}</td>
                            <td className="py-2.5 pr-4 tabular-nums">₹{p.price}/{p.unit}</td>
                            <td className="py-2.5 pr-4 tabular-nums">{p.stock}</td>
                            <td className="py-2.5 pr-4 capitalize">{p.status}</td>
                            <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                              {p.status !== 'active' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void updateProduct(p.id, { status: 'active' }).then(() =>
                                      Promise.all([loadAll(), refreshCatalog()])
                                    )
                                  }
                                  className="text-fresh-600 font-semibold hover:underline cursor-pointer"
                                >
                                  Publish
                                </button>
                              )}
                              {p.status !== 'archived' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void archiveProduct(p.id).then(() => {
                                      pushToast(`Archived "${p.name}".`, 'info');
                                      return Promise.all([loadAll(), refreshCatalog()]);
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-amber-700 hover:underline cursor-pointer"
                                >
                                  <Archive className="w-3 h-3" />
                                  Archive
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setPendingProductDelete(p)}
                                className="inline-flex items-center gap-1 text-red-700 hover:underline cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                Delete
                              </button>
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
                  <div className="bg-white border border-border-hairline rounded-2xl p-5 sm:p-6 space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-1">
                      <h2 className="font-display text-xl font-bold text-forest-900">
                        Agriculture Categories
                      </h2>
                      <span className="text-xs font-semibold text-charcoal-500 tabular-nums">
                        {categories.length} total
                      </span>
                    </div>
                    {categories.length === 0 ? (
                      <div className="py-8 text-center text-sm text-charcoal-500 border border-dashed border-border-hairline rounded-xl bg-canvas-50/50">
                        No categories found. Use the Add Category form to create one.
                      </div>
                    ) : (
                      categories.map((c) => {
                        const associatedCount = products.filter(
                          (p) =>
                            p.categoryId === c.id ||
                            p.categoryName.toLowerCase() === c.name.toLowerCase()
                        ).length;
                        const isBusyDeleting =
                          deletingCategory && pendingCategoryDelete?.category.id === c.id;
                        return (
                          <div
                            key={c.id}
                            className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-3 border-b last:border-b-0 border-border-hairline text-sm"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-semibold text-charcoal-900">{c.name}</p>
                                {associatedCount > 0 && (
                                  <span className="text-[11px] font-medium text-charcoal-500 tabular-nums">
                                    {associatedCount} product{associatedCount === 1 ? '' : 's'}
                                  </span>
                                )}
                              </div>
                              {c.description && (
                                <p className="text-xs text-charcoal-500 mt-0.5">{c.description}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                              <button
                                type="button"
                                onClick={() =>
                                  void adminSaveCategory({ ...c, active: !c.active }).then(() =>
                                    Promise.all([loadAll(), refreshCatalog()])
                                  )
                                }
                                className={`text-xs font-semibold cursor-pointer ${
                                  c.active ? 'text-fresh-600' : 'text-charcoal-500'
                                }`}
                              >
                                {c.active ? 'Active' : 'Disabled'}
                              </button>
                              {isAdmin && (
                                <button
                                  type="button"
                                  disabled={isBusyDeleting}
                                  onClick={() => handleRequestDeleteCategory(c)}
                                  aria-label={`Delete category ${c.name}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50/70 hover:bg-red-100 text-red-700 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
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
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h2 className="font-display text-xl font-bold">Manage Users</h2>
                      <p className="text-xs text-charcoal-500 mt-1">
                        Search accounts, filter by role, and block or unblock access. Admin and self accounts are protected from accidental suspension.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-charcoal-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Search name, email, phone..."
                          className="pl-8 pr-3 py-1.5 rounded-lg border border-border-hairline text-xs"
                        />
                      </div>
                      <select
                        value={userRoleFilter}
                        onChange={(e) => setUserRoleFilter(e.target.value)}
                        className="px-3 py-1.5 rounded-lg border border-border-hairline bg-white text-xs cursor-pointer"
                      >
                        <option value="all">All Roles</option>
                        <option value="customer">Customer</option>
                        <option value="farmer">Farmer</option>
                        <option value="delivery">Delivery Partner</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                  </div>
                  {(duplicateAccountWarnings.duplicateEmails.length > 0 ||
                    duplicateAccountWarnings.roleMismatches.length > 0) && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1.5">
                      <p className="font-semibold flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                        Account Integrity Review (No automatic merges or deletions performed)
                      </p>
                      {duplicateAccountWarnings.duplicateEmails.length > 0 && (
                        <p>
                          Duplicate emails detected:{' '}
                          <strong>
                            {duplicateAccountWarnings.duplicateEmails
                              .map(([em, list]) => `${em} (${list.length} UIDs)`)
                              .join(', ')}
                          </strong>
                        </p>
                      )}
                      {duplicateAccountWarnings.roleMismatches.length > 0 && (
                        <p>
                          Profiles missing role sub-document:{' '}
                          <strong>
                            {duplicateAccountWarnings.roleMismatches
                              .map((u) => `${u.fullName} (${u.role})`)
                              .join(', ')}
                          </strong>
                        </p>
                      )}
                    </div>
                  )}
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left min-w-[660px]">
                      <thead className="text-charcoal-500 border-b border-border-hairline">
                        <tr>
                          <th className="py-2 pr-4">Name</th>
                          <th className="py-2 pr-4">Email</th>
                          <th className="py-2 pr-4">Role</th>
                          <th className="py-2 pr-4">Joined</th>
                          <th className="py-2 pr-4">Account Status</th>
                          <th className="py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline">
                        {filteredUsers.map((u) => {
                          const isSuspended = u.status === 'suspended';
                          const isAdminUser = u.role === 'admin' || u.uid === firebaseUser.uid;
                          return (
                            <tr key={u.uid}>
                              <td className="py-2.5 pr-4 font-semibold">{u.fullName}</td>
                              <td className="py-2.5 pr-4">{u.email}</td>
                              <td className="py-2.5 pr-4 capitalize">{u.role}</td>
                              <td className="py-2.5 pr-4 text-charcoal-500 tabular-nums">
                                {u.createdAt?.seconds
                                  ? new Date(u.createdAt.seconds * 1000).toLocaleDateString('en-IN')
                                  : '—'}
                              </td>
                              <td className="py-2.5 pr-4">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-md border font-semibold ${
                                    isSuspended
                                      ? 'bg-red-50 border-red-200 text-red-800'
                                      : 'bg-fresh-50 border-fresh-600/30 text-forest-900'
                                  }`}
                                >
                                  {isSuspended ? 'Blocked / Suspended' : 'Active'}
                                </span>
                              </td>
                              <td className="py-2.5 text-right whitespace-nowrap">
                                {isAdminUser ? (
                                  <span className="text-charcoal-500 font-medium">Protected</span>
                                ) : (
                                  <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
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
                                          : 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                      }`}
                                    >
                                      {isSuspended ? 'Unblock User' : 'Block User'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDeleteReason('');
                                        setPendingUserDelete(u);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer transition-colors"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      Delete User
                                    </button>
                                  </div>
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
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            {t.ticketCode && (
                              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-white border border-border-hairline text-forest-900">
                                {t.ticketCode}
                              </span>
                            )}
                            <span className="font-bold">
                              {t.subject}{' '}
                              <span className="font-normal text-xs text-charcoal-500">
                                · {t.userName}
                                {t.category ? ` · ${t.category}` : ''}
                                {t.orderId ? ` · Order ${t.orderId}` : ''}
                              </span>
                            </span>
                          </div>
                          <span className="text-xs font-semibold capitalize text-fresh-600">
                            {t.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-xs text-charcoal-700">{t.message}</p>
                        <div className="flex flex-wrap gap-2">
                          <input
                            placeholder="Write reply..."
                            value={ticketReplies[t.id] ?? t.adminReply ?? ''}
                            onChange={(e) =>
                              setTicketReplies((prev) => ({ ...prev, [t.id]: e.target.value }))
                            }
                            className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-border-hairline bg-white text-xs"
                          />
                          <select
                            value={ticketStatuses[t.id] ?? t.status}
                            onChange={(e) =>
                              setTicketStatuses((prev) => ({
                                ...prev,
                                [t.id]: e.target.value as SupportTicket['status'],
                              }))
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-border-hairline bg-white text-xs"
                          >
                            <option value="open">Open</option>
                            <option value="in_progress">In Progress</option>
                            <option value="resolved">Resolved</option>
                            <option value="closed">Closed</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              void adminReplyTicket(
                                t.id,
                                ticketStatuses[t.id] ?? 'resolved',
                                ticketReplies[t.id] ?? t.adminReply ?? ''
                              ).then(() => {
                                pushToast('Ticket updated.', 'success');
                                return loadAll();
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-forest-900 text-white text-xs font-semibold cursor-pointer"
                          >
                            Save Update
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

      <ConfirmDialog
        open={Boolean(pendingUserAction)}
        title={
          pendingUserAction?.nextStatus === 'suspended'
            ? 'Confirm Block / Suspend User'
            : 'Confirm Unblock / Reactivate User'
        }
        description={
          pendingUserAction
            ? pendingUserAction.nextStatus === 'suspended'
              ? `Block ${pendingUserAction.user.fullName} (${pendingUserAction.user.email})? They will be prevented from accessing protected marketplace actions until unblocked.`
              : `Unblock ${pendingUserAction.user.fullName} (${pendingUserAction.user.email}) and restore full access?`
            : ''
        }
        confirmLabel={pendingUserAction?.nextStatus === 'suspended' ? 'Block User' : 'Unblock User'}
        cancelLabel="Cancel"
        destructive={pendingUserAction?.nextStatus === 'suspended'}
        busy={actionBusy}
        onCancel={() => setPendingUserAction(null)}
        onConfirm={() => {
          if (!pendingUserAction) return;
          const target = pendingUserAction;
          setActionBusy(true);
          void (async () => {
            try {
              const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
              if (idToken) {
                await fetch('/api/admin/users/block', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                  },
                  body: JSON.stringify({
                    targetUid: target.user.uid,
                    blocked: target.nextStatus === 'suspended',
                  }),
                }).catch(() => {});
              }
              await adminUpdateUserRoleOrStatus(target.user, { status: target.nextStatus });
              await loadAll();
              pushToast(
                target.nextStatus === 'suspended'
                  ? `${target.user.fullName} blocked.`
                  : `${target.user.fullName} unblocked.`,
                'success'
              );
              setPendingUserAction(null);
            } catch (err) {
              pushToast(err instanceof Error ? err.message : 'Status change failed.', 'error');
            } finally {
              setActionBusy(false);
            }
          })();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingFarmerSuspend)}
        title="Confirm Farmer Suspension"
        description={
          pendingFarmerSuspend
            ? `Suspend farm store "${pendingFarmerSuspend.farmName}" (${pendingFarmerSuspend.fullName})? The farmer will see an Account Suspended screen until reactivated.`
            : ''
        }
        confirmLabel="Suspend Farmer"
        cancelLabel="Cancel"
        destructive
        busy={actionBusy}
        onCancel={() => setPendingFarmerSuspend(null)}
        onConfirm={() => {
          if (!pendingFarmerSuspend) return;
          const target = pendingFarmerSuspend;
          setActionBusy(true);
          void adminSetFarmerVerification(target, 'suspended', 'Suspended by Admin')
            .then(() => refreshCatalog())
            .then(() => {
              pushToast(`${target.farmName} suspended.`, 'success');
              setPendingFarmerSuspend(null);
            })
            .catch((err) => {
              const msg = err instanceof Error ? err.message : 'Failed to suspend farmer.';
              setFarmerActionError(msg);
              pushToast(`Could not suspend ${target.farmName}.`, 'error');
            })
            .finally(() => setActionBusy(false));
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingProductDelete)}
        title="Permanently Delete Product?"
        description={
          pendingProductDelete
            ? `Delete "${pendingProductDelete.name}" permanently from Firestore? Tip: use Archive instead if you want to preserve catalog references cleanly.`
            : ''
        }
        confirmLabel="Delete Permanently"
        cancelLabel="Cancel"
        destructive
        busy={actionBusy}
        onCancel={() => setPendingProductDelete(null)}
        onConfirm={() => {
          if (!pendingProductDelete) return;
          const target = pendingProductDelete;
          setActionBusy(true);
          void deleteProduct(target.id)
            .then(() => {
              if (target.imageAssets?.length) {
                void Promise.all(
                  target.imageAssets.map((asset) => deleteProductImageAsset(asset.public_id))
                );
              }
              return Promise.all([loadAll(), refreshCatalog()]);
            })
            .then(() => {
              pushToast(`Deleted "${target.name}".`, 'info');
              setPendingProductDelete(null);
            })
            .finally(() => setActionBusy(false));
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingUserDelete)}
        title="Permanently Delete User Account?"
        description="Are you sure you want to permanently delete this user account? The user will no longer be able to log in using this account and must register again to access AgriMart."
        confirmLabel="Permanently Delete"
        cancelLabel="Cancel"
        destructive
        busy={actionBusy}
        onCancel={() => {
          if (!actionBusy) {
            setPendingUserDelete(null);
            setDeleteReason('');
          }
        }}
        onConfirm={() => {
          if (!pendingUserDelete) return;
          const trimmedReason = deleteReason.trim();
          if (trimmedReason.length < 3) {
            pushToast('Enter a reason for deletion (at least 3 characters).', 'error');
            return;
          }
          const target = pendingUserDelete;
          setActionBusy(true);
          void (async () => {
            try {
              const result = await adminDeleteUserAccount(target.uid, trimmedReason);
              await Promise.all([loadAll(), refreshCatalog()]);
              pushToast(
                `Permanently deleted ${target.fullName} (${result.role})${
                  result.archivedProducts > 0
                    ? ` and archived ${result.archivedProducts} product(s).`
                    : '.'
                }`,
                'success'
              );
              setPendingUserDelete(null);
              setDeleteReason('');
            } catch (err) {
              pushToast(
                err instanceof Error ? err.message : 'Account deletion failed.',
                'error'
              );
            } finally {
              setActionBusy(false);
            }
          })();
        }}
      >
        {pendingUserDelete && (
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-red-50/70 border border-red-200 space-y-1 text-charcoal-900">
              <p>
                <span className="font-semibold">Name:</span> {pendingUserDelete.fullName}
              </p>
              <p>
                <span className="font-semibold">Email:</span> {pendingUserDelete.email}
              </p>
              <p>
                <span className="font-semibold">Role:</span>{' '}
                <span className="capitalize">{pendingUserDelete.role}</span>
              </p>
              <p>
                <span className="font-semibold">Account Status:</span>{' '}
                {pendingUserDelete.status === 'suspended' ? 'Blocked / Suspended' : 'Active'}
              </p>
              <p className="font-mono text-[11px] text-charcoal-600 pt-0.5">
                UID: {pendingUserDelete.uid}
              </p>
            </div>
            <div className="space-y-1">
              <label
                htmlFor="admin-delete-user-reason"
                className="font-semibold text-charcoal-800 block"
              >
                Reason for deletion <span className="text-red-600">*</span>
              </label>
              <textarea
                id="admin-delete-user-reason"
                rows={3}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Explain why this account is being permanently deleted..."
                className="w-full px-3 py-2 rounded-xl border border-border-hairline text-xs focus:outline-none focus:border-red-600"
              />
            </div>
            <p className="text-[11px] text-charcoal-600 leading-relaxed">
              Executes server-side using the exact Firebase UID against database{' '}
              <span className="font-mono">ai-studio-f50a1f06-d37a-4df8-b60a-693e3c89fd7c</span>{' '}
              (via server <span className="font-mono">FIREBASE_SERVICE_ACCOUNT_JSON</span> or deployed Cloud Function{' '}
              <span className="font-mono">adminDeleteUserAccount</span>). Orders, invoices, payments, and audit logs are preserved.
            </p>
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(pendingCategoryDelete)}
        title="Delete Category"
        description="Are you sure you want to delete this category?"
        confirmLabel={deletingCategory ? 'Deleting...' : 'Delete Category'}
        cancelLabel="Cancel"
        destructive
        busy={deletingCategory}
        confirmDisabled={
          !pendingCategoryDelete ||
          pendingCategoryDelete.checking ||
          pendingCategoryDelete.productCount > 0
        }
        onCancel={() => {
          if (!deletingCategory) setPendingCategoryDelete(null);
        }}
        onConfirm={() => void handleConfirmDeleteCategory()}
      >
        {pendingCategoryDelete && (
          <div className="space-y-3 text-xs">
            <div className="p-3.5 rounded-xl bg-canvas-50 border border-border-hairline space-y-1.5 text-charcoal-900">
              <p>
                <span className="font-semibold text-forest-900">Category:</span>{' '}
                {pendingCategoryDelete.category.name}
              </p>
              <p className="tabular-nums">
                <span className="font-semibold text-forest-900">Associated products:</span>{' '}
                {pendingCategoryDelete.checking
                  ? 'Checking...'
                  : pendingCategoryDelete.productCount}
              </p>
            </div>
            {!pendingCategoryDelete.checking && pendingCategoryDelete.productCount > 0 ? (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 font-medium leading-relaxed">
                {CATEGORY_DELETE_ASSOCIATED_ERROR}
              </div>
            ) : (
              <p className="text-[11px] text-charcoal-600 leading-relaxed">
                This permanently removes the category from Firestore. Existing orders and products
                are never deleted automatically.
              </p>
            )}
          </div>
        )}
      </ConfirmDialog>
    </main>
  );
}
