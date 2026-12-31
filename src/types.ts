import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'customer' | 'farmer' | 'delivery' | 'admin';

export type VerificationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type ProductStatus = 'active' | 'draft' | 'inactive' | 'archived';

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export type OrderStatus =
  | 'Pending Payment'
  | 'Confirmed'
  | 'Processing'
  | 'Ready for Pickup'
  | 'Picked Up'
  | 'In Transit'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Return Requested'
  | 'Refunded';

export const ALL_ORDER_STATUSES: OrderStatus[] = [
  'Pending Payment',
  'Confirmed',
  'Processing',
  'Ready for Pickup',
  'Picked Up',
  'In Transit',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
  'Return Requested',
  'Refunded',
];

export const ADMIN_BOOTSTRAP_EMAIL = 'selvavinayagam603@gmail.com';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  role: UserRole;
  status: 'active' | 'suspended';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FarmerProfile {
  userId: string;
  fullName: string;
  email: string;
  mobile: string;
  farmName: string;
  farmAddress: string;
  state: string;
  district: string;
  village: string;
  pinCode: string;
  farmType: string;
  documentName?: string;
  documentUrl?: string;
  verificationStatus: VerificationStatus;
  adminNote?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Store {
  id: string;
  sellerId: string;
  storeName: string;
  ownerName: string;
  description?: string;
  state: string;
  district: string;
  village?: string;
  farmType: string;
  approved: boolean;
  rating: number;
  productCount: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  imageUrl?: string;
  subcategories?: string[];
  active: boolean;
  sortOrder: number;
}

export type FarmingMethod = 'Organic' | 'Natural' | 'Conventional';

export function computeDiscountPercent(price: number, marketPrice?: number): number {
  if (!marketPrice || !Number.isFinite(marketPrice) || !Number.isFinite(price)) return 0;
  if (marketPrice <= price || price <= 0) return 0;
  return Math.min(100, Math.round(((marketPrice - price) / marketPrice) * 100));
}

export interface ProductImageAsset {
  secure_url: string;
  public_id: string;
}

export interface Product {
  id: string;
  sellerId: string;
  storeId: string;
  storeName: string;
  farmerName?: string;
  name: string;
  description: string;
  categoryId: string;
  categoryName: string;
  images: string[];
  imageAssets?: ProductImageAsset[];
  price: number;
  mrp?: number;
  discountPercent?: number;
  unit: string;
  stock: number;
  minOrderQty: number;
  maxOrderQty: number;
  harvestDate?: string;
  expiryDate?: string;
  farmingMethod?: FarmingMethod;
  organic: boolean;
  state: string;
  district: string;
  village?: string;
  pickupAddress?: string;
  deliveryAvailable: boolean;
  status: ProductStatus;
  rating: number;
  reviewCount: number;
  soldCount: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CartItem {
  productId: string;
  sellerId: string;
  storeId: string;
  storeName: string;
  name: string;
  price: number;
  unit: string;
  image: string;
  quantity: number;
  maxQty: number;
  state: string;
  district: string;
}

export interface Address {
  id: string;
  userId: string;
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  state: string;
  district: string;
  city: string;
  pinCode: string;
  isDefault: boolean;
  createdAt?: Timestamp | null;
}

export interface ShippingAddressSnapshot {
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  state: string;
  district: string;
  city: string;
  pinCode: string;
}

export interface OrderItemSnapshot {
  productId: string;
  name: string;
  price: number;
  unit: string;
  quantity: number;
  image: string;
  lineTotal: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  shippingAddress: ShippingAddressSnapshot;
  subtotal: number;
  shippingFee: number;
  tax: number;
  discount: number;
  total: number;
  couponCode?: string;
  paymentMethod: 'razorpay' | 'cod';
  paymentStatus: PaymentStatus;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  orderStatus: OrderStatus;
  deliveryStatus?: DeliveryRequestStatus;
  assignedPartnerId?: string;
  assignedPartnerName?: string;
  assignedPartnerPhone?: string;
  estimatedDeliveryDate?: string;
  integrationStatus?: 'pending' | 'synced' | 'sync_failed' | 'not_required';
  integrationRequestId?: string;
  integrationSyncedAt?: Timestamp | null;
  integrationLastError?: string;
  sellerOrderIds: string[];
  itemCount: number;
  cancellationReason?: string;
  refundStatus?: 'none' | 'initiated' | 'pending' | 'refunded' | 'failed';
  refundId?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SellerOrder {
  id: string;
  mainOrderId: string;
  sellerOrderNumber: string;
  customerId: string;
  customerName: string;
  sellerId: string;
  storeName: string;
  items: OrderItemSnapshot[];
  subtotal: number;
  commissionRate: number;
  commissionAmount: number;
  netFarmerAmount: number;
  status: OrderStatus;
  deliveryPartnerId?: string;
  deliveryPartnerName?: string;
  deliveryPartnerPhone?: string;
  trackingCode?: string;
  shippingAddress: ShippingAddressSnapshot;
  cancellationReason?: string;
  returnReason?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  customerId: string;
  provider: string;
  providerOrderId?: string;
  providerPaymentId?: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  verifiedOnServer: boolean;
  createdAt?: Timestamp | null;
}

export interface CommissionRecord {
  id: string;
  mainOrderId: string;
  sellerOrderId: string;
  sellerId: string;
  grossAmount: number;
  ratePercent: number;
  commissionAmount: number;
  gatewayFee: number;
  netSettlement: number;
  status: 'accrued' | 'settled' | 'refunded';
  createdAt?: Timestamp | null;
}

export interface PayoutRecord {
  id: string;
  sellerId: string;
  storeName: string;
  amount: number;
  period: string;
  method: string;
  referenceId?: string;
  status: 'pending' | 'initiated' | 'paid' | 'failed';
  note?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ShipmentEvent {
  status: string;
  note: string;
  timestamp: string;
}

export interface ShipmentRecord {
  id: string;
  sellerOrderId: string;
  mainOrderId: string;
  sellerId: string;
  storeName: string;
  customerId: string;
  deliveryPartnerId?: string;
  deliveryPartnerName?: string;
  pickupLocation: string;
  deliveryAddress: ShippingAddressSnapshot;
  status: OrderStatus;
  trackingCode: string;
  history: ShipmentEvent[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DeliveryPartner {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  email?: string;
  vehicleType: string;
  vehicleNumber?: string;
  licenseNumber?: string;
  state: string;
  district: string;
  verificationStatus: VerificationStatus;
  isAvailable?: boolean;
  fcmTokens?: string[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type DeliveryRequestStatus =
  | 'pending'
  | 'accepted'
  | 'pickup_confirmed'
  | 'picked_up'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type TrackingEventStatus =
  | 'order_placed'
  | 'payment_confirmed'
  | 'accepted'
  | 'pickup_confirmed'
  | 'picked_up'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export interface GeoLocationSnapshot {
  lat: number;
  lng: number;
  updatedAt?: string;
}

export interface DeliveryPickupAddress {
  storeName: string;
  district: string;
  state: string;
  line1?: string;
}

export interface DeliveryRequest {
  id: string;
  orderId: string;
  orderNumber: string;
  sellerOrderId: string;
  sellerOrderNumber: string;
  customerId: string;
  customerName: string;
  sellerId: string;
  storeName: string;
  pickupAddress: DeliveryPickupAddress;
  deliveryAddress: ShippingAddressSnapshot;
  items: OrderItemSnapshot[];
  orderTotal: number;
  deliveryFee: number;
  distanceKm?: number | null;
  paymentMethod: 'razorpay' | 'cod';
  paymentStatus: 'pending' | 'paid';
  assignedPartnerId: string | null;
  assignedPartnerName?: string | null;
  assignedPartnerPhone?: string | null;
  rejectedBy: string[];
  status: DeliveryRequestStatus;
  liveLocation?: GeoLocationSnapshot | null;
  estimatedDeliveryDate?: string;
  trackingCode: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DeliveryAssignment {
  id: string;
  requestId: string;
  orderId: string;
  sellerOrderId: string;
  partnerId: string;
  partnerName: string;
  partnerPhone: string;
  customerId: string;
  sellerId: string;
  storeName: string;
  deliveryFee: number;
  status: Exclude<DeliveryRequestStatus, 'pending'>;
  acceptedAt?: Timestamp | null;
  completedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type DeliveryConfirmationStatus = 'awaiting_customer' | 'confirmed';

export interface DeliveryConfirmation {
  requestId: string;
  orderId: string;
  customerId: string;
  partnerId: string;
  status: DeliveryConfirmationStatus;
  requestedAt?: Timestamp | null;
  confirmedAt?: Timestamp | null;
}

export interface TrackingEvent {
  id: string;
  orderId: string;
  sellerOrderId: string;
  requestId: string;
  customerId: string;
  sellerId: string;
  assignedPartnerId?: string | null;
  status: TrackingEventStatus;
  note: string;
  updatedBy: string;
  location?: GeoLocationSnapshot | null;
  timestamp?: Timestamp | null;
}

export interface Review {
  id: string;
  productId: string;
  customerId: string;
  customerName: string;
  orderId?: string;
  sellerOrderId?: string;
  rating: number;
  comment: string;
  images?: string[];
  verifiedPurchase: boolean;
  createdAt?: Timestamp | null;
}

export interface FarmerMessage {
  id: string;
  threadId: string;
  customerId: string;
  customerName: string;
  farmerId: string;
  farmerName: string;
  productId?: string;
  productName?: string;
  orderId?: string;
  senderId: string;
  senderRole: 'customer' | 'farmer';
  text: string;
  readByCustomer: boolean;
  readByFarmer: boolean;
  createdAt?: Timestamp | null;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrder: number;
  maxDiscount: number;
  active: boolean;
  description?: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  orderId?: string;
  deliveryRequestId?: string;
  pickupLocation?: string;
  deliveryLocation?: string;
  deliveryFee?: number | null;
  distanceKm?: number | null;
  actionRequired?: boolean;
  status?: 'unread' | 'read' | 'accepted' | 'rejected';
  createdAt?: Timestamp | null;
}

export interface SupportTicket {
  id: string;
  ticketCode?: string;
  category?: 'farmer' | 'order' | 'payment' | 'delivery' | 'general';
  orderId?: string;
  userId: string;
  userName: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  adminReply?: string;
  routedTo?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MarketplaceSettings {
  commissionRatePercent: number;
  codEnabled: boolean;
  freeShippingThreshold: number;
  defaultShippingFee: number;
  taxRatePercent: number;
  heroTitle?: string;
  heroSubtitle?: string;
  promoBanner?: string;
  supportEmail?: string;
  supportPhone?: string;
  updatedAt?: Timestamp | null;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: Timestamp | null;
}

export type AppRoute =
  | { page: 'home' }
  | { page: 'catalog'; categoryId?: string; query?: string; organicOnly?: boolean; sort?: string; state?: string }
  | { page: 'product'; productId: string }
  | { page: 'store'; storeId: string }
  | { page: 'checkout' }
  | { page: 'login'; redirectNotice?: string }
  | { page: 'register'; roleType?: 'customer' | 'farmer'; redirectToDelivery?: boolean }
  | { page: 'customer'; tab?: string }
  | { page: 'farmer'; tab?: string }
  | { page: 'delivery'; tab?: string }
  | { page: 'admin'; tab?: string };

export function getDashboardPathForRole(role: UserRole): string {
  switch (role) {
    case 'admin':
      return '/admin/dashboard';
    case 'farmer':
      return '/farmer/dashboard';
    case 'delivery':
      return '/delivery/dashboard';
    default:
      return '/customer/dashboard';
  }
}

export function getDashboardRouteForRole(role: UserRole): AppRoute {
  switch (role) {
    case 'admin':
      return { page: 'admin' };
    case 'farmer':
      return { page: 'farmer' };
    case 'delivery':
      return { page: 'delivery' };
    default:
      return { page: 'customer' };
  }
}

export function routeToPath(route: AppRoute): string {
  switch (route.page) {
    case 'home':
      return '/';
    case 'catalog': {
      const params = new URLSearchParams();
      if (route.categoryId) params.set('category', route.categoryId);
      if (route.query) params.set('q', route.query);
      if (route.state) params.set('state', route.state);
      if (route.organicOnly) params.set('organic', '1');
      if (route.sort) params.set('sort', route.sort);
      const qs = params.toString();
      return qs ? `/catalog?${qs}` : '/catalog';
    }
    case 'product':
      return `/product/${encodeURIComponent(route.productId)}`;
    case 'store':
      return `/store/${encodeURIComponent(route.storeId)}`;
    case 'checkout':
      return '/checkout';
    case 'login':
      return '/login';
    case 'register':
      return route.roleType ? `/register?role=${route.roleType}` : '/register';
    case 'customer':
      return route.tab ? `/customer/dashboard?tab=${encodeURIComponent(route.tab)}` : '/customer/dashboard';
    case 'farmer':
      return route.tab ? `/farmer/dashboard?tab=${encodeURIComponent(route.tab)}` : '/farmer/dashboard';
    case 'delivery':
      return route.tab ? `/delivery/dashboard?tab=${encodeURIComponent(route.tab)}` : '/delivery/dashboard';
    case 'admin':
      return route.tab ? `/admin/dashboard?tab=${encodeURIComponent(route.tab)}` : '/admin/dashboard';
  }
}

export function pathToRoute(pathname: string, search = ''): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);

  if (clean === '/') return { page: 'home' };
  if (clean === '/login') return { page: 'login' };
  if (clean === '/register') {
    const r = (params.get('role') || '').trim().toLowerCase();
    if (r === 'delivery') {
      return {
        page: 'register',
        roleType: 'customer',
        redirectToDelivery: true,
      };
    }
    return {
      page: 'register',
      roleType: r === 'farmer' ? 'farmer' : 'customer',
    };
  }
  if (clean === '/checkout') return { page: 'checkout' };
  if (clean === '/catalog' || clean === '/products') {
    return {
      page: 'catalog',
      categoryId: params.get('category') || undefined,
      query: params.get('q') || undefined,
      state: params.get('state') || undefined,
      organicOnly: params.get('organic') === '1',
      sort: params.get('sort') || undefined,
    };
  }
  if (clean.startsWith('/product/')) {
    return { page: 'product', productId: decodeURIComponent(clean.slice('/product/'.length)) };
  }
  if (clean.startsWith('/store/')) {
    return { page: 'store', storeId: decodeURIComponent(clean.slice('/store/'.length)) };
  }
  if (clean === '/admin/dashboard' || clean.startsWith('/admin')) {
    return { page: 'admin', tab: params.get('tab') || undefined };
  }
  if (clean === '/farmer/dashboard' || clean.startsWith('/farmer')) {
    return { page: 'farmer', tab: params.get('tab') || undefined };
  }
  if (clean === '/delivery/dashboard' || clean.startsWith('/delivery')) {
    return { page: 'delivery', tab: params.get('tab') || undefined };
  }
  if (clean === '/customer/dashboard' || clean.startsWith('/customer')) {
    return { page: 'customer', tab: params.get('tab') || undefined };
  }
  return { page: 'home' };
}
