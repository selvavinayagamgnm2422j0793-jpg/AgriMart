/** Pure validation shared by the separate delivery portal callables. */
export type PortalRecord = Record<string, unknown>;

const asRecord = (v: unknown): PortalRecord =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as PortalRecord : {};
const text = (v: unknown, max = 200): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

export function normalizeDistrict(value: unknown): string {
  return text(value, 80).toLocaleLowerCase('en-IN').replace(/\s+/g, ' ');
}
export function coversDistrict(req: PortalRecord, district: string): boolean {
  const pickup = asRecord(req.pickupAddress);
  return !!district && normalizeDistrict(pickup.district) === normalizeDistrict(district);
}
export function eligibleOrder(order: PortalRecord, request: PortalRecord, seller: PortalRecord): boolean {
  if (['Cancelled', 'Refunded', 'Delivered', 'Return Requested'].includes(String(order.orderStatus))) return false;
  if (['Cancelled', 'Refunded', 'Delivered', 'Return Requested'].includes(String(seller.status))) return false;
  if (order.customerId !== request.customerId || seller.customerId !== request.customerId ||
      seller.sellerId !== request.sellerId || seller.mainOrderId !== request.orderId) return false;
  if (order.paymentMethod !== request.paymentMethod || order.paymentStatus !== request.paymentStatus) return false;
  return (order.paymentMethod === 'cod' && ['pending', 'paid'].includes(String(order.paymentStatus))) ||
      (order.paymentMethod === 'razorpay' && order.paymentStatus === 'paid' &&
       typeof order.razorpayPaymentId === 'string' && order.razorpayPaymentId.length > 0);
}

export function portalCard(id: string, req: PortalRecord, assigned: boolean, seller: PortalRecord = {}, order: PortalRecord = {}) {
  const pickup = asRecord(req.pickupAddress);
  const drop = asRecord(order.shippingAddress);
  const itemList = Array.isArray(seller.items) ? seller.items : [];
  // Never return the customer name, full address, phone, IDs or product details to unassigned partners.
  const basic = {
    requestId: id, orderNumber: text(seller.sellerOrderNumber ?? req.sellerOrderNumber, 50),
    status: text(req.status, 40), storeName: text(seller.storeName ?? req.storeName, 120),
    pickupDistrict: text(pickup.district, 80), dropoffDistrict: text(drop.district, 80),
    paymentMethod: text(order.paymentMethod, 20),
    itemCount: itemList.reduce((n, item) => n + Math.max(0, Number(asRecord(item).quantity) || 0), 0),
  };
  if (!assigned) return basic;
  return {
    ...basic,
    pickupAddress: [text(pickup.line1), text(pickup.district), text(pickup.state)].filter(Boolean).join(', '),
    dropoffName: text(drop.fullName, 120),
    dropoffAddress: [drop.line1, drop.line2, drop.city, drop.district, drop.state, drop.pinCode]
      .map(v => text(v)).filter(Boolean).join(', '),
    dropoffPhone: text(drop.phone, 24),
    items: itemList.slice(0, 40).map(item => ({
      name: text(asRecord(item).name, 120),
      quantity: Math.max(0, Number(asRecord(item).quantity) || 0),
      unit: text(asRecord(item).unit, 24),
    })),
  };
}

/** Parent tracking must not show Delivered before all split seller orders are delivered. */
export function aggregateDeliveryStatus(statuses: string[]): string {
  if (statuses.length === 0) return 'pending';
  if (statuses.every(s => s === 'Delivered')) return 'delivered';
  const active = statuses.filter(s => s !== 'Cancelled' && s !== 'Refunded');
  if (!active.length) return 'cancelled';
  if (active.some(s => ['Pending Payment', 'Confirmed', 'Processing'].includes(s))) return 'accepted';
  if (active.some(s => s === 'Ready for Pickup')) return 'pickup_confirmed';
  if (active.some(s => ['Picked Up', 'In Transit'].includes(s))) return 'picked_up';
  return 'out_for_delivery';
}
