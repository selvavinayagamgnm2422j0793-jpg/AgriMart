import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import {
  auth,
  db,
  formatFirestoreUserError,
  functions,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  deleteCloudinaryImage,
  uploadImageToCloudinary,
  type CloudinaryUploadPurpose,
} from './cloudinaryService';
import { DEFAULT_CATEGORIES } from '../constants/categories';
import { AGRIMART_IMAGES } from '../constants/assets';
import type {
  Address,
  AuditLog,
  CartItem,
  Category,
  CommissionRecord,
  Coupon,
  DeliveryPartner,
  FarmerProfile,
  MarketplaceSettings,
  NotificationItem,
  Order,
  OrderItemSnapshot,
  OrderStatus,
  PaymentRecord,
  PayoutRecord,
  Product,
  ProductImageAsset,
  Review,
  SellerOrder,
  ShipmentRecord,
  ShippingAddressSnapshot,
  Store,
  SupportTicket,
  UserProfile,
  VerificationStatus,
} from '../types';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

function sanitizeImageAssets(assets?: ProductImageAsset[]): ProductImageAsset[] | undefined {
  if (!assets || assets.length === 0) return undefined;
  const cleaned = assets
    .filter(
      (a): a is ProductImageAsset =>
        Boolean(a) &&
        typeof a.secure_url === 'string' &&
        a.secure_url.startsWith('https://') &&
        a.secure_url.length <= 600 &&
        typeof a.public_id === 'string' &&
        a.public_id.length >= 3 &&
        a.public_id.length <= 260
    )
    .slice(0, 8)
    .map((a) => ({
      secure_url: a.secure_url.trim(),
      public_id: a.public_id.trim(),
    }));
  return cleaned.length > 0 ? cleaned : undefined;
}

export async function uploadFileToStorage(
  folder: 'products' | 'verifications',
  _ownerId: string,
  file: File
): Promise<string> {
  const purpose: CloudinaryUploadPurpose = folder === 'verifications' ? 'verification' : 'product';
  const asset = await uploadImageToCloudinary(file, { purpose });
  return asset.secure_url;
}

export async function uploadProductImageAssetWithProgress(
  file: File,
  onProgress?: (percent: number) => void
): Promise<ProductImageAsset> {
  return uploadImageToCloudinary(file, {
    purpose: 'product',
    onProgress,
  });
}

export async function uploadProductImageWithProgress(
  _ownerId: string,
  file: File,
  onProgress?: (percent: number) => void,
  purpose: CloudinaryUploadPurpose = 'review'
): Promise<string> {
  const asset = await uploadImageToCloudinary(file, {
    purpose,
    onProgress,
  });
  return asset.secure_url;
}

export async function deleteProductImageAsset(publicId: string): Promise<void> {
  await deleteCloudinaryImage(publicId);
}

export async function deleteProductImageByUrl(_url: string): Promise<void> {
  // Legacy Firebase Storage URL cleanup is no longer performed; use deleteProductImageAsset(publicId) for Cloudinary assets.
}

// ------------------------------------------------------------------
// Public Marketplace Reads
// ------------------------------------------------------------------

export async function fetchMarketplaceSettings(): Promise<MarketplaceSettings> {
  const defaults: MarketplaceSettings = {
    commissionRatePercent: 5,
    codEnabled: true,
    freeShippingThreshold: 999,
    defaultShippingFee: 60,
    taxRatePercent: 5,
    heroTitle: 'Fresh harvests, direct from verified Indian farms',
    heroSubtitle:
      'Shop heirloom grains, single-origin spices, raw honey, dairy, and daily vegetables straight from independent growers across India.',
    promoBanner: 'Free farm-to-door delivery on orders above ₹999 · Verified farmers across India',
    supportEmail: 'support@agrimart.in',
    supportPhone: '+91 1800 120 4500',
  };
  try {
    const snap = await getDoc(doc(db, 'settings', 'marketplace'));
    if (!snap.exists()) return defaults;
    return { ...defaults, ...(snap.data() as MarketplaceSettings) };
  } catch {
    return defaults;
  }
}

export async function fetchCategories(): Promise<Category[]> {
  try {
    const q = query(collection(db, 'categories'), orderBy('sortOrder', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }));
  } catch (err) {
    console.warn('Could not load categories:', err instanceof Error ? err.message : err);
    return [];
  }
}

export function subscribeCategories(
  onData: (categories: Category[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'categories'), orderBy('sortOrder', 'asc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) })));
    },
    (err) => {
      console.error('Real-time categories listener error:', err instanceof Error ? err.message : err);
      onError?.(new Error(formatFirestoreUserError(err, 'categories')));
    }
  );
}

export async function fetchActiveProducts(max = 60): Promise<Product[]> {
  try {
    const q = query(
      collection(db, 'products'),
      where('status', '==', 'active'),
      limit(max)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }));
  } catch (err) {
    console.warn('Could not load active products:', err);
    return [];
  }
}

export function subscribeActiveProducts(
  max = 80,
  onData: (products: Product[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'products'),
    where('status', '==', 'active'),
    limit(max)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
    },
    (err) => {
      console.error('Real-time active products listener error:', err instanceof Error ? err.message : err);
      onError?.(new Error(formatFirestoreUserError(err, 'products')));
    }
  );
}

export function subscribeAdminProducts(
  max = 200,
  onData: (products: Product[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'products'), limit(max));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
    },
    (err) => {
      console.error('Real-time admin products listener error:', err instanceof Error ? err.message : err);
      onError?.(new Error(formatFirestoreUserError(err, 'products')));
    }
  );
}

export async function fetchApprovedStores(max = 40): Promise<Store[]> {
  try {
    const q = query(
      collection(db, 'stores'),
      where('approved', '==', true),
      limit(max)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Store, 'id'>) }));
  } catch (err) {
    console.warn('Could not load stores:', err);
    return [];
  }
}

export async function fetchProductById(productId: string): Promise<Product | null> {
  try {
    const snap = await getDoc(doc(db, 'products', productId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<Product, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `products/${productId}`);
  }
}

export async function fetchStoreById(storeId: string): Promise<Store | null> {
  try {
    const snap = await getDoc(doc(db, 'stores', storeId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<Store, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `stores/${storeId}`);
  }
}

export async function fetchProductReviews(productId: string): Promise<Review[]> {
  try {
    const q = query(
      collection(db, 'reviews'),
      where('productId', '==', productId),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }));
  } catch {
    return [];
  }
}

export async function fetchRecentReviews(max = 6): Promise<Review[]> {
  try {
    const q = query(collection(db, 'reviews'), limit(max));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }));
  } catch {
    return [];
  }
}

export async function fetchActiveCoupons(): Promise<Coupon[]> {
  try {
    const q = query(collection(db, 'coupons'), where('active', '==', true), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Coupon, 'id'>) }));
  } catch {
    return [];
  }
}

// ------------------------------------------------------------------
// User Profile / Cart / Wishlist / Addresses
// ------------------------------------------------------------------

export async function syncCartToFirestore(userId: string, items: CartItem[]): Promise<void> {
  try {
    await setDoc(doc(db, 'carts', userId), {
      userId,
      items: items.slice(0, 50),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Cart sync skipped:', err);
  }
}

export async function loadCartFromFirestore(userId: string): Promise<CartItem[]> {
  try {
    const snap = await getDoc(doc(db, 'carts', userId));
    if (!snap.exists()) return [];
    const data = snap.data() as { items?: CartItem[] };
    return Array.isArray(data.items) ? data.items : [];
  } catch {
    return [];
  }
}

export async function syncWishlistToFirestore(userId: string, productIds: string[]): Promise<void> {
  try {
    await setDoc(doc(db, 'wishlists', userId), {
      userId,
      productIds: productIds.slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Wishlist sync skipped:', err);
  }
}

export async function loadWishlistFromFirestore(userId: string): Promise<string[]> {
  try {
    const snap = await getDoc(doc(db, 'wishlists', userId));
    if (!snap.exists()) return [];
    const data = snap.data() as { productIds?: string[] };
    return Array.isArray(data.productIds) ? data.productIds : [];
  } catch {
    return [];
  }
}

export async function fetchUserAddresses(userId: string): Promise<Address[]> {
  try {
    const q = query(collection(db, 'addresses'), where('userId', '==', userId), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Address, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'addresses');
  }
}

export async function saveAddress(
  userId: string,
  payload: Omit<Address, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  const id = makeSafeId('addr');
  try {
    await setDoc(
      doc(db, 'addresses', id),
      stripUndefined({
        userId,
        label: payload.label.slice(0, 40),
        fullName: payload.fullName.slice(0, 120),
        phone: payload.phone.slice(0, 20),
        line1: payload.line1.slice(0, 200),
        line2: payload.line2 ? payload.line2.slice(0, 200) : undefined,
        state: payload.state.slice(0, 80),
        district: payload.district.slice(0, 80),
        city: payload.city.slice(0, 80),
        pinCode: payload.pinCode.slice(0, 6),
        isDefault: payload.isDefault,
        createdAt: serverTimestamp(),
      })
    );
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `addresses/${id}`);
  }
}

export async function deleteAddress(addressId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'addresses', addressId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `addresses/${addressId}`);
  }
}

export async function updateOwnUserProfile(
  uid: string,
  fullName: string,
  phone: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      fullName: fullName.trim().slice(0, 120),
      phone: phone.trim().slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

// ------------------------------------------------------------------
// Farmer Onboarding & Product Management
// ------------------------------------------------------------------

export async function submitFarmerApplication(
  userId: string,
  email: string,
  data: {
    fullName: string;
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
  }
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== userId) {
    throw new Error('Please sign in with your farmer account before submitting farm verification details.');
  }
  if (!currentUser.emailVerified) {
    throw new Error('Please verify your email address before submitting farm verification details.');
  }

  const cleanEmail = (email || currentUser.email || '').trim().toLowerCase().slice(0, 160);
  const cleanName = data.fullName.trim().slice(0, 120);
  const cleanMobile = data.mobile.trim().slice(0, 20);
  const cleanFarmName = data.farmName.trim().slice(0, 120);
  const cleanFarmAddress = data.farmAddress.trim().slice(0, 300);
  const cleanState = data.state.trim().slice(0, 80);
  const cleanDistrict = data.district.trim().slice(0, 80);
  const cleanVillage = data.village.trim().slice(0, 80);
  const cleanPin = data.pinCode.replace(/\D/g, '').slice(0, 6);
  const cleanFarmType = data.farmType.trim().slice(0, 60);

  if (cleanName.length < 1 || cleanEmail.length < 3) {
    throw new Error('Your name and email address are required to submit verification.');
  }
  if (cleanMobile.length < 7) {
    throw new Error('Please enter a valid mobile number (at least 7 digits).');
  }
  if (cleanFarmName.length < 2) {
    throw new Error('Please enter your Farm / Store Name (at least 2 characters).');
  }
  if (cleanFarmAddress.length < 4) {
    throw new Error('Please enter your full Farm Address (at least 4 characters).');
  }
  if (cleanState.length < 2 || cleanDistrict.length < 2 || cleanVillage.length < 1) {
    throw new Error('Please select your State and District and enter your Village / Town.');
  }
  if (!/^\d{6}$/.test(cleanPin)) {
    throw new Error('Please enter a valid 6-digit Indian PIN code.');
  }
  if (cleanFarmType.length < 2) {
    throw new Error('Please select a valid Farm Type.');
  }

  const profileRef = doc(db, 'farmerProfiles', userId);
  const storeRef = doc(db, 'stores', userId);

  let stepPath = `farmerProfiles/${userId}`;
  let stepOp = OperationType.CREATE;
  try {
    // Ensure fresh verified auth token claims before evaluating Firestore Security Rules
    await currentUser.getIdToken(false).catch(() => undefined);

    stepOp = OperationType.GET;
    const [existingProfile, existingStore] = await Promise.all([
      getDoc(profileRef),
      getDoc(storeRef),
    ]);

    if (existingProfile.exists() && existingStore.exists()) {
      return;
    }

    const batch = writeBatch(db);
    stepOp = OperationType.CREATE;

    if (!existingProfile.exists()) {
      stepPath = `farmerProfiles/${userId}`;
      batch.set(
        profileRef,
        stripUndefined({
          userId,
          email: cleanEmail,
          fullName: cleanName,
          mobile: cleanMobile,
          farmName: cleanFarmName,
          farmAddress: cleanFarmAddress,
          state: cleanState,
          district: cleanDistrict,
          village: cleanVillage,
          pinCode: cleanPin,
          farmType: cleanFarmType,
          documentName: data.documentName ? data.documentName.trim().slice(0, 160) : undefined,
          documentUrl: data.documentUrl ? data.documentUrl.trim().slice(0, 600) : undefined,
          verificationStatus: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    // Create matching pending store record atomically with farmerProfiles/{uid}
    if (!existingStore.exists()) {
      stepPath = existingProfile.exists() ? `stores/${userId}` : `farmerProfiles/${userId}`;
      batch.set(storeRef, {
        sellerId: userId,
        storeName: cleanFarmName,
        ownerName: cleanName,
        description: `${cleanFarmType} located in ${cleanVillage}, ${cleanDistrict}, ${cleanState}.`.slice(0, 600),
        state: cleanState,
        district: cleanDistrict,
        village: cleanVillage,
        farmType: cleanFarmType,
        approved: false,
        rating: 0,
        productCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, stepOp, stepPath);
  }
}

export async function fetchOwnFarmerProfile(userId: string): Promise<FarmerProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'farmerProfiles', userId));
    if (!snap.exists()) return null;
    const data = snap.data() as FarmerProfile;
    return { ...data, userId: data.userId || snap.id };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `farmerProfiles/${userId}`);
  }
}

export function subscribeOwnFarmerProfile(
  userId: string,
  onData: (profile: FarmerProfile | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'farmerProfiles', userId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as FarmerProfile;
      onData({ ...data, userId: data.userId || snap.id });
    },
    (err) => {
      console.error(`Real-time farmerProfiles/${userId} listener error:`, err);
      onError?.(new Error(formatFirestoreUserError(err, `farmerProfiles/${userId}`)));
    }
  );
}

export function subscribeOwnStore(
  storeId: string,
  onData: (store: Store | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'stores', storeId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({ id: snap.id, ...(snap.data() as Omit<Store, 'id'>) });
    },
    (err) => {
      console.error(`Real-time stores/${storeId} listener error:`, err);
      onError?.(new Error(formatFirestoreUserError(err, `stores/${storeId}`)));
    }
  );
}

