import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { auth, storage } from '../firebase/config.ts';
import {
  ConfiguredPaymentType,
  Order,
  PaymentMethodConfig,
  User,
  WebsiteSettings,
} from '../types/index.ts';
import { compressImageToDataUrl } from './mediaUpload.ts';

export const VALID_PAYMENT_TYPES: ConfiguredPaymentType[] = [
  'gcash',
  'maya',
  'cod',
  'bank_transfer',
  'other',
];

export function normalizePaymentType(raw: unknown): ConfiguredPaymentType {
  const val = String(raw || '').toLowerCase().trim();
  if (val === 'gcash') return 'gcash';
  if (val === 'maya' || val === 'paymaya') return 'maya';
  if (val === 'cod' || val === 'cash_on_delivery' || val === 'cash on delivery') return 'cod';
  if (val === 'bank_transfer' || val === 'bank') return 'bank_transfer';
  return 'other';
}

export function getPaymentTypeLabel(type: ConfiguredPaymentType | string): string {
  const normalized = normalizePaymentType(type);
  switch (normalized) {
    case 'gcash':
      return 'GCash';
    case 'maya':
      return 'Maya (PayMaya)';
    case 'cod':
      return 'Cash on Delivery';
    case 'bank_transfer':
      return 'Bank Transfer';
    default:
      return 'Other Payment';
  }
}

export function sanitizePaymentQrUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('blob:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:')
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

export function buildDefaultPaymentMethods(
  seed?: Partial<WebsiteSettings> | null
): PaymentMethodConfig[] {
  const gcashAccountName = (seed?.gcashAccountName || 'Bubbles Clean Store Enterprise').trim();
  const gcashNumber = (seed?.gcashNumber || '0917-554-9912').trim();
  const gcashInstructions = (
    seed?.gcashInstructions ||
    'Send the exact order total to our GCash account and upload or take a photo of your payment confirmation before placing your order.'
  ).trim();
  const gcashEnabled = seed?.gcashEnabled !== false;
  const businessName = (seed?.businessName || 'BubblesClean Essentials').trim();

  return [
    {
      id: 'pm-gcash-default',
      name: 'GCash',
      type: 'gcash',
      accountName: gcashAccountName,
      accountNumber: gcashNumber,
      qrImageUrl: '',
      qrImageStoragePath: '',
      instructions: gcashInstructions,
      requiresProof: true,
      active: gcashEnabled,
      isDefaultForCustomers: true,
    },
    {
      id: 'pm-maya-default',
      name: 'Maya (PayMaya)',
      type: 'maya',
      accountName: gcashAccountName || businessName,
      accountNumber: '',
      qrImageUrl: '',
      qrImageStoragePath: '',
      instructions:
        'Send the exact order total via Maya (PayMaya) and upload or take a photo of your payment confirmation before placing your order.',
      requiresProof: true,
      active: true,
      isDefaultForCustomers: true,
    },
    {
      id: 'pm-cod-default',
      name: 'Cash on Delivery',
      type: 'cod',
      accountName: '',
      accountNumber: '',
      qrImageUrl: '',
      qrImageStoragePath: '',
      instructions: 'Prepare the exact cash amount for our courier upon delivery.',
      requiresProof: false,
      active: true,
      isDefaultForCustomers: false,
    },
  ];
}

export function sanitizePaymentMethods(
  rawList: unknown,
  seed?: Partial<WebsiteSettings> | null
): PaymentMethodConfig[] {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return buildDefaultPaymentMethods(seed);
  }

  const seenIds = new Set<string>();
  const cleaned: PaymentMethodConfig[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i] as any;
    if (!item || typeof item !== 'object') continue;

    const rawId = typeof item.id === 'string' ? item.id.trim().replace(/[^a-zA-Z0-9_-]/g, '') : '';
    const id = (rawId || `pm-${i + 1}-${Date.now()}`).slice(0, 80);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const type = normalizePaymentType(item.type);
    const rawName = typeof item.name === 'string' ? item.name.trim().slice(0, 120) : '';
    const name = rawName || getPaymentTypeLabel(type);
    const accountName =
      typeof item.accountName === 'string' ? item.accountName.trim().slice(0, 160) : '';
    const accountNumber =
      typeof item.accountNumber === 'string' ? item.accountNumber.trim().slice(0, 120) : '';
    const qrImageUrl = sanitizePaymentQrUrl(
      typeof item.qrImageUrl === 'string' ? item.qrImageUrl : ''
    );
    const qrImageStoragePath =
      typeof item.qrImageStoragePath === 'string'
        ? item.qrImageStoragePath.trim().slice(0, 400)
        : '';
    const instructions =
      typeof item.instructions === 'string' ? item.instructions.trim().slice(0, 1000) : '';

    const requiresProof =
      type === 'cod' ? Boolean(item.requiresProof === true) : item.requiresProof !== false;
    const active = item.active !== false;
    // Cash on Delivery is strictly admin-enabled per customer, never visible by default to everyone
    const isDefaultForCustomers =
      type === 'cod' ? false : Boolean(item.isDefaultForCustomers);

    cleaned.push({
      id,
      name,
      type,
      accountName,
      accountNumber,
      qrImageUrl,
      qrImageStoragePath,
      instructions,
      requiresProof,
      active,
      isDefaultForCustomers,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : undefined,
      updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : undefined,
    });

    if (cleaned.length >= 30) break;
  }

  return cleaned.length > 0 ? cleaned : buildDefaultPaymentMethods(seed);
}

