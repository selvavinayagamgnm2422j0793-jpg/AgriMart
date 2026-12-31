import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  FileDown,
  Heart,
  LifeBuoy,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Radio,
  RotateCcw,
  Send,
  ShoppingCart,
  Star,
  Trash2,
  Truck,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ContactFarmerModal } from '../components/ContactFarmerModal';
import { OrderTrackingTimeline } from '../components/OrderTrackingTimeline';
import { SafeImage } from '../components/SafeImage';
import { getDistrictsForState, INDIAN_STATES } from '../constants/indiaLocations';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  confirmDeliveryReceived,
  formatDeliveryStatusLabel,
  subscribeCustomerDeliveryRequests,
  subscribeCustomerOrders,
  subscribeCustomerTrackingEvents,
} from '../services/deliveryService';
import {
  cancelSellerOrderWithNotifications,
  createSupportTicket,
  deleteAddress,
  fetchCustomerSellerOrders,
  fetchUserAddresses,
  fetchUserTickets,
  saveAddress,
  submitReview,
  updateOwnUserProfile,
  updateSellerOrderStatus,
  uploadProductImageWithProgress,
} from '../services/marketplaceService';
import {
  markThreadMessagesRead,
  sendFarmerMessage,
  subscribeUserMessages,
} from '../services/messageService';
import { downloadOrderInvoicePdf } from '../utils/pdfExport';
import type {
  Address,
  AppRoute,
  DeliveryRequest,
  FarmerMessage,
  Order,
  OrderItemSnapshot,
  SellerOrder,
  SupportTicket,
  TrackingEvent,
} from '../types';

interface CustomerDashboardProps {
  initialTab?: string;
  navigate: (next: AppRoute) => void;
}

const TICKET_STATUS_STYLES: Record<SupportTicket['status'], string> = {
  open: 'bg-amber-50 border-amber-300 text-amber-900',
  in_progress: 'bg-blue-50 border-blue-200 text-blue-800',
  resolved: 'bg-fresh-50 border-leaf-500/40 text-forest-900',
  closed: 'bg-earth-100 border-border-hairline text-charcoal-700',
};

