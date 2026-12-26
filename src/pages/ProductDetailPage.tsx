import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  Heart,
  MapPin,
  Minus,
  Plus,
  ShoppingCart,
  Star,
  Store as StoreIcon,
  Truck,
} from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  fetchProductById,
  fetchProductReviews,
  submitReview,
} from '../services/marketplaceService';
import type { AppRoute, Product, Review } from '../types';

interface ProductDetailPageProps {
  productId: string;
  navigate: (next: AppRoute) => void;
}

export function ProductDetailPage({ productId, navigate }: ProductDetailPageProps) {
  const { firebaseUser, profile } = useAuth();
  const { products, addToCart, wishlist, toggleWishlist, pushToast, refreshCatalog } =
    useMarketplace();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedImg, setSelectedImg] = useState(0);
  const [qty, setQty] = useState(1);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [ratingInput, setRatingInput] = useState(5);
  const [commentInput, setCommentInput] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setSelectedImg(0);
    (async () => {
      const cached = products.find((p) => p.id === productId) || null;
      if (cached && active) {
        setProduct(cached);
        setQty(cached.minOrderQty || 1);
      }
      try {
        const [fresh, revs] = await Promise.all([
          fetchProductById(productId),
          fetchProductReviews(productId),
        ]);
        if (!active) return;
        setProduct(fresh || cached);
        if (fresh) setQty(fresh.minOrderQty || 1);
        setReviews(revs);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [productId, products]);

  const related = useMemo(() => {
    if (!product) return [];
    return products
      .filter((p) => p.id !== product.id && p.categoryId === product.categoryId)
      .slice(0, 4);
  }, [product, products]);

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!product || !firebaseUser) {
      navigate({ page: 'login' });
      return;
    }
    if (commentInput.trim().length < 4) {
      pushToast('Please write a brief review comment.', 'error');
      return;
    }
    setSubmittingReview(true);
    try {
      await submitReview(
        product,
        firebaseUser.uid,
        profile?.fullName || firebaseUser.displayName || 'Customer',
        ratingInput,
        commentInput
      );
      setCommentInput('');
      const updatedRevs = await fetchProductReviews(product.id);
      setReviews(updatedRevs);
      await refreshCatalog();
      pushToast('Thank you for reviewing this harvest.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not post review.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading && !product) {
    return (
      <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-12">
        <div className="h-96 bg-canvas-50 rounded-2xl animate-pulse" />
      </main>
    );
  }

  if (!product) {
    return (
      <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-16 text-center">
        <h1 className="font-display text-2xl font-bold mb-2">Product not found</h1>
        <p className="text-sm text-charcoal-500 mb-6">
          This listing may have been deactivated or removed by its seller.
        </p>
        <button
          type="button"
          onClick={() => navigate({ page: 'catalog' })}
          className="px-5 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold cursor-pointer"
        >
          Back to Marketplace
        </button>
      </main>
    );
  }

  const isSaved = wishlist.includes(product.id);
  const maxAllowed = Math.min(product.stock, product.maxOrderQty || product.stock);
  const minAllowed = Math.min(maxAllowed || 1, product.minOrderQty || 1);
  const discountPct =
    product.mrp && product.mrp > product.price
      ? Math.round(((product.mrp - product.price) / product.mrp) * 100)
      : 0;

  return (
    <main className="max-w-[1400px] mx-auto px-4 lg:px-6 py-8 space-y-12">
      <button
        type="button"
        onClick={() => navigate({ page: 'catalog', categoryId: product.categoryId })}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-charcoal-500 hover:text-forest-900 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to {product.categoryName}
      </button>

      {/* Main PDP Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
        {/* Image Gallery */}
        <div className="space-y-3 lg:sticky lg:top-28">
          <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-canvas-50 border border-border-hairline">
            <SafeImage
              src={product.images[selectedImg] || product.images[0]}
              alt={product.name}
              fallbackLabel={product.categoryName}
              className="w-full h-full object-cover"
            />
          </div>
          {product.images.length > 1 && (
            <div className="flex gap-3 overflow-x-auto no-scrollbar">
              {product.images.map((img, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSelectedImg(i)}
                  className={`w-20 h-16 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                    i === selectedImg ? 'border-forest-900' : 'border-border-hairline'
                  }`}
                >
                  <SafeImage src={img} alt={`${product.name} view ${i + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Contiguous Purchase Module */}
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-charcoal-500">
              <span>{product.categoryName}</span>
              {(product.farmingMethod || product.organic) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-fresh-600 font-semibold">
                    {product.farmingMethod || 'Organic'} Farming
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className={product.stock > 0 ? 'text-fresh-600 font-medium tabular-nums' : 'text-red-600 font-medium'}>
                {product.stock > 0 ? `${product.stock} ${product.unit} available` : 'Out of stock'}
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-4xl font-bold text-charcoal-900 leading-tight">
              {product.name}
            </h1>

            <div className="flex flex-wrap items-center gap-3 text-sm pt-1">
              <span className="inline-flex items-center gap-1 font-semibold text-charcoal-900 tabular-nums">
                <Star className="w-4 h-4 fill-harvest-500 text-harvest-500" />
                {product.rating > 0 ? product.rating.toFixed(1) : 'New'}
              </span>
              <span className="text-charcoal-500 tabular-nums">
                ({product.reviewCount || 0} reviews)
              </span>
              <span aria-hidden="true" className="text-border-hairline">|</span>
              <button
                type="button"
                onClick={() => navigate({ page: 'store', storeId: product.storeId })}
                className="inline-flex items-center gap-1.5 text-forest-900 font-semibold hover:underline cursor-pointer"
              >
                <StoreIcon className="w-4 h-4" />
                {product.farmerName ? `${product.farmerName} (${product.storeName})` : product.storeName}
              </button>
            </div>
          </div>

          <div className="p-6 rounded-xl bg-canvas-50 border border-border-hairline space-y-5">
            <div className="flex items-baseline gap-3">
              <span className="font-display text-3xl font-bold text-charcoal-900 tabular-nums">
                ₹{product.price}
              </span>
              <span className="text-sm text-charcoal-500">per {product.unit}</span>
              {product.mrp && product.mrp > product.price && (
                <>
                  <span className="text-sm text-charcoal-500 line-through tabular-nums">
                    ₹{product.mrp}
                  </span>
                  <span className="text-xs font-semibold text-harvest-600 tabular-nums">
                    Save {discountPct}%
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="inline-flex items-center bg-white border border-border-hairline rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(minAllowed, q - 1))}
                  className="w-10 h-10 flex items-center justify-center hover:bg-canvas-50 cursor-pointer"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-12 text-center text-sm font-bold tabular-nums">{qty}</span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(maxAllowed || 1, q + 1))}
                  className="w-10 h-10 flex items-center justify-center hover:bg-canvas-50 cursor-pointer"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <span className="text-xs text-charcoal-500 tabular-nums">
                Min {minAllowed} · Max {maxAllowed || 0} per order
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={product.stock <= 0}
                onClick={() => addToCart(product, qty)}
                className="inline-flex items-center justify-center gap-2 py-3 px-5 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ShoppingCart className="w-4 h-4" />
                Add to Cart
              </button>
              <button
                type="button"
                disabled={product.stock <= 0}
                onClick={() => {
                  addToCart(product, qty);
                  navigate({ page: 'checkout' });
                }}
                className="py-3 px-5 rounded-lg bg-harvest-500 hover:bg-harvest-600 text-white text-sm font-semibold disabled:opacity-40 cursor-pointer transition-colors"
              >
                Buy Now
              </button>
            </div>

            <button
              type="button"
              onClick={() => toggleWishlist(product.id)}
              className="inline-flex items-center gap-2 text-xs font-semibold text-charcoal-700 hover:text-harvest-600 cursor-pointer"
            >
              <Heart className={`w-4 h-4 ${isSaved ? 'fill-harvest-500 text-harvest-500' : ''}`} />
              {isSaved ? 'Saved in Wishlist' : 'Save to Wishlist'}
            </button>
          </div>

          <div className="space-y-3 text-sm text-charcoal-700 leading-relaxed">
            <h2 className="font-display text-base font-bold text-charcoal-900">About this produce</h2>
            <p>{product.description}</p>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-border-hairline text-xs">
            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-fresh-600 shrink-0 mt-0.5" />
              <div>
                <dt className="text-charcoal-500">Farm origin</dt>
                <dd className="font-semibold text-charcoal-900">
                  {product.village ? `${product.village}, ` : ''}
                  {product.district}, {product.state}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-fresh-600 shrink-0 mt-0.5" />
              <div>
                <dt className="text-charcoal-500">Delivery estimate</dt>
                <dd className="font-semibold text-charcoal-900">
                  {product.deliveryAvailable ? '2–5 business days' : 'Pickup only'}
                </dd>
              </div>
            </div>
            {product.harvestDate && (
              <div className="flex items-start gap-2.5">
                <Calendar className="w-4 h-4 text-fresh-600 shrink-0 mt-0.5" />
                <div>
                  <dt className="text-charcoal-500">Harvested on</dt>
                  <dd className="font-semibold text-charcoal-900 tabular-nums">{product.harvestDate}</dd>
                </div>
              </div>
            )}
            {product.expiryDate && (
              <div className="flex items-start gap-2.5">
                <Calendar className="w-4 h-4 text-harvest-500 shrink-0 mt-0.5" />
                <div>
                  <dt className="text-charcoal-500">Best before / Expiry</dt>
                  <dd className="font-semibold text-charcoal-900 tabular-nums">{product.expiryDate}</dd>
                </div>
              </div>
            )}
          </dl>
        </div>
      </div>

      {/* Reviews Section */}
      <section className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-10 pt-8 border-t border-border-hairline">
        <div className="space-y-4">
          <h2 className="font-display text-xl font-bold text-charcoal-900">
            Customer Reviews ({reviews.length})
          </h2>
          {reviews.length === 0 ? (
            <p className="text-sm text-charcoal-500">No reviews yet. Be the first to review this farm listing.</p>
          ) : (
            <div className="space-y-4">
              {reviews.map((r) => (
                <div key={r.id} className="p-5 rounded-xl bg-white border border-border-hairline space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-charcoal-900">{r.customerName}</span>
                    <span className="inline-flex items-center gap-0.5">
                      {Array.from({ length: r.rating }).map((_, i) => (
                        <Star key={i} className="w-3.5 h-3.5 fill-harvest-500 text-harvest-500" />
                      ))}
                    </span>
                  </div>
                  <p className="text-sm text-charcoal-700 leading-relaxed">{r.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={(e) => void handleReviewSubmit(e)} className="p-6 rounded-xl bg-canvas-50 border border-border-hairline space-y-4 h-fit">
          <h3 className="font-display text-base font-bold text-charcoal-900">Write a review</h3>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-charcoal-700" htmlFor="review-rating">
              Rating
            </label>
            <select
              id="review-rating"
              value={ratingInput}
              onChange={(e) => setRatingInput(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
            >
              <option value={5}>5 — Excellent</option>
              <option value={4}>4 — Good</option>
              <option value={3}>3 — Average</option>
              <option value={2}>2 — Below Average</option>
              <option value={1}>1 — Poor</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-charcoal-700" htmlFor="review-comment">
              Your feedback
            </label>
            <textarea
              id="review-comment"
              rows={3}
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              placeholder="Share freshness, packaging, and taste notes..."
              className="w-full px-3 py-2 rounded-lg border border-border-hairline bg-white text-sm"
              maxLength={800}
            />
          </div>
          <button
            type="submit"
            disabled={submittingReview}
            className="w-full py-2.5 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {firebaseUser ? (submittingReview ? 'Submitting...' : 'Submit Review') : 'Sign in to Review'}
          </button>
        </form>
      </section>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="space-y-5 pt-6 border-t border-border-hairline">
          <h2 className="font-display text-xl font-bold text-charcoal-900">Related Harvests</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {related.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                onOpenProduct={(id) => navigate({ page: 'product', productId: id })}
                onOpenStore={(id) => navigate({ page: 'store', storeId: id })}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
