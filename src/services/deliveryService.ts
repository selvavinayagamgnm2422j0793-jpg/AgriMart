import {
  arrayUnion,
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, formatFirestoreUserError, handleFirestoreError, OperationType } from '../lib/firebase';
import { createNotification, makeSafeId } from './marketplaceService';
import type {
  DeliveryAssignment,
  DeliveryConfirmation,
  DeliveryPartner,
  DeliveryRequest,
  DeliveryRequestStatus,
  GeoLocationSnapshot,
  NotificationItem,
  Order,
  OrderStatus,
  ShipmentRecord,
  TrackingEvent,
  TrackingEventStatus,
} from '../types';

export const EXTERNAL_DELIVERY_APP_URL =
  import.meta.env.VITE_DELIVERY_APP_URL || 'https://uzhavan-direct-delivery-web.vercel.app/';

export const DELIVERY_WORKFLOW_NEXT: Partial<Record<DeliveryRequestStatus, DeliveryRequestStatus>> = {
  accepted: 'pickup_confirmed',
  pickup_confirmed: 'picked_up',
  picked_up: 'out_for_delivery',
};

export function getDeliveredConfirmationEventId(requestId: string): string {
  return `trk_${requestId}_delivered`;
}

export const DELIVERY_STATUS_LABELS: Record<DeliveryRequestStatus, string> = {
  pending: 'Awaiting Partner',
  accepted: 'Partner Assigned',
  pickup_confirmed: 'Pickup Confirmed',
  picked_up: 'Picked Up',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const DELIVERY_TO_ORDER_STATUS: Record<DeliveryRequestStatus, OrderStatus> = {
  pending: 'Confirmed',
  accepted: 'Confirmed',
  pickup_confirmed: 'Ready for Pickup',
  picked_up: 'Picked Up',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function formatDeliveryStatusLabel(status?: string | null): string {
  if (!status) return 'Pending';
  return DELIVERY_STATUS_LABELS[status as DeliveryRequestStatus] || status.replace(/_/g, ' ');
}

function mapTrackingNote(status: DeliveryRequestStatus, partnerName?: string | null): string {
  const actor = partnerName || 'Delivery partner';
  switch (status) {
    case 'accepted':
      return `${actor} accepted the delivery request.`;
    case 'pickup_confirmed':
      return `${actor} confirmed arrival for farm pickup.`;
    case 'picked_up':
      return `Order picked up from farm store by ${actor}.`;
    case 'out_for_delivery':
      return `Order is out for delivery with ${actor}.`;
    case 'delivered':
      return `Order delivered successfully by ${actor}.`;
    case 'cancelled':
      return 'Delivery request was cancelled.';
    default:
      return 'Delivery request is awaiting an available partner.';
  }
}

// ------------------------------------------------------------------
// Real-Time Firestore Listeners (bounded with limit() + cleanup)
// ------------------------------------------------------------------

export function subscribeCustomerOrders(
  customerId: string,
  onData: (orders: Order[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'orders'), where('customerId', '==', customerId), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeCustomerDeliveryRequests(
  customerId: string,
  onData: (requests: DeliveryRequest[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'deliveryRequests'),
    where('customerId', '==', customerId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryRequest, 'id'>) }))
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeCustomerTrackingEvents(
  customerId: string,
  onData: (events: TrackingEvent[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'trackingEvents'),
    where('customerId', '==', customerId),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TrackingEvent, 'id'>) }))
        .sort((a, b) => (a.timestamp?.seconds || 0) - (b.timestamp?.seconds || 0));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeAvailableDeliveryRequests(
  onData: (requests: DeliveryRequest[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'deliveryRequests'),
    where('status', '==', 'pending'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryRequest, 'id'>) }))
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribePartnerDeliveryRequests(
  partnerId: string,
  onData: (requests: DeliveryRequest[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'deliveryRequests'),
    where('assignedPartnerId', '==', partnerId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryRequest, 'id'>) }))
        .sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribePartnerAssignments(
  partnerId: string,
  onData: (assignments: DeliveryAssignment[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'deliveryAssignments'),
    where('partnerId', '==', partnerId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryAssignment, 'id'>) }))
        .sort((a, b) => (b.acceptedAt?.seconds || 0) - (a.acceptedAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeUserNotifications(
  userId: string,
  onData: (notifications: NotificationItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'notifications'),
    where('userId', '==', userId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) }))
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeAllDeliveryRequestsForAdmin(
  onData: (requests: DeliveryRequest[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'deliveryRequests'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryRequest, 'id'>) }))
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      const code =
        err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string'
          ? (err as { code: string }).code
          : 'unknown';
      console.error('Admin real-time deliveryRequests listener error:', { code, path: 'deliveryRequests' });
      onError?.(new Error(formatFirestoreUserError(err, 'deliveryRequests')));
    }
  );
}

