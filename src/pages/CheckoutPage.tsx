import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, CreditCard, Loader2, MapPin, Plus, ShieldCheck, Store, Truck } from 'lucide-react';
import { getDistrictsForState, INDIAN_STATES } from '../constants/indiaLocations';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  fetchActiveCoupons,
  fetchUserAddresses,
  placeMultiVendorOrder,
  saveAddress,
} from '../services/marketplaceService';
import type { Address, AppRoute, Coupon, ShippingAddressSnapshot } from '../types';

interface CheckoutPageProps {
  navigate: (next: AppRoute) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function CheckoutPage({ navigate }: CheckoutPageProps) {
  const { firebaseUser, profile } = useAuth();
  const { cart, cartSubtotal, settings, serverStatus, clearCart, refreshCatalog, pushToast } =
    useMarketplace();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddrId, setSelectedAddrId] = useState('');
  const [showNewAddr, setShowNewAddr] = useState(false);

  // New Address Form
  const [label, setLabel] = useState('Home');
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [line1, setLine1] = useState('');
  const [state, setState] = useState('Tamil Nadu');
  const [district, setDistrict] = useState('Coimbatore');
  const [city, setCity] = useState('');
  const [pinCode, setPinCode] = useState('');

  // Coupons & Payment
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'razorpay' | 'cod'>(
    serverStatus.razorpayConfigured ? 'razorpay' : 'cod'
  );
  const [placing, setPlacing] = useState(false);
  const placingRef = useRef(false);
  const [attemptNonce, setAttemptNonce] = useState(() => Math.random().toString(36).slice(2, 8));
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState<{
    orderNumber: string;
    sellerOrderNumbers: string[];
    paymentLabel: string;
    deliveryFee: number;
    total: number;
  } | null>(null);

  useEffect(() => {
    void fetchActiveCoupons().then(setCoupons);
  }, []);

  useEffect(() => {
    if (!firebaseUser) return;
    fetchUserAddresses(firebaseUser.uid)
      .then((list) => {
        setAddresses(list);
        if (list.length > 0) setSelectedAddrId(list[0].id);
        else setShowNewAddr(true);
      })
      .catch(() => setShowNewAddr(true));
  }, [firebaseUser]);

  const sellerGroups = useMemo(() => {
    const map = new Map<string, { storeName: string; subtotal: number; items: typeof cart }>();
    for (const item of cart) {
      const ex = map.get(item.sellerId);
      if (ex) {
        ex.items.push(item);
        ex.subtotal += item.price * item.quantity;
      } else {
        map.set(item.sellerId, {
          storeName: item.storeName,
          subtotal: item.price * item.quantity,
          items: [item],
        });
      }
    }
    return Array.from(map.entries());
  }, [cart]);

  const discountAmount = useMemo(() => {
    if (!appliedCoupon || cartSubtotal < appliedCoupon.minOrder) return 0;
    const raw =
      appliedCoupon.discountType === 'percent'
        ? (cartSubtotal * appliedCoupon.discountValue) / 100
        : appliedCoupon.discountValue;
    return Number(Math.min(raw, appliedCoupon.maxDiscount, cartSubtotal).toFixed(2));
  }, [appliedCoupon, cartSubtotal]);

  const shippingFee =
    cartSubtotal >= settings.freeShippingThreshold ? 0 : settings.defaultShippingFee;
  const tax = Number((((cartSubtotal - discountAmount) * settings.taxRatePercent) / 100).toFixed(2));
  const grandTotal = Number(Math.max(0, cartSubtotal - discountAmount + shippingFee + tax).toFixed(2));

  // Stable idempotency key per checkout snapshot prevents duplicate orders on double-clicks/retries
  const idempotencyKey = useMemo(() => {
    const cartSig = cart
      .map((i) => `${i.productId}:${i.quantity}`)
      .sort()
      .join('|');
    const raw = `${firebaseUser?.uid || 'anon'}|${selectedAddrId}|${paymentMethod}|${appliedCoupon?.code || ''}|${cartSig}|${attemptNonce}`;
    let hash = 5381;
    for (let i = 0; i < raw.length; i++) {
      hash = ((hash << 5) + hash + raw.charCodeAt(i)) | 0;
    }
    return `chk_${Math.abs(hash).toString(36)}_${attemptNonce}`;
  }, [firebaseUser?.uid, selectedAddrId, paymentMethod, appliedCoupon?.code, cart, attemptNonce]);

