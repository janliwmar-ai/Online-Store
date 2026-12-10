export type UserRole = 'customer' | 'admin';
export type AdminRole = 'super_admin' | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  adminRole?: AdminRole;
  phone?: string;
  address?: string;
  city?: string;
  province?: string;
  postalCode?: string;
  status: 'active' | 'inactive';
  codEnabled?: boolean;
  allowedPaymentMethodIds?: string[];
  blockedPaymentMethodIds?: string[];
  paymentPermissionsUpdatedAt?: string;
  paymentPermissionsUpdatedBy?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy?: string;
}

export interface AdministratorRecord {
  adminUid: string;
  fullName: string;
  email: string;
  accountType: 'administrator';
  role: 'admin';
  adminRole: AdminRole;
  accountStatus: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  phone?: string;
}

export interface AdminActivityLogRecord {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  targetAccountId?: string;
  targetEmail?: string;
  timestamp: string;
  result: 'SUCCESS' | 'FAILED';
  details: string;
}

export interface ProductVariation {
  id: string;
  name: string; // e.g. "500ml Pump", "1 Liter Refill", "1 Gallon Jug"
  sku: string;
  price: number;
  originalPrice?: number;
  stock: number;
  unit?: string;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  image: string;
  mainImage?: string;
  images?: string[];
  videoUrl?: string;
  description: string;
  category: string;
  categoryId?: string;
  sku: string;
  price: number;
  originalPrice?: number;
  stock: number;
  sizeVariant: string;
  unit?: string;
  packageQuantity?: number;
  packageUnit?: string;
  status: 'active' | 'inactive';
  isFeatured: boolean;
  isBestSeller: boolean;
  promotionalDiscount?: number;
  variations?: ProductVariation[];
  tags?: string[];
  createdAt: string;
  updatedAt: string;
}

export type CategoryStatus = 'active' | 'hidden';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  imageUrl?: string;
  imageStoragePath?: string;
  status?: CategoryStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface CartItem {
  productId: string;
  productName: string;
  productImage: string;
  price: number;
  quantity: number;
  sizeVariant?: string;
  unit?: string;
  packageQuantity?: number;
  packageUnit?: string;
  variationId?: string;
  sku: string;
  maxStock: number;
}

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Ready for Shipment'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';

export type PaymentMethod = 'cod' | 'gcash' | 'bank_transfer' | string;
export type PaymentStatus =
  | 'pending'
  | 'pending_payment'
  | 'processing_payment'
  | 'paid'
  | 'verified'
  | 'failed'
  | 'cancelled';

export type PaymentGatewayProvider = 'paymongo' | 'xendit';
export type PaymentGatewayMode = 'test' | 'live';

export interface OrderItem {
  productId: string;
  productName: string;
  productImage: string;
  sku: string;
  sizeVariant: string;
  unit?: string;
  packageQuantity?: number;
  packageUnit?: string;
  price: number;
  quantity: number;
  total: number;
}

export interface OrderStatusHistoryItem {
  status: OrderStatus;
  timestamp: string;
  note?: string;
  updatedBy?: string;
}

export interface TrackingHistoryItem {
  status:
    | 'Order Received'
    | 'Parcel Picked Up'
    | 'In Transit'
    | 'Arrived at Sorting Facility'
    | 'Out for Delivery'
    | 'Delivered'
    | 'Delivery Failed'
    | 'Returned to Sender'
    | string;
  timestamp: string;
  location?: string;
  description: string;
}

export interface CourierDetectionResult {
  courier: 'J&T Express' | 'Shopee Express' | 'Shopee Express (SPX)' | null;
  isSupported: boolean;
  prefix: string;
  waybillNumber: string;
  officialUrl: string;
  message?: string;
}

export interface OrderPaymentAttachment {
  id: string;
  url: string;
  downloadUrl: string;
  storagePath: string;
  storageProvider?: 'firebase_storage' | 'firestore_media';
  mediaId?: string;
  fileName: string;
  fileType: 'image' | 'pdf';
  mimeType: string;
  sizeBytes?: number;
  uploadedAt: string;
  uploadedBy?: string;
  orderId?: string;
}

export type ConfiguredPaymentType = 'gcash' | 'maya' | 'cod' | 'bank_transfer' | 'other';

