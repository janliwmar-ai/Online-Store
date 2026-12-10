import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  ShoppingBag,
  Check,
  ShieldCheck,
  Truck,
  RefreshCw,
  AlertCircle,
  Play,
  Pause,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight,
  Package,
  Film,
  Share2,
} from 'lucide-react';
import { Product, ProductVariation } from '../types/index.ts';
import { useCart } from '../context/CartContext.tsx';
import { useStore } from '../context/StoreContext.tsx';
import {
  getProductPrimaryImage,
  getProductGalleryImages,
  parseProductVideoUrl,
} from '../utils/productMedia.ts';
import {
  formatCompactPackageSize,
  formatPackageSize,
  formatProductDisplayName,
  formatQuantity,
  formatSellingUnitLabel,
  formatStockPackageDisplay,
  formatUnitPrice,
  isWeightOrVolumeUnit,
} from '../utils/productPricing.ts';
import { renderFormattedDescription } from '../utils/productDescriptionFormatter.tsx';
import { ShareProductModal } from './ShareProductModal.tsx';

interface ProductDetailModalProps {
  product: Product;
  onClose: () => void;
  onBuyNow?: () => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  onClose,
  onBuyNow,
}) => {
  const { addToCart, setIsCartOpen } = useCart();
  const { settings, products, setSelectedProductForModal, showToast } = useStore();

  const galleryImages = useMemo(() => getProductGalleryImages(product), [product]);
  const primaryImage = useMemo(() => getProductPrimaryImage(product), [product]);
  const parsedVideo = useMemo(
    () => (product.videoUrl ? parseProductVideoUrl(product.videoUrl) : null),
    [product.videoUrl]
  );
  const hasValidVideo = Boolean(parsedVideo && parsedVideo.valid && !parsedVideo.isEmpty);

  const [activeMediaType, setActiveMediaType] = useState<'image' | 'video'>('image');
  const [selectedImageUrl, setSelectedImageUrl] = useState<string>(primaryImage);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const [quantity, setQuantity] = useState(1);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

  // Reset gallery, video playback, and variant when switching products
  useEffect(() => {
    setActiveMediaType('image');
    setSelectedImageUrl(primaryImage);
    setFailedImages({});
    setIsVideoPlaying(false);
    setIsShareModalOpen(false);
    setQuantity(1);
  }, [product.id, primaryImage]);

  // Escape key support to close modal cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const liveProduct = products.find((p) => p.id === product.id) || product;
  const activePrice = liveProduct.price;
  const activeOriginalPrice = liveProduct.originalPrice;
  const activeStock = liveProduct.stock;
  const activeSku = liveProduct.sku;
  const activeUnit = liveProduct.unit || 'pc';
  const packageSizeLabel = formatPackageSize(
    liveProduct.packageQuantity,
    liveProduct.packageUnit
  );
  const displayTitle = formatProductDisplayName(
    liveProduct.name,
    liveProduct.packageQuantity,
    liveProduct.packageUnit
  );
  const isOutOfStock = activeStock <= 0;
  const showAvailability = settings.showProductAvailability !== false;
  const stockPackageLabel = formatStockPackageDisplay(
    activeStock,
    liveProduct.packageQuantity,
    liveProduct.packageUnit,
    activeUnit
  );

  // Clamp chosen quantity if real-time stock drops while viewing product details
  useEffect(() => {
    if (showAvailability && activeStock > 0 && quantity > activeStock) {
      setQuantity(activeStock);
    }
  }, [showAvailability, activeStock, quantity]);

  const currentImageIndex = Math.max(
    0,
    galleryImages.findIndex((url) => url === selectedImageUrl)
  );

  const handleSelectPhoto = (url: string) => {
    if (videoElRef.current && !videoElRef.current.paused) {
      videoElRef.current.pause();
    }
    setIsVideoPlaying(false);
    setActiveMediaType('image');
    setSelectedImageUrl(url);
  };

  const handleStepPhoto = (delta: number) => {
    if (galleryImages.length === 0) return;
    const nextIdx = (currentImageIndex + delta + galleryImages.length) % galleryImages.length;
    handleSelectPhoto(galleryImages[nextIdx]);
  };

  const handleOpenVideoView = () => {
    if (!hasValidVideo) return;
    setActiveMediaType('video');
    setIsVideoPlaying(false);
  };

  const handleTogglePlayPause = () => {
    if (!hasValidVideo || !parsedVideo) return;

    if (activeMediaType !== 'video') {
      setActiveMediaType('video');
    }

    if (parsedVideo.kind === 'direct' && videoElRef.current) {
      if (videoElRef.current.paused) {
        videoElRef.current
          .play()
          .then(() => setIsVideoPlaying(true))
          .catch(() => setIsVideoPlaying(false));
      } else {
        videoElRef.current.pause();
        setIsVideoPlaying(false);
      }
      return;
    }

    if (parsedVideo.kind === 'youtube' && iframeRef.current?.contentWindow) {
      const cmd = isVideoPlaying ? 'pauseVideo' : 'playVideo';
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: cmd, args: [] }),
        '*'
      );
      setIsVideoPlaying((prev) => !prev);
      return;
    }

    if (parsedVideo.kind === 'vimeo' && iframeRef.current?.contentWindow) {
      const method = isVideoPlaying ? 'pause' : 'play';
      iframeRef.current.contentWindow.postMessage(JSON.stringify({ method }), '*');
      setIsVideoPlaying((prev) => !prev);
    }
  };

  // Related products in same category (or active catalog fallback), always showing their selected main photo
  const relatedProducts = useMemo(() => {
    const others = products.filter((p) => p.id !== product.id && p.status === 'active');
    const sameCategory = others.filter(
      (p) => p.category.toLowerCase() === product.category.toLowerCase()
    );
    const otherCategories = others.filter(
      (p) => p.category.toLowerCase() !== product.category.toLowerCase()
    );
    return [...sameCategory, ...otherCategories].slice(0, 3);
  }, [products, product.id, product.category]);

  const handleAddToCart = () => {
    if (isOutOfStock) return;
    if (quantity > activeStock) {
      if (showAvailability) {
        showToast(`Maximum available stock is ${stockPackageLabel}.`, 'error');
        setQuantity(activeStock);
      } else {
        showToast('Requested quantity exceeds currently available supply.', 'error');
      }
      return;
    }
    const added = addToCart(
      {
        productId: liveProduct.id,
        productName: liveProduct.name,
        productImage: primaryImage,
        price: activePrice,
        unit: activeUnit,
        packageQuantity: liveProduct.packageQuantity,
        packageUnit: liveProduct.packageUnit,
        sku: activeSku,
        maxStock: activeStock,
      },
      quantity
    );

    if (added) {
      onClose();
    }
  };

  const handleBuyNow = () => {
    if (isOutOfStock) return;
    if (quantity > activeStock) {
      if (showAvailability) {
        showToast(`Maximum available stock is ${stockPackageLabel}.`, 'error');
        setQuantity(activeStock);
      } else {
        showToast('Requested quantity exceeds currently available supply.', 'error');
      }
      return;
    }
    const added = addToCart(
      {
        productId: liveProduct.id,
        productName: liveProduct.name,
        productImage: primaryImage,
        price: activePrice,
        unit: activeUnit,
        packageQuantity: liveProduct.packageQuantity,
        packageUnit: liveProduct.packageUnit,
        sku: activeSku,
        maxStock: activeStock,
      },
      quantity
    );
    if (!added) return;
    onClose();
    if (onBuyNow) {
      onBuyNow();
    } else {
      setIsCartOpen(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-neutral-950/65 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden my-auto max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Close Bar */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute top-4 right-4 z-20 w-9 h-9 rounded-full bg-white/95 hover:bg-neutral-100 border border-neutral-200 flex items-center justify-center text-neutral-600 hover:text-neutral-900 shadow-xs transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="grid grid-cols-1 md:grid-cols-12">
            {/* Left Column: Product Gallery & Video Showcase */}
            <div className="md:col-span-6 bg-[#F6F8F7] p-5 sm:p-6 flex flex-col gap-4 border-b md:border-b-0 md:border-r border-neutral-200">
              {/* Primary Visual Stage */}
              <div className="relative w-full h-72 sm:h-88 md:h-[400px] rounded-2xl bg-white border border-neutral-200/80 flex items-center justify-center p-4 sm:p-5 shadow-2xs">
                {activeMediaType === 'video' && hasValidVideo && parsedVideo ? (
                  <div className="w-full h-full bg-neutral-950 rounded-xl overflow-hidden flex flex-col justify-center">
                    {parsedVideo.kind === 'direct' ? (
                      <video
                        ref={videoElRef}
                        src={parsedVideo.embedUrl}
                        controls
                        playsInline
                        preload="metadata"
                        onPlay={() => setIsVideoPlaying(true)}
                        onPause={() => setIsVideoPlaying(false)}
                        onEnded={() => setIsVideoPlaying(false)}
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : (
                      <iframe
                        ref={iframeRef}
                        src={parsedVideo.embedUrl}
                        title={`${product.name} product video`}
                        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="w-full h-full border-0"
                      />
                    )}
                  </div>
                ) : selectedImageUrl && !failedImages[selectedImageUrl] ? (
                  <img
                    src={selectedImageUrl}
                    alt={product.name}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [selectedImageUrl]: true }))
                    }
                    className="w-full h-full max-w-full max-h-full object-contain object-center transition-opacity duration-200"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#E6F7F2] to-[#F5F8F7] text-[#0B4F47] p-6 text-center rounded-xl">
                    <Package className="w-10 h-10 opacity-60" />
                    <span className="text-xs font-semibold">{product.name}</span>
                  </div>
                )}

                {/* Promotional Discount Corner Label */}
                {product.promotionalDiscount && activeMediaType === 'image' && (
                  <div className="absolute top-3 left-3 bg-[#07352F] text-[#A3E635] text-[11px] font-bold px-2.5 py-1 rounded-lg shadow-sm pointer-events-none">
                    Save {product.promotionalDiscount}%
                  </div>
                )}

                {/* Left / Right Gallery Arrows when multiple photos exist */}
                {activeMediaType === 'image' && galleryImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleStepPhoto(-1)}
                      aria-label="Previous product photo"
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-neutral-200 text-neutral-700 flex items-center justify-center shadow-xs transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStepPhoto(1)}
                      aria-label="Next product photo"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-neutral-200 text-neutral-700 flex items-center justify-center shadow-xs transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>

              {/* Video Controls Bar (when product has a valid video URL) */}
              {hasValidVideo && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white border border-neutral-200">
                  <div className="flex items-center gap-2 text-xs text-neutral-700 font-semibold min-w-0">
                    <Film className="w-4 h-4 text-[#0B4F47] shrink-0" />
                    <span className="truncate">
                      {activeMediaType === 'video' ? 'Product Video Player' : 'Product Video Available'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {activeMediaType === 'video' ? (
                      <>
                        <button
                          type="button"
                          onClick={handleTogglePlayPause}
                          className="px-3 py-1.5 rounded-lg bg-[#0B4F47] hover:bg-[#07352F] text-white text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {isVideoPlaying ? (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              <span>Pause Video</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" />
                              <span>Play Video</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectPhoto(selectedImageUrl || primaryImage)}
                          className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>Photos</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={handleOpenVideoView}
                        className="px-3 py-1.5 rounded-lg bg-[#0B4F47] hover:bg-[#07352F] text-white text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5 text-[#A3E635]" />
                        <span>Play Video</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Clickable Thumbnail Strip (Photos + Video Tile) */}
              {(galleryImages.length > 1 || hasValidVideo) && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-neutral-500 font-medium">
                    <span>
                      {galleryImages.length} {galleryImages.length === 1 ? 'Photo' : 'Photos'}
                      {hasValidVideo ? ' · 1 Video' : ''}
                    </span>
                    {activeMediaType === 'image' && galleryImages.length > 1 && (
                      <span className="tabular-nums">
                        {currentImageIndex + 1} / {galleryImages.length}
                        {selectedImageUrl === primaryImage ? ' · Main Photo' : ''}
                      </span>
                    )}
                  </div>

                  <div className="flex items-start gap-2.5 overflow-x-auto pb-1">
                    {galleryImages.map((imgUrl, idx) => {
                      const isActive =
                        activeMediaType === 'image' && selectedImageUrl === imgUrl;
                      return (
                        <button
                          key={`${imgUrl}-${idx}`}
                          type="button"
                          onClick={() => handleSelectPhoto(imgUrl)}
                          aria-label={`View product photo ${idx + 1}`}
                          className={`flex flex-col items-center shrink-0 rounded-xl border bg-white transition-all cursor-pointer overflow-hidden ${
                            isActive
                              ? 'border-[#0B4F47] ring-2 ring-[#0B4F47]'
                              : 'border-neutral-200 hover:border-[#0B4F47]/50 opacity-90 hover:opacity-100'
                          }`}
                        >
                          <div className="w-18 h-18 p-1.5 bg-white flex items-center justify-center">
                            {!failedImages[imgUrl] ? (
                              <img
                                src={imgUrl}
                                alt={`${product.name} view ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedImages((prev) => ({ ...prev, [imgUrl]: true }))
                                }
                                className="w-full h-full max-w-full max-h-full object-contain object-center"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center bg-neutral-100 text-neutral-400 rounded-md">
                                <ImageIcon className="w-4 h-4" />
                              </div>
                            )}
                          </div>
                          {idx === 0 && (
                            <span className="w-full bg-[#F2F7F5] border-t border-neutral-100 text-[#0B4F47] text-[9px] font-bold text-center py-0.5">
                              Main
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {hasValidVideo && parsedVideo && (
                      <button
                        type="button"
                        onClick={handleOpenVideoView}
                        aria-label="Open product video player"
                        className={`relative w-18 h-18 rounded-xl overflow-hidden shrink-0 border transition-all cursor-pointer flex flex-col items-center justify-center bg-neutral-900 text-white ${
                          activeMediaType === 'video'
                            ? 'border-[#0B4F47] ring-2 ring-[#0B4F47]'
                            : 'border-neutral-300 hover:border-[#0B4F47]'
                        }`}
                      >
                        {parsedVideo.thumbnailUrl && (
                          <img
                            src={parsedVideo.thumbnailUrl}
                            alt="Product video preview"
                            referrerPolicy="no-referrer"
                            className="absolute inset-0 w-full h-full object-contain object-center opacity-55"
                          />
                        )}
                        <div className="relative z-10 w-7 h-7 rounded-full bg-white/90 text-[#0B4F47] flex items-center justify-center shadow-xs">
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        </div>
                        <span className="relative z-10 text-[9px] font-bold mt-0.5 drop-shadow">
                          Video
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Contiguous Purchase Module */}
            <div className="md:col-span-6 p-6 sm:p-8 flex flex-col justify-between space-y-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 mb-1">
                  <span className="text-[#0B4F47] uppercase tracking-wider">
                    {product.category}
                  </span>
                  <span>·</span>
                  <span className="font-mono">SKU: {activeSku}</span>
                </div>

                <h2 className="text-xl sm:text-2xl font-bold text-neutral-900 leading-snug pr-8">
                  {displayTitle}
                </h2>

                {/* Pricing */}
                <div className="mt-3 flex items-baseline gap-3">
                  <span className="text-2xl font-bold font-mono text-neutral-950 tabular-nums">
                    {formatUnitPrice(
                      activePrice,
                      activeUnit,
                      liveProduct.packageQuantity,
                      liveProduct.packageUnit
                    )}
                  </span>
                  {activeOriginalPrice && activeOriginalPrice > activePrice && (
                    <span className="text-sm font-mono text-neutral-400 line-through tabular-nums">
                      {settings.currency}
                      {activeOriginalPrice.toLocaleString()}
                    </span>
                  )}
                  {liveProduct.promotionalDiscount && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                      Save {settings.currency}
                      {(activeOriginalPrice ? activeOriginalPrice - activePrice : 0).toLocaleString()}
                    </span>
                  )}
                </div>

                {/* Package Content & Selling Unit Summary */}
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600">
                  {packageSizeLabel && (
                    <span>
                      Package Size:{' '}
                      <strong className="text-neutral-900">{packageSizeLabel}</strong>
                    </span>
                  )}
                  <span>
                    Sold Per:{' '}
                    <strong className="text-neutral-900">
                      {formatSellingUnitLabel(
                        activeUnit,
                        liveProduct.packageQuantity,
                        liveProduct.packageUnit
                      )}
                    </strong>
                  </span>
                </div>

                {/* Stock Status */}
                {(isOutOfStock || showAvailability) && (
                  <div className="mt-2 text-xs font-medium">
                    {isOutOfStock ? (
                      <span className="text-rose-600 flex items-center gap-1 font-semibold">
                        <AlertCircle className="w-4 h-4" /> Out of Stock
                      </span>
                    ) : activeStock <= 10 ? (
                      <span className="text-amber-600 flex items-center gap-1 font-semibold">
                        <AlertCircle className="w-4 h-4" /> Low Stock: <span className="font-mono">{stockPackageLabel}</span>
                      </span>
                    ) : (
                      <span className="text-emerald-700 flex items-center gap-1 font-semibold">
                        <Check className="w-4 h-4" /> Stock: <span className="font-mono">{stockPackageLabel}</span>
                      </span>
                    )}
                  </div>
                )}

                {/* Description */}
                <div className="border-t border-neutral-100 pt-3 mt-4">
                  {renderFormattedDescription(
                    product.description,
                    'text-xs sm:text-sm text-neutral-600 space-y-3 leading-relaxed'
                  )}
                </div>

                {/* Quantity Stepper */}
                <div className="mt-5 space-y-2">
                  <div className="flex items-center gap-4">
                    <label className="text-xs font-bold text-neutral-800 uppercase tracking-wide">
                      Quantity ({activeUnit}):
                    </label>
                    <div className="flex items-center border border-neutral-300 rounded-lg overflow-hidden bg-white">
                      <button
                        type="button"
                        onClick={() => {
                          const step = isWeightOrVolumeUnit(activeUnit) ? 0.5 : 1;
                          const min = isWeightOrVolumeUnit(activeUnit) ? 0.1 : 1;
                          setQuantity((q) => Math.max(min, Math.round((q - step) * 10000) / 10000));
                        }}
                        disabled={isOutOfStock}
                        className="w-8 h-8 flex items-center justify-center text-neutral-600 hover:bg-neutral-100 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        step={isWeightOrVolumeUnit(activeUnit) ? '0.1' : '1'}
                        min={isWeightOrVolumeUnit(activeUnit) ? '0.1' : '1'}
                        max={showAvailability ? activeStock : undefined}
                        disabled={isOutOfStock}
                        value={quantity}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!isNaN(val) && activeStock > 0) {
                            const clean = Math.max(0.01, Math.round(val * 10000) / 10000);
                            setQuantity(showAvailability ? Math.min(activeStock, clean) : clean);
                          } else {
                            setQuantity(1);
                          }
                        }}
                        className="w-16 text-center text-xs font-mono font-bold text-neutral-900 tabular-nums py-1 focus:outline-none disabled:bg-neutral-100 disabled:text-neutral-400"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const step = isWeightOrVolumeUnit(activeUnit) ? 0.5 : 1;
                          const next = Math.round((quantity + step) * 10000) / 10000;
                          if (next <= activeStock) {
                            setQuantity(next);
                          } else {
                            showToast(
                              showAvailability
                                ? `Maximum available stock is ${stockPackageLabel}.`
                                : 'Requested quantity exceeds currently available supply.',
                              'error'
                            );
                          }
                        }}
                        disabled={isOutOfStock}
                        className="w-8 h-8 flex items-center justify-center text-neutral-600 hover:bg-neutral-100 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Dynamic subtotal preview for weight or multiple quantities */}
                  <div className="text-xs text-neutral-600 font-medium pt-1">
                    Total: <span className="font-mono font-bold text-neutral-950 text-sm">
                      {settings.currency}{(Math.round(activePrice * quantity * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                    </span>
                    <span className="text-neutral-500 text-[11px] ml-1.5">
                      (
                      {isWeightOrVolumeUnit(activeUnit) && packageSizeLabel
                        ? `${quantity} × ${formatUnitPrice(activePrice, activeUnit, liveProduct.packageQuantity, liveProduct.packageUnit)}`
                        : `${formatQuantity(quantity, activeUnit)} × ${formatUnitPrice(activePrice, activeUnit, liveProduct.packageQuantity, liveProduct.packageUnit)}`}
                      )
                    </span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-4 border-t border-neutral-100">
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={isOutOfStock}
                    className="w-full py-3 px-4 rounded-xl font-bold text-xs bg-neutral-900 text-white hover:bg-neutral-800 active:scale-98 transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ShoppingBag className="w-4 h-4 text-[#A3E635]" />
                    <span>Add to Cart</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleBuyNow}
                    disabled={isOutOfStock}
                    className="w-full py-3 px-4 rounded-xl font-bold text-xs bg-[#0B4F47] text-white hover:bg-[#07352F] active:scale-98 transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                  >
                    <span>Buy Now</span>
                  </button>
                </div>

                {/* Prominent Share Product Button */}
                <button
                  type="button"
                  onClick={() => setIsShareModalOpen(true)}
                  className="w-full py-2.5 px-4 rounded-xl font-bold text-xs border border-[#0B4F47]/25 bg-[#F4F9F7] hover:bg-[#E6F7F2] text-[#0B4F47] transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>Share Product</span>
                </button>

                {/* Trust Badges */}
                <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
                  <span className="flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-neutral-400" /> Fast Delivery
                  </span>
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-neutral-400" /> Cash on Delivery
                  </span>
                  <span className="flex items-center gap-1">
                    <RefreshCw className="w-3.5 h-3.5 text-neutral-400" /> Quality Guaranteed
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Related Products Section (always uses each product's selected main photo) */}
          {relatedProducts.length > 0 && (
            <div className="border-t border-neutral-200 bg-[#F9FBFA] px-5 sm:px-8 py-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                  Related Cleaning Essentials
                </h3>
                <span className="text-[11px] text-neutral-500">
                  Click any product to view details
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {relatedProducts.map((rel) => {
                  const relImg = getProductPrimaryImage(rel);
                  const relDisplayTitle = formatProductDisplayName(
                    rel.name,
                    rel.packageQuantity,
                    rel.packageUnit
                  );
                  return (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => setSelectedProductForModal(rel)}
                      className="flex items-center gap-3 p-2.5 rounded-2xl bg-white border border-neutral-200 hover:border-[#0B4F47]/45 hover:shadow-sm transition-all text-left cursor-pointer group"
                    >
                      <div className="w-16 h-16 rounded-xl bg-[#F8FAFA] border border-neutral-200 p-1 flex items-center justify-center shrink-0">
                        {relImg ? (
                          <img
                            src={relImg}
                            alt={relDisplayTitle}
                            referrerPolicy="no-referrer"
                            className="w-full h-full max-w-full max-h-full object-contain object-center"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#0B4F47]">
                            <Package className="w-5 h-5 opacity-50" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-semibold text-[#0B4F47] truncate">
                          {rel.category}
                        </p>
                        <p
                          title={relDisplayTitle}
                          className="text-xs font-bold text-neutral-900 truncate group-hover:text-[#0B4F47]"
                        >
                          {relDisplayTitle}
                        </p>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p className="text-xs font-mono font-bold text-neutral-800 tabular-nums">
                            {formatUnitPrice(rel.price, rel.unit, rel.packageQuantity, rel.packageUnit)}
                          </p>
                          <span
                            className={`text-[10px] font-mono font-semibold tabular-nums shrink-0 ${
                              rel.stock <= 0 ? 'text-rose-600' : 'text-[#0B4F47]'
                            }`}
                          >
                            {rel.stock <= 0
                              ? 'Out of Stock'
                              : showAvailability
                              ? formatStockPackageDisplay(rel.stock, rel.packageQuantity, rel.packageUnit, rel.unit)
                              : formatCompactPackageSize(rel.packageQuantity, rel.packageUnit)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {isShareModalOpen && (
        <ShareProductModal
          product={liveProduct}
          priceOverride={activePrice}
          onClose={() => setIsShareModalOpen(false)}
        />
      )}
    </div>
  );
};
