import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Clock,
  ExternalLink,
  IndianRupee,
  MapPin,
  Navigation,
  Power,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { registerPartnerFcmToken } from '../lib/fcm';
import {
  acceptDeliveryRequest,
  advanceDeliveryStatus,
  DELIVERY_STATUS_LABELS,
  DELIVERY_WORKFLOW_NEXT,
  EXTERNAL_DELIVERY_APP_URL,
  markNotificationStatus,
  rejectDeliveryRequest,
  subscribeAvailableDeliveryRequests,
  subscribePartnerAssignments,
  subscribePartnerDeliveryRequests,
  subscribeUserNotifications,
  togglePartnerAvailability,
  updateDeliveryLiveLocation,
} from '../services/deliveryService';
import { fetchOwnDeliveryPartner, fetchPartnerShipments } from '../services/marketplaceService';
import type {
  AppRoute,
  DeliveryAssignment,
  DeliveryPartner,
  DeliveryRequest,
  DeliveryRequestStatus,
  NotificationItem,
  ShipmentRecord,
} from '../types';

interface DeliveryDashboardProps {
  initialTab?: string;
  navigate: (next: AppRoute) => void;
}

type DeliveryTab =
  | 'requests'
  | 'accepted'
  | 'pickup_pending'
  | 'picked_up'
  | 'out_for_delivery'
  | 'delivered'
  | 'rejected'
  | 'history'
  | 'notifications'
  | 'earnings';

const ACTION_LABELS: Partial<Record<DeliveryRequestStatus, string>> = {
  pickup_confirmed: 'Confirm Pickup Arrival',
  picked_up: 'Mark Picked Up',
  out_for_delivery: 'Mark Out for Delivery',
  delivered: 'Mark Delivered',
};

