import { Product, WebsiteSettings } from '../types/index.ts';
import { getProductPrimaryImage } from './productMedia.ts';
import { formatProductDisplayName, formatUnitPrice } from './productPricing.ts';

export interface ProductSharePayload {
  productId: string;
  title: string;
  priceAmount: number;
  priceFormatted: string;
  shortDescription: string;
  url: string;
  storeName: string;
  imageUrl: string;
  message: string;
  shortShareText: string;
  emailSubject: string;
  emailBody: string;
}

export interface PlatformShareLinks {
  facebook: string;
  messengerMobile: string;
  messengerDesktop: string;
  whatsapp: string;
  viber: string;
  telegram: string;
  instagramDesktop: string;
  sms: string;
  email: string;
}

export function getStoreOrigin(explicitOrigin?: string): string {
  if (explicitOrigin && explicitOrigin.trim()) {
    return explicitOrigin.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return '';
}

export function buildProductShareUrl(
  product: Pick<Product, 'id' | 'slug'>,
  explicitOrigin?: string
): string {
  const origin = getStoreOrigin(explicitOrigin);
  const identifier = encodeURIComponent(product.id || product.slug || '');
  return `${origin}/product/${identifier}`;
}

export function extractProductIdentifierFromUrl(
  pathname: string,
  search: string
): string | null {
  try {
    const cleanPath = (pathname || '').replace(/\/+$/, '');
    const match = cleanPath.match(/^\/product\/([^/?#]+)$/i);
    if (match && match[1]) {
      return decodeURIComponent(match[1]).trim() || null;
    }

    const params = new URLSearchParams(search || '');
    const queryProd = params.get('product');
    if (queryProd && queryProd.trim()) {
      return queryProd.trim();
    }
  } catch {
    return null;
  }
  return null;
}

export function formatPesoAmount(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return safe.toLocaleString('en-PH', {
    minimumFractionDigits: Number.isInteger(safe) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

export function formatPesoPrice(amount: number): string {
  return `₱${formatPesoAmount(amount)}`;
}

export function truncateProductDescription(
  description: string | undefined | null,
  maxLength = 150
): string {
  const cleaned = String(description || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLength) return cleaned;
  const sliced = cleaned.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cutoff = lastSpace > Math.floor(maxLength * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${cutoff.replace(/[.,;:\s-]+$/, '')}…`;
}

export function resolveAbsoluteProductImageUrl(
  imageUrl: string,
  productId: string,
  explicitOrigin?: string
): string {
  const origin = getStoreOrigin(explicitOrigin);
  const trimmed = (imageUrl || '').trim();
  if (!trimmed) {
    return origin
      ? `${origin}/assets/aistudio/bubbleogo.png_2K_20261020144829_db75bb48.jpg`
      : '/assets/aistudio/bubbleogo.png_2K_20261020144829_db75bb48.jpg';
  }
  if (/^data:image\//i.test(trimmed)) {
    return origin
      ? `${origin}/api/products/${encodeURIComponent(productId)}/og-image`
      : `/api/products/${encodeURIComponent(productId)}/og-image`;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return origin ? `${origin}${trimmed}` : trimmed;
  }
  return origin ? `${origin}/${trimmed}` : `/${trimmed}`;
}

export function buildProductSharePayload(
  product: Product,
  storeName?: string,
  explicitOrigin?: string,
  priceOverride?: number
): ProductSharePayload {
  const resolvedStoreName = (storeName || 'BubblesClean Essentials').trim() || 'BubblesClean Essentials';
  const priceAmount =
    typeof priceOverride === 'number' && Number.isFinite(priceOverride)
      ? priceOverride
      : Number(product.price) || 0;
  const priceFormatted = formatUnitPrice(
    priceAmount,
    product.unit,
    product.packageQuantity,
    product.packageUnit
  );
  const shortDescription = truncateProductDescription(product.description, 140);
  const url = buildProductShareUrl(product, explicitOrigin);
  const rawPrimaryImage = getProductPrimaryImage(product);
  const imageUrl = resolveAbsoluteProductImageUrl(rawPrimaryImage, product.id, explicitOrigin);

  const displayTitle = formatProductDisplayName(
    product.name,
    product.packageQuantity,
    product.packageUnit
  );

  const shortShareText = shortDescription
    ? `Check out this product! ${displayTitle} – ${priceFormatted}. ${shortDescription}`
    : `Check out this product! ${displayTitle} – ${priceFormatted}.`;

  const message = `${shortShareText} View product details and order here: ${url} — ${resolvedStoreName}`;

  const emailSubject = `${displayTitle} – ${priceFormatted} | ${resolvedStoreName}`;
  const emailBody = [
    `Check out this product from ${resolvedStoreName}!`,
    '',
    `Product: ${displayTitle}`,
    `Price: ${priceFormatted}`,
    shortDescription ? `Details: ${shortDescription}` : '',
    '',
    `View product details and order here:`,
    url,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  return {
    productId: product.id,
    title: displayTitle,
    priceAmount,
    priceFormatted,
    shortDescription,
    url,
    storeName: resolvedStoreName,
    imageUrl,
    message,
    shortShareText,
    emailSubject,
    emailBody,
  };
}

export function buildPlatformShareLinks(payload: ProductSharePayload): PlatformShareLinks {
  const encodedUrl = encodeURIComponent(payload.url);
  const encodedMessage = encodeURIComponent(payload.message);
  const encodedShortText = encodeURIComponent(
    `${payload.shortShareText} — ${payload.storeName}`
  );
  const encodedEmailSubject = encodeURIComponent(payload.emailSubject);
  const encodedEmailBody = encodeURIComponent(payload.emailBody);

  return {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedMessage}`,
    messengerMobile: `fb-messenger://share/?link=${encodedUrl}`,
    messengerDesktop: 'https://www.messenger.com/',
    whatsapp: `https://api.whatsapp.com/send?text=${encodedMessage}`,
    viber: `viber://forward?text=${encodedMessage}`,
    telegram: `https://t.me/share/url?url=${encodedUrl}&text=${encodedShortText}`,
    instagramDesktop: 'https://www.instagram.com/',
    sms: `sms:?&body=${encodedMessage}`,
    email: `mailto:?subject=${encodedEmailSubject}&body=${encodedEmailBody}`,
  };
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|IEMobile|Opera Mini|Mobile/i.test(ua);
}

export function isNativeWebShareSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy
  }

  try {
    if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return Boolean(copied);
    }
  } catch {
    return false;
  }

  return false;
}

export async function tryShareWithNativeSheet(
  payload: ProductSharePayload,
  options?: { attachImage?: boolean }
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!isNativeWebShareSupported()) {
    return 'unsupported';
  }

  const baseData: ShareData = {
    title: `${payload.title} – ${payload.priceFormatted} | ${payload.storeName}`,
    text: payload.message,
    url: payload.url,
  };

  // Attempt to include the product photo when supported by the device's share sheet (e.g., Instagram, WhatsApp, AirDrop)
  if (options?.attachImage && payload.imageUrl && typeof navigator.canShare === 'function') {
    try {
      const response = await fetch(payload.imageUrl, { mode: 'cors' });
      if (response.ok) {
        const blob = await response.blob();
        if (blob.type.startsWith('image/') && blob.size > 0 && blob.size <= 8 * 1024 * 1024) {
          const ext = blob.type.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
          const safeFileName = `${payload.productId.replace(/[^a-z0-9_-]/gi, '') || 'product'}.${ext}`;
          const imageFile = new File([blob], safeFileName, { type: blob.type });
          const withFileData: ShareData = { ...baseData, files: [imageFile] };
          if (navigator.canShare(withFileData)) {
            await navigator.share(withFileData);
            return 'shared';
          }
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return 'cancelled';
      // Fall back to standard title/text/url share below
    }
  }

  try {
    await navigator.share(baseData);
    return 'shared';
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

function upsertMetaTag(
  attrName: 'name' | 'property',
  attrValue: string,
  content: string
): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertJsonLdScript(data: Record<string, unknown> | null): void {
  if (typeof document === 'undefined') return;
  const scriptId = 'dynamic-product-jsonld';
  let script = document.getElementById(scriptId) as HTMLScriptElement | null;
  if (!data) {
    if (script) script.remove();
    return;
  }
  if (!script) {
    script = document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(data);
}

export function updateClientProductMetaTags(
  product: Product | null,
  settings: WebsiteSettings
): void {
  if (typeof document === 'undefined') return;

  const storeName = (settings.businessName || 'BubblesClean Essentials').trim();
  const origin = getStoreOrigin();

  if (!product) {
    const defaultTitle = `${storeName} - Professional Dishwashing & Cleaning E-Commerce`;
    const defaultDesc =
      settings.heroSubheadline ||
      'High-performance eco-friendly dishwashing liquid, concentrates, refills, and household cleaning products with nationwide delivery.';
    const defaultUrl = origin ? `${origin}/` : '/';
    const defaultImage = origin
      ? `${origin}/assets/aistudio/bubbleogo.png_2K_20261020144829_db75bb48.jpg`
      : '/assets/aistudio/bubbleogo.png_2K_20261020144829_db75bb48.jpg';

    document.title = defaultTitle;
    upsertMetaTag('name', 'description', defaultDesc);
    upsertMetaTag('property', 'og:title', defaultTitle);
    upsertMetaTag('property', 'og:description', defaultDesc);
    upsertMetaTag('property', 'og:image', defaultImage);
    upsertMetaTag('property', 'og:url', defaultUrl);
    upsertMetaTag('property', 'og:type', 'website');
    upsertMetaTag('property', 'og:site_name', storeName);
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', defaultTitle);
    upsertMetaTag('name', 'twitter:description', defaultDesc);
    upsertMetaTag('name', 'twitter:image', defaultImage);
    upsertCanonicalLink(defaultUrl);
    upsertJsonLdScript(null);
    return;
  }

  const payload = buildProductSharePayload(product, storeName, origin);
  const metaDesc = payload.shortDescription
    ? `${payload.priceFormatted} — ${payload.shortDescription}`
    : `${payload.title} (${payload.priceFormatted}) available now at ${storeName}.`;

  document.title = `${payload.title} – ${payload.priceFormatted} | ${storeName}`;
  upsertMetaTag('name', 'description', metaDesc);
  upsertMetaTag('property', 'og:title', `${payload.title} – ${payload.priceFormatted}`);
  upsertMetaTag('property', 'og:description', metaDesc);
  upsertMetaTag('property', 'og:image', payload.imageUrl);
  upsertMetaTag('property', 'og:url', payload.url);
  upsertMetaTag('property', 'og:type', 'product');
  upsertMetaTag('property', 'og:site_name', storeName);
  upsertMetaTag('property', 'product:price:amount', String(payload.priceAmount));
  upsertMetaTag('property', 'product:price:currency', 'PHP');
  upsertMetaTag('name', 'twitter:card', 'summary_large_image');
  upsertMetaTag('name', 'twitter:title', `${payload.title} – ${payload.priceFormatted}`);
  upsertMetaTag('name', 'twitter:description', metaDesc);
  upsertMetaTag('name', 'twitter:image', payload.imageUrl);
  upsertCanonicalLink(payload.url);

  upsertJsonLdScript({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: payload.title,
    description: payload.shortDescription || payload.title,
    sku: product.sku,
    image: [payload.imageUrl],
    brand: {
      '@type': 'Brand',
      name: storeName,
    },
    offers: {
      '@type': 'Offer',
      url: payload.url,
      priceCurrency: 'PHP',
      price: String(payload.priceAmount),
      availability:
        product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    },
  });
}
