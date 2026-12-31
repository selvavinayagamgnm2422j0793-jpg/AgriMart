import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchActiveProducts,
  fetchApprovedStores,
  fetchCategories,
  fetchMarketplaceSettings,
  loadCartFromFirestore,
  loadWishlistFromFirestore,
  subscribeActiveProducts,
  subscribeCategories,
  syncCartToFirestore,
  syncWishlistToFirestore,
} from '../services/marketplaceService';
import type { CartItem, Category, MarketplaceSettings, Product, Store } from '../types';
import { useAuth } from './AuthContext';

export interface ToastMessage {
  id: string;
  title: string;
  tone: 'success' | 'error' | 'info';
}

export interface ServerConfigStatus {
  razorpayConfigured: boolean;
  razorpayKeyId: string | null;
  razorpayMode: 'test' | 'live';
  geminiConfigured: boolean;
  cloudinaryConfigured?: boolean;
}

interface MarketplaceContextValue {
  categories: Category[];
  products: Product[];
  stores: Store[];
  settings: MarketplaceSettings;
  loadingCatalog: boolean;
  cart: CartItem[];
  cartCount: number;
  cartSubtotal: number;
  wishlist: string[];
  selectedState: string;
  setSelectedState: (state: string) => void;
  cartDrawerOpen: boolean;
  setCartDrawerOpen: (open: boolean) => void;
  assistantOpen: boolean;
  setAssistantOpen: (open: boolean) => void;
  serverStatus: ServerConfigStatus;
  toasts: ToastMessage[];
  pushToast: (title: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
  refreshCatalog: () => Promise<void>;
  addToCart: (product: Product, qty?: number) => void;
  updateCartQty: (productId: string, qty: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  toggleWishlist: (productId: string) => void;
}

const DEFAULT_SETTINGS: MarketplaceSettings = {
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

const CART_STORAGE_KEY = 'agrimart_guest_cart';
const WISHLIST_STORAGE_KEY = 'agrimart_guest_wishlist';
const LOCATION_STORAGE_KEY = 'agrimart_delivery_state';

const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

export function MarketplaceProvider({ children }: { children: ReactNode }) {
  const { firebaseUser, authReady } = useAuth();
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [settings, setSettings] = useState<MarketplaceSettings>(DEFAULT_SETTINGS);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(WISHLIST_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [selectedState, setSelectedStateState] = useState<string>(() => {
    try {
      return localStorage.getItem(LOCATION_STORAGE_KEY) || 'All India';
    } catch {
      return 'All India';
    }
  });
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [serverStatus, setServerStatus] = useState<ServerConfigStatus>({
    razorpayConfigured: false,
    razorpayKeyId: null,
    razorpayMode: 'test',
    geminiConfigured: true,
  });

  const pushToast = useCallback((title: string, tone: ToastMessage['tone'] = 'success') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const setSelectedState = useCallback((state: string) => {
    setSelectedStateState(state);
    try {
      localStorage.setItem(LOCATION_STORAGE_KEY, state);
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [cats, prods, strs, stg] = await Promise.all([
        fetchCategories(),
        fetchActiveProducts(80),
        fetchApprovedStores(40),
        fetchMarketplaceSettings(),
      ]);
      setCategories(cats);
      setProducts(prods);
      setStores(strs);
      setSettings(stg);
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
    const unsubCategories = subscribeCategories(
      (cats) => {
        setCategories(cats);
      },
      (err) => {
        console.warn('Marketplace categories live sync warning:', err.message);
      }
    );
    const unsubActiveProducts = subscribeActiveProducts(
      80,
      (prods) => {
        setProducts(prods);
      },
      (err) => {
        console.warn('Marketplace active products live sync warning:', err.message);
      }
    );
    return () => {
      unsubCategories();
      unsubActiveProducts();
    };
  }, [refreshCatalog]);

  useEffect(() => {
    fetch('/api/config/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ServerConfigStatus | null) => {
        if (data) setServerStatus(data);
      })
      .catch(() => {
        // non-fatal
      });
  }, []);

  // Load user-specific cart & wishlist from Firestore on sign-in, clear private state on logout
  const prevUidRef = useState<{ current: string | null }>({ current: null })[0];
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      if (prevUidRef.current) {
        setCart([]);
        setWishlist([]);
        setCartDrawerOpen(false);
        setAssistantOpen(false);
        try {
          localStorage.removeItem(CART_STORAGE_KEY);
          localStorage.removeItem(WISHLIST_STORAGE_KEY);
        } catch {
          // ignore
        }
        prevUidRef.current = null;
      }
      return;
    }
    prevUidRef.current = firebaseUser.uid;
    let active = true;
    (async () => {
      const [remoteCart, remoteWishlist] = await Promise.all([
        loadCartFromFirestore(firebaseUser.uid),
        loadWishlistFromFirestore(firebaseUser.uid),
      ]);
      if (!active) return;
      if (remoteCart.length > 0) {
        setCart(remoteCart);
      } else if (cart.length > 0) {
        await syncCartToFirestore(firebaseUser.uid, cart);
      }
      if (remoteWishlist.length > 0) {
        setWishlist(remoteWishlist);
      } else if (wishlist.length > 0) {
        await syncWishlistToFirestore(firebaseUser.uid, wishlist);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, firebaseUser?.uid]);

  // Persist cart changes locally and to Firestore
  const persistCart = useCallback(
    (next: CartItem[]) => {
      setCart(next);
      try {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (firebaseUser) {
        void syncCartToFirestore(firebaseUser.uid, next);
      }
    },
    [firebaseUser]
  );

  const persistWishlist = useCallback(
    (next: string[]) => {
      setWishlist(next);
      try {
        localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (firebaseUser) {
        void syncWishlistToFirestore(firebaseUser.uid, next);
      }
    },
    [firebaseUser]
  );

  const addToCart = useCallback(
    (product: Product, qty = 1) => {
      if (product.stock <= 0) {
        pushToast(`${product.name} is currently out of stock.`, 'error');
        return;
      }
      const existing = cart.find((c) => c.productId === product.id);
      const maxAllowed = Math.min(product.stock, product.maxOrderQty || product.stock);
      const nextQty = Math.min(maxAllowed, (existing?.quantity || 0) + qty);
      const nextCart = existing
        ? cart.map((c) => (c.productId === product.id ? { ...c, quantity: nextQty, maxQty: maxAllowed } : c))
        : [
            ...cart,
            {
              productId: product.id,
              sellerId: product.sellerId,
              storeId: product.storeId,
              storeName: product.storeName,
              name: product.name,
              price: product.price,
              unit: product.unit,
              image: product.images[0] || '',
              quantity: Math.max(product.minOrderQty || 1, Math.min(maxAllowed, qty)),
              maxQty: maxAllowed,
              state: product.state,
              district: product.district,
            },
          ];
      persistCart(nextCart);
      pushToast(`Added ${product.name} to cart`, 'success');
    },
    [cart, persistCart, pushToast]
  );

  const updateCartQty = useCallback(
    (productId: string, qty: number) => {
      if (qty <= 0) {
        persistCart(cart.filter((c) => c.productId !== productId));
        return;
      }
      persistCart(
        cart.map((c) =>
          c.productId === productId ? { ...c, quantity: Math.min(c.maxQty || 99, qty) } : c
        )
      );
    },
    [cart, persistCart]
  );

  const removeFromCart = useCallback(
    (productId: string) => {
      persistCart(cart.filter((c) => c.productId !== productId));
    },
    [cart, persistCart]
  );

  const clearCart = useCallback(() => {
    persistCart([]);
  }, [persistCart]);

  const toggleWishlist = useCallback(
    (productId: string) => {
      const exists = wishlist.includes(productId);
      const next = exists ? wishlist.filter((id) => id !== productId) : [...wishlist, productId];
      persistWishlist(next);
      pushToast(exists ? 'Removed from wishlist' : 'Saved to wishlist', 'info');
    },
    [wishlist, persistWishlist, pushToast]
  );

  const cartCount = useMemo(() => cart.reduce((sum, i) => sum + i.quantity, 0), [cart]);
  const cartSubtotal = useMemo(
    () => Number(cart.reduce((sum, i) => sum + i.price * i.quantity, 0).toFixed(2)),
    [cart]
  );

  const value = useMemo<MarketplaceContextValue>(
    () => ({
      categories,
      products,
      stores,
      settings,
      loadingCatalog,
      cart,
      cartCount,
      cartSubtotal,
      wishlist,
      selectedState,
      setSelectedState,
      cartDrawerOpen,
      setCartDrawerOpen,
      assistantOpen,
      setAssistantOpen,
      serverStatus,
      toasts,
      pushToast,
      dismissToast,
      refreshCatalog,
      addToCart,
      updateCartQty,
      removeFromCart,
      clearCart,
      toggleWishlist,
    }),
    [
      categories,
      products,
      stores,
      settings,
      loadingCatalog,
      cart,
      cartCount,
      cartSubtotal,
      wishlist,
      selectedState,
      setSelectedState,
      cartDrawerOpen,
      assistantOpen,
      serverStatus,
      toasts,
      pushToast,
      dismissToast,
      refreshCatalog,
      addToCart,
      updateCartQty,
      removeFromCart,
      clearCart,
      toggleWishlist,
    ]
  );

  return <MarketplaceContext.Provider value={value}>{children}</MarketplaceContext.Provider>;
}

export function useMarketplace(): MarketplaceContextValue {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) throw new Error('useMarketplace must be used inside MarketplaceProvider');
  return ctx;
}
