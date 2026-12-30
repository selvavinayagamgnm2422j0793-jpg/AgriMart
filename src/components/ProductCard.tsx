import { Heart, Leaf, ShoppingCart, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMarketplace } from '../context/MarketplaceContext';
import { computeDiscountPercent, type Product } from '../types';
import { TiltCard3D } from './NaturalMotion';
import { SafeImage } from './SafeImage';

interface ProductCardProps {
  product: Product;
  onOpenProduct: (productId: string) => void;
  onOpenStore?: (storeId: string) => void;
}

export function ProductCard({ product, onOpenProduct, onOpenStore }: ProductCardProps) {
  const { t } = useTranslation();
  const { addToCart, toggleWishlist, wishlist } = useMarketplace();
  const isSaved = wishlist.includes(product.id);
  const discountPct =
    product.discountPercent ?? computeDiscountPercent(product.price, product.mrp);

  const methodLabel =
    product.farmingMethod || (product.organic ? 'Organic' : undefined);
  const farmerDisplay = product.farmerName || product.storeName;
  const locationDisplay = product.village
    ? `${product.village}, ${product.district}`
    : `${product.district}, ${product.state}`;

  const availabilityLabel =
    product.stock <= 0
      ? 'Out of stock'
      : product.stock <= 5
        ? `Only ${product.stock} ${product.unit} left`
        : `${product.stock} ${product.unit} available`;

  return (
    <TiltCard3D maxTilt={4.5}>
      <article className="group h-full flex flex-col bg-white border border-border-hairline hover:border-leaf-500 rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(23,77,50,0.04)] hover:shadow-[0_14px_28px_rgba(23,77,50,0.12)] transition-shadow duration-200">
        <div className="relative aspect-[4/3] bg-earth-50 overflow-hidden">
          <button
            type="button"
            onClick={() => onOpenProduct(product.id)}
            className="w-full h-full block cursor-pointer"
            aria-label={`View ${product.name}`}
          >
            <SafeImage
              src={product.images[0]}
              alt={product.name}
              fallbackLabel={product.categoryName}
              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
            />
          </button>

          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/95 text-charcoal-700 hover:text-harvest-600 flex items-center justify-center shadow-sm cursor-pointer transition-transform duration-150 active:scale-90"
            aria-label={isSaved ? t('removeFromWishlist') : t('addToWishlist')}
          >
            <Heart className={`w-4 h-4 ${isSaved ? 'fill-harvest-500 text-harvest-500' : ''}`} />
          </button>

          {discountPct > 0 && (
            <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-harvest-500 text-white text-xs font-semibold tabular-nums shadow-sm">
              {discountPct}% off
            </span>
          )}
        </div>

        <div className="p-4 flex flex-col flex-1">
          <div className="flex items-center gap-1.5 text-xs text-charcoal-500 mb-1 truncate">
            <span className="truncate">{product.categoryName}</span>
            {methodLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`inline-flex items-center gap-1 shrink-0 ${
                    methodLabel === 'Organic'
                      ? 'text-fresh-600 font-semibold'
                      : methodLabel === 'Natural'
                        ? 'text-forest-800 font-medium'
                        : 'text-charcoal-500'
                  }`}
                >
                  {methodLabel === 'Organic' && <Leaf className="w-3 h-3" />}
                  {methodLabel}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenProduct(product.id)}
            className="text-left text-[15px] font-semibold text-forest-900 leading-snug line-clamp-2 hover:text-fresh-600 transition-colors cursor-pointer mb-1.5"
          >
            {product.name}
          </button>

          <div className="flex items-center gap-1.5 text-xs text-charcoal-500 mb-1.5 min-w-0">
            {onOpenStore ? (
              <button
                type="button"
                onClick={() => onOpenStore(product.storeId)}
                className="hover:text-forest-900 hover:underline truncate cursor-pointer font-medium"
              >
                {farmerDisplay}
              </button>
            ) : (
              <span className="truncate font-medium">{farmerDisplay}</span>
            )}
            <span aria-hidden="true">·</span>
            <span className="truncate">{locationDisplay}</span>
          </div>

          <p
            className={`text-[11px] font-medium mb-3 ${
              product.stock <= 0
                ? 'text-red-700'
                : product.stock <= 5
                  ? 'text-harvest-600'
                  : 'text-fresh-600'
            }`}
          >
            {availabilityLabel}
          </p>

          <div className="mt-auto pt-3 border-t border-border-hairline flex items-end justify-between gap-3">
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-lg font-bold text-forest-900 tabular-nums">
                  ₹{product.price}
                </span>
                <span className="text-xs text-charcoal-500">/ {product.unit}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-charcoal-500 mt-0.5 tabular-nums">
                {product.mrp && product.mrp > product.price && (
                  <span className="line-through">₹{product.mrp}</span>
                )}
                <span className="inline-flex items-center gap-0.5 text-charcoal-700 font-medium">
                  <Star className="w-3 h-3 fill-harvest-500 text-harvest-500" />
                  {product.rating > 0 ? product.rating.toFixed(1) : 'New'}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={product.stock <= 0}
              onClick={() => addToCart(product, product.minOrderQty || 1)}
              className="btn-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-forest-900 text-white text-xs font-semibold hover:bg-forest-800 disabled:bg-charcoal-500/40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              {product.stock > 0 ? t('addToCart') : t('outOfStock')}
            </button>
          </div>
        </div>
      </article>
    </TiltCard3D>
  );
}
