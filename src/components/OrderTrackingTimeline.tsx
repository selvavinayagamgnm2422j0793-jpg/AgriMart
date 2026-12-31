import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  Truck,
  User,
} from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';
import {
  formatDeliveryStatusLabel,
  subscribeDeliveryConfirmation,
} from '../services/deliveryService';
import type { DeliveryConfirmation, DeliveryRequest, Order, TrackingEvent } from '../types';

interface OrderTrackingTimelineProps {
  order: Order;
  request?: DeliveryRequest;
  events: TrackingEvent[];
  deliveryFee?: number;
  currentUserId?: string;
  onConfirmReceived?: (request: DeliveryRequest) => Promise<void>;
}

export interface TrackingStepDef {
  key:
    | 'order_placed'
    | 'payment_confirmed'
    | 'accepted'
    | 'picked_up'
    | 'out_for_delivery'
    | 'delivered';
  label: string;
}

export function buildSixTrackingSteps(order: Pick<Order, 'paymentMethod'>): TrackingStepDef[] {
  return [
    { key: 'order_placed', label: 'Order Placed' },
    {
      key: 'payment_confirmed',
      label: order.paymentMethod === 'cod' ? 'COD Confirmed' : 'Payment Confirmed',
    },
    { key: 'accepted', label: 'Delivery Partner Assigned' },
    { key: 'picked_up', label: 'Picked Up from Farmer' },
    { key: 'out_for_delivery', label: 'Out for Delivery' },
    { key: 'delivered', label: 'Delivered' },
  ];
}

export function getSixStepActiveIndex(
  order: Order,
  request: DeliveryRequest | undefined,
  events: TrackingEvent[]
): number {
  const status = request?.status || order.deliveryStatus || 'pending';
  const eventSet = new Set(events.map((e) => e.status));

  // Treat deliveryRequests.status as canonical whenever a deliveryRequest exists
  if (request) {
    if (request.status === 'delivered') return 5;
    if (request.status === 'out_for_delivery') return 4;
    if (request.status === 'picked_up') return 3;
    if (
      request.status === 'accepted' ||
      request.status === 'pickup_confirmed' ||
      Boolean(request.assignedPartnerId)
    ) {
      return 2;
    }
  }

  if (status === 'delivered' || order.orderStatus === 'Delivered' || eventSet.has('delivered')) {
    return 5;
  }
  if (
    status === 'out_for_delivery' ||
    order.orderStatus === 'Out for Delivery' ||
    eventSet.has('out_for_delivery')
  ) {
    return 4;
  }
  if (status === 'picked_up' || order.orderStatus === 'Picked Up' || eventSet.has('picked_up')) {
    return 3;
  }
  if (
    status === 'accepted' ||
    status === 'pickup_confirmed' ||
    Boolean(request?.assignedPartnerId || order.assignedPartnerId) ||
    eventSet.has('accepted') ||
    eventSet.has('pickup_confirmed')
  ) {
    return 2;
  }
  if (
    order.paymentMethod === 'cod' ||
    order.paymentStatus === 'paid' ||
    eventSet.has('payment_confirmed') ||
    order.orderStatus === 'Confirmed' ||
    order.orderStatus === 'Processing' ||
    order.orderStatus === 'Ready for Pickup'
  ) {
    return 1;
  }
  return 0;
}

export function canShowConfirmReceivedButton(params: {
  currentUserId?: string;
  orderCustomerId: string;
  request?: DeliveryRequest;
  confirmation: DeliveryConfirmation | null;
  hasHandler: boolean;
}): boolean {
  const { currentUserId, orderCustomerId, request, confirmation, hasHandler } = params;
  if (!hasHandler || !currentUserId || !request || !confirmation) return false;
  if (currentUserId !== orderCustomerId) return false;
  if (request.customerId !== currentUserId) return false;
  if (request.status !== 'out_for_delivery') return false;
  if (!request.assignedPartnerId) return false;
  return (
    confirmation.status === 'awaiting_customer' &&
    confirmation.requestId === request.id &&
    confirmation.orderId === request.orderId &&
    confirmation.customerId === currentUserId &&
    confirmation.partnerId === request.assignedPartnerId
  );
}