export async function fetchFarmerProducts(sellerId: string): Promise<Product[]> {
  try {
    const q = query(collection(db, 'products'), where('sellerId', '==', sellerId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'products');
  }
}

export function subscribeFarmerProducts(
  sellerId: string,
  onData: (products: Product[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'products'), where('sellerId', '==', sellerId), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
    },
    (err) => {
      console.error('Real-time farmer products listener error:', err instanceof Error ? err.message : err);
      onError?.(new Error(formatFirestoreUserError(err, 'products')));
    }
  );
}

export async function updateStoreDetails(
  sellerId: string,
  payload: {
    storeName: string;
    ownerName: string;
    description: string;
    state: string;
    district: string;
    village: string;
    farmType: string;
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'stores', sellerId), {
      storeName: payload.storeName.slice(0, 120),
      ownerName: payload.ownerName.slice(0, 120),
      description: payload.description.slice(0, 600),
      state: payload.state.slice(0, 80),
      district: payload.district.slice(0, 80),
      village: payload.village.slice(0, 80),
      farmType: payload.farmType.slice(0, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stores/${sellerId}`);
  }
}

export async function createProduct(
  sellerId: string,
  storeName: string,
  data: Omit<Product, 'id' | 'sellerId' | 'storeId' | 'storeName' | 'rating' | 'reviewCount' | 'soldCount' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeSafeId('prod');
  const cleanPrice = Number(data.price);
  const cleanMrp = data.mrp && Number(data.mrp) > 0 ? Number(data.mrp) : undefined;
  const computedDiscount =
    cleanMrp && cleanMrp > cleanPrice && cleanPrice > 0
      ? Math.min(100, Math.round(((cleanMrp - cleanPrice) / cleanMrp) * 100))
      : 0;
  try {
    await setDoc(
      doc(db, 'products', id),
      stripUndefined({
        sellerId,
        storeId: sellerId,
        storeName: storeName.trim().slice(0, 120) || 'Farm Direct Store',
        farmerName: data.farmerName ? data.farmerName.trim().slice(0, 120) : undefined,
        name: data.name.trim().slice(0, 140),
        description: data.description.trim().slice(0, 1500),
        categoryId: data.categoryId.slice(0, 80),
        categoryName: data.categoryName.slice(0, 80),
        images: data.images.slice(0, 8),
        imageAssets: sanitizeImageAssets(data.imageAssets),
        price: cleanPrice,
        mrp: cleanMrp,
        discountPercent: computedDiscount,
        unit: data.unit.slice(0, 30),
        stock: Math.max(0, Number(data.stock)),
        minOrderQty: Math.max(1, Number(data.minOrderQty || 1)),
        maxOrderQty: Math.max(
          Math.max(1, Number(data.minOrderQty || 1)),
          Number(data.maxOrderQty || Math.max(10, Number(data.stock || 1)))
        ),
        harvestDate: data.harvestDate ? data.harvestDate.slice(0, 30) : undefined,
        expiryDate: data.expiryDate ? data.expiryDate.slice(0, 30) : undefined,
        farmingMethod: data.farmingMethod,
        organic: Boolean(data.organic),
        state: data.state.slice(0, 80),
        district: data.district.slice(0, 80),
        village: data.village ? data.village.trim().slice(0, 120) : undefined,
        pickupAddress: data.pickupAddress ? data.pickupAddress.trim().slice(0, 300) : undefined,
        deliveryAvailable: Boolean(data.deliveryAvailable),
        status: data.status,
        rating: 0,
        reviewCount: 0,
        soldCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `products/${id}`);
  }
}

export async function updateProduct(
  productId: string,
  patch: Partial<
    Pick<
      Product,
      | 'storeName'
      | 'farmerName'
      | 'name'
      | 'description'
      | 'categoryId'
      | 'categoryName'
      | 'images'
      | 'imageAssets'
      | 'price'
      | 'mrp'
      | 'discountPercent'
      | 'unit'
      | 'stock'
      | 'minOrderQty'
      | 'maxOrderQty'
      | 'harvestDate'
      | 'expiryDate'
      | 'farmingMethod'
      | 'organic'
      | 'state'
      | 'district'
      | 'village'
      | 'pickupAddress'
      | 'deliveryAvailable'
      | 'status'
    >
  >
): Promise<void> {
  const sanitizedAssets =
    patch.imageAssets !== undefined ? sanitizeImageAssets(patch.imageAssets) || [] : undefined;
  const sanitized = stripUndefined({
    ...patch,
    ...(patch.storeName !== undefined ? { storeName: patch.storeName.trim().slice(0, 120) } : {}),
    ...(patch.farmerName !== undefined ? { farmerName: patch.farmerName.trim().slice(0, 120) } : {}),
    ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, 140) } : {}),
    ...(patch.description !== undefined ? { description: patch.description.trim().slice(0, 1500) } : {}),
    ...(patch.images !== undefined ? { images: patch.images.slice(0, 8) } : {}),
    ...(sanitizedAssets !== undefined ? { imageAssets: sanitizedAssets } : {}),
    ...(patch.village !== undefined ? { village: patch.village.trim().slice(0, 120) } : {}),
    ...(patch.pickupAddress !== undefined ? { pickupAddress: patch.pickupAddress.trim().slice(0, 300) } : {}),
    ...(patch.harvestDate !== undefined ? { harvestDate: patch.harvestDate.slice(0, 30) } : {}),
    ...(patch.expiryDate !== undefined ? { expiryDate: patch.expiryDate.slice(0, 30) } : {}),
    updatedAt: serverTimestamp(),
  });
  try {
    await updateDoc(doc(db, 'products', productId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
  }
}

const MAX_PRODUCT_STOCK = 1000000;
const MAX_PRODUCT_PRICE = 500000;

export function parseValidatedStockInput(raw: string | number | undefined): number {
  if (raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
    throw new Error('Enter a stock quantity (0 or greater).');
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || Number.isNaN(num)) {
    throw new Error('Enter a valid non-negative stock quantity.');
  }
  if (num < 0) {
    throw new Error('Stock quantity cannot be negative.');
  }
  const floored = Math.floor(num);
  if (floored > MAX_PRODUCT_STOCK) {
    throw new Error(`Stock quantity cannot exceed ${MAX_PRODUCT_STOCK.toLocaleString('en-IN')}.`);
  }
  return floored;
}

export async function updateProductStock(
  productId: string,
  stock: number,
  options?: { allowAdminOverride?: boolean }
): Promise<number> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in with your verified farmer account before updating stock.');
  }
  if (!currentUser.emailVerified) {
    throw new Error('Please verify your email address before updating product stock.');
  }
  const nextStock = parseValidatedStockInput(stock);
  try {
    await runTransaction(db, async (tx) => {
      const refDoc = doc(db, 'products', productId);
      const snap = await tx.get(refDoc);
      if (!snap.exists()) {
        throw new Error('Product not found.');
      }
      const data = snap.data() as { sellerId?: string };
      if (data.sellerId && data.sellerId !== currentUser.uid && !options?.allowAdminOverride) {
        throw new Error('You can only update stock for your own products.');
      }
      tx.update(refDoc, {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });
    });
    return nextStock;
  } catch (err) {
    const code =
      err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string'
        ? (err as { code: string }).code.toLowerCase()
        : '';
    if (
      code !== 'permission-denied' &&
      !(err instanceof Error && err.message.toLowerCase().includes('missing or insufficient permissions'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function adjustProductStockDelta(
  productId: string,
  delta: number,
  options?: { allowAdminOverride?: boolean }
): Promise<number> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in with your verified farmer account before updating stock.');
  }
  if (!currentUser.emailVerified) {
    throw new Error('Please verify your email address before updating product stock.');
  }
  const step = Math.trunc(Number(delta));
  if (!Number.isFinite(step) || step === 0) {
    throw new Error('Enter a valid quantity change.');
  }
  let updated = 0;
  try {
    await runTransaction(db, async (tx) => {
      const refDoc = doc(db, 'products', productId);
      const snap = await tx.get(refDoc);
      if (!snap.exists()) throw new Error('Product not found.');
      const data = snap.data() as { sellerId?: string; stock?: number };
      if (data.sellerId && data.sellerId !== currentUser.uid && !options?.allowAdminOverride) {
        throw new Error('You can only update stock for your own products.');
      }
      const current = Number(data.stock || 0);
      const next = Math.floor(current + step);
      if (next < 0) {
        throw new Error('Stock quantity cannot become negative.');
      }
      if (next > MAX_PRODUCT_STOCK) {
        throw new Error(`Stock quantity cannot exceed ${MAX_PRODUCT_STOCK.toLocaleString('en-IN')}.`);
      }
      updated = next;
      tx.update(refDoc, {
        stock: next,
        updatedAt: serverTimestamp(),
      });
    });
    return updated;
  } catch (err) {
    const code =
      err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string'
        ? (err as { code: string }).code.toLowerCase()
        : '';
    if (
      code !== 'permission-denied' &&
      !(err instanceof Error && err.message.toLowerCase().includes('missing or insufficient permissions'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function updateProductPrice(
  productId: string,
  newPrice: number,
  currentMrp?: number | null,
  options?: { updateMrp?: boolean }
): Promise<{ price: number; discountPercent: number }> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in with your verified farmer account before updating prices.');
  }
  if (!currentUser.emailVerified) {
    throw new Error('Please verify your email address before updating product prices.');
  }
  const cleanPrice = Number(newPrice);
  if (!Number.isFinite(cleanPrice) || cleanPrice <= 0 || cleanPrice > MAX_PRODUCT_PRICE) {
    throw new Error('Selling price must be a positive number up to ₹5,00,000.');
  }
  const mrpVal =
    currentMrp !== undefined && currentMrp !== null && Number.isFinite(Number(currentMrp))
      ? Number(currentMrp)
      : 0;
  if (mrpVal < 0 || mrpVal > MAX_PRODUCT_PRICE) {
    throw new Error('Market price must be between ₹0 and ₹5,00,000.');
  }
  const roundedPrice = Number(cleanPrice.toFixed(2));
  const roundedMrp = Number(mrpVal.toFixed(2));
  const discountPercent =
    roundedMrp > roundedPrice
      ? Math.min(100, Math.round(((roundedMrp - roundedPrice) / roundedMrp) * 100))
      : 0;
  const payload: Record<string, unknown> = {
    price: roundedPrice,
    discountPercent,
    updatedAt: serverTimestamp(),
  };
  if (options?.updateMrp) {
    payload.mrp = roundedMrp > 0 ? roundedMrp : deleteField();
  }
  try {
    await updateDoc(doc(db, 'products', productId), payload);
    return { price: roundedPrice, discountPercent };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function archiveProduct(productId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'products', productId), {
      status: 'archived',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function deleteProduct(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
  }
}

// ------------------------------------------------------------------
// Multi-Vendor Order Splitting Transaction
// ------------------------------------------------------------------

export interface PlaceOrderInput {
  customerId: string;
  customerName: string;
  customerEmail: string;
  cartItems: CartItem[];
  shippingAddress: ShippingAddressSnapshot;
  settings: MarketplaceSettings;
  couponCode?: string;
  discountAmount?: number;
  paymentMethod: 'razorpay' | 'cod';
  paymentStatus: 'pending' | 'paid';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  verifiedOnServer?: boolean;
  idempotencyKey?: string;
}

function sanitizeIdempotencyKey(raw?: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  if (cleaned.length >= 6) return cleaned;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${Date.now().toString(36)}_${rand}`;
}

function aggregateCartItemsByProduct(items: CartItem[]): CartItem[] {
  const merged = new Map<string, CartItem>();
  for (const item of items) {
    const qty = Number(item.quantity);
    if (!item.productId || !Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Invalid quantity for "${item.name || 'product'}".`);
    }
    const existing = merged.get(item.productId);
    if (existing) {
      merged.set(item.productId, {
        ...existing,
        quantity: Number((existing.quantity + qty).toFixed(3)),
      });
    } else {
      merged.set(item.productId, { ...item, quantity: Number(qty.toFixed(3)) });
    }
  }
  return Array.from(merged.values());
}

function validateShippingAddressSnapshot(addr: ShippingAddressSnapshot): ShippingAddressSnapshot {
  const label = (addr.label || 'Home').trim().slice(0, 40);
  const fullName = (addr.fullName || '').trim().slice(0, 120);
  const phone = (addr.phone || '').trim().slice(0, 20);
  const line1 = (addr.line1 || '').trim().slice(0, 200);
  const line2 = addr.line2 ? addr.line2.trim().slice(0, 200) : undefined;
  const state = (addr.state || '').trim().slice(0, 80);
  const district = (addr.district || '').trim().slice(0, 80);
  const city = (addr.city || '').trim().slice(0, 80);
  const pinCode = (addr.pinCode || '').trim();

  if (fullName.length < 1 || phone.length < 7 || line1.length < 3 || state.length < 2 || district.length < 2 || city.length < 1) {
    throw new Error('Please provide a complete delivery address including name, phone, street, city, district, and state.');
  }
  if (!/^[0-9]{6}$/.test(pinCode)) {
    throw new Error('Please provide a valid 6-digit PIN code for delivery.');
  }
  return stripUndefined({ label, fullName, phone, line1, line2, state, district, city, pinCode });
}

async function diagnoseCheckoutPermissionError(
  customerId: string,
  items: CartItem[],
  mainOrderId: string,
  summary: {
    paymentMethod: string;
    paymentStatus: string;
    hasCoupon: boolean;
    couponFormatOk: boolean;
    groupCount: number;
    itemCount: number;
    subtotal?: number;
    discount?: number;
    shippingFee?: number;
    tax?: number;
    total?: number;
  }
): Promise<void> {
  const currentUser = auth.currentUser;
  const requiredProductFields = [
    'sellerId', 'storeId', 'storeName', 'name', 'description',
    'categoryId', 'categoryName', 'images', 'price', 'unit',
    'stock', 'minOrderQty', 'maxOrderQty', 'organic', 'state',
    'district', 'deliveryAvailable', 'status', 'rating',
    'reviewCount', 'soldCount', 'createdAt', 'updatedAt',
  ];
  const report: Record<string, unknown> = {
    stage: 'placeMultiVendorOrder',
    orderPath: `orders/${mainOrderId}`,
    uidMatches: Boolean(currentUser && currentUser.uid === customerId),
    signedIn: Boolean(currentUser),
    emailVerifiedProp: currentUser?.emailVerified ?? null,
    emailVerifiedClaim: null,
    userDocExists: null,
    userDocStatus: null,
    userDocRole: null,
    orderDocExists: null,
    orderDocError: null,
    cartDocExists: null,
    cartDocKeys: null,
    cartDocError: null,
    settingsReadable: null,
    codEnabled: null,
    summary,
    productsChecked: [] as Array<Record<string, unknown>>,
  };

  if (currentUser) {
    try {
      const tokenRes = await currentUser.getIdTokenResult(false);
      report.emailVerifiedClaim = Boolean(tokenRes.claims.email_verified);
    } catch {
      report.emailVerifiedClaim = 'read_failed';
    }
    try {
      const userSnap = await getDoc(doc(db, 'users', currentUser.uid));
      report.userDocExists = userSnap.exists();
      if (userSnap.exists()) {
        const data = userSnap.data() as { status?: unknown; role?: unknown };
        report.userDocStatus = typeof data.status === 'string' ? data.status : 'missing';
        report.userDocRole = typeof data.role === 'string' ? data.role : 'missing';
      }
    } catch (e) {
      report.userDocError = (e as { code?: string })?.code || 'read_failed';
    }
    try {
      const ordSnap = await getDoc(doc(db, 'orders', mainOrderId));
      report.orderDocExists = ordSnap.exists();
    } catch (e) {
      report.orderDocError = (e as { code?: string })?.code || 'read_failed';
    }
    try {
      const cartSnap = await getDoc(doc(db, 'carts', currentUser.uid));
      report.cartDocExists = cartSnap.exists();
      if (cartSnap.exists()) {
        report.cartDocKeys = Object.keys(cartSnap.data() as Record<string, unknown>).sort();
      }
    } catch (e) {
      report.cartDocError = (e as { code?: string })?.code || 'read_failed';
    }
    try {
      const setSnap = await getDoc(doc(db, 'settings', 'marketplace'));
      report.settingsReadable = setSnap.exists();
      if (setSnap.exists()) {
        report.codEnabled = Boolean((setSnap.data() as { codEnabled?: unknown }).codEnabled);
      }
    } catch (e) {
      report.settingsReadable = (e as { code?: string })?.code || 'read_failed';
    }
  }

  const productChecks: Array<Record<string, unknown>> = [];
  for (const item of items.slice(0, 10)) {
    const pid = item.productId;
    try {
      const pSnap = await getDoc(doc(db, 'products', pid));
      if (!pSnap.exists()) {
        productChecks.push({ productId: pid, exists: false });
      } else {
        const d = pSnap.data() as Record<string, unknown>;
        const missingFields = requiredProductFields.filter((f) => !(f in d));
        const imgAssets = Array.isArray(d.imageAssets) ? d.imageAssets : null;
        productChecks.push({
          productId: pid,
          exists: true,
          status: d.status,
          stockType: typeof d.stock,
          stockValue: typeof d.stock === 'number' ? d.stock : null,
          soldCountType: typeof d.soldCount,
          soldCountValue: typeof d.soldCount === 'number' ? d.soldCount : null,
          requestedQty: item.quantity,
          hasStoreName: typeof d.storeName === 'string' && d.storeName.length >= 2,
          storeNameLen: typeof d.storeName === 'string' ? d.storeName.length : 0,
          hasSellerId: typeof d.sellerId === 'string' && d.sellerId.length >= 1,
          hasStoreId: typeof d.storeId === 'string' && d.storeId.length >= 1,
          hasImageAssets: imgAssets !== null,
          imageAssetsCount: imgAssets ? imgAssets.length : 0,
          missingProductFields: missingFields,
          extraImageAssetKeys:
            imgAssets && imgAssets[0] && typeof imgAssets[0] === 'object'
              ? Object.keys(imgAssets[0] as Record<string, unknown>).filter(
                  (k) => k !== 'secure_url' && k !== 'public_id'
                )
              : [],
        });
      }
    } catch (e) {
      productChecks.push({
        productId: pid,
        errorCode: (e as { code?: string })?.code || 'read_failed',
      });
    }
  }
  report.productsChecked = productChecks;
  console.error('[checkout/permission-denied diagnostic]', JSON.stringify(report));
}

export async function placeMultiVendorOrder(input: PlaceOrderInput): Promise<{
  mainOrderId: string;
  orderNumber: string;
  sellerOrderNumbers: string[];
  deliveryFee: number;
  total: number;
}> {
  if (input.cartItems.length === 0) {
    throw new Error('Your cart is empty.');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Your sign-in session has expired. Please sign in again to place your order.');
  }
  if (currentUser.uid !== input.customerId) {
    throw new Error('Account mismatch detected. Please refresh the page and sign in again.');
  }

  // Force-refresh ID token if email_verified claim looks missing/stale so Firestore rules see verified status
  try {
    const tokenRes = await currentUser.getIdTokenResult(false);
    if (!tokenRes.claims.email_verified) {
      await currentUser.reload();
      const refreshed = await currentUser.getIdTokenResult(true);
      if (!refreshed.claims.email_verified) {
        throw new Error('Please verify your email address before placing an order.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('verify your email')) {
      throw err;
    }
    // Continue and let Firestore validate if token refresh failed transiently
  }

  const normalizedItems = aggregateCartItemsByProduct(input.cartItems);
  const safeAddress = validateShippingAddressSnapshot(input.shippingAddress);
  const safeEmail = (input.customerEmail || currentUser.email || '').trim().slice(0, 160);
  if (safeEmail.length < 3) {
    throw new Error('A verified account email address is required to place an order.');
  }
  const safeCustomerName = (input.customerName || safeAddress.fullName).trim().slice(0, 120) || 'AgriMart Customer';

  const attemptKey = sanitizeIdempotencyKey(input.idempotencyKey);
  const mainOrderId = `ord_${attemptKey}`;
  const numericSeed = Math.abs(
    attemptKey.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 90000000, 10000000)
  );
  const orderNumber = `ORD${String(numericSeed).padStart(8, '0').slice(0, 8)}`;

  // Group deduplicated cart items by sellerId
  const groups = new Map<string, { storeName: string; state: string; district: string; items: CartItem[] }>();
  for (const item of normalizedItems) {
    const existing = groups.get(item.sellerId);
    if (existing) {
      existing.items.push(item);
    } else {
      groups.set(item.sellerId, {
        storeName: item.storeName,
        state: item.state,
        district: item.district,
        items: [item],
      });
    }
  }

  let finalSellerOrderNumbers: string[] = [];
  let finalShippingFee = 0;
  let finalTotal = 0;
  let alreadyPlaced = false;

  try {
    await runTransaction(db, async (tx) => {
      // 1. Idempotency check: if this exact checkout attempt already succeeded, return it safely
      const orderRef = doc(db, 'orders', mainOrderId);
      const existingOrderSnap = await tx.get(orderRef);
      if (existingOrderSnap.exists()) {
        const existingData = existingOrderSnap.data() as Partial<Order>;
        if (existingData.customerId === input.customerId) {
          alreadyPlaced = true;
          finalShippingFee = Number(existingData.shippingFee || 0);
          finalTotal = Number(existingData.total || 0);
          finalSellerOrderNumbers = Array.isArray(existingData.sellerOrderIds)
            ? existingData.sellerOrderIds.map((_, idx) => `${existingData.orderNumber || orderNumber}-F0${idx + 1}`)
            : [];
          return;
        }
        throw new Error('Order conflict detected. Please retry checkout.');
      }

      // 2. Verify active customer profile exists in Firestore before attempting writes
      const userSnap = await tx.get(doc(db, 'users', input.customerId));
      if (!userSnap.exists()) {
        throw new Error('Your account profile is incomplete. Please sign out and sign back in to finish setup before placing an order.');
      }
      const userDoc = userSnap.data() as { status?: string };
      if (userDoc.status === 'suspended') {
        throw new Error('Your account is currently suspended and cannot place orders. Please contact AgriMart support.');
      }
      if (userDoc.status !== 'active') {
        throw new Error('Your account is not active right now. Please contact AgriMart support.');
      }

      // 3. Read live marketplace settings (COD toggle, shipping fee, tax, commission)
      const settingsSnap = await tx.get(doc(db, 'settings', 'marketplace'));
      const liveSettings: MarketplaceSettings = settingsSnap.exists()
        ? { ...input.settings, ...(settingsSnap.data() as Partial<MarketplaceSettings>) }
        : input.settings;
      if (input.paymentMethod === 'cod' && liveSettings.codEnabled === false) {
        throw new Error('Cash on Delivery is currently disabled by Admin.');
      }

      // 4. Read every unique product doc to verify live status, price, min/max qty, and stock
      const productSnaps = new Map<string, Product>();
      for (const item of normalizedItems) {
        const pRef = doc(db, 'products', item.productId);
        const snap = await tx.get(pRef);
        if (!snap.exists()) {
          throw new Error(`Product "${item.name}" is no longer available.`);
        }
        const prod = { id: snap.id, ...(snap.data() as Omit<Product, 'id'>) };
        if (prod.status !== 'active') {
          throw new Error(`Product "${prod.name}" is currently inactive.`);
        }
        const liveStock = Number(prod.stock);
        if (!Number.isFinite(liveStock) || liveStock < item.quantity) {
          throw new Error(`Only ${Number.isFinite(liveStock) ? liveStock : 0} ${prod.unit} available for "${prod.name}".`);
        }
        const minQty = Number(prod.minOrderQty || 1);
        const maxQty = Number(prod.maxOrderQty || 100000);
        if (item.quantity < minQty) {
          throw new Error(`Minimum order quantity for "${prod.name}" is ${minQty} ${prod.unit}.`);
        }
        if (item.quantity > maxQty) {
          throw new Error(`Maximum order quantity for "${prod.name}" is ${maxQty} ${prod.unit}.`);
        }
        productSnaps.set(item.productId, prod);
      }

      // 5. Optional coupon validation against live Firestore coupons collection
      const cleanCouponCode = (input.couponCode || '').trim().toUpperCase().slice(0, 40);
      let validatedCoupon: Coupon | null = null;
      if (cleanCouponCode && /^[A-Za-z0-9_-]{1,40}$/.test(cleanCouponCode)) {
        const couponSnap = await tx.get(doc(db, 'coupons', cleanCouponCode));
        if (couponSnap.exists()) {
          const cData = couponSnap.data() as Coupon;
          if (cData.active) {
            validatedCoupon = cData;
          }
        }
      }

      // 5b. Read cart doc existence during the read phase so we choose tx.update vs tx.set cleanly
      const cartRef = doc(db, 'carts', input.customerId);
      const cartSnap = await tx.get(cartRef);

      let subtotal = 0;
      let totalItems = 0;
      const commissionRate = Math.min(50, Math.max(0, Number(liveSettings.commissionRatePercent || 0)));
      let groupIndex = 1;
      const sellerOrderIds: string[] = [];
      const sellerOrderNumbers: string[] = [];

      const preparedSellerWrites: Array<{
        sellerId: string;
        sellerOrderId: string;
        sellerOrderNumber: string;
        storeName: string;
        state: string;
        district: string;
        snapshots: OrderItemSnapshot[];
        groupSubtotal: number;
        commissionAmount: number;
        netFarmerAmount: number;
      }> = [];

      for (const [sellerId, group] of groups.entries()) {
        const sellerOrderId = `so${groupIndex}_${attemptKey}`;
        const sellerOrderNumber = `${orderNumber}-F0${groupIndex}`;
        groupIndex += 1;

        let groupSubtotal = 0;
        const snapshots: OrderItemSnapshot[] = [];

        for (const item of group.items) {
          const liveProd = productSnaps.get(item.productId)!;
          const livePrice = Number(liveProd.price);
          if (!Number.isFinite(livePrice) || livePrice <= 0) {
            throw new Error(`Invalid price on "${liveProd.name}". Please refresh the catalog.`);
          }
          const lineTotal = Number((livePrice * item.quantity).toFixed(2));
          groupSubtotal += lineTotal;
          totalItems += item.quantity;
          snapshots.push({
            productId: liveProd.id,
            name: liveProd.name,
            price: livePrice, // Historical price snapshot protects order from future price edits
            unit: liveProd.unit,
            quantity: item.quantity,
            image: liveProd.images?.[0] || item.image || '',
            lineTotal,
          });
        }

        groupSubtotal = Number(groupSubtotal.toFixed(2));
        subtotal += groupSubtotal;

        const commissionAmount = Number(((groupSubtotal * commissionRate) / 100).toFixed(2));
        const netFarmerAmount = Number(Math.max(0, groupSubtotal - commissionAmount).toFixed(2));
        const safeStoreName = (group.storeName || productSnaps.get(group.items[0].productId)?.storeName || 'Farm Store').trim().slice(0, 120);

        sellerOrderIds.push(sellerOrderId);
        sellerOrderNumbers.push(sellerOrderNumber);

        preparedSellerWrites.push({
          sellerId,
          sellerOrderId,
          sellerOrderNumber,
          storeName: safeStoreName.length >= 2 ? safeStoreName : 'Farm Store',
          state: (group.state || productSnaps.get(group.items[0].productId)?.state || 'India').trim().slice(0, 80),
          district: (group.district || productSnaps.get(group.items[0].productId)?.district || 'District').trim().slice(0, 80),
          snapshots,
          groupSubtotal,
          commissionAmount,
          netFarmerAmount,
        });
      }

      subtotal = Number(subtotal.toFixed(2));
      const freeThreshold = Math.max(0, Number(liveSettings.freeShippingThreshold || 0));
      const defaultShip = Math.max(0, Number(liveSettings.defaultShippingFee || 0));
      const shippingFee = subtotal >= freeThreshold ? 0 : defaultShip;

      // Never blindly trust client-supplied discountAmount; recompute when coupon doc exists
      let discount = 0;
      if (validatedCoupon && subtotal >= Number(validatedCoupon.minOrder || 0)) {
        const raw =
          validatedCoupon.discountType === 'percent'
            ? (subtotal * Number(validatedCoupon.discountValue || 0)) / 100
            : Number(validatedCoupon.discountValue || 0);
        discount = Number(Math.min(raw, Number(validatedCoupon.maxDiscount || subtotal), subtotal).toFixed(2));
      } else if (!validatedCoupon && cleanCouponCode && Number(input.discountAmount || 0) > 0) {
        // Coupon ID may be random Firestore doc ID (not code); cap defensively at subtotal
        discount = Number(Math.min(subtotal, Math.max(0, Number(input.discountAmount || 0))).toFixed(2));
      }

      const taxRate = Math.min(40, Math.max(0, Number(liveSettings.taxRatePercent || 0)));
      const tax = Number((((subtotal - discount) * taxRate) / 100).toFixed(2));
      const total = Number(Math.max(0, subtotal - discount + shippingFee + tax).toFixed(2));
      const initialOrderStatus: OrderStatus =
        input.paymentMethod === 'cod' || input.paymentStatus === 'paid'
          ? 'Confirmed'
          : 'Pending Payment';

      finalShippingFee = shippingFee;
      finalTotal = total;
      finalSellerOrderNumbers = sellerOrderNumbers;

      // 6. Atomically deduct product stock & increment soldCount (supports legacy docs missing soldCount)
      for (const item of normalizedItems) {
        const liveProd = productSnaps.get(item.productId)!;
        const prevSold =
          typeof liveProd.soldCount === 'number' && Number.isFinite(liveProd.soldCount) && liveProd.soldCount >= 0
            ? liveProd.soldCount
            : 0;
        const nextStock = Number((Number(liveProd.stock) - item.quantity).toFixed(3));
        const nextSold = Number((prevSold + item.quantity).toFixed(3));
        if (nextStock < 0) {
          throw new Error(`Insufficient stock for "${liveProd.name}". Please adjust your cart quantity.`);
        }
        tx.update(doc(db, 'products', item.productId), {
          stock: nextStock,
          soldCount: nextSold,
          updatedAt: serverTimestamp(),
        });
      }

      // 7. Main customer order
      tx.set(
        orderRef,
        stripUndefined({
          orderNumber,
          customerId: input.customerId,
          customerName: safeCustomerName,
          customerEmail: safeEmail,
          shippingAddress: safeAddress,
          subtotal,
          shippingFee,
          tax,
          discount,
          total,
          couponCode: cleanCouponCode ? cleanCouponCode : undefined,
          paymentMethod: input.paymentMethod,
          paymentStatus: input.paymentStatus,
          razorpayOrderId: input.razorpayOrderId,
          razorpayPaymentId: input.razorpayPaymentId,
          orderStatus: initialOrderStatus,
          deliveryStatus: 'pending',
          sellerOrderIds,
          itemCount: totalItems,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // 8. Farmer-wise seller orders, commissions, shipments, deliveryRequests & trackingEvents
      for (let idx = 0; idx < preparedSellerWrites.length; idx++) {
        const s = preparedSellerWrites[idx];
        const trackingCode = `TRK-${s.sellerOrderNumber}`;
        tx.set(doc(db, 'sellerOrders', s.sellerOrderId), {
          mainOrderId,
          sellerOrderNumber: s.sellerOrderNumber,
          customerId: input.customerId,
          customerName: safeCustomerName,
          sellerId: s.sellerId,
          storeName: s.storeName,
          items: s.snapshots,
          subtotal: s.groupSubtotal,
          commissionRate,
          commissionAmount: s.commissionAmount,
          netFarmerAmount: s.netFarmerAmount,
          status: initialOrderStatus,
          deliveryPartnerId: '',
          deliveryPartnerName: '',
          trackingCode,
          shippingAddress: safeAddress,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const commId = `com${idx + 1}_${attemptKey}`;
        const gatewayFee =
          input.paymentMethod === 'razorpay' ? Number((s.groupSubtotal * 0.02).toFixed(2)) : 0;
        tx.set(doc(db, 'commissions', commId), {
          mainOrderId,
          sellerOrderId: s.sellerOrderId,
          sellerId: s.sellerId,
          grossAmount: s.groupSubtotal,
          ratePercent: commissionRate,
          commissionAmount: s.commissionAmount,
          gatewayFee,
          netSettlement: Number(
            Math.max(0, s.groupSubtotal - s.commissionAmount - gatewayFee).toFixed(2)
          ),
          status: 'accrued',
          createdAt: serverTimestamp(),
        });

        const shipId = `shp${idx + 1}_${attemptKey}`;
        tx.set(doc(db, 'shipments', shipId), {
          sellerOrderId: s.sellerOrderId,
          mainOrderId,
          sellerId: s.sellerId,
          storeName: s.storeName,
          customerId: input.customerId,
          deliveryPartnerId: '',
          deliveryPartnerName: '',
          pickupLocation: `${s.storeName}, ${s.district}, ${s.state}`.slice(0, 300),
          deliveryAddress: safeAddress,
          status: initialOrderStatus,
          trackingCode,
          history: [
            {
              status: initialOrderStatus,
              note:
                input.paymentMethod === 'cod'
                  ? 'Order confirmed with Cash on Delivery'
                  : input.verifiedOnServer
                    ? 'Payment verified on server via Razorpay'
                    : 'Awaiting payment confirmation',
              timestamp: new Date().toISOString(),
            },
          ],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Automatically create a shared deliveryRequest for eligible approved partners
        // Strictly only for COD or verified paid orders (never failed or cancelled payments)
        // Deterministic ID guarantees 1:1 idempotency per farmer sellerOrder across retries/triggers
        if (input.paymentMethod === 'cod' || input.paymentStatus === 'paid') {
          const reqId = `dreq_${s.sellerOrderId}`;
          const perStoreDeliveryFee = Number(
            (shippingFee / Math.max(1, preparedSellerWrites.length)).toFixed(2)
          );
          tx.set(doc(db, 'deliveryRequests', reqId), {
            orderId: mainOrderId,
            orderNumber,
            sellerOrderId: s.sellerOrderId,
            sellerOrderNumber: s.sellerOrderNumber,
            customerId: input.customerId,
            customerName: safeCustomerName,
            sellerId: s.sellerId,
            storeName: s.storeName,
            pickupAddress: {
              storeName: s.storeName,
              district: s.district,
              state: s.state,
              line1: `${s.storeName}, ${s.district}, ${s.state}`.slice(0, 300),
            },
            deliveryAddress: safeAddress,
            items: s.snapshots,
            orderTotal: s.groupSubtotal,
            deliveryFee: perStoreDeliveryFee,
            paymentMethod: input.paymentMethod,
            paymentStatus: input.paymentStatus,
            assignedPartnerId: null,
            rejectedBy: [],
            status: 'pending',
            trackingCode,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          // Initial immutable tracking timeline event: Order Placed
          tx.set(doc(db, 'trackingEvents', `trk_${s.sellerOrderId}_order_placed`), {
            orderId: mainOrderId,
            sellerOrderId: s.sellerOrderId,
            requestId: reqId,
            customerId: input.customerId,
            sellerId: s.sellerId,
            assignedPartnerId: null,
            status: 'order_placed',
            note: `Order ${s.sellerOrderNumber} placed with ${s.storeName}.`.slice(0, 260),
            updatedBy: input.customerId,
            location: null,
            timestamp: serverTimestamp(),
          });

          // Step 2: Payment Confirmed (online) or COD Confirmed
          if (input.paymentStatus === 'paid' || input.paymentMethod === 'cod') {
            tx.set(doc(db, 'trackingEvents', `trk_${s.sellerOrderId}_payment_confirmed`), {
              orderId: mainOrderId,
              sellerOrderId: s.sellerOrderId,
              requestId: reqId,
              customerId: input.customerId,
              sellerId: s.sellerId,
              assignedPartnerId: null,
              status: 'payment_confirmed',
              note:
                input.paymentMethod === 'cod'
                  ? 'Cash on Delivery confirmed.'
                  : input.verifiedOnServer
                    ? 'Online payment verified via Razorpay.'
                    : 'Payment confirmed.',
              updatedBy: input.customerId,
              location: null,
              timestamp: serverTimestamp(),
            });
          }
        }
      }

      // 9. Payment record
      const payId = `pay_${attemptKey}`;
      tx.set(
        doc(db, 'payments', payId),
        stripUndefined({
          orderId: mainOrderId,
          customerId: input.customerId,
          provider: input.paymentMethod,
          providerOrderId: input.razorpayOrderId,
          providerPaymentId: input.razorpayPaymentId,
          amount: total,
          currency: 'INR',
          status: input.paymentStatus,
          verifiedOnServer: Boolean(input.verifiedOnServer),
          createdAt: serverTimestamp(),
        })
      );

      // 10. Clear customer cart atomically ONLY after order writes succeed
      if (cartSnap.exists()) {
        tx.update(cartRef, {
          userId: input.customerId,
          items: [],
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(cartRef, {
          userId: input.customerId,
          items: [],
          updatedAt: serverTimestamp(),
        });
      }
    });

    // Best-effort farmer notifications outside transaction (non-blocking)
    if (!alreadyPlaced) {
      for (const sellerId of groups.keys()) {
        await createNotification(
          sellerId,
          'New order received',
          `Order ${orderNumber} includes items from your store. Open Manage Orders to process.`,
          'order'
        );
      }
    }

    return {
      mainOrderId,
      orderNumber,
      sellerOrderNumbers: finalSellerOrderNumbers,
      deliveryFee: finalShippingFee,
      total: finalTotal,
    };
  } catch (err) {
    const errCode =
      err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string'
        ? (err as { code: string }).code.toLowerCase()
        : '';
    const errMsg = err instanceof Error ? err.message.toLowerCase() : '';
    const isPermErr =
      errCode.includes('permission-denied') ||
      errMsg.includes('permission-denied') ||
      errMsg.includes('missing or insufficient permissions');

    if (isPermErr) {
      const rawCoupon = (input.couponCode || '').trim().toUpperCase().slice(0, 40);
      await diagnoseCheckoutPermissionError(
        input.customerId,
        normalizedItems,
        mainOrderId,
        {
          paymentMethod: input.paymentMethod,
          paymentStatus: input.paymentStatus,
          hasCoupon: Boolean(rawCoupon),
          couponFormatOk: !rawCoupon || /^[A-Za-z0-9_-]{1,40}$/.test(rawCoupon),
          groupCount: groups.size,
          itemCount: normalizedItems.reduce((sum, i) => sum + i.quantity, 0),
          shippingFee: finalShippingFee,
          total: finalTotal,
        }
      ).catch(() => {});
      handleFirestoreError(err, OperationType.WRITE, `orders/${mainOrderId}`);
    }
    throw err;
  }
}

export function subscribeOrdersForAdmin(
  onData: (orders: Order[]) => void,
  onError?: (err: Error) => void,
  max = 100
): Unsubscribe {
  const q = query(collection(db, 'orders'), limit(max));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      console.error('Admin real-time orders listener error:', {
        code: (err as { code?: string })?.code || 'unknown',
        path: 'orders',
      });
      onError?.(new Error(formatFirestoreUserError(err, 'orders')));
    }
  );
}

export function subscribeSellerOrdersForAdmin(
  onData: (sellerOrders: SellerOrder[]) => void,
  onError?: (err: Error) => void,
  max = 200
): Unsubscribe {
  const q = query(collection(db, 'sellerOrders'), limit(max));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SellerOrder, 'id'>) }))
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      console.error('Admin real-time sellerOrders listener error:', {
        code: (err as { code?: string })?.code || 'unknown',
        path: 'sellerOrders',
      });
      onError?.(new Error(formatFirestoreUserError(err, 'sellerOrders')));
    }
  );
}

export async function createNotification(
  userId: string,
  title: string,
  message: string,
  type: string
): Promise<void> {
  try {
    const id = makeSafeId('ntf');
    await setDoc(doc(db, 'notifications', id), {
      userId,
      title: title.slice(0, 120),
      message: message.slice(0, 400),
      type: type.slice(0, 40),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking
  }
}

// ------------------------------------------------------------------
// Role-Scoped Order / Shipment / Commission / Payout Reads
// ------------------------------------------------------------------

export async function fetchCustomerOrders(customerId: string): Promise<Order[]> {
  try {
    const q = query(collection(db, 'orders'), where('customerId', '==', customerId), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'orders');
  }
}

export async function fetchCustomerSellerOrders(customerId: string): Promise<SellerOrder[]> {
  try {
    const q = query(collection(db, 'sellerOrders'), where('customerId', '==', customerId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SellerOrder, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sellerOrders');
  }
}

export async function fetchFarmerSellerOrders(sellerId: string): Promise<SellerOrder[]> {
  try {
    const q = query(collection(db, 'sellerOrders'), where('sellerId', '==', sellerId), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SellerOrder, 'id'>) }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sellerOrders');
  }
}

export async function fetchFarmerCommissions(sellerId: string): Promise<CommissionRecord[]> {
  try {
    const q = query(collection(db, 'commissions'), where('sellerId', '==', sellerId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommissionRecord, 'id'>) }));
  } catch {
    return [];
  }
}

export async function fetchFarmerPayouts(sellerId: string): Promise<PayoutRecord[]> {
  try {
    const q = query(collection(db, 'payouts'), where('sellerId', '==', sellerId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PayoutRecord, 'id'>) }));
  } catch {
    return [];
  }
}

export async function fetchCustomerShipments(customerId: string): Promise<ShipmentRecord[]> {
  try {
    const q = query(collection(db, 'shipments'), where('customerId', '==', customerId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ShipmentRecord, 'id'>) }));
  } catch {
    return [];
  }
}

export async function fetchPartnerShipments(partnerId: string): Promise<ShipmentRecord[]> {
  try {
    const q = query(collection(db, 'shipments'), where('deliveryPartnerId', '==', partnerId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ShipmentRecord, 'id'>) }));
  } catch {
    return [];
  }
}

export async function fetchUserNotifications(userId: string): Promise<NotificationItem[]> {
  try {
    const q = query(collection(db, 'notifications'), where('userId', '==', userId), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } catch {
    return [];
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch {
    // Non-blocking
  }
}

export async function updateSellerOrderStatus(
  sellerOrderId: string,
  status: OrderStatus,
  extra?: { cancellationReason?: string; returnReason?: string }
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'sellerOrders', sellerOrderId),
      stripUndefined({
        status,
        cancellationReason: extra?.cancellationReason,
        returnReason: extra?.returnReason,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sellerOrders/${sellerOrderId}`);
  }
}

export async function updateShipmentStatus(
  shipment: ShipmentRecord,
  newStatus: OrderStatus,
  note: string
): Promise<void> {
  const nextHistory = [
    ...(shipment.history || []),
    {
      status: newStatus,
      note: note.slice(0, 180),
      timestamp: new Date().toISOString(),
    },
  ].slice(-30);

  try {
    await updateDoc(doc(db, 'shipments', shipment.id), {
      status: newStatus,
      history: nextHistory,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'sellerOrders', shipment.sellerOrderId), {
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shipments/${shipment.id}`);
  }
}

// ------------------------------------------------------------------
// Delivery Partner Onboarding
// ------------------------------------------------------------------

export async function submitDeliveryPartnerApplication(
  userId: string,
  data: { fullName: string; phone: string; vehicleType: string; state: string; district: string }
): Promise<void> {
  try {
    const partnerRef = doc(db, 'deliveryPartners', userId);
    const existing = await getDoc(partnerRef);
    if (!existing.exists()) {
      await setDoc(partnerRef, {
        userId,
        fullName: data.fullName.slice(0, 120),
        phone: data.phone.slice(0, 20),
        vehicleType: data.vehicleType.slice(0, 40),
        state: data.state.slice(0, 80),
        district: data.district.slice(0, 80),
        verificationStatus: 'pending',
        isAvailable: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `deliveryPartners/${userId}`);
  }
}

export async function fetchOwnDeliveryPartner(userId: string): Promise<DeliveryPartner | null> {
  try {
    const snap = await getDoc(doc(db, 'deliveryPartners', userId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<DeliveryPartner, 'id'>) };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------
// Reviews & Support Tickets
// ------------------------------------------------------------------

export async function submitReview(
  product: Product,
  customerId: string,
  customerName: string,
  rating: number,
  comment: string,
  options?: {
    orderId?: string;
    sellerOrderId?: string;
    images?: string[];
    verifiedPurchase?: boolean;
  }
): Promise<void> {
  // Deterministic ID prevents duplicate reviews per customer/order/product item
  const reviewKey = options?.sellerOrderId
    ? `rev_${customerId.slice(0, 12)}_${options.sellerOrderId.slice(0, 14)}_${product.id.slice(0, 16)}`
        .replace(/[^a-zA-Z0-9_-]/g, '')
    : makeSafeId('rev');

  if (options?.sellerOrderId) {
    const existing = await getDoc(doc(db, 'reviews', reviewKey));
    if (existing.exists()) {
      throw new Error('You have already submitted a review for this purchased order item.');
    }
  }

  try {
    await setDoc(
      doc(db, 'reviews', reviewKey),
      stripUndefined({
        productId: product.id,
        customerId,
        customerName: customerName.slice(0, 120),
        orderId: options?.orderId,
        sellerOrderId: options?.sellerOrderId,
        rating: Math.max(1, Math.min(5, Math.round(rating))),
        comment: comment.trim().slice(0, 800),
        images: options?.images?.slice(0, 4),
        verifiedPurchase: Boolean(options?.verifiedPurchase),
        createdAt: serverTimestamp(),
      })
    );
    const newCount = (product.reviewCount || 0) + 1;
    const newAvg = Number(
      (((product.rating || 0) * (product.reviewCount || 0) + rating) / newCount).toFixed(1)
    );
    await updateDoc(doc(db, 'products', product.id), {
      rating: Math.min(5, newAvg),
      reviewCount: newCount,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('already submitted')) throw err;
    handleFirestoreError(err, OperationType.CREATE, `reviews/${reviewKey}`);
  }
}

export async function createSupportTicket(
  userId: string,
  userName: string,
  subject: string,
  message: string,
  meta?: {
    ticketCode?: string;
    category?: SupportTicket['category'];
    orderId?: string;
    routedTo?: string;
  }
): Promise<string> {
  const id = makeSafeId('tkt');
  const ticketCode = meta?.ticketCode || `SUP-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  try {
    await setDoc(
      doc(db, 'supportTickets', id),
      stripUndefined({
        ticketCode,
        category: meta?.category || 'general',
        orderId: meta?.orderId,
        routedTo: meta?.routedTo || 'admin',
        userId,
        userName: userName.slice(0, 120),
        subject: subject.trim().slice(0, 160),
        message: message.trim().slice(0, 1500),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    return ticketCode;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `supportTickets/${id}`);
  }
}

export async function cancelSellerOrderWithNotifications(
  so: SellerOrder,
  mainOrder: Order,
  reason: string
): Promise<{ refundInitiated: boolean; refundNote: string }> {
  const cleanReason = reason.trim().slice(0, 300) || 'Cancelled by customer';
  if (so.status !== 'Pending Payment' && so.status !== 'Confirmed') {
    throw new Error(`Orders in "${so.status}" status can no longer be cancelled.`);
  }

  // Update seller order status to Cancelled with reason
  await updateDoc(doc(db, 'sellerOrders', so.id), {
    status: 'Cancelled',
    cancellationReason: cleanReason,
    updatedAt: serverTimestamp(),
  });

  // Notify farmer
  await createNotification(
    so.sellerId,
    `Order cancelled · ${so.sellerOrderNumber}`,
    `Customer cancelled order ${so.sellerOrderNumber}. Reason: ${cleanReason}`,
    'order_cancelled'
  );

  // Notify assigned delivery partner if any
  if (so.deliveryPartnerId) {
    await createNotification(
      so.deliveryPartnerId,
      `Delivery cancelled · ${so.sellerOrderNumber}`,
      `Order ${so.sellerOrderNumber} was cancelled by the customer. Do not proceed with pickup.`,
      'delivery_cancelled'
    );
  }

  // Best-effort stock restore & prepaid refund check via backend API
  let refundInitiated = false;
  let refundNote = 'No prepaid refund needed for Cash on Delivery.';

  if (mainOrder.paymentMethod === 'razorpay' && mainOrder.paymentStatus === 'paid') {
    try {
      const token = await auth.currentUser?.getIdToken();
      const resp = await fetch('/api/orders/cancel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          orderId: mainOrder.id,
          sellerOrderId: so.id,
          reason: cleanReason,
          razorpayPaymentId: mainOrder.razorpayPaymentId,
          amountInRupees: so.subtotal,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        refundStatus?: string;
        message?: string;
      };
      if (resp.ok && data.refundStatus === 'initiated') {
        refundInitiated = true;
        refundNote = data.message || 'Refund initiated with payment provider. Pending confirmation.';
      } else {
        refundNote =
          data.message ||
          'Refund request queued for admin/provider verification. You will be notified once confirmed.';
      }
    } catch {
      refundNote =
        'Refund request queued for payment provider verification. Status stays pending until confirmed.';
    }
  }

  return { refundInitiated, refundNote };
}

export async function fetchUserTickets(userId: string): Promise<SupportTicket[]> {
  try {
    const q = query(collection(db, 'supportTickets'), where('userId', '==', userId), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicket, 'id'>) }));
  } catch {
    return [];
  }
}

// ------------------------------------------------------------------
// Admin Operations & Audit Trail
// ------------------------------------------------------------------

export async function writeAuditLog(
  action: string,
  entityType: string,
  entityId: string,
  summary: string
): Promise<void> {
  const u = auth.currentUser;
  if (!u) return;
  try {
    const id = makeSafeId('aud');
    await setDoc(doc(db, 'auditLogs', id), {
      actorUid: u.uid,
      actorEmail: (u.email || 'admin@agrimart.in').slice(0, 160),
      action: action.slice(0, 80),
      entityType: entityType.slice(0, 60),
      entityId: entityId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'system',
      summary: summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking
  }
}

export async function fetchAdminCollection<T extends DocumentData>(
  colName: string,
  max = 100
): Promise<Array<T & { id: string }>> {
  try {
    const snap = await getDocs(query(collection(db, colName), limit(max)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
  } catch (err) {
    console.warn(`Admin fetch failed for ${colName}:`, err);
    return [];
  }
}

export function subscribeFarmerProfilesForAdmin(
  onData: (farmers: Array<FarmerProfile & { id: string }>) => void,
  onError?: (error: Error) => void,
  max = 200
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'farmerProfiles'), limit(max)),
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data() as FarmerProfile;
        return { id: d.id, ...data, userId: data.userId || d.id };
      });
      onData(list);
    },
    (err) => {
      console.error('Admin real-time farmerProfiles listener error:', err);
      onError?.(new Error(formatFirestoreUserError(err, 'farmerProfiles')));
    }
  );
}

export function subscribeUsersForAdmin(
  onData: (users: Array<UserProfile & { id: string }>) => void,
  onError?: (error: Error) => void,
  max = 200
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'users'), limit(max)),
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data() as UserProfile;
        return { id: d.id, ...data, uid: data.uid || d.id };
      });
      onData(list);
    },
    (err) => {
      console.error('Admin real-time users listener error:', err);
      onError?.(new Error(formatFirestoreUserError(err, 'users')));
    }
  );
}

