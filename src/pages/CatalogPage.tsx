import { useEffect, useMemo, useState } from 'react';
import { Filter, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ProductCard } from '../components/ProductCard';
import { getDistrictsForState, INDIAN_STATES } from '../constants/indiaLocations';
import { useMarketplace } from '../context/MarketplaceContext';
import type { AppRoute } from '../types';

interface CatalogPageProps {
  route: Extract<AppRoute, { page: 'catalog' }>;
  navigate: (next: AppRoute) => void;
}

const PAGE_SIZE = 12;

export function CatalogPage({ route, navigate }: CatalogPageProps) {
  const { t } = useTranslation();
  const { products, categories, loadingCatalog, refreshCatalog } = useMarketplace();

  // Draft controls (user clicks Apply Filters on mobile/drawer or instant on desktop via Apply)
  const [searchInput, setSearchInput] = useState(route.query || '');
  const [debouncedSearch, setDebouncedSearch] = useState(route.query || '');
  const [categoryId, setCategoryId] = useState(route.categoryId || '');
  const [stateFilter, setStateFilter] = useState(route.state || '');
  const [districtFilter, setDistrictFilter] = useState('');
  const [farmingType, setFarmingType] = useState(route.organicOnly ? 'Organic' : '');
  const [minRating, setMinRating] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sortBy, setSortBy] = useState(route.sort || 'latest');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);

  // Active applied filters (initialized from route & updated cleanly on Apply/change)
  const [applied, setApplied] = useState({
    categoryId: route.categoryId || '',
    stateFilter: route.state || '',
    districtFilter: '',
    farmingType: route.organicOnly ? 'Organic' : '',
    minRating: '',
    inStockOnly: false,
    minPrice: '',
    maxPrice: '',
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const applyFilters = () => {
    setApplied({
      categoryId,
      stateFilter,
      districtFilter,
      farmingType,
      minRating,
      inStockOnly,
      minPrice,
      maxPrice,
    });
    setPage(1);
    setMobileFiltersOpen(false);
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setCategoryId('');
    setStateFilter('');
    setDistrictFilter('');
    setFarmingType('');
    setMinRating('');
    setInStockOnly(false);
    setMinPrice('');
    setMaxPrice('');
    setSortBy('latest');
    setApplied({
      categoryId: '',
      stateFilter: '',
      districtFilter: '',
      farmingType: '',
      minRating: '',
      inStockOnly: false,
      minPrice: '',
      maxPrice: '',
    });
    setPage(1);
    setMobileFiltersOpen(false);
  };

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const minP = applied.minPrice ? Number(applied.minPrice) : 0;
    const maxP = applied.maxPrice ? Number(applied.maxPrice) : Infinity;
    const minR = applied.minRating ? Number(applied.minRating) : 0;

    let list = products.filter((p) => {
      if (applied.categoryId && p.categoryId !== applied.categoryId) return false;
      if (applied.stateFilter && p.state !== applied.stateFilter) return false;
      if (applied.districtFilter && p.district !== applied.districtFilter) return false;
      if (applied.farmingType) {
        const method = p.farmingMethod || (p.organic ? 'Organic' : 'Conventional');
        if (method !== applied.farmingType) return false;
      }
      if (applied.inStockOnly && p.stock <= 0) return false;
      if (minR > 0 && (p.rating || 0) < minR) return false;
      if (p.price < minP || p.price > maxP) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.categoryName.toLowerCase().includes(q) &&
        !p.storeName.toLowerCase().includes(q) &&
        !(p.farmerName || '').toLowerCase().includes(q) &&
        !p.district.toLowerCase().includes(q) &&
        !p.state.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') list = [...list].sort((a, b) => a.price - b.price);
    else if (sortBy === 'price_desc') list = [...list].sort((a, b) => b.price - a.price);
    else if (sortBy === 'popular')
      list = [...list].sort((a, b) => (b.soldCount || 0) - (a.soldCount || 0));
    else if (sortBy === 'rating')
      list = [...list].sort((a, b) => (b.rating || 0) - (a.rating || 0));
    else list = [...list].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    return list;
  }, [products, debouncedSearch, applied, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const filterPanelContent = (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-sm font-bold text-forest-900 inline-flex items-center gap-2">
          <Filter className="w-4 h-4 text-fresh-600" />
          {t('filters')}
        </h2>
        <button
          type="button"
          onClick={resetFilters}
          className="text-xs font-medium text-forest-900 hover:underline inline-flex items-center gap-1 cursor-pointer"
        >
          <X className="w-3 h-3" />
          {t('clearAll')}
        </button>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-charcoal-700" htmlFor="catalog-search">
          {t('search')}
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-charcoal-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            id="catalog-search"
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Name, farmer, district..."
            className="w-full pl-9 pr-8 py-2 rounded-lg border border-border-hairline bg-white text-sm focus:outline-none focus:border-fresh-600"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedSearch('');
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-charcoal-400 hover:text-charcoal-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-charcoal-700" htmlFor="catalog-cat">
          Category
        </label>
        <select
          id="catalog-cat"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm cursor-pointer"
        >
          <option value="">All Categories</option>
          {categories
            .filter((c) => c.active)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-charcoal-700" htmlFor="catalog-farming">
          Farming Type
        </label>
        <select
          id="catalog-farming"
          value={farmingType}
          onChange={(e) => setFarmingType(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm cursor-pointer"
        >
          <option value="">All Methods</option>
          <option value="Organic">Organic</option>
          <option value="Natural">Natural</option>
          <option value="Conventional">Conventional</option>
        </select>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-charcoal-700" htmlFor="catalog-state">
          Origin State
        </label>
        <select
          id="catalog-state"
          value={stateFilter}
          onChange={(e) => {
            setStateFilter(e.target.value);
            setDistrictFilter('');
          }}
          className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm cursor-pointer"
        >
          <option value="">All States</option>
          {INDIAN_STATES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {stateFilter && (
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-charcoal-700" htmlFor="catalog-district">
            District
          </label>
          <select
            id="catalog-district"
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm cursor-pointer"
          >
            <option value="">All Districts</option>
            {getDistrictsForState(stateFilter).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-charcoal-700">Price Range (₹)</label>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min={0}
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
            placeholder="Min"
            className="w-full px-2.5 py-2 rounded-lg border border-border-hairline bg-white text-sm tabular-nums"
          />
          <input
            type="number"
            min={1}
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Max"
            className="w-full px-2.5 py-2 rounded-lg border border-border-hairline bg-white text-sm tabular-nums"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-charcoal-700" htmlFor="catalog-rating">
          Minimum Rating
        </label>
        <select
          id="catalog-rating"
          value={minRating}
          onChange={(e) => setMinRating(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm cursor-pointer"
        >
          <option value="">Any Rating</option>
          <option value="4">4★ &amp; above</option>
          <option value="3">3★ &amp; above</option>
          <option value="2">2★ &amp; above</option>
        </select>
      </div>

      <div className="space-y-2.5 pt-2 border-t border-border-hairline">
        <label className="flex items-center gap-2.5 text-sm text-charcoal-700 cursor-pointer">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => setInStockOnly(e.target.checked)}
            className="w-4 h-4 accent-forest-900"
          />
          In stock only
        </label>
      </div>

      <div className="flex gap-2 pt-2">
        <button
          type="button"
          onClick={applyFilters}
          className="btn-press flex-1 py-2.5 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer"
        >
          {t('applyFilters')}
        </button>
        <button
          type="button"
          onClick={resetFilters}
          className="px-3 py-2.5 rounded-xl border border-border-hairline bg-white text-xs font-semibold text-charcoal-700 cursor-pointer"
        >
          {t('clearAll')}
        </button>
      </div>
    </div>
  );

  return (
    <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-border-hairline mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-forest-900">
            {applied.categoryId
              ? categories.find((c) => c.id === applied.categoryId)?.name || 'Marketplace'
              : t('allProducts')}
          </h1>
          <p className="text-sm text-charcoal-500 mt-1 tabular-nums">
            {filtered.length} active {filtered.length === 1 ? 'listing' : 'listings'} from verified sellers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs font-semibold text-forest-900 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {t('filters')}
          </button>

          <button
            type="button"
            onClick={() => void refreshCatalog()}
            disabled={loadingCatalog}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border-hairline bg-white hover:bg-earth-50 text-xs font-semibold text-charcoal-900 cursor-pointer whitespace-nowrap disabled:opacity-50"
            title="Refresh product listings from Firestore"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingCatalog ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <label className="text-xs font-medium text-charcoal-500" htmlFor="sort-select">
            Sort by
          </label>
          <select
            id="sort-select"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm font-medium text-charcoal-900 cursor-pointer"
          >
            <option value="latest">Newest First</option>
            <option value="popular">Best Selling</option>
            <option value="rating">Top Rated</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-8 items-start">
        {/* Desktop Filters Sidebar */}
        <aside className="hidden lg:block bg-earth-50 border border-earth-200 rounded-2xl p-5 sticky top-24">
          {filterPanelContent}
        </aside>

        {/* Mobile Filters Drawer */}
        {mobileFiltersOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-forest-950/50 backdrop-blur-[2px]"
              onClick={() => setMobileFiltersOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 w-80 max-w-[90vw] h-full bg-earth-50 p-5 overflow-y-auto shadow-2xl">
              <div className="flex justify-end mb-2">
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  aria-label="Close filters"
                  className="p-1.5 rounded-lg bg-white border border-border-hairline cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {filterPanelContent}
            </aside>
          </div>
        )}

        {/* Product Grid */}
        <div>
          {loadingCatalog ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="bg-canvas-50 rounded-xl h-80 animate-pulse border border-border-hairline"
                />
              ))}
            </div>
          ) : paged.length === 0 ? (
            <div className="bg-white border border-border-hairline rounded-xl p-12 text-center">
              <h3 className="font-display text-lg font-bold text-charcoal-900 mb-1">
                No matching products found
              </h3>
              <p className="text-sm text-charcoal-500 mb-5">
                Try clearing a filter or broadening your search term.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="btn-press px-5 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold hover:bg-forest-800 cursor-pointer"
              >
                {t('clearAll')}
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {paged.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    onOpenProduct={(id) => navigate({ page: 'product', productId: id })}
                    onOpenStore={(id) => navigate({ page: 'store', storeId: id })}
                  />
                ))}
              </div>

              {totalPages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="px-4 py-2 rounded-lg border border-border-hairline text-xs font-semibold disabled:opacity-40 cursor-pointer hover:bg-canvas-50"
                  >
                    Previous
                  </button>
                  <span className="text-xs font-medium text-charcoal-500 px-3 tabular-nums">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-4 py-2 rounded-lg border border-border-hairline text-xs font-semibold disabled:opacity-40 cursor-pointer hover:bg-canvas-50"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
