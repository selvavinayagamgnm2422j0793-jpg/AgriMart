import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Heart,
  LifeBuoy,
  MapPin,
  Package,
  Radio,
  Trash2,
  User,
} from 'lucide-react';
import { OrderTrackingTimeline } from '../components/OrderTrackingTimeline';
import { ProductCard } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';
import { getDistrictsForState, INDIAN_STATES } from '../constants/indiaLocations';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  formatDeliveryStatusLabel,
  subscribeCustomerDeliveryRequests,
  subscribeCustomerOrders,
  subscribeCustomerTrackingEvents,
} from '../services/deliveryService';
import {
  createSupportTicket,
  deleteAddress,
  fetchCustomerSellerOrders,
  fetchUserAddresses,
  fetchUserTickets,
  saveAddress,
  updateOwnUserProfile,
  updateSellerOrderStatus,
} from '../services/marketplaceService';
import type {
  Address,
  AppRoute,
  DeliveryRequest,
  Order,
  SellerOrder,
  SupportTicket,
  TrackingEvent,
} from '../types';

interface CustomerDashboardProps {
  initialTab?: string;
  navigate: (next: AppRoute) => void;
}

export function CustomerDashboard({ initialTab = 'orders', navigate }: CustomerDashboardProps) {
  const { firebaseUser, profile, refreshProfile } = useAuth();
  const { products, wishlist, pushToast } = useMarketplace();
  const [tab, setTab] = useState(initialTab);

  const [orders, setOrders] = useState<Order[]>([]);
  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [deliveryRequests, setDeliveryRequests] = useState<DeliveryRequest[]>([]);
  const [trackingEvents, setTrackingEvents] = useState<TrackingEvent[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);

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
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMsg, setTicketMsg] = useState('');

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

  // Real-time Firestore listeners for orders, delivery requests, and tracking timeline (VIEW-ONLY)
  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    setLoading(true);
    void loadStaticData();

    const unsubOrders = subscribeCustomerOrders(uid, (list) => {
      setOrders(list);
      setLoading(false);
    });
    const unsubRequests = subscribeCustomerDeliveryRequests(uid, setDeliveryRequests);
    const unsubEvents = subscribeCustomerTrackingEvents(uid, setTrackingEvents);

    return () => {
      unsubOrders();
      unsubRequests();
      unsubEvents();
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
          Your customer account is currently suspended and shopping operations are disabled. Please contact AgriMart support.
        </p>
      </main>
    );
  }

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

  const handleCancelOrReturn = async (so: SellerOrder) => {
    const isCancel = so.status === 'Pending Payment' || so.status === 'Confirmed';
    const nextStatus = isCancel ? 'Cancelled' : 'Return Requested';
    try {
      await updateSellerOrderStatus(
        so.id,
        nextStatus,
        isCancel
          ? { cancellationReason: 'Requested by customer' }
          : { returnReason: 'Quality / return requested by customer' }
      );
      await loadStaticData();
      pushToast(`Order ${so.sellerOrderNumber} marked ${nextStatus}.`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const handleTicketSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await createSupportTicket(
        firebaseUser.uid,
        profile?.fullName || 'Customer',
        ticketSubject,
        ticketMsg
      );
      setTicketSubject('');
      setTicketMsg('');
      await loadStaticData();
      pushToast('Support request submitted.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not send request.', 'error');
    }
  };

  const navItems = [
    { id: 'orders', label: 'My Orders & Track Order', Icon: Package },
    { id: 'wishlist', label: `Wishlist (${savedProducts.length})`, Icon: Heart },
    { id: 'addresses', label: 'Delivery Addresses', Icon: MapPin },
    { id: 'support', label: 'Customer Support', Icon: LifeBuoy },
    { id: 'profile', label: 'My Profile', Icon: User },
  ];

  return (
    <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-forest-900">
          Customer Account
        </h1>
        <p className="text-sm text-charcoal-500 mt-0.5">
          View-only real-time order tracking, saved produce, delivery addresses, and support requests.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[252px_1fr] gap-8 items-start">
        <aside className="bg-forest-900 text-white rounded-2xl p-3 space-y-1 shadow-md lg:sticky lg:top-24">
          <div className="px-3.5 py-2.5 mb-1 border-b border-white/10">
            <p className="text-xs font-semibold text-mint-100">My Account</p>
          </div>
          {navItems.map(({ id, label: lbl, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 cursor-pointer ${
                tab === id
                  ? 'bg-leaf-500 text-forest-950 font-semibold shadow-sm'
                  : 'text-white/85 hover:bg-forest-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{lbl}</span>
            </button>
          ))}
        </aside>

        <section className="min-w-0 space-y-6">
          {tab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold text-forest-900 flex items-center gap-2">
                    My Orders & Track Order
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-leaf-700 bg-fresh-50 border border-mint-200 px-2 py-0.5 rounded-full">
                      <Radio className="w-3 h-3" />
                      Live Updates
                    </span>
                  </h2>
                  <p className="text-xs text-charcoal-500 mt-0.5">
                    Delivery progress updates automatically as your assigned partner moves from farm pickup to doorstep.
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
                    className="px-4 py-2 rounded-lg bg-forest-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    Shop Marketplace
                  </button>
                </div>
              ) : (
                orders.map((ord) => {
                  const childOrders = sellerOrders.filter((s) => s.mainOrderId === ord.id);
                  const orderEvents = trackingEvents.filter((e) => e.orderId === ord.id);
                  const orderRequests = deliveryRequests.filter((r) => r.orderId === ord.id);

                  return (
                    <article key={ord.id} className="bg-white border border-border-hairline rounded-2xl p-6 space-y-5 shadow-xs">
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-border-hairline">
                        <div>
                          <p className="font-mono text-sm font-bold text-forest-900">
                            Order ID: {ord.orderNumber}
                          </p>
                          <p className="text-xs text-charcoal-500 mt-0.5">
                            {ord.paymentMethod.toUpperCase()} · Payment: <span className="capitalize font-medium">{ord.paymentStatus}</span>
                            {ord.createdAt?.seconds
                              ? ` · Placed ${new Date(ord.createdAt.seconds * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
                              : ''}
                          </p>
                          <p className="text-xs text-charcoal-700 mt-1 flex items-start gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-forest-900 shrink-0 mt-0.5" />
                            <span>
                              Deliver to: {ord.shippingAddress.fullName}, {ord.shippingAddress.line1}, {ord.shippingAddress.city}, {ord.shippingAddress.district}, {ord.shippingAddress.state} — {ord.shippingAddress.pinCode}
                            </span>
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-display text-xl font-bold text-forest-900 tabular-nums">
                            ₹{ord.total.toFixed(2)}
                          </p>
                          <p className="text-xs text-leaf-700 font-semibold">
                            {formatDeliveryStatusLabel(ord.deliveryStatus || 'pending')}
                          </p>
                          {ord.integrationStatus && ord.integrationStatus !== 'not_required' && (
                            <p
                              className={`text-[11px] font-medium mt-0.5 ${
                                ord.integrationStatus === 'synced'
                                  ? 'text-leaf-700'
                                  : ord.integrationStatus === 'sync_failed'
                                    ? 'text-amber-700'
                                    : 'text-charcoal-500'
                              }`}
                            >
                              {ord.integrationStatus === 'synced'
                                ? 'Synced with Delivery Hub'
                                : ord.integrationStatus === 'sync_failed'
                                  ? 'Delivery sync retry queued'
                                  : 'Pending Delivery Hub sync'}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* If seller orders are loaded, show per-farm items + live tracking timeline */}
                      {childOrders.length > 0 ? (
                        <div className="space-y-4">
                          {childOrders.map((so) => {
                            const req = orderRequests.find((r) => r.sellerOrderId === so.id);
                            const evs = orderEvents.filter((e) => e.sellerOrderId === so.id);
                            return (
                              <div key={so.id} className="space-y-3 rounded-xl border border-border-hairline p-4 bg-canvas-50/40">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <div>
                                    <span className="font-mono font-semibold text-forest-900">{so.sellerOrderNumber}</span>
                                    <span className="mx-1.5 text-charcoal-400">·</span>
                                    <span className="font-semibold text-charcoal-900">{so.storeName}</span>
                                  </div>
                                  <span className="text-xs font-semibold text-leaf-700">
                                    {req ? formatDeliveryStatusLabel(req.status) : so.status}
                                  </span>
                                </div>

                                {/* Product Images, Names, Quantities */}
                                <ul className="space-y-2">
                                  {so.items.map((item, idx) => (
                                    <li key={idx} className="flex items-center justify-between gap-3 bg-white border border-border-hairline rounded-lg p-2.5 text-xs">
                                      <div className="flex items-center gap-3 min-w-0">
                                        <SafeImage
                                          src={item.image}
                                          alt={item.name}
                                          className="w-12 h-12 rounded-lg object-cover border border-border-hairline shrink-0"
                                        />
                                        <div className="min-w-0">
                                          <p className="font-semibold text-charcoal-900 truncate">{item.name}</p>
                                          <p className="text-charcoal-500">
                                            Qty: {item.quantity} {item.unit} · ₹{item.price.toFixed(2)} each
                                          </p>
                                        </div>
                                      </div>
                                      <span className="tabular-nums font-semibold text-forest-900 shrink-0">
                                        ₹{item.lineTotal.toFixed(2)}
                                      </span>
                                    </li>
                                  ))}
                                </ul>

                                {/* Strictly VIEW-ONLY 6-Step Real-Time Order Tracking Timeline */}
                                <OrderTrackingTimeline
                                  order={ord}
                                  request={req}
                                  events={evs.length > 0 ? evs : orderEvents}
                                />

                                {(so.status === 'Confirmed' || so.status === 'Pending Payment' || so.status === 'Delivered') &&
                                  (!req || req.status === 'pending' || req.status === 'delivered') && (
                                    <div className="flex justify-end">
                                      <button
                                        type="button"
                                        onClick={() => void handleCancelOrReturn(so)}
                                        className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                                      >
                                        {so.status === 'Delivered' ? 'Request Return / Refund' : 'Cancel Order'}
                                      </button>
                                    </div>
                                  )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <OrderTrackingTimeline
                          order={ord}
                          request={orderRequests[0]}
                          events={orderEvents}
                        />
                      )}
                    </article>
                  );
                })
              )}
            </div>
          )}

          {tab === 'wishlist' && (
            <div className="space-y-4">
              <h2 className="font-display text-xl font-bold text-forest-900">Saved Wishlist</h2>
              {savedProducts.length === 0 ? (
                <p className="text-sm text-charcoal-500">You have not saved any products yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {savedProducts.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      onOpenProduct={(id) => navigate({ page: 'product', productId: id })}
                      onOpenStore={(id) => navigate({ page: 'store', storeId: id })}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'addresses' && (
            <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 items-start">
              <div className="space-y-3">
                <h2 className="font-display text-xl font-bold text-forest-900">Saved Delivery Addresses</h2>
                {addresses.length === 0 ? (
                  <p className="text-sm text-charcoal-500">Add a delivery address for faster checkout.</p>
                ) : (
                  addresses.map((a) => (
                    <div key={a.id} className="p-4 rounded-xl bg-white border border-border-hairline flex justify-between gap-4">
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

              <form onSubmit={(e) => void handleAddAddress(e)} className="bg-white border border-border-hairline rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-forest-900">Add Address</h3>
                <input required placeholder="Label (Home, Office)" value={label} onChange={(e) => setLabel(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                <input required placeholder="Full Name" value={addrName} onChange={(e) => setAddrName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                <input required placeholder="Phone" value={addrPhone} onChange={(e) => setAddrPhone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                <input required placeholder="Street / Area" value={line1} onChange={(e) => setLine1(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                <select value={state} onChange={(e) => { setState(e.target.value); setDistrict(getDistrictsForState(e.target.value)[0] || ''); }} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm">
                  {INDIAN_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
                <select value={district} onChange={(e) => setDistrict(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm">
                  {getDistrictsForState(state).map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input required placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                  <input required maxLength={6} placeholder="PIN Code" value={pinCode} onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm tabular-nums" />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer">
                  Save Address
                </button>
              </form>
            </div>
          )}

          {tab === 'support' && (
            <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 items-start">
              <div className="space-y-3">
                <h2 className="font-display text-xl font-bold text-forest-900">My Support Requests</h2>
                {tickets.length === 0 ? (
                  <p className="text-sm text-charcoal-500">No tickets opened yet.</p>
                ) : (
                  tickets.map((t) => (
                    <div key={t.id} className="p-4 rounded-xl bg-white border border-border-hairline space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="font-semibold text-charcoal-900">{t.subject}</span>
                        <span className="text-xs font-semibold text-leaf-700 capitalize">{t.status.replace('_', ' ')}</span>
                      </div>
                      <p className="text-xs text-charcoal-700">{t.message}</p>
                      {t.adminReply && (
                        <div className="p-3 rounded-lg bg-fresh-50 text-xs text-forest-900">
                          <span className="font-semibold">Support Reply:</span> {t.adminReply}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={(e) => void handleTicketSubmit(e)} className="bg-white border border-border-hairline rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-forest-900">Open a Support Ticket</h3>
                <input required placeholder="Subject" value={ticketSubject} onChange={(e) => setTicketSubject(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                <textarea required rows={4} placeholder="Describe your order or delivery question..." value={ticketMsg} onChange={(e) => setTicketMsg(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm" />
                <button type="submit" className="w-full py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer">
                  Submit Request
                </button>
              </form>
            </div>
          )}

          {tab === 'profile' && (
            <form onSubmit={(e) => void handleSaveProfile(e)} className="max-w-lg bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-xl font-bold text-forest-900">My Profile</h2>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-charcoal-700">Email</label>
                <input disabled value={firebaseUser.email || ''} className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline bg-canvas-50 text-sm text-charcoal-500" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-charcoal-700">Full Name</label>
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-charcoal-700">Phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
              </div>
              <button type="submit" className="px-6 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer">
                Save Profile
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
