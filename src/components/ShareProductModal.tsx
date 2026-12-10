import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Share2,
  Copy,
  Check,
  Mail,
  MessageSquare,
  Link2,
  Smartphone,
  Package,
  ExternalLink,
} from 'lucide-react';
import { Product } from '../types/index.ts';
import { useStore } from '../context/StoreContext.tsx';
import { getProductPrimaryImage } from '../utils/productMedia.ts';
import {
  buildProductSharePayload,
  buildPlatformShareLinks,
  copyTextToClipboard,
  isMobileDevice,
  isNativeWebShareSupported,
  tryShareWithNativeSheet,
} from '../utils/productShare.ts';

interface ShareProductModalProps {
  product: Product;
  priceOverride?: number;
  onClose: () => void;
}

const FacebookIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M22.675 0H1.325C.593 0 0 .593 0 1.325v21.351C0 23.407.593 24 1.325 24H12.82v-9.294H9.692V11.08h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.626h-3.12V24h6.116c.73 0 1.323-.593 1.323-1.325V1.325C24 .593 23.407 0 22.675 0z" />
  </svg>
);

const MessengerIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 0C5.24 0 0 4.95 0 11.64c0 3.5 1.43 6.52 3.77 8.61.2.17.31.42.32.68l.07 2.13a.96.96 0 0 0 1.35.85l2.38-1.05a.98.98 0 0 1 .64-.05c1.09.3 2.26.47 3.47.47 6.76 0 12-4.95 12-11.64S18.76 0 12 0zm1.19 15.67-3.06-3.26-5.97 3.26 6.56-6.97 3.13 3.26 5.9-3.26-6.56 6.97z" />
  </svg>
);

const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.031 0C5.39 0 .006 5.383.006 12.025c0 2.12.554 4.187 1.606 6.01L0 24l6.135-1.609a12.01 12.01 0 0 0 5.896 1.503h.005c6.639 0 12.024-5.385 12.024-12.026A11.98 11.98 0 0 0 20.54 3.52 11.95 11.95 0 0 0 12.031 0zm6.993 16.957c-.296.833-1.737 1.594-2.405 1.693-.614.09-1.39.128-2.244-.14-.517-.164-1.181-.384-2.032-.752-3.574-1.544-5.91-5.144-6.088-5.381-.178-.238-1.454-1.933-1.454-3.688 0-1.755.919-2.617 1.245-2.974.326-.357.712-.446.949-.446.238 0 .475.002.683.012.22.011.514-.083.804.613.297.714 1.009 2.468 1.098 2.647.089.178.148.387.03.625-.119.238-.178.387-.356.595-.178.208-.375.465-.535.624-.178.179-.364.372-.156.729.208.357.925 1.525 1.986 2.47 1.364 1.216 2.515 1.593 2.871 1.771.357.179.565.149.773-.089.208-.238.891-1.041 1.129-1.398.238-.357.475-.297.802-.178.327.119 2.08.981 2.437 1.159.357.179.594.268.683.417.089.148.089.862-.208 1.695z" />
  </svg>
);

const ViberIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M11.398.002C9.473.028 5.331.344 3.014 2.467 1.294 4.177.696 6.678.633 9.797c-.066 3.12-.144 8.969 5.5 10.562h.005l-.005 2.421s-.038.98.61 1.181c.776.242 1.234-.5 1.977-1.302.41-.443.976-1.084 1.404-1.58 3.87.324 6.846-.418 7.182-.528.781-.254 5.204-.82 5.92-6.697.74-6.058-.36-9.884-2.34-11.608l-.002-.002C20.289 1.698 17.878.084 12.502.002c0 0-.417-.025-1.104 0zm.092 1.797c.595-.005.95.016.95.016 4.55.068 6.72 1.387 7.224 1.848 1.677 1.454 2.548 4.864 1.925 9.97-.606 4.962-4.205 5.276-4.863 5.489-.284.093-2.905.744-6.208.53 0 0-2.458 2.963-3.226 3.736-.122.123-.265.171-.359.147-.135-.034-.172-.194-.17-.428l.026-4.23c-4.764-1.321-4.487-6.292-4.43-8.926.056-2.634.553-4.79 2.025-6.248 1.954-1.787 5.479-1.89 7.106-1.904zm.236 2.865a.356.356 0 0 0-.021.712c2.851.022 5.145 2.337 5.125 5.188a.356.356 0 1 0 .712.005c.022-3.243-2.588-5.88-5.816-5.905zm.165 1.835a.356.356 0 1 0-.013.711c1.737.032 3.128 1.448 3.123 3.186a.356.356 0 1 0 .712.002c.006-2.13-1.696-3.86-3.822-3.899zm-4.132.164c-.47 0-.968.268-1.307.694-.424.535-.655 1.158-.352 2.02.502 1.429 1.662 3.53 3.314 5.182 1.653 1.653 3.754 2.813 5.182 3.315.862.303 1.486.071 2.02-.353.427-.338.695-.836.695-1.306 0-.23-.11-.46-.362-.648-.592-.443-1.766-1.261-2.323-1.584-.394-.229-.756-.177-1.015.052l-.445.398c-.266.238-.62.325-1.026.142-.898-.404-2.186-1.422-3.04-2.275-.853-.854-1.871-2.142-2.275-3.04-.183-.406-.096-.76.142-1.026l.398-.445c.23-.259.281-.621.052-1.015-.323-.557-1.141-1.73-1.584-2.323-.188-.252-.418-.362-.648-.362h-.726z" />
  </svg>
);

const TelegramIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
  </svg>
);

const InstagramIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
  </svg>
);