export function DeliveryDashboard({ initialTab = 'requests', navigate }: DeliveryDashboardProps) {
  const { firebaseUser, deliveryStatus } = useAuth();
  const { pushToast } = useMarketplace();
  const [partner, setPartner] = useState<DeliveryPartner | null>(null);
  const [openRequests, setOpenRequests] = useState<DeliveryRequest[]>([]);
  const [myRequests, setMyRequests] = useState<DeliveryRequest[]>([]);
  const [assignments, setAssignments] = useState<DeliveryAssignment[]>([]);
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [tab, setTab] = useState<DeliveryTab>(
    ([
      'requests',
      'accepted',
      'pickup_pending',
      'picked_up',
      'out_for_delivery',
      'delivered',
      'rejected',
      'history',
      'notifications',
      'earnings',
    ].includes(initialTab)
      ? initialTab
      : 'requests') as DeliveryTab
  );
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sharingGpsId, setSharingGpsId] = useState<string | null>(null);
  const gpsWatchRef = useRef<number | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    setLoading(true);

    void Promise.all([fetchOwnDeliveryPartner(uid), fetchPartnerShipments(uid)])
      .then(([p, s]) => {
        setPartner(p);
        setShipments(s);
      })
      .finally(() => setLoading(false));

    const unsubOpen = subscribeAvailableDeliveryRequests(setOpenRequests);
    const unsubMine = subscribePartnerDeliveryRequests(uid, setMyRequests);
    const unsubAssign = subscribePartnerAssignments(uid, setAssignments);
    const unsubNotif = subscribeUserNotifications(uid, setNotifications);

    return () => {
      unsubOpen();
      unsubMine();
      unsubAssign();
      unsubNotif();
      if (gpsWatchRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
        gpsWatchRef.current = null;
      }
    };
  }, [firebaseUser]);

  const effectiveStatus = partner?.verificationStatus || deliveryStatus || 'pending';
  const isApproved = effectiveStatus === 'approved';
  const isAvailable = partner?.isAvailable !== false;

  const newRequests = useMemo(
    () =>
      openRequests.filter(
        (r) =>
          r.status === 'pending' &&
          r.assignedPartnerId === null &&
          firebaseUser &&
          !r.rejectedBy.includes(firebaseUser.uid)
      ),
    [openRequests, firebaseUser]
  );

  const rejectedRequests = useMemo(
    () =>
      openRequests.filter(
        (r) => firebaseUser && r.rejectedBy.includes(firebaseUser.uid)
      ),
    [openRequests, firebaseUser]
  );

  const acceptedList = useMemo(
    () => myRequests.filter((r) => r.status === 'accepted'),
    [myRequests]
  );
  const pickupPendingList = useMemo(
    () => myRequests.filter((r) => r.status === 'pickup_confirmed'),
    [myRequests]
  );
  const pickedUpList = useMemo(
    () => myRequests.filter((r) => r.status === 'picked_up'),
    [myRequests]
  );
  const outForDeliveryList = useMemo(
    () => myRequests.filter((r) => r.status === 'out_for_delivery'),
    [myRequests]
  );
  const deliveredList = useMemo(
    () => myRequests.filter((r) => r.status === 'delivered'),
    [myRequests]
  );
  const cancelledList = useMemo(
    () => myRequests.filter((r) => r.status === 'cancelled'),
    [myRequests]
  );
  const historyList = useMemo(
    () => myRequests.filter((r) => r.status === 'delivered' || r.status === 'cancelled'),
    [myRequests]
  );

  const completedAssignments = useMemo(
    () => assignments.filter((a) => a.status === 'delivered'),
    [assignments]
  );
  const totalEarnings = useMemo(
    () => completedAssignments.reduce((sum, a) => sum + Number(a.deliveryFee || 0), 0),
    [completedAssignments]
  );
  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  if (!firebaseUser) {
    return (
      <main className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-forest-900">Delivery Partner Sign In</h1>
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

  const handleToggleAvailability = async () => {
    if (!partner || !isApproved) return;
    const next = !isAvailable;
    try {
      await togglePartnerAvailability(partner.userId, next);
      setPartner({ ...partner, isAvailable: next });
      pushToast(next ? 'You are now Online and receiving delivery requests.' : 'You are now Offline.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not update availability.', 'error');
    }
  };

  const handleEnablePush = async () => {
    if (!partner) return;
    const token = await registerPartnerFcmToken(partner.userId);
    if (token) {
      pushToast('Push notifications enabled on this device.', 'success');
    } else {
      pushToast('Push alerts require VITE_FIREBASE_VAPID_KEY and browser notification permission. In-app live alerts remain active.', 'info');
    }
  };

  const handleAccept = async (req: DeliveryRequest) => {
    if (!partner || !isApproved) {
      pushToast('Delivery operations are locked until your account is approved by Admin.', 'error');
      return;
    }
    setBusyId(req.id);
    try {
      const linkedShipment = shipments.find((s) => s.sellerOrderId === req.sellerOrderId);
      await acceptDeliveryRequest(req, partner, linkedShipment);
      pushToast(`Accepted order ${req.sellerOrderNumber}. It is now assigned to you.`, 'success');
      setTab('accepted');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not accept request.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: DeliveryRequest) => {
    setBusyId(req.id);
    try {
      await rejectDeliveryRequest(req, firebaseUser.uid);
      pushToast(`Declined ${req.sellerOrderNumber}. It remains open for other eligible partners.`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not decline request.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAdvance = async (req: DeliveryRequest) => {
    if (!partner || !isApproved) return;
    const nextStatus = DELIVERY_WORKFLOW_NEXT[req.status];
    if (!nextStatus) return;
    setBusyId(req.id);
    try {
      const linkedShipment = shipments.find((s) => s.sellerOrderId === req.sellerOrderId);
      await advanceDeliveryStatus(req, partner, nextStatus, { linkedShipment });
      if (nextStatus === 'delivered' && sharingGpsId === req.id && gpsWatchRef.current !== null) {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
        gpsWatchRef.current = null;
        setSharingGpsId(null);
      }
      pushToast(`Order ${req.sellerOrderNumber} updated to ${DELIVERY_STATUS_LABELS[nextStatus]}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const toggleLiveGps = (req: DeliveryRequest) => {
    if (!('geolocation' in navigator)) {
      pushToast('GPS geolocation is not supported by this browser.', 'error');
      return;
    }
    if (sharingGpsId === req.id) {
      if (gpsWatchRef.current !== null) {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
        gpsWatchRef.current = null;
      }
      setSharingGpsId(null);
      pushToast('Live GPS sharing stopped.', 'info');
      return;
    }
    if (gpsWatchRef.current !== null) {
      navigator.geolocation.clearWatch(gpsWatchRef.current);
    }
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        void updateDeliveryLiveLocation(req, firebaseUser.uid, {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {
        pushToast('Location permission denied or unavailable.', 'error');
        setSharingGpsId(null);
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );
    gpsWatchRef.current = watchId;
    setSharingGpsId(req.id);
    pushToast('Live GPS sharing enabled for this active delivery.', 'success');
  };

  const navItems: Array<{ id: DeliveryTab; label: string; count?: number }> = [
    { id: 'requests', label: 'New Requests', count: newRequests.length },
    { id: 'accepted', label: 'Accepted Orders', count: acceptedList.length },
    { id: 'pickup_pending', label: 'Pickup Pending', count: pickupPendingList.length },
    { id: 'picked_up', label: 'Picked Up', count: pickedUpList.length },
    { id: 'out_for_delivery', label: 'Out for Delivery', count: outForDeliveryList.length },
    { id: 'delivered', label: 'Delivered', count: deliveredList.length },
    { id: 'rejected', label: 'Rejected / Cancelled', count: rejectedRequests.length + cancelledList.length },
    { id: 'history', label: 'Delivery History', count: historyList.length },
    { id: 'notifications', label: 'Notifications', count: unreadNotifCount },
    { id: 'earnings', label: 'Earnings' },
  ];

  const renderRequestCard = (req: DeliveryRequest, mode: 'open' | 'assigned' | 'readonly') => {
    const nextStatus = DELIVERY_WORKFLOW_NEXT[req.status];
    const canShareGps = req.status === 'picked_up' || req.status === 'out_for_delivery';

    return (
      <article key={req.id} className="bg-white border border-border-hairline rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border-hairline">
          <div>
            <p className="font-mono text-sm font-bold text-forest-900">
              {req.sellerOrderNumber} · {req.trackingCode}
            </p>
            <p className="text-xs text-charcoal-500 mt-0.5">
              Order ID: {req.orderNumber} · {req.paymentMethod.toUpperCase()} ({req.paymentStatus})
            </p>
          </div>
          <div className="text-right">
            <span className="text-xs font-semibold text-leaf-700">
              {DELIVERY_STATUS_LABELS[req.status]}
            </span>
            <p className="text-xs font-bold text-forest-900 tabular-nums mt-0.5">
              Fee: ₹{Number(req.deliveryFee || 0).toFixed(2)}
              {typeof req.distanceKm === 'number' ? ` · ${req.distanceKm.toFixed(1)} km` : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-charcoal-700">
          <div className="flex items-start gap-2">
            <MapPin className="w-4 h-4 text-forest-900 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-forest-900">Pickup Location</p>
              <p>{req.pickupAddress?.line1 || `${req.storeName}, ${req.pickupAddress?.district}, ${req.pickupAddress?.state}`}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <MapPin className="w-4 h-4 text-harvest-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-forest-900">Deliver To: {req.deliveryAddress.fullName}</p>
              <p>
                {req.deliveryAddress.line1}, {req.deliveryAddress.city}, {req.deliveryAddress.district}, {req.deliveryAddress.state} — {req.deliveryAddress.pinCode}
              </p>
              <p className="font-medium mt-0.5">Contact: {req.deliveryAddress.phone}</p>
            </div>
          </div>
        </div>

        {mode === 'open' && (
          <div className="flex flex-wrap gap-2.5 pt-3 border-t border-border-hairline">
            <button
              type="button"
              disabled={!isApproved || !isAvailable || busyId === req.id}
              onClick={() => void handleAccept(req)}
              className="px-4 py-2 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-45"
            >
              {busyId === req.id ? 'Assigning...' : 'Accept Delivery'}
            </button>
            <button
              type="button"
              disabled={busyId === req.id}
              onClick={() => void handleReject(req)}
              className="px-4 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold cursor-pointer disabled:opacity-45"
            >
              Reject
            </button>
          </div>
        )}

        {mode === 'assigned' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border-hairline">
            <div className="flex flex-wrap gap-2">
              {nextStatus && (
                <button
                  type="button"
                  disabled={!isApproved || busyId === req.id}
                  onClick={() => void handleAdvance(req)}
                  className="px-4 py-2 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-45"
                >
                  {ACTION_LABELS[nextStatus] || `Mark ${DELIVERY_STATUS_LABELS[nextStatus]}`}
                </button>
              )}
              {canShareGps && (
                <button
                  type="button"
                  onClick={() => toggleLiveGps(req)}
                  className={`px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    sharingGpsId === req.id
                      ? 'bg-fresh-50 border-leaf-500 text-forest-900'
                      : 'bg-white border-border-hairline text-charcoal-700 hover:bg-earth-50'
                  }`}
                >
                  <Navigation className="w-3.5 h-3.5" />
                  {sharingGpsId === req.id ? 'Stop Sharing GPS' : 'Share Live GPS'}
                </button>
              )}
            </div>
            <p className="text-[11px] text-charcoal-500">
              Workflow: Accepted → Pickup Confirmed → Picked Up → Out for Delivery → Delivered
            </p>
          </div>
        )}
      </article>
    );
  };

  const tabContent = () => {
    if (loading) return <div className="h-48 rounded-xl bg-earth-50 animate-pulse" />;

    if (tab === 'requests') {
      if (!isAvailable) {
        return (
          <div className="bg-white border border-border-hairline rounded-2xl p-10 text-center space-y-2">
            <Power className="w-8 h-8 text-harvest-500 mx-auto" />
            <p className="text-sm font-semibold text-forest-900">You are currently Offline</p>
            <p className="text-xs text-charcoal-500">Switch your availability to Online to view and accept new delivery requests.</p>
          </div>
        );
      }
      return newRequests.length === 0 ? (
        <div className="bg-white border border-border-hairline rounded-2xl p-10 text-center">
          <Truck className="w-8 h-8 text-charcoal-400 mx-auto mb-2" />
          <p className="text-sm font-semibold text-forest-900">No open delivery requests right now</p>
          <p className="text-xs text-charcoal-500 mt-1">New paid and COD customer orders appear here in real time.</p>
        </div>
      ) : (
        <div className="space-y-4">{newRequests.map((r) => renderRequestCard(r, 'open'))}</div>
      );
    }

    if (tab === 'accepted') {
      return acceptedList.length === 0
        ? <EmptyBox label="No newly accepted orders." />
        : <div className="space-y-4">{acceptedList.map((r) => renderRequestCard(r, 'assigned'))}</div>;
    }
    if (tab === 'pickup_pending') {
      return pickupPendingList.length === 0
        ? <EmptyBox label="No orders waiting for pickup confirmation." />
        : <div className="space-y-4">{pickupPendingList.map((r) => renderRequestCard(r, 'assigned'))}</div>;
    }
    if (tab === 'picked_up') {
      return pickedUpList.length === 0
        ? <EmptyBox label="No picked-up orders." />
        : <div className="space-y-4">{pickedUpList.map((r) => renderRequestCard(r, 'assigned'))}</div>;
    }
    if (tab === 'out_for_delivery') {
      return outForDeliveryList.length === 0
        ? <EmptyBox label="No orders out for delivery." />
        : <div className="space-y-4">{outForDeliveryList.map((r) => renderRequestCard(r, 'assigned'))}</div>;
    }
    if (tab === 'delivered') {
      return deliveredList.length === 0
        ? <EmptyBox label="No delivered orders yet." />
        : <div className="space-y-4">{deliveredList.map((r) => renderRequestCard(r, 'readonly'))}</div>;
    }
    if (tab === 'rejected') {
      const combined = [...rejectedRequests, ...cancelledList];
      return combined.length === 0
        ? <EmptyBox label="No rejected or cancelled deliveries." />
        : <div className="space-y-4">{combined.map((r) => renderRequestCard(r, 'readonly'))}</div>;
    }
    if (tab === 'history') {
      return historyList.length === 0
        ? <EmptyBox label="No delivery history yet." />
        : <div className="space-y-4">{historyList.map((r) => renderRequestCard(r, 'readonly'))}</div>;
    }

    if (tab === 'notifications') {
      return (
        <div className="bg-white border border-border-hairline rounded-2xl divide-y divide-border-hairline">
          {notifications.length === 0 ? (
            <div className="p-10 text-center">
              <Bell className="w-8 h-8 text-charcoal-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-forest-900">No notifications yet</p>
            </div>
          ) : (
            notifications.map((n) => (
              <div key={n.id} className={`p-4 flex flex-wrap items-start justify-between gap-3 ${!n.read ? 'bg-fresh-50/50' : ''}`}>
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-forest-900">{n.title}</p>
                  <p className="text-charcoal-700">{n.message}</p>
                  {(n.pickupLocation || n.deliveryLocation) && (
                    <p className="text-[11px] text-charcoal-500">
                      {n.pickupLocation ? `Pickup: ${n.pickupLocation}` : ''}
                      {n.deliveryLocation ? ` → Drop: ${n.deliveryLocation}` : ''}
                      {typeof n.deliveryFee === 'number' ? ` · Fee ₹${n.deliveryFee}` : ''}
                    </p>
                  )}
                </div>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => void markNotificationStatus(n.id, true, 'read')}
                    className="text-xs font-semibold text-forest-900 hover:underline cursor-pointer"
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white border border-border-hairline rounded-2xl p-6">
          <p className="text-xs font-semibold text-charcoal-500 flex items-center gap-1.5">
            <IndianRupee className="w-4 h-4 text-leaf-700" />
            Completed Delivery Earnings
          </p>
          <p className="font-display text-3xl font-bold text-forest-900 tabular-nums mt-2">
            ₹{totalEarnings.toFixed(2)}
          </p>
          <p className="text-xs text-charcoal-500 mt-1">
            Calculated from {completedAssignments.length} verified completed deliveries.
          </p>
        </div>
        <div className="bg-white border border-border-hairline rounded-2xl p-6">
          <p className="text-xs font-semibold text-charcoal-500">Active Assignments</p>
          <p className="font-display text-3xl font-bold text-forest-900 tabular-nums mt-2">
            {acceptedList.length + pickupPendingList.length + pickedUpList.length + outForDeliveryList.length}
          </p>
          <p className="text-xs text-charcoal-500 mt-1">Currently assigned to your account.</p>
        </div>
      </div>
    );
  };

  return (
    <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-forest-900">
            Delivery Partner Dashboard
          </h1>
          <p className="text-sm text-charcoal-500 mt-0.5">
            {partner
              ? `${partner.vehicleType} · ${partner.district}, ${partner.state}`
              : 'Synced in real time with the standalone Uzhavan Direct Delivery Web App.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {partner && isApproved && (
            <>
              <button
                type="button"
                onClick={() => void handleToggleAvailability()}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${
                  isAvailable
                    ? 'bg-leaf-500 text-forest-950 border-leaf-500'
                    : 'bg-white text-charcoal-700 border-border-hairline'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                {isAvailable ? 'Online & Available' : 'Offline'}
              </button>
              <button
                type="button"
                onClick={() => void handleEnablePush()}
                className="px-3.5 py-2 rounded-lg bg-white border border-border-hairline text-xs font-semibold text-forest-900 hover:bg-earth-50 cursor-pointer inline-flex items-center gap-1.5"
              >
                <Bell className="w-3.5 h-3.5" />
                Enable Push Alerts
              </button>
            </>
          )}
          <a
            href={EXTERNAL_DELIVERY_APP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 rounded-lg bg-harvest-500 hover:bg-harvest-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            Open Delivery Web App
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[252px_1fr] gap-8 items-start">
        <aside className="bg-forest-900 text-white rounded-2xl p-3 space-y-1 shadow-md lg:sticky lg:top-24">
          <div className="px-3.5 py-2.5 mb-1 border-b border-white/10">
            <p className="text-xs font-semibold text-mint-100">Courier Console</p>
          </div>
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer transition-all duration-150 ${
                tab === item.id
                  ? 'bg-leaf-500 text-forest-950 font-semibold shadow-sm'
                  : 'text-white/85 hover:bg-forest-800 hover:text-white'
              }`}
            >
              <span className="truncate">{item.label}</span>
              {typeof item.count === 'number' && (
                <span className={`text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-full ${
                  tab === item.id ? 'bg-forest-950/15 text-forest-950' : 'bg-white/15 text-white'
                }`}>
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </aside>

        <section className="min-w-0 space-y-6">
          {!partner ? (
            <div className="p-6 rounded-xl bg-harvest-50 border border-harvest-400/40 text-sm text-charcoal-900 flex flex-wrap items-center justify-between gap-4">
              <p>Complete your delivery partner onboarding exclusively on the AgriMart Delivery Agent Portal.</p>
              <a
                href={EXTERNAL_DELIVERY_APP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-lg bg-forest-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                Open Delivery Agent Portal
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          ) : (
            <div className={`p-4 rounded-xl border flex items-center gap-3 text-sm ${
              effectiveStatus === 'rejected' || effectiveStatus === 'suspended'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-white border-border-hairline text-charcoal-900'
            }`}>
              {isApproved ? (
                <CheckCircle2 className="w-5 h-5 text-leaf-700 shrink-0" />
              ) : (
                <Clock className="w-5 h-5 text-harvest-500 shrink-0" />
              )}
              <span>
                Verification status:{' '}
                <strong className="capitalize">{effectiveStatus}</strong>
                {effectiveStatus === 'pending' && ' — awaiting Admin approval before accessing delivery requests.'}
                {effectiveStatus === 'rejected' && ' — your application was rejected. Contact AgriMart support.'}
                {effectiveStatus === 'suspended' && ' — your account is suspended. Delivery updates are disabled.'}
              </span>
            </div>
          )}

          {tabContent()}
        </section>
      </div>
    </main>
  );
}

function EmptyBox({ label }: { label: string }) {
  return (
    <div className="bg-white border border-border-hairline rounded-2xl p-10 text-center">
      <XCircle className="w-7 h-7 text-charcoal-400 mx-auto mb-2" />
      <p className="text-sm font-semibold text-forest-900">{label}</p>
    </div>
  );
}
