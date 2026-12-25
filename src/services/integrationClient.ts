import { getApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';
import type { DeliveryRequestStatus } from '../types';

const FUNCTIONS_REGION = 'asia-south1';

function getProjectFunctions() {
  return getFunctions(getApp(), FUNCTIONS_REGION);
}

/**
 * Firebase Cloud Functions 2nd Generation callable wrappers for the shared
 * single Firebase project (`tangential-yew-pdrm3`).
 * Used by both the Main Website and the separate Delivery Website
 * (https://uzhavan-direct-delivery-web.vercel.app/).
 */

export async function callAcceptDeliveryRequest(requestId: string): Promise<{
  ok: boolean;
  requestId: string;
  orderId: string;
  sellerOrderId: string;
  status: string;
}> {
  const fn = httpsCallable<
    { requestId: string },
    { ok: boolean; requestId: string; orderId: string; sellerOrderId: string; status: string }
  >(getProjectFunctions(), 'acceptDeliveryRequest');
  const res = await fn({ requestId });
  return res.data;
}

export async function callRejectDeliveryRequest(
  requestId: string,
  reason?: string
): Promise<{ ok: boolean; requestId: string; rejected: boolean }> {
  const fn = httpsCallable<
    { requestId: string; reason?: string },
    { ok: boolean; requestId: string; rejected: boolean }
  >(getProjectFunctions(), 'rejectDeliveryRequest');
  const res = await fn({ requestId, reason });
  return res.data;
}

export async function callUpdateDeliveryStatus(
  requestId: string,
  nextStatus: Extract<
    DeliveryRequestStatus,
    'pickup_confirmed' | 'picked_up' | 'out_for_delivery' | 'delivered'
  >,
  options?: { note?: string; location?: { lat: number; lng: number } }
): Promise<{
  ok: boolean;
  requestId: string;
  orderId: string;
  sellerOrderId: string;
  status: string;
  orderStatus: string;
}> {
  const fn = httpsCallable<
    {
      requestId: string;
      nextStatus: string;
      note?: string;
      location?: { lat: number; lng: number };
    },
    {
      ok: boolean;
      requestId: string;
      orderId: string;
      sellerOrderId: string;
      status: string;
      orderStatus: string;
    }
  >(getProjectFunctions(), 'updateDeliveryStatus');
  const res = await fn({
    requestId,
    nextStatus,
    note: options?.note,
    location: options?.location,
  });
  return res.data;
}

/**
 * Strictly READ-ONLY tracking lookup via the 2nd Gen `getOrderTracking` callable.
 * Complements real-time Firestore `onSnapshot` listeners in CustomerDashboard.
 */
export async function callGetOrderTracking(orderId: string): Promise<Record<string, unknown>> {
  const fn = httpsCallable<{ orderId: string }, Record<string, unknown>>(
    getProjectFunctions(),
    'getOrderTracking'
  );
  const res = await fn({ orderId });
  return res.data;
}
