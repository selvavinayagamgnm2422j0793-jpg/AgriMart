import { CheckCircle2, Clock, Lock, MapPin, Navigation, Phone, Truck, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDeliveryStatusLabel } from '../services/deliveryService';
import type { DeliveryRequest, Order, TrackingEvent } from '../types';

interface OrderTrackingTimelineProps {
  order: Order;
  request?: DeliveryRequest;
  events: TrackingEvent[];
}

function getCompletedStepIndex(
  order: Order,
  request: DeliveryRequest | undefined,
  events: TrackingEvent[],
  stepKeys: string[]
): number {
  const status = request?.status || order.deliveryStatus || 'pending';
  const eventSet = new Set(events.map((e) => e.status));

  const idxOf = (k: string) => Math.max(0, stepKeys.indexOf(k));

  if (status === 'delivered' || order.orderStatus === 'Delivered' || eventSet.has('delivered')) {
    return idxOf('delivered');
  }
  if (
    status === 'out_for_delivery' ||
    order.orderStatus === 'Out for Delivery' ||
    eventSet.has('out_for_delivery')
  ) {
    return idxOf('out_for_delivery');
  }
  if (status === 'picked_up' || order.orderStatus === 'Picked Up' || eventSet.has('picked_up')) {
    return idxOf('picked_up');
  }
  if (
    status === 'accepted' ||
    status === 'pickup_confirmed' ||
    Boolean(request?.assignedPartnerId || order.assignedPartnerId) ||
    eventSet.has('accepted')
  ) {
    return idxOf('accepted');
  }
  if (order.orderStatus === 'Confirmed' || order.orderStatus === 'Processing' || order.orderStatus === 'Ready for Pickup') {
    return idxOf('order_confirmed');
  }
  if (
    order.paymentStatus === 'paid' ||
    eventSet.has('payment_confirmed')
  ) {
    return idxOf('payment_confirmed');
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

export function OrderTrackingTimeline({ order, request, events }: OrderTrackingTimelineProps) {
  const { t } = useTranslation();
  const partnerName = request?.assignedPartnerName || order.assignedPartnerName;
  const partnerPhone = request?.assignedPartnerPhone || order.assignedPartnerPhone;
  const currentStatus = request?.status || order.deliveryStatus || 'pending';
  const isCancelled = currentStatus === 'cancelled' || order.orderStatus === 'Cancelled';
  const estimatedDate = request?.estimatedDeliveryDate || order.estimatedDeliveryDate;
  const liveLocation = request?.liveLocation;

  const includePaymentStep = order.paymentMethod === 'razorpay' || order.paymentStatus === 'paid';
  const steps = [
    { key: 'order_placed', label: t('stagePlaced') },
    ...(includePaymentStep ? [{ key: 'payment_confirmed', label: t('stagePayment') }] : []),
    { key: 'order_confirmed', label: t('stageConfirmed') },
    { key: 'accepted', label: t('stageAssigned') },
    { key: 'picked_up', label: t('stagePickedUp') },
    { key: 'out_for_delivery', label: t('stageOutForDelivery') },
    { key: 'delivered', label: t('stageDelivered') },
  ];

  const activeStepIndex = isCancelled
    ? -1
    : getCompletedStepIndex(
        order,
        request,
        events,
        steps.map((s) => s.key)
      );

  return (
    <div className="bg-fresh-50/70 border border-mint-200 rounded-xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-forest-900">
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
        {estimatedDate && (
          <p className="text-xs text-charcoal-700 inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-forest-900" />
            Est. delivery: <strong>{estimatedDate}</strong>
          </p>
        )}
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

      {/* 7-Step View-Only Order Tracking Timeline */}
      {!isCancelled && (
        <ol
          className={`grid grid-cols-2 sm:grid-cols-4 ${
            steps.length === 7 ? 'lg:grid-cols-7' : 'lg:grid-cols-6'
          } gap-2 pt-1`}
        >
          {steps.map((step, idx) => {
            const done = idx <= activeStepIndex;
            const current = idx === activeStepIndex;
            const matchedEvent = events.find(
              (ev) =>
                ev.status === step.key ||
                (step.key === 'accepted' && ev.status === 'pickup_confirmed')
            );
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
                {matchedEvent?.timestamp && (
                  <p
                    className={`text-[10px] mt-1 ${
                      current ? 'text-mint-100/80' : 'text-charcoal-500'
                    }`}
                  >
                    {formatEventTime(matchedEvent.timestamp)}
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
              <li key={ev.id} className="flex flex-wrap items-baseline justify-between gap-2 text-[11px] text-charcoal-700">
                <span>
                  <strong className="text-forest-900 capitalize">{ev.status.replace(/_/g, ' ')}</strong>
                  {' — '}
                  {ev.note}
                </span>
                <span className="text-charcoal-500 tabular-nums">{formatEventTime(ev.timestamp)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
