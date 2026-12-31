import { defineBoolean, defineString } from 'firebase-functions/params';

/**
 * Single-project configuration for Uzhavan Direct (Project: tangential-yew-pdrm3).
 * No second Firebase project or cross-project IAM is used.
 */
export const DATABASE_ID = 'ai-studio-f50a1f06-d37a-4df8-b60a-693e3c89fd7c';
export const REGION = 'asia-south1';

export const ALLOWED_ORIGINS_CSV = defineString('ALLOWED_ORIGINS_CSV', {
  default: 'https://agrimart-gray.vercel.app,https://uzhavan-direct-delivery-web.vercel.app',
  description: 'Comma-separated list of allowed Vercel web origins for callable functions.',
});

// Toggle true once Firebase App Check is enabled on both websites
export const ENFORCE_APP_CHECK = defineBoolean('ENFORCE_APP_CHECK', {
  default: false,
  description: 'Enforce Firebase App Check verification on callable Cloud Functions.',
});

export const WORKFLOW_NEXT: Record<string, string> = {
  accepted: 'pickup_confirmed',
  pickup_confirmed: 'picked_up',
  picked_up: 'out_for_delivery',
  out_for_delivery: 'delivered',
};

export const DELIVERY_TO_ORDER_STATUS: Record<string, string> = {
  pending: 'Confirmed',
  accepted: 'Confirmed',
  pickup_confirmed: 'Ready for Pickup',
  picked_up: 'Picked Up',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const DELIVERY_STATUS_LABELS: Record<string, string> = {
  order_placed: 'Order Placed',
  payment_confirmed: 'Payment Confirmed',
  accepted: 'Delivery Partner Assigned',
  pickup_confirmed: 'Pickup Confirmed',
  picked_up: 'Order Picked Up',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};
