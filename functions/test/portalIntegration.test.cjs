// Integration test against Firestore EMULATOR ONLY; no live project reads or writes.
const assert = require('node:assert/strict');
const test = require('node:test');
if (!process.env.FIRESTORE_EMULATOR_HOST || process.env.GCLOUD_PROJECT !== 'demo-agrimart') {
  throw new Error('Use the local Firestore emulator with GCLOUD_PROJECT=demo-agrimart.');
}
const f = require('../lib/index');
const { db, deliveryPortalDb } = require('../lib/firebase');
const uid = 'test_partner1';
const rival = 'test_partner2';
const prefix = `stage_${Date.now()}`;
const auth = id => ({ uid: id, token: { email: `${id}@example.test`, email_verified: true } });
const call = (fn, id, data = {}) => fn.run({ auth: auth(id), data });
const source = 'delivery_portal';

async function seedPartner(id, district) {
  const zone = `${prefix}_${district}`;
  await deliveryPortalDb.collection('deliveryZones').doc(zone).set({ district, active: true });
  await deliveryPortalDb.collection('users').doc(id).set({ role: 'delivery_partner', active: true });
  await deliveryPortalDb.collection('deliveryPartners').doc(id).set({
    email: `${id}@example.test`, displayName: id, phone: '9000000000', active: true,
    zoneId: zone, availability: 'available',
  });
}
async function seedOrder(suffix, district = 'Chennai', status = 'Confirmed') {
  const orderId = `${prefix}_order_${suffix}`;
  const sellerId = `${prefix}_seller_${suffix}`;
  const customerId = 'test_customer';
  const sellerOrderId = `${prefix}_split_${suffix}`;
  const requestId = `${prefix}_request_${suffix}`;
  const shippingAddress = { fullName: 'Test customer', phone: '9000000001', line1: 'Test street', district };
  await db.collection('orders').doc(orderId).set({
    customerId, orderNumber: 'AM-TEST', orderStatus: status, paymentMethod: 'cod', paymentStatus: 'pending',
    shippingAddress, sellerOrderIds: [sellerOrderId], deliveryStatus: 'pending',
  });
  await db.collection('sellerOrders').doc(sellerOrderId).set({
    customerId, sellerId, mainOrderId: orderId, sellerOrderNumber: 'AM-TEST-SPLIT', storeName: 'Test farm',
    status, items: [{ name: 'Test tomato', quantity: 2, unit: 'kg' }],
  });
  await db.collection('deliveryRequests').doc(requestId).set({
    orderId, sellerOrderId, customerId, sellerId, storeName: 'Test farm', sellerOrderNumber: 'AM-TEST-SPLIT',
    pickupAddress: { line1: 'Test farm address', district }, deliveryAddress: shippingAddress,
    paymentStatus: 'pending', paymentMethod: 'cod', assignedPartnerId: null, status: 'pending', rejectedBy: [], deliveryFee: 15,
  });
  return { orderId, sellerOrderId, requestId };
}

