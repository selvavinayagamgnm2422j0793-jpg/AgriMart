import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  Minus,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { SafeImage } from '../SafeImage';
import { FARMER_PRODUCT_CATEGORIES } from '../../constants/indiaLocations';
import {
  deleteProduct,
  deleteProductImageByUrl,
  updateProduct,
  updateProductStock,
} from '../../services/marketplaceService';
import { computeDiscountPercent, type Product } from '../../types';

export type ProductViewFilter = 'all' | 'active' | 'out-of-stock';

interface ProductManagementSectionProps {
  products: Product[];
  loading: boolean;
  viewFilter: ProductViewFilter;
  onChangeViewFilter: (filter: ProductViewFilter) => void;
  onAddNew: () => void;
  onEdit: (product: Product) => void;
  onViewInMarketplace: (productId: string) => void;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, tone: 'success' | 'error' | 'info') => void;
}

export function ProductManagementSection({
  products,
  loading,
  viewFilter,
  onChangeViewFilter,
  onAddNew,
  onEdit,
  onViewInMarketplace,
  onRefresh,
  onNotify,
}: ProductManagementSectionProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  const counts = useMemo(() => {
    const activeCount = products.filter((p) => p.status === 'active' && p.stock > 0).length;
    const outCount = products.filter((p) => p.stock <= 0).length;
    const lowCount = products.filter((p) => p.stock > 0 && p.stock <= 5).length;
    return {
      all: products.length,
      active: activeCount,
      outOfStock: outCount,
      lowStock: lowCount,
    };
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (viewFilter === 'active' && !(p.status === 'active' && p.stock > 0)) return false;
        if (viewFilter === 'out-of-stock' && p.stock > 0) return false;
        if (categoryFilter && p.categoryName.toLowerCase() !== categoryFilter.toLowerCase()) {
          return false;
        }
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !p.categoryName.toLowerCase().includes(q) &&
          !(p.district || '').toLowerCase().includes(q) &&
          !(p.village || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.updatedAt?.seconds || b.createdAt?.seconds || 0) - (a.updatedAt?.seconds || a.createdAt?.seconds || 0));
  }, [products, viewFilter, categoryFilter, search]);

  const handleSaveStock = async (product: Product, nextValue?: number) => {
    const raw = nextValue !== undefined ? String(nextValue) : stockDrafts[product.id];
    const parsed = Math.max(0, Math.floor(Number(raw)));
    if (Number.isNaN(parsed)) {
      onNotify('Enter a valid stock quantity.', 'error');
      return;
    }
    setBusyId(product.id);
    try {
      await updateProductStock(product.id, parsed);
      setStockDrafts((prev) => {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      });
      await onRefresh();
      onNotify(
        parsed === 0
          ? `${product.name} marked Out of Stock.`
          : `Stock updated to ${parsed} ${product.unit}.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update stock.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleStatus = async (product: Product) => {
    const nextStatus = product.status === 'active' ? 'inactive' : 'active';
    setBusyId(product.id);
    try {
      await updateProduct(product.id, { status: nextStatus });
      await onRefresh();
      onNotify(
        nextStatus === 'active'
          ? `${product.name} is now live on the Marketplace.`
          : `${product.name} hidden from the Marketplace.`,
        'info'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not change status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteProduct(deleteTarget.id);
      if (deleteTarget.images?.length) {
        void Promise.all(deleteTarget.images.map((url) => deleteProductImageByUrl(url)));
      }
      onNotify(`Deleted "${deleteTarget.name}".`, 'info');
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete product.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const filterTabs: { id: ProductViewFilter; label: string; count: number }[] = [
    { id: 'all', label: 'My Products', count: counts.all },
    { id: 'active', label: 'Active Products', count: counts.active },
    { id: 'out-of-stock', label: 'Out of Stock', count: counts.outOfStock },
  ];

  return (
    <div className="space-y-6">
      {/* Header & KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-border-hairline rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-charcoal-500">Total Products</p>
          <p className="font-display text-2xl font-bold text-forest-900 mt-1 tabular-nums">
            {counts.all}
          </p>
        </div>
        <div className="bg-white border border-border-hairline rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-charcoal-500">Active & In Stock</p>
          <p className="font-display text-2xl font-bold text-fresh-600 mt-1 tabular-nums">
            {counts.active}
          </p>
        </div>
        <div className="bg-white border border-border-hairline rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-charcoal-500">Low Stock (≤ 5)</p>
          <p className="font-display text-2xl font-bold text-harvest-600 mt-1 tabular-nums">
            {counts.lowStock}
          </p>
        </div>
        <div className="bg-white border border-border-hairline rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-charcoal-500">Out of Stock</p>
          <p className="font-display text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {counts.outOfStock}
          </p>
        </div>
      </div>

      {/* Main Container */}
      <div className="bg-white border border-border-hairline rounded-2xl p-5 sm:p-6 space-y-5">
        {/* Top Row */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-earth-50 border border-earth-200 rounded-xl">
            {filterTabs.map((t) => {
              const active = viewFilter === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChangeViewFilter(t.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    active
                      ? 'bg-forest-900 text-white shadow-sm'
                      : 'text-charcoal-700 hover:bg-white'
                  }`}
                >
                  {t.label} ({t.count})
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border-hairline bg-white hover:bg-earth-50 text-xs font-semibold text-charcoal-900 cursor-pointer whitespace-nowrap"
              title="Refresh products from Firestore"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onAddNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-harvest-500 hover:bg-harvest-600 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Add New Product
            </button>
          </div>
        </div>

        {/* Search & Category Filter */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_220px] gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-charcoal-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search your products by name, category, or village..."
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-border-hairline bg-white text-sm focus:outline-none focus:border-forest-900"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl border border-border-hairline bg-white text-sm cursor-pointer focus:outline-none focus:border-forest-900"
          >
            <option value="">All Categories</option>
            {FARMER_PRODUCT_CATEGORIES.map((c) => (
              <option key={c.key} value={c.label}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        {/* Content */}
        {loading && products.length === 0 ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-20 rounded-xl bg-earth-50 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center space-y-3 border border-dashed border-earth-200 rounded-2xl bg-earth-50/40">
            <Package className="w-9 h-9 mx-auto text-forest-900/50" />
            <div>
              <h3 className="font-display text-base font-bold text-forest-900">
                {viewFilter === 'out-of-stock'
                  ? 'No out-of-stock products'
                  : viewFilter === 'active'
                    ? 'No active in-stock products yet'
                    : 'No products found'}
              </h3>
              <p className="text-xs text-charcoal-500 mt-1">
                {products.length === 0
                  ? 'Start selling directly to customers by listing your first harvest.'
                  : 'Try adjusting your search or switching tabs.'}
              </p>
            </div>
            {products.length === 0 && (
              <button
                type="button"
                onClick={onAddNew}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Your First Product
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left min-w-[760px]">
              <thead className="text-xs text-charcoal-500 border-b border-border-hairline">
                <tr>
                  <th className="py-3 pr-4 font-semibold">Product</th>
                  <th className="py-3 pr-4 font-semibold">Price</th>
                  <th className="py-3 pr-4 font-semibold">Stock Control</th>
                  <th className="py-3 pr-4 font-semibold">Status</th>
                  <th className="py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filtered.map((p) => {
                  const discountPct =
                    p.discountPercent ?? computeDiscountPercent(p.price, p.mrp);
                  const draftVal = stockDrafts[p.id];
                  const isDirty = draftVal !== undefined && Number(draftVal) !== p.stock;
                  const isBusy = busyId === p.id;
                  const isOut = p.stock <= 0;

                  return (
                    <tr key={p.id} className="hover:bg-earth-50/40 transition-colors">
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-3">
                          <SafeImage
                            src={p.images[0]}
                            alt={p.name}
                            fallbackLabel={p.categoryName}
                            className="w-14 h-12 rounded-xl object-cover shrink-0 bg-earth-50 border border-border-hairline"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-forest-900 truncate max-w-[230px]">
                              {p.name}
                            </p>
                            <p className="text-xs text-charcoal-500 truncate max-w-[260px]">
                              {p.categoryName}
                              {p.farmingMethod ? ` · ${p.farmingMethod}` : p.organic ? ' · Organic' : ''}
                              {` · ${p.village ? `${p.village}, ` : ''}${p.district}`}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 pr-4 tabular-nums">
                        <p className="font-semibold text-charcoal-900">
                          ₹{p.price} <span className="text-xs font-normal text-charcoal-500">/ {p.unit}</span>
                        </p>
                        <div className="flex items-center gap-1.5 text-xs mt-0.5">
                          {p.mrp && p.mrp > p.price ? (
                            <>
                              <span className="text-charcoal-500 line-through">₹{p.mrp}</span>
                              <span className="text-harvest-600 font-semibold">{discountPct}% off</span>
                            </>
                          ) : (
                            <span className="text-charcoal-500">Sold: {p.soldCount || 0}</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy || p.stock <= 0}
                            onClick={() => void handleSaveStock(p, Math.max(0, p.stock - 1))}
                            className="w-7 h-7 rounded-lg border border-border-hairline bg-white hover:bg-earth-50 flex items-center justify-center cursor-pointer disabled:opacity-40"
                            aria-label={`Decrease stock for ${p.name}`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            value={draftVal ?? String(p.stock)}
                            onChange={(e) =>
                              setStockDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            aria-label={`Stock quantity for ${p.name}`}
                            className="w-16 px-2 py-1 text-center rounded-lg border border-border-hairline bg-white text-xs font-semibold tabular-nums"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveStock(p, p.stock + 1)}
                            className="w-7 h-7 rounded-lg border border-border-hairline bg-white hover:bg-earth-50 flex items-center justify-center cursor-pointer disabled:opacity-40"
                            aria-label={`Increase stock for ${p.name}`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          {isDirty && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSaveStock(p)}
                              className="px-2.5 py-1 rounded-lg bg-forest-900 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 pr-4">
                        <div className="space-y-1">
                          {isOut ? (
                            <span className="block text-xs font-semibold text-red-700">
                              Out of Stock
                            </span>
                          ) : p.status === 'active' ? (
                            <span className="block text-xs font-semibold text-fresh-600">
                              Active
                            </span>
                          ) : (
                            <span className="block text-xs font-semibold text-charcoal-500 capitalize">
                              {p.status}
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleStatus(p)}
                            className="text-[11px] font-medium text-forest-900 hover:underline cursor-pointer disabled:opacity-40"
                          >
                            {p.status === 'active' ? 'Hide listing' : 'Publish live'}
                          </button>
                        </div>
                      </td>

                      <td className="py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onViewInMarketplace(p.id)}
                            className="p-2 rounded-lg text-charcoal-500 hover:text-forest-900 hover:bg-earth-50 cursor-pointer"
                            title="View in Marketplace"
                            aria-label={`View ${p.name} in marketplace`}
                          >
                            <ExternalLink className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEdit(p)}
                            className="p-2 rounded-lg text-charcoal-500 hover:text-forest-900 hover:bg-mint-100/70 cursor-pointer"
                            title="Edit Product"
                            aria-label={`Edit ${p.name}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            className="p-2 rounded-lg text-charcoal-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Delete Product"
                            aria-label={`Delete ${p.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal (no window.confirm) */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-forest-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <div className="bg-white border border-border-hairline rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 id="delete-modal-title" className="font-display text-lg font-bold text-charcoal-900">
                  Delete Product?
                </h3>
                <p className="text-sm text-charcoal-500 mt-1">
                  This will permanently remove <strong>{deleteTarget.name}</strong> from your inventory and the customer marketplace.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-border-hairline bg-white hover:bg-earth-50 text-xs font-semibold text-charcoal-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                {deleting ? 'Deleting...' : 'Delete Product'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