export const ShareProductModal: React.FC<ShareProductModalProps> = ({
  product,
  priceOverride,
  onClose,
}) => {
  const { settings, showToast } = useStore();
  const [linkCopied, setLinkCopied] = useState(false);
  const [messageCopied, setMessageCopied] = useState(false);
  const [isNativeSharing, setIsNativeSharing] = useState(false);
  const [imageError, setImageError] = useState(false);

  const primaryImage = useMemo(() => getProductPrimaryImage(product), [product]);
  const payload = useMemo(
    () => buildProductSharePayload(product, settings.businessName, undefined, priceOverride),
    [product, settings.businessName, priceOverride]
  );
  const links = useMemo(() => buildPlatformShareLinks(payload), [payload]);
  const mobile = useMemo(() => isMobileDevice(), []);
  const nativeShareAvailable = useMemo(() => isNativeWebShareSupported(), []);

  useEffect(() => {
    setLinkCopied(false);
    setMessageCopied(false);
    setImageError(false);
  }, [product.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyProductLink = async () => {
    const ok = await copyTextToClipboard(payload.url);
    if (ok) {
      setLinkCopied(true);
      showToast('Product link copied successfully!', 'success');
      setTimeout(() => setLinkCopied(false), 3000);
    } else {
      showToast('Unable to copy automatically. Please copy the link manually.', 'error');
    }
  };

  const handleCopyShareMessage = async () => {
    const ok = await copyTextToClipboard(payload.message);
    if (ok) {
      setMessageCopied(true);
      showToast('Share message & product link copied!', 'success');
      setTimeout(() => setMessageCopied(false), 3000);
    } else {
      showToast('Unable to copy share message.', 'error');
    }
  };

  const handleNativeShare = async (attachImage = true, sourceLabel?: string) => {
    setIsNativeSharing(true);
    try {
      const result = await tryShareWithNativeSheet(payload, { attachImage });
      if (result === 'shared') {
        showToast(
          sourceLabel ? `Shared via ${sourceLabel}!` : 'Product shared successfully!',
          'success'
        );
        return;
      }
      if (result === 'cancelled') {
        return;
      }

      // Clean fallback when native share sheet is unavailable (e.g. desktop browsers)
      const copied = await copyTextToClipboard(payload.message);
      if (copied) {
        showToast(
          sourceLabel === 'Instagram'
            ? 'Product link & caption copied! Paste it into Instagram DM, Story, or Bio.'
            : 'Product share message & link copied! Paste it into any app to share.',
          'info'
        );
      }
    } finally {
      setIsNativeSharing(false);
    }
  };

  const handleMessengerClick = async () => {
    if (!mobile) {
      await copyTextToClipboard(payload.message);
      showToast('Product link & message copied — paste into your Messenger chat!', 'info');
    }
  };

  const handleViberClick = async () => {
    if (!mobile) {
      await copyTextToClipboard(payload.message);
      showToast('Opening Viber. Share message also copied as backup.', 'info');
    }
  };

  const handleInstagramDesktopClick = async () => {
    await copyTextToClipboard(payload.message);
    showToast('Product link & caption copied! Paste it into Instagram DM or Story.', 'info');
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-5 bg-neutral-950/65 backdrop-blur-xs overflow-y-auto"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-product-modal-title"
    >
      <div
        className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden my-auto max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-neutral-100 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#0B4F47] flex items-center justify-center shrink-0">
              <Share2 className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2
                id="share-product-modal-title"
                className="text-base font-extrabold text-[#182423] truncate"
              >
                Share Product
              </h2>
              <p className="text-[11px] text-[#526461] truncate">
                Send a direct link so anyone can view &amp; order
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="w-8 h-8 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-600 hover:text-neutral-900 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Live Product Share Preview Card */}
          <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#F6F9F8] border border-neutral-200/80">
            <div className="w-20 h-20 rounded-xl bg-white border border-neutral-200 p-1.5 flex items-center justify-center shrink-0">
              {!imageError && primaryImage ? (
                <img
                  src={primaryImage}
                  alt={product.name}
                  referrerPolicy="no-referrer"
                  onError={() => setImageError(true)}
                  className="w-full h-full max-w-full max-h-full object-contain object-center"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[#0B4F47]">
                  <Package className="w-6 h-6 opacity-50" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#0B4F47] truncate">
                {payload.storeName}
              </p>
              <h3 className="text-sm font-bold text-[#182423] leading-snug line-clamp-2">
                {product.name}
              </h3>
              <p className="text-sm font-extrabold font-mono text-[#0B4F47] tabular-nums">
                {payload.priceFormatted}
              </p>
              {payload.shortDescription && (
                <p className="text-[11px] text-[#526461] line-clamp-2 leading-relaxed">
                  {payload.shortDescription}
                </p>
              )}
            </div>
          </div>

          {/* Direct Product Link & Copy Button */}
          <div className="space-y-2">
            <label
              htmlFor="share-product-direct-url"
              className="flex items-center gap-1.5 text-xs font-bold text-[#182423]"
            >
              <Link2 className="w-3.5 h-3.5 text-[#0B4F47]" />
              <span>Direct Product Link</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="share-product-direct-url"
                type="text"
                readOnly
                value={payload.url}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-neutral-200 bg-neutral-50 text-xs font-mono text-neutral-700 focus:outline-none focus:border-[#0B4F47]"
              />
              <button
                type="button"
                onClick={handleCopyProductLink}
                className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                  linkCopied
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-[#0B4F47] hover:bg-[#07352F] text-white shadow-xs'
                }`}
              >
                {linkCopied ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Product Link</span>
                  </>
                )}
              </button>
            </div>
            {linkCopied && (
              <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                Product link copied successfully!
              </p>
            )}
          </div>

          {/* Social & Messaging Platforms Grid */}
          <div className="space-y-2.5">
            <p className="text-xs font-bold text-[#182423]">Share via Social Media &amp; Messaging</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {/* Facebook */}
              <a
                href={links.facebook}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border border-neutral-200 bg-white hover:border-[#1877F2]/40 hover:bg-[#1877F2]/5 transition-all text-center group"
              >
                <span className="w-10 h-10 rounded-full bg-[#1877F2] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <FacebookIcon className="w-5 h-5" />
                </span>
                <span className="text-xs font-semibold text-[#182423]">Facebook</span>
              </a>

              {/* Messenger */}
              <a
                href={mobile ? links.messengerMobile : links.messengerDesktop}
                target={mobile ? undefined : '_blank'}
                rel={mobile ? undefined : 'noopener noreferrer'}
                onClick={handleMessengerClick}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border border-neutral-200 bg-white hover:border-[#0084FF]/40 hover:bg-[#0084FF]/5 transition-all text-center group"
              >
                <span className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#006AFF] to-[#0099FF] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <MessengerIcon className="w-5 h-5" />
                </span>
                <span className="text-xs font-semibold text-[#182423]">Messenger</span>
              </a>

              {/* WhatsApp */}
              <a
                href={links.whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border border-neutral-200 bg-white hover:border-[#25D366]/45 hover:bg-[#25D366]/5 transition-all text-center group"
              >
                <span className="w-10 h-10 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <WhatsAppIcon className="w-5 h-5" />
                </span>
                <span className="text-xs font-semibold text-[#182423]">WhatsApp</span>
              </a>

              {/* Viber */}
              <a
                href={links.viber}
                onClick={handleViberClick}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border border-neutral-200 bg-white hover:border-[#7360F2]/45 hover:bg-[#7360F2]/5 transition-all text-center group"
              >
                <span className="w-10 h-10 rounded-full bg-[#7360F2] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <ViberIcon className="w-5 h-5" />
                </span>
                <span className="text-xs font-semibold text-[#182423]">Viber</span>
              </a>

              {/* Telegram */}
              <a
                href={links.telegram}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border border-neutral-200 bg-white hover:border-[#229ED9]/45 hover:bg-[#229ED9]/5 transition-all text-center group"
              >
                <span className="w-10 h-10 rounded-full bg-[#229ED9] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <TelegramIcon className="w-5 h-5" />
                </span>
                <span className="text-xs font-semibold text-[#182423]">Telegram</span>
              </a>

              {/* Instagram (Native Share on supported devices, Copy + Open Instagram on desktop) */}
              {nativeShareAvailable ? (
                <button
                  type="button"
                  disabled={isNativeSharing}
                  onClick={() => handleNativeShare(true, 'Instagram')}
                  className="flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border border-neutral-200 bg-white hover:border-[#E1306C]/45 hover:bg-[#E1306C]/5 transition-all text-center group cursor-pointer disabled:opacity-60"
                >
                  <span className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                    <InstagramIcon className="w-5 h-5" />
                  </span>
                  <span className="text-xs font-semibold text-[#182423]">Instagram</span>
                </button>
              ) : (
                <a
                  href={links.instagramDesktop}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleInstagramDesktopClick}
                  className="flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border border-neutral-200 bg-white hover:border-[#E1306C]/45 hover:bg-[#E1306C]/5 transition-all text-center group"
                >
                  <span className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                    <InstagramIcon className="w-5 h-5" />
                  </span>
                  <span className="text-xs font-semibold text-[#182423]">Instagram</span>
                </a>
              )}

              {/* SMS / Text Message */}
              <a
                href={links.sms}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border border-neutral-200 bg-white hover:border-emerald-500/45 hover:bg-emerald-50/60 transition-all text-center group"
              >
                <span className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <MessageSquare className="w-5 h-5" />
                </span>
                <span className="text-xs font-semibold text-[#182423]">SMS / Text</span>
              </a>

              {/* Email */}
              <a
                href={links.email}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border border-neutral-200 bg-white hover:border-neutral-400 hover:bg-neutral-50 transition-all text-center group"
              >
                <span className="w-10 h-10 rounded-full bg-neutral-800 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <Mail className="w-5 h-5" />
                </span>
                <span className="text-xs font-semibold text-[#182423]">Email</span>
              </a>
            </div>
          </div>

          {/* Share via Other Apps (Device Native Share Sheet) */}
          <button
            type="button"
            disabled={isNativeSharing}
            onClick={() => handleNativeShare(true)}
            className="w-full py-3 px-4 rounded-2xl border border-[#0B4F47]/25 bg-[#F4F9F7] hover:bg-[#E6F7F2] text-[#0B4F47] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>
              {isNativeSharing
                ? 'Opening Share Menu...'
                : nativeShareAvailable
                ? 'Share via Other Apps'
                : 'Share via Other Apps (Copy Message & Link)'}
            </span>
            <ExternalLink className="w-3.5 h-3.5 opacity-60 shrink-0" />
          </button>

          {/* Ready-to-Send Share Message Preview */}
          <div className="rounded-2xl border border-neutral-200 bg-neutral-50/80 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                Share Message Preview
              </span>
              <button
                type="button"
                onClick={handleCopyShareMessage}
                className="text-[11px] font-bold text-[#0B4F47] hover:text-[#07352F] flex items-center gap-1 cursor-pointer"
              >
                {messageCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Message Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Message</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-xs text-neutral-700 leading-relaxed break-words whitespace-pre-line">
              {payload.message}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
};