export function subscribeAllDeliveryAssignmentsForAdmin(
  onData: (assignments: DeliveryAssignment[]) => void,
  onError?: (err: Error) => void,
  max = 100
): Unsubscribe {
  const q = query(collection(db, 'deliveryAssignments'), limit(max));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryAssignment, 'id'>) }))
        .sort((a, b) => (b.acceptedAt?.seconds || 0) - (a.acceptedAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      const code =
        err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string'
          ? (err as { code: string }).code
          : 'unknown';
      console.error('Admin real-time deliveryAssignments listener error:', { code, path: 'deliveryAssignments' });
      onError?.(new Error(formatFirestoreUserError(err, 'deliveryAssignments')));
    }
  );
}

/**
 * Observes `deliveryConfirmations/{requestId}` in real time.
 * Emits `null` when the partner has not requested customer confirmation yet.
 */
export function subscribeDeliveryConfirmation(
  requestId: string,
  onData: (confirmation: DeliveryConfirmation | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'deliveryConfirmations', requestId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as DeliveryConfirmation);
    },
    (err) => {
      if (onError) {
        onError(new Error(formatFirestoreUserError(err, `deliveryConfirmations/${requestId}`)));
      }
    }
  );
}

// ------------------------------------------------------------------
// Delivery Partner Availability & Status Mutations (Atomic Transactions)
// ------------------------------------------------------------------

export async function togglePartnerAvailability(
  partnerId: string,
  isAvailable: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'deliveryPartners', partnerId), {
      isAvailable,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `deliveryPartners/${partnerId}`);
  }
}

export async function markNotificationStatus(
  notificationId: string,
  read: boolean,
  status?: 'read' | 'accepted' | 'rejected'
): Promise<void> {
  try {
    const patch: Record<string, unknown> = { read };
    if (status) patch.status = status;
    await updateDoc(doc(db, 'notifications', notificationId), patch);
  } catch {
    // Non-blocking
  }
}

/**
 * Atomic single-winner accept transaction.
 * Locks both `deliveryRequests/{requestId}` AND `deliveryAssignments/{requestId}`
 * so two partners racing to accept the same request cannot both succeed.
 */