test('separate delivery database role -> offer -> atomic acceptance -> customer tracking', async () => {
  await Promise.all([seedPartner(uid, 'Chennai'), seedPartner(rival, 'Chennai'), seedPartner('test_otherzone', 'Madurai')]);
  const order = await seedOrder('happy');
  const cancelled = await seedOrder('cancelled', 'Chennai', 'Cancelled');
  const other = await seedOrder('otherzone', 'Madurai');
  const list = await call(f.listPortalDeliveryRequests, uid);
  assert(list.requests.some(r => r.requestId === order.requestId));
  assert(!list.requests.some(r => r.requestId === other.requestId || r.requestId === cancelled.requestId));
  assert.equal(list.requests.find(r => r.requestId === order.requestId).dropoffAddress, undefined);
  await assert.rejects(f.listPortalDeliveryRequests.run({ data: {} }), e => e.code === 'unauthenticated');
  await assert.rejects(call(f.listPortalDeliveryRequests, 'unapproved'), e => e.code === 'permission-denied');
  await assert.rejects(call(f.acceptDeliveryRequest, 'test_otherzone', { requestId: order.requestId, source }), e => e.code === 'permission-denied');
  const contenders = await Promise.allSettled([uid, rival].map(id => call(f.acceptDeliveryRequest, id, { requestId: order.requestId, source })));
  assert.equal(contenders.filter(r => r.status === 'fulfilled').length, 1);
  const winner = contenders[0].status === 'fulfilled' ? uid : rival;
  const loser = winner === uid ? rival : uid;
  const assigned = await call(f.listPortalDeliveryRequests, winner);
  assert.equal(assigned.requests.find(r => r.requestId === order.requestId).dropoffName, 'Test customer');
  await assert.rejects(call(f.updateDeliveryStatus, loser, { requestId: order.requestId, nextStatus: 'pickup_confirmed', source }), e => e.code === 'permission-denied');
  await assert.rejects(call(f.updateDeliveryStatus, winner, { requestId: order.requestId, nextStatus: 'delivered', source }), e => e.code === 'failed-precondition');
  for (const nextStatus of ['pickup_confirmed', 'picked_up', 'out_for_delivery', 'delivered']) {
    await call(f.updateDeliveryStatus, winner, { requestId: order.requestId, nextStatus, source });
    const req = (await db.collection('deliveryRequests').doc(order.requestId).get()).data();
    assert.equal(req.status, nextStatus);
  }
  const parent = (await db.collection('orders').doc(order.orderId).get()).data();
  assert.equal(parent.orderStatus, 'Delivered');
  assert.equal(parent.deliveryStatus, 'delivered');
  const timeline = await db.collection('trackingEvents').where('requestId', '==', order.requestId).get();
  assert.equal(timeline.docs.length, 5); // acceptance + 4 delivery milestones
  const history = await call(f.listPortalDeliveryRequests, winner);
  assert.equal(history.requests.find(r => r.requestId === order.requestId).dropoffAddress, undefined);
});

test('order trigger creates a delivery request in AgriMart, then portal sees it; repeat is idempotent', async () => {
  const order = await seedOrder('trigger');
  await db.collection('deliveryRequests').doc(order.requestId).delete();
  const seller = db.collection('sellerOrders').doc(order.sellerOrderId);
  // The actual trigger reads these fields from the checkout's seller record.
  await seller.update({ subtotal: 100, trackingCode: 'TRK-TEST' });
  await db.collection('stores').doc(`${prefix}_seller_trigger`).set({ district: 'Chennai', state: 'Tamil Nadu', village: 'Test village' });
  const ref = db.collection('orders').doc(order.orderId);
  const snap = await ref.get();
  const invokeTrigger = async () => f.onOrderPaidCreateDeliveryRequest.run({
    params: { orderId: order.orderId },
    data: { after: await ref.get() }
  });
  assert(snap.exists);
  await invokeTrigger();
  await invokeTrigger();
  const requests = await db.collection('deliveryRequests').where('sellerOrderId', '==', order.sellerOrderId).get();
  assert.equal(requests.size, 1);
  const result = await call(f.listPortalDeliveryRequests, uid);
  assert(result.requests.some(r => r.requestId === requests.docs[0].id));
  await call(f.rejectDeliveryRequest, uid, { requestId: requests.docs[0].id, source });
  const declined = await call(f.listPortalDeliveryRequests, uid);
  assert(!declined.requests.some(r => r.requestId === requests.docs[0].id));
  const other = await call(f.listPortalDeliveryRequests, rival);
  assert(other.requests.some(r => r.requestId === requests.docs[0].id));
  await call(f.setPortalAvailability, rival, { available: false });
  const offline = await call(f.listPortalDeliveryRequests, rival);
  assert.equal(offline.available, false);
  assert(!offline.requests.some(r => r.status === 'pending'));
  await call(f.setPortalAvailability, rival, { available: true });
});