function formatEventTime(ts?: { seconds: number } | null): string {
  if (!ts?.seconds) return '';
  return new Date(ts.seconds * 1000).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function OrderTrackingTimeline({
  order,
  request,
  events,
  deliveryFee,
  currentUserId,
  onConfirmReceived,
}: OrderTrackingTimelineProps) {
  const [confirmation, setConfirmation] = useState<DeliveryConfirmation | null>(null);
  const [confirmationError, setConfirmationError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const confirmingRef = useRef(false);

  const canObserveConfirmation = Boolean(
    request?.id && currentUserId && currentUserId === order.customerId
  );

  useEffect(() => {
    if (!canObserveConfirmation || !request?.id) {
      setConfirmation(null);
      setConfirmationError('');
      return;
    }
    setConfirmationError('');
    const unsub = subscribeDeliveryConfirmation(
      request.id,
      (data) => {
        setConfirmation(data);
        setConfirmationError('');
      },
      (err) => {
        setConfirmationError(err.message);
      }
    );
    return () => unsub();
  }, [canObserveConfirmation, request?.id]);

  const partnerName = request?.assignedPartnerName || order.assignedPartnerName;
  const partnerPhone = request?.assignedPartnerPhone || order.assignedPartnerPhone;
  const currentStatus = request?.status || order.deliveryStatus || 'pending';
  const isCancelled =
    currentStatus === 'cancelled' || (!request && order.orderStatus === 'Cancelled');
  const estimatedDate = request?.estimatedDeliveryDate || order.estimatedDeliveryDate;
  const liveLocation = request?.liveLocation;
  const resolvedFee =
    typeof deliveryFee === 'number'
      ? deliveryFee
      : typeof request?.deliveryFee === 'number'
        ? request.deliveryFee
        : undefined;

  const showConfirmReceived = canShowConfirmReceivedButton({
    currentUserId,
    orderCustomerId: order.customerId,
    request,
    confirmation,
    hasHandler: Boolean(onConfirmReceived),
  });
  const isReceiptConfirmed =
    currentStatus === 'delivered' && confirmation?.status === 'confirmed';

  const handleConfirmClick = async () => {
    if (!request || !onConfirmReceived || confirmingRef.current || !showConfirmReceived) return;
    confirmingRef.current = true;
    setConfirming(true);
    try {
      await onConfirmReceived(request);
      setDialogOpen(false);
    } catch {
      // Caller surfaces the user-facing error toast
      setDialogOpen(false);
    } finally {
      confirmingRef.current = false;
      setConfirming(false);
    }
  };

  const steps = buildSixTrackingSteps(order);
  const activeStepIndex = isCancelled ? -1 : getSixStepActiveIndex(order, request, events);

  return (
    <div className="bg-fresh-50/70 border border-mint-200 rounded-xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-forest-900">
          <Truck className="w-4 h-4 text-leaf-700" />
          <span>Live Delivery Status:</span>
          <span className={isCancelled ? 'text-red-700' : 'text-leaf-700'}>
            {isCancelled ? 'Cancelled' : formatDeliveryStatusLabel(currentStatus)}
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-charcoal-500 ml-1">
            <Lock className="w-3 h-3" />
            Read-only
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-charcoal-700">
          {typeof resolvedFee === 'number' && (
            <span>
              Delivery Charge:{' '}
              <strong className="text-forest-900 tabular-nums">
                {resolvedFee === 0 ? 'Free' : `₹${resolvedFee.toFixed(2)}`}
              </strong>
            </span>
          )}
          {estimatedDate && (
            <p className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-forest-900" />
              Est. delivery: <strong>{estimatedDate}</strong>
            </p>
          )}
        </div>
      </div>

      {/* Customer Delivery Confirmation Action (shown only when partner requested confirmation) */}
      {showConfirmReceived && request && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-leaf-500/50 rounded-xl px-4 py-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <PackageCheck className="w-5 h-5 text-leaf-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-forest-900">
                Your delivery partner requested receipt confirmation
              </p>
              <p className="text-[11px] text-charcoal-600 mt-0.5">
                Confirm only after you have physically received all products in this order.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={confirming}
            onClick={() => setDialogOpen(true)}
            className="btn-press inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shrink-0"
          >
            {confirming ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <PackageCheck className="w-3.5 h-3.5" />
            )}
            Confirm Received
          </button>
        </div>
      )}

      {isReceiptConfirmed && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-leaf-500/40 rounded-lg px-3.5 py-2 text-xs text-forest-900">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-leaf-700" />
            Receipt Confirmed
          </span>
          {confirmation?.confirmedAt && (
            <span className="text-[11px] text-charcoal-500 tabular-nums">
              {formatEventTime(confirmation.confirmedAt)}
            </span>
          )}
        </div>
      )}

      {confirmationError && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {confirmationError}
        </p>
      )}

      {/* Assigned Partner Details (view-only) */}
      {partnerName ? (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-border-hairline rounded-lg px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-charcoal-900">
            <User className="w-4 h-4 text-forest-900 shrink-0" />
            <span>
              Delivery Partner: <strong className="text-forest-900">{partnerName}</strong>
            </span>
          </div>
          {partnerPhone && (
            <a
              href={`tel:${partnerPhone}`}
              className="inline-flex items-center gap-1.5 font-semibold text-forest-900 hover:underline"
            >
              <Phone className="w-3.5 h-3.5 text-leaf-700" />
              {partnerPhone}
            </a>
          )}
        </div>
      ) : (
        !isCancelled && (
          <p className="text-xs text-charcoal-500">
            Awaiting an approved delivery partner to accept this request. Updates synchronize automatically.
          </p>
        )
      )}

      {/* Real GPS location — ONLY shown when partner actively shared coordinates */}
      {liveLocation && (currentStatus === 'picked_up' || currentStatus === 'out_for_delivery') && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-leaf-500/30 rounded-lg px-3.5 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-forest-900 font-medium">
            <Navigation className="w-3.5 h-3.5 text-leaf-700" />
            Live location shared ({liveLocation.lat.toFixed(4)}, {liveLocation.lng.toFixed(4)})
          </span>
          <a
            href={`https://www.google.com/maps?q=${liveLocation.lat},${liveLocation.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-forest-900 font-semibold hover:underline inline-flex items-center gap-1"
          >
            <MapPin className="w-3.5 h-3.5" />
            View on Map
          </a>
        </div>
      )}

      {/* 6-Step View-Only Order Tracking Timeline */}
      {!isCancelled && (
        <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
          {steps.map((step, idx) => {
            const done = idx <= activeStepIndex;
            const current = idx === activeStepIndex;
            const matchedEvent = events.find(
              (ev) =>
                ev.status === step.key ||
                (step.key === 'accepted' && ev.status === 'pickup_confirmed')
            );
            const fallbackTimestamp =
              step.key === 'order_placed'
                ? order.createdAt
                : step.key === 'payment_confirmed' &&
                    (order.paymentMethod === 'cod' || order.paymentStatus === 'paid')
                  ? order.createdAt
                  : undefined;
            const displayTime = formatEventTime(matchedEvent?.timestamp || fallbackTimestamp);

            return (
              <li
                key={step.key}
                className={`rounded-lg p-2.5 border text-left transition-colors ${
                  current
                    ? 'bg-forest-900 text-white border-forest-900'
                    : done
                      ? 'bg-white border-leaf-500/50 text-forest-900'
                      : 'bg-white/60 border-border-hairline text-charcoal-500'
                }`}
              >
                <div className="flex items-center gap-1 mb-1">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      current ? 'text-mint-100' : done ? 'text-leaf-700' : 'text-charcoal-300'
                    }`}
                  />
                  <span className="text-[10px] font-semibold">Step {idx + 1}</span>
                </div>
                <p className="text-[11px] font-semibold leading-tight">{step.label}</p>
                {displayTime && (
                  <p
                    className={`text-[10px] mt-1 ${
                      current ? 'text-mint-100/80' : 'text-charcoal-500'
                    }`}
                  >
                    {displayTime}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {/* Chronological Tracking Event History */}
      {events.length > 0 && (
        <div className="pt-2 border-t border-mint-200 space-y-1.5">
          <p className="text-[11px] font-semibold text-forest-900">Tracking Updates</p>
          <ul className="space-y-1">
            {events.slice(-6).reverse().map((ev) => (
              <li
                key={ev.id}
                className="flex flex-wrap items-baseline justify-between gap-2 text-[11px] text-charcoal-700"
              >
                <span>
                  <strong className="text-forest-900 capitalize">
                    {ev.status.replace(/_/g, ' ')}
                  </strong>
                  {' — '}
                  {ev.note}
                </span>
                <span className="text-charcoal-500 tabular-nums">
                  {formatEventTime(ev.timestamp)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={dialogOpen && showConfirmReceived}
        title="Confirm Physical Receipt"
        description={`Please confirm that you have physically received all products for order ${request?.sellerOrderNumber || order.orderNumber}. This will permanently mark the delivery as completed and cannot be undone.`}
        confirmLabel="Yes, I Received It"
        cancelLabel="Cancel"
        busy={confirming}
        onConfirm={() => {
          void handleConfirmClick();
        }}
        onCancel={() => {
          if (!confirming) setDialogOpen(false);
        }}
      />
    </div>
  );
}
