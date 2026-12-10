import {
  WebsiteSettings,
  StorefrontIconKey,
  HeroTrustItem,
  FeaturedVoucherItem,
  WhyChooseUsItem,
  VerifiedCustomerReview,
  HeroShowcaseMediaItem,
  HeroShowcaseOrderMode,
  HeroCaptionPosition,
  HeroCaptionAlignment,
  MessengerButtonPosition,
} from '../types/index.ts';
import { parseProductVideoUrl } from './productMedia.ts';
import {
  buildDefaultPaymentMethods,
  sanitizePaymentMethods,
} from './paymentMethods.ts';

const VALID_ICON_KEYS = new Set<StorefrontIconKey>([
  'package',
  'truck',
  'credit-card',
  'shield',
  'flask',
  'percent',
  'cart',
  'headphones',
  'check',
  'sparkles',
]);

function normalizeIcon(val: unknown, fallback: StorefrontIconKey): StorefrontIconKey {
  if (typeof val === 'string' && VALID_ICON_KEYS.has(val as StorefrontIconKey)) {
    return val as StorefrontIconKey;
  }
  return fallback;
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.slice(0, maxLen);
}

export function sanitizeExternalUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:')
  ) {
    return '';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    // Allow shorthand social domain without protocol, e.g. facebook.com/page
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
      return `https://${trimmed}`;
    }
    return '';
  }
}

export function sanitizeMediaUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:') ||
    lower.startsWith('/src/assets/')
  ) {
    return '';
  }
  if (trimmed.startsWith('/api/media/') || trimmed.startsWith('/assets/')) {
    return trimmed.slice(0, 2000);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 2000);
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeActionUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('#') && /^#[a-zA-Z0-9_-]{1,80}$/.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.includes('..')) {
    return trimmed.slice(0, 300);
  }
  return sanitizeExternalUrl(trimmed).slice(0, 1000);
}

const ALLOWED_MESSENGER_HOSTS = new Set([
  'm.me',
  'www.m.me',
  'messenger.com',
  'www.messenger.com',
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'mbasic.facebook.com',
  'fb.com',
  'www.fb.com',
]);

export function validateMessengerUrl(raw?: string | null): {
  valid: boolean;
  normalized: string;
  isEmpty?: boolean;
  error?: string;
} {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { valid: false, normalized: '', isEmpty: true, error: 'Facebook Messenger URL is required when chat support is enabled.' };
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:')
  ) {
    return { valid: false, normalized: '', error: 'Unsupported or unsafe URL scheme.' };
  }

  const withProtocol =
    /^https?:\/\//i.test(trimmed)
      ? trimmed
      : /^(?:www\.)?(?:m\.me|messenger\.com|facebook\.com|fb\.com)\//i.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, normalized: '', error: 'Messenger URL must use https://.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_MESSENGER_HOSTS.has(host)) {
      return {
        valid: false,
        normalized: '',
        error: 'Please enter an official Messenger link (e.g., https://m.me/YourPageUsername or https://www.messenger.com/t/YourPage).',
      };
    }
    const cleanPath = parsed.pathname.replace(/^\/+|\/+$/g, '');
    if (!cleanPath) {
      return {
        valid: false,
        normalized: '',
        error: 'Include your Facebook Page username or ID after m.me/ (e.g., https://m.me/YourFacebookPageUsername).',
      };
    }
    parsed.protocol = 'https:';
    return { valid: true, normalized: parsed.toString().slice(0, 500) };
  } catch {
    return {
      valid: false,
      normalized: '',
      error: 'Invalid URL format. Example: https://m.me/YourFacebookPageUsername',
    };
  }
}

export function sanitizeMessengerUrl(raw?: string | null): string {
  const check = validateMessengerUrl(raw);
  return check.valid ? check.normalized : '';
}

export const DEFAULT_HERO_TRUST_ITEMS: HeroTrustItem[] = [
  { icon: 'package', text: 'Measured Quality Ingredients' },
  { icon: 'truck', text: 'Free Delivery over {currency}{freeDeliveryThreshold}' },
  { icon: 'credit-card', text: 'COD, GCash & Bank Transfer' },
  { icon: 'shield', text: 'Live Order & Waybill Tracking' },
];

export const DEFAULT_FEATURED_VOUCHERS: FeaturedVoucherItem[] = [
  { code: 'BUBBLES15', label: '15% OFF min ₱500' },
  { code: 'FREESHIP', label: 'Free Delivery min ₱800' },
];

export const DEFAULT_WHY_CHOOSE_US_ITEMS: WhyChooseUsItem[] = [
  {
    icon: 'package',
    title: 'Complete DIY Dishwashing Kits',
    description:
      'Pre-measured raw ingredients, concentrates, and matching essentials so you can mix dependable dishwashing liquid with confidence.',
  },
  {
    icon: 'flask',
    title: 'Quality Ingredients',
    description:
      'Clean, high-performing surfactants, plant-powered degreasers, and food-contact tested formulas engineered for lasting suds and gentle skin care.',
  },
  {
    icon: 'percent',
    title: 'Affordable Prices',
    description:
      'Direct-to-buyer retail and commercial bulk pricing designed to help households save money and small businesses grow healthy margins.',
  },
  {
    icon: 'cart',
    title: 'Convenient Online Ordering',
    description:
      'Fast checkout with Cash on Delivery (COD), GCash, and Bank Transfer plus real-time order updates and courier waybill tracking.',
  },
  {
    icon: 'headphones',
    title: 'Reliable Customer Support',
    description:
      'Responsive local assistance for mixing guidance, wholesale inquiries, delivery status, and after-sales product care.',
  },
];

