import { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  IndianRupee,
  Loader2,
  Minus,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../ConfirmDialog';
import { SafeImage } from '../SafeImage';
import { FARMER_PRODUCT_CATEGORIES } from '../../constants/indiaLocations';
import {
  archiveProduct,
  updateProduct,
  updateProductPrice,
  updateProductStock,
} from '../../services/marketplaceService';
import { computeDiscountPercent, type Product } from '../../types';

export type ProductViewFilter = 'all' | 'active' | 'out-of-stock' | 'archived';
export type ProductSectionMode = 'products' | 'stock' | 'price';

interface ProductManagementSectionProps {
  mode?: ProductSectionMode;
  products: Product[];
  loading: boolean;
  viewFilter: ProductViewFilter;
  onChangeViewFilter: (filter: ProductViewFilter) => void;
  onAddNew: () => void;
  onEdit: (product: Product) => void;
  onJumpToStock?: (productId: string) => void;
  onJumpToPrice?: (productId: string) => void;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, tone: 'success' | 'error' | 'info') => void;
  highlightProductId?: string | null;
}

export function ProductManagementSection({
  mode = 'products',
  products,
  loading,
  viewFilter,
  onChangeViewFilter,
  onAddNew,
  onEdit,
  onJumpToStock,
  onJumpToPrice,
  onRefresh,
  onNotify,
  highlightProductId,
}: ProductManagementSectionProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [mrpDrafts, setMrpDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [inlineEditMode, setInlineEditMode] = useState<Record<string, 'stock' | 'price' | null>>({});
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  const counts = useMemo(() => {
    const nonArchived = products.filter((p) => p.status !== 'archived');
    return {
      all: nonArchived.length,
      active: nonArchived.filter((p) => p.status === 'active' && p.stock > 0).length,
      outOfStock: nonArchived.filter((p) => p.stock <= 0).length,
      archived: products.filter((p) => p.status === 'archived').length,
    };
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (mode === 'stock' || mode === 'price') {
          if (p.status === 'archived') return false;
        } else if (viewFilter === 'archived') {
          if (p.status !== 'archived') return false;
        } else {
          if (p.status === 'archived') return false;
          if (viewFilter === 'active' && !(p.status === 'active' && p.stock > 0)) return false;
          if (viewFilter === 'out-of-stock' && p.stock > 0) return false;
        }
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
      .sort(
        (a, b) =>
          (b.updatedAt?.seconds || b.createdAt?.seconds || 0) -
          (a.updatedAt?.seconds || a.createdAt?.seconds || 0)
      );
  }, [products, mode, viewFilter, categoryFilter, search]);

  const handleSaveStock = async (product: Product, nextValue?: number) => {
    const raw = nextValue !== undefined ? String(nextValue) : stockDrafts[product.id];
    const parsed = Math.max(0, Math.floor(Number(raw)));
    if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
      onNotify('Enter a valid non-negative stock quantity.', 'error');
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
      setInlineEditMode((prev) => ({ ...prev, [product.id]: null }));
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

  const handleSavePrice = async (product: Product) => {
    const rawPrice = priceDrafts[product.id] ?? String(product.price);
    const rawMrp = mrpDrafts[product.id];
    const parsedPrice = Number(rawPrice);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > 500000) {
      onNotify('Enter a valid positive selling price.', 'error');
      return;
    }
    setBusyId(product.id);
    try {
      if (rawMrp !== undefined) {
        const parsedMrp = rawMrp.trim() === '' ? 0 : Number(rawMrp);
        if (!Number.isFinite(parsedMrp) || parsedMrp < 0 || parsedMrp > 500000) {
          onNotify('Enter a valid market price.', 'error');
          setBusyId(null);
          return;
        }
        const discountPercent = computeDiscountPercent(
          parsedPrice,
          parsedMrp > 0 ? parsedMrp : undefined
        );
        await updateProduct(product.id, {
          price: Number(parsedPrice.toFixed(2)),
          mrp: parsedMrp > 0 ? Number(parsedMrp.toFixed(2)) : undefined,
          discountPercent,
        });
        onNotify(
          `Pricing updated to ₹${parsedPrice.toFixed(2)}${discountPercent > 0 ? ` (${discountPercent}% off)` : ''}. Past orders keep original prices.`,
          'success'
        );
      } else {
        const updated = await updateProductPrice(product.id, parsedPrice, product.mrp);
        onNotify(
          `Selling price updated to ₹${updated.price}${updated.discountPercent > 0 ? ` (${updated.discountPercent}% off)` : ''}. Past orders keep original prices.`,
          'success'
        );
      }
      setPriceDrafts((prev) => {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      });
      setMrpDrafts((prev) => {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      });
      setInlineEditMode((prev) => ({ ...prev, [product.id]: null }));
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update price.', 'error');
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
          ? `${product.name} is now active and live.`
          : `${product.name} is now hidden from customers.`,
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
      await archiveProduct(deleteTarget.id);
      onNotify(
        `"${deleteTarget.name}" archived safely. Previous order records remain preserved.`,
        'info'
      );
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to archive product.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const filterTabs: { id: ProductViewFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All Products', count: counts.all },
    { id: 'active', label: 'Active', count: counts.active },
    { id: 'out-of-stock', label: 'Out of Stock', count: counts.outOfStock },
    ...(counts.archived > 0
      ? [{ id: 'archived' as const, label: 'Archived', count: counts.archived }]
      : []),
  ];

  const heading =
    mode === 'stock'
      ? 'Manage Stock'
      : mode === 'price'
        ? 'Manage Price'
        : 'My Products';
  const subheading =
    mode === 'stock'
      ? 'Update available harvest quantities safely with atomic Firestore transactions. Products at 0 show Out of Stock.'
      : mode === 'price'
        ? 'Adjust selling prices and market prices anytime. Discounts calculate automatically and past orders keep original prices.'
        : 'Manage your own farm listings. Product updates synchronize automatically with the marketplace.';

  return (
    <div className="space-y-5">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#174D32]">{heading}</h2>
          <p className="text-sm text-[#174D32]/70 mt-0.5">{subheading}</p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#174D32]/20 bg-white hover:bg-[#DCEED8]/60 text-xs font-semibold text-[#174D32] cursor-pointer transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onAddNew}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#174D32] hover:bg-[#174D32]/90 text-white text-xs font-semibold shadow-sm cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Product
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-[#174D32]/15 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {mode === 'products' ? (
            <div className="flex flex-wrap items-center gap-2">
              {filterTabs.map((ft) => {
                const active = viewFilter === ft.id;
                return (
                  <button
                    key={ft.id}
                    type="button"
                    onClick={() => onChangeViewFilter(ft.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#174D32] text-white shadow-sm'
                        : 'bg-[#DCEED8]/60 text-[#174D32] hover:bg-[#DCEED8]'
                    }`}
                  >
                    <span>{ft.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md tabular-nums text-[11px] ${
                        active ? 'bg-white/20 text-white' : 'bg-white text-[#174D32]'
                      }`}
                    >
                      {ft.count}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#F4E9D2]/70 text-[#174D32] text-xs font-semibold">
              {mode === 'stock' ? (
                <Package className="w-4 h-4 text-[#78A85A]" />
              ) : (
                <IndianRupee className="w-4 h-4 text-[#78A85A]" />
              )}
              <span>
                {filtered.length} product{filtered.length === 1 ? '' : 's'} shown
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-[#174D32]/50 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search your products..."
                className="w-full sm:w-56 pl-9 pr-3 py-2 rounded-xl border border-[#174D32]/20 text-xs text-[#174D32] bg-white focus:outline-none focus:border-[#174D32]"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter your products by category"
              className="px-3 py-2 rounded-xl border border-[#174D32]/20 text-xs text-[#174D32] bg-white focus:outline-none focus:border-[#174D32] cursor-pointer"
            >
              <option value="">All categories</option>
              {FARMER_PRODUCT_CATEGORIES.map((c) => (
                <option key={c.key} value={c.label}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Loading / Empty */}
        {loading ? (
          <div className="py-12 text-center text-sm text-[#174D32]/70 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#78A85A]" />
            Loading your products from Firestore...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center space-y-3 bg-[#DCEED8]/25 rounded-2xl border border-dashed border-[#78A85A]/50">
            <Package className="w-10 h-10 mx-auto text-[#78A85A]" />
            <div>
              <p className="text-sm font-bold text-[#174D32]">
                {products.length === 0 ? 'No products published yet' : 'No products match your filter'}
              </p>
              <p className="text-xs text-[#174D32]/65 mt-1">
                {products.length === 0
                  ? 'Use the Add Product form to publish your first farm listing.'
                  : 'Try clearing the search box or switching filter tabs.'}
              </p>
            </div>
            {products.length === 0 && (
              <button
                type="button"
                onClick={onAddNew}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#78A85A] hover:bg-[#69954d] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add Your First Product
              </button>
            )}
          </div>
        ) : mode === 'stock' ? (
          /* DEDICATED MANAGE STOCK VIEW */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((p) => {
              const draftVal = stockDrafts[p.id];
              const isDirty = draftVal !== undefined && Number(draftVal) !== p.stock;
              const isBusy = busyId === p.id;
              const isOut = p.stock <= 0;
              const isLow = p.stock > 0 && p.stock <= 5;
              const isHighlighted = highlightProductId === p.id;

              return (
                <article
                  key={p.id}
                  className={`rounded-2xl border bg-white p-4 flex flex-col gap-4 transition-all ${
                    isHighlighted
                      ? 'border-[#78A85A] ring-2 ring-[#78A85A]/30'
                      : 'border-[#174D32]/15 hover:border-[#78A85A]/60'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <SafeImage
                      src={p.images[0]}
                      alt={p.name}
                      fallbackLabel={p.categoryName}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 bg-[#DCEED8]/50 border border-[#174D32]/10"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-display font-bold text-sm text-[#174D32] truncate">
                        {p.name}
                      </p>
                      <p className="text-xs text-[#174D32]/65 truncate mt-0.5">
                        {p.categoryName} · ₹{p.price} / {p.unit}
                      </p>
                      <div className="mt-2">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                            isOut
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : isLow
                                ? 'bg-[#F4E9D2] text-[#7a4f01] border border-amber-300'
                                : 'bg-[#DCEED8] text-[#174D32]'
                          }`}
                        >
                          {isOut
                            ? 'Out of Stock'
                            : isLow
                              ? `Low Stock · ${p.stock} ${p.unit}`
                              : `In Stock · ${p.stock} ${p.unit}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#174D32]/10">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy || p.stock <= 0}
                        onClick={() => void handleSaveStock(p, Math.max(0, p.stock - 1))}
                        aria-label={`Decrease stock for ${p.name}`}
                        className="w-9 h-9 rounded-xl border border-[#174D32]/20 bg-white hover:bg-[#DCEED8]/60 flex items-center justify-center text-[#174D32] cursor-pointer disabled:opacity-40"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        value={draftVal ?? String(p.stock)}
                        onChange={(e) =>
                          setStockDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        aria-label={`Stock quantity for ${p.name}`}
                        className="w-24 px-3 py-2 text-center rounded-xl border border-[#174D32]/20 bg-white text-sm font-bold text-[#174D32] tabular-nums focus:outline-none focus:border-[#174D32]"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSaveStock(p, p.stock + 1)}
                        aria-label={`Increase stock for ${p.name}`}
                        className="w-9 h-9 rounded-xl border border-[#174D32]/20 bg-white hover:bg-[#DCEED8]/60 flex items-center justify-center text-[#174D32] cursor-pointer disabled:opacity-40"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <span className="text-xs font-medium text-[#174D32]/65 ml-1">{p.unit}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      {p.stock > 0 && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveStock(p, 0)}
                          className="px-3 py-2 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold cursor-pointer disabled:opacity-40"
                        >
                          Mark 0
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy || !isDirty}
                        onClick={() => void handleSaveStock(p)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#174D32] hover:bg-[#174D32]/90 text-white text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        Save Stock
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : mode === 'price' ? (
          /* DEDICATED MANAGE PRICE VIEW */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((p) => {
              const draftPrice = priceDrafts[p.id];
              const draftMrp = mrpDrafts[p.id];
              const currentPrice = draftPrice !== undefined ? Number(draftPrice) || 0 : p.price;
              const currentMrp =
                draftMrp !== undefined ? Number(draftMrp) || 0 : p.mrp || 0;
              const previewDiscount = computeDiscountPercent(
                currentPrice,
                currentMrp > 0 ? currentMrp : undefined
              );
              const isDirty =
                (draftPrice !== undefined && Number(draftPrice) !== p.price) ||
                (draftMrp !== undefined && (Number(draftMrp) || 0) !== (p.mrp || 0));
              const isBusy = busyId === p.id;
              const isHighlighted = highlightProductId === p.id;

              return (
                <article
                  key={p.id}
                  className={`rounded-2xl border bg-white p-4 flex flex-col gap-4 transition-all ${
                    isHighlighted
                      ? 'border-[#78A85A] ring-2 ring-[#78A85A]/30'
                      : 'border-[#174D32]/15 hover:border-[#78A85A]/60'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <SafeImage
                      src={p.images[0]}
                      alt={p.name}
                      fallbackLabel={p.categoryName}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 bg-[#DCEED8]/50 border border-[#174D32]/10"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-display font-bold text-sm text-[#174D32] truncate">
                        {p.name}
                      </p>
                      <p className="text-xs text-[#174D32]/65 truncate mt-0.5">
                        {p.categoryName} · Unit: {p.unit}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                        <span className="font-bold text-[#174D32]">
                          Current: ₹{p.price}
                        </span>
                        {previewDiscount > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-[#DCEED8] text-[#174D32] font-bold text-[11px]">
                            {previewDiscount}% OFF
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#174D32]/10">
                    <label className="space-y-1">
                      <span className="text-[11px] font-semibold text-[#174D32]/75">
                        Selling Price (₹)
                      </span>
                      <input
                        type="number"
                        min={1}
                        step="0.5"
                        value={draftPrice ?? String(p.price)}
                        onChange={(e) =>
                          setPriceDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        aria-label={`Selling price for ${p.name}`}
                        className="w-full px-3 py-2 rounded-xl border border-[#174D32]/20 bg-white text-sm font-bold text-[#174D32] tabular-nums focus:outline-none focus:border-[#174D32]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-semibold text-[#174D32]/75">
                        Market Price (₹)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        placeholder="Optional"
                        value={draftMrp ?? (p.mrp ? String(p.mrp) : '')}
                        onChange={(e) =>
                          setMrpDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        aria-label={`Market price for ${p.name}`}
                        className="w-full px-3 py-2 rounded-xl border border-[#174D32]/20 bg-white text-sm font-semibold text-[#174D32] tabular-nums focus:outline-none focus:border-[#174D32]"
                      />
                    </label>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isBusy || !isDirty}
                      onClick={() => void handleSavePrice(p)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#174D32] hover:bg-[#174D32]/90 text-white text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      Save Price
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* MODERN MY PRODUCTS CARD GRID */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filtered.map((p) => {
              const discountPct =
                p.discountPercent ?? computeDiscountPercent(p.price, p.mrp);
              const isOut = p.stock <= 0;
              const isBusy = busyId === p.id;
              const inlineMode = inlineEditMode[p.id] || null;
              const stockVal = stockDrafts[p.id] ?? String(p.stock);
              const priceVal = priceDrafts[p.id] ?? String(p.price);

              return (
                <article
                  key={p.id}
                  className="bg-white border border-[#174D32]/15 rounded-2xl overflow-hidden shadow-sm hover:shadow-md hover:border-[#78A85A]/70 transition-all flex flex-col"
                >
                  {/* Image Header */}
                  <div className="relative aspect-[16/10] bg-[#DCEED8]/45 overflow-hidden">
                    <SafeImage
                      src={p.images[0]}
                      alt={p.name}
                      fallbackLabel={p.categoryName}
                      className="w-full h-full object-cover"
                    />
                    <span
                      className={`absolute top-3 left-3 px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm ${
                        p.status === 'archived'
                          ? 'bg-stone-800/85 text-white'
                          : isOut
                            ? 'bg-red-600 text-white'
                            : p.status === 'active'
                              ? 'bg-[#174D32] text-white'
                              : 'bg-[#F4E9D2] text-[#174D32]'
                      }`}
                    >
                      {p.status === 'archived'
                        ? 'Archived'
                        : isOut
                          ? 'Out of Stock'
                          : p.status === 'active'
                            ? 'Active'
                            : p.status.charAt(0).toUpperCase() + p.status.slice(1)}
                    </span>
                    {discountPct > 0 && (
                      <span className="absolute top-3 right-3 px-2 py-1 rounded-lg bg-[#78A85A] text-white text-[11px] font-bold tabular-nums shadow-sm">
                        {discountPct}% OFF
                      </span>
                    )}
                  </div>

                  {/* Card Details */}
                  <div className="p-4 flex-1 flex flex-col gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#78A85A]">
                        {p.categoryName}
                      </p>
                      <h3 className="font-display text-base font-bold text-[#174D32] line-clamp-1 mt-0.5">
                        {p.name}
                      </h3>
                      <p className="text-xs text-[#174D32]/65 mt-0.5 truncate">
                        {p.farmingMethod || (p.organic ? 'Organic' : 'Conventional')} ·{' '}
                        {p.village ? `${p.village}, ` : ''}
                        {p.district}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-[#F4E9D2]/45 border border-[#174D32]/10 tabular-nums">
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-[#174D32]/60">
                          Selling Price
                        </p>
                        <p className="font-display text-base font-bold text-[#174D32]">
                          ₹{p.price}
                          <span className="text-xs font-medium text-[#174D32]/65"> / {p.unit}</span>
                        </p>
                        {p.mrp && p.mrp > p.price && (
                          <p className="text-[11px] text-[#174D32]/55 line-through">
                            MRP ₹{p.mrp}
                          </p>
                        )}
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-[#174D32]/60">
                          Available Stock
                        </p>
                        <p
                          className={`font-display text-base font-bold ${
                            isOut ? 'text-red-700' : 'text-[#174D32]'
                          }`}
                        >
                          {p.stock}
                          <span className="text-xs font-medium text-[#174D32]/65"> {p.unit}</span>
                        </p>
                        <p className="text-[11px] text-[#174D32]/55">
                          Sold: {p.soldCount || 0}
                        </p>
                      </div>
                    </div>

                    {/* Inline Stock Editor */}
                    {inlineMode === 'stock' && (
                      <div className="p-2.5 rounded-xl bg-[#DCEED8]/50 border border-[#78A85A]/40 flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          value={stockVal}
                          onChange={(e) =>
                            setStockDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          aria-label={`New stock quantity for ${p.name}`}
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[#174D32]/20 bg-white text-xs font-bold text-[#174D32] tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveStock(p)}
                          className="px-3 py-1.5 rounded-lg bg-[#174D32] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    )}

                    {/* Inline Price Editor */}
                    {inlineMode === 'price' && (
                      <div className="p-2.5 rounded-xl bg-[#DCEED8]/50 border border-[#78A85A]/40 flex items-center gap-2">
                        <span className="text-xs font-bold text-[#174D32]">₹</span>
                        <input
                          type="number"
                          min={1}
                          step="0.5"
                          value={priceVal}
                          onChange={(e) =>
                            setPriceDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          aria-label={`New selling price for ${p.name}`}
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[#174D32]/20 bg-white text-xs font-bold text-[#174D32] tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSavePrice(p)}
                          className="px-3 py-1.5 rounded-lg bg-[#174D32] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    )}

                    {/* Card Action Buttons */}
                    <div className="mt-auto pt-2 space-y-2 border-t border-[#174D32]/10">
                      {p.status !== 'archived' ? (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToStock
                                  ? onJumpToStock(p.id)
                                  : setInlineEditMode((prev) => ({
                                      ...prev,
                                      [p.id]: prev[p.id] === 'stock' ? null : 'stock',
                                    }))
                              }
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#DCEED8]/70 hover:bg-[#DCEED8] text-[#174D32] text-xs font-semibold cursor-pointer transition-colors"
                            >
                              <Package className="w-3.5 h-3.5" />
                              Update Stock
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToPrice
                                  ? onJumpToPrice(p.id)
                                  : setInlineEditMode((prev) => ({
                                      ...prev,
                                      [p.id]: prev[p.id] === 'price' ? null : 'price',
                                    }))
                              }
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#DCEED8]/70 hover:bg-[#DCEED8] text-[#174D32] text-xs font-semibold cursor-pointer transition-colors"
                            >
                              <IndianRupee className="w-3.5 h-3.5" />
                              Update Price
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => onEdit(p)}
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#174D32] hover:bg-[#174D32]/90 text-white text-xs font-semibold cursor-pointer transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit Product
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete Product
                            </button>
                          </div>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleStatus(p)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#78A85A] hover:bg-[#69954d] text-white text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Restore Product
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete / Archive Product?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.name}" from active listings? It will be safely archived so previous customer order records are never lost. You can restore it anytime from the Archived filter.`
            : ''
        }
        confirmLabel="Archive Product"
        cancelLabel="Cancel"
        destructive
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      >
        <div className="flex items-center gap-2 text-xs text-[#174D32]/75 bg-[#F4E9D2]/60 rounded-xl p-3">
          <Archive className="w-4 h-4 text-[#174D32] shrink-0" />
          <span>Soft delete preserves invoices and order history in Firestore.</span>
        </div>
      </ConfirmDialog>
    </div>
  );
}