export interface PaymentMethodConfig {
  id: string;
  name: string;
  type: ConfiguredPaymentType;
  accountName: string;
  accountNumber: string;
  qrImageUrl?: string;
  qrImageStoragePath?: string;
  instructions: string;
  requiresProof: boolean;
  active: boolean;
  isDefaultForCustomers: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: string;
  city: string;
  province: string;
  postalCode: string;
  orderNotes?: string;
  items: OrderItem[];
  subtotal: number;
  discountAmount: number;
  discountCode?: string;
  deliveryFee: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentMethodId?: string;
  paymentMethodName?: string;
  paymentMethodType?: ConfiguredPaymentType;
  paymentStatus: PaymentStatus;
  paymentProofUrl?: string;
  paymentAttachments?: OrderPaymentAttachment[];
  paymentProvider?: PaymentGatewayProvider;
  paymentMode?: PaymentGatewayMode;
  paymentGatewaySessionId?: string;
  paymentGatewayCheckoutUrl?: string;
  paymentTransactionId?: string;
  gcashReferenceNumber?: string;
  paymentPaidAt?: string;
  paymentVerifiedByProvider?: boolean;
  paymentMerchantAccount?: string;
  paymentLastError?: string;
  orderStatus: OrderStatus;
  trackingNumber?: string;
  trackingCarrier?: string;
  waybillNumber?: string;
  courierName?: string;
  courierTrackingUrl?: string;
  latestTrackingStatus?: string;
  lastTrackingUpdate?: string;
  trackingHistory?: TrackingHistoryItem[];
  statusHistory: OrderStatusHistoryItem[];
  createdAt: string;
  updatedAt: string;
}

export type InventoryMovementType =
  | 'stock_in'
  | 'stock_out'
  | 'order_deduction'
  | 'order_cancellation_restore'
  | 'manual_adjustment';

export interface InventoryMovement {
  id: string;
  productId: string;
  productName: string;
  type: InventoryMovementType;
  quantityChange: number;
  stockBefore: number;
  stockAfter: number;
  reason: string;
  adminEmail?: string;
  orderNumber?: string;
  timestamp: string;
}

export interface DiscountCode {
  id: string;
  code: string;
  type: 'percentage' | 'fixed' | 'free_shipping';
  value: number; // e.g. 15 for 15% or 100 for ₱100
  minOrder: number;
  maxUses?: number;
  usedCount: number;
  validFrom: string;
  validUntil: string;
  active: boolean;
}

export type StorefrontIconKey =
  | 'package'
  | 'truck'
  | 'credit-card'
  | 'shield'
  | 'flask'
  | 'percent'
  | 'cart'
  | 'headphones'
  | 'check'
  | 'sparkles';

export interface HeroTrustItem {
  icon: StorefrontIconKey;
  text: string;
}

export interface FeaturedVoucherItem {
  code: string;
  label: string;
}

export interface WhyChooseUsItem {
  icon: StorefrontIconKey;
  title: string;
  description: string;
}

export interface VerifiedCustomerReview {
  id: string;
  customerName: string;
  location?: string;
  rating: number;
  comment: string;
  date?: string;
}

export type HeroShowcaseMediaType = 'photo' | 'video';
export type HeroShowcaseOrderMode = 'random' | 'fixed';
export type HeroCaptionPosition = 'overlay_bottom' | 'below_media';
export type HeroCaptionAlignment = 'left' | 'center' | 'right';
export type MessengerButtonPosition = 'bottom-right' | 'bottom-left';

export interface HeroShowcaseMediaItem {
  id: string;
  type: HeroShowcaseMediaType;
  url: string;
  headline?: string;
  caption?: string;
  alt?: string;
  active: boolean;
  order: number;
}