export const DEFAULT_GUARANTEE_BULLETS: string[] = [
  'Standard delivery fee of {currency}{deliveryFee}, and free delivery on orders above {currency}{freeDeliveryThreshold}.',
  'Pay securely via Cash on Delivery (COD), GCash ({gcashNumber}), or Bank Transfer.',
  'Direct customer assistance via {customerServiceEmail} and {contactNumber}.',
];

export const DEFAULT_POLICY_SHIPPING: string[] = [
  'Standard delivery fee is {currency}{deliveryFee} nationwide.',
  'Orders with a subtotal of {currency}{freeDeliveryThreshold} or more qualify automatically for Free Delivery.',
  'All liquid bottles, concentrates, and DIY kit pouches are individually sealed and cushioned prior to dispatch from our facility.',
  'Once dispatched, a courier waybill number is assigned to your order so you can track delivery status directly from your account or our Track Waybill tool.',
];

export const DEFAULT_POLICY_RETURNS: string[] = [
  'If your order arrives damaged, leaking, or with missing items, contact our support team within 7 days of delivery with your order number and photos of the parcel.',
  'Unopened, sealed items in original condition may be reviewed for replacement or store adjustment through customer support.',
  'Reach our support desk directly at {customerServiceEmail} or {contactNumber} for prompt resolution.',
];

export const DEFAULT_POLICY_PRIVACY: string[] = [
  '{businessName} collects only the account, shipping address, contact number, and order information required to fulfill your purchases and provide delivery updates.',
  'Customer records and order histories are stored securely and are accessible only to your authenticated account and authorized store administrators.',
  'We do not sell or rent customer contact details to third-party marketers.',
];

export const DEFAULT_POLICY_TERMS: string[] = [
  'All prices are listed in Philippine Pesos ({currency}) and reflect live store catalog inventory.',
  'Orders paid via GCash or Bank Transfer are verified prior to dispatch; Cash on Delivery (COD) orders are confirmed before courier handoff.',
  'Please follow included dilution and handling guidelines when mixing DIY dishwashing liquid kits and concentrated cleaning solutions, and keep raw ingredients out of reach of children.',
];

