const assert = require('node:assert/strict');
const test = require('node:test');
const { coversDistrict, eligibleOrder, portalCard, aggregateDeliveryStatus } = require('../lib/portalPolicy');

const order = { customerId: 'c1', orderStatus: 'Confirmed', paymentMethod: 'cod', paymentStatus: 'pending',
  shippingAddress: { fullName: 'Test customer', phone: '9999999999', line1: 'Private street', district: 'Chennai' } };
const seller = { customerId: 'c1', sellerId: 'f1', mainOrderId: 'order1', status: 'Confirmed',
  sellerOrderNumber: 'AM-1234', storeName: 'Test farm', items: [{ name: 'Tomato', quantity: 2, unit: 'kg' }] };
const request = { orderId: 'order1', customerId: 'c1', sellerId: 'f1', paymentMethod: 'cod', paymentStatus: 'pending',
  pickupAddress: { district: 'Chennai', line1: 'Farm road' }, status: 'pending' };

test('COD eligible only with matching parent and seller order', () => {
  assert.equal(eligibleOrder(order, request, seller), true);
  assert.equal(eligibleOrder(order, {...request, customerId: 'other'}, seller), false);
  assert.equal(eligibleOrder(order, request, {...seller, mainOrderId: 'other'}), false);
});
test('cancelled, refunded, or unpaid online orders cannot be assigned', () => {
  assert.equal(eligibleOrder({...order, orderStatus: 'Cancelled'}, request, seller), false);
  assert.equal(eligibleOrder(order, request, {...seller, status: 'Refunded'}), false);
  assert.equal(eligibleOrder({...order, paymentMethod: 'razorpay'}, {...request, paymentMethod: 'razorpay'}, seller), false);
});
test('recorded online payment requires matching status and payment reference', () => {
  const online = {...order, paymentMethod: 'razorpay', paymentStatus: 'paid'};
  const onlineRequest = {...request, paymentMethod: 'razorpay', paymentStatus: 'paid'};
  assert.equal(eligibleOrder(online, onlineRequest, seller), false);
  assert.equal(eligibleOrder({...online, razorpayPaymentId: 'pay_recorded'}, onlineRequest, seller), true);
});
test('pickup district must match authorized partner zone', () => {
  assert.equal(coversDistrict(request, ' chennai '), true);
  assert.equal(coversDistrict(request, 'Madurai'), false);
  assert.equal(coversDistrict(request, ''), false);
});
test('unassigned offers contain no personal details; assigned card contains delivery details', () => {
  const offer = portalCard('test_req', request, false, seller, order);
  assert.equal(offer.dropoffAddress, undefined);
  assert.equal(offer.dropoffPhone, undefined);
  assert.equal(offer.dropoffName, undefined);
  assert.equal(offer.items, undefined);
  assert.equal(offer.itemCount, 2);
  assert.equal(portalCard('test_req', request, true, seller, order).dropoffAddress, 'Private street, Chennai');
});
test('multiple sellers cannot mark the whole order delivered early', () => {
  assert.equal(aggregateDeliveryStatus(['Delivered', 'Confirmed']), 'accepted');
  assert.equal(aggregateDeliveryStatus(['Delivered', 'Out for Delivery']), 'out_for_delivery');
  assert.equal(aggregateDeliveryStatus(['Delivered', 'Delivered']), 'delivered');
});
