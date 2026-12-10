import React, { useState, useEffect } from 'react';
import { ShoppingBag, Eye, Package, Share2 } from 'lucide-react';
import { Product, ProductVariation } from '../types/index.ts';
import { useCart } from '../context/CartContext.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { getProductPrimaryImage } from '../utils/productMedia.ts';
import {
  formatCompactPackageSize,
  formatProductDisplayName,
  formatSellingUnitLabel,
  formatStockPackageDisplay,
  formatUnitPrice,
} from '../utils/productPricing.ts';
import { ShareProductModal } from './ShareProductModal.tsx';

interface ProductCardProps {
  product: Product;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const { addToCart } = useCart();
  const { settings, setSelectedProductForModal } = useStore();
  const [imageError, setImageError] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const primaryImage = getProductPrimaryImage(product);

  useEffect(() => {
    setImageError(false);
  }, [primaryImage]);

  const activePrice = product.price;
  const activeOriginalPrice = product.originalPrice;
  const activeStock = product.stock;
  const activeSku = product.sku;
  const displayTitle = formatProductDisplayName(
    product.name,
    product.packageQuantity,
    product.packageUnit
  );

  const isLowStock = activeStock > 0 && activeStock <= 10;
  const isOutOfStock = activeStock <= 0;
  const showAvailability = settings.showProductAvailability !== false;
  const compactPackageSize = formatCompactPackageSize(
    product.packageQuantity,
    product.packageUnit
  );
  const stockDisplay = formatStockPackageDisplay(
    activeStock,
    product.packageQuantity,
    product.packageUnit,
    product.unit
  );

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isOutOfStock) return;

    addToCart(
      {
        productId: product.id,
        productName: product.name,
        productImage: primaryImage,
        price: activePrice,
        unit: product.unit || 'pc',
        packageQuantity: product.packageQuantity,
        packageUnit: product.packageUnit,
        sku: activeSku,
        maxStock: activeStock,
      },
      1
    );
  };

  const handleViewDetails = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedProductForModal(product);
  };

  return (
    <article
      onClick={() => setSelectedProductForModal(product)}
      className="group min-w-0 bg-white rounded-2xl border border-neutral-200/90 shadow-xs hover:shadow-lg hover:border-[#0B4F47]/25 transition-all duration-200 flex flex-col justify-between overflow-hidden cursor-pointer hover:-translate-y-0.5"
    >
      <div className="min-w-0">
        {/* Product Image Container */}
        <div className="relative aspect-4/3 w-full bg-[#F8FAFA] flex items-center justify-center p-3 border-b border-neutral-100">
          {!imageError && primaryImage ? (
            <img
              src={primaryImage}
              alt={displayTitle}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="w-full h-full max-w-full max-h-full object-contain object-center"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#E6F7F2] to-[#F5F8F7] text-[#0B4F47] p-6 text-center rounded-xl">
              <Package className="w-8 h-8 opacity-60" />
              <span className="text-xs font-semibold truncate max-w-full">{displayTitle}</span>
            </div>
          )}

          {/* Single subtle promotional corner label when applicable */}
          {(product.promotionalDiscount || product.isBestSeller) && (
            <div className="absolute top-2.5 left-2.5 pointer-events-none">
              <span className="inline-block px-2.5 py-1 text-[11px] font-bold tracking-tight rounded-lg bg-[#07352F]/90 text-[#A3E635] backdrop-blur-xs shadow-xs">
                {product.promotionalDiscount
                  ? `Save ${product.promotionalDiscount}%`
                  : 'Bestseller'}
              </span>
            </div>
          )}

          {/* Compact Share Product icon button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsShareModalOpen(true);
            }}
            aria-label={`Share ${displayTitle}`}
            title="Share Product"
            className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-neutral-200/90 text-[#0B4F47] hover:text-[#07352F] shadow-xs flex items-center justify-center transition-all hover:scale-105 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Product Content */}
        <div className="p-5 space-y-2.5 min-w-0">
          {/* Unboxed Metadata Line */}
          <div className="flex items-center justify-between gap-2 text-xs text-[#526461]">
            <span className="font-semibold text-[#0B4F47] truncate">{product.category}</span>
            <span className="text-[11px] font-medium text-[#526461] shrink-0">
              Per {formatSellingUnitLabel(product.unit, product.packageQuantity, product.packageUnit)}
            </span>
          </div>

          <h3
            title={displayTitle}
            className="text-base font-bold text-[#182423] leading-snug truncate group-hover:text-[#0B4F47] transition-colors"
          >
            {displayTitle}
          </h3>

          <p className="text-xs text-[#4A5D5A] leading-relaxed line-clamp-2 min-h-[2.45rem]">
            {product.description}
          </p>

          {/* Interactive Product Variations Selector (when product has multiple options) */}

        </div>
      </div>

      {/* Pricing, Stock & Functional Actions */}
      <div className="px-5 pb-5 pt-3 border-t border-neutral-100 space-y-3.5">
        <div className="flex items-end justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-lg sm:text-xl font-extrabold font-mono text-[#182423] tabular-nums whitespace-nowrap">
                {formatUnitPrice(activePrice, product.unit, product.packageQuantity, product.packageUnit)}
              </span>
              {activeOriginalPrice && activeOriginalPrice > activePrice && (
                <span className="text-xs text-[#6B7D7A] line-through font-mono tabular-nums whitespace-nowrap">
                  {settings.currency}
                  {activeOriginalPrice.toLocaleString()}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#6B7D7A] font-mono truncate">SKU: {activeSku}</p>
          </div>

          {/* Explicit Stock & Package Size Status (e.g. 65 / 100g) or Package Size only when hidden */}
          <div className="text-right shrink-0">
            {isOutOfStock ? (
              <span className="text-xs font-bold text-rose-700">Out of Stock</span>
            ) : showAvailability ? (
              isLowStock ? (
                <span className="text-xs font-semibold text-amber-700 font-mono tabular-nums whitespace-nowrap">
                  Low: {stockDisplay}
                </span>
              ) : (
                <span className="text-xs font-semibold text-[#0B4F47] font-mono tabular-nums whitespace-nowrap">
                  {stockDisplay}
                </span>
              )
            ) : compactPackageSize ? (
              <span className="text-xs font-semibold text-[#0B4F47] font-mono whitespace-nowrap">
                {compactPackageSize}
              </span>
            ) : null}
          </div>
        </div>

        {/* Two Clear Functional Buttons: View Details & Add to Cart */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleViewDetails}
            className="py-2.5 px-3 rounded-xl border border-[#0B4F47]/20 bg-[#F5F8F7] hover:bg-[#E6F7F2] text-[#0B4F47] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>View Details</span>
          </button>

          <button
            type="button"
            onClick={handleQuickAdd}
            disabled={isOutOfStock}
            className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
              isOutOfStock
                ? 'bg-neutral-100 text-neutral-400 cursor-not-allowed'
                : 'bg-[#0B4F47] hover:bg-[#083C36] active:scale-[0.98] text-white shadow-xs'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0 text-[#A3E635]" />
            <span>{isOutOfStock ? 'Sold Out' : 'Add to Cart'}</span>
          </button>
        </div>
      </div>

      {isShareModalOpen && (
        <ShareProductModal
          product={product}
          priceOverride={activePrice}
          onClose={() => setIsShareModalOpen(false)}
        />
      )}
    </article>
  );
};
