import React, { useState } from 'react';
import { X, Trash2, ArrowRight, Tag, ShoppingBag, ShieldCheck } from 'lucide-react';
import { useCart } from '../context/CartContext.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { getProductPrimaryImage } from '../utils/productMedia.ts';
import {
  formatProductDisplayName,
  formatQuantity,
  formatStockPackageDisplay,
  formatUnitPrice,
  isWeightOrVolumeUnit,
} from '../utils/productPricing.ts';

interface CartDrawerProps {
  onOpenCheckout: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({ onOpenCheckout }) => {
  const {
    cart,
    isCartOpen,
    setIsCartOpen,
    updateQuantity,
    removeFromCart,
    subtotal,
    deliveryFee,
    appliedDiscount,
    discountDeduction,
    totalAmount,
    applyDiscountCode,
    removeDiscount,
  } = useCart();

  const { settings, products } = useStore();
  const [couponInput, setCouponInput] = useState('');
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const [couponError, setCouponError] = useState('');

  if (!isCartOpen) return null;

  const showAvailability = settings.showProductAvailability !== false;
  const freeDeliveryDiff = Math.max(0, settings.freeDeliveryThreshold - subtotal);
  const freeDeliveryPercent = Math.min(100, (subtotal / settings.freeDeliveryThreshold) * 100);
  const hasStockConflict = cart.some((item) => {
    const liveProd = products.find((p) => p.id === item.productId || p.sku === item.sku);
    const liveMax = liveProd ? liveProd.stock : item.maxStock;
    return liveMax <= 0 || item.quantity > liveMax;
  });

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;
    setCouponError('');
    setIsApplyingCoupon(true);
    const res = await applyDiscountCode(couponInput.trim());
    setIsApplyingCoupon(false);
    if (res.success) {
      setCouponInput('');
    } else {
      setCouponError(res.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-neutral-950/50 backdrop-blur-xs flex justify-end">
      <div
        className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between animate-in slide-in-from-right duration-300"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-emerald-800" />
            <h2 className="text-base font-bold text-neutral-900">Your Shopping Cart</h2>
            <span className="text-xs font-mono text-neutral-500 font-semibold">
              ({cart.length} {cart.length === 1 ? 'item' : 'items'})
            </span>
          </div>

          <button
            onClick={() => setIsCartOpen(false)}
            aria-label="Close cart"
            className="w-8 h-8 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free Shipping Progress bar */}
        <div className="px-5 py-3 bg-emerald-50/70 border-b border-emerald-100 text-xs">
          {freeDeliveryDiff > 0 ? (
            <div>
              <p className="text-emerald-900 font-medium">
                Add <span className="font-bold font-mono">{settings.currency}{freeDeliveryDiff.toLocaleString()}</span> more for <span className="font-bold text-emerald-950">FREE Delivery</span>!
              </p>
              <div className="w-full bg-emerald-200/80 rounded-full h-1.5 mt-1.5 overflow-hidden">
                <div
                  className="bg-emerald-700 h-full rounded-full transition-all duration-300"
                  style={{ width: `${freeDeliveryPercent}%` }}
                />
              </div>
            </div>
          ) : (
            <p className="text-emerald-900 font-bold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700" /> You qualified for FREE Delivery!
            </p>
          )}
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-neutral-500 space-y-3">
              <div className="w-16 h-16 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-400">
                <ShoppingBag className="w-8 h-8" />
              </div>
              <p className="font-bold text-neutral-800 text-sm">Your cart is empty</p>
              <p className="text-xs max-w-xs text-neutral-500">
                Browse our premium dishwashing liquids, eco refills, and cleaners to get started!
              </p>
              <button
                onClick={() => setIsCartOpen(false)}
                className="mt-2 px-5 py-2.5 bg-neutral-900 text-white text-xs font-semibold rounded-xl hover:bg-neutral-800 transition-colors"
              >
                Browse Products
              </button>
            </div>
          ) : (
            cart.map((item) => {
              const liveProd = products.find((p) => p.id === item.productId || p.sku === item.sku);
              const displayImage = getProductPrimaryImage(liveProd) || item.productImage;
              const activeUnit = liveProd?.unit || item.unit || 'pc';
              const activePrice = liveProd?.price ?? item.price;
              const activePkgQty = liveProd ? liveProd.packageQuantity : item.packageQuantity;
              const activePkgUnit = liveProd ? liveProd.packageUnit : item.packageUnit;
              const activeMaxStock = liveProd ? liveProd.stock : item.maxStock;
              const isItemOutOfStock = activeMaxStock <= 0;
              const isOverStock = !isItemOutOfStock && item.quantity > activeMaxStock;
              const stockLabel = formatStockPackageDisplay(
                activeMaxStock,
                activePkgQty,
                activePkgUnit,
                activeUnit
              );
              const displayName = formatProductDisplayName(
                liveProd?.name || item.productName,
                activePkgQty,
                activePkgUnit
              );
              const itemTotal = Math.round(activePrice * item.quantity * 100) / 100;
              return (
              <div
                key={item.sku}
                className="flex gap-3.5 p-3 rounded-xl border border-neutral-200/80 bg-neutral-50/50 hover:bg-white hover:border-neutral-300 transition-colors"
              >
                {/* Thumbnail */}
                <div className="w-20 h-20 rounded-xl bg-white p-1.5 flex items-center justify-center shrink-0 border border-neutral-200">
                  <img
                    src={displayImage}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full max-w-full max-h-full object-contain object-center"
                  />
                </div>

                {/* Details */}
                <div className="flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-1">
                      <h4 title={displayName} className="text-xs font-bold text-neutral-900 line-clamp-1">
                        {displayName}
                      </h4>
                      <button
                        onClick={() => removeFromCart(item.sku)}
                        aria-label={`Remove ${displayName}`}
                        className="text-neutral-400 hover:text-rose-600 transition-colors cursor-pointer p-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                      <span className="text-neutral-400">SKU: {item.sku}</span>
                      {isItemOutOfStock ? (
                        <span className="text-rose-600 font-bold">Out of Stock</span>
                      ) : showAvailability ? (
                        <span
                          className={
                            isOverStock
                              ? 'text-rose-600 font-bold'
                              : 'text-[#0B4F47] font-semibold'
                          }
                        >
                          Stock: {stockLabel}
                        </span>
                      ) : isOverStock ? (
                        <span className="text-rose-600 font-bold">Quantity unavailable</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex flex-col">
                      <span className="font-mono text-xs font-bold text-neutral-900 tabular-nums">
                        {settings.currency}{itemTotal.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                      </span>
                      <span className="text-[10px] text-neutral-500 font-mono">
                        {formatUnitPrice(activePrice, activeUnit, activePkgQty, activePkgUnit)}
                      </span>
                    </div>

                    {/* Quantity Stepper */}
                    <div className="flex items-center border border-neutral-300 rounded-md bg-white">
                      <button
                        onClick={() => {
                          const step = isWeightOrVolumeUnit(activeUnit) ? 0.5 : 1;
                          const next = Math.max(0, Math.round((item.quantity - step) * 10000) / 10000);
                          updateQuantity(item.sku, next);
                        }}
                        className="w-6 h-6 flex items-center justify-center text-xs text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                      >
                        -
                      </button>
                      <span className="px-2 text-center text-xs font-mono font-semibold tabular-nums whitespace-nowrap">
                        {formatQuantity(item.quantity, activeUnit)}
                      </span>
                      <button
                        disabled={isItemOutOfStock || item.quantity >= activeMaxStock}
                        onClick={() => {
                          const step = isWeightOrVolumeUnit(activeUnit) ? 0.5 : 1;
                          const next = Math.round((item.quantity + step) * 10000) / 10000;
                          updateQuantity(item.sku, next);
                        }}
                        className="w-6 h-6 flex items-center justify-center text-xs text-neutral-600 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              );
            })
          )}
        </div>

        {/* Footer / Calculation & Checkout */}
        {cart.length > 0 && (
          <div className="p-4 sm:p-5 border-t border-neutral-200 bg-white space-y-4 shadow-lg">
            {/* Promo Code Form */}
            {appliedDiscount ? (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs text-emerald-950 font-medium">
                <div className="flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    Applied <strong className="font-mono">{appliedDiscount.code}</strong> (
                    {appliedDiscount.type === 'percentage'
                      ? `${appliedDiscount.value}% off`
                      : appliedDiscount.type === 'fixed'
                      ? `${settings.currency}${appliedDiscount.value} off`
                      : 'Free Shipping'}
                    )
                  </span>
                </div>
                <button
                  onClick={removeDiscount}
                  className="text-rose-600 hover:text-rose-700 text-xs font-bold cursor-pointer"
                >
                  Remove
                </button>
              </div>
            ) : (
              <form onSubmit={handleApplyCoupon} className="space-y-1">
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter Promo Code (e.g. BUBBLES15)"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    className="flex-1 px-3 py-2 text-xs border border-neutral-300 rounded-xl uppercase tracking-wider font-mono focus:outline-none focus:ring-1 focus:ring-emerald-700"
                  />
                  <button
                    type="submit"
                    disabled={isApplyingCoupon || !couponInput.trim()}
                    className="px-4 py-2 bg-neutral-900 text-white text-xs font-semibold rounded-xl hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
                {couponError && <p className="text-[11px] text-rose-600">{couponError}</p>}
              </form>
            )}

            {/* Calculations Breakdown */}
            <div className="space-y-1.5 text-xs text-neutral-600 border-t border-neutral-100 pt-3">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums text-neutral-900">
                  {settings.currency}{subtotal.toLocaleString()}
                </span>
              </div>

              {discountDeduction > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">
                    -{settings.currency}{discountDeduction.toLocaleString()}
                  </span>
                </div>
              )}

              <div className="flex justify-between">
                <span>Estimated Delivery Fee</span>
                <span className="font-mono tabular-nums text-neutral-900">
                  {deliveryFee === 0 ? (
                    <span className="text-emerald-700 font-semibold">FREE</span>
                  ) : (
                    `${settings.currency}${deliveryFee.toLocaleString()}`
                  )}
                </span>
              </div>

              <div className="flex justify-between text-base font-bold text-neutral-950 pt-2 border-t border-neutral-200">
                <span>Total Amount</span>
                <span className="font-mono tabular-nums">
                  {settings.currency}{totalAmount.toLocaleString()}
                </span>
              </div>
            </div>

            {hasStockConflict && (
              <p className="text-[11px] text-rose-700 font-semibold bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                Please remove out-of-stock items or reduce quantities to match available stock before checking out.
              </p>
            )}

            {/* Checkout CTA */}
            <button
              disabled={hasStockConflict}
              onClick={() => {
                if (hasStockConflict) return;
                setIsCartOpen(false);
                onOpenCheckout();
              }}
              className="w-full py-3.5 bg-emerald-900 text-white font-bold text-sm rounded-xl hover:bg-emerald-950 active:scale-98 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-md cursor-pointer"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