  const applyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    const match = coupons.find((c) => c.code.toUpperCase() === code && c.active);
    if (!match) {
      pushToast('Coupon code not found or inactive.', 'error');
      return;
    }
    if (cartSubtotal < match.minOrder) {
      pushToast(`Minimum order ₹${match.minOrder} required for ${match.code}.`, 'error');
      return;
    }
    setAppliedCoupon(match);
    pushToast(`Coupon ${match.code} applied.`, 'success');
  };

  const handleSaveAddress = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!/^\d{6}$/.test(pinCode)) {
      setError('PIN Code must be 6 digits.');
      return;
    }
    try {
      const id = await saveAddress(firebaseUser.uid, {
        label,
        fullName,
        phone,
        line1,
        state,
        district,
        city,
        pinCode,
        isDefault: addresses.length === 0,
      });
      const updated = await fetchUserAddresses(firebaseUser.uid);
      setAddresses(updated);
      setSelectedAddrId(id);
      setShowNewAddr(false);
      setError('');
      pushToast('Delivery address saved.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save address.');
    }
  };

  const handlePlaceOrder = async () => {
    if (placingRef.current || placing) {
      return;
    }
    if (!firebaseUser) {
      navigate({ page: 'login' });
      return;
    }
    if (profile?.status === 'suspended') {
      setError('Your account is currently suspended and cannot place orders. Please contact AgriMart support.');
      return;
    }
    if (!firebaseUser.emailVerified) {
      setError('Please verify your email address before placing an order.');
      return;
    }
    const addr = addresses.find((a) => a.id === selectedAddrId);
    if (!addr) {
      setError('Please select or save a delivery address first.');
      return;
    }

    const shippingSnapshot: ShippingAddressSnapshot = {
      label: addr.label,
      fullName: addr.fullName,
      phone: addr.phone,
      line1: addr.line1,
      line2: addr.line2,
      state: addr.state,
      district: addr.district,
      city: addr.city,
      pinCode: addr.pinCode,
    };

    placingRef.current = true;
    setError('');
    setPlacing(true);

    try {
      if (paymentMethod === 'cod') {
        if (!settings.codEnabled) {
          throw new Error('Cash on Delivery is currently disabled by Admin.');
        }
        const res = await placeMultiVendorOrder({
          customerId: firebaseUser.uid,
          customerName: profile?.fullName || addr.fullName,
          customerEmail: firebaseUser.email || '',
          cartItems: cart,
          shippingAddress: shippingSnapshot,
          settings,
          couponCode: appliedCoupon?.code,
          discountAmount,
          paymentMethod: 'cod',
          paymentStatus: 'pending',
          verifiedOnServer: false,
          idempotencyKey,
        });
        clearCart();
        setAttemptNonce(Math.random().toString(36).slice(2, 8));
        void refreshCatalog();
        pushToast(`Order ${res.orderNumber} placed successfully!`, 'success');
        setConfirmation({
          ...res,
          paymentLabel: 'Cash on Delivery (Confirmed · Pay on delivery)',
        });
        return;
      }

      // Razorpay flow — real server order + cryptographic signature check
      const orderRes = await fetch('/api/payments/razorpay/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountInRupees: grandTotal,
          receipt: `AM_${Date.now().toString(36)}`,
          notes: { customerId: firebaseUser.uid, stores: String(sellerGroups.length) },
        }),
      });
      const orderData = (await orderRes.json()) as {
        orderId?: string;
        amount?: number;
        currency?: string;
        keyId?: string;
        error?: string;
      };
      if (!orderRes.ok || !orderData.orderId || !orderData.keyId) {
        throw new Error(
          orderData.error || 'Razorpay order could not be created on the server.'
        );
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout script.');
      }

      await new Promise<void>((resolve, reject) => {
        const rzp = new window.Razorpay!({
          key: orderData.keyId,
          amount: orderData.amount,
          currency: orderData.currency || 'INR',
          name: 'AgriMart Marketplace',
          description: `Order split across ${sellerGroups.length} farm store(s)`,
          order_id: orderData.orderId,
          prefill: {
            name: addr.fullName,
            email: firebaseUser.email || '',
            contact: addr.phone,
          },
          theme: { color: '#143B28' },
          modal: {
            ondismiss: () => reject(new Error('Payment cancelled before completion.')),
          },
          handler: async (resp: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const verifyRes = await fetch('/api/payments/razorpay/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(resp),
              });
              const verifyData = (await verifyRes.json()) as { verified?: boolean; error?: string };
              if (!verifyRes.ok || !verifyData.verified) {
                reject(new Error(verifyData.error || 'Payment signature verification failed.'));
                return;
              }

              const placed = await placeMultiVendorOrder({
                customerId: firebaseUser.uid,
                customerName: profile?.fullName || addr.fullName,
                customerEmail: firebaseUser.email || '',
                cartItems: cart,
                shippingAddress: shippingSnapshot,
                settings,
                couponCode: appliedCoupon?.code,
                discountAmount,
                paymentMethod: 'razorpay',
                paymentStatus: 'paid',
                razorpayOrderId: resp.razorpay_order_id,
                razorpayPaymentId: resp.razorpay_payment_id,
                verifiedOnServer: true,
                idempotencyKey,
              });
              clearCart();
              setAttemptNonce(Math.random().toString(36).slice(2, 8));
              void refreshCatalog();
              pushToast(`Order ${placed.orderNumber} placed successfully!`, 'success');
              setConfirmation({
                ...placed,
                paymentLabel: `Paid via Razorpay (Verified · ${resp.razorpay_payment_id})`,
              });
              resolve();
            } catch (e) {
              reject(e);
            }
          },
        });
        rzp.open();
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      placingRef.current = false;
      setPlacing(false);
    }
  };

  if (confirmation) {
    return (
      <main className="max-w-2xl mx-auto px-4 py-14">
        <div className="bg-white border border-border-hairline rounded-2xl p-8 space-y-6 text-center">
          <div className="w-14 h-14 rounded-full bg-fresh-50 text-fresh-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-leaf-700 mb-1">
              Order Placed Successfully
            </p>
            <h1 className="font-display text-2xl font-bold text-charcoal-900">
              Order {confirmation.orderNumber} Confirmed
            </h1>
            <p className="text-sm text-charcoal-500 mt-1">{confirmation.paymentLabel}</p>
            <p className="text-xs text-charcoal-700 mt-2">
              Total:{' '}
              <strong className="text-forest-900 tabular-nums">
                ₹{confirmation.total.toFixed(2)}
              </strong>
              {' · '}
              Delivery Charge:{' '}
              <strong className="text-forest-900 tabular-nums">
                {confirmation.deliveryFee === 0 ? 'Free' : `₹${confirmation.deliveryFee.toFixed(2)}`}
              </strong>
            </p>
          </div>
          <div className="bg-canvas-50 rounded-xl p-5 text-left space-y-2 border border-border-hairline">
            <p className="text-xs font-semibold text-charcoal-700">
              Automatically split into {confirmation.sellerOrderNumbers.length} seller order(s):
            </p>
            {confirmation.sellerOrderNumbers.map((no) => (
              <div key={no} className="flex items-center justify-between text-sm font-mono text-forest-900">
                <span>{no}</span>
                <span className="text-xs font-sans text-charcoal-500">Confirmed</span>
              </div>
            ))}
            <p className="text-xs text-leaf-700 font-medium pt-2 border-t border-border-hairline">
              Delivery request queued for approved delivery agents on the Delivery Portal. Track live updates in My Orders.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate({ page: 'customer', tab: 'orders' })}
              className="px-6 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer inline-flex items-center gap-2"
            >
              <Truck className="w-4 h-4" />
              Track Order
            </button>
            <button
              type="button"
              onClick={() => navigate({ page: 'catalog' })}
              className="px-6 py-2.5 rounded-lg border border-border-hairline text-sm font-semibold text-charcoal-900 cursor-pointer"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!firebaseUser) {
    return (
      <main className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold">Sign in required for checkout</h1>
        <p className="text-sm text-charcoal-500">
          Your cart is saved. Please sign in to choose a delivery address and complete your order.
        </p>
        <button
          type="button"
          onClick={() => navigate({ page: 'login' })}
          className="px-6 py-3 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer"
        >
          Sign in to Continue
        </button>
      </main>
    );
  }

  if (profile?.status === 'suspended') {
    return (
      <main className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-red-700">Account Suspended</h1>
        <p className="text-sm text-charcoal-500">
          Your customer account must be active to complete checkout. Please contact AgriMart support.
        </p>
        <button
          type="button"
          onClick={() => navigate({ page: 'home' })}
          className="px-6 py-3 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer"
        >
          Return to Marketplace
        </button>
      </main>
    );
  }

  if (cart.length === 0) {
    return (
      <main className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold">Your cart is empty</h1>
        <p className="text-sm text-charcoal-500">Browse fresh harvests from verified Indian farms to check out.</p>
        <button
          type="button"
          onClick={() => navigate({ page: 'catalog' })}
          className="px-6 py-3 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer"
        >
          Browse Marketplace
        </button>
      </main>
    );
  }

  return (
    <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-8">
      <h1 className="font-display text-2xl sm:text-3xl font-bold text-charcoal-900 mb-6">
        Multi-Vendor Checkout
      </h1>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-8 items-start">
        <div className="space-y-6">
          {/* Delivery Address */}
          <section className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold flex items-center gap-2">
                <MapPin className="w-5 h-5 text-fresh-600" />
                Delivery Address
              </h2>
              <button
                type="button"
                onClick={() => setShowNewAddr(!showNewAddr)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-forest-900 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {showNewAddr ? 'Cancel' : 'Add New'}
              </button>
            </div>

            {addresses.length > 0 && !showNewAddr && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {addresses.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedAddrId(a.id)}
                    className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                      selectedAddrId === a.id
                        ? 'border-forest-900 bg-fresh-50'
                        : 'border-border-hairline hover:border-charcoal-500'
                    }`}
                  >
                    <p className="text-xs font-bold text-forest-900 mb-1">{a.label}</p>
                    <p className="text-sm font-semibold text-charcoal-900">{a.fullName}</p>
                    <p className="text-xs text-charcoal-500 mt-0.5">
                      {a.line1}, {a.city}, {a.district}, {a.state} — {a.pinCode}
                    </p>
                    <p className="text-xs text-charcoal-500 mt-0.5">{a.phone}</p>
                  </button>
                ))}
              </div>
            )}

            {showNewAddr && (
              <form onSubmit={(e) => void handleSaveAddress(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <input required placeholder="Label (Home / Office)" value={label} onChange={(e) => setLabel(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
                <input required placeholder="Recipient Name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
                <input required placeholder="Phone (+91...)" value={phone} onChange={(e) => setPhone(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
                <input required placeholder="House / Street / Landmark" value={line1} onChange={(e) => setLine1(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
                <select value={state} onChange={(e) => { setState(e.target.value); setDistrict(getDistrictsForState(e.target.value)[0] || ''); }} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                  {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <select value={district} onChange={(e) => setDistrict(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                  {getDistrictsForState(state).map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <input required placeholder="City / Town" value={city} onChange={(e) => setCity(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
                <input required maxLength={6} pattern="[0-9]{6}" placeholder="6-digit PIN Code" value={pinCode} onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm tabular-nums" />
                <button type="submit" className="sm:col-span-2 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer">
                  Save Delivery Address
                </button>
              </form>
            )}
          </section>

          {/* Split Order Preview */}
          <section className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <Store className="w-5 h-5 text-fresh-600" />
              Vendor Order Split ({sellerGroups.length} {sellerGroups.length === 1 ? 'Shipment' : 'Shipments'})
            </h2>
            <p className="text-xs text-charcoal-500">
              Your single order is automatically partitioned into independent Seller Orders so each farmer processes and ships only their items.
            </p>
            <div className="space-y-4">
              {sellerGroups.map(([sellerId, g], idx) => (
                <div key={sellerId} className="p-4 rounded-xl bg-canvas-50 border border-border-hairline space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-forest-900">
                    <span>Shipment F0{idx + 1} · {g.storeName}</span>
                    <span className="tabular-nums">₹{g.subtotal.toFixed(2)}</span>
                  </div>
                  {g.items.map((i) => (
                    <div key={i.productId} className="flex justify-between text-xs text-charcoal-700">
                      <span>{i.name} × {i.quantity} {i.unit}</span>
                      <span className="tabular-nums">₹{(i.price * i.quantity).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>

          {/* Payment Method */}
          <section className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-fresh-600" />
              Payment Method
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPaymentMethod('razorpay')}
                className={`p-4 rounded-xl border text-left cursor-pointer ${
                  paymentMethod === 'razorpay'
                    ? 'border-forest-900 bg-fresh-50'
                    : 'border-border-hairline'
                }`}
              >
                <p className="text-sm font-bold text-charcoal-900">Razorpay Online ({serverStatus.razorpayMode} mode)</p>
                <p className="text-xs text-charcoal-500 mt-1">
                  {serverStatus.razorpayConfigured
                    ? 'UPI, Cards, Netbanking — server-verified HMAC signature.'
                    : 'Requires RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in Settings > Secrets.'}
                </p>
              </button>

              <button
                type="button"
                disabled={!settings.codEnabled}
                onClick={() => setPaymentMethod('cod')}
                className={`p-4 rounded-xl border text-left cursor-pointer disabled:opacity-45 ${
                  paymentMethod === 'cod'
                    ? 'border-forest-900 bg-fresh-50'
                    : 'border-border-hairline'
                }`}
              >
                <p className="text-sm font-bold text-charcoal-900 inline-flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-fresh-600" />
                  Cash on Delivery
                </p>
                <p className="text-xs text-charcoal-500 mt-1">
                  {settings.codEnabled
                    ? 'Pay when your farm shipments arrive at your doorstep.'
                    : 'Disabled by marketplace admin.'}
                </p>
              </button>
            </div>
          </section>
        </div>

        {/* Right Summary */}
        <aside className="bg-white border border-border-hairline rounded-2xl p-6 space-y-5 lg:sticky lg:top-24">
          <h2 className="font-display text-lg font-bold text-charcoal-900">Order Summary</h2>

          <div className="flex gap-2">
            <input
              type="text"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value)}
              placeholder="Coupon code (e.g. HARVEST10)"
              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-border-hairline text-xs uppercase"
            />
            <button
              type="button"
              onClick={applyCoupon}
              className="px-4 py-2 rounded-lg bg-canvas-50 border border-border-hairline text-xs font-semibold hover:bg-fresh-50 cursor-pointer"
            >
              Apply
            </button>
          </div>

          <dl className="space-y-2.5 text-sm border-t border-border-hairline pt-4">
            <div className="flex justify-between">
              <dt className="text-charcoal-500">Items Subtotal</dt>
              <dd className="tabular-nums font-medium">₹{cartSubtotal.toFixed(2)}</dd>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-fresh-600">
                <dt>Coupon ({appliedCoupon?.code})</dt>
                <dd className="tabular-nums font-medium">− ₹{discountAmount.toFixed(2)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-charcoal-500">Delivery Charges</dt>
              <dd className="tabular-nums font-medium">
                {shippingFee === 0 ? 'Free' : `₹${shippingFee.toFixed(2)}`}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-charcoal-500">GST ({settings.taxRatePercent}%)</dt>
              <dd className="tabular-nums font-medium">₹{tax.toFixed(2)}</dd>
            </div>
            <div className="flex justify-between pt-3 border-t border-border-hairline text-base font-bold text-charcoal-900">
              <dt>Total Payable</dt>
              <dd className="tabular-nums font-display text-xl">₹{grandTotal.toFixed(2)}</dd>
            </div>
          </dl>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={placing}
            onClick={() => void handlePlaceOrder()}
            className="w-full py-3.5 rounded-lg bg-harvest-500 hover:bg-harvest-600 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            {placing && <Loader2 className="w-4 h-4 animate-spin" />}
            {paymentMethod === 'razorpay' ? `Pay ₹${grandTotal.toFixed(2)} with Razorpay` : `Place Order (COD · ₹${grandTotal.toFixed(2)})`}
          </button>

          <p className="text-[11px] text-charcoal-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-fresh-600 shrink-0" />
            Historical price snapshots saved at purchase time.
          </p>
        </aside>
      </div>
    </main>
  );
}