export async function acceptDeliveryRequest(
  request: DeliveryRequest,
  partner: DeliveryPartner,
  linkedShipment?: ShipmentRecord
): Promise<void> {
  if (partner.verificationStatus !== 'approved') {
    throw new Error('Only approved delivery partners can accept delivery requests.');
  }
  if (partner.isAvailable === false) {
    throw new Error('Turn on your availability before accepting new deliveries.');
  }

  const reqRef = doc(db, 'deliveryRequests', request.id);
  const assignRef = doc(db, 'deliveryAssignments', request.id);
  const orderRef = doc(db, 'orders', request.orderId);
  const sellerOrderRef = doc(db, 'sellerOrders', request.sellerOrderId);
  const eventRef = doc(db, 'trackingEvents', makeSafeId('trk'));

  try {
    await runTransaction(db, async (tx) => {
      const [reqSnap, assignSnap, orderSnap, sellerOrderSnap] = await Promise.all([
        tx.get(reqRef),
        tx.get(assignRef),
        tx.get(orderRef),
        tx.get(sellerOrderRef),
      ]);

      if (!reqSnap.exists()) {
        throw new Error('This delivery request no longer exists.');
      }

      const liveReq = reqSnap.data() as DeliveryRequest;
      if (liveReq.status !== 'pending' || liveReq.assignedPartnerId !== null) {
        throw new Error('This delivery request has already been accepted by another partner.');
      }
      if (assignSnap.exists()) {
        throw new Error('This delivery request is already locked to another partner.');
      }

      tx.update(reqRef, {
        status: 'accepted',
        assignedPartnerId: partner.userId,
        assignedPartnerName: partner.fullName.slice(0, 120),
        assignedPartnerPhone: partner.phone.slice(0, 20),
        updatedAt: serverTimestamp(),
      });

      tx.set(assignRef, {
        requestId: request.id,
        orderId: request.orderId,
        sellerOrderId: request.sellerOrderId,
        partnerId: partner.userId,
        partnerName: partner.fullName.slice(0, 120),
        partnerPhone: partner.phone.slice(0, 20),
        customerId: request.customerId,
        sellerId: request.sellerId,
        storeName: request.storeName.slice(0, 120),
        deliveryFee: Number(request.deliveryFee || 0),
        status: 'accepted',
        acceptedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (orderSnap.exists()) {
        const orderData = orderSnap.data() as Order;
        if (!orderData.assignedPartnerId) {
          tx.update(orderRef, {
            assignedPartnerId: partner.userId,
            assignedPartnerName: partner.fullName.slice(0, 120),
            assignedPartnerPhone: partner.phone.slice(0, 20),
            deliveryStatus: 'accepted',
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (sellerOrderSnap.exists()) {
        const soData = sellerOrderSnap.data() as { deliveryPartnerId?: string };
        if (!soData.deliveryPartnerId) {
          tx.update(sellerOrderRef, {
            deliveryPartnerId: partner.userId,
            deliveryPartnerName: partner.fullName.slice(0, 120),
            deliveryPartnerPhone: partner.phone.slice(0, 20),
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (linkedShipment) {
        const shipRef = doc(db, 'shipments', linkedShipment.id);
        const shipSnap = await tx.get(shipRef);
        if (shipSnap.exists()) {
          const sd = shipSnap.data() as ShipmentRecord;
          if (!sd.deliveryPartnerId) {
            const nextHistory = [
              ...(sd.history || []),
              {
                status: 'Confirmed',
                note: `Delivery partner ${partner.fullName} assigned`,
                timestamp: new Date().toISOString(),
              },
            ].slice(-30);
            tx.update(shipRef, {
              deliveryPartnerId: partner.userId,
              deliveryPartnerName: partner.fullName.slice(0, 120),
              status: sd.status,
              history: nextHistory,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      tx.set(eventRef, {
        orderId: request.orderId,
        sellerOrderId: request.sellerOrderId,
        requestId: request.id,
        customerId: request.customerId,
        sellerId: request.sellerId,
        assignedPartnerId: partner.userId,
        status: 'accepted' as TrackingEventStatus,
        note: `${partner.fullName} accepted your delivery request.`,
        updatedBy: partner.userId,
        location: null,
        timestamp: serverTimestamp(),
      });
    });

    await createStructuredNotification({
      userId: request.customerId,
      title: 'Delivery partner assigned',
      message: `${partner.fullName} (${partner.phone}) accepted order ${request.sellerOrderNumber} and will pick up from ${request.storeName}.`,
      type: 'delivery_update',
      orderId: request.orderId,
      deliveryRequestId: request.id,
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `deliveryRequests/${request.id}`);
  }
}

/**
 * Marks this request rejected for the current partner ONLY,
 * leaving it pending and available to all other eligible partners.
 */
export async function rejectDeliveryRequest(
  request: DeliveryRequest,
  partnerId: string
): Promise<void> {
  const reqRef = doc(db, 'deliveryRequests', request.id);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(reqRef);
      if (!snap.exists()) return;
      const live = snap.data() as DeliveryRequest;
      if (live.status !== 'pending' || live.assignedPartnerId !== null) {
        return;
      }
      const nextRejected = live.rejectedBy.includes(partnerId)
        ? live.rejectedBy
        : [...live.rejectedBy, partnerId].slice(-50);
      tx.update(reqRef, {
        rejectedBy: nextRejected,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `deliveryRequests/${request.id}`);
  }
}

/**
 * Advances an assigned delivery strictly through:
 * accepted -> pickup_confirmed -> picked_up -> out_for_delivery
 * Final transition to `delivered` requires customer confirmation via `confirmDeliveryReceived`.
 */
export async function advanceDeliveryStatus(
  request: DeliveryRequest,
  partner: DeliveryPartner,
  nextStatus: DeliveryRequestStatus,
  options?: {
    note?: string;
    location?: GeoLocationSnapshot | null;
    linkedShipment?: ShipmentRecord;
  }
): Promise<void> {
  if (request.assignedPartnerId !== partner.userId) {
    throw new Error('Only the assigned delivery partner can update this delivery.');
  }
  if (nextStatus === 'delivered') {
    throw new Error(
      'Direct delivery completion is disabled. Request customer delivery confirmation and let the customer confirm receipt.'
    );
  }
  const expectedNext = DELIVERY_WORKFLOW_NEXT[request.status];
  if (expectedNext !== nextStatus) {
    throw new Error(
      `Invalid status transition from "${formatDeliveryStatusLabel(request.status)}" to "${formatDeliveryStatusLabel(nextStatus)}".`
    );
  }

  const mappedOrderStatus = DELIVERY_TO_ORDER_STATUS[nextStatus];
  const noteText = (options?.note || mapTrackingNote(nextStatus, partner.fullName)).slice(0, 260);
  const loc = options?.location
    ? {
        lat: Number(options.location.lat.toFixed(6)),
        lng: Number(options.location.lng.toFixed(6)),
        updatedAt: options.location.updatedAt || new Date().toISOString(),
      }
    : null;

  const reqRef = doc(db, 'deliveryRequests', request.id);
  const assignRef = doc(db, 'deliveryAssignments', request.id);
  const orderRef = doc(db, 'orders', request.orderId);
  const sellerOrderRef = doc(db, 'sellerOrders', request.sellerOrderId);
  const eventRef = doc(db, 'trackingEvents', makeSafeId('trk'));

  try {
    await runTransaction(db, async (tx) => {
      const [reqSnap, assignSnap, orderSnap, sellerOrderSnap] = await Promise.all([
        tx.get(reqRef),
        tx.get(assignRef),
        tx.get(orderRef),
        tx.get(sellerOrderRef),
      ]);

      if (!reqSnap.exists()) {
        throw new Error('Delivery request not found.');
      }
      const liveReq = reqSnap.data() as DeliveryRequest;
      if (liveReq.assignedPartnerId !== partner.userId) {
        throw new Error('You are no longer assigned to this delivery.');
      }
      if (DELIVERY_WORKFLOW_NEXT[liveReq.status] !== nextStatus) {
        throw new Error('Delivery status was already changed.');
      }

      const reqPatch: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      };
      if (loc) {
        reqPatch.liveLocation = loc;
      }
      tx.update(reqRef, reqPatch);

      if (assignSnap.exists()) {
        const assignPatch: Record<string, unknown> = {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        };
        tx.update(assignRef, assignPatch);
      }

      if (orderSnap.exists()) {
        const ord = orderSnap.data() as Order;
        if (ord.assignedPartnerId === partner.userId) {
          tx.update(orderRef, {
            deliveryStatus: nextStatus,
            orderStatus: mappedOrderStatus,
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (sellerOrderSnap.exists()) {
        const so = sellerOrderSnap.data() as { deliveryPartnerId?: string };
        if (so.deliveryPartnerId === partner.userId) {
          tx.update(sellerOrderRef, {
            status: mappedOrderStatus,
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (options?.linkedShipment) {
        const shipRef = doc(db, 'shipments', options.linkedShipment.id);
        const shipSnap = await tx.get(shipRef);
        if (shipSnap.exists()) {
          const sd = shipSnap.data() as ShipmentRecord;
          if (sd.deliveryPartnerId === partner.userId) {
            const nextHistory = [
              ...(sd.history || []),
              {
                status: mappedOrderStatus,
                note: noteText.slice(0, 180),
                timestamp: new Date().toISOString(),
              },
            ].slice(-30);
            tx.update(shipRef, {
              status: mappedOrderStatus,
              history: nextHistory,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      tx.set(eventRef, {
        orderId: request.orderId,
        sellerOrderId: request.sellerOrderId,
        requestId: request.id,
        customerId: request.customerId,
        sellerId: request.sellerId,
        assignedPartnerId: partner.userId,
        status: nextStatus as TrackingEventStatus,
        note: noteText,
        updatedBy: partner.userId,
        location: loc,
        timestamp: serverTimestamp(),
      });
    });

    await createStructuredNotification({
      userId: request.customerId,
      title: `Order ${DELIVERY_STATUS_LABELS[nextStatus]}`,
      message: `${request.sellerOrderNumber}: ${noteText}`,
      type: 'delivery_update',
      orderId: request.orderId,
      deliveryRequestId: request.id,
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `deliveryRequests/${request.id}`);
  }
}

/**
 * Called by an approved, assigned delivery partner when the delivery is
 * `out_for_delivery` to ask the customer to confirm physical receipt.
 * Creates `deliveryConfirmations/{requestId}` with `status: 'awaiting_customer'`.
 */
export async function requestCustomerDeliveryConfirmation(
  request: DeliveryRequest,
  partner: DeliveryPartner
): Promise<void> {
  if (partner.verificationStatus !== 'approved') {
    throw new Error('Only approved delivery partners can request delivery confirmation.');
  }
  if (request.assignedPartnerId !== partner.userId) {
    throw new Error('Only the assigned delivery partner can request confirmation for this order.');
  }
  if (request.status !== 'out_for_delivery') {
    throw new Error('Delivery confirmation can only be requested when the order is out for delivery.');
  }

  const confRef = doc(db, 'deliveryConfirmations', request.id);
  const reqRef = doc(db, 'deliveryRequests', request.id);

  try {
    await runTransaction(db, async (tx) => {
      const [reqSnap, confSnap] = await Promise.all([tx.get(reqRef), tx.get(confRef)]);
      if (!reqSnap.exists()) {
        throw new Error('Delivery request not found.');
      }
      const liveReq = reqSnap.data() as DeliveryRequest;
      if (liveReq.assignedPartnerId !== partner.userId) {
        throw new Error('You are no longer assigned to this delivery.');
      }
      if (liveReq.status !== 'out_for_delivery') {
        throw new Error('Confirmation can only be requested while the order is out for delivery.');
      }
      if (confSnap.exists()) {
        const existingConf = confSnap.data() as DeliveryConfirmation;
        if (existingConf.status === 'confirmed') {
          throw new Error('Customer has already confirmed receipt of this delivery.');
        }
        throw new Error('Customer delivery confirmation has already been requested.');
      }

      tx.set(confRef, {
        requestId: request.id,
        orderId: liveReq.orderId,
        customerId: liveReq.customerId,
        partnerId: partner.userId,
        status: 'awaiting_customer',
        requestedAt: serverTimestamp(),
        confirmedAt: null,
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `deliveryConfirmations/${request.id}`);
  }
}

/**
 * Atomic 4-document customer receipt confirmation transaction enforced by
 * `getAfter()` in `firestore.rules`. Never modifies orders, sellerOrders,
 * payments, products, or user documents.
 */
export async function confirmDeliveryReceived(
  request: DeliveryRequest,
  customerId: string
): Promise<void> {
  if (!request?.id) {
    throw new Error('Invalid delivery request.');
  }
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== customerId) {
    throw new Error('Please sign in with the customer account that placed this order.');
  }
  if (request.customerId !== customerId) {
    throw new Error('Only the customer who placed this order can confirm receipt.');
  }

  // Ensure the email_verified claim is fresh before entering the rules-enforced transaction.
  if (currentUser.emailVerified) {
    const tokenResult = await currentUser.getIdTokenResult();
    if (!tokenResult.claims.email_verified) {
      await currentUser.getIdToken(true);
    }
  } else {
    throw new Error('Please verify your email address before confirming delivery receipt.');
  }

  const confRef = doc(db, 'deliveryConfirmations', request.id);
  const reqRef = doc(db, 'deliveryRequests', request.id);
  const assignRef = doc(db, 'deliveryAssignments', request.id);
  const eventId = getDeliveredConfirmationEventId(request.id);
  if (eventId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(eventId)) {
    throw new Error('Invalid delivery tracking event identifier.');
  }
  const eventRef = doc(db, 'trackingEvents', eventId);

  let diagnosticSnapshot: Record<string, unknown> = {
    stage: 'pre_transaction',
    requestId: request.id,
    eventId,
    eventIdLength: eventId.length,
    uidMatches: currentUser.uid === customerId,
    emailVerifiedProp: currentUser.emailVerified,
  };

  try {
    const tokenResult = await currentUser.getIdTokenResult();
    diagnosticSnapshot = {
      ...diagnosticSnapshot,
      emailVerifiedClaim: Boolean(tokenResult.claims.email_verified),
    };

    await runTransaction(db, async (tx) => {
      // Do NOT tx.get(eventRef): trackingEvents/{eventId} does not exist yet
      // (resource == null), so trackingEvents.allow get denies non-admin reads
      // with permission-denied. Immutability (allow update: false) plus
      // conf.status == 'awaiting_customer' atomically prevents duplicates.
      const [confSnap, reqSnap, assignSnap] = await Promise.all([
        tx.get(confRef),
        tx.get(reqRef),
        tx.get(assignRef),
      ]);

      diagnosticSnapshot = {
        ...diagnosticSnapshot,
        stage: 'validate_reads',
        confExists: confSnap.exists(),
        reqExists: reqSnap.exists(),
        assignExists: assignSnap.exists(),
      };

      if (!confSnap.exists()) {
        throw new Error('The delivery partner has not requested delivery confirmation yet.');
      }
      const conf = confSnap.data() as DeliveryConfirmation;
      diagnosticSnapshot = {
        ...diagnosticSnapshot,
        confStatus: conf.status,
        confCustomerMatches: conf.customerId === customerId,
        confRequestMatches: conf.requestId === request.id,
      };
      if (conf.status === 'confirmed') {
        throw new Error('Delivery receipt has already been confirmed.');
      }
      if (conf.status !== 'awaiting_customer') {
        throw new Error('This delivery is not currently awaiting customer confirmation.');
      }
      if (conf.customerId !== customerId || conf.requestId !== request.id) {
        throw new Error('You are not authorized to confirm this delivery.');
      }

      if (!reqSnap.exists()) {
        throw new Error('Delivery request record could not be found.');
      }
      const liveReq = reqSnap.data() as DeliveryRequest;
      diagnosticSnapshot = {
        ...diagnosticSnapshot,
        reqStatus: liveReq.status,
        reqCustomerMatches: liveReq.customerId === customerId,
        reqPartnerMatchesConf: liveReq.assignedPartnerId === conf.partnerId,
        reqOrderMatchesConf: liveReq.orderId === conf.orderId,
        hasSellerOrderId: Boolean(liveReq.sellerOrderId),
        hasSellerId: Boolean(liveReq.sellerId),
      };
      if (liveReq.customerId !== customerId) {
        throw new Error('Only the customer who placed this order can confirm receipt.');
      }
      if (liveReq.status !== 'out_for_delivery') {
        throw new Error('Delivery receipt can only be confirmed when the order is out for delivery.');
      }
      if (!liveReq.assignedPartnerId || liveReq.assignedPartnerId !== conf.partnerId) {
        throw new Error('Assigned delivery partner mismatch. Please refresh and try again.');
      }
      if (liveReq.orderId !== conf.orderId) {
        throw new Error('Order mismatch on delivery confirmation. Please refresh and try again.');
      }
      if (!liveReq.sellerOrderId || !liveReq.sellerId) {
        throw new Error('Delivery request is missing order references. Please contact support.');
      }

      if (!assignSnap.exists()) {
        throw new Error('Delivery assignment record could not be found.');
      }
      const liveAssign = assignSnap.data() as DeliveryAssignment;
      diagnosticSnapshot = {
        ...diagnosticSnapshot,
        assignStatus: liveAssign.status,
        assignCustomerMatches: liveAssign.customerId === customerId,
        assignPartnerMatchesConf: liveAssign.partnerId === conf.partnerId,
      };
      if (
        liveAssign.customerId !== customerId ||
        liveAssign.partnerId !== conf.partnerId ||
        liveAssign.status !== 'out_for_delivery'
      ) {
        throw new Error('Delivery assignment is not ready for customer confirmation.');
      }

      diagnosticSnapshot = {
        ...diagnosticSnapshot,
        stage: 'commit_four_writes',
      };

      // 1. deliveryConfirmations/{requestId} -> confirmed
      tx.update(confRef, {
        status: 'confirmed',
        confirmedAt: serverTimestamp(),
      });

      // 2. deliveryRequests/{requestId} -> delivered
      tx.update(reqRef, {
        status: 'delivered',
        updatedAt: serverTimestamp(),
      });

      // 3. deliveryAssignments/{requestId} -> delivered + completedAt
      tx.update(assignRef, {
        status: 'delivered',
        completedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // 4. trackingEvents/trk_${requestId}_delivered -> immutable delivered event
      tx.set(eventRef, {
        orderId: liveReq.orderId,
        sellerOrderId: liveReq.sellerOrderId,
        requestId: request.id,
        customerId,
        sellerId: liveReq.sellerId,
        assignedPartnerId: conf.partnerId,
        status: 'delivered' as TrackingEventStatus,
        note: 'Customer confirmed physical receipt of the order.',
        updatedBy: customerId,
        location: null,
        timestamp: serverTimestamp(),
      });
    });
  } catch (err) {
    const errCode =
      err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string'
        ? (err as { code: string }).code
        : '';
    const isPermissionError =
      errCode === 'permission-denied' ||
      (err instanceof Error && err.message.toLowerCase().includes('permission'));
    if (isPermissionError) {
      console.error(
        '[deliveryConfirmation/permission-denied diagnostic]',
        JSON.stringify(diagnosticSnapshot)
      );
      handleFirestoreError(err, OperationType.UPDATE, `deliveryConfirmations/${request.id}`);
    }
    throw err;
  }
}

/**
 * Updates live GPS location ONLY while the partner is actively delivering.
 * Never generates fake coordinates — caller must supply real Geolocation API coords.
 */
export async function updateDeliveryLiveLocation(
  request: DeliveryRequest,
  partnerId: string,
  coords: { lat: number; lng: number }
): Promise<void> {
  if (request.assignedPartnerId !== partnerId) return;
  if (request.status !== 'picked_up' && request.status !== 'out_for_delivery') return;

  try {
    await updateDoc(doc(db, 'deliveryRequests', request.id), {
      liveLocation: {
        lat: Number(coords.lat.toFixed(6)),
        lng: Number(coords.lng.toFixed(6)),
        updatedAt: new Date().toISOString(),
      },
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking GPS ping failure
  }
}

export async function createStructuredNotification(payload: {
  userId: string;
  title: string;
  message: string;
  type: string;
  orderId?: string;
  deliveryRequestId?: string;
  pickupLocation?: string;
  deliveryLocation?: string;
  deliveryFee?: number;
  distanceKm?: number | null;
  actionRequired?: boolean;
  status?: 'unread' | 'read' | 'accepted' | 'rejected';
}): Promise<void> {
  try {
    const id = makeSafeId('ntf');
    const clean: Record<string, unknown> = {
      userId: payload.userId,
      title: payload.title.slice(0, 120),
      message: payload.message.slice(0, 400),
      type: payload.type.slice(0, 40),
      read: false,
      createdAt: serverTimestamp(),
    };
    if (payload.orderId) clean.orderId = payload.orderId;
    if (payload.deliveryRequestId) clean.deliveryRequestId = payload.deliveryRequestId;
    if (payload.pickupLocation) clean.pickupLocation = payload.pickupLocation.slice(0, 300);
    if (payload.deliveryLocation) clean.deliveryLocation = payload.deliveryLocation.slice(0, 300);
    if (typeof payload.deliveryFee === 'number') clean.deliveryFee = payload.deliveryFee;
    if (typeof payload.distanceKm === 'number') clean.distanceKm = payload.distanceKm;
    if (typeof payload.actionRequired === 'boolean') clean.actionRequired = payload.actionRequired;
    if (payload.status) clean.status = payload.status;
    await setDoc(doc(db, 'notifications', id), clean);
  } catch {
    // Non-blocking
  }
}

export async function savePartnerFcmToken(partnerId: string, token: string): Promise<void> {
  if (!token) return;
  try {
    await updateDoc(doc(db, 'deliveryPartners', partnerId), {
      fcmTokens: arrayUnion(token),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking
  }
}

export { createNotification };