export function getStorePaymentMethods(settings?: Partial<WebsiteSettings> | null): PaymentMethodConfig[] {
  if (settings && Array.isArray(settings.paymentMethods) && settings.paymentMethods.length > 0) {
    return settings.paymentMethods;
  }
  return buildDefaultPaymentMethods(settings);
}

/**
 * Determines whether a specific payment method is available to a specific customer during checkout.
 * - Must be active in Store Settings.
 * - COD ('cod') is hidden by default and ONLY shown when customer.codEnabled === true (and not explicitly blocked).
 * - Default methods (GCash / Maya defaults with isDefaultForCustomers: true) are shown unless explicitly blocked.
 * - Additional/custom payment methods (isDefaultForCustomers: false) remain hidden unless explicitly granted in allowedPaymentMethodIds.
 */
export function isPaymentMethodAllowedForCustomer(
  method: PaymentMethodConfig,
  customer?: Partial<User> | null
): boolean {
  if (!method || !method.active) return false;

  const allowedIds = new Set(
    Array.isArray(customer?.allowedPaymentMethodIds) ? customer.allowedPaymentMethodIds : []
  );
  const blockedIds = new Set(
    Array.isArray(customer?.blockedPaymentMethodIds) ? customer.blockedPaymentMethodIds : []
  );

  if (blockedIds.has(method.id)) {
    return false;
  }

  if (method.type === 'cod') {
    if (!customer || customer.codEnabled !== true) {
      return false;
    }
    if (method.id === 'pm-cod-default' || method.id === 'cod') {
      return true;
    }
    // Additional custom COD methods require either explicit allow or default COD enablement when no allowed override exists
    return allowedIds.has(method.id) || method.id.startsWith('pm-cod');
  }

  if (allowedIds.has(method.id)) {
    return true;
  }

  if (method.isDefaultForCustomers) {
    return true;
  }

  return false;
}

export function resolveCustomerAvailablePaymentMethods(
  settings?: Partial<WebsiteSettings> | null,
  customer?: Partial<User> | null
): PaymentMethodConfig[] {
  const allMethods = getStorePaymentMethods(settings);
  if (!customer) {
    // Unauthenticated preview shows only active default GCash / Maya methods (never COD or hidden methods)
    return allMethods.filter(
      (pm) => pm.active && pm.type !== 'cod' && pm.isDefaultForCustomers
    );
  }
  return allMethods.filter((pm) => isPaymentMethodAllowedForCustomer(pm, customer));
}

export function findMatchingPaymentMethod(
  settings: Partial<WebsiteSettings> | null | undefined,
  params: { paymentMethodId?: string | null; paymentMethod?: string | null }
): PaymentMethodConfig | undefined {
  const allMethods = getStorePaymentMethods(settings);
  const targetId = (params.paymentMethodId || '').trim();
  if (targetId) {
    const exact = allMethods.find((pm) => pm.id === targetId);
    if (exact) return exact;
  }
  const rawType = (params.paymentMethod || '').toLowerCase().trim();
  if (!rawType) return undefined;
  return (
    allMethods.find((pm) => pm.active && pm.type === rawType) ||
    allMethods.find((pm) => pm.type === rawType)
  );
}

export function formatOrderPaymentMethodLabel(order: Partial<Order>): string {
  if (order.paymentMethodName && order.paymentMethodName.trim()) {
    return order.paymentMethodName.trim();
  }
  const type = normalizePaymentType(order.paymentMethodType || order.paymentMethod);
  return getPaymentTypeLabel(type);
}

export async function uploadPaymentMethodQrImage(
  file: File,
  admin?: { id?: string; email?: string }
): Promise<{ url: string; storagePath: string }> {
  if (!file || file.size <= 0) {
    throw new Error('Selected QR / payment instruction image is empty.');
  }
  const rawType = (file.type || '').toLowerCase();
  const lowerName = (file.name || '').toLowerCase();
  const isAllowedImage =
    ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(rawType) ||
    /\.(jpe?g|png|webp)$/i.test(lowerName);

  if (!isAllowedImage) {
    throw new Error('Please upload a JPG, JPEG, PNG, or WEBP image for the payment QR / instruction.');
  }

  const safeName =
    (file.name || 'qr-code.png')
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'qr-code.png';

  // 1. Try Firebase Storage first when available
  if (auth.currentUser) {
    try {
      const storagePath = `payment_method_qr/${Date.now()}-${safeName}`;
      const storageRef = ref(storage, storagePath);
      const snapshot = await uploadBytes(storageRef, file, {
        contentType: rawType || 'image/png',
        customMetadata: {
          originalName: file.name,
          uploadedBy: admin?.email || auth.currentUser.email || '',
        },
      });
      const downloadUrl = await getDownloadURL(snapshot.ref);
      return { url: downloadUrl, storagePath };
    } catch {
      // Fallback to permanent Cloud Firestore media storage
    }
  }

  // 2. Permanent Cloud Firestore storage via authenticated admin media upload
  const dataUrl = await compressImageToDataUrl(file, 1000, 0.88);
  const res = await fetch('/api/media/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(admin?.id ? { 'x-admin-id': admin.id } : {}),
      ...(admin?.email ? { 'x-admin-email': admin.email } : {}),
    },
    body: JSON.stringify({
      dataUrl,
      fileName: file.name,
      folder: 'payment_qr',
      userId: admin?.id,
    }),
  });

  const data = await res.json();
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || 'Failed to upload QR / payment instruction image.');
  }

  return {
    url: data.url,
    storagePath: data.storagePath || `firestore://media/${data.id}`,
  };
}