export const DEFAULT_STORE_SETTINGS: WebsiteSettings = {
  businessName: 'BubblesClean Essentials',
  address: 'Unit 402 Meridian Commercial Center, C5 Road, Pasig City, Metro Manila',
  contactNumber: '+63 (02) 8924-4321 / +63 917 554 9912',
  customerServiceEmail: 'ecentralstore08@gmail.com',
  currency: '₱',
  deliveryFee: 99,
  freeDeliveryThreshold: 1200,
  gcashNumber: '0917-554-9912',
  gcashAccountName: 'Bubbles Clean Store Enterprise',
  gcashEnabled: true,
  gcashGatewayProvider: 'paymongo',
  gcashPaymentMode: 'test',
  gcashMerchantId: '',
  gcashInstructions:
    'Pay the exact order total securely through official GCash Merchant Checkout. Your order will be verified automatically once confirmed by GCash.',
  bankDetails: 'BDO Unibank • Acct: 0045-8812-9931 • Bubbles Clean Store Enterprise',
  paymentMethods: buildDefaultPaymentMethods({
    businessName: 'BubblesClean Essentials',
    gcashNumber: '0917-554-9912',
    gcashAccountName: 'Bubbles Clean Store Enterprise',
    gcashEnabled: true,
    gcashInstructions:
      'Send the exact order total to our GCash account and upload or take a photo of your payment confirmation before placing your order.',
  }),
  announcementBanner:
    '🌱 100% Plant-Powered, Non-Toxic & 3x Grease-Cutting. Free delivery for orders above ₱1,200!',
  showAnnouncement: true,
  showProductAvailability: true,

  // Hero Banner Section
  heroTagline: 'DIY Kits & Cleaning Supplies',
  heroHeadline: 'MAKE YOUR OWN QUALITY',
  heroHeadlineHighlight: 'DISHWASHING LIQUID!',
  heroSubheadline:
    'Everything you need to create your own dishwashing liquid, from essential ingredients to ready-to-use DIY kits.',
  heroPrimaryCtaLabel: 'SHOP NOW',
  showHeroSecondaryCta: true,
  heroSecondaryCtaLabel: 'EXPLORE OUR KITS',
  showHeroStats: true,
  heroStat1Value: '{productCount} Items',
  heroStat1Label: 'Active catalog products',
  heroStat2Value: '{currency}{freeDeliveryThreshold}+',
  heroStat2Label: 'Free nationwide delivery',
  heroStat3Value: 'COD · GCash',
  heroStat3Label: 'Flexible payment options',
  heroImageUrl: '',
  heroImageFit: 'contain',
  heroImageAlt:
    'Complete DIY Dishwashing Liquid Making Kit with graduated pitcher, botanical surfactants, fragrance oil, and finished pump bottles',
  heroShowcaseMedia: [],
  heroShowcaseIntervalSeconds: 5,
  heroShowcaseOrderMode: 'random',
  heroShowcaseVideoMaxDurationSeconds: 0,
  heroShowcaseLoopSingleVideo: true,
  showHeroCardCaption: true,
  heroCardTitle: 'Complete Formulations & Ready-to-Use Cleaning Supplies',
  heroCardSubtitle: 'Home kitchens · Small businesses · Commercial refills',
  heroCardBadge: 'Direct Dispatch PH',
  heroCardButtonText: '',
  heroCardButtonUrl: '',
  heroCardPosition: 'overlay_bottom',
  heroCardAlignment: 'left',

  socialFacebook: 'https://facebook.com/bubblessolutions',
  socialInstagram: 'https://instagram.com/bubblessolutions',

  // Hero Trust Strip
  showHeroTrustStrip: true,
  heroTrustItems: DEFAULT_HERO_TRUST_ITEMS,

  // Active Store Voucher Codes Bar
  showVoucherBar: true,
  voucherBarTitle: 'Active Store Voucher Codes',
  voucherBarSubtitle: 'Click a code to copy and apply at checkout',
  featuredVouchers: DEFAULT_FEATURED_VOUCHERS,

  // Why Choose Us Section
  showWhyChooseUs: true,
  whyChooseUsKicker: 'Built for Households & Entrepreneurs',
  whyChooseUsTitle: 'Why Choose Us?',
  whyChooseUsSubtitle:
    'Trusted formulations, transparent pricing, and dependable fulfillment from our dispatch hub straight to your doorstep.',
  whyChooseUsItems: DEFAULT_WHY_CHOOSE_US_ITEMS,

  // Verified Customer Reviews & Order Assurance Section
  showCustomerTrustSection: true,
  customerTrustKicker: 'Customer Trust & Transparency',
  customerTrustTitle: 'Verified Customer Reviews & Order Assurance',
  customerTrustSubtitle:
    'We publish only genuine reviews from verified store records—never fabricated ratings or placeholder testimonials.',
  showTrackWaybillButton: true,
  trackWaybillButtonLabel: 'Track Your Waybill',
  testimonialsTitle: 'Verified Customer Testimonials',
  testimonialsEmptyMessage:
    'No verified customer reviews are currently stored in the database yet. Once verified customers submit order reviews, their genuine feedback will be displayed directly here.',
  testimonialsFooterPrompt:
    'Ordered from {businessName}? Share your experience with our support team.',
  testimonialsButtonLabel: 'Send Customer Feedback',
  verifiedReviews: [],
  guaranteeBadge: 'Official Store Guarantee',
  guaranteeTitle: 'Direct Fulfillment & Verified Support',
  guaranteeBullets: DEFAULT_GUARANTEE_BULLETS,
  dispatchHubLabel: 'Dispatch Hub',

  // Footer & Policies
  footerDescription:
    'Your trusted online source for dishwashing liquid making kits, cleaning ingredients, concentrates, eco-refills, and everyday household cleaning supplies.',
  footerFacebookLabel: 'Facebook',
  footerInstagramLabel: 'Instagram',
  footerAcceptedPaymentsTitle: 'Accepted Payments',
  footerAcceptedPaymentsText: 'Cash on Delivery (COD) · GCash · Bank Transfer',
  footerRegionLabel: 'Philippines',
  footerCopyrightText: '',
  policyShipping: DEFAULT_POLICY_SHIPPING,
  policyReturns: DEFAULT_POLICY_RETURNS,
  policyPrivacy: DEFAULT_POLICY_PRIVACY,
  policyTerms: DEFAULT_POLICY_TERMS,

  // Facebook Messenger Live Chat Support
  messengerEnabled: true,
  messengerPageName: 'BubblesClean Essentials',
  messengerUrl: 'https://m.me/BubblesCleanEssentials',
  messengerPosition: 'bottom-right',
  messengerShowDesktop: true,
  messengerShowMobile: true,
  messengerWelcomeMessage: 'Chat with us on Messenger',
};

