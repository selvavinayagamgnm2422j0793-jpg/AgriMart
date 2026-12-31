import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, MapPin, ShieldCheck, Sprout, Star, Store as StoreIcon, Truck } from 'lucide-react';
import { NaturalFarmingSection } from '../components/NaturalFarmingSection';
import { LeafParticlesOverlay, ScrollReveal } from '../components/NaturalMotion';
import { ProductCard } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';
import { AGRIMART_IMAGES } from '../constants/assets';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { fetchRecentReviews } from '../services/marketplaceService';
import type { AppRoute, Review } from '../types';

const FarmHero3D = lazy(() => import('../components/FarmHero3D'));

interface HomePageProps {
  navigate: (next: AppRoute) => void;
}

export function HomePage({ navigate }: HomePageProps) {
  const { isAdmin } = useAuth();
  const { categories, products, stores, loadingCatalog } = useMarketplace();
  const [shelfTab, setShelfTab] = useState<'featured' | 'bestsellers' | 'offers' | 'recent'>('featured');
  const [reviews, setReviews] = useState<Review[]>([]);

  useEffect(() => {
    void fetchRecentReviews(6).then(setReviews);
  }, []);

  const showcaseCategories = useMemo(
    () => categories.filter((c) => c.active).slice(0, 6),
    [categories]
  );

  const displayedProducts = useMemo(() => {
    const list = [...products];
    if (shelfTab === 'bestsellers') {
      return list.sort((a, b) => (b.soldCount || 0) - (a.soldCount || 0)).slice(0, 8);
    }
    if (shelfTab === 'offers') {
      return list
        .filter((p) => p.mrp && p.mrp > p.price)
        .sort((a, b) => ((b.mrp! - b.price) / b.mrp!) - ((a.mrp! - a.price) / a.mrp!))
        .slice(0, 8);
    }
    if (shelfTab === 'recent') {
      return list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)).slice(0, 8);
    }
    return list.sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 8);
  }, [products, shelfTab]);

  return (
    <main className="max-w-[1400px] mx-auto px-4 lg:px-6 pt-5 space-y-16">
      {/* Full-Width 3D Sunrise Farm Landscape Hero */}
      <section className="relative rounded-3xl overflow-hidden bg-forest-900 min-h-[430px] sm:min-h-[480px] lg:min-h-[540px] flex items-center shadow-[0_12px_36px_rgba(23,77,50,0.16)] border border-forest-800/30">
        {/* Lazy-loaded 3D WebGL Farm Scene */}
        <div className="absolute inset-0">
          <Suspense
            fallback={
              <SafeImage
                src={AGRIMART_IMAGES.heroHarvest}
                alt="Fresh Indian agricultural harvest overlooking emerald farmland"
                className="w-full h-full object-cover object-center"
              />
            }
          >
            <FarmHero3D />
          </Suspense>
        </div>

        {/* Animated subtle botanical leaf particles */}
        <LeafParticlesOverlay count={6} className="z-[5]" />

        {/* Measured directional scrim guaranteeing crisp text contrast over sunrise scene */}
        <div
          className="absolute inset-0 z-[6] pointer-events-none"
          style={{
            background:
              'linear-gradient(96deg, rgba(15, 52, 34, 0.90) 0%, rgba(23, 77, 50, 0.72) 40%, rgba(23, 77, 50, 0.18) 72%, rgba(23, 77, 50, 0.05) 100%)',
          }}
          aria-hidden="true"
        />

        {/* Semantic DOM Hero Copy Overlay */}
        <div className="relative z-10 p-8 sm:p-12 lg:p-16 max-w-2xl space-y-5">
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="text-xs sm:text-sm font-semibold tracking-wide text-mint-100"
          >
            Direct from verified Indian natural farms
          </motion.p>

          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="font-display text-3xl sm:text-5xl lg:text-[54px] font-bold text-white leading-[1.07] tracking-tight"
          >
            Fresh From Farm, Naturally Yours
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="text-sm sm:text-base lg:text-lg text-white/90 leading-relaxed max-w-xl"
          >
            Discover fresh, healthy and naturally grown agricultural products directly from farmers.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-wrap items-center gap-3 pt-2"
          >
            <button
              type="button"
              onClick={() => navigate({ page: 'catalog' })}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-harvest-500 hover:bg-harvest-600 text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98] shadow-md cursor-pointer"
            >
              Explore Products
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate({ page: 'register', roleType: 'farmer' })}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-forest-950/70 hover:bg-forest-900 text-white border border-mint-100/40 text-sm font-semibold transition-all duration-150 active:scale-[0.98] cursor-pointer"
            >
              Join as Farmer
            </button>
          </motion.div>
        </div>
      </section>

      {/* Value Pillars Strip */}
      <ScrollReveal>
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-6 rounded-2xl bg-fresh-50 border border-border-hairline px-6 py-6">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-mint-100 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-forest-900" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-forest-900">Verified Farm Sellers</h2>
              <p className="text-xs text-charcoal-700 mt-0.5 leading-relaxed">
                Every farmer store passes KYC review before listing produce live.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-mint-100 flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5 text-forest-900" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-forest-900">Single Cart, Split Shipments</h2>
              <p className="text-xs text-charcoal-700 mt-0.5 leading-relaxed">
                Buy from multiple farms at once; track each farm shipment live.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-mint-100 flex items-center justify-center shrink-0">
              <Sprout className="w-5 h-5 text-forest-900" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-forest-900">Transparent Farm Pricing</h2>
              <p className="text-xs text-charcoal-700 mt-0.5 leading-relaxed">
                Direct seller earnings with configurable low marketplace commission.
              </p>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Shop by Category */}
      <section className="space-y-5">
        <ScrollReveal>
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-forest-900">
                Browse by Category
              </h2>
              <p className="text-sm text-charcoal-500 mt-1">
                {categories.filter((c) => c.active).length} agricultural categories from daily produce to heritage grains.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate({ page: 'catalog' })}
              className="text-sm font-semibold text-forest-900 hover:text-harvest-600 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              View all
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </ScrollReveal>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {showcaseCategories.map((cat, idx) => (
            <ScrollReveal key={cat.id} delay={idx * 0.04}>
              <button
                type="button"
                onClick={() => navigate({ page: 'catalog', categoryId: cat.id })}
                className="w-full group text-left bg-white border border-border-hairline rounded-2xl overflow-hidden hover:border-leaf-500 hover:shadow-md transition-all duration-200 cursor-pointer"
              >
                <div className="aspect-[4/3] bg-earth-50 overflow-hidden">
                  <SafeImage
                    src={cat.imageUrl}
                    alt={cat.name}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="p-3">
                  <p className="text-sm font-semibold text-forest-900 truncate">{cat.name}</p>
                </div>
              </button>
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* Live Marketplace Products Shelf */}
      <section className="space-y-6">
        <ScrollReveal>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-forest-900">
                Fresh from the Fields
              </h2>
              <p className="text-sm text-charcoal-500 mt-1">
                Live inventory published directly by approved natural farms.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-earth-100 border border-earth-200 rounded-xl overflow-x-auto no-scrollbar">
              {[
                ['featured', 'Featured'],
                ['bestsellers', 'Best Sellers'],
                ['offers', "Today's Offers"],
                ['recent', 'Recently Added'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setShelfTab(id as typeof shelfTab)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    shelfTab === id
                      ? 'bg-forest-900 text-white shadow-sm'
                      : 'text-charcoal-700 hover:text-forest-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </ScrollReveal>

        {loadingCatalog ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="bg-earth-50 border border-border-hairline rounded-2xl h-80 animate-pulse" />
            ))}
          </div>
        ) : displayedProducts.length === 0 ? (
          <div className="bg-earth-100 border border-earth-200 rounded-2xl p-10 text-center max-w-2xl mx-auto">
            <Sprout className="w-10 h-10 text-forest-900 mx-auto mb-3" />
            <h3 className="font-display text-lg font-bold text-forest-900 mb-2">
              The live marketplace is ready for its first harvest
            </h3>
            <p className="text-sm text-charcoal-700 mb-6">
              {isAdmin
                ? 'Open the Admin Dashboard to populate the starter catalog (13 categories, 3 partner farms, and 8 products) or approve registered farmers.'
                : 'Register as a Farmer to submit your store for verification, or sign in as the marketplace Admin to publish the starter catalog.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => navigate({ page: 'admin', tab: 'settings' })}
                  className="px-5 py-2.5 rounded-xl bg-forest-900 text-white text-sm font-semibold hover:bg-forest-800 cursor-pointer"
                >
                  Open Admin Setup
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'register', roleType: 'farmer' })}
                    className="px-5 py-2.5 rounded-xl bg-forest-900 text-white text-sm font-semibold hover:bg-forest-800 cursor-pointer"
                  >
                    Join as Farmer
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'login' })}
                    className="px-5 py-2.5 rounded-xl bg-white border border-border-hairline text-forest-900 text-sm font-semibold hover:bg-fresh-50 cursor-pointer"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {displayedProducts.map((product, idx) => (
              <ScrollReveal key={product.id} delay={(idx % 4) * 0.05}>
                <ProductCard
                  product={product}
                  onOpenProduct={(id) => navigate({ page: 'product', productId: id })}
                  onOpenStore={(id) => navigate({ page: 'store', storeId: id })}
                />
              </ScrollReveal>
            ))}
          </div>
        )}
      </section>

      {/* Why Choose Natural Farming? Section */}
      <NaturalFarmingSection
        onExploreOrganic={() => navigate({ page: 'catalog', organicOnly: true })}
      />

      {/* Featured Verified Farmer Stores */}
      {stores.length > 0 && (
        <section className="space-y-5">
          <ScrollReveal>
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-forest-900">
                  Featured Farmer Stores
                </h2>
                <p className="text-sm text-charcoal-500 mt-1">
                  Meet the independent growers and FPOs fulfilling your orders.
                </p>
              </div>
            </div>
          </ScrollReveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {stores.slice(0, 6).map((store, idx) => (
              <ScrollReveal key={store.id} delay={(idx % 3) * 0.06}>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'store', storeId: store.id })}
                  className="w-full h-full text-left p-6 rounded-2xl bg-white border border-border-hairline hover:border-leaf-500 hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-fresh-600">
                        <StoreIcon className="w-3.5 h-3.5" />
                        {store.farmType}
                      </span>
                      {store.rating > 0 && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-forest-900 tabular-nums">
                          <Star className="w-3.5 h-3.5 fill-harvest-500 text-harvest-500" />
                          {store.rating.toFixed(1)}
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-lg font-bold text-forest-900">{store.storeName}</h3>
                    <p className="text-sm text-charcoal-500 mt-1.5 line-clamp-2">
                      {store.description || `Direct produce from ${store.district}, ${store.state}.`}
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-xs text-charcoal-500 pt-3 border-t border-border-hairline">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-leaf-600" />
                      {store.district}, {store.state}
                    </span>
                    <span className="font-semibold text-forest-900">Visit store →</span>
                  </div>
                </button>
              </ScrollReveal>
            ))}
          </div>
        </section>
      )}

      {/* Customer Reviews (only shown when real Firestore reviews exist) */}
      {reviews.length > 0 && (
        <section className="space-y-5">
          <ScrollReveal>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-forest-900">
              Verified Customer Reviews
            </h2>
          </ScrollReveal>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {reviews.slice(0, 3).map((r, idx) => (
              <ScrollReveal key={r.id} delay={idx * 0.06}>
                <div className="h-full p-6 rounded-2xl bg-fresh-50 border border-border-hairline space-y-3">
                  <div className="flex items-center gap-1">
                    {Array.from({ length: r.rating }).map((_, i) => (
                      <Star key={i} className="w-3.5 h-3.5 fill-harvest-500 text-harvest-500" />
                    ))}
                  </div>
                  <p className="text-sm text-charcoal-700 leading-relaxed">“{r.comment}”</p>
                  <p className="text-xs font-semibold text-forest-900">{r.customerName}</p>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