export interface WebsiteSettings {
  businessName: string;
  logoUrl?: string;
  address: string;
  contactNumber: string;
  customerServiceEmail: string;
  currency: string;
  deliveryFee: number;
  freeDeliveryThreshold: number;
  gcashNumber: string;
  gcashAccountName: string;
  gcashEnabled?: boolean;
  gcashGatewayProvider?: PaymentGatewayProvider;
  gcashPaymentMode?: PaymentGatewayMode;
  gcashMerchantId?: string;
  gcashInstructions?: string;
  bankDetails: string;
  paymentMethods?: PaymentMethodConfig[];
  announcementBanner: string;
  showAnnouncement: boolean;
  showProductAvailability?: boolean;
  // Hero Banner Section
  heroTagline?: string;
  heroHeadline: string;
  heroHeadlineHighlight?: string;
  heroSubheadline: string;
  heroPrimaryCtaLabel?: string;
  showHeroSecondaryCta?: boolean;
  heroSecondaryCtaLabel?: string;
  showHeroStats?: boolean;
  heroStat1Value?: string;
  heroStat1Label?: string;
  heroStat2Value?: string;
  heroStat2Label?: string;
  heroStat3Value?: string;
  heroStat3Label?: string;
  heroImageUrl?: string;
  heroImageFit?: 'cover' | 'contain';
  heroImageAlt?: string;
  // Upgraded Multi-Photo & Auto-Video Hero Showcase
  heroShowcaseMedia?: HeroShowcaseMediaItem[];
  heroShowcaseIntervalSeconds?: number;
  heroShowcaseOrderMode?: HeroShowcaseOrderMode;
  heroShowcaseVideoMaxDurationSeconds?: number;
  heroShowcaseLoopSingleVideo?: boolean;
  // Hero Bottom Caption Card
  showHeroCardCaption?: boolean;
  heroCardTitle?: string;
  heroCardSubtitle?: string;
  heroCardBadge?: string;
  heroCardButtonText?: string;
  heroCardButtonUrl?: string;
  heroCardPosition?: HeroCaptionPosition;
  heroCardAlignment?: HeroCaptionAlignment;
  socialFacebook: string;
  socialInstagram: string;
  // Hero Trust Strip
  showHeroTrustStrip?: boolean;
  heroTrustItems?: HeroTrustItem[];
  // Active Store Voucher Codes Bar
  showVoucherBar?: boolean;
  voucherBarTitle?: string;
  voucherBarSubtitle?: string;
  featuredVouchers?: FeaturedVoucherItem[];
  // Why Choose Us Section
  showWhyChooseUs?: boolean;
  whyChooseUsKicker?: string;
  whyChooseUsTitle?: string;
  whyChooseUsSubtitle?: string;
  whyChooseUsItems?: WhyChooseUsItem[];
  // Verified Customer Reviews & Order Assurance Section
  showCustomerTrustSection?: boolean;
  customerTrustKicker?: string;
  customerTrustTitle?: string;
  customerTrustSubtitle?: string;
  showTrackWaybillButton?: boolean;
  trackWaybillButtonLabel?: string;
  testimonialsTitle?: string;
  testimonialsEmptyMessage?: string;
  testimonialsFooterPrompt?: string;
  testimonialsButtonLabel?: string;
  verifiedReviews?: VerifiedCustomerReview[];
  guaranteeBadge?: string;
  guaranteeTitle?: string;
  guaranteeBullets?: string[];
  dispatchHubLabel?: string;
  // Footer & Policies
  footerDescription?: string;
  footerFacebookLabel?: string;
  footerInstagramLabel?: string;
  footerAcceptedPaymentsTitle?: string;
  footerAcceptedPaymentsText?: string;
  footerRegionLabel?: string;
  footerCopyrightText?: string;
  policyShipping?: string[];
  policyReturns?: string[];
  policyPrivacy?: string[];
  policyTerms?: string[];
  // Facebook Messenger Live Chat Support
  messengerEnabled?: boolean;
  messengerPageName?: string;
  messengerUrl?: string;
  messengerPosition?: MessengerButtonPosition;
  messengerShowDesktop?: boolean;
  messengerShowMobile?: boolean;
  messengerWelcomeMessage?: string;
}

export interface SlideshowPhoto {
  id: string;
  url: string;
  title?: string;
  caption?: string;
  order: number;
  uploadedAt: string;
}

export interface SlideshowSettings {
  photos: SlideshowPhoto[];
  intervalSeconds: number; // default: 5
  enabled: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  adminEmail: string;
  action: string;
  details: string;
  targetType: string;
  targetId?: string;
}

export interface TransactionalEmail {
  id: string;
  to: string;
  recipientName: string;
  subject: string;
  type:
    | 'registration'
    | 'order_confirmation'
    | 'payment_verified'
    | 'order_processing'
    | 'shipped'
    | 'delivered'
    | 'cancelled'
    | 'password_reset';
  orderNumber?: string;
  bodyHtml: string;
  sentAt: string;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  provider: PaymentGatewayProvider;
  mode: PaymentGatewayMode;
  paymentMethod: 'gcash';
  amountCentavos: number;
  amount: number;
  currency: 'PHP';
  merchantName: string;
  merchantAccount: string;
  gatewaySessionId?: string;
  gatewayTransactionId?: string;
  gcashReferenceNumber?: string;
  idempotencyKey: string;
  status: 'pending_payment' | 'processing_payment' | 'paid' | 'failed' | 'cancelled';
  checkoutUrl?: string;
  verifiedViaWebhook?: boolean;
  webhookEventId?: string;
  paidAt?: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GcashGatewayConfigStatus {
  gcashEnabled: boolean;
  provider: PaymentGatewayProvider;
  mode: PaymentGatewayMode;
  merchantName: string;
  merchantAccount: string;
  merchantId: string;
  instructions: string;
  merchantConfigured: boolean;
  apiKeyConfigured: boolean;
  webhookConfigured: boolean;
  ready: boolean;
  paymongoKeyConfigured: boolean;
  paymongoWebhookConfigured: boolean;
  xenditKeyConfigured: boolean;
  xenditWebhookConfigured: boolean;
  webhookEndpointPath: string;
}