function sanitizeStringArray(val: unknown, maxItems: number, maxLen: number): string[] | undefined {
  if (!Array.isArray(val)) return undefined;
  return val
    .filter((item): item is string => typeof item === 'string')
    .map((s) => s.trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function mergeStoreSettings(
  raw?: Partial<WebsiteSettings> | null,
  base: WebsiteSettings = DEFAULT_STORE_SETTINGS
): WebsiteSettings {
  const src = raw || {};

  const heroTrustItems = Array.isArray(src.heroTrustItems)
    ? src.heroTrustItems
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          icon: normalizeIcon((item as any).icon, 'check'),
          text: clampString((item as any).text, 160).trim(),
        }))
        .filter((item) => item.text.length > 0)
        .slice(0, 8)
    : base.heroTrustItems || DEFAULT_HERO_TRUST_ITEMS;

  const featuredVouchers = Array.isArray(src.featuredVouchers)
    ? src.featuredVouchers
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          code: clampString((item as any).code, 40).trim().toUpperCase(),
          label: clampString((item as any).label, 120).trim(),
        }))
        .filter((item) => item.code.length > 0)
        .slice(0, 8)
    : base.featuredVouchers || DEFAULT_FEATURED_VOUCHERS;

  const whyChooseUsItems = Array.isArray(src.whyChooseUsItems)
    ? src.whyChooseUsItems
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          icon: normalizeIcon((item as any).icon, 'package'),
          title: clampString((item as any).title, 120).trim(),
          description: clampString((item as any).description, 600).trim(),
        }))
        .filter((item) => item.title.length > 0 || item.description.length > 0)
        .slice(0, 10)
    : base.whyChooseUsItems || DEFAULT_WHY_CHOOSE_US_ITEMS;

  const verifiedReviews: VerifiedCustomerReview[] = Array.isArray(src.verifiedReviews)
    ? src.verifiedReviews
        .filter((item) => item && typeof item === 'object')
        .map((item, idx) => {
          const ratingRaw = Number((item as any).rating);
          const rating = Number.isFinite(ratingRaw)
            ? Math.min(5, Math.max(1, Math.round(ratingRaw)))
            : 5;
          return {
            id: clampString((item as any).id, 64) || `rev-${idx + 1}`,
            customerName: clampString((item as any).customerName, 120).trim(),
            location: clampString((item as any).location, 120).trim(),
            rating,
            comment: clampString((item as any).comment, 1000).trim(),
            date: clampString((item as any).date, 60).trim(),
          };
        })
        .filter((item) => item.customerName.length > 0 && item.comment.length > 0)
        .slice(0, 30)
    : base.verifiedReviews || [];

  const guaranteeBullets =
    sanitizeStringArray(src.guaranteeBullets, 12, 400) ??
    base.guaranteeBullets ??
    DEFAULT_GUARANTEE_BULLETS;

  const heroShowcaseMedia: HeroShowcaseMediaItem[] = Array.isArray(src.heroShowcaseMedia)
    ? src.heroShowcaseMedia
        .filter((item) => item && typeof item === 'object')
        .map((item, idx) => {
          const rawType = (item as any).type === 'video' ? 'video' : 'photo';
          const rawUrl = clampString((item as any).url, 2000).trim();
          let safeUrl = '';
          if (rawType === 'video') {
            const parsed = parseProductVideoUrl(rawUrl);
            safeUrl = parsed.valid && !parsed.isEmpty ? rawUrl : '';
          } else {
            safeUrl = sanitizeMediaUrl(rawUrl);
          }
          const rawOrder = Number((item as any).order);
          return {
            id: clampString((item as any).id, 64) || `hero-media-${idx + 1}`,
            type: rawType as 'photo' | 'video',
            url: safeUrl,
            headline: clampString((item as any).headline, 160).trim(),
            caption: clampString((item as any).caption, 320).trim(),
            alt: clampString((item as any).alt, 240).trim(),
            active: (item as any).active !== false,
            order: Number.isFinite(rawOrder) ? rawOrder : idx,
          };
        })
        .filter((item) => item.url.length > 0)
        .sort((a, b) => a.order - b.order)
        .map((item, idx) => ({ ...item, order: idx }))
        .slice(0, 30)
    : base.heroShowcaseMedia || [];

  const policyShipping =
    sanitizeStringArray(src.policyShipping, 20, 800) ??
    base.policyShipping ??
    DEFAULT_POLICY_SHIPPING;
  const policyReturns =
    sanitizeStringArray(src.policyReturns, 20, 800) ??
    base.policyReturns ??
    DEFAULT_POLICY_RETURNS;
  const policyPrivacy =
    sanitizeStringArray(src.policyPrivacy, 20, 800) ??
    base.policyPrivacy ??
    DEFAULT_POLICY_PRIVACY;
  const policyTerms =
    sanitizeStringArray(src.policyTerms, 20, 800) ??
    base.policyTerms ??
    DEFAULT_POLICY_TERMS;

  return {
    businessName:
      src.businessName !== undefined
        ? clampString(src.businessName, 160)
        : base.businessName,
    logoUrl: src.logoUrl !== undefined ? clampString(src.logoUrl, 2000) : base.logoUrl,
    address: src.address !== undefined ? clampString(src.address, 400) : base.address,
    contactNumber:
      src.contactNumber !== undefined ? clampString(src.contactNumber, 120) : base.contactNumber,
    customerServiceEmail:
      src.customerServiceEmail !== undefined
        ? clampString(src.customerServiceEmail, 254)
        : base.customerServiceEmail,
    currency: src.currency !== undefined ? clampString(src.currency, 10) || '₱' : base.currency,
    deliveryFee:
      src.deliveryFee !== undefined && Number.isFinite(Number(src.deliveryFee))
        ? Math.max(0, Number(src.deliveryFee))
        : base.deliveryFee,
    freeDeliveryThreshold:
      src.freeDeliveryThreshold !== undefined && Number.isFinite(Number(src.freeDeliveryThreshold))
        ? Math.max(0, Number(src.freeDeliveryThreshold))
        : base.freeDeliveryThreshold,
    gcashNumber:
      src.gcashNumber !== undefined ? clampString(src.gcashNumber, 80) : base.gcashNumber,
    gcashAccountName:
      src.gcashAccountName !== undefined
        ? clampString(src.gcashAccountName, 160)
        : base.gcashAccountName,
    gcashEnabled:
      src.gcashEnabled !== undefined
        ? Boolean(src.gcashEnabled)
        : base.gcashEnabled ?? true,
    gcashGatewayProvider: (
      src.gcashGatewayProvider === 'xendit' || src.gcashGatewayProvider === 'paymongo'
        ? src.gcashGatewayProvider
        : base.gcashGatewayProvider ?? 'paymongo'
    ),
    gcashPaymentMode: (
      src.gcashPaymentMode === 'live' || src.gcashPaymentMode === 'test'
        ? src.gcashPaymentMode
        : base.gcashPaymentMode ?? 'test'
    ),
    gcashMerchantId:
      src.gcashMerchantId !== undefined
        ? clampString(src.gcashMerchantId, 120)
        : base.gcashMerchantId ?? '',
    gcashInstructions:
      src.gcashInstructions !== undefined
        ? clampString(src.gcashInstructions, 600)
        : base.gcashInstructions ?? DEFAULT_STORE_SETTINGS.gcashInstructions,
    bankDetails:
      src.bankDetails !== undefined ? clampString(src.bankDetails, 300) : base.bankDetails,
    paymentMethods: (() => {
      const seed: Partial<WebsiteSettings> = {
        businessName:
          src.businessName !== undefined
            ? clampString(src.businessName, 160)
            : base.businessName,
        gcashNumber:
          src.gcashNumber !== undefined
            ? clampString(src.gcashNumber, 80)
            : base.gcashNumber,
        gcashAccountName:
          src.gcashAccountName !== undefined
            ? clampString(src.gcashAccountName, 160)
            : base.gcashAccountName,
        gcashEnabled:
          src.gcashEnabled !== undefined
            ? Boolean(src.gcashEnabled)
            : base.gcashEnabled ?? true,
        gcashInstructions:
          src.gcashInstructions !== undefined
            ? clampString(src.gcashInstructions, 600)
            : base.gcashInstructions ?? DEFAULT_STORE_SETTINGS.gcashInstructions,
      };
      if (Array.isArray(src.paymentMethods) && src.paymentMethods.length > 0) {
        return sanitizePaymentMethods(src.paymentMethods, seed);
      }
      if (Array.isArray(base.paymentMethods) && base.paymentMethods.length > 0) {
        return sanitizePaymentMethods(base.paymentMethods, seed);
      }
      return buildDefaultPaymentMethods(seed);
    })(),
    announcementBanner:
      src.announcementBanner !== undefined
        ? clampString(src.announcementBanner, 400)
        : base.announcementBanner,
    showAnnouncement:
      src.showAnnouncement !== undefined
        ? Boolean(src.showAnnouncement)
        : base.showAnnouncement,
    showProductAvailability:
      src.showProductAvailability !== undefined
        ? Boolean(src.showProductAvailability)
        : base.showProductAvailability ?? true,
    heroTagline:
      src.heroTagline !== undefined
        ? clampString(src.heroTagline, 120)
        : base.heroTagline ?? DEFAULT_STORE_SETTINGS.heroTagline,
    heroHeadline: (() => {
      if (src.heroHeadline === undefined) return base.heroHeadline;
      // Gracefully upgrade old unused legacy default if heroHeadlineHighlight was never set
      if (
        src.heroHeadlineHighlight === undefined &&
        src.heroHeadline === 'Commercial-Grade Clean. Plant-Powered Purity.'
      ) {
        return DEFAULT_STORE_SETTINGS.heroHeadline;
      }
      return clampString(src.heroHeadline, 200);
    })(),
    heroHeadlineHighlight:
      src.heroHeadlineHighlight !== undefined
        ? clampString(src.heroHeadlineHighlight, 160)
        : base.heroHeadlineHighlight ?? DEFAULT_STORE_SETTINGS.heroHeadlineHighlight,
    heroSubheadline: (() => {
      if (src.heroSubheadline === undefined) return base.heroSubheadline;
      if (
        src.heroTagline === undefined &&
        src.heroSubheadline ===
          'Ultra-effective degreasing dishwashing formulas, biodegradable concentrates, and refill pouches crafted for homes and foodservice enterprises.'
      ) {
        return DEFAULT_STORE_SETTINGS.heroSubheadline;
      }
      return clampString(src.heroSubheadline, 500);
    })(),
    heroPrimaryCtaLabel:
      src.heroPrimaryCtaLabel !== undefined
        ? clampString(src.heroPrimaryCtaLabel, 60)
        : base.heroPrimaryCtaLabel ?? DEFAULT_STORE_SETTINGS.heroPrimaryCtaLabel,
    showHeroSecondaryCta:
      src.showHeroSecondaryCta !== undefined
        ? Boolean(src.showHeroSecondaryCta)
        : base.showHeroSecondaryCta ?? true,
    heroSecondaryCtaLabel:
      src.heroSecondaryCtaLabel !== undefined
        ? clampString(src.heroSecondaryCtaLabel, 60)
        : base.heroSecondaryCtaLabel ?? DEFAULT_STORE_SETTINGS.heroSecondaryCtaLabel,
    showHeroStats:
      src.showHeroStats !== undefined
        ? Boolean(src.showHeroStats)
        : base.showHeroStats ?? true,
    heroStat1Value:
      src.heroStat1Value !== undefined
        ? clampString(src.heroStat1Value, 80)
        : base.heroStat1Value ?? DEFAULT_STORE_SETTINGS.heroStat1Value,
    heroStat1Label:
      src.heroStat1Label !== undefined
        ? clampString(src.heroStat1Label, 100)
        : base.heroStat1Label ?? DEFAULT_STORE_SETTINGS.heroStat1Label,
    heroStat2Value:
      src.heroStat2Value !== undefined
        ? clampString(src.heroStat2Value, 80)
        : base.heroStat2Value ?? DEFAULT_STORE_SETTINGS.heroStat2Value,
    heroStat2Label:
      src.heroStat2Label !== undefined
        ? clampString(src.heroStat2Label, 100)
        : base.heroStat2Label ?? DEFAULT_STORE_SETTINGS.heroStat2Label,
    heroStat3Value:
      src.heroStat3Value !== undefined
        ? clampString(src.heroStat3Value, 80)
        : base.heroStat3Value ?? DEFAULT_STORE_SETTINGS.heroStat3Value,
    heroStat3Label:
      src.heroStat3Label !== undefined
        ? clampString(src.heroStat3Label, 100)
        : base.heroStat3Label ?? DEFAULT_STORE_SETTINGS.heroStat3Label,
    heroImageUrl:
      src.heroImageUrl !== undefined
        ? sanitizeMediaUrl(src.heroImageUrl)
        : base.heroImageUrl ?? '',
    heroImageFit:
      src.heroImageFit === 'contain' || src.heroImageFit === 'cover'
        ? src.heroImageFit
        : base.heroImageFit ?? 'contain',
    heroImageAlt:
      src.heroImageAlt !== undefined
        ? clampString(src.heroImageAlt, 240)
        : base.heroImageAlt ?? DEFAULT_STORE_SETTINGS.heroImageAlt,
    heroShowcaseMedia,
    heroShowcaseIntervalSeconds: (() => {
      const n = Number(src.heroShowcaseIntervalSeconds);
      if (src.heroShowcaseIntervalSeconds !== undefined && Number.isFinite(n)) {
        return Math.min(60, Math.max(2, Math.round(n)));
      }
      return base.heroShowcaseIntervalSeconds ?? 5;
    })(),
    heroShowcaseOrderMode: (
      src.heroShowcaseOrderMode === 'fixed' || src.heroShowcaseOrderMode === 'random'
        ? src.heroShowcaseOrderMode
        : base.heroShowcaseOrderMode ?? 'random'
    ) as HeroShowcaseOrderMode,
    heroShowcaseVideoMaxDurationSeconds: (() => {
      const n = Number(src.heroShowcaseVideoMaxDurationSeconds);
      if (src.heroShowcaseVideoMaxDurationSeconds !== undefined && Number.isFinite(n)) {
        return n <= 0 ? 0 : Math.min(300, Math.max(5, Math.round(n)));
      }
      return base.heroShowcaseVideoMaxDurationSeconds ?? 0;
    })(),
    heroShowcaseLoopSingleVideo:
      src.heroShowcaseLoopSingleVideo !== undefined
        ? Boolean(src.heroShowcaseLoopSingleVideo)
        : base.heroShowcaseLoopSingleVideo ?? true,
    showHeroCardCaption:
      src.showHeroCardCaption !== undefined
        ? Boolean(src.showHeroCardCaption)
        : base.showHeroCardCaption ?? true,
    heroCardTitle:
      src.heroCardTitle !== undefined
        ? clampString(src.heroCardTitle, 160)
        : base.heroCardTitle ?? DEFAULT_STORE_SETTINGS.heroCardTitle,
    heroCardSubtitle:
      src.heroCardSubtitle !== undefined
        ? clampString(src.heroCardSubtitle, 240)
        : base.heroCardSubtitle ?? DEFAULT_STORE_SETTINGS.heroCardSubtitle,
    heroCardBadge:
      src.heroCardBadge !== undefined
        ? clampString(src.heroCardBadge, 80)
        : base.heroCardBadge ?? DEFAULT_STORE_SETTINGS.heroCardBadge,
    heroCardButtonText:
      src.heroCardButtonText !== undefined
        ? clampString(src.heroCardButtonText, 60)
        : base.heroCardButtonText ?? '',
    heroCardButtonUrl:
      src.heroCardButtonUrl !== undefined
        ? sanitizeActionUrl(src.heroCardButtonUrl)
        : base.heroCardButtonUrl ?? '',
    heroCardPosition: (
      src.heroCardPosition === 'below_media' || src.heroCardPosition === 'overlay_bottom'
        ? src.heroCardPosition
        : base.heroCardPosition ?? 'overlay_bottom'
    ) as HeroCaptionPosition,
    heroCardAlignment: (
      src.heroCardAlignment === 'center' ||
      src.heroCardAlignment === 'right' ||
      src.heroCardAlignment === 'left'
        ? src.heroCardAlignment
        : base.heroCardAlignment ?? 'left'
    ) as HeroCaptionAlignment,
    socialFacebook:
      src.socialFacebook !== undefined
        ? sanitizeExternalUrl(src.socialFacebook)
        : base.socialFacebook,
    socialInstagram:
      src.socialInstagram !== undefined
        ? sanitizeExternalUrl(src.socialInstagram)
        : base.socialInstagram,

    showHeroTrustStrip:
      src.showHeroTrustStrip !== undefined
        ? Boolean(src.showHeroTrustStrip)
        : base.showHeroTrustStrip ?? true,
    heroTrustItems,

    showVoucherBar:
      src.showVoucherBar !== undefined
        ? Boolean(src.showVoucherBar)
        : base.showVoucherBar ?? true,
    voucherBarTitle:
      src.voucherBarTitle !== undefined
        ? clampString(src.voucherBarTitle, 140)
        : base.voucherBarTitle ?? DEFAULT_STORE_SETTINGS.voucherBarTitle,
    voucherBarSubtitle:
      src.voucherBarSubtitle !== undefined
        ? clampString(src.voucherBarSubtitle, 240)
        : base.voucherBarSubtitle ?? DEFAULT_STORE_SETTINGS.voucherBarSubtitle,
    featuredVouchers,

    showWhyChooseUs:
      src.showWhyChooseUs !== undefined
        ? Boolean(src.showWhyChooseUs)
        : base.showWhyChooseUs ?? true,
    whyChooseUsKicker:
      src.whyChooseUsKicker !== undefined
        ? clampString(src.whyChooseUsKicker, 140)
        : base.whyChooseUsKicker ?? DEFAULT_STORE_SETTINGS.whyChooseUsKicker,
    whyChooseUsTitle:
      src.whyChooseUsTitle !== undefined
        ? clampString(src.whyChooseUsTitle, 160)
        : base.whyChooseUsTitle ?? DEFAULT_STORE_SETTINGS.whyChooseUsTitle,
    whyChooseUsSubtitle:
      src.whyChooseUsSubtitle !== undefined
        ? clampString(src.whyChooseUsSubtitle, 400)
        : base.whyChooseUsSubtitle ?? DEFAULT_STORE_SETTINGS.whyChooseUsSubtitle,
    whyChooseUsItems,

    showCustomerTrustSection:
      src.showCustomerTrustSection !== undefined
        ? Boolean(src.showCustomerTrustSection)
        : base.showCustomerTrustSection ?? true,
    customerTrustKicker:
      src.customerTrustKicker !== undefined
        ? clampString(src.customerTrustKicker, 140)
        : base.customerTrustKicker ?? DEFAULT_STORE_SETTINGS.customerTrustKicker,
    customerTrustTitle:
      src.customerTrustTitle !== undefined
        ? clampString(src.customerTrustTitle, 180)
        : base.customerTrustTitle ?? DEFAULT_STORE_SETTINGS.customerTrustTitle,
    customerTrustSubtitle:
      src.customerTrustSubtitle !== undefined
        ? clampString(src.customerTrustSubtitle, 400)
        : base.customerTrustSubtitle ?? DEFAULT_STORE_SETTINGS.customerTrustSubtitle,
    showTrackWaybillButton:
      src.showTrackWaybillButton !== undefined
        ? Boolean(src.showTrackWaybillButton)
        : base.showTrackWaybillButton ?? true,
    trackWaybillButtonLabel:
      src.trackWaybillButtonLabel !== undefined
        ? clampString(src.trackWaybillButtonLabel, 80)
        : base.trackWaybillButtonLabel ?? DEFAULT_STORE_SETTINGS.trackWaybillButtonLabel,
    testimonialsTitle:
      src.testimonialsTitle !== undefined
        ? clampString(src.testimonialsTitle, 140)
        : base.testimonialsTitle ?? DEFAULT_STORE_SETTINGS.testimonialsTitle,
    testimonialsEmptyMessage:
      src.testimonialsEmptyMessage !== undefined
        ? clampString(src.testimonialsEmptyMessage, 600)
        : base.testimonialsEmptyMessage ?? DEFAULT_STORE_SETTINGS.testimonialsEmptyMessage,
    testimonialsFooterPrompt:
      src.testimonialsFooterPrompt !== undefined
        ? clampString(src.testimonialsFooterPrompt, 260)
        : base.testimonialsFooterPrompt ?? DEFAULT_STORE_SETTINGS.testimonialsFooterPrompt,
    testimonialsButtonLabel:
      src.testimonialsButtonLabel !== undefined
        ? clampString(src.testimonialsButtonLabel, 80)
        : base.testimonialsButtonLabel ?? DEFAULT_STORE_SETTINGS.testimonialsButtonLabel,
    verifiedReviews,
    guaranteeBadge:
      src.guaranteeBadge !== undefined
        ? clampString(src.guaranteeBadge, 120)
        : base.guaranteeBadge ?? DEFAULT_STORE_SETTINGS.guaranteeBadge,
    guaranteeTitle:
      src.guaranteeTitle !== undefined
        ? clampString(src.guaranteeTitle, 160)
        : base.guaranteeTitle ?? DEFAULT_STORE_SETTINGS.guaranteeTitle,
    guaranteeBullets,
    dispatchHubLabel:
      src.dispatchHubLabel !== undefined
        ? clampString(src.dispatchHubLabel, 80)
        : base.dispatchHubLabel ?? DEFAULT_STORE_SETTINGS.dispatchHubLabel,

    footerDescription:
      src.footerDescription !== undefined
        ? clampString(src.footerDescription, 600)
        : base.footerDescription ?? DEFAULT_STORE_SETTINGS.footerDescription,
    footerFacebookLabel:
      src.footerFacebookLabel !== undefined
        ? clampString(src.footerFacebookLabel, 60)
        : base.footerFacebookLabel ?? DEFAULT_STORE_SETTINGS.footerFacebookLabel,
    footerInstagramLabel:
      src.footerInstagramLabel !== undefined
        ? clampString(src.footerInstagramLabel, 60)
        : base.footerInstagramLabel ?? DEFAULT_STORE_SETTINGS.footerInstagramLabel,
    footerAcceptedPaymentsTitle:
      src.footerAcceptedPaymentsTitle !== undefined
        ? clampString(src.footerAcceptedPaymentsTitle, 80)
        : base.footerAcceptedPaymentsTitle ?? DEFAULT_STORE_SETTINGS.footerAcceptedPaymentsTitle,
    footerAcceptedPaymentsText:
      src.footerAcceptedPaymentsText !== undefined
        ? clampString(src.footerAcceptedPaymentsText, 240)
        : base.footerAcceptedPaymentsText ?? DEFAULT_STORE_SETTINGS.footerAcceptedPaymentsText,
    footerRegionLabel:
      src.footerRegionLabel !== undefined
        ? clampString(src.footerRegionLabel, 80)
        : base.footerRegionLabel ?? DEFAULT_STORE_SETTINGS.footerRegionLabel,
    footerCopyrightText:
      src.footerCopyrightText !== undefined
        ? clampString(src.footerCopyrightText, 200)
        : base.footerCopyrightText ?? '',
    policyShipping,
    policyReturns,
    policyPrivacy,
    policyTerms,

    // Facebook Messenger Live Chat Support
    messengerEnabled:
      src.messengerEnabled !== undefined
        ? Boolean(src.messengerEnabled)
        : base.messengerEnabled ?? true,
    messengerPageName:
      src.messengerPageName !== undefined
        ? clampString(src.messengerPageName, 120)
        : base.messengerPageName ?? DEFAULT_STORE_SETTINGS.messengerPageName,
    messengerUrl:
      src.messengerUrl !== undefined
        ? sanitizeMessengerUrl(src.messengerUrl)
        : base.messengerUrl ?? DEFAULT_STORE_SETTINGS.messengerUrl,
    messengerPosition: (
      src.messengerPosition === 'bottom-left' || src.messengerPosition === 'bottom-right'
        ? src.messengerPosition
        : base.messengerPosition ?? 'bottom-right'
    ) as MessengerButtonPosition,
    messengerShowDesktop:
      src.messengerShowDesktop !== undefined
        ? Boolean(src.messengerShowDesktop)
        : base.messengerShowDesktop ?? true,
    messengerShowMobile:
      src.messengerShowMobile !== undefined
        ? Boolean(src.messengerShowMobile)
        : base.messengerShowMobile ?? true,
    messengerWelcomeMessage:
      src.messengerWelcomeMessage !== undefined
        ? clampString(src.messengerWelcomeMessage, 220)
        : base.messengerWelcomeMessage ?? DEFAULT_STORE_SETTINGS.messengerWelcomeMessage,
  };
}

/**
 * Replaces optional placeholders like {currency}, {deliveryFee}, {freeDeliveryThreshold},
 * {businessName}, {gcashNumber}, {customerServiceEmail}, {contactNumber}, {productCount} in storefront text.
 */
export function interpolateSettingText(
  template: string,
  settings: WebsiteSettings,
  extras?: { productCount?: number }
): string {
  if (!template) return '';
  let result = template
    .replace(/\{currency\}/g, settings.currency || '₱')
    .replace(/\{deliveryFee\}/g, Number(settings.deliveryFee || 0).toLocaleString())
    .replace(
      /\{freeDeliveryThreshold\}/g,
      Number(settings.freeDeliveryThreshold || 0).toLocaleString()
    )
    .replace(/\{businessName\}/g, settings.businessName || 'BubblesClean Essentials')
    .replace(/\{gcashNumber\}/g, settings.gcashNumber || '')
    .replace(/\{customerServiceEmail\}/g, settings.customerServiceEmail || '')
    .replace(/\{contactNumber\}/g, settings.contactNumber || '')
    .replace(/\{address\}/g, settings.address || '');

  if (extras && typeof extras.productCount === 'number') {
    result = result.replace(/\{productCount\}/g, String(extras.productCount));
  }
  return result;
}
