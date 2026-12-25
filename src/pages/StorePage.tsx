import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, MapPin, ShieldCheck, Star } from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { useMarketplace } from '../context/MarketplaceContext';
import { fetchStoreById } from '../services/marketplaceService';
import type { AppRoute, Store } from '../types';

interface StorePageProps {
  storeId: string;
  navigate: (next: AppRoute) => void;
}

export function StorePage({ storeId, navigate }: StorePageProps) {
  const { stores, products } = useMarketplace();
  const [store, setStore] = useState<Store | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const cached = stores.find((s) => s.id === storeId) || null;
    if (cached) setStore(cached);
    fetchStoreById(storeId)
      .then((fresh) => {
        if (active) setStore(fresh || cached);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [storeId, stores]);

  const storeProducts = useMemo(
    () => products.filter((p) => p.storeId === storeId || p.sellerId === storeId),
    [products, storeId]
  );

  if (loading && !store) {
    return (
      <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-12">
        <div className="h-44 rounded-2xl bg-canvas-50 animate-pulse" />
      </main>
    );
  }

  if (!store) {
    return (
      <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-16 text-center">
        <h1 className="font-display text-2xl font-bold mb-2">Store not found</h1>
        <button
          type="button"
          onClick={() => navigate({ page: 'catalog' })}
          className="mt-4 px-5 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer"
        >
          Explore Marketplace
        </button>
      </main>
    );
  }

  return (
    <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-8 space-y-8">
      <button
        type="button"
        onClick={() => navigate({ page: 'home' })}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-charcoal-500 hover:text-forest-900 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to marketplace
      </button>

      <section className="rounded-2xl bg-forest-900 text-white p-8 lg:p-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2.5 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-harvest-400">
            <ShieldCheck className="w-4 h-4" />
            Verified AgriMart Seller · {store.farmType}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold">{store.storeName}</h1>
          <p className="text-sm text-white/80 leading-relaxed">
            {store.description || `Managed by ${store.ownerName} in ${store.district}, ${store.state}.`}
          </p>
        </div>

        <div className="flex flex-wrap gap-6 text-sm shrink-0">
          <div>
            <p className="text-white/60 text-xs">Location</p>
            <p className="font-semibold inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />
              {store.district}, {store.state}
            </p>
          </div>
          <div>
            <p className="text-white/60 text-xs">Store Rating</p>
            <p className="font-semibold inline-flex items-center gap-1 tabular-nums">
              <Star className="w-3.5 h-3.5 fill-harvest-400 text-harvest-400" />
              {store.rating > 0 ? store.rating.toFixed(1) : 'New'}
            </p>
          </div>
          <div>
            <p className="text-white/60 text-xs">Active Listings</p>
            <p className="font-semibold tabular-nums">{storeProducts.length}</p>
          </div>
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="font-display text-xl font-bold text-charcoal-900">
          Produce from {store.storeName}
        </h2>
        {storeProducts.length === 0 ? (
          <p className="text-sm text-charcoal-500">This store has no active products listed right now.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {storeProducts.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                onOpenProduct={(id) => navigate({ page: 'product', productId: id })}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