export function subscribeDeliveryPartnersForAdmin(
  onData: (partners: Array<DeliveryPartner>) => void,
  onError?: (error: Error) => void,
  max = 200
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'deliveryPartners'), limit(max)),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Omit<DeliveryPartner, 'id'>;
          return {
            id: d.id,
            ...data,
            userId: data.userId || d.id,
          };
        })
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      onData(list);
    },
    (err) => {
      const code =
        err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string'
          ? (err as { code: string }).code
          : 'unknown';
      console.error('Admin real-time deliveryPartners listener error:', { code, path: 'deliveryPartners' });
      onError?.(new Error(formatFirestoreUserError(err, 'deliveryPartners')));
    }
  );
}

export async function adminSetFarmerVerification(
  farmer: FarmerProfile,
  status: VerificationStatus,
  adminNote: string
): Promise<void> {
  const targetUid = farmer.userId;
  try {
    const profileRef = doc(db, 'farmerProfiles', targetUid);
    const storeRef = doc(db, 'stores', targetUid);
    const storeSnap = await getDoc(storeRef);

    const batch = writeBatch(db);
    batch.update(profileRef, {
      verificationStatus: status,
      adminNote: adminNote.slice(0, 300),
      updatedAt: serverTimestamp(),
    });

    if (storeSnap.exists()) {
      batch.update(storeRef, {
        approved: status === 'approved',
        updatedAt: serverTimestamp(),
      });
    } else if (
      status === 'approved' &&
      farmer.farmName &&
      farmer.farmName.trim().length >= 2 &&
      farmer.state &&
      farmer.district &&
      farmer.farmType
    ) {
      batch.set(
        storeRef,
        stripUndefined({
          sellerId: targetUid,
          storeName: farmer.farmName.slice(0, 120),
          ownerName: (farmer.fullName || 'Farmer').slice(0, 120),
          description: `${farmer.farmType} located in ${farmer.village || farmer.district}, ${farmer.district}, ${farmer.state}.`.slice(0, 600),
          state: farmer.state.slice(0, 80),
          district: farmer.district.slice(0, 80),
          village: farmer.village ? farmer.village.slice(0, 80) : undefined,
          farmType: farmer.farmType.slice(0, 60),
          approved: true,
          rating: 0,
          productCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    await batch.commit();

    await writeAuditLog(
      `farmer_${status}`,
      'farmerProfiles',
      targetUid,
      `Set ${farmer.farmName} verification status to ${status}.`
    );
    try {
      await createNotification(
        targetUid,
        `Seller application ${status}`,
        adminNote || `Your farm store "${farmer.farmName}" status is now ${status}.`,
        'verification'
      );
    } catch {
      // Non-blocking: verification status update is already committed
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `farmerProfiles/${targetUid}`);
  }
}

export async function adminSetDeliveryPartnerStatus(
  partner: DeliveryPartner,
  status: VerificationStatus
): Promise<void> {
  const allowed: VerificationStatus[] = ['pending', 'approved', 'rejected', 'suspended'];
  if (!allowed.includes(status)) {
    throw new Error('Invalid delivery partner verification status.');
  }
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    throw new Error('Please sign in with your verified administrator account to update delivery partners.');
  }
  const targetId = partner.id || partner.userId;
  try {
    await updateDoc(doc(db, 'deliveryPartners', targetId), {
      verificationStatus: status,
      updatedAt: serverTimestamp(),
    });
    try {
      await writeAuditLog(
        `delivery_${status}`,
        'deliveryPartners',
        targetId,
        `Set delivery partner ${partner.fullName || targetId} to ${status}.`
      );
    } catch {
      // Non-blocking: partner verification status update is already committed
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `deliveryPartners/${targetId}`);
  }
}

export async function adminAssignDeliveryPartner(
  sellerOrder: SellerOrder,
  shipment: ShipmentRecord | undefined,
  partner: DeliveryPartner
): Promise<void> {
  try {
    await updateDoc(doc(db, 'sellerOrders', sellerOrder.id), {
      deliveryPartnerId: partner.userId,
      deliveryPartnerName: partner.fullName.slice(0, 120),
      deliveryPartnerPhone: partner.phone.slice(0, 20),
      updatedAt: serverTimestamp(),
    });
    if (shipment) {
      await updateDoc(doc(db, 'shipments', shipment.id), {
        deliveryPartnerId: partner.userId,
        deliveryPartnerName: partner.fullName.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
    }

    // Keep matching deliveryRequest & assignment synced if present
    const dreqSnap = await getDocs(
      query(
        collection(db, 'deliveryRequests'),
        where('sellerOrderId', '==', sellerOrder.id),
        limit(1)
      )
    );
    let requestId: string | undefined;
    if (!dreqSnap.empty) {
      const reqDoc = dreqSnap.docs[0];
      requestId = reqDoc.id;
      await updateDoc(doc(db, 'deliveryRequests', reqDoc.id), {
        assignedPartnerId: partner.userId,
        assignedPartnerName: partner.fullName.slice(0, 120),
        assignedPartnerPhone: partner.phone.slice(0, 20),
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'deliveryAssignments', reqDoc.id), {
        requestId: reqDoc.id,
        orderId: sellerOrder.mainOrderId,
        sellerOrderId: sellerOrder.id,
        partnerId: partner.userId,
        partnerName: partner.fullName.slice(0, 120),
        partnerPhone: partner.phone.slice(0, 20),
        customerId: sellerOrder.customerId,
        sellerId: sellerOrder.sellerId,
        storeName: sellerOrder.storeName.slice(0, 120),
        deliveryFee: Number((reqDoc.data() as { deliveryFee?: number }).deliveryFee || 0),
        status: 'accepted',
        acceptedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'orders', sellerOrder.mainOrderId), {
        assignedPartnerId: partner.userId,
        assignedPartnerName: partner.fullName.slice(0, 120),
        assignedPartnerPhone: partner.phone.slice(0, 20),
        deliveryStatus: 'accepted',
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'trackingEvents', makeSafeId('trk')), {
        orderId: sellerOrder.mainOrderId,
        sellerOrderId: sellerOrder.id,
        requestId: reqDoc.id,
        customerId: sellerOrder.customerId,
        sellerId: sellerOrder.sellerId,
        assignedPartnerId: partner.userId,
        status: 'accepted',
        note: `Admin assigned ${partner.fullName} to deliver your order.`,
        updatedBy: auth.currentUser?.uid || partner.userId,
        location: null,
        timestamp: serverTimestamp(),
      });
    }

    await writeAuditLog(
      'assign_delivery',
      'sellerOrders',
      sellerOrder.id,
      `Assigned ${partner.fullName} to ${sellerOrder.sellerOrderNumber}.`
    );
    const notifId = makeSafeId('ntf');
    await setDoc(
      doc(db, 'notifications', notifId),
      stripUndefined({
        userId: partner.userId,
        title: 'New delivery assigned',
        message: `Pickup from ${sellerOrder.storeName} for order ${sellerOrder.sellerOrderNumber}.`,
        type: 'delivery_request',
        read: false,
        orderId: sellerOrder.mainOrderId,
        deliveryRequestId: requestId,
        pickupLocation: shipment?.pickupLocation || sellerOrder.storeName,
        deliveryLocation: `${sellerOrder.shippingAddress.city}, ${sellerOrder.shippingAddress.district}, ${sellerOrder.shippingAddress.state}`,
        actionRequired: true,
        status: 'unread',
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sellerOrders/${sellerOrder.id}`);
  }
}

export async function adminUpdateUserRoleOrStatus(
  user: UserProfile,
  patch: Partial<Pick<UserProfile, 'role' | 'status'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(
      'user_update',
      'users',
      user.uid,
      `Updated user ${user.email}: ${JSON.stringify(patch)}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export interface AdminDeleteUserResult {
  ok: boolean;
  targetUid: string;
  role: string;
  archivedProducts: number;
  deletedFromAuth: boolean;
  deletedFromFirestore: boolean;
}

export async function adminDeleteUserAccount(
  targetUid: string,
  reason: string
): Promise<AdminDeleteUserResult> {
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    throw new Error('Please provide a reason for deletion (at least 3 characters).');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in as an administrator before deleting an account.');
  }

  // 1) Try Spark-tier compatible Express/Node backend endpoint first
  let serverFallbackReason = '';
  try {
    const idToken = await currentUser.getIdToken(true);
    const resp = await fetch('/api/admin/users/delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ targetUid, reason: cleanReason.slice(0, 400) }),
    });
    const payload = (await resp.json().catch(() => null)) as
      | (AdminDeleteUserResult & { error?: string })
      | null;

    if (resp.ok && payload?.ok && payload.deletedFromAuth && payload.deletedFromFirestore) {
      return payload;
    }
    if (resp.status !== 503 && resp.status !== 404) {
      throw new Error(
        payload?.error || `Account deletion rejected by server (HTTP ${resp.status}).`
      );
    }
    serverFallbackReason = payload?.error || 'Server service account is not configured.';
  } catch (err) {
    // Re-throw explicit validation/permission/conflict errors from /api/admin/users/delete
    if (
      err instanceof Error &&
      !err.message.toLowerCase().includes('failed to fetch') &&
      !err.message.toLowerCase().includes('networkerror')
    ) {
      throw err;
    }
    serverFallbackReason = 'Server API endpoint is unreachable.';
  }

  // 2) Fall back to deployed 2nd-gen Firebase Cloud Function (`asia-south1`)
  const callable = httpsCallable<
    { targetUid: string; reason: string },
    AdminDeleteUserResult
  >(functions, 'adminDeleteUserAccount');

  try {
    const res = await callable({ targetUid, reason: cleanReason.slice(0, 400) });
    if (!res.data?.ok || !res.data?.deletedFromAuth || !res.data?.deletedFromFirestore) {
      throw new Error('Account deletion did not complete across both Auth and Firestore.');
    }
    return res.data;
  } catch (err) {
    const code = (err as { code?: string } | null)?.code || '';
    const message = err instanceof Error ? err.message : 'Permanent account deletion failed.';
    const lower = message.toLowerCase();
    if (
      code === 'functions/not-found' ||
      code === 'functions/unavailable' ||
      code === 'functions/internal' ||
      lower === 'internal' ||
      lower.includes('cors') ||
      lower.includes('404')
    ) {
      throw new Error(
        'Permanent account deletion backend is not active yet. Neither Firebase Cloud Function "adminDeleteUserAccount" (project tangential-yew-pdrm3, region asia-south1 — requires Blaze plan) nor server env FIREBASE_SERVICE_ACCOUNT_JSON (Spark-tier alternative) is configured. No account data was deleted.'
      );
    }
    throw new Error(serverFallbackReason && lower === 'unknown' ? serverFallbackReason : message);
  }
}

const DEFAULT_CATEGORY_IDS = new Set(DEFAULT_CATEGORIES.map((c) => c.id));
export const CATEGORY_DELETE_ASSOCIATED_ERROR =
  'Reassign the associated products before deleting this category.';
export const CATEGORY_DELETE_FAILED_ERROR =
  'Unable to delete category. Please try again.';

export async function countProductsInCategory(
  categoryId: string,
  categoryName?: string
): Promise<number> {
  const cleanId = categoryId.trim();
  const cleanName = (categoryName || '').trim();
  const matchedIds = new Set<string>();

  const queries = [
    query(collection(db, 'products'), where('categoryId', '==', cleanId), limit(500)),
  ];
  if (cleanName) {
    queries.push(
      query(collection(db, 'products'), where('categoryName', '==', cleanName), limit(500))
    );
  }

  const snaps = await Promise.all(queries.map((q) => getDocs(q)));
  for (const snap of snaps) {
    for (const d of snap.docs) {
      matchedIds.add(d.id);
    }
  }
  return matchedIds.size;
}

export async function adminSaveCategory(category: Category): Promise<void> {
  const id = category.id.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'categories', id),
      stripUndefined({
        name: category.name.slice(0, 80),
        slug: category.slug.slice(0, 80),
        description: category.description ? category.description.slice(0, 300) : undefined,
        imageUrl: category.imageUrl ? category.imageUrl.slice(0, 500) : undefined,
        subcategories: (category.subcategories || []).slice(0, 25),
        active: category.active,
        sortOrder: Number(category.sortOrder || 1),
      })
    );
    // Clear any tombstone if an admin intentionally re-creates a previously deleted default category
    if (DEFAULT_CATEGORY_IDS.has(id)) {
      batch.delete(doc(db, 'deletedCategories', id));
    }
    await batch.commit();
    await writeAuditLog('save_category', 'categories', id, `Saved category ${category.name}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `categories/${id}`);
  }
}

export async function adminDeleteCategory(
  categoryId: string,
  categoryName?: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    throw new Error(CATEGORY_DELETE_FAILED_ERROR);
  }
  const id = categoryId.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
    throw new Error(CATEGORY_DELETE_FAILED_ERROR);
  }

  let associatedCount = 0;
  try {
    associatedCount = await countProductsInCategory(id, categoryName);
  } catch (err) {
    console.error('Failed to verify associated products before category delete:', err instanceof Error ? err.message : err);
    throw new Error(CATEGORY_DELETE_FAILED_ERROR);
  }

  if (associatedCount > 0) {
    throw new Error(CATEGORY_DELETE_ASSOCIATED_ERROR);
  }

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'categories', id));
    if (DEFAULT_CATEGORY_IDS.has(id)) {
      batch.set(doc(db, 'deletedCategories', id), {
        categoryId: id,
        deletedBy: currentUser.uid,
        deletedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    const code =
      err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string'
        ? (err as { code: string }).code
        : 'unknown';
    console.error(
      'Category delete failed:',
      JSON.stringify({ code, path: `categories/${id}`, userId: currentUser.uid })
    );
    throw new Error(CATEGORY_DELETE_FAILED_ERROR);
  }

  await writeAuditLog(
    'delete_category',
    'categories',
    id,
    `Deleted category ${categoryName || id}`
  ).catch(() => undefined);
}

export async function adminSaveSettings(settings: MarketplaceSettings): Promise<void> {
  try {
    await setDoc(
      doc(db, 'settings', 'marketplace'),
      stripUndefined({
        commissionRatePercent: Number(settings.commissionRatePercent),
        codEnabled: Boolean(settings.codEnabled),
        freeShippingThreshold: Number(settings.freeShippingThreshold),
        defaultShippingFee: Number(settings.defaultShippingFee),
        taxRatePercent: Number(settings.taxRatePercent),
        heroTitle: settings.heroTitle?.slice(0, 120),
        heroSubtitle: settings.heroSubtitle?.slice(0, 240),
        promoBanner: settings.promoBanner?.slice(0, 160),
        supportEmail: settings.supportEmail?.slice(0, 160),
        supportPhone: settings.supportPhone?.slice(0, 30),
        updatedAt: serverTimestamp(),
      })
    );
    await writeAuditLog(
      'update_settings',
      'settings',
      'marketplace',
      `Updated commission to ${settings.commissionRatePercent}%, COD=${settings.codEnabled}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/marketplace');
  }
}

export async function adminSaveCoupon(coupon: Coupon): Promise<void> {
  const id = coupon.code.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  try {
    await setDoc(
      doc(db, 'coupons', id),
      stripUndefined({
        code: id.slice(0, 40),
        discountType: coupon.discountType,
        discountValue: Number(coupon.discountValue),
        minOrder: Number(coupon.minOrder),
        maxDiscount: Number(coupon.maxDiscount),
        active: Boolean(coupon.active),
        description: coupon.description?.slice(0, 160),
      })
    );
    await writeAuditLog('save_coupon', 'coupons', id, `Saved coupon ${id}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `coupons/${id}`);
  }
}

export async function adminCreatePayout(
  sellerId: string,
  storeName: string,
  amount: number,
  period: string,
  method: string,
  note: string
): Promise<void> {
  const id = makeSafeId('po');
  try {
    await setDoc(
      doc(db, 'payouts', id),
      stripUndefined({
        sellerId,
        storeName: storeName.slice(0, 120),
        amount: Number(amount),
        period: period.slice(0, 60),
        method: method.slice(0, 40),
        status: 'pending',
        note: note ? note.slice(0, 300) : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await writeAuditLog(
      'create_payout',
      'payouts',
      id,
      `Recorded pending payout ₹${amount} for ${storeName} (${period}).`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `payouts/${id}`);
  }
}

export async function adminUpdatePayoutStatus(
  payoutId: string,
  status: PayoutRecord['status'],
  referenceId?: string
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'payouts', payoutId),
      stripUndefined({
        status,
        referenceId: referenceId ? referenceId.slice(0, 100) : undefined,
        updatedAt: serverTimestamp(),
      })
    );
    await writeAuditLog('update_payout', 'payouts', payoutId, `Marked payout ${status}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payouts/${payoutId}`);
  }
}

export async function adminReplyTicket(
  ticketId: string,
  status: SupportTicket['status'],
  adminReply: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'supportTickets', ticketId), {
      status,
      adminReply: adminReply.slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `supportTickets/${ticketId}`);
  }
}

export async function adminProcessRefund(order: Order): Promise<void> {
  try {
    await updateDoc(doc(db, 'orders', order.id), {
      paymentStatus: 'refunded',
      orderStatus: 'Refunded',
      updatedAt: serverTimestamp(),
    });
    for (const soId of order.sellerOrderIds || []) {
      await updateDoc(doc(db, 'sellerOrders', soId), {
        status: 'Refunded',
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog(
      'process_refund',
      'orders',
      order.id,
      `Marked order ${order.orderNumber} refunded (manual gateway settlement required).`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
  }
}

// ------------------------------------------------------------------
// Optional Development Starter Catalog Seeder (Explicit Admin Action ONLY)
// ------------------------------------------------------------------

export async function seedStarterCatalog(): Promise<{ stores: number; products: number; categories: number }> {
  // 1. Seed agriculture categories, skipping any default categories explicitly deleted by an admin
  const [deletedSnap, existingCatSnap] = await Promise.all([
    getDocs(query(collection(db, 'deletedCategories'), limit(100))).catch(() => null),
    getDocs(query(collection(db, 'categories'), limit(100))).catch(() => null),
  ]);
  const deletedCategoryIds = new Set<string>(deletedSnap ? deletedSnap.docs.map((d) => d.id) : []);
  const existingCategoryIds = new Set<string>(
    existingCatSnap ? existingCatSnap.docs.map((d) => d.id) : []
  );

  let seededCategories = 0;
  for (const cat of DEFAULT_CATEGORIES) {
    if (deletedCategoryIds.has(cat.id) || existingCategoryIds.has(cat.id)) {
      continue;
    }
    await setDoc(doc(db, 'categories', cat.id), {
      name: cat.name,
      slug: cat.slug,
      description: cat.description || '',
      imageUrl: cat.imageUrl || AGRIMART_IMAGES.heroHarvest,
      subcategories: cat.subcategories || [],
      active: true,
      sortOrder: cat.sortOrder,
    });
    seededCategories += 1;
  }

  // 2. Seed default marketplace settings
  await setDoc(doc(db, 'settings', 'marketplace'), {
    commissionRatePercent: 5,
    codEnabled: true,
    freeShippingThreshold: 999,
    defaultShippingFee: 60,
    taxRatePercent: 5,
    heroTitle: 'Fresh harvests, direct from verified Indian farms',
    heroSubtitle:
      'Shop heirloom grains, single-origin spices, raw honey, dairy, and daily vegetables straight from independent growers across India.',
    promoBanner: 'Free farm-to-door delivery on orders above ₹999 · Verified farmers across India',
    supportEmail: 'support@agrimart.in',
    supportPhone: '+91 1800 120 4500',
    updatedAt: serverTimestamp(),
  });

  // 3. Seed welcome coupon
  await setDoc(doc(db, 'coupons', 'HARVEST10'), {
    code: 'HARVEST10',
    discountType: 'percent',
    discountValue: 10,
    minOrder: 500,
    maxDiscount: 250,
    active: true,
    description: '10% off up to ₹250 on orders above ₹500',
  });

  // 4. Seed 3 approved partner stores
  const starterStores = [
    {
      id: 'store_cauvery_organics',
      sellerId: 'store_cauvery_organics',
      storeName: 'Cauvery Heritage Farms',
      ownerName: 'Senthil Murugan',
      description: 'Third-generation paddy, millet, and vegetable growers from the fertile Cauvery delta.',
      state: 'Tamil Nadu',
      district: 'Thanjavur',
      village: 'Thiruvaiyaru',
      farmType: 'Certified Organic Farm',
      approved: true,
      rating: 4.8,
      productCount: 3,
    },
    {
      id: 'store_ratnagiri_orchards',
      sellerId: 'store_ratnagiri_orchards',
      storeName: 'Konkan Sun Orchards',
      ownerName: 'Prakash Kulkarni',
      description: 'Naturally ripened Alphonso mangoes, pomegranates, and coastal plantation produce.',
      state: 'Maharashtra',
      district: 'Ratnagiri',
      village: 'Dapoli',
      farmType: 'Orchard & Horticulture Estate',
      approved: true,
      rating: 4.9,
      productCount: 2,
    },
    {
      id: 'store_wayanad_spice',
      sellerId: 'store_wayanad_spice',
      storeName: 'Malabar Hills Collective',
      ownerName: 'Ananya Nair',
      description: 'Smallholder spice, wild forest honey, and A2 dairy collective in the Western Ghats.',
      state: 'Kerala',
      district: 'Wayanad',
      village: 'Kalpetta',
      farmType: 'Farmer Producer Organisation (FPO)',
      approved: true,
      rating: 4.7,
      productCount: 3,
    },
  ];

  for (const s of starterStores) {
    await setDoc(doc(db, 'stores', s.id), {
      sellerId: s.sellerId,
      storeName: s.storeName,
      ownerName: s.ownerName,
      description: s.description,
      state: s.state,
      district: s.district,
      village: s.village,
      farmType: s.farmType,
      approved: true,
      rating: s.rating,
      productCount: s.productCount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 5. Seed 8 agricultural products across all 3 stores (showcases multi-vendor cart split!)
  const starterProducts = [
    {
      id: 'prod_heirloom_tomato',
      sellerId: 'store_cauvery_organics',
      storeId: 'store_cauvery_organics',
      storeName: 'Cauvery Heritage Farms',
      name: 'Farm-Fresh Country Tomatoes',
      description: 'Naturally vine-ripened tangy Nattu tomatoes picked at dawn without wax coatings or ripening chambers. Ideal for rasam, curries, and chutneys.',
      categoryId: 'fresh-vegetables',
      categoryName: 'Fresh Vegetables',
      images: [AGRIMART_IMAGES.vegetables],
      price: 58,
      mrp: 75,
      unit: 'kg',
      stock: 140,
      minOrderQty: 1,
      maxOrderQty: 20,
      harvestDate: '2026-12-24',
      organic: true,
      state: 'Tamil Nadu',
      district: 'Thanjavur',
      deliveryAvailable: true,
      status: 'active',
      rating: 4.8,
      reviewCount: 42,
      soldCount: 215,
    },
    {
      id: 'prod_aged_basmati',
      sellerId: 'store_cauvery_organics',
      storeId: 'store_cauvery_organics',
      storeName: 'Cauvery Heritage Farms',
      name: 'Traditional Aged Ponni & Basmati Blend',
      description: '12-month naturally aged aromatic long-grain rice milled in small batches to preserve bran nutrients and fluffy separate texture.',
      categoryId: 'rice-and-grains',
      categoryName: 'Rice and Grains',
      images: [AGRIMART_IMAGES.grainsMillets],
      price: 520,
      mrp: 590,
      unit: 'bag (5 kg)',
      stock: 65,
      minOrderQty: 1,
      maxOrderQty: 10,
      harvestDate: '2026-10-15',
      organic: true,
      state: 'Tamil Nadu',
      district: 'Thanjavur',
      deliveryAvailable: true,
      status: 'active',
      rating: 4.9,
      reviewCount: 64,
      soldCount: 310,
    },
    {
      id: 'prod_unpolished_ragi',
      sellerId: 'store_cauvery_organics',
      storeId: 'store_cauvery_organics',
      storeName: 'Cauvery Heritage Farms',
      name: 'Unpolished Finger Millet (Ragi)',
      description: 'Rain-fed whole red ragi grains sun-dried on clean threshing yards and triple-cleaned. Rich in calcium, iron, and slow-release energy.',
      categoryId: 'millets',
      categoryName: 'Millets',
      images: [AGRIMART_IMAGES.grainsMillets],
      price: 115,
      mrp: 140,
      unit: 'kg',
      stock: 90,
      minOrderQty: 1,
      maxOrderQty: 15,
      harvestDate: '2026-11-10',
      organic: true,
      state: 'Tamil Nadu',
      district: 'Thanjavur',
      deliveryAvailable: true,
      status: 'active',
      rating: 4.7,
      reviewCount: 28,
      soldCount: 150,
    },
    {
      id: 'prod_alphonso_mango',
      sellerId: 'store_ratnagiri_orchards',
      storeId: 'store_ratnagiri_orchards',
      storeName: 'Konkan Sun Orchards',
      name: 'GI-Tag Ratnagiri Alphonso Mangoes',
      description: 'Carbide-free hay-ripened Alphonso mangoes hand-harvested from coastal laterite orchards. Rich saffron pulp and unmistakable tropical aroma.',
      categoryId: 'fresh-fruits',
      categoryName: 'Fresh Fruits',
      images: [AGRIMART_IMAGES.fruits],
      price: 780,
      mrp: 920,
      unit: 'dozen',
      stock: 48,
      minOrderQty: 1,
      maxOrderQty: 6,
      harvestDate: '2026-12-22',
      organic: true,
      state: 'Maharashtra',
      district: 'Ratnagiri',
      deliveryAvailable: true,
      status: 'active',
      rating: 4.9,
      reviewCount: 91,
      soldCount: 402,
    },
    {
      id: 'prod_bhagwa_pomegranate',
      sellerId: 'store_ratnagiri_orchards',
      storeId: 'store_ratnagiri_orchards',
      storeName: 'Konkan Sun Orchards',
      name: 'Ruby Bhagwa Pomegranates',
      description: 'Deep-red sweet aril pomegranates packed with antioxidants. Carefully graded and cushioned in ventilated corrugated farm boxes.',
      categoryId: 'fresh-fruits',
      categoryName: 'Fresh Fruits',
      images: [AGRIMART_IMAGES.fruits],
      price: 195,
      mrp: 240,
      unit: 'kg',
      stock: 80,
      minOrderQty: 1,
      maxOrderQty: 12,
      harvestDate: '2026-12-21',
      organic: false,
      state: 'Maharashtra',
      district: 'Ratnagiri',
      deliveryAvailable: true,
      status: 'active',
      rating: 4.6,
      reviewCount: 31,
      soldCount: 168,
    },
    {
      id: 'prod_wild_forest_honey',
      sellerId: 'store_wayanad_spice',
      storeId: 'store_wayanad_spice',
      storeName: 'Malabar Hills Collective',
      name: 'Raw Wildflower Forest Honey',
      description: 'Unheated, unfiltered raw honey ethically harvested from Western Ghats forest flora by tribal beekeeping cooperatives.',
      categoryId: 'honey',
      categoryName: 'Honey',
      images: [AGRIMART_IMAGES.spicesHoney],
      price: 440,
      mrp: 520,
      unit: '500 g',
      stock: 55,
      minOrderQty: 1,
      maxOrderQty: 10,
      harvestDate: '2026-12-01',
      organic: true,
      state: 'Kerala',
      district: 'Wayanad',
      deliveryAvailable: true,
      status: 'active',
      rating: 4.9,
      reviewCount: 53,
      soldCount: 244,
    },
    {
      id: 'prod_wayanad_spices',
      sellerId: 'store_wayanad_spice',
      storeId: 'store_wayanad_spice',
      storeName: 'Malabar Hills Collective',
      name: 'Estate Green Cardamom & Black Pepper Trio',
      description: 'Shade-grown bold 8mm Wayanad green cardamom, Tellicherry black peppercorns, and high-curcumin Lakadong-grade turmeric roots.',
      categoryId: 'spices',
      categoryName: 'Spices',
      images: [AGRIMART_IMAGES.spicesHoney],
      price: 385,
      mrp: 450,
      unit: '250 g',
      stock: 72,
      minOrderQty: 1,
      maxOrderQty: 10,
      harvestDate: '2026-11-28',
      organic: true,
      state: 'Kerala',
      district: 'Wayanad',
      deliveryAvailable: true,
      status: 'active',
      rating: 4.8,
      reviewCount: 37,
      soldCount: 190,
    },
    {
      id: 'prod_a2_ghee_eggs',
      sellerId: 'store_wayanad_spice',
      storeId: 'store_wayanad_spice',
      storeName: 'Malabar Hills Collective',
      name: 'Cultured A2 Bilona Cow Ghee',
      description: 'Hand-churned curd ghee prepared from free-grazing indigenous Malnad Gidda cows. Rich nutty aroma, granular texture, zero preservatives.',
      categoryId: 'dairy-products',
      categoryName: 'Dairy Products',
      images: [AGRIMART_IMAGES.dairyFarm],
      price: 890,
      mrp: 1050,
      unit: '500 ml',
      stock: 34,
      minOrderQty: 1,
      maxOrderQty: 5,
      harvestDate: '2026-12-20',
      organic: true,
      state: 'Kerala',
      district: 'Wayanad',
      deliveryAvailable: true,
      status: 'active',
      rating: 4.9,
      reviewCount: 46,
      soldCount: 185,
    },
  ];

  for (const p of starterProducts) {
    await setDoc(doc(db, 'products', p.id), {
      ...p,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await writeAuditLog(
    'seed_starter_catalog',
    'settings',
    'marketplace',
    `Seeded ${seededCategories} categories, ${starterStores.length} approved stores, and ${starterProducts.length} starter products.`
  );

  return {
    stores: starterStores.length,
    products: starterProducts.length,
    categories: seededCategories,
  };
}
