import { Minus, Plus, ShoppingBag, Store, Trash2, X } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { SafeImage } from './SafeImage';

interface CartDrawerProps {
  onCheckout: () => void;
  onBrowse: () => void;
}

export function CartDrawer({ onCheckout, onBrowse }: CartDrawerProps) {
  const {
    cart,
    cartCount,
    cartSubtotal,
    cartDrawerOpen,
    setCartDrawerOpen,
    settings,
    updateCartQty,
    removeFromCart,
  } = useMarketplace();

  if (!cartDrawerOpen) return null;

  // Group cart items visually by Farmer Store to preview multi-vendor splitting
  const grouped = new Map<string, { storeName: string; items: typeof cart; subtotal: number }>();
  for (const item of cart) {
    const existing = grouped.get(item.sellerId);
    if (existing) {
      existing.items.push(item);
      existing.subtotal += item.price * item.quantity;
    } else {
      grouped.set(item.sellerId, {
        storeName: item.storeName,
        items: [item],
        subtotal: item.price * item.quantity,
      });
    }
  }

  const freeShipLeft = Math.max(0, settings.freeShippingThreshold - cartSubtotal);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]">
      <div
        className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart"
      >
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-charcoal-900">
              Your cart ({cartCount})
            </h2>
            {grouped.size > 1 && (
              <p className="text-xs text-fresh-600 font-medium">
                Splits into {grouped.size} separate farmer shipments at checkout
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCartDrawerOpen(false)}
            className="w-9 h-9 rounded-lg hover:bg-canvas-50 flex items-center justify-center text-charcoal-700 cursor-pointer"
            aria-label="Close cart"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {cart.length > 0 && (
          <div className="px-5 py-2.5 bg-fresh-50 border-b border-border-hairline text-xs text-forest-900 font-medium">
            {freeShipLeft > 0 ? (
              <>Add ₹{freeShipLeft.toFixed(0)} more for free farm-to-door delivery</>
            ) : (
              <>You unlocked free delivery on this order</>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <div className="w-14 h-14 rounded-full bg-canvas-50 text-charcoal-500 flex items-center justify-center mb-4">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <h3 className="font-display text-base font-semibold text-charcoal-900 mb-1">
                Your cart is empty
              </h3>
              <p className="text-sm text-charcoal-500 mb-6 max-w-xs">
                Add fresh produce, grains, spices, or dairy from multiple verified farmers in one checkout.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCartDrawerOpen(false);
                  onBrowse();
                }}
                className="px-5 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-semibold hover:bg-forest-800 cursor-pointer"
              >
                Explore marketplace
              </button>
            </div>
          ) : (
            Array.from(grouped.entries()).map(([sellerId, group], idx) => (
              <section key={sellerId} className="space-y-3">
                <div className="flex items-center justify-between text-xs text-charcoal-500 pb-1.5 border-b border-border-hairline">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-forest-900">
                    <Store className="w-3.5 h-3.5" />
                    {group.storeName}
                  </span>
                  <span className="tabular-nums">
                    Shipment {idx + 1} · ₹{group.subtotal.toFixed(0)}
                  </span>
                </div>

                {group.items.map((item) => (
                  <div key={item.productId} className="flex gap-3">
                    <SafeImage
                      src={item.image}
                      alt={item.name}
                      className="w-16 h-16 rounded-lg object-cover shrink-0 bg-canvas-50 border border-border-hairline"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-charcoal-900 truncate">
                        {item.name}
                      </p>
                      <p className="text-xs text-charcoal-500 tabular-nums">
                        ₹{item.price} / {item.unit}
                      </p>
                      <div className="mt-2 flex items-center justify-between">
                        <div className="inline-flex items-center border border-border-hairline rounded-lg overflow-hidden">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.productId, item.quantity - 1)}
                            className="w-7 h-7 flex items-center justify-center hover:bg-canvas-50 cursor-pointer"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center text-xs font-semibold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.productId, item.quantity + 1)}
                            className="w-7 h-7 flex items-center justify-center hover:bg-canvas-50 cursor-pointer"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-sm font-bold text-charcoal-900 tabular-nums">
                            ₹{(item.price * item.quantity).toFixed(0)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.productId)}
                            className="text-charcoal-500 hover:text-red-600 cursor-pointer"
                            aria-label={`Remove ${item.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </section>
            ))
          )}
        </div>

        {cart.length > 0 && (() => {
          const deliveryCharge =
            cartSubtotal >= settings.freeShippingThreshold ? 0 : settings.defaultShippingFee;
          const taxAmount = Number(((cartSubtotal * settings.taxRatePercent) / 100).toFixed(2));
          const grandTotal = Number((cartSubtotal + deliveryCharge + taxAmount).toFixed(2));
          return (
            <div className="p-5 border-t border-border-hairline bg-white space-y-3">
              <dl className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <dt className="text-charcoal-500">Subtotal ({cartCount} items)</dt>
                  <dd className="tabular-nums font-semibold text-charcoal-900">
                    ₹{cartSubtotal.toFixed(2)}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-charcoal-500">Delivery Charges</dt>
                  <dd className="tabular-nums font-semibold text-fresh-600">
                    {deliveryCharge === 0 ? 'Free' : `₹${deliveryCharge.toFixed(2)}`}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-charcoal-500">GST ({settings.taxRatePercent}%)</dt>
                  <dd className="tabular-nums font-medium text-charcoal-700">
                    ₹{taxAmount.toFixed(2)}
                  </dd>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-border-hairline text-sm">
                  <dt className="font-bold text-charcoal-900">Total Amount</dt>
                  <dd className="font-display text-lg font-bold text-forest-900 tabular-nums">
                    ₹{grandTotal.toFixed(2)}
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={() => {
                  setCartDrawerOpen(false);
                  onCheckout();
                }}
                className="btn-press w-full py-3 rounded-xl bg-harvest-500 hover:bg-harvest-600 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Proceed to Checkout
              </button>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
