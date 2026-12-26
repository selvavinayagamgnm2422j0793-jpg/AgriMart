import { useMemo, useState } from 'react';
import { Filter, RefreshCw, Search, X } from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { INDIAN_STATES } from '../constants/indiaLocations';
import { useMarketplace } from '../context/MarketplaceContext';
import type { AppRoute } from '../types';

interface CatalogPageProps {
  route: Extract<AppRoute, { page: 'catalog' }>;
  navigate: (next: AppRoute) => void;
}

const PAGE_SIZE = 12;

export function CatalogPage({ route, navigate }: CatalogPageProps) {
  const { products, categories, loadingCatalog, refreshCatalog } = useMarketplace();
  const [search, setSearch] = useState(route.query || '');
  const [categoryId, setCategoryId] = useState(route.categoryId || '');
  const [stateFilter, setStateFilter] = useState(route.state || '');
  const [organicOnly, setOrganicOnly] = useState(Boolean(route.organicOnly));
  const [inStockOnly, setInStockOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [sortBy, setSortBy] = useState(route.sort || 'latest');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const maxP = maxPrice ? Number(maxPrice) : Infinity;

    let list = products.filter((p) => {
      if (categoryId && p.categoryId !== categoryId) return false;
      if (stateFilter && p.state !== stateFilter) return false;
      if (organicOnly && !p.organic) return false;
      if (inStockOnly && p.stock <= 0) return false;
      if (p.price > maxP) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.categoryName.toLowerCase().includes(q) &&
        !p.storeName.toLowerCase().includes(q) &&
        !p.district.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') list = [...list].sort((a, b) => a.price - b.price);
    else if (sortBy === 'price_desc') list = [...list].sort((a, b) => b.price - a.price);
    else if (sortBy === 'popular') list = [...list].sort((a, b) => (b.soldCount || 0) - (a.soldCount || 0));
    else if (sortBy === 'rating') list = [...list].sort((a, b) => (b.rating || 0) - (a.rating || 0));
    else list = [...list].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    return list;
  }, [products, search, categoryId, stateFilter, organicOnly, inStockOnly, maxPrice, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const resetFilters = () => {
    setSearch('');
    setCategoryId('');
    setStateFilter('');
    setOrganicOnly(false);
    setInStockOnly(false);
    setMaxPrice('');
    setSortBy('latest');
    setPage(1);
  };

  return (
    <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-border-hairline mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-forest-900">
            {categoryId
              ? categories.find((c) => c.id === categoryId)?.name || 'Marketplace'
              : 'All Farm Products'}
          </h1>
          <p className="text-sm text-charcoal-500 mt-1 tabular-nums">
            {filtered.length} active {filtered.length === 1 ? 'listing' : 'listings'} from verified sellers
          </p>
        </div>

        <div className="flex items-center gap-3">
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
            <option value="latest">Latest Arrivals</option>
            <option value="popular">Best Selling</option>
            <option value="rating">Top Rated</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-8 items-start">
        {/* Filters Sidebar */}
        <aside className="bg-earth-50 border border-earth-200 rounded-2xl p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-forest-900 inline-flex items-center gap-2">
              <Filter className="w-4 h-4 text-fresh-600" />
              Filters
            </h2>
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-forest-900 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" />
              Reset
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-charcoal-700" htmlFor="catalog-search">
              Search keyword
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-charcoal-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="catalog-search"
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Product, farm, district..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-border-hairline bg-white text-sm focus:outline-none focus:border-fresh-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-charcoal-700" htmlFor="catalog-cat">
              Category
            </label>
            <select
              id="catalog-cat"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm cursor-pointer"
            >
              <option value="">All Categories</option>
              {categories.filter((c) => c.active).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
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
                setPage(1);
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

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-charcoal-700" htmlFor="catalog-price">
              Max Price (₹)
            </label>
            <input
              id="catalog-price"
              type="number"
              min={1}
              value={maxPrice}
              onChange={(e) => {
                setMaxPrice(e.target.value);
                setPage(1);
              }}
              placeholder="e.g. 500"
              className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm tabular-nums"
            />
          </div>

          <div className="space-y-2.5 pt-2 border-t border-border-hairline">
            <label className="flex items-center gap-2.5 text-sm text-charcoal-700 cursor-pointer">
              <input
                type="checkbox"
                checked={organicOnly}
                onChange={(e) => {
                  setOrganicOnly(e.target.checked);
                  setPage(1);
                }}
                className="w-4 h-4 accent-forest-900"
              />
              Organic produce only
            </label>
            <label className="flex items-center gap-2.5 text-sm text-charcoal-700 cursor-pointer">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => {
                  setInStockOnly(e.target.checked);
                  setPage(1);
                }}
                className="w-4 h-4 accent-forest-900"
              />
              In stock only
            </label>
          </div>
        </aside>

        {/* Product Grid */}
        <div>
          {loadingCatalog ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="bg-canvas-50 rounded-xl h-80 animate-pulse border border-border-hairline" />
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
                className="px-5 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold hover:bg-forest-800 cursor-pointer"
              >
                Clear all filters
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
