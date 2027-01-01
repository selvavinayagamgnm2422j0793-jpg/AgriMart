import { getAuth } from 'firebase-admin/auth';
import { FieldValue, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import {
  onDocumentCreated,
  onDocumentUpdated,
  onDocumentWritten,
} from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import {
  makeDeterministicId,
  requireApprovedDeliveryPartner,
  verifyCallerRole,
} from './auth';
import {
  ALLOWED_ORIGINS_CSV,
  DATABASE_ID,
  DELIVERY_STATUS_LABELS,
  DELIVERY_TO_ORDER_STATUS,
  ENFORCE_APP_CHECK,
  REGION,
  WORKFLOW_NEXT,
} from './config';
import { db, deliveryPortalDb, messaging } from './firebase';
import { requirePortalPartner } from './portalAuth';
import { aggregateDeliveryStatus, coversDistrict, eligibleOrder, portalCard } from './portalPolicy';

const callableOptions = {
  region: REGION,
  cors: true, // Origins also documented in ALLOWED_ORIGINS_CSV; ID token + App Check enforced in handler
};

// Keep reference used for deploy-time parameter visibility
void ALLOWED_ORIGINS_CSV;

function assertAppCheckIfEnabled(request: { app?: unknown }): void {
  if (ENFORCE_APP_CHECK.value() && !request.app) {
    throw new HttpsError('failed-precondition', 'Firebase App Check verification is required.');
  }
}

// ---- Zod Validation Schemas ----
const requestIdSchema = z.string().min(4).max(140).regex(/^[A-Za-z0-9_-]+$/);
const sourceSchema = z.literal('delivery_portal').optional();
const AcceptSchema = z.object({
  requestId: requestIdSchema,
  source: sourceSchema,
});

const RejectSchema = z.object({
  requestId: requestIdSchema,
  source: sourceSchema,
  reason: z.string().max(240).optional(),
});

const UpdateStatusSchema = z.object({
  requestId: requestIdSchema,
  source: sourceSchema,
  nextStatus: z.enum([
    'pickup_confirmed',
    'picked_up',
    'out_for_delivery',
    'delivered',
  ]),
  note: z.string().max(260).optional(),
  location: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
});

const TrackingSchema = z.object({
  orderId: requestIdSchema,
});

/**
 * 1. onOrderPaidCreateDeliveryRequest (2nd Gen Firestore Trigger)
 * Automatically and idempotently ensures a `deliveryRequests` document exists
 * for every split `sellerOrder` when an order is created with COD or transitions
 * to `paymentStatus === 'paid'`. Never creates requests for failed/cancelled payments.
 */
export const onOrderPaidCreateDeliveryRequest = onDocumentWritten(
  {
    region: REGION,
    database: DATABASE_ID,
    document: 'orders/{orderId}',
  },
  async (event) => {
    const afterSnap = event.data?.after;
    if (!afterSnap || !afterSnap.exists) return;

    const orderId = event.params.orderId;
    const order = afterSnap.data() as Record<string, unknown>;
    const paymentMethod = String(order.paymentMethod || '');
    const paymentStatus = String(order.paymentStatus || '');
    const isEligible = !['Cancelled', 'Refunded', 'Delivered', 'Return Requested'].includes(String(order.orderStatus)) &&
      ((paymentMethod === 'cod' && ['pending', 'paid'].includes(paymentStatus)) ||
       (paymentMethod === 'razorpay' && paymentStatus === 'paid' && !!order.razorpayPaymentId));

    if (!isEligible) return;

    // Avoid infinite loops: if already synced with a deliveryRequestId, stop immediately
    if (order.integrationStatus === 'synced' && order.integrationRequestId) {
      return;
    }

    const sellerOrdersSnap = await db
      .collection('sellerOrders')
      .where('mainOrderId', '==', orderId)
      .get();

    if (sellerOrdersSnap.empty) {
      logger.warn('order_paid_no_seller_orders', { orderId });
      return;
    }

    const shippingFee = Number(order.shippingFee || 0);
    const perStoreFee = Number((shippingFee / sellerOrdersSnap.size).toFixed(2));
    const orderNumber = String(order.orderNumber || orderId);
    const customerId = String(order.customerId || '');
    const customerName = String(order.customerName || 'Customer').slice(0, 120);
    const shippingAddress = (order.shippingAddress || {}) as Record<string, unknown>;

    const createdRequestIds: string[] = [];

    for (const soDoc of sellerOrdersSnap.docs) {
      const sellerOrderId = soDoc.id;
      const so = soDoc.data() as Record<string, unknown>;
      if (['Cancelled', 'Refunded', 'Delivered', 'Return Requested'].includes(String(so.status))) continue;
      const sellerId = String(so.sellerId || '');
      const sellerOrderNumber = String(so.sellerOrderNumber || sellerOrderId);
      const storeName = String(so.storeName || 'Farm Store').slice(0, 120);

      // Check if main website already created a deliveryRequest for this sellerOrder
      const existingQuery = await db
        .collection('deliveryRequests')
        .where('sellerOrderId', '==', sellerOrderId)
        .limit(1)
        .get();

      if (!existingQuery.empty) {
        createdRequestIds.push(existingQuery.docs[0].id);
        continue;
      }

      // Deterministic ID matches client placeMultiVendorOrder to prevent duplicates across races/retries
      const reqId = /^[a-zA-Z0-9_-]{1,120}$/.test(sellerOrderId)
        ? `dreq_${sellerOrderId}`
        : makeDeterministicId('dreq', `${orderId}:${sellerOrderId}`);
      const orderPlacedEventId = /^[a-zA-Z0-9_-]{1,110}$/.test(sellerOrderId)
        ? `trk_${sellerOrderId}_order_placed`
        : makeDeterministicId('trk', `${reqId}:order_placed`);
      const paymentConfirmedEventId = /^[a-zA-Z0-9_-]{1,105}$/.test(sellerOrderId)
        ? `trk_${sellerOrderId}_payment_confirmed`
        : makeDeterministicId('trk', `${reqId}:payment_confirmed`);

      let pickupDistrict = '';
      let pickupState = '';
      let pickupLine = storeName;

      if (sellerId) {
        const storeSnap = await db.collection('stores').doc(sellerId).get();
        if (storeSnap.exists) {
          const store = storeSnap.data() as Record<string, unknown>;
          pickupDistrict = String(store.district || '');
          pickupState = String(store.state || '');
          pickupLine =
            [store.village, pickupDistrict, pickupState]
              .filter((v) => typeof v === 'string' && v.trim().length > 0)
              .join(', ') || storeName;
        }
      }

      const batch = db.batch();
      batch.create(db.collection('deliveryRequests').doc(reqId), {
        orderId,
        orderNumber,
        sellerOrderId,
        sellerOrderNumber,
        customerId,
        customerName,
        sellerId,
        storeName,
        pickupAddress: {
          storeName,
          district: pickupDistrict,
          state: pickupState,
          line1: pickupLine,
        },
        deliveryAddress: shippingAddress,
        items: Array.isArray(so.items) ? so.items : [],
        orderTotal: Number(so.subtotal || 0),
        deliveryFee: perStoreFee,
        paymentMethod,
        paymentStatus,
        assignedPartnerId: null,
        rejectedBy: [],
        status: 'pending',
        trackingCode: String(so.trackingCode || `TRK-${sellerOrderNumber}`),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      batch.set(db.collection('trackingEvents').doc(orderPlacedEventId), {
        orderId,
        sellerOrderId,
        requestId: reqId,
        customerId,
        sellerId,
        assignedPartnerId: null,
        status: 'order_placed',
        note: `Order ${sellerOrderNumber} placed with ${storeName}.`,
        updatedBy: 'system',
        location: null,
        timestamp: FieldValue.serverTimestamp(),
      });

      if (paymentStatus === 'paid' || paymentMethod === 'cod') {
        batch.set(db.collection('trackingEvents').doc(paymentConfirmedEventId), {
          orderId,
          sellerOrderId,
          requestId: reqId,
          customerId,
          sellerId,
          assignedPartnerId: null,
          status: 'payment_confirmed',
          note:
            paymentMethod === 'cod'
              ? 'Cash on Delivery confirmed.'
              : 'Payment verified on server.',
          updatedBy: 'system',
          location: null,
          timestamp: FieldValue.serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        // Another invocation may have created the same deterministic request.
        // create() prevents a retry from resetting an already accepted request.
        if ((err as { code?: number }).code !== 6) throw err;
        const existing = await db.collection('deliveryRequests').doc(reqId).get();
        if (!existing.exists) throw err;
      }
      createdRequestIds.push(reqId);
    }

    if (createdRequestIds.length > 0) {
      await afterSnap.ref.update({
        integrationStatus: 'synced',
        integrationRequestId: createdRequestIds[0],
        integrationSyncedAt: FieldValue.serverTimestamp(),
        integrationLastError: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  }
);

/**
 * 2. acceptDeliveryRequest (2nd Gen Callable)
 * Atomic Firestore transaction ensuring ONLY ONE approved & available partner
 * can accept any pending delivery request.
 */
export const acceptDeliveryRequest = onCall(callableOptions, async (request) => {
  assertAppCheckIfEnabled(request);
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in first.');
  }

  const parsed = AcceptSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'A valid requestId is required.');
  }

  const portal = parsed.data.source === 'delivery_portal'
    ? await requirePortalPartner(request.auth) : null;
  const partner = portal ?? await requireApprovedDeliveryPartner(request.auth.uid);
  if (!partner.isAvailable) {
    throw new HttpsError('failed-precondition', 'Turn on availability before accepting deliveries.');
  }

  const { requestId } = parsed.data;
  const reqRef = db.collection('deliveryRequests').doc(requestId);
  const assignRef = db.collection('deliveryAssignments').doc(requestId);

  const result = await db.runTransaction(async (tx) => {
    const [reqSnap, assignSnap] = await Promise.all([tx.get(reqRef), tx.get(assignRef)]);
    if (!reqSnap.exists) {
      throw new HttpsError('not-found', 'Delivery request not found.');
    }

    const req = reqSnap.data() as Record<string, unknown>;
    if (req.status !== 'pending' || req.assignedPartnerId !== null || assignSnap.exists) {
      throw new HttpsError('already-exists', 'This delivery request has already been accepted by another partner.');
    }

    const rejected = Array.isArray(req.rejectedBy) ? req.rejectedBy : [];
    if (rejected.includes(partner.userId)) {
      throw new HttpsError('failed-precondition', 'You previously declined this delivery request.');
    }

    const orderId = String(req.orderId || '');
    const sellerOrderId = String(req.sellerOrderId || '');
    const customerId = String(req.customerId || '');
    const sellerId = String(req.sellerId || '');
    const storeName = String(req.storeName || '');
    const deliveryFee = Number(req.deliveryFee || 0);

    const orderRef = db.collection('orders').doc(orderId);
    const sellerOrderRef = db.collection('sellerOrders').doc(sellerOrderId);
    const [orderSnap, sellerOrderSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(sellerOrderRef),
    ]);
    if (!orderSnap.exists || !sellerOrderSnap.exists ||
        !eligibleOrder(orderSnap.data()!, req, sellerOrderSnap.data()!)) {
      throw new HttpsError('failed-precondition', 'This order is not eligible for delivery.');
    }
    if (sellerOrderSnap.data()?.deliveryPartnerId && sellerOrderSnap.data()?.deliveryPartnerId !== partner.userId) {
      throw new HttpsError('already-exists', 'This seller order already has an assigned partner.');
    }
    if (portal && !coversDistrict(req, portal.district)) {
      throw new HttpsError('permission-denied', 'This order is outside your pickup district.');
    }

    tx.update(reqRef, {
      status: 'accepted',
      assignedPartnerId: partner.userId,
      assignedPartnerName: partner.fullName,
      assignedPartnerPhone: partner.phone,
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(assignRef, {
      requestId,
      orderId,
      sellerOrderId,
      partnerId: partner.userId,
      partnerName: partner.fullName,
      partnerPhone: partner.phone,
      customerId,
      sellerId,
      storeName,
      deliveryFee,
      status: 'accepted',
      acceptedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (orderSnap.exists && !orderSnap.data()?.assignedPartnerId) {
      tx.update(orderRef, {
        assignedPartnerId: partner.userId,
        assignedPartnerName: partner.fullName,
        assignedPartnerPhone: partner.phone,
        deliveryStatus: 'accepted',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    if (sellerOrderSnap.exists) {
      tx.update(sellerOrderRef, {
        deliveryPartnerId: partner.userId,
        deliveryPartnerName: partner.fullName,
        deliveryPartnerPhone: partner.phone,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    const eventRef = db
      .collection('trackingEvents')
      .doc(makeDeterministicId('trk', `${requestId}:accepted:${partner.userId}`));
    tx.set(eventRef, {
      orderId,
      sellerOrderId,
      requestId,
      customerId,
      sellerId,
      assignedPartnerId: partner.userId,
      status: 'accepted',
      note: `${partner.fullName} accepted your delivery request.`,
      updatedBy: partner.userId,
      location: null,
      timestamp: FieldValue.serverTimestamp(),
    });

    return { ok: true, requestId, orderId, sellerOrderId, status: 'accepted' };
  });

  return result;
});

/**
 * 3. rejectDeliveryRequest (2nd Gen Callable)
 * Declines a pending request for the current approved partner only, leaving it
 * open for all other eligible partners.
 */
export const rejectDeliveryRequest = onCall(callableOptions, async (request) => {
  assertAppCheckIfEnabled(request);
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in first.');
  }

  const parsed = RejectSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'A valid requestId is required.');
  }

  const portal = parsed.data.source === 'delivery_portal'
    ? await requirePortalPartner(request.auth) : null;
  const partner = portal ?? await requireApprovedDeliveryPartner(request.auth.uid);
  const { requestId } = parsed.data;
  const reqRef = db.collection('deliveryRequests').doc(requestId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Delivery request not found.');
    }
    const data = snap.data() as Record<string, unknown>;
    if (data.status !== 'pending' || data.assignedPartnerId !== null) {
      throw new HttpsError('failed-precondition', 'Only pending requests can be declined.');
    }
    if (portal && !coversDistrict(data, portal.district)) {
      throw new HttpsError('permission-denied', 'This order is outside your pickup district.');
    }
    tx.update(reqRef, {
      rejectedBy: FieldValue.arrayUnion(partner.userId),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { ok: true, requestId, rejected: true };
});

/**
 * 4. updateDeliveryStatus (2nd Gen Callable)
 * Strictly validates that the caller is the assigned approved partner AND that
 * `nextStatus` is the exact next step in the delivery workflow.
 */
export const updateDeliveryStatus = onCall(callableOptions, async (request) => {
  assertAppCheckIfEnabled(request);
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in first.');
  }

  const parsed = UpdateStatusSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid status update payload.');
  }

  const portal = parsed.data.source === 'delivery_portal'
    ? await requirePortalPartner(request.auth) : null;
  const partner = portal ?? await requireApprovedDeliveryPartner(request.auth.uid);
  const { requestId, nextStatus, note, location } = parsed.data;

  const reqRef = db.collection('deliveryRequests').doc(requestId);
  const assignRef = db.collection('deliveryAssignments').doc(requestId);
  const nowIso = new Date().toISOString();
  const validLocation = location
    ? {
        lat: Number(location.lat.toFixed(6)),
        lng: Number(location.lng.toFixed(6)),
        updatedAt: nowIso,
      }
    : null;

  const updated = await db.runTransaction(async (tx) => {
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists) {
      throw new HttpsError('not-found', 'Delivery request not found.');
    }

    const req = reqSnap.data() as Record<string, unknown>;
    if (req.assignedPartnerId !== partner.userId) {
      throw new HttpsError(
        'permission-denied',
        'Only the assigned delivery partner can update this delivery.'
      );
    }

    const currentStatus = String(req.status || 'pending');
    if (WORKFLOW_NEXT[currentStatus] !== nextStatus) {
      throw new HttpsError(
        'failed-precondition',
        `Invalid status transition from "${currentStatus}" to "${nextStatus}".`
      );
    }

    const orderId = String(req.orderId || '');
    const sellerOrderId = String(req.sellerOrderId || '');
    const customerId = String(req.customerId || '');
    const sellerId = String(req.sellerId || '');
    const mappedOrderStatus = DELIVERY_TO_ORDER_STATUS[nextStatus] || 'Confirmed';
    const noteText = (
      note ||
      `Updated to ${DELIVERY_STATUS_LABELS[nextStatus] || nextStatus} by ${partner.fullName}.`
    ).slice(0, 260);

    const orderRef = db.collection('orders').doc(orderId);
    const sellerOrderRef = db.collection('sellerOrders').doc(sellerOrderId);
    const [orderSnap, sellerOrderSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(sellerOrderRef),
    ]);

    if (!orderSnap.exists || !sellerOrderSnap.exists ||
        !eligibleOrder(orderSnap.data()!, req, sellerOrderSnap.data()!)) {
      throw new HttpsError('failed-precondition', 'This order is not eligible for delivery.');
    }
    if (sellerOrderSnap.data()?.deliveryPartnerId && sellerOrderSnap.data()?.deliveryPartnerId !== partner.userId) {
      throw new HttpsError('permission-denied', 'This seller order has been assigned to another partner.');
    }
    const [siblingSnaps, shipSnap] = await Promise.all([
      tx.get(db.collection('sellerOrders').where('mainOrderId', '==', orderId)),
      tx.get(db.collection('shipments').where('sellerOrderId', '==', sellerOrderId).limit(1))
    ]);
    const aggregate = aggregateDeliveryStatus(siblingSnaps.docs.map(doc =>
      doc.id === sellerOrderId ? mappedOrderStatus : String(doc.data().status || 'Confirmed')
    ));

    tx.update(reqRef, {
      status: nextStatus,
      ...(validLocation ? { liveLocation: validLocation } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(
      assignRef,
      {
        status: nextStatus,
        ...(nextStatus === 'delivered' ? { completedAt: FieldValue.serverTimestamp() } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    if (orderSnap.exists) {
      tx.update(orderRef, {
        deliveryStatus: aggregate,
        orderStatus: DELIVERY_TO_ORDER_STATUS[aggregate] || 'Confirmed',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    if (sellerOrderSnap.exists) {
      tx.update(sellerOrderRef, {
        status: mappedOrderStatus,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    tx.set(
      db.collection('trackingEvents').doc(makeDeterministicId('trk', `${requestId}:${nextStatus}`)),
      {
        orderId,
        sellerOrderId,
        requestId,
        customerId,
        sellerId,
        assignedPartnerId: partner.userId,
        status: nextStatus,
        note: noteText,
        updatedBy: partner.userId,
        location: validLocation,
        timestamp: FieldValue.serverTimestamp(),
      }
    );

    if (!shipSnap.empty) {
      tx.update(shipSnap.docs[0].ref, {
        deliveryPartnerId: partner.userId,
        deliveryPartnerName: partner.fullName,
        status: mappedOrderStatus,
        history: FieldValue.arrayUnion({
          status: mappedOrderStatus,
          note: `Updated by ${partner.fullName}`,
          timestamp: nowIso,
        }),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    return {
      ok: true,
      requestId,
      orderId,
      sellerOrderId,
      status: nextStatus,
      orderStatus: mappedOrderStatus,
    };
  });

  return updated;
});

/**
 * 5. notifyDeliveryPartners (2nd Gen Firestore Trigger)
 * Fans out in-app + FCM push notifications strictly to approved and available
 * delivery partners when a new pending deliveryRequest is created.
 */
export const notifyDeliveryPartners = onDocumentCreated(
  {
    region: REGION,
    database: DATABASE_ID,
    document: 'deliveryRequests/{requestId}',
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const req = snap.data() as Record<string, unknown>;
    if (req.status !== 'pending') return;
    if (req.paymentMethod !== 'cod' && req.paymentStatus !== 'paid') return;
    const [parent, seller] = await Promise.all([db.collection('orders').doc(String(req.orderId)).get(), db.collection('sellerOrders').doc(String(req.sellerOrderId)).get()]);
    if (!parent.exists || !seller.exists || !eligibleOrder(parent.data()!, req, seller.data()!)) return;

    const partnersSnap = await db
      .collection('deliveryPartners')
      .where('verificationStatus', '==', 'approved')
      .get();

    const eligible = partnersSnap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as { isAvailable?: boolean; fcmTokens?: string[] }),
      }))
      .filter((p) => p.isAvailable !== false);

    if (eligible.length === 0) return;

    const pickupAddr = (req.pickupAddress || {}) as Record<string, unknown>;
    const dropAddr = (req.deliveryAddress || {}) as Record<string, unknown>;
    const storeName = String(req.storeName || 'Farm Store');
    const sellerOrderNumber = String(req.sellerOrderNumber || '');
    const orderId = String(req.orderId || '');
    const pickupLabel = String(
      pickupAddr.line1 || `${storeName}, ${pickupAddr.district || ''}, ${pickupAddr.state || ''}`
    ).slice(0, 300);
    const dropLabel = `${dropAddr.city || ''}, ${dropAddr.district || ''}, ${dropAddr.state || ''}`
      .replace(/^,\s*|,\s*$/g, '')
      .slice(0, 300);
    const deliveryFee = Number(req.deliveryFee || 0);

    const batch = db.batch();
    const tokens: string[] = [];

    for (const partner of eligible) {
      const notifId = makeDeterministicId('ntf', `${event.params.requestId}:${partner.id}`);
      batch.set(
        db.collection('notifications').doc(notifId),
        {
          userId: partner.id,
          title: `New Delivery Request · ${sellerOrderNumber}`,
          message: `Pickup at ${pickupLabel} → Drop at ${dropLabel}. Fee ₹${deliveryFee.toFixed(2)}.`,
          type: 'delivery_request',
          read: false,
          orderId,
          deliveryRequestId: event.params.requestId,
          pickupLocation: pickupLabel,
          deliveryLocation: dropLabel,
          deliveryFee,
          actionRequired: true,
          status: 'unread',
          createdAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      if (Array.isArray(partner.fcmTokens)) {
        for (const t of partner.fcmTokens) {
          if (typeof t === 'string' && t.length > 20) tokens.push(t);
        }
      }
    }

    await batch.commit();

    if (tokens.length > 0) {
      const uniqueTokens = Array.from(new Set(tokens)).slice(0, 500);
      await messaging
        .sendEachForMulticast({
          tokens: uniqueTokens,
          notification: {
            title: `New Delivery: ${sellerOrderNumber}`,
            body: `${storeName} → ${dropLabel} · Fee ₹${deliveryFee.toFixed(2)}`,
          },
          data: {
            type: 'delivery_request',
            requestId: event.params.requestId,
            orderId,
            url: '/delivery/dashboard?tab=requests',
          },
        })
        .catch((err) => {
          logger.warn('fcm_partner_notify_failed', {
            reason: err instanceof Error ? err.message : 'fcm_error',
          });
        });
    }
  }
);

/**
 * 6. notifyCustomer (2nd Gen Firestore Trigger)
 * Sends a customer in-app notification whenever a new tracking milestone is
 * appended to `trackingEvents/{eventId}`.
 */
export const notifyCustomer = onDocumentCreated(
  {
    region: REGION,
    database: DATABASE_ID,
    document: 'trackingEvents/{eventId}',
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const ev = snap.data() as Record<string, unknown>;
    const customerId = String(ev.customerId || '');
    const status = String(ev.status || '');
    if (!customerId || status === 'order_placed') return;

    const label = DELIVERY_STATUS_LABELS[status] || status.replace(/_/g, ' ');
    const note = String(ev.note || `Your order is now ${label}.`).slice(0, 400);
    const notifId = makeDeterministicId('cntf', `${event.params.eventId}:${customerId}`);

    await db
      .collection('notifications')
      .doc(notifId)
      .set(
        {
          userId: customerId,
          title: label,
          message: note,
          type: 'delivery_update',
          read: false,
          orderId: String(ev.orderId || ''),
          deliveryRequestId: String(ev.requestId || ''),
          createdAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
  }
);

/**
 * 7. getOrderTracking (2nd Gen Callable — STRICTLY READ-ONLY)
 * Returns authoritative tracking state for the owning customer, assigned partner,
 * owning farmer, or Admin.
 */
export const getOrderTracking = onCall(callableOptions, async (request) => {
  assertAppCheckIfEnabled(request);
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in to view order tracking.');
  }

  const parsed = TrackingSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'A valid orderId is required.');
  }

  const caller = await verifyCallerRole(request.auth.uid);
  const { orderId } = parsed.data;

  const orderSnap = await db.collection('orders').doc(orderId).get();
  if (!orderSnap.exists) {
    throw new HttpsError('not-found', 'Order not found.');
  }

  const order = orderSnap.data() as Record<string, unknown>;
  const isOwnerCustomer = order.customerId === caller.uid;
  const isAssignedPartner = order.assignedPartnerId === caller.uid;

  const [requestsSnap, eventsSnap] = await Promise.all([
    db.collection('deliveryRequests').where('orderId', '==', orderId).get(),
    db.collection('trackingEvents').where('orderId', '==', orderId).get(),
  ]);

  const requests: Array<Record<string, unknown> & {id: string}> = requestsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Record<string, unknown>),
  }));
  const isOwningFarmer = requests.some((r) => r.sellerId === caller.uid);
  const isRequestPartner = requests.some((r) => r.assignedPartnerId === caller.uid);

  if (
    !caller.isAdmin &&
    !isOwnerCustomer &&
    !isAssignedPartner &&
    !isOwningFarmer &&
    !isRequestPartner
  ) {
    throw new HttpsError('permission-denied', 'You are not authorized to view this order tracking.');
  }

  const canSeeAll = caller.isAdmin || isOwnerCustomer;
  const scopedRequests = canSeeAll ? requests : requests.filter(r =>
    r.sellerId === caller.uid || r.assignedPartnerId === caller.uid
  );
  const visibleIds = new Set(scopedRequests.map(r => r.id));
  return {
    orderId,
    orderNumber: order.orderNumber || orderId,
    orderStatus: order.orderStatus || 'Confirmed',
    deliveryStatus: order.deliveryStatus || 'pending',
    assignedPartnerName: canSeeAll || isAssignedPartner ? order.assignedPartnerName || null : null,
    assignedPartnerPhone: canSeeAll || isAssignedPartner ? order.assignedPartnerPhone || null : null,
    integrationStatus: order.integrationStatus || 'pending',
    requests: scopedRequests,
    events: eventsSnap.docs
      .filter(d => canSeeAll || visibleIds.has(String(d.data().requestId)))
      .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })),
  };
});


/** Separate delivery portal: authenticated, bounded offers and assigned jobs from AgriMart's database. */
export const listPortalDeliveryRequests = onCall(callableOptions, async (request) => {
  assertAppCheckIfEnabled(request);
  if (!request.auth) throw new HttpsError('unauthenticated', 'Please sign in first.');
  const partner = await requirePortalPartner(request.auth);
  const [pending, assigned] = await Promise.all([
    partner.isAvailable ? db.collection('deliveryRequests').where('pickupAddress.district', '==', partner.zoneDistrict).where('status', '==', 'pending').limit(40).get() : Promise.resolve(null),
    db.collection('deliveryRequests').where('assignedPartnerId', '==', partner.userId).limit(100).get()
  ]);
  const candidates = [...(pending?.docs || []), ...assigned.docs];
  const cards = await Promise.all(candidates.map(async doc => {
    const req = doc.data();
    const own = req.assignedPartnerId === partner.userId;
    if (!own && (req.status !== 'pending' || req.assignedPartnerId !== null ||
        !coversDistrict(req, partner.district) ||
        (Array.isArray(req.rejectedBy) && req.rejectedBy.includes(partner.userId)))) return null;
    if (typeof req.orderId !== 'string' || typeof req.sellerOrderId !== 'string' ||
        req.orderId.includes('/') || req.sellerOrderId.includes('/')) return null;
    const [order, seller] = await Promise.all([
      db.collection('orders').doc(req.orderId).get(),
      db.collection('sellerOrders').doc(req.sellerOrderId).get()
    ]);
    if (!order.exists || !seller.exists) return null;
    if (seller.data()?.deliveryPartnerId && seller.data()?.deliveryPartnerId !== partner.userId) return null;
    if (!eligibleOrder(order.data()!, req, seller.data()!) &&
        !(own && ['delivered', 'cancelled'].includes(req.status))) return null;
    // Completed/cancelled history must not retain personal address details.
    return portalCard(doc.id, req, own && !['delivered', 'cancelled'].includes(req.status), seller.data()!, order.data()!);
  }));
  return { district: partner.district, available: partner.isAvailable, requests: cards.filter(card => card !== null) };
});


/** Availability is changed only for the verified caller's own linked portal partner record. */
export const setPortalAvailability = onCall(callableOptions, async request => {
  assertAppCheckIfEnabled(request);
  if (!request.auth) throw new HttpsError('unauthenticated', 'Please sign in first.');
  const partner = await requirePortalPartner(request.auth);
  const parsed = z.object({ available: z.boolean() }).strict().safeParse(request.data);
  if (!parsed.success) throw new HttpsError('invalid-argument', 'A boolean availability is required.');
  await deliveryPortalDb.collection('deliveryPartners').doc(partner.portalPartnerId).update({
    availability: parsed.data.available ? 'available' : 'offline',
    updatedAt: FieldValue.serverTimestamp()
  });
  return { available: parsed.data.available };
});
/**
 * 8. adminSetUserAccountStatus (2nd Gen Callable — Admin Only)
 * Blocks/unblocks a user in BOTH Firebase Auth (revoking tokens via disabled flag)
 * and Firestore `users/{uid}`, preventing self-block and admin-account modification.
 */
const AdminBlockUserSchema = z.object({
  targetUid: z.string().min(4).max(128),
  blocked: z.boolean(),
});

export const adminSetUserAccountStatus = onCall(callableOptions, async (request) => {
  assertAppCheckIfEnabled(request);
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in first.');
  }

  const caller = await verifyCallerRole(request.auth.uid);
  if (!caller.isAdmin) {
    throw new HttpsError('permission-denied', 'Administrator permission is required.');
  }

  const parsed = AdminBlockUserSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Valid targetUid and blocked boolean required.');
  }

  const { targetUid, blocked } = parsed.data;
  if (targetUid === caller.uid) {
    throw new HttpsError('failed-precondition', 'Administrators cannot block their own account.');
  }

  const targetRef = db.collection('users').doc(targetUid);
  const targetSnap = await targetRef.get();
  if (!targetSnap.exists) {
    throw new HttpsError('not-found', 'Target user profile not found.');
  }
  const targetData = targetSnap.data() as { role?: string; email?: string; fullName?: string };
  if (targetData.role === 'admin') {
    throw new HttpsError('failed-precondition', 'Administrator accounts cannot be blocked here.');
  }

  await getAuth().updateUser(targetUid, { disabled: blocked });
  if (blocked) {
    await getAuth().revokeRefreshTokens(targetUid);
  }

  const nextStatus = blocked ? 'suspended' : 'active';
  await targetRef.update({
    status: nextStatus,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await db.collection('auditLogs').add({
    actorUid: caller.uid,
    actorEmail: request.auth.token.email || 'admin',
    action: blocked ? 'block_user' : 'unblock_user',
    entityType: 'users',
    entityId: targetUid,
    summary: `${blocked ? 'Blocked' : 'Unblocked'} user ${targetData.fullName || targetUid} (${targetData.email || ''}).`,
    createdAt: FieldValue.serverTimestamp(),
  });

  return { ok: true, targetUid, status: nextStatus, authDisabled: blocked };
});

/**
 * 9. onSellerOrderCancelledRestoreStock (2nd Gen Firestore Trigger)
 * Atomically restores reserved product inventory when a sellerOrder transitions
 * to 'Cancelled', and cancels any open deliveryRequest for that sellerOrder.
 */
export const onSellerOrderCancelledRestoreStock = onDocumentUpdated(
  {
    region: REGION,
    database: DATABASE_ID,
    document: 'sellerOrders/{sellerOrderId}',
  },
  async (event) => {
    const before = event.data?.before.data() as Record<string, unknown> | undefined;
    const after = event.data?.after.data() as Record<string, unknown> | undefined;
    if (!before || !after) return;

    if (before.status === 'Cancelled' || after.status !== 'Cancelled') {
      return;
    }

    const sellerOrderId = event.params.sellerOrderId;
    const items = Array.isArray(after.items)
      ? (after.items as Array<{ productId?: string; quantity?: number }>)
      : [];

    if (items.length > 0) {
      await db.runTransaction(async (tx) => {
        for (const item of items) {
          const productId = String(item.productId || '');
          const qty = Math.max(0, Math.floor(Number(item.quantity || 0)));
          if (!productId || qty <= 0) continue;

          const prodRef = db.collection('products').doc(productId);
          const prodSnap = await tx.get(prodRef);
          if (!prodSnap.exists) continue;
          const currentStock = Number(prodSnap.data()?.stock || 0);
          tx.update(prodRef, {
            stock: currentStock + qty,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      });
    }

    // Cancel any open/unpicked delivery request for this sellerOrder
    const reqSnap = await db
      .collection('deliveryRequests')
      .where('sellerOrderId', '==', sellerOrderId)
      .get();

    const batch = db.batch();
    let changed = false;
    for (const d of reqSnap.docs) {
      const reqStatus = String(d.data()?.status || '');
      if (reqStatus === 'pending' || reqStatus === 'accepted') {
        batch.update(d.ref, {
          status: 'cancelled',
          updatedAt: FieldValue.serverTimestamp(),
        });
        changed = true;
      }
    }
    if (changed) {
      await batch.commit();
    }
    logger.info('seller_order_cancelled_stock_restored', { sellerOrderId, itemCount: items.length });
  }
);

/**
 * 10. adminDeleteUserAccount (2nd Gen Callable — Admin Only)
 * Permanently deletes an eligible Customer, Farmer, or Delivery Partner account
 * using the Firebase Admin SDK against the exact named Firestore database.
 * - Verifies caller admin role and protects self & admin accounts.
 * - Blocks farmer deletion if unresolved orders, payouts, or active deliveries exist.
 * - Blocks delivery partner deletion if active assigned deliveries exist.
 * - Retry-safe: archives farmer products, disables store, removes carts/wishlists/
 *   addresses/notifications/fcmTokens/user profile, revokes tokens, deletes Auth user,
 *   preserves all order/payment/invoice/payout records, and writes an auditLog entry.
 */
const AdminDeleteUserSchema = z.object({
  targetUid: z.string().min(4).max(128),
  reason: z.string().trim().min(3).max(400),
});

async function deleteDocsInBatches(docs: QueryDocumentSnapshot[]): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < docs.length; i += 400) {
    const slice = docs.slice(i, i + 400);
    const batch = db.batch();
    for (const d of slice) {
      batch.delete(d.ref);
    }
    await batch.commit();
    deleted += slice.length;
  }
  return deleted;
}

export const adminDeleteUserAccount = onCall(callableOptions, async (request) => {
  assertAppCheckIfEnabled(request);
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in as an administrator.');
  }

  const parsed = AdminDeleteUserSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'A valid targetUid and deletion reason (3–400 chars) are required.');
  }

  const { targetUid, reason } = parsed.data;
  try {
    const caller = await verifyCallerRole(request.auth.uid);
    if (!caller.isAdmin) {
      throw new HttpsError('permission-denied', 'Administrator privileges are required to delete accounts.');
    }

    if (targetUid === caller.uid) {
      throw new HttpsError('failed-precondition', 'Administrators cannot delete their own account.');
    }

    const [targetAdminSnap, targetUserSnap, targetFarmerSnap, targetPartnerSnap] = await Promise.all([
      db.collection('admins').doc(targetUid).get(),
      db.collection('users').doc(targetUid).get(),
      db.collection('farmerProfiles').doc(targetUid).get(),
      db.collection('deliveryPartners').doc(targetUid).get(),
    ]);

    const userData = targetUserSnap.exists
      ? (targetUserSnap.data() as { role?: string; email?: string; fullName?: string; status?: string })
      : null;

    if (targetAdminSnap.exists || userData?.role === 'admin') {
      throw new HttpsError('failed-precondition', 'Administrator accounts are protected and cannot be deleted.');
    }

    const targetRole = String(
      userData?.role || (targetFarmerSnap.exists ? 'farmer' : targetPartnerSnap.exists ? 'delivery' : 'customer')
    );
    const targetEmail = String(userData?.email || '');
    const targetName = String(userData?.fullName || targetUid);

    // Farmer safety checks: block deletion when unresolved obligations exist
    if (targetRole === 'farmer' || targetFarmerSnap.exists) {
      const [sellerOrdersSnap, payoutsSnap, farmerDelivSnap] = await Promise.all([
        db.collection('sellerOrders').where('sellerId', '==', targetUid).get(),
        db.collection('payouts').where('sellerId', '==', targetUid).get(),
        db.collection('deliveryRequests').where('sellerId', '==', targetUid).get(),
      ]);

      const unresolvedOrders = sellerOrdersSnap.docs.filter((d) => {
        const st = String(d.data()?.status || '');
        return st !== 'Delivered' && st !== 'Cancelled' && st !== 'Refunded';
      });
      const unresolvedPayouts = payoutsSnap.docs.filter((d) => {
        const st = String(d.data()?.status || '');
        return st === 'pending' || st === 'processing';
      });
      const openDeliveries = farmerDelivSnap.docs.filter((d) => {
        const st = String(d.data()?.status || '');
        return st !== 'delivered' && st !== 'cancelled';
      });

      if (unresolvedOrders.length > 0 || unresolvedPayouts.length > 0 || openDeliveries.length > 0) {
        throw new HttpsError(
          'failed-precondition',
          `Cannot delete farmer while obligations remain: ${unresolvedOrders.length} unresolved order(s), ${unresolvedPayouts.length} pending payout(s), ${openDeliveries.length} active delivery request(s). Resolve or cancel them first.`
        );
      }
    }

    // Delivery partner safety check: block deletion while assigned to active deliveries
    if (targetRole === 'delivery' || targetPartnerSnap.exists) {
      const assignedSnap = await db
        .collection('deliveryRequests')
        .where('assignedPartnerId', '==', targetUid)
        .get();
      const activeAssigned = assignedSnap.docs.filter((d) => {
        const st = String(d.data()?.status || '');
        return st !== 'delivered' && st !== 'cancelled';
      });
      if (activeAssigned.length > 0) {
        throw new HttpsError(
          'failed-precondition',
          `Cannot delete delivery partner while ${activeAssigned.length} active delivery assignment(s) remain open.`
        );
      }
    }

    // 1. Revoke tokens and delete user from Firebase Authentication FIRST (retry-safe)
    // Guarantees a transient Auth error never leaves an orphaned Auth email without a Firestore profile.
    let deletedFromAuth = false;
    try {
      await getAuth().revokeRefreshTokens(targetUid);
      await getAuth().deleteUser(targetUid);
      deletedFromAuth = true;
    } catch (err) {
      const code = (err as { code?: string } | null)?.code || '';
      if (code === 'auth/user-not-found') {
        deletedFromAuth = true;
      } else {
        logger.error('admin_delete_user_auth_failed', {
          projectId: process.env.GCLOUD_PROJECT || 'tangential-yew-pdrm3',
          databaseId: DATABASE_ID,
          callerUid: caller.uid,
          targetUid,
          code,
        });
        throw new HttpsError(
          'internal',
          'Firebase Authentication deletion failed before removing Firestore records. No account data was deleted; retry deletion.'
        );
      }
    }

    // 2. Archive all farmer products and disable store so items leave marketplace immediately
    let archivedProducts = 0;
    if (targetRole === 'farmer' || targetFarmerSnap.exists) {
      const prodSnap = await db.collection('products').where('sellerId', '==', targetUid).get();
      for (let i = 0; i < prodSnap.docs.length; i += 400) {
        const slice = prodSnap.docs.slice(i, i + 400);
        const batch = db.batch();
        for (const d of slice) {
          batch.update(d.ref, {
            status: 'archived',
            stock: 0,
            deliveryAvailable: false,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        await batch.commit();
        archivedProducts += slice.length;
      }

      const storeRef = db.collection('stores').doc(targetUid);
      const storeSnap = await storeRef.get();
      if (storeSnap.exists) {
        await storeRef.update({
          approved: false,
          productCount: 0,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      if (targetFarmerSnap.exists) {
        await targetFarmerSnap.ref.delete();
      }
    }

    // 3. Remove delivery partner profile & obsolete push notification tokens
    if (targetPartnerSnap.exists) {
      await targetPartnerSnap.ref.delete();
    }

    // 4. Remove carts, wishlists, saved addresses, and notifications (preserves orders/payments/invoices)
    const [addressesSnap, notificationsSnap] = await Promise.all([
      db.collection('addresses').where('userId', '==', targetUid).get(),
      db.collection('notifications').where('userId', '==', targetUid).get(),
    ]);

    await Promise.all([
      db.collection('carts').doc(targetUid).delete().catch(() => undefined),
      db.collection('wishlists').doc(targetUid).delete().catch(() => undefined),
      deleteDocsInBatches(addressesSnap.docs),
      deleteDocsInBatches(notificationsSnap.docs),
    ]);

    // 5. Delete the Firestore user profile document
    if (targetUserSnap.exists) {
      await targetUserSnap.ref.delete();
    }

    // 6. Write immutable audit log entry
    await db.collection('auditLogs').add({
      actorUid: caller.uid,
      actorEmail: request.auth.token.email || 'admin',
      action: 'delete_user',
      entityType: 'users',
      entityId: targetUid,
      summary: `Permanently deleted ${targetRole} account "${targetName}" (${targetEmail || targetUid}). Reason: ${reason}. Archived products: ${archivedProducts}. Orders & financial records preserved.`,
      createdAt: FieldValue.serverTimestamp(),
    });

    return {
      ok: true,
      targetUid,
      role: targetRole,
      archivedProducts,
      deletedFromAuth,
      deletedFromFirestore: true,
    };
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    const code = (err as { code?: string } | null)?.code || '';
    logger.error('admin_delete_user_unexpected_error', {
      projectId: process.env.GCLOUD_PROJECT || 'tangential-yew-pdrm3',
      databaseId: DATABASE_ID,
      callerUid: request.auth?.uid,
      targetUid,
      code,
      message: err instanceof Error ? err.message.slice(0, 200) : 'unknown',
    });
    throw new HttpsError(
      'internal',
      'Account deletion encountered a backend error. No success was recorded; check Cloud Functions logs.'
    );
  }
});