export function CustomerDashboard({ initialTab = 'orders', navigate }: CustomerDashboardProps) {
  const { t } = useTranslation();
  const { firebaseUser, profile, refreshProfile } = useAuth();
  const { products, wishlist, addToCart, toggleWishlist, setCartDrawerOpen, pushToast } =
    useMarketplace();
  const [tab, setTab] = useState(initialTab);

  const [orders, setOrders] = useState<Order[]>([]);
  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [deliveryRequests, setDeliveryRequests] = useState<DeliveryRequest[]>([]);
  const [trackingEvents, setTrackingEvents] = useState<TrackingEvent[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [messages, setMessages] = useState<FarmerMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedTrackOrderIds, setExpandedTrackOrderIds] = useState<Record<string, boolean>>({});
  const [deliveryLoadError, setDeliveryLoadError] = useState('');

  // Cancel order modal state
  const [cancelTarget, setCancelTarget] = useState<{ so: SellerOrder; ord: Order } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Return request modal state
  const [returnTarget, setReturnTarget] = useState<SellerOrder | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [returning, setReturning] = useState(false);

  // Contact Farmer modal
  const [chatTarget, setChatTarget] = useState<{
    farmerId: string;
    farmerName: string;
    orderId?: string;
    productId?: string;
    productName?: string;
  } | null>(null);

  // Messages inbox state
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // Review / Feedback modal state
  const [reviewTarget, setReviewTarget] = useState<{
    ord: Order;
    so: SellerOrder;
    item: OrderItemSnapshot;
  } | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewImages, setReviewImages] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);

  // Profile form
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phone, setPhone] = useState(profile?.phone || '');

  // Address form
  const [label, setLabel] = useState('Home');
  const [addrName, setAddrName] = useState(profile?.fullName || '');
  const [addrPhone, setAddrPhone] = useState(profile?.phone || '');
  const [line1, setLine1] = useState('');
  const [state, setState] = useState('Tamil Nadu');
  const [district, setDistrict] = useState('Coimbatore');
  const [city, setCity] = useState('');
  const [pinCode, setPinCode] = useState('');

  // Support ticket form
  const [ticketCategory, setTicketCategory] =
    useState<NonNullable<SupportTicket['category']>>('order');
  const [ticketOrderId, setTicketOrderId] = useState('');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMsg, setTicketMsg] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);

  const loadStaticData = async () => {
    if (!firebaseUser) return;
    try {
      const [so, addr, tkt] = await Promise.all([
        fetchCustomerSellerOrders(firebaseUser.uid),
        fetchUserAddresses(firebaseUser.uid),
        fetchUserTickets(firebaseUser.uid),
      ]);
      setSellerOrders(so);
      setAddresses(addr);
      setTickets(tkt);
    } finally {
      setLoading(false);
    }
  };

  // Real-time Firestore listeners for orders, delivery requests, tracking events, and messages
  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    setLoading(true);
    void loadStaticData();

    setDeliveryLoadError('');
    const unsubOrders = subscribeCustomerOrders(
      uid,
      (list) => {
        setOrders(list);
        setLoading(false);
      },
      (err) => {
        setDeliveryLoadError(err.message || 'Unable to load live order updates right now.');
        setLoading(false);
      }
    );
    const unsubRequests = subscribeCustomerDeliveryRequests(
      uid,
      setDeliveryRequests,
      (err) => {
        setDeliveryLoadError(err.message || 'Live delivery tracking updates are temporarily unavailable.');
      }
    );
    const unsubEvents = subscribeCustomerTrackingEvents(
      uid,
      setTrackingEvents,
      (err) => {
        setDeliveryLoadError(err.message || 'Live tracking timeline updates are temporarily unavailable.');
      }
    );
    const unsubMessages = subscribeUserMessages(uid, 'customer', setMessages);

    return () => {
      unsubOrders();
      unsubRequests();
      unsubEvents();
      unsubMessages();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setPhone(profile.phone || '');
    }
  }, [profile]);

  const savedProducts = useMemo(
    () => products.filter((p) => wishlist.includes(p.id)),
    [products, wishlist]
  );

  const threads = useMemo(() => {
    const map = new Map<
      string,
      {
        threadId: string;
        farmerId: string;
        farmerName: string;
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
      const isUnread = !m.readByCustomer && m.senderRole === 'farmer';
      if (existing) {
        existing.items.push(m);
        if (isUnread) existing.unread += 1;
        if (sec > existing.lastSec) existing.lastSec = sec;
      } else {
        map.set(m.threadId, {
          threadId: m.threadId,
          farmerId: m.farmerId,
          farmerName: m.farmerName,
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
    () => threads.reduce((sum, th) => sum + th.unread, 0),
    [threads]
  );

  const activeThread = useMemo(
    () => threads.find((th) => th.threadId === selectedThreadId) || threads[0] || null,
    [threads, selectedThreadId]
  );

  useEffect(() => {
    if (tab === 'messages' && activeThread && activeThread.unread > 0) {
      void markThreadMessagesRead(activeThread.items, 'customer');
    }
  }, [tab, activeThread]);

  if (!firebaseUser) {
    return (
      <main className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-forest-900">Please sign in</h1>
        <button
          type="button"
          onClick={() => navigate({ page: 'login' })}
          className="px-6 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer"
        >
          Go to Sign In
        </button>
      </main>
    );
  }

  if (profile?.status === 'suspended') {
    return (
      <main className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-red-700">Account Suspended</h1>
        <p className="text-sm text-charcoal-500">
          Your customer account is currently suspended and shopping operations are disabled. Please
          contact AgriMart support.
        </p>
      </main>
    );
  }

  const handleConfirmReceived = async (req: DeliveryRequest) => {
    try {
      await confirmDeliveryReceived(req, firebaseUser.uid);
      pushToast(
        `Receipt confirmed for order ${req.sellerOrderNumber}. Thank you for shopping with AgriMart!`,
        'success'
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Unable to confirm delivery receipt right now.',
        'error'
      );
      throw err;
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await updateOwnUserProfile(firebaseUser.uid, fullName, phone);
      await refreshProfile();
      pushToast('Profile updated.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleAddAddress = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(pinCode)) {
      pushToast('Enter a valid 6-digit PIN code.', 'error');
      return;
    }
    try {
      await saveAddress(firebaseUser.uid, {
        label,
        fullName: addrName,
        phone: addrPhone,
        line1,
        state,
        district,
        city,
        pinCode,
        isDefault: addresses.length === 0,
      });
      setLine1('');
      setCity('');
      setPinCode('');
      await loadStaticData();
      pushToast('Address added.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save address.', 'error');
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    if (!cancelReason.trim()) {
      pushToast('Please share a brief cancellation reason.', 'error');
      return;
    }
    setCancelling(true);
    try {
      const result = await cancelSellerOrderWithNotifications(
        cancelTarget.so,
        cancelTarget.ord,
        cancelReason.trim()
      );
      await loadStaticData();
      pushToast(
        `Order ${cancelTarget.so.sellerOrderNumber} cancelled. ${result.refundNote}`,
        result.refundInitiated ? 'success' : 'info'
      );
      setCancelTarget(null);
      setCancelReason('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Cancellation failed.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const handleConfirmReturn = async () => {
    if (!returnTarget) return;
    setReturning(true);
    try {
      await updateSellerOrderStatus(returnTarget.id, 'Return Requested', {
        returnReason: returnReason.trim() || 'Quality / return requested by customer',
      });
      await loadStaticData();
      pushToast(`Return requested for ${returnTarget.sellerOrderNumber}.`, 'info');
      setReturnTarget(null);
      setReturnReason('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Return request failed.', 'error');
    } finally {
      setReturning(false);
    }
  };

  const handleReorder = (so: SellerOrder) => {
    let addedCount = 0;
    const warnings: string[] = [];

    for (const item of so.items) {
      const live = products.find((p) => p.id === item.productId && p.status === 'active');
      if (!live) {
        warnings.push(`${item.name} is no longer available`);
        continue;
      }
      if (live.stock <= 0) {
        warnings.push(`${item.name} is currently out of stock`);
        continue;
      }
      const qtyToAdd = Math.min(item.quantity, live.stock);
      if (qtyToAdd < item.quantity) {
        warnings.push(`${item.name}: only ${live.stock} ${live.unit} available`);
      }
      if (live.price !== item.price) {
        warnings.push(`${item.name}: price changed from ₹${item.price} to ₹${live.price}`);
      }
      addToCart(live, qtyToAdd);
      addedCount += 1;
    }

    if (addedCount > 0) {
      setCartDrawerOpen(true);
      pushToast(
        warnings.length > 0
          ? `Added ${addedCount} item(s) to cart. Check notices: ${warnings.join('; ')}`
          : `Added ${addedCount} item(s) to your cart at live prices.`,
        warnings.length > 0 ? 'info' : 'success'
      );
    } else {
      pushToast(
        warnings.length > 0
          ? `Could not reorder: ${warnings.join('; ')}`
          : 'No items from this order are currently available.',
        'error'
      );
    }
  };

  const handleMoveWishlistToCart = (productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product || product.stock <= 0) {
      pushToast('This product is currently out of stock.', 'error');
      return;
    }
    addToCart(product, product.minOrderQty || 1);
    toggleWishlist(productId);
    pushToast(`${product.name} moved to cart.`, 'success');
  };

  const handleUploadReviewPhoto = async (file: File) => {
    if (!firebaseUser) return;
    if (reviewImages.length >= 3) {
      pushToast('Up to 3 photos allowed per review.', 'info');
      return;
    }
    setUploadingPhoto(true);
    try {
      const url = await uploadProductImageWithProgress(firebaseUser.uid, file);
      setReviewImages((prev) => [...prev, url]);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Photo upload failed.', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitOrderReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewTarget || !firebaseUser) return;
    const liveProd = products.find((p) => p.id === reviewTarget.item.productId);
    const productForReview = liveProd || {
      id: reviewTarget.item.productId,
      sellerId: reviewTarget.so.sellerId,
      storeId: reviewTarget.so.sellerId,
      storeName: reviewTarget.so.storeName,
      name: reviewTarget.item.name,
      description: '',
      categoryId: 'general',
      categoryName: 'Produce',
      images: [reviewTarget.item.image],
      price: reviewTarget.item.price,
      unit: reviewTarget.item.unit,
      stock: 0,
      minOrderQty: 1,
      maxOrderQty: 10,
      organic: false,
      state: reviewTarget.so.shippingAddress.state,
      district: reviewTarget.so.shippingAddress.district,
      deliveryAvailable: true,
      status: 'active' as const,
      rating: 0,
      reviewCount: 0,
      soldCount: 0,
    };

    if (reviewComment.trim().length < 3) {
      pushToast('Please write at least a short comment.', 'error');
      return;
    }

    setSubmittingReview(true);
    try {
      await submitReview(
        productForReview,
        firebaseUser.uid,
        profile?.fullName || firebaseUser.displayName || 'Customer',
        reviewRating,
        reviewComment.trim(),
        {
          orderId: reviewTarget.ord.id,
          sellerOrderId: reviewTarget.so.id,
          images: reviewImages,
          verifiedPurchase: true,
        }
      );
      pushToast('Thank you! Your verified review has been submitted.', 'success');
      setReviewTarget(null);
      setReviewRating(5);
      setReviewComment('');
      setReviewImages([]);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not submit feedback.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleSendThreadReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyDraft.trim() || !firebaseUser) return;
    setSendingReply(true);
    try {
      await sendFarmerMessage({
        threadId: activeThread.threadId,
        customerId: firebaseUser.uid,
        customerName: profile?.fullName || firebaseUser.displayName || 'Customer',
        farmerId: activeThread.farmerId,
        farmerName: activeThread.farmerName,
        productId: activeThread.productId,
        productName: activeThread.productName,
        orderId: activeThread.orderId,
        senderId: firebaseUser.uid,
        senderRole: 'customer',
        text: replyDraft.trim(),
      });
      setReplyDraft('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Message could not be sent.', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  const handleTicketSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingTicket(true);
    try {
      const code = await createSupportTicket(
        firebaseUser.uid,
        profile?.fullName || 'Customer',
        ticketSubject,
        ticketMsg,
        {
          category: ticketCategory,
          orderId: ticketOrderId.trim() || undefined,
        }
      );
      setTicketSubject('');
      setTicketMsg('');
      setTicketOrderId('');
      await loadStaticData();
      pushToast(`Support ticket ${code} submitted.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not send request.', 'error');
    } finally {
      setSubmittingTicket(false);
    }
  };

  const navItems = [
    { id: 'orders', label: t('myOrders'), Icon: Package, badge: orders.length },
    { id: 'wishlist', label: t('wishlist'), Icon: Heart, badge: savedProducts.length },
    { id: 'messages', label: t('messages'), Icon: MessageCircle, badge: unreadMessageCount },
    { id: 'addresses', label: 'Delivery Addresses', Icon: MapPin },
    { id: 'support', label: t('support'), Icon: LifeBuoy },
    { id: 'profile', label: 'My Profile', Icon: User },
  ];

  return (
    <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-forest-900">
          {t('customerAccount')}
        </h1>
        <p className="text-sm text-charcoal-500 mt-0.5">
          Track live orders, download invoices, reorder harvests, message farmers, and manage saved produce.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-8 items-start">
        <aside className="bg-forest-900 text-white rounded-2xl p-3 space-y-1 shadow-md lg:sticky lg:top-24">
          <div className="px-3.5 py-2.5 mb-1 border-b border-white/10">
            <p className="text-xs font-semibold text-mint-100">
              {profile?.fullName || firebaseUser.email}
            </p>
          </div>
          {navItems.map(({ id, label: lbl, Icon, badge }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 cursor-pointer ${
                tab === id
                  ? 'bg-leaf-500 text-forest-950 font-semibold shadow-sm'
                  : 'text-white/85 hover:bg-forest-800 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{lbl}</span>
              </span>
              {typeof badge === 'number' && badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                    id === 'messages' && unreadMessageCount > 0
                      ? 'bg-harvest-500 text-white'
                      : tab === id
                        ? 'bg-forest-950/15 text-forest-950'
                        : 'bg-white/15 text-white'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          ))}
        </aside>

        <section className="min-w-0 space-y-6">
          {/* ORDERS & LIVE TRACKING */}
          {tab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold text-forest-900 flex items-center gap-2">
                    {t('myOrders')}
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-leaf-700 bg-fresh-50 border border-mint-200 px-2 py-0.5 rounded-full">
                      <Radio className="w-3 h-3" />
                      Live Updates
                    </span>
                  </h2>
                  <p className="text-xs text-charcoal-500 mt-0.5">
                    Delivery milestones sync in real time from farm pickup to doorstep delivery.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'catalog' })}
                  className="text-xs font-semibold text-forest-900 hover:underline cursor-pointer"
                >
                  Browse more produce →
                </button>
              </div>

              {deliveryLoadError && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 text-xs text-red-900 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
                  <span>{deliveryLoadError}</span>
                </div>
              )}

              {loading ? (
                <div className="h-40 bg-earth-50 rounded-xl animate-pulse" />
              ) : orders.length === 0 ? (
                <div className="bg-white border border-border-hairline rounded-2xl p-10 text-center">
                  <Package className="w-8 h-8 text-charcoal-500 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-forest-900">No orders yet</p>
                  <p className="text-xs text-charcoal-500 mt-1 mb-4">
                    Place an order from one or more farmers to track live delivery progress here.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'catalog' })}
                    className="btn-press px-4 py-2 rounded-lg bg-forest-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    Shop Marketplace
                  </button>
                </div>
              ) : (
                orders.map((ord) => {
                  const childOrders = sellerOrders.filter((s) => s.mainOrderId === ord.id);
                  const orderEvents = trackingEvents.filter((e) => e.orderId === ord.id);
                  const orderRequests = deliveryRequests.filter((r) => r.orderId === ord.id);
                  const isTrackingOpen = Boolean(expandedTrackOrderIds[ord.id]);
                  const primaryReq = orderRequests[0];
                  const latestStatus = primaryReq?.status || ord.deliveryStatus || 'pending';
                  const assignedAgentName =
                    primaryReq?.assignedPartnerName || ord.assignedPartnerName;
                  const assignedAgentPhone =
                    primaryReq?.assignedPartnerPhone || ord.assignedPartnerPhone;
                  const estDelivery =
                    primaryReq?.estimatedDeliveryDate || ord.estimatedDeliveryDate;
                  const isCancelledOrder = ord.orderStatus === 'Cancelled';

                  return (
                    <article
                      key={ord.id}
                      className="bg-white border border-border-hairline rounded-2xl p-6 space-y-5 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-border-hairline">
                        <div>
                          <p className="font-mono text-sm font-bold text-forest-900">
                            Order ID: {ord.orderNumber}
                          </p>
                          <p className="text-xs text-charcoal-500 mt-0.5">
                            {ord.paymentMethod.toUpperCase()} · Payment:{' '}
                            <span className="capitalize font-medium">{ord.paymentStatus}</span>
                            {ord.refundStatus ? ` · Refund: ${ord.refundStatus}` : ''}
                            {ord.createdAt?.seconds
                              ? ` · Placed ${new Date(ord.createdAt.seconds * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
                              : ''}
                          </p>
                          <p className="text-xs text-charcoal-700 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                            <span>
                              Delivery Charge:{' '}
                              <strong className="text-forest-900 tabular-nums">
                                {ord.shippingFee === 0 ? 'Free' : `₹${ord.shippingFee.toFixed(2)}`}
                              </strong>
                            </span>
                            {estDelivery && (
                              <span>
                                Est. Delivery: <strong className="text-forest-900">{estDelivery}</strong>
                              </span>
                            )}
                            {assignedAgentName && (
                              <span>
                                Agent:{' '}
                                <strong className="text-forest-900">
                                  {assignedAgentName}
                                  {assignedAgentPhone ? ` (${assignedAgentPhone})` : ''}
                                </strong>
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-charcoal-700 mt-1 flex items-start gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-forest-900 shrink-0 mt-0.5" />
                            <span>
                              Deliver to: {ord.shippingAddress.fullName}, {ord.shippingAddress.line1},{' '}
                              {ord.shippingAddress.city}, {ord.shippingAddress.district},{' '}
                              {ord.shippingAddress.state} — {ord.shippingAddress.pinCode}
                            </span>
                          </p>
                        </div>

                        <div className="text-right space-y-1.5">
                          <p className="font-display text-xl font-bold text-forest-900 tabular-nums">
                            ₹{ord.total.toFixed(2)}
                          </p>
                          <p className="text-xs text-leaf-700 font-semibold">
                            {isCancelledOrder
                              ? 'Cancelled'
                              : formatDeliveryStatusLabel(latestStatus)}
                          </p>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              aria-expanded={isTrackingOpen}
                              onClick={() =>
                                setExpandedTrackOrderIds((prev) => ({
                                  ...prev,
                                  [ord.id]: !prev[ord.id],
                                }))
                              }
                              className={`btn-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                                isTrackingOpen
                                  ? 'bg-forest-900 text-white border border-forest-900'
                                  : 'bg-forest-900/5 hover:bg-forest-900 hover:text-white border border-forest-900/30 text-forest-900'
                              }`}
                            >
                              <Truck className="w-3.5 h-3.5" />
                              {isTrackingOpen ? 'Hide Tracking' : 'Track Order'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                try {
                                  downloadOrderInvoicePdf(ord, childOrders);
                                  pushToast(`Invoice INV-${ord.orderNumber}.pdf downloaded.`, 'success');
                                } catch (err) {
                                  pushToast(
                                    err instanceof Error ? err.message : 'Invoice generation failed.',
                                    'error'
                                  );
                                }
                              }}
                              className="btn-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-hairline hover:border-forest-900 bg-fresh-50/70 text-[11px] font-semibold text-forest-900 cursor-pointer"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                              {t('downloadInvoice')}
                            </button>
                          </div>
                        </div>
                      </div>

                      {childOrders.length > 0 ? (
                        <div className="space-y-4">
                          {childOrders.map((so) => {
                            const req = orderRequests.find((r) => r.sellerOrderId === so.id);
                            const evs = orderEvents.filter((e) => e.sellerOrderId === so.id);
                            const canCancel =
                              (so.status === 'Confirmed' || so.status === 'Pending Payment') &&
                              (!req || req.status === 'pending');
                            const canReturn = so.status === 'Delivered';

                            return (
                              <div
                                key={so.id}
                                className="space-y-3 rounded-xl border border-border-hairline p-4 bg-canvas-50/40"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <div>
                                    <span className="font-mono font-semibold text-forest-900">
                                      {so.sellerOrderNumber}
                                    </span>
                                    <span className="mx-1.5 text-charcoal-400">·</span>
                                    <span className="font-semibold text-charcoal-900">
                                      {so.storeName}
                                    </span>
                                  </div>
                                  <span className="text-xs font-semibold text-leaf-700">
                                    {req ? formatDeliveryStatusLabel(req.status) : so.status}
                                  </span>
                                </div>

                                <ul className="space-y-2">
                                  {so.items.map((item, idx) => (
                                    <li
                                      key={idx}
                                      className="flex flex-wrap items-center justify-between gap-3 bg-white border border-border-hairline rounded-lg p-2.5 text-xs"
                                    >
                                      <div className="flex items-center gap-3 min-w-0">
                                        <SafeImage
                                          src={item.image}
                                          alt={item.name}
                                          className="w-12 h-12 rounded-lg object-cover border border-border-hairline shrink-0"
                                        />
                                        <div className="min-w-0">
                                          <p className="font-semibold text-charcoal-900 truncate">
                                            {item.name}
                                          </p>
                                          <p className="text-charcoal-500">
                                            Qty: {item.quantity} {item.unit} · ₹{item.price.toFixed(2)}{' '}
                                            each
                                          </p>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-3 shrink-0">
                                        {so.status === 'Delivered' && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setReviewTarget({ ord, so, item });
                                              setReviewRating(5);
                                              setReviewComment('');
                                              setReviewImages([]);
                                            }}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-harvest-50 border border-harvest-400/40 text-harvest-600 text-[11px] font-semibold hover:bg-harvest-100 cursor-pointer"
                                          >
                                            <Star className="w-3 h-3" />
                                            {t('giveFeedback')}
                                          </button>
                                        )}
                                        <span className="tabular-nums font-semibold text-forest-900">
                                          ₹{item.lineTotal.toFixed(2)}
                                        </span>
                                      </div>
                                    </li>
                                  ))}
                                </ul>

                                {isTrackingOpen && (
                                  <OrderTrackingTimeline
                                    order={ord}
                                    request={req}
                                    events={evs.length > 0 ? evs : orderEvents}
                                    currentUserId={firebaseUser.uid}
                                    onConfirmReceived={handleConfirmReceived}
                                    deliveryFee={
                                      typeof req?.deliveryFee === 'number'
                                        ? req.deliveryFee
                                        : Number(
                                            (
                                              ord.shippingFee / Math.max(1, childOrders.length)
                                            ).toFixed(2)
                                          )
                                    }
                                  />
                                )}

                                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setChatTarget({
                                        farmerId: so.sellerId,
                                        farmerName: so.storeName,
                                        orderId: ord.id,
                                        productId: so.items[0]?.productId,
                                        productName: so.items[0]?.name,
                                      })
                                    }
                                    className="btn-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-hairline bg-white hover:border-leaf-500 text-xs font-semibold text-forest-900 cursor-pointer"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5 text-leaf-600" />
                                    {t('contactFarmer')}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleReorder(so)}
                                    className="btn-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-hairline bg-white hover:border-forest-900 text-xs font-semibold text-forest-900 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    {t('reorder')}
                                  </button>

                                  {canCancel && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCancelTarget({ so, ord });
                                        setCancelReason('');
                                      }}
                                      className="btn-press px-3 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-xs font-semibold text-red-700 cursor-pointer"
                                    >
                                      {t('cancelOrder')}
                                    </button>
                                  )}

                                  {canReturn && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReturnTarget(so);
                                        setReturnReason('');
                                      }}
                                      className="btn-press px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-900 cursor-pointer"
                                    >
                                      Request Return
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        isTrackingOpen && (
                          <OrderTrackingTimeline
                            order={ord}
                            request={orderRequests[0]}
                            events={orderEvents}
                            currentUserId={firebaseUser.uid}
                            onConfirmReceived={handleConfirmReceived}
                            deliveryFee={ord.shippingFee}
                          />
                        )
                      )}
                    </article>
                  );
                })
              )}
            </div>
          )}

          {/* WISHLIST TAB WITH MOVE TO CART & REMOVE */}
          {tab === 'wishlist' && (
            <div className="space-y-4">
              <h2 className="font-display text-xl font-bold text-forest-900">
                {t('wishlist')} ({savedProducts.length})
              </h2>
              {savedProducts.length === 0 ? (
                <div className="bg-white border border-border-hairline rounded-2xl p-10 text-center space-y-3">
                  <Heart className="w-8 h-8 text-charcoal-400 mx-auto" />
                  <p className="text-sm text-charcoal-500">You have not saved any products yet.</p>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'catalog' })}
                    className="btn-press px-4 py-2 rounded-lg bg-forest-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    Explore Marketplace
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {savedProducts.map((p) => (
                    <article
                      key={p.id}
                      className="bg-white border border-border-hairline rounded-2xl overflow-hidden shadow-xs flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => navigate({ page: 'product', productId: p.id })}
                        className="aspect-[4/3] bg-earth-50 overflow-hidden cursor-pointer"
                      >
                        <SafeImage
                          src={p.images[0]}
                          alt={p.name}
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="p-4 flex flex-col flex-1 gap-2">
                        <p className="text-xs text-charcoal-500 truncate">{p.storeName}</p>
                        <button
                          type="button"
                          onClick={() => navigate({ page: 'product', productId: p.id })}
                          className="text-left font-semibold text-sm text-forest-900 hover:underline line-clamp-1 cursor-pointer"
                        >
                          {p.name}
                        </button>
                        <p className="font-display font-bold text-forest-900 tabular-nums">
                          ₹{p.price}{' '}
                          <span className="text-xs font-normal text-charcoal-500">/ {p.unit}</span>
                        </p>
                        <div className="mt-auto pt-3 border-t border-border-hairline flex items-center gap-2">
                          <button
                            type="button"
                            disabled={p.stock <= 0}
                            onClick={() => handleMoveWishlistToCart(p.id)}
                            className="btn-press flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
                          >
                            <ShoppingCart className="w-3.5 h-3.5" />
                            {p.stock > 0 ? t('moveToCart') : t('outOfStock')}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleWishlist(p.id)}
                            aria-label={t('removeFromWishlist')}
                            className="p-2 rounded-xl border border-border-hairline hover:border-red-300 text-charcoal-500 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MESSAGES TAB (IN-APP CUSTOMER <-> FARMER CHAT) */}
          {tab === 'messages' && (
            <div className="space-y-4">
              <h2 className="font-display text-xl font-bold text-forest-900">
                {t('messages')}
              </h2>
              {threads.length === 0 ? (
                <div className="bg-white border border-border-hairline rounded-2xl p-10 text-center space-y-2">
                  <MessageCircle className="w-8 h-8 text-charcoal-400 mx-auto" />
                  <p className="text-sm font-semibold text-forest-900">No conversations yet</p>
                  <p className="text-xs text-charcoal-500">
                    Use the Contact Farmer button on any product or order card to ask questions directly.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-4 bg-white border border-border-hairline rounded-2xl overflow-hidden shadow-xs min-h-[420px]">
                  <div className="border-r border-border-hairline divide-y divide-border-hairline overflow-y-auto max-h-[520px]">
                    {threads.map((th) => {
                      const selected = activeThread?.threadId === th.threadId;
                      return (
                        <button
                          key={th.threadId}
                          type="button"
                          onClick={() => {
                            setSelectedThreadId(th.threadId);
                            void markThreadMessagesRead(th.items, 'customer');
                          }}
                          className={`w-full p-3.5 text-left transition-colors cursor-pointer ${
                            selected ? 'bg-fresh-50' : 'hover:bg-canvas-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-forest-900 truncate">
                              {th.farmerName}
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
                          {activeThread.farmerName}
                        </p>
                        {activeThread.productName && (
                          <p className="text-xs text-charcoal-500">{activeThread.productName}</p>
                        )}
                      </div>
                      <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-canvas-50/40">
                        {activeThread.items.map((m) => {
                          const mine = m.senderRole === 'customer';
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
                        onSubmit={(e) => void handleSendThreadReply(e)}
                        className="p-3 border-t border-border-hairline flex items-center gap-2 bg-white"
                      >
                        <input
                          value={replyDraft}
                          onChange={(e) => setReplyDraft(e.target.value)}
                          placeholder="Type a reply to the farmer..."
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

          {/* ADDRESSES TAB */}
          {tab === 'addresses' && (
            <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 items-start">
              <div className="space-y-3">
                <h2 className="font-display text-xl font-bold text-forest-900">
                  Saved Delivery Addresses
                </h2>
                {addresses.length === 0 ? (
                  <p className="text-sm text-charcoal-500">
                    Add a delivery address for faster checkout.
                  </p>
                ) : (
                  addresses.map((a) => (
                    <div
                      key={a.id}
                      className="p-4 rounded-xl bg-white border border-border-hairline flex justify-between gap-4"
                    >
                      <div className="text-sm">
                        <p className="font-bold text-forest-900 text-xs mb-0.5">{a.label}</p>
                        <p className="font-semibold">{a.fullName}</p>
                        <p className="text-xs text-charcoal-500 mt-0.5">
                          {a.line1}, {a.city}, {a.district}, {a.state} — {a.pinCode}
                        </p>
                        <p className="text-xs text-charcoal-500">{a.phone}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void deleteAddress(a.id).then(loadStaticData)}
                        className="text-charcoal-500 hover:text-red-600 cursor-pointer h-fit"
                        aria-label="Delete address"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => void handleAddAddress(e)}
                className="bg-white border border-border-hairline rounded-2xl p-5 space-y-3"
              >
                <h3 className="font-display text-base font-bold text-forest-900">Add Address</h3>
                <input
                  required
                  placeholder="Label (Home, Office)"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
                />
                <input
                  required
                  placeholder="Full Name"
                  value={addrName}
                  onChange={(e) => setAddrName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
                />
                <input
                  required
                  placeholder="Phone"
                  value={addrPhone}
                  onChange={(e) => setAddrPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
                />
                <input
                  required
                  placeholder="Street / Area"
                  value={line1}
                  onChange={(e) => setLine1(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
                />
                <select
                  value={state}
                  onChange={(e) => {
                    setState(e.target.value);
                    setDistrict(getDistrictsForState(e.target.value)[0] || '');
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
                >
                  {getDistrictsForState(state).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    placeholder="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
                  />
                  <input
                    required
                    maxLength={6}
                    placeholder="PIN Code"
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  className="btn-press w-full py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer"
                >
                  Save Address
                </button>
              </form>
            </div>
          )}

          {/* SUPPORT TAB */}
          {tab === 'support' && (
            <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 items-start">
              <div className="space-y-3">
                <h2 className="font-display text-xl font-bold text-forest-900">
                  My Support Requests
                </h2>
                {tickets.length === 0 ? (
                  <p className="text-sm text-charcoal-500">No tickets opened yet.</p>
                ) : (
                  tickets.map((tk) => (
                    <div
                      key={tk.id}
                      className="p-4 rounded-xl bg-white border border-border-hairline space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <div className="flex items-center gap-2 flex-wrap">
                          {tk.ticketCode && (
                            <span className="font-mono text-xs font-bold text-forest-900 bg-fresh-50 px-2 py-0.5 rounded border border-mint-200">
                              {tk.ticketCode}
                            </span>
                          )}
                          <span className="font-semibold text-charcoal-900">{tk.subject}</span>
                          {tk.category && (
                            <span className="text-[11px] uppercase tracking-wide text-charcoal-500">
                              · {tk.category}
                            </span>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold capitalize ${
                            TICKET_STATUS_STYLES[tk.status]
                          }`}
                        >
                          {tk.status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-xs text-charcoal-700">{tk.message}</p>
                      {tk.adminReply && (
                        <div className="p-3 rounded-lg bg-fresh-50 text-xs text-forest-900">
                          <span className="font-semibold">Support Reply:</span> {tk.adminReply}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => void handleTicketSubmit(e)}
                className="bg-white border border-border-hairline rounded-2xl p-5 space-y-3"
              >
                <h3 className="font-display text-base font-bold text-forest-900">
                  {t('submitTicket')}
                </h3>
                <select
                  value={ticketCategory}
                  onChange={(e) =>
                    setTicketCategory(e.target.value as NonNullable<SupportTicket['category']>)
                  }
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
                >
                  <option value="order">{t('supportOrder')}</option>
                  <option value="payment">{t('supportPayment')}</option>
                  <option value="delivery">{t('supportDelivery')}</option>
                  <option value="general">General Inquiry</option>
                </select>
                <input
                  placeholder="Order ID (optional)"
                  value={ticketOrderId}
                  onChange={(e) => setTicketOrderId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
                />
                <input
                  required
                  placeholder="Subject"
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
                />
                <textarea
                  required
                  rows={4}
                  placeholder="Describe your order or delivery question..."
                  value={ticketMsg}
                  onChange={(e) => setTicketMsg(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
                />
                <button
                  type="submit"
                  disabled={submittingTicket}
                  className="btn-press w-full py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submittingTicket ? 'Submitting...' : t('submitTicket')}
                </button>
              </form>
            </div>
          )}

          {/* PROFILE TAB */}
          {tab === 'profile' && (
            <form
              onSubmit={(e) => void handleSaveProfile(e)}
              className="max-w-lg bg-white border border-border-hairline rounded-2xl p-6 space-y-4"
            >
              <h2 className="font-display text-xl font-bold text-forest-900">My Profile</h2>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-charcoal-700">Email</label>
                <input
                  disabled
                  value={firebaseUser.email || ''}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline bg-canvas-50 text-sm text-charcoal-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-charcoal-700">Full Name</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-charcoal-700">Phone</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm"
                />
              </div>
              <button
                type="submit"
                className="btn-press px-6 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer"
              >
                Save Profile
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Cancel Order Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={t('cancelOrder')}
        description={
          cancelTarget
            ? `Cancel order ${cancelTarget.so.sellerOrderNumber} from ${cancelTarget.so.storeName}? ${
                cancelTarget.ord.paymentMethod === 'razorpay' &&
                cancelTarget.ord.paymentStatus === 'paid'
                  ? 'A refund request will be initiated with the payment provider and stays pending until confirmed.'
                  : 'The farmer and delivery network will be notified immediately.'
              }`
            : ''
        }
        confirmLabel={t('cancelOrder')}
        cancelLabel={t('cancel')}
        destructive
        busy={cancelling}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => void handleConfirmCancel()}
      >
        <div className="space-y-1.5 pt-1">
          <label className="text-xs font-semibold text-charcoal-700" htmlFor="cancel-reason-input">
            Reason for cancellation *
          </label>
          <textarea
            id="cancel-reason-input"
            rows={3}
            required
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="e.g., Ordered by mistake, changed delivery plan..."
            className="w-full px-3 py-2 rounded-xl border border-border-hairline text-xs focus:outline-none focus:border-red-600"
          />
        </div>
      </ConfirmDialog>

      {/* Return Request Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(returnTarget)}
        title="Request Return / Refund"
        description={
          returnTarget
            ? `Submit a return request for order ${returnTarget.sellerOrderNumber}. An administrator will review your request.`
            : ''
        }
        confirmLabel="Submit Return Request"
        cancelLabel={t('cancel')}
        busy={returning}
        onCancel={() => setReturnTarget(null)}
        onConfirm={() => void handleConfirmReturn()}
      >
        <div className="space-y-1.5 pt-1">
          <label className="text-xs font-semibold text-charcoal-700" htmlFor="return-reason-input">
            Reason for return
          </label>
          <textarea
            id="return-reason-input"
            rows={3}
            value={returnReason}
            onChange={(e) => setReturnReason(e.target.value)}
            placeholder="Describe any produce quality or delivery issue..."
            className="w-full px-3 py-2 rounded-xl border border-border-hairline text-xs"
          />
        </div>
      </ConfirmDialog>

      {/* Contact Farmer Modal */}
      {chatTarget && (
        <ContactFarmerModal
          open={Boolean(chatTarget)}
          onClose={() => setChatTarget(null)}
          farmerId={chatTarget.farmerId}
          farmerName={chatTarget.farmerName}
          orderId={chatTarget.orderId}
          productId={chatTarget.productId}
          productName={chatTarget.productName}
          onRequireLogin={() => navigate({ page: 'login' })}
        />
      )}

      {/* Verified Order Item Feedback Modal */}
      {reviewTarget && (
        <div
          className="fixed inset-0 z-50 bg-forest-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('giveFeedback')}
        >
          <form
            onSubmit={(e) => void handleSubmitOrderReview(e)}
            className="bg-white border border-border-hairline rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-forest-900">
                  {t('giveFeedback')}
                </h3>
                <p className="text-xs text-charcoal-500 mt-0.5">
                  Verified Purchase · {reviewTarget.item.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-1 rounded-lg hover:bg-earth-50 text-charcoal-500 cursor-pointer"
                aria-label="Close feedback dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-charcoal-700">Your Rating</p>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReviewRating(star)}
                    className="p-1 cursor-pointer transition-transform hover:scale-110"
                    aria-label={`Rate ${star} stars`}
                  >
                    <Star
                      className={`w-6 h-6 ${
                        star <= reviewRating
                          ? 'fill-harvest-500 text-harvest-500'
                          : 'text-charcoal-300'
                      }`}
                    />
                  </button>
                ))}
                <span className="text-xs font-semibold text-charcoal-700 ml-2">
                  {reviewRating} / 5
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-charcoal-700" htmlFor="order-rev-comment">
                Share your experience *
              </label>
              <textarea
                id="order-rev-comment"
                required
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="How was the freshness, packaging, and delivery?"
                className="w-full px-3 py-2 rounded-xl border border-border-hairline text-xs"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-charcoal-700">
                  Add Photo (optional)
                </span>
                <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fresh-50 border border-leaf-500/40 text-forest-900 text-[11px] font-semibold cursor-pointer">
                  {uploadingPhoto ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Upload className="w-3 h-3" />
                  )}
                  Upload
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={uploadingPhoto}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadReviewPhoto(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              {reviewImages.length > 0 && (
                <div className="flex gap-2 flex-wrap">
                  {reviewImages.map((url, idx) => (
                    <div key={url} className="relative w-14 h-14 rounded-lg overflow-hidden border">
                      <img src={url} alt="Review upload" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setReviewImages((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="absolute top-0.5 right-0.5 bg-black/70 text-white rounded-full p-0.5 cursor-pointer"
                        aria-label="Remove photo"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-4 py-2 rounded-xl border border-border-hairline text-xs font-semibold cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={submittingReview}
                className="btn-press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-forest-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {submittingReview && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Submit Review
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
