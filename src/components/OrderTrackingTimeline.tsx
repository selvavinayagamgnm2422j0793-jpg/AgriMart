import { CheckCircle2, Clock, Lock, MapPin, Navigation, Phone, Truck, User } from 'lucide-react';
import { formatDeliveryStatusLabel } from '../services/deliveryService';
import type { DeliveryRequest, Order, TrackingEvent } from '../types';

interface OrderTrackingTimelineProps {
  order: Order;
  request?: DeliveryRequest;
  events: TrackingEvent[];
  deliveryFee?: number;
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
}: OrderTrackingTimelineProps) {
  const partnerName = request?.assignedPartnerName || order.assignedPartnerName;
  const partnerPhone = request?.assignedPartnerPhone || order.assignedPartnerPhone;
  const currentStatus = request?.status || order.deliveryStatus || 'pending';
  const isCancelled = currentStatus === 'cancelled' || order.orderStatus === 'Cancelled';
  const estimatedDate = request?.estimatedDeliveryDate || order.estimatedDeliveryDate;
  const liveLocation = request?.liveLocation;
  const resolvedFee =
    typeof deliveryFee === 'number'
      ? deliveryFee
      : typeof request?.deliveryFee === 'number'
        ? request.deliveryFee
        : undefined;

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
    </div>
  );
}
