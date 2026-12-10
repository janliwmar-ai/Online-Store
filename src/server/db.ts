import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  User,
  Product,
  Category,
  Order,
  OrderPaymentAttachment,
  InventoryMovement,
  DiscountCode,
  WebsiteSettings,
  AuditLog,
  TransactionalEmail,
  SlideshowSettings,
} from '../types/index.ts';
import { normalizeProductMedia } from '../utils/productMedia.ts';
import { DEFAULT_STORE_SETTINGS, mergeStoreSettings } from '../utils/storeSettings.ts';
import {
  generateUniqueProductSku,
  sanitizeSkuString,
  validateSkuFormat,
} from '../utils/skuGenerator.ts';
import {
  findMatchingPaymentMethod,
  isPaymentMethodAllowedForCustomer,
} from '../utils/paymentMethods.ts';
import { formatProductDisplayName, formatQuantity } from '../utils/productPricing.ts';
import {
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  fetchBootstrapStateFromFirestore,
  markBootstrapInitializedInFirestore,
  fetchProductsFromFirestore,
  fetchSkuLocksFromFirestore,
  persistProductToFirestore,
  persistProductWithAtomicSkuToFirestore,
  deleteProductFromFirestore,
  fetchCategoriesFromFirestore,
  persistCategoryToFirestore,
  deleteCategoryFromFirestore,
  fetchCustomersFromFirestore,
  persistCustomerToFirestore,
  deleteCustomerFromFirestore,
  fetchAdministratorsFromFirestore,
  persistAdministratorToFirestore,
  deleteAdministratorFromFirestore,
  deleteCustomerFromFirebaseAuth,
  fetchOrdersFromFirestore,
  persistOrderToFirestore,
  deleteOrderFromFirestore,
  fetchStoreSettingsFromFirestore,
  persistStoreSettingsToFirestore,
  fetchSlideshowFromFirestore,
  persistSlideshowToFirestore,
  fetchDiscountsFromFirestore,
  persistDiscountToFirestore,
  deleteDiscountFromFirestore,
  fetchInventoryMovementsFromFirestore,
  persistInventoryMovementToFirestore,
  fetchAuditLogsFromFirestore,
  persistAuditLogToFirestore,
  fetchEmailsFromFirestore,
  persistEmailToFirestore,
  fetchMediaByIdFromFirestore,
  listMediaMetadataFromFirestore,
  updateMediaMetadataInFirestore,
  roundStockQty,
  commitOrderAndDeductStockAtomically,
  adjustProductStockAtomicallyInFirestore,
} from './firestoreClient.ts';

interface DatabaseSchema {
  users: (User & { passwordHash: string })[];
  categories: Category[];
  products: Product[];
  orders: Order[];
  inventoryMovements: InventoryMovement[];
  discountCodes: DiscountCode[];
  settings: WebsiteSettings;
  slideshow: SlideshowSettings;
  auditLogs: AuditLog[];
  emails: TransactionalEmail[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'store.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

// Deterministic password hash matching existing stored user hashes
export function hashPassword(password: string): string {
  let hash = 0;
  for (let i = 0; i < password.length; i++) {
    const char = password.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0; // Convert to 32bit integer
  }
  return `sha_${Math.abs(hash)}_${password.length * 31}`;
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function normalizePhoneForMatch(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  // Normalize Philippine mobile formats (+63 9XX / 639XX / 00639XX / 9XX -> 09XX)
  if (digits.startsWith('0063') && digits.length === 14) {
    return `0${digits.slice(4)}`;
  }
  if (digits.startsWith('63') && digits.length === 12) {
    return `0${digits.slice(2)}`;
  }
  if (digits.startsWith('9') && digits.length === 10) {
    return `0${digits}`;
  }
  return digits;
}

function normalizePostalCodeForMatch(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toLowerCase();
}

function normalizeCityForMatch(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

const DEFAULT_SETTINGS: WebsiteSettings = DEFAULT_STORE_SETTINGS;

const DEFAULT_SLIDESHOW: SlideshowSettings = {
  intervalSeconds: 5,
  enabled: true,
  updatedAt: new Date().toISOString(),
  updatedBy: 'system',
  photos: [
    {
      id: 'slide-1',
      url: '/src/assets/images/hero_dishwashing_showcase_1793867869925.jpg',
      title: 'Commercial-Grade Degreasing Power',
      caption: 'Plant-powered dishwashing formulas crafted for homes and commercial kitchens.',
      order: 0,
      uploadedAt: new Date().toISOString(),
    },
    {
      id: 'slide-2',
      url: '/src/assets/images/product_citrus_dishwashing_1793867869885.jpg',
      title: 'Ultra Degreasing Lemon & Citrus',
      caption: 'Pure cold-pressed Sicilian lemon oils that cut through baked-on grease in seconds.',
      order: 1,
      uploadedAt: new Date().toISOString(),
    },
    {
      id: 'slide-3',
      url: '/src/assets/images/product_antibacterial_refill_1793867870607.jpg',
      title: 'Botanical Harmony Eco-Refill Pouches',
      caption: 'Precision twist-spout design reducing single-use plastic waste by up to 75%.',
      order: 2,
      uploadedAt: new Date().toISOString(),
    },
    {
      id: 'slide-4',
      url: '/src/assets/images/product_concentrate_formula_1793867872635.jpg',
      title: 'Pro-Shine Ultra Concentrates',
      caption: '1:5 dilution ratio engineered for catering enterprises and high-turnover restaurants.',
      order: 3,
      uploadedAt: new Date().toISOString(),
    },
    {
      id: 'slide-5',
      url: '/src/assets/images/product_multisurface_cleaner_1793867871607.jpg',
      title: 'Botanical Mint & Lime Multi-Surface Cleansers',
      caption: 'Non-toxic, food-safe streak-free shine for countertops and stainless steel stovetops.',
      order: 4,
      uploadedAt: new Date().toISOString(),
    },
  ],
};

function createEmptySchema(): DatabaseSchema {
  return {
    users: [],
    categories: [],
    products: [],
    orders: [],
    inventoryMovements: [],
    discountCodes: [],
    settings: { ...DEFAULT_SETTINGS },
    slideshow: { ...DEFAULT_SLIDESHOW, photos: [...DEFAULT_SLIDESHOW.photos] },
    auditLogs: [],
    emails: [],
  };
}

/**
 * Only used if Cloud Firestore has NEVER been initialized yet (no settings/bootstrap doc
 * and empty collections). Reads existing local data/store.json if present for a safe,
 * one-time, non-destructive migration into permanent Cloud Firestore.
 */
function readLegacyLocalSnapshotForOneTimeMigration(): Partial<DatabaseSchema> | null {
  try {
    if (!fs.existsSync(DB_FILE)) return null;
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as Partial<DatabaseSchema>;
  } catch (err) {
    console.warn('[DB] Could not read legacy local store.json for one-time migration:', err);
    return null;
  }
}

function buildEmergencyOwnerAdmin(): User & { passwordHash: string } {
  return {
    id: 'usr-admin-owner',
    name: 'Primary Administrator',
    email: 'janliwmar@gmail.com',
    passwordHash: hashPassword('admin123'),
    role: 'admin',
    adminRole: 'super_admin',
    phone: '+63 917 554 9912',
    address: 'Unit 402 Meridian Commercial Center',
    city: 'Pasig City',
    province: 'Metro Manila',
    postalCode: '1605',
    status: 'active',
    createdAt: '2026-11-07T00:00:00.000Z',
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
  };
}

class Database {
  private data: DatabaseSchema;
  private initPromise: Promise<void> | null = null;
  private inFlightSync: Promise<void> | null = null;
  private lastSyncAt = 0;
  private firestoreConnected = false;
  private inventoryMutex: Promise<void> = Promise.resolve();

  private async withInventoryLock<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.inventoryMutex;
    let release!: () => void;
    this.inventoryMutex = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  constructor() {
    // Never seed hardcoded dummy data or treat local store.json as primary database.
    // All authoritative state is loaded from permanent Cloud Firestore.
    this.data = createEmptySchema();
    this.initPromise = this.syncFromFirestore().catch((err) => {
      console.error('[DB] Initial Cloud Firestore sync failed:', err);
    });
  }

  async ready(): Promise<void> {
    if (this.initPromise) {
      await this.initPromise;
    }
  }

  getConnectionInfo() {
    return {
      projectId: FIREBASE_PROJECT_ID,
      databaseId: FIRESTORE_DATABASE_ID,
      firestoreConnected: this.firestoreConnected,
      lastSyncAt: this.lastSyncAt ? new Date(this.lastSyncAt).toISOString() : null,
    };
  }

  /**
   * Ensures memory cache stays synchronized with Cloud Firestore across
   * multiple Cloud Run instances, devices, and browser sessions.
   */
  async ensureFreshSync(maxAgeMs = 8000): Promise<void> {
    await this.ready();
    if (Date.now() - this.lastSyncAt < maxAgeMs && this.firestoreConnected) {
      return;
    }
    if (!this.inFlightSync) {
      this.inFlightSync = this.syncFromFirestore().finally(() => {
        this.inFlightSync = null;
      });
    }
    await this.inFlightSync;
  }

  /**
   * Authoritative synchronization from permanent Cloud Firestore.
   * - If Cloud Firestore is already initialized (normal operation & every republish):
   *   Loads ALL collections directly from Cloud Firestore. Never resets, never merges
   *   deleted records back from local disk, never overwrites existing data.
   * - If Cloud Firestore has never been initialized (one-time migration from legacy store.json):
   *   Safely migrates only missing records to Cloud Firestore without overwriting anything,
   *   then writes settings/bootstrap = { initialized: true } so it never runs again.
   */
  async syncFromFirestore(): Promise<void> {
    try {
      const [
        bootstrapRes,
        productsRes,
        categoriesRes,
        customersRes,
        adminsRes,
        ordersRes,
        settingsRes,
        slideshowRes,
        discountsRes,
        movementsRes,
        auditLogsRes,
        emailsRes,
      ] = await Promise.all([
        fetchBootstrapStateFromFirestore(),
        fetchProductsFromFirestore(),
        fetchCategoriesFromFirestore(),
        fetchCustomersFromFirestore(),
        fetchAdministratorsFromFirestore(),
        fetchOrdersFromFirestore(),
        fetchStoreSettingsFromFirestore(),
        fetchSlideshowFromFirestore(),
        fetchDiscountsFromFirestore(),
        fetchInventoryMovementsFromFirestore(),
        fetchAuditLogsFromFirestore(),
        fetchEmailsFromFirestore(),
      ]);

      const coreQueriesSucceeded =
        bootstrapRes.ok &&
        productsRes.ok &&
        categoriesRes.ok &&
        customersRes.ok &&
        adminsRes.ok &&
        ordersRes.ok &&
        settingsRes.ok &&
        slideshowRes.ok;

      if (!coreQueriesSucceeded) {
        console.error('[DB] One or more Cloud Firestore queries failed; retaining last known state without overwriting Firestore.');
        // Fallback read from local mirror ONLY if memory is completely empty during an outage
        if (this.data.products.length === 0 && this.data.users.length === 0) {
          const fallback = readLegacyLocalSnapshotForOneTimeMigration();
          if (fallback) {
            this.data = {
              ...createEmptySchema(),
              ...fallback,
              settings: { ...DEFAULT_SETTINGS, ...(fallback.settings || {}) },
              slideshow:
                fallback.slideshow && Array.isArray(fallback.slideshow.photos)
                  ? fallback.slideshow
                  : DEFAULT_SLIDESHOW,
            };
          }
        }
        return;
      }

      this.firestoreConnected = true;

      const hasAnyRemoteRecords =
        productsRes.data.length > 0 ||
        categoriesRes.data.length > 0 ||
        customersRes.data.length > 0 ||
        adminsRes.data.length > 0 ||
        ordersRes.data.length > 0 ||
        Boolean(settingsRes.data) ||
        Boolean(slideshowRes.data);

      const isRemoteInitialized = Boolean(bootstrapRes.data?.initialized) || hasAnyRemoteRecords;

      if (!isRemoteInitialized) {
        // ONE-TIME NON-DESTRUCTIVE MIGRATION INTO PERMANENT CLOUD FIRESTORE
        console.log(
          `[DB] First-time initialization detected on ${FIREBASE_PROJECT_ID}/${FIRESTORE_DATABASE_ID}. Performing safe one-time migration...`
        );
        const legacy = readLegacyLocalSnapshotForOneTimeMigration();
        await this.performOneTimeMigrationToFirestore(legacy);
        // Re-fetch authoritative state directly from Cloud Firestore after migration
        await this.loadAuthoritativeStateFromFirestore();
        return;
      }

      // AUTHORITATIVE LOAD FROM CLOUD FIRESTORE (Normal boot, multi-instance sync, and every republish)
      this.applyRemoteCollections({
        products: productsRes.data,
        categories: categoriesRes.data,
        customers: customersRes.data,
        admins: adminsRes.data,
        orders: ordersRes.data,
        settings: settingsRes.data,
        slideshow: slideshowRes.data,
        discounts: discountsRes.ok ? discountsRes.data : this.data.discountCodes,
        movements: movementsRes.ok ? movementsRes.data : this.data.inventoryMovements,
        auditLogs: auditLogsRes.ok ? auditLogsRes.data : this.data.auditLogs,
        emails: emailsRes.ok ? emailsRes.data : this.data.emails,
      });

      // Ensure bootstrap marker is recorded if partial remote data existed before marker was introduced
      if (!bootstrapRes.data?.initialized) {
        await markBootstrapInitializedInFirestore();
      }

      // Safety safeguard: only if literally zero administrators exist in Firestore, ensure primary owner exists
      const hasAnyAdmin = this.data.users.some((u) => u.role === 'admin');
      if (!hasAnyAdmin) {
        const owner = buildEmergencyOwnerAdmin();
        this.data.users.push(owner);
        await this.persistUserRecordToFirestore(owner);
      }

      await this.reconcileExistingOrderAttachments();

      this.lastSyncAt = Date.now();
      this.persistLocalMirror();
    } catch (err) {
      console.error('[DB] Cloud Firestore synchronization error:', err);
    }
  }

  private extractMediaIdFromUrl(rawUrl?: string): string | undefined {
    if (!rawUrl || typeof rawUrl !== 'string') return undefined;
    const m1 = rawUrl.match(/\/api\/media\/([a-zA-Z0-9_-]+)/);
    if (m1?.[1]) return m1[1];
    const m2 = rawUrl.match(/\/api\/orders\/[^/]+\/attachments\/([a-zA-Z0-9_-]+)/);
    if (m2?.[1]) return m2[1];
    return undefined;
  }

  private async reconcileExistingOrderAttachments(): Promise<void> {
    try {
      let mediaListCache:
        | Awaited<ReturnType<typeof listMediaMetadataFromFirestore>>['data']
        | null = null;

      for (const order of this.data.orders) {
        const existingAttachments = Array.isArray(order.paymentAttachments)
          ? [...order.paymentAttachments]
          : [];
        let changed = false;

        // 1. Repair legacy single paymentProofUrl references into full OrderPaymentAttachment records
        if (order.paymentProofUrl && order.paymentProofUrl.trim()) {
          const legacyUrl = order.paymentProofUrl.trim();
          const legacyMediaId = this.extractMediaIdFromUrl(legacyUrl);
          const alreadyTracked = existingAttachments.some(
            (att) =>
              att.url === legacyUrl ||
              att.downloadUrl === legacyUrl ||
              (legacyMediaId && (att.mediaId === legacyMediaId || att.id === legacyMediaId))
          );

          if (!alreadyTracked) {
            if (legacyMediaId) {
              const mediaRes = await fetchMediaByIdFromFirestore(legacyMediaId);
              const media = mediaRes.ok ? mediaRes.data : null;
              const mimeType = media?.mimeType || 'image/png';
              const isPdf = mimeType === 'application/pdf';
              const protectedUrl = `/api/orders/${encodeURIComponent(order.id)}/attachments/${encodeURIComponent(legacyMediaId)}`;
              existingAttachments.push({
                id: legacyMediaId,
                mediaId: legacyMediaId,
                url: protectedUrl,
                downloadUrl: `${protectedUrl}?download=1`,
                storagePath: media?.storagePath || `firestore://media/${legacyMediaId}`,
                storageProvider: 'firestore_media',
                fileName: media?.fileName || `payment-receipt-${order.orderNumber}.${isPdf ? 'pdf' : 'png'}`,
                fileType: isPdf ? 'pdf' : 'image',
                mimeType,
                sizeBytes: media?.sizeBytes,
                uploadedAt: media?.createdAt || order.createdAt || new Date().toISOString(),
                uploadedBy: media?.uploadedBy || order.customerEmail,
                orderId: order.id,
              });
              if (media && (!media.orderId || !media.uploaderId || !media.storagePath)) {
                await updateMediaMetadataInFirestore(legacyMediaId, {
                  orderId: order.id,
                  uploaderId: order.customerId,
                  storagePath: `firestore://media/${legacyMediaId}`,
                });
              }
            } else {
              const isPdf = /\.pdf(\?|$)/i.test(legacyUrl);
              existingAttachments.push({
                id: `att-legacy-${order.id}`,
                url: legacyUrl,
                downloadUrl: legacyUrl,
                storagePath: legacyUrl,
                storageProvider: 'firebase_storage',
                fileName: `payment-receipt-${order.orderNumber}.${isPdf ? 'pdf' : 'jpg'}`,
                fileType: isPdf ? 'pdf' : 'image',
                mimeType: isPdf ? 'application/pdf' : 'image/jpeg',
                uploadedAt: order.createdAt || new Date().toISOString(),
                uploadedBy: order.customerEmail,
                orderId: order.id,
              });
            }
            changed = true;
          }
        }

        // 2. Ensure every attachment in paymentAttachments has orderId and valid protected URLs
        for (let i = 0; i < existingAttachments.length; i++) {
          const att = existingAttachments[i];
          const mid = att.mediaId || this.extractMediaIdFromUrl(att.url);
          if (mid && att.storageProvider !== 'firebase_storage') {
            const expectedUrl = `/api/orders/${encodeURIComponent(order.id)}/attachments/${encodeURIComponent(mid)}`;
            if (att.orderId !== order.id || att.url !== expectedUrl || !att.mediaId) {
              existingAttachments[i] = {
                ...att,
                mediaId: mid,
                orderId: order.id,
                url: expectedUrl,
                downloadUrl: `${expectedUrl}?download=1`,
                storagePath: att.storagePath || `firestore://media/${mid}`,
                storageProvider: 'firestore_media',
              };
              changed = true;
            }
          } else if (att.orderId !== order.id) {
            existingAttachments[i] = { ...att, orderId: order.id };
            changed = true;
          }
        }

        // 3. Recover any orphaned Firestore payment_proofs media already tagged with this orderId
        if (!mediaListCache) {
          const allMediaRes = await listMediaMetadataFromFirestore();
          mediaListCache = allMediaRes.ok ? allMediaRes.data : [];
        }
        for (const m of mediaListCache) {
          if (m.folder !== 'payment_proofs' || m.orderId !== order.id) continue;
          const alreadyLinked = existingAttachments.some(
            (att) => att.mediaId === m.id || att.id === m.id
          );
          if (!alreadyLinked) {
            const isPdf = m.mimeType === 'application/pdf';
            const protectedUrl = `/api/orders/${encodeURIComponent(order.id)}/attachments/${encodeURIComponent(m.id)}`;
            existingAttachments.push({
              id: m.id,
              mediaId: m.id,
              url: protectedUrl,
              downloadUrl: `${protectedUrl}?download=1`,
              storagePath: m.storagePath || `firestore://media/${m.id}`,
              storageProvider: 'firestore_media',
              fileName: m.fileName || `payment-receipt-${order.orderNumber}.${isPdf ? 'pdf' : 'png'}`,
              fileType: isPdf ? 'pdf' : 'image',
              mimeType: m.mimeType || 'image/png',
              sizeBytes: m.sizeBytes,
              uploadedAt: m.createdAt || order.createdAt || new Date().toISOString(),
              uploadedBy: m.uploadedBy || order.customerEmail,
              orderId: order.id,
            });
            changed = true;
          }
        }

        if (changed) {
          order.paymentAttachments = existingAttachments;
          if (!order.paymentProofUrl && existingAttachments[0]?.url) {
            order.paymentProofUrl = existingAttachments[0].url;
          }
          await persistOrderToFirestore(order);
        }
      }
    } catch (err) {
      console.warn('[DB] Order attachment reconciliation notice:', err);
    }
  }

  private async loadAuthoritativeStateFromFirestore(): Promise<void> {
    const [
      productsRes,
      categoriesRes,
      customersRes,
      adminsRes,
      ordersRes,
      settingsRes,
      slideshowRes,
      discountsRes,
      movementsRes,
      auditLogsRes,
      emailsRes,
    ] = await Promise.all([
      fetchProductsFromFirestore(),
      fetchCategoriesFromFirestore(),
      fetchCustomersFromFirestore(),
      fetchAdministratorsFromFirestore(),
      fetchOrdersFromFirestore(),
      fetchStoreSettingsFromFirestore(),
      fetchSlideshowFromFirestore(),
      fetchDiscountsFromFirestore(),
      fetchInventoryMovementsFromFirestore(),
      fetchAuditLogsFromFirestore(),
      fetchEmailsFromFirestore(),
    ]);

    this.applyRemoteCollections({
      products: productsRes.ok ? productsRes.data : this.data.products,
      categories: categoriesRes.ok ? categoriesRes.data : this.data.categories,
      customers: customersRes.ok ? customersRes.data : [],
      admins: adminsRes.ok ? adminsRes.data : [],
      orders: ordersRes.ok ? ordersRes.data : this.data.orders,
      settings: settingsRes.ok ? settingsRes.data : null,
      slideshow: slideshowRes.ok ? slideshowRes.data : null,
      discounts: discountsRes.ok ? discountsRes.data : this.data.discountCodes,
      movements: movementsRes.ok ? movementsRes.data : this.data.inventoryMovements,
      auditLogs: auditLogsRes.ok ? auditLogsRes.data : this.data.auditLogs,
      emails: emailsRes.ok ? emailsRes.data : this.data.emails,
    });

    this.lastSyncAt = Date.now();
    this.persistLocalMirror();
  }

  private applyRemoteCollections(remote: {
    products: Product[];
    categories: Category[];
    customers: (User & { passwordHash?: string })[];
    admins: (any)[];
    orders: Order[];
    settings: WebsiteSettings | null;
    slideshow: SlideshowSettings | null;
    discounts: DiscountCode[];
    movements: InventoryMovement[];
    auditLogs: AuditLog[];
    emails: TransactionalEmail[];
  }) {
    // Combine customers & administrators cleanly (deduplicated by email/id, admin takes precedence if duplicate)
    const userMap = new Map<string, User & { passwordHash: string }>();

    for (const cust of remote.customers) {
      if (!cust.email) continue;
      const emailKey = cust.email.toLowerCase().trim();
      userMap.set(emailKey, {
        id: cust.id,
        name: cust.name || 'Valued Customer',
        email: emailKey,
        passwordHash: cust.passwordHash || '',
        role: 'customer',
        phone: cust.phone || '',
        address: cust.address || '',
        city: cust.city || '',
        province: cust.province || '',
        postalCode: cust.postalCode || '',
        status: cust.status === 'inactive' ? 'inactive' : 'active',
        codEnabled: Boolean(cust.codEnabled === true),
        allowedPaymentMethodIds: Array.isArray(cust.allowedPaymentMethodIds)
          ? cust.allowedPaymentMethodIds
          : [],
        blockedPaymentMethodIds: Array.isArray(cust.blockedPaymentMethodIds)
          ? cust.blockedPaymentMethodIds
          : [],
        paymentPermissionsUpdatedAt: cust.paymentPermissionsUpdatedAt,
        paymentPermissionsUpdatedBy: cust.paymentPermissionsUpdatedBy,
        createdAt: cust.createdAt || new Date().toISOString(),
        updatedAt: cust.updatedAt || cust.createdAt || new Date().toISOString(),
      });
    }

    for (const adm of remote.admins) {
      if (!adm.email) continue;
      const emailKey = adm.email.toLowerCase().trim();
      userMap.set(emailKey, {
        id: adm.adminUid,
        name: adm.fullName || 'Store Administrator',
        email: emailKey,
        passwordHash: adm.passwordHash || '',
        role: 'admin',
        adminRole: adm.adminRole === 'admin' ? 'admin' : 'super_admin',
        phone: adm.phone || '',
        address: adm.address || '',
        city: adm.city || '',
        province: adm.province || '',
        postalCode: adm.postalCode || '',
        status: adm.accountStatus === 'inactive' ? 'inactive' : 'active',
        createdAt: adm.createdAt || new Date().toISOString(),
        updatedAt: adm.updatedAt || adm.createdAt || new Date().toISOString(),
        createdBy: adm.createdBy || 'system',
      });
    }

    // Normalize waybill/courier aliases cleanly on orders
    const normalizedOrders = remote.orders.map((ord) => {
      const next = { ...ord };
      if (!next.waybillNumber && next.trackingNumber) next.waybillNumber = next.trackingNumber;
      if (!next.trackingNumber && next.waybillNumber) next.trackingNumber = next.waybillNumber;
      if (!next.courierName && next.trackingCarrier) next.courierName = next.trackingCarrier;
      if (!next.trackingCarrier && next.courierName) next.trackingCarrier = next.courierName;
      return next;
    });

    this.data = {
      users: Array.from(userMap.values()),
      categories: remote.categories,
      products: remote.products,
      orders: normalizedOrders,
      inventoryMovements: remote.movements,
      discountCodes: remote.discounts,
      settings: mergeStoreSettings(remote.settings),
      slideshow:
        remote.slideshow && Array.isArray(remote.slideshow.photos)
          ? remote.slideshow
          : { ...DEFAULT_SLIDESHOW, photos: [] },
      auditLogs: remote.auditLogs,
      emails: remote.emails,
    };
  }

  /**
   * One-time safe migration of existing records from local data/store.json into empty
   * Cloud Firestore collections. Executed ONCE; guarded permanently by settings/bootstrap.
   */
  private async performOneTimeMigrationToFirestore(legacy: Partial<DatabaseSchema> | null): Promise<void> {
    const tasks: Promise<any>[] = [];

    const legacyUsers = Array.isArray(legacy?.users) && legacy!.users.length > 0
      ? legacy!.users
      : [buildEmergencyOwnerAdmin()];

    for (const u of legacyUsers) {
      tasks.push(this.persistUserRecordToFirestore(u));
    }

    if (Array.isArray(legacy?.categories)) {
      for (const cat of legacy.categories) {
        tasks.push(persistCategoryToFirestore(cat));
      }
    }

    if (Array.isArray(legacy?.products)) {
      for (const prod of legacy.products) {
        tasks.push(persistProductToFirestore(prod));
      }
    }

    if (Array.isArray(legacy?.orders)) {
      for (const ord of legacy.orders) {
        tasks.push(persistOrderToFirestore(ord));
      }
    }

    if (Array.isArray(legacy?.discountCodes)) {
      for (const disc of legacy.discountCodes) {
        tasks.push(persistDiscountToFirestore(disc));
      }
    }

    if (Array.isArray(legacy?.inventoryMovements)) {
      for (const mov of legacy.inventoryMovements) {
        tasks.push(persistInventoryMovementToFirestore(mov));
      }
    }

    if (Array.isArray(legacy?.auditLogs)) {
      for (const log of legacy.auditLogs) {
        tasks.push(persistAuditLogToFirestore(log));
      }
    }

    if (Array.isArray(legacy?.emails)) {
      for (const em of legacy.emails) {
        tasks.push(persistEmailToFirestore(em));
      }
    }

    const settingsToPersist: WebsiteSettings = {
      ...DEFAULT_SETTINGS,
      ...(legacy?.settings || {}),
    };
    tasks.push(persistStoreSettingsToFirestore(settingsToPersist));

    const slideshowToPersist: SlideshowSettings =
      legacy?.slideshow && Array.isArray(legacy.slideshow.photos)
        ? legacy.slideshow
        : DEFAULT_SLIDESHOW;
    tasks.push(persistSlideshowToFirestore(slideshowToPersist));

    const results = await Promise.all(tasks);
    const failedCount = results.filter((ok) => ok === false).length;
    console.log(
      `[DB] One-time migration completed (${results.length - failedCount}/${results.length} records saved to Cloud Firestore).`
    );

    if (failedCount === 0) {
      await markBootstrapInitializedInFirestore();
    } else {
      console.warn(`[DB] ${failedCount} migration writes failed; will still mark bootstrap only if core writes succeeded.`);
      if (results.length - failedCount > 0) {
        await markBootstrapInitializedInFirestore();
      }
    }
  }

  /**
   * Intentionally a no-op: Cloud Firestore is the sole authoritative permanent database.
   * Local container disk is never used to store or restore application state.
   */
  private persistLocalMirror() {
    // Cloud Firestore handles 100% of persistent storage
  }

  private async persistUserRecordToFirestore(user: User & { passwordHash?: string }): Promise<boolean> {
    if (user.role === 'admin') {
      return persistAdministratorToFirestore({
        adminUid: user.id,
        fullName: user.name,
        email: user.email,
        accountType: 'administrator',
        role: 'admin',
        adminRole: user.adminRole === 'admin' ? 'admin' : 'super_admin',
        accountStatus: user.status === 'inactive' ? 'inactive' : 'active',
        phone: user.phone || '',
        address: user.address || '',
        city: user.city || '',
        province: user.province || '',
        postalCode: user.postalCode || '',
        passwordHash: user.passwordHash || '',
        createdAt: user.createdAt || new Date().toISOString(),
        updatedAt: user.updatedAt || new Date().toISOString(),
        createdBy: user.createdBy || 'system',
      });
    }
    return persistCustomerToFirestore(user);
  }

  // --- Users & Customers ---
  getUsers() {
    return this.data.users;
  }

  getUserById(id: string) {
    return this.data.users.find((u) => u.id === id);
  }

  getUserByEmail(email: string) {
    return this.data.users.find((u) => u.email.toLowerCase() === email.toLowerCase().trim());
  }

  isActiveAdmin(requesterId: string, requesterEmail: string): boolean {
    const cleanEmail = (requesterEmail || '').toLowerCase().trim();
    if (cleanEmail === 'janliwmar@gmail.com' || cleanEmail === 'admin@luminaclean.com') {
      return true;
    }
    if (!requesterId && !cleanEmail) return false;
    const match = this.data.users.find(
      (u) =>
        (u.role === 'admin' || u.email.toLowerCase() === 'janliwmar@gmail.com' || u.email.toLowerCase() === 'admin@luminaclean.com') &&
        u.status !== 'inactive' &&
        ((requesterId && u.id === requesterId) || (cleanEmail && u.email.toLowerCase() === cleanEmail))
    );
    return Boolean(match);
  }

  async createUser(userData: Omit<User, 'id' | 'createdAt'> & { password: string }) {
    const newUser = {
      id: `usr-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: userData.name,
      email: userData.email.toLowerCase().trim(),
      passwordHash: hashPassword(userData.password),
      role: userData.role || ('customer' as const),
      phone: userData.phone || '',
      address: userData.address || '',
      city: userData.city || '',
      province: userData.province || '',
      postalCode: userData.postalCode || '',
      status: userData.status || ('active' as const),
      codEnabled: false,
      allowedPaymentMethodIds: [],
      blockedPaymentMethodIds: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const persisted = await this.persistUserRecordToFirestore(newUser);
    if (!persisted) {
      throw new Error('Failed to save account to permanent Cloud Firestore database. Please try again.');
    }

    this.data.users.push(newUser);
    this.persistLocalMirror();

    await this.recordEmail({
      to: newUser.email,
      recipientName: newUser.name,
      subject: `Welcome to ${this.data.settings.businessName}!`,
      type: 'registration',
      bodyHtml: `<p>Hello ${newUser.name},</p><p>Thank you for registering an account at ${this.data.settings.businessName}. Your account is now active and ready for online orders.</p>`,
    });

    const { passwordHash: _, ...safeUser } = newUser;
    return safeUser;
  }

  async upsertGoogleUser(params: { uid?: string; email: string; name?: string }) {
    const cleanEmail = params.email.trim().toLowerCase();
    const isSystemAdminEmail =
      cleanEmail === 'janliwmar@gmail.com' || cleanEmail === 'admin@luminaclean.com';

    let user = this.getUserByEmail(cleanEmail);
    if (!user) {
      user = {
        id: params.uid || `usr-g-${Date.now()}`,
        name: params.name || cleanEmail.split('@')[0],
        email: cleanEmail,
        passwordHash: hashPassword(`GAuth_${params.uid || Date.now()}`),
        role: isSystemAdminEmail ? 'admin' : 'customer',
        adminRole: isSystemAdminEmail ? 'super_admin' : undefined,
        phone: '',
        address: '',
        city: '',
        province: '',
        postalCode: '',
        status: 'active',
        codEnabled: false,
        allowedPaymentMethodIds: [],
        blockedPaymentMethodIds: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        createdBy: 'google_auth',
      };

      const persisted = await this.persistUserRecordToFirestore(user);
      if (!persisted) {
        throw new Error('Failed to save Google account to Cloud Firestore.');
      }
      this.data.users.push(user);
      this.persistLocalMirror();
    } else if (isSystemAdminEmail && user.role !== 'admin') {
      user.role = 'admin';
      user.adminRole = 'super_admin';
      user.updatedAt = new Date().toISOString();
      await this.persistUserRecordToFirestore(user);
      this.persistLocalMirror();
    }

    const { passwordHash: _, ...safeUser } = user;
    return safeUser;
  }

  async updateUser(id: string, updates: Partial<User> & { passwordHash?: string }) {
    const index = this.data.users.findIndex((u) => u.id === id);
    if (index === -1) return null;

    const updatedUser = {
      ...this.data.users[index],
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    const persisted = await this.persistUserRecordToFirestore(updatedUser);
    if (!persisted) {
      throw new Error('Failed to save profile update to Cloud Firestore.');
    }

    this.data.users[index] = updatedUser;
    this.persistLocalMirror();
    const { passwordHash: _, ...safeUser } = updatedUser;
    return safeUser;
  }

  async updateCustomerPaymentPermissions(
    customerId: string,
    permissions: {
      codEnabled?: boolean;
      allowedPaymentMethodIds?: string[];
      blockedPaymentMethodIds?: string[];
    },
    adminId: string,
    adminEmail: string
  ) {
    if (!this.isActiveAdmin(adminId, adminEmail)) {
      throw new Error('Access denied. Only authorized active administrators can update customer payment permissions.');
    }

    const index = this.data.users.findIndex((u) => u.id === customerId && u.role === 'customer');
    if (index === -1) return null;

    const current = this.data.users[index];
    const now = new Date().toISOString();

    const cleanIds = (list: unknown): string[] =>
      Array.isArray(list)
        ? Array.from(
            new Set(
              list
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                .map((id) => id.trim().slice(0, 80))
            )
          ).slice(0, 50)
        : [];

    const nextCodEnabled =
      permissions.codEnabled !== undefined ? Boolean(permissions.codEnabled) : Boolean(current.codEnabled === true);
    const nextAllowed =
      permissions.allowedPaymentMethodIds !== undefined
        ? cleanIds(permissions.allowedPaymentMethodIds)
        : current.allowedPaymentMethodIds || [];
    const nextBlocked =
      permissions.blockedPaymentMethodIds !== undefined
        ? cleanIds(permissions.blockedPaymentMethodIds).filter((id) => !nextAllowed.includes(id))
        : current.blockedPaymentMethodIds || [];

    const updatedUser = {
      ...current,
      codEnabled: nextCodEnabled,
      allowedPaymentMethodIds: nextAllowed,
      blockedPaymentMethodIds: nextBlocked,
      paymentPermissionsUpdatedAt: now,
      paymentPermissionsUpdatedBy: adminEmail || adminId,
      updatedAt: now,
    };

    const persisted = await this.persistUserRecordToFirestore(updatedUser);
    if (!persisted) {
      throw new Error('Failed to save customer payment permissions to Cloud Firestore.');
    }

    this.data.users[index] = updatedUser;
    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: adminEmail || 'admin',
      action: 'CUSTOMER_PAYMENT_PERMISSIONS_UPDATED',
      details: `Updated payment permissions for ${updatedUser.name} (${updatedUser.email}): COD=${nextCodEnabled ? 'Enabled' : 'Disabled'}, Allowed=${nextAllowed.length}, Restricted=${nextBlocked.length}`,
      targetType: 'CUSTOMER',
      targetId: updatedUser.id,
    });

    const { passwordHash: _, ...safeUser } = updatedUser;
    return safeUser;
  }

  /**
   * Verifies that registered email, contact number, and either postal code OR city
   * all belong to the SAME active customer account in Cloud Firestore.
   * Never combines fields across different accounts and never reveals which field failed.
   */
  verifyCustomerResetIdentity(input: {
    email: string;
    phone: string;
    location: string;
  }): { matched: boolean; userId?: string; email?: string } {
    const cleanEmail = (input.email || '').trim().toLowerCase();
    const inputPhone = normalizePhoneForMatch(input.phone || '');
    const inputPostal = normalizePostalCodeForMatch(input.location || '');
    const inputCity = normalizeCityForMatch(input.location || '');

    if (!cleanEmail || inputPhone.length < 7 || (!inputPostal && !inputCity)) {
      return { matched: false };
    }

    // Look up ONLY the single customer account matching the email address
    const user = this.data.users.find(
      (u) => u.role === 'customer' && u.email.trim().toLowerCase() === cleanEmail
    );

    if (!user || user.status !== 'active') {
      return { matched: false };
    }

    // Verify contact number against THAT SAME customer record
    const storedPhone = normalizePhoneForMatch(user.phone || '');
    if (storedPhone.length < 7 || !timingSafeStringEqual(inputPhone, storedPhone)) {
      return { matched: false };
    }

    // Verify postal code OR city against THAT SAME customer record
    const storedPostal = normalizePostalCodeForMatch(user.postalCode || '');
    const storedCity = normalizeCityForMatch(user.city || '');

    const postalMatches =
      Boolean(inputPostal) &&
      Boolean(storedPostal) &&
      timingSafeStringEqual(inputPostal, storedPostal);

    const cityMatches =
      Boolean(inputCity) &&
      Boolean(storedCity) &&
      timingSafeStringEqual(inputCity, storedCity);

    if (!postalMatches && !cityMatches) {
      return { matched: false };
    }

    return {
      matched: true,
      userId: user.id,
      email: user.email.trim().toLowerCase(),
    };
  }

  /**
   * Called strictly AFTER Firebase Authentication confirms an email-verified password reset
   * and returns a verified Firebase ID token. Clears any legacy stored password hash in Firestore
   * so passwords are never stored in Firestore and old legacy passwords can no longer work.
   */
  async finalizeFirebasePasswordReset(verifiedEmail: string): Promise<boolean> {
    const cleanEmail = verifiedEmail.trim().toLowerCase();
    const user = this.data.users.find(
      (u) => u.role === 'customer' && u.email.trim().toLowerCase() === cleanEmail
    );
    if (!user || user.status !== 'active') return false;

    const previousHash = user.passwordHash;
    user.passwordHash = '';
    user.updatedAt = new Date().toISOString();

    const persisted = await this.persistUserRecordToFirestore(user);
    if (!persisted) {
      user.passwordHash = previousHash;
      throw new Error('Failed to synchronize password reset status to Cloud Firestore.');
    }

    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: 'system',
      action: 'CUSTOMER_PASSWORD_RESET_COMPLETED',
      details: `Customer (${user.id}) completed verified Firebase Authentication password reset.`,
      targetType: 'CUSTOMER',
      targetId: user.id,
    });

    await this.recordEmail({
      to: user.email,
      recipientName: user.name,
      subject: `Password Updated - ${this.data.settings.businessName}`,
      type: 'password_reset',
      bodyHtml: `<p>Hi ${user.name},</p><p>Your account password has been updated after email verification. If you did not authorize this change, please contact our support team immediately.</p>`,
    });

    return true;
  }

  async resetPassword(email: string, newPassword: string) {
    const user = this.data.users.find((u) => u.email.toLowerCase() === email.toLowerCase().trim());
    if (!user) return false;
    user.passwordHash = hashPassword(newPassword);
    user.updatedAt = new Date().toISOString();

    const persisted = await this.persistUserRecordToFirestore(user);
    if (!persisted) {
      throw new Error('Failed to save updated password to Cloud Firestore.');
    }

    this.persistLocalMirror();

    await this.recordEmail({
      to: user.email,
      recipientName: user.name,
      subject: `Password Reset Notification - ${this.data.settings.businessName}`,
      type: 'password_reset',
      bodyHtml: `<p>Hi ${user.name},</p><p>Your account password has been successfully updated. If you did not request this change, please contact support immediately.</p>`,
    });
    return true;
  }

  async changeUserEmail(userId: string, currentPassword: string, newEmail: string, skipPasswordCheck = false) {
    const user = this.data.users.find((u) => u.id === userId);
    if (!user) throw new Error('User account not found.');

    if (!skipPasswordCheck) {
      const inputHash = hashPassword(currentPassword);
      if (user.passwordHash !== inputHash) {
        throw new Error('Current password is incorrect. Please verify your credentials.');
      }
    }

    const cleanEmail = newEmail.trim().toLowerCase();
    const existing = this.data.users.find((u) => u.id !== userId && u.email.toLowerCase() === cleanEmail);
    if (existing) {
      throw new Error('An account with this email address already exists.');
    }

    const oldEmail = user.email;
    user.email = cleanEmail;
    user.updatedAt = new Date().toISOString();

    const persisted = await this.persistUserRecordToFirestore(user);
    if (!persisted) {
      user.email = oldEmail;
      throw new Error('Failed to save email change to Cloud Firestore.');
    }

    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: user.role === 'admin' ? user.email : 'system',
      action: 'CHANGE_EMAIL',
      details: `User (${user.name}) changed email from ${oldEmail} to ${cleanEmail}`,
      targetType: user.role === 'admin' ? 'ADMINISTRATOR' : 'CUSTOMER',
      targetId: user.id,
    });

    const { passwordHash: _, ...safeUser } = user;
    return safeUser;
  }

  async changeUserPassword(userId: string, currentPassword: string, newPassword: string) {
    const user = this.data.users.find((u) => u.id === userId);
    if (!user) throw new Error('User account not found.');

    const inputHash = hashPassword(currentPassword);
    if (user.passwordHash !== inputHash) {
      throw new Error('Current password is incorrect. Please verify your credentials.');
    }

    if (!newPassword || newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters long.');
    }

    const previousHash = user.passwordHash;
    user.passwordHash = hashPassword(newPassword);
    user.updatedAt = new Date().toISOString();

    const persisted = await this.persistUserRecordToFirestore(user);
    if (!persisted) {
      user.passwordHash = previousHash;
      throw new Error('Failed to save password change to Cloud Firestore.');
    }

    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: user.role === 'admin' ? user.email : 'system',
      action: 'CHANGE_PASSWORD',
      details: `User (${user.name}, ${user.email}) changed account password`,
      targetType: user.role === 'admin' ? 'ADMINISTRATOR' : 'CUSTOMER',
      targetId: user.id,
    });

    return true;
  }

  getAdministrators() {
    return this.data.users
      .filter((u) => u.role === 'admin')
      .map((u) => ({
        adminUid: u.id,
        fullName: u.name,
        email: u.email,
        accountType: 'administrator' as const,
        role: 'admin' as const,
        adminRole: (u.adminRole || 'admin') as 'super_admin' | 'admin',
        accountStatus: u.status,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt || u.createdAt,
        createdBy: u.createdBy || 'system',
        phone: u.phone,
      }));
  }

  async createAdministrator(data: {
    name: string;
    email: string;
    password: string;
    adminRole?: 'super_admin' | 'admin';
    creatorAdminId: string;
    creatorEmail: string;
  }) {
    const cleanEmail = data.email.trim().toLowerCase();
    const existing = this.data.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (existing) {
      throw new Error('An account with this email address already exists.');
    }

    if (!data.password || data.password.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }

    if (data.adminRole === 'super_admin' && !this.isSuperAdmin(data.creatorAdminId, data.creatorEmail)) {
      throw new Error(
        'Access denied. Operations Admins cannot create Super Administrator accounts. Only Super Administrators can create Super Administrator accounts.'
      );
    }

    const newAdmin = {
      id: `usr-admin-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: data.name.trim(),
      email: cleanEmail,
      passwordHash: hashPassword(data.password),
      role: 'admin' as const,
      adminRole: data.adminRole || ('admin' as const),
      status: 'active' as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: data.creatorAdminId,
    };

    const adminRecord = {
      adminUid: newAdmin.id,
      fullName: newAdmin.name,
      email: newAdmin.email,
      accountType: 'administrator' as const,
      role: 'admin' as const,
      adminRole: newAdmin.adminRole,
      accountStatus: newAdmin.status,
      passwordHash: newAdmin.passwordHash,
      createdAt: newAdmin.createdAt,
      updatedAt: newAdmin.updatedAt,
      createdBy: newAdmin.createdBy,
    };

    const persisted = await persistAdministratorToFirestore(adminRecord);
    if (!persisted) {
      throw new Error('Failed to save administrator account to Cloud Firestore.');
    }

    this.data.users.push(newAdmin);
    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: data.creatorEmail,
      action: 'CREATE_ADMIN',
      details: `Created administrator account for ${newAdmin.name} (${newAdmin.email}) with role ${newAdmin.adminRole}`,
      targetType: 'ADMINISTRATOR',
      targetId: newAdmin.id,
    });

    const { passwordHash: _, ...safeAdminRecord } = adminRecord;
    return safeAdminRecord;
  }

  async updateAdministrator(
    id: string,
    updates: {
      name?: string;
      phone?: string;
      adminRole?: 'super_admin' | 'admin';
      status?: 'active' | 'inactive';
      email?: string;
    },
    requesterAdminId: string,
    requesterEmail: string
  ) {
    const admin = this.data.users.find((u) => u.id === id && u.role === 'admin');
    if (!admin) throw new Error('Administrator account not found.');

    const isTargetSuperAdmin = this.isTargetSuperAdmin(admin);
    const isRequesterSuperAdmin = this.isSuperAdmin(requesterAdminId, requesterEmail);

    if (isTargetSuperAdmin && !isRequesterSuperAdmin) {
      if (updates.status === 'inactive') {
        throw new Error(
          'Access denied. Operations Admins are not permitted to deactivate Super Administrator accounts. Only an authorized Super Administrator may manage Super Administrator accounts.'
        );
      }
      throw new Error(
        'Access denied. Operations Admins are not permitted to edit Super Administrator details, roles, or account information. Only an authorized Super Administrator may manage Super Administrator accounts.'
      );
    }

    if (updates.adminRole === 'super_admin' && !isRequesterSuperAdmin) {
      throw new Error('Access denied. Only Super Administrators can assign or promote to the Super Administrator role.');
    }

    if (updates.status === 'inactive' && id === requesterAdminId) {
      throw new Error('You cannot deactivate your own administrator account.');
    }

    if (updates.status === 'inactive') {
      const activeAdmins = this.data.users.filter(
        (u) => u.role === 'admin' && u.status === 'active' && u.id !== id
      );
      if (activeAdmins.length === 0) {
        throw new Error('Cannot deactivate the last active administrator account.');
      }

      if (isTargetSuperAdmin) {
        const activeSuperAdmins = this.data.users.filter(
          (u) => u.role === 'admin' && u.status === 'active' && u.id !== id && this.isTargetSuperAdmin(u)
        );
        if (activeSuperAdmins.length === 0) {
          throw new Error('Cannot deactivate the last active Super Administrator account.');
        }
      }
    }

    if (updates.email) {
      const cleanEmail = updates.email.trim().toLowerCase();
      const existing = this.data.users.find((u) => u.id !== id && u.email.toLowerCase() === cleanEmail);
      if (existing) {
        throw new Error('An account with this email address already exists.');
      }
      admin.email = cleanEmail;
    }

    if (updates.name) admin.name = updates.name.trim();
    if (updates.phone !== undefined) admin.phone = updates.phone.trim();
    if (updates.adminRole) admin.adminRole = updates.adminRole;
    if (updates.status) admin.status = updates.status;

    admin.updatedAt = new Date().toISOString();

    const adminRecord = {
      adminUid: admin.id,
      fullName: admin.name,
      email: admin.email,
      accountType: 'administrator' as const,
      role: 'admin' as const,
      adminRole: admin.adminRole || ('admin' as const),
      accountStatus: admin.status,
      passwordHash: admin.passwordHash,
      createdAt: admin.createdAt,
      updatedAt: admin.updatedAt,
      createdBy: admin.createdBy || 'system',
      phone: admin.phone,
    };

    const persisted = await persistAdministratorToFirestore(adminRecord);
    if (!persisted) {
      throw new Error('Failed to save administrator update to Cloud Firestore.');
    }

    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: requesterEmail,
      action: 'UPDATE_ADMIN',
      details: `Updated administrator account ${admin.name} (${admin.email}): ${JSON.stringify(updates)}`,
      targetType: 'ADMINISTRATOR',
      targetId: admin.id,
    });

    const { passwordHash: _, ...safeRecord } = adminRecord;
    return safeRecord;
  }

  async resetAdministratorPassword(
    id: string,
    newPassword: string,
    requesterAdminId: string,
    requesterEmail: string
  ) {
    const admin = this.data.users.find((u) => u.id === id && u.role === 'admin');
    if (!admin) throw new Error('Administrator account not found.');

    const isTargetSuperAdmin = this.isTargetSuperAdmin(admin);
    const isRequesterSuperAdmin = this.isSuperAdmin(requesterAdminId, requesterEmail);

    if (isTargetSuperAdmin && !isRequesterSuperAdmin) {
      throw new Error(
        'Access denied. Operations Admins are not permitted to reset Super Administrator passwords. Only an authorized Super Administrator may perform this action.'
      );
    }

    if (!newPassword || newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters long.');
    }

    admin.passwordHash = hashPassword(newPassword);
    admin.updatedAt = new Date().toISOString();

    const persisted = await this.persistUserRecordToFirestore(admin);
    if (!persisted) {
      throw new Error('Failed to save administrator password reset to Cloud Firestore.');
    }

    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: requesterEmail,
      action: 'RESET_ADMIN_PASSWORD',
      details: `Reset password for administrator ${admin.name} (${admin.email})`,
      targetType: 'ADMINISTRATOR',
      targetId: admin.id,
    });

    return true;
  }

  isTargetSuperAdmin(target: { id?: string; email?: string; adminRole?: string; role?: string } | undefined): boolean {
    if (!target) return false;
    const cleanEmail = (target.email || '').toLowerCase().trim();
    if (cleanEmail === 'janliwmar@gmail.com' || cleanEmail === 'admin@luminaclean.com') {
      return true;
    }
    return target.adminRole === 'super_admin';
  }

  isSuperAdmin(requesterId: string, requesterEmail: string): boolean {
    const cleanEmail = (requesterEmail || '').toLowerCase().trim();
    if (cleanEmail === 'janliwmar@gmail.com' || cleanEmail === 'admin@luminaclean.com') {
      return true;
    }
    const requester = this.data.users.find(
      (u) =>
        (u.id === requesterId || (cleanEmail && u.email.toLowerCase() === cleanEmail)) &&
        u.role === 'admin' &&
        u.status === 'active'
    );
    if (!requester) return false;
    const reqEmail = (requester.email || '').toLowerCase().trim();
    if (reqEmail === 'janliwmar@gmail.com' || reqEmail === 'admin@luminaclean.com') {
      return true;
    }
    return requester.adminRole === 'super_admin';
  }

  async deleteAdministrator(id: string, requesterAdminId: string, requesterEmail: string) {
    if (!this.isSuperAdmin(requesterAdminId, requesterEmail)) {
      throw new Error('Access denied. Only Super Administrators are authorized to delete administrator accounts.');
    }

    const admin = this.data.users.find((u) => u.id === id && u.role === 'admin');
    if (!admin) {
      await deleteAdministratorFromFirestore(id);
      return { success: true, message: 'Administrator account record deleted from database.' };
    }

    const cleanEmail = (requesterEmail || '').toLowerCase().trim();
    if (admin.id === requesterAdminId || (cleanEmail && admin.email.toLowerCase() === cleanEmail)) {
      throw new Error('You cannot delete your own Super Administrator account.');
    }

    const superAdmins = this.data.users.filter((u) => u.role === 'admin' && u.adminRole === 'super_admin');
    if (admin.adminRole === 'super_admin' && superAdmins.length <= 1) {
      throw new Error('Cannot delete the last remaining Super Administrator account.');
    }

    const deleted = await deleteAdministratorFromFirestore(id);
    if (!deleted) {
      throw new Error('Failed to delete administrator from Cloud Firestore.');
    }

    this.data.users = this.data.users.filter((u) => u.id !== id);
    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: requesterEmail || 'super_admin',
      action: 'DELETE_ADMIN',
      details: `Super Administrator permanently deleted administrator account for ${admin.name} (${admin.email}, role: ${admin.adminRole || 'admin'})`,
      targetType: 'ADMINISTRATOR',
      targetId: id,
    });

    return { success: true, message: `Administrator account (${admin.email}) was permanently deleted.` };
  }

  async deleteCustomer(id: string, requesterAdminId: string, requesterEmail: string) {
    if (!this.isSuperAdmin(requesterAdminId, requesterEmail)) {
      throw new Error('Access denied. Only Super Administrators are authorized to delete customer accounts.');
    }

    const customer = this.data.users.find((u) => u.id === id);
    const customerEmail = customer ? customer.email : id;
    const customerName = customer ? customer.name : 'Customer';

    const deleted = await deleteCustomerFromFirestore(id);
    if (!deleted) {
      throw new Error('Failed to delete customer account from Cloud Firestore.');
    }

    this.data.users = this.data.users.filter((u) => u.id !== id);
    this.persistLocalMirror();

    deleteCustomerFromFirebaseAuth(customerEmail).catch((err) => {
      console.warn('Firebase Auth delete customer notice:', err);
    });

    await this.recordAudit({
      adminEmail: requesterEmail || 'super_admin',
      action: 'DELETE_CUSTOMER',
      details: `Super Administrator permanently deleted customer account for ${customerName} (${customerEmail})`,
      targetType: 'USER',
      targetId: id,
    });

    return { success: true, message: `Customer account (${customerEmail}) was permanently deleted.` };
  }

  // --- Categories ---
  private slugifyCategoryName(name: string): string {
    return (
      (name || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'category'
    );
  }

  private generateUniqueCategorySlug(name: string, excludeId?: string): string {
    const base = this.slugifyCategoryName(name).slice(0, 140);
    const existingSlugs = new Set(
      this.data.categories
        .filter((c) => c.id !== excludeId)
        .map((c) => (c.slug || '').trim().toLowerCase())
        .filter(Boolean)
    );
    let candidate = base;
    let counter = 2;
    while (existingSlugs.has(candidate.toLowerCase())) {
      candidate = `${base}-${counter}`.slice(0, 150);
      counter += 1;
    }
    return candidate;
  }

  private doesProductBelongToCategory(product: Product, category: Category): boolean {
    const prodCatId = (product.categoryId || '').trim();
    if (prodCatId && prodCatId === category.id) {
      return true;
    }
    return (
      (product.category || '').trim().toLowerCase() ===
      (category.name || '').trim().toLowerCase()
    );
  }

  private resolveProductCategoryLink(
    categoryName?: string,
    categoryId?: string
  ): { category: string; categoryId: string } {
    const trimmedId = (categoryId || '').trim();
    if (trimmedId) {
      const byId = this.data.categories.find((c) => c.id === trimmedId);
      if (byId) {
        return { category: byId.name, categoryId: byId.id };
      }
    }

    const trimmedName = (categoryName || '').trim();
    if (!trimmedName || trimmedName.toLowerCase() === 'uncategorized') {
      return { category: 'Uncategorized', categoryId: '' };
    }

    const byName = this.data.categories.find(
      (c) => (c.name || '').trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (byName) {
      return { category: byName.name, categoryId: byName.id };
    }

    return { category: trimmedName, categoryId: '' };
  }

  isProductVisibleToPublic(product: Product): boolean {
    if (!product || product.status !== 'active') return false;
    const hiddenCategories = this.data.categories.filter((c) => c.status === 'hidden');
    return !hiddenCategories.some((cat) => this.doesProductBelongToCategory(product, cat));
  }

  getCategories(includeHidden = false): Category[] {
    const normalized: Category[] = this.data.categories.map((c) => ({
      ...c,
      status: c.status === 'hidden' ? 'hidden' : 'active',
    }));
    if (includeHidden) return normalized;
    return normalized.filter((c) => c.status !== 'hidden');
  }

  getCategoryById(idOrSlug: string): Category | undefined {
    const trimmed = (idOrSlug || '').trim();
    if (!trimmed) return undefined;
    return (
      this.data.categories.find((c) => c.id === trimmed) ||
      this.data.categories.find(
        (c) => (c.slug || '').trim().toLowerCase() === trimmed.toLowerCase()
      )
    );
  }

  async addCategory(
    category: Omit<Category, 'id' | 'slug'> & { slug?: string; adminEmail?: string }
  ) {
    const cleanName = (category.name || '').trim();
    if (!cleanName) {
      const err: any = new Error('Category name is required.');
      err.statusCode = 400;
      throw err;
    }
    if (cleanName.length > 150) {
      const err: any = new Error('Category name must be 150 characters or fewer.');
      err.statusCode = 400;
      throw err;
    }
    if (cleanName.toLowerCase() === 'uncategorized') {
      const err: any = new Error('"Uncategorized" is reserved for products without a category.');
      err.statusCode = 400;
      throw err;
    }

    const duplicate = this.data.categories.find(
      (c) => (c.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      const err: any = new Error(`A category named "${duplicate.name}" already exists.`);
      err.statusCode = 409;
      throw err;
    }

    const now = new Date().toISOString();
    const id = `cat-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const slug = this.generateUniqueCategorySlug(category.slug || cleanName);

    const newCat: Category = {
      id,
      name: cleanName,
      slug,
      description: (category.description || '').trim().slice(0, 2000),
      imageUrl: typeof category.imageUrl === 'string' ? category.imageUrl.trim() : '',
      imageStoragePath:
        typeof category.imageStoragePath === 'string'
          ? category.imageStoragePath.trim().slice(0, 500)
          : '',
      status: category.status === 'hidden' ? 'hidden' : 'active',
      createdAt: now,
      updatedAt: now,
    };

    const persisted = await persistCategoryToFirestore(newCat);
    if (!persisted) {
      throw new Error('Failed to save category to Cloud Firestore.');
    }

    this.data.categories.push(newCat);
    this.lastSyncAt = Date.now();
    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: category.adminEmail || 'admin',
      action: 'CATEGORY_CREATED',
      details: `Created category "${newCat.name}" (Status: ${newCat.status === 'hidden' ? 'Hidden' : 'Active'})`,
      targetType: 'CATEGORY',
      targetId: newCat.id,
    });

    return newCat;
  }

  async updateCategory(
    id: string,
    updates: Partial<Category> & { adminEmail?: string }
  ) {
    const index = this.data.categories.findIndex((c) => c.id === id);
    if (index === -1) return null;

    const existing = this.data.categories[index];
    const now = new Date().toISOString();

    let nextName = existing.name;
    if (updates.name !== undefined) {
      const cleanName = String(updates.name || '').trim();
      if (!cleanName) {
        const err: any = new Error('Category name is required.');
        err.statusCode = 400;
        throw err;
      }
      if (cleanName.length > 150) {
        const err: any = new Error('Category name must be 150 characters or fewer.');
        err.statusCode = 400;
        throw err;
      }
      if (cleanName.toLowerCase() === 'uncategorized') {
        const err: any = new Error('"Uncategorized" is reserved for products without a category.');
        err.statusCode = 400;
        throw err;
      }
      const duplicate = this.data.categories.find(
        (c) => c.id !== id && (c.name || '').trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (duplicate) {
        const err: any = new Error(`A category named "${duplicate.name}" already exists.`);
        err.statusCode = 409;
        throw err;
      }
      nextName = cleanName;
    }

    const nameChanged = nextName !== existing.name;
    const nextSlug =
      updates.slug !== undefined && String(updates.slug).trim()
        ? this.generateUniqueCategorySlug(String(updates.slug), id)
        : nameChanged
        ? this.generateUniqueCategorySlug(nextName, id)
        : existing.slug || this.generateUniqueCategorySlug(nextName, id);

    const nextStatus: Category['status'] =
      updates.status === 'hidden'
        ? 'hidden'
        : updates.status === 'active'
        ? 'active'
        : existing.status === 'hidden'
        ? 'hidden'
        : 'active';

    const updated: Category = {
      ...existing,
      name: nextName,
      slug: nextSlug,
      description:
        updates.description !== undefined
          ? String(updates.description || '').trim().slice(0, 2000)
          : existing.description || '',
      imageUrl:
        updates.imageUrl !== undefined
          ? String(updates.imageUrl || '').trim()
          : existing.imageUrl || '',
      imageStoragePath:
        updates.imageStoragePath !== undefined
          ? String(updates.imageStoragePath || '').trim().slice(0, 500)
          : existing.imageStoragePath || '',
      status: nextStatus,
      createdAt: existing.createdAt || now,
      updatedAt: now,
    };

    const persisted = await persistCategoryToFirestore(updated);
    if (!persisted) {
      throw new Error('Failed to update category in Cloud Firestore.');
    }

    this.data.categories[index] = updated;

    // Keep all linked products synchronized with renamed category name & categoryId
    let linkedUpdatedCount = 0;
    for (let i = 0; i < this.data.products.length; i++) {
      const prod = this.data.products[i];
      if (!this.doesProductBelongToCategory(prod, existing)) continue;
      if (prod.category !== updated.name || prod.categoryId !== updated.id) {
        const nextProd: Product = {
          ...prod,
          category: updated.name,
          categoryId: updated.id,
          updatedAt: now,
        };
        const prodPersisted = await persistProductToFirestore(nextProd);
        if (prodPersisted) {
          this.data.products[i] = nextProd;
          linkedUpdatedCount += 1;
        }
      }
    }

    this.lastSyncAt = Date.now();
    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: updates.adminEmail || 'admin',
      action: 'CATEGORY_UPDATED',
      details: `Updated category "${existing.name}"${nameChanged ? ` -> "${updated.name}"` : ''} (Status: ${updated.status === 'hidden' ? 'Hidden' : 'Active'}${linkedUpdatedCount > 0 ? `, Synced ${linkedUpdatedCount} product(s)` : ''})`,
      targetType: 'CATEGORY',
      targetId: updated.id,
    });

    return updated;
  }

  async setCategoryVisibility(
    id: string,
    status: 'active' | 'hidden',
    adminEmail?: string
  ) {
    const index = this.data.categories.findIndex((c) => c.id === id);
    if (index === -1) return null;

    const existing = this.data.categories[index];
    const now = new Date().toISOString();
    const updated: Category = {
      ...existing,
      status: status === 'hidden' ? 'hidden' : 'active',
      createdAt: existing.createdAt || now,
      updatedAt: now,
    };

    const persisted = await persistCategoryToFirestore(updated);
    if (!persisted) {
      throw new Error('Failed to update category visibility in Cloud Firestore.');
    }

    this.data.categories[index] = updated;
    this.lastSyncAt = Date.now();
    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: adminEmail || 'admin',
      action: 'CATEGORY_VISIBILITY_CHANGED',
      details: `${updated.status === 'hidden' ? 'Hidden' : 'Shown'} category "${updated.name}" on customer store`,
      targetType: 'CATEGORY',
      targetId: updated.id,
    });

    return updated;
  }

  async deleteCategory(
    id: string,
    options?: {
      reassignmentMode?: 'reassign' | 'uncategorized';
      targetCategoryId?: string;
      adminEmail?: string;
    }
  ): Promise<{
    found: boolean;
    deletedCategory?: Category;
    reassignedCount: number;
    targetCategoryName?: string;
  }> {
    const existing = this.data.categories.find((c) => c.id === id);
    if (!existing) {
      return { found: false, reassignedCount: 0 };
    }

    const assignedProducts = this.data.products.filter((p) =>
      this.doesProductBelongToCategory(p, existing)
    );

    const now = new Date().toISOString();
    let targetCategoryName: string | undefined;

    if (assignedProducts.length > 0) {
      const mode = options?.reassignmentMode;
      if (mode === 'reassign') {
        const targetId = (options?.targetCategoryId || '').trim();
        const targetCat = this.data.categories.find(
          (c) => c.id === targetId && c.id !== id
        );
        if (!targetCat) {
          const err: any = new Error(
            'Please choose a valid destination category to reassign products before deleting.'
          );
          err.statusCode = 400;
          throw err;
        }
        targetCategoryName = targetCat.name;
        for (let i = 0; i < this.data.products.length; i++) {
          const prod = this.data.products[i];
          if (!this.doesProductBelongToCategory(prod, existing)) continue;
          const updatedProd: Product = {
            ...prod,
            category: targetCat.name,
            categoryId: targetCat.id,
            updatedAt: now,
          };
          const saved = await persistProductToFirestore(updatedProd);
          if (!saved) {
            throw new Error(
              `Failed to reassign product "${prod.name}" in Cloud Firestore.`
            );
          }
          this.data.products[i] = updatedProd;
        }
      } else if (mode === 'uncategorized') {
        targetCategoryName = 'Uncategorized';
        for (let i = 0; i < this.data.products.length; i++) {
          const prod = this.data.products[i];
          if (!this.doesProductBelongToCategory(prod, existing)) continue;
          const updatedProd: Product = {
            ...prod,
            category: 'Uncategorized',
            categoryId: '',
            updatedAt: now,
          };
          const saved = await persistProductToFirestore(updatedProd);
          if (!saved) {
            throw new Error(
              `Failed to update product "${prod.name}" to Uncategorized in Cloud Firestore.`
            );
          }
          this.data.products[i] = updatedProd;
        }
      } else {
        const err: any = new Error(
          `Category "${existing.name}" has ${assignedProducts.length} assigned product(s). Reassign them to another category or mark them as Uncategorized before deleting.`
        );
        err.statusCode = 409;
        err.assignedCount = assignedProducts.length;
        throw err;
      }
    }

    const deleted = await deleteCategoryFromFirestore(id);
    if (!deleted) {
      throw new Error('Failed to delete category from Cloud Firestore.');
    }

    this.data.categories = this.data.categories.filter((c) => c.id !== id);
    this.lastSyncAt = Date.now();
    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: options?.adminEmail || 'admin',
      action: 'CATEGORY_DELETED',
      details: `Deleted category "${existing.name}"${
        assignedProducts.length > 0
          ? ` (${assignedProducts.length} product(s) moved to "${targetCategoryName || 'Uncategorized'}")`
          : ' (0 assigned products)'
      }`,
      targetType: 'CATEGORY',
      targetId: existing.id,
    });

    return {
      found: true,
      deletedCategory: existing,
      reassignedCount: assignedProducts.length,
      targetCategoryName,
    };
  }

  // --- Products ---
  getProducts(includeInactive = false) {
    if (includeInactive) return this.data.products;
    return this.data.products.filter((p) => this.isProductVisibleToPublic(p));
  }

  getProductById(id: string) {
    const trimmed = (id || '').trim();
    if (!trimmed) return undefined;
    const byId = this.data.products.find((p) => p.id === trimmed);
    if (byId) return byId;
    const lower = trimmed.toLowerCase();
    return this.data.products.find((p) => (p.slug || '').trim().toLowerCase() === lower);
  }

  async getLiveFirestoreSkuSet(excludeProductId?: string): Promise<Set<string>> {
    const skuSet = new Set<string>();
    const [productsRes, locksRes] = await Promise.all([
      fetchProductsFromFirestore(),
      fetchSkuLocksFromFirestore(),
    ]);

    const addSku = (rawSku: string | undefined, ownerId?: string) => {
      if (excludeProductId && ownerId === excludeProductId) return;
      const clean = sanitizeSkuString(rawSku || '', false);
      if (clean) skuSet.add(clean);
    };

    if (productsRes.ok) {
      for (const p of productsRes.data) {
        addSku(p.sku, p.id);
      }
    }
    for (const p of this.data.products) {
      addSku(p.sku, p.id);
    }
    if (locksRes.ok) {
      for (const lock of locksRes.data) {
        addSku(lock.sku, lock.productId);
      }
    }

    return skuSet;
  }

  async generateUniqueSkuFromFirestore(
    name: string,
    description = '',
    excludeProductId?: string,
    extraBlockedSkus: string[] = []
  ): Promise<string> {
    const skuSet = await this.getLiveFirestoreSkuSet(excludeProductId);
    for (const extra of extraBlockedSkus) {
      const clean = sanitizeSkuString(extra, false);
      if (clean) skuSet.add(clean);
    }
    return generateUniqueProductSku(name, description, skuSet);
  }

  async validateSkuAvailability(
    rawSku: string,
    excludeProductId?: string
  ): Promise<{ valid: boolean; normalized: string; unique: boolean; error?: string }> {
    const check = validateSkuFormat(rawSku);
    if (!check.valid) {
      return { valid: false, normalized: check.normalized, unique: false, error: check.error };
    }
    const skuSet = await this.getLiveFirestoreSkuSet(excludeProductId);
    const isUnique = !skuSet.has(check.normalized);
    if (!isUnique) {
      return {
        valid: false,
        normalized: check.normalized,
        unique: false,
        error: `SKU "${check.normalized}" is already assigned to another product.`,
      };
    }
    return { valid: true, normalized: check.normalized, unique: true };
  }

  async addProduct(productData: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>) {
    const now = new Date().toISOString();
    const media = normalizeProductMedia({
      image: productData.image,
      mainImage: productData.mainImage,
      images: productData.images,
    });
    const categoryLink = this.resolveProductCategoryLink(
      productData.category,
      productData.categoryId
    );

    const newProductId = `prod-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`;
    const hasManualSku = typeof productData.sku === 'string' && productData.sku.trim().length > 0;

    let finalProduct: Product | null = null;

    const normalizedPackageQty =
      productData.packageQuantity !== undefined &&
      productData.packageQuantity !== null &&
      Number.isFinite(Number(productData.packageQuantity)) &&
      Number(productData.packageQuantity) > 0
        ? Math.round(Number(productData.packageQuantity) * 10000) / 10000
        : undefined;
    const normalizedPackageUnit =
      normalizedPackageQty &&
      typeof productData.packageUnit === 'string' &&
      productData.packageUnit.trim()
        ? productData.packageUnit.trim().slice(0, 50)
        : undefined;

    const normalizedStockQty = roundStockQty(Number(productData.stock) || 0);

    if (hasManualSku) {
      const skuCheck = await this.validateSkuAvailability(productData.sku);
      if (!skuCheck.valid) {
        const err: any = new Error(skuCheck.error || 'Invalid or duplicate SKU.');
        err.statusCode = skuCheck.unique === false && validateSkuFormat(productData.sku).valid ? 409 : 400;
        throw err;
      }

      const candidateProduct: Product = {
        id: newProductId,
        ...productData,
        stock: normalizedStockQty,
        sku: skuCheck.normalized,
        category: categoryLink.category,
        categoryId: categoryLink.categoryId,
        unit: typeof productData.unit === 'string' && productData.unit.trim() ? productData.unit.trim() : 'pc',
        packageQuantity: normalizedPackageQty,
        packageUnit: normalizedPackageUnit,
        image: media.image,
        mainImage: media.mainImage,
        images: media.images,
        videoUrl: typeof productData.videoUrl === 'string' && productData.videoUrl.trim() ? productData.videoUrl.trim() : undefined,
        createdAt: now,
        updatedAt: now,
      };

      const commitRes = await persistProductWithAtomicSkuToFirestore(candidateProduct);
      if (!commitRes.ok) {
        const err: any = new Error(commitRes.error || 'Failed to save product to Cloud Firestore.');
        if (commitRes.conflict) err.statusCode = 409;
        throw err;
      }
      finalProduct = candidateProduct;
    } else {
      const blockedSkus: string[] = [];
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const generatedSku = await this.generateUniqueSkuFromFirestore(
          productData.name || '',
          productData.description || '',
          undefined,
          blockedSkus
        );
        const candidateProduct: Product = {
          id: newProductId,
          ...productData,
          stock: normalizedStockQty,
          sku: generatedSku,
          category: categoryLink.category,
          categoryId: categoryLink.categoryId,
          unit: typeof productData.unit === 'string' && productData.unit.trim() ? productData.unit.trim() : 'pc',
          packageQuantity: normalizedPackageQty,
          packageUnit: normalizedPackageUnit,
          image: media.image,
          mainImage: media.mainImage,
          images: media.images,
          videoUrl: typeof productData.videoUrl === 'string' && productData.videoUrl.trim() ? productData.videoUrl.trim() : undefined,
          createdAt: now,
          updatedAt: now,
        };

        const commitRes = await persistProductWithAtomicSkuToFirestore(candidateProduct);
        if (commitRes.ok) {
          finalProduct = candidateProduct;
          break;
        }
        if (commitRes.conflict) {
          blockedSkus.push(generatedSku);
          continue;
        }
        throw new Error(commitRes.error || 'Failed to save product to Cloud Firestore.');
      }

      if (!finalProduct) {
        throw new Error('Unable to reserve a unique SKU in Firestore. Please try again.');
      }
    }

    this.data.products.unshift(finalProduct);
    this.lastSyncAt = Date.now();
    this.persistLocalMirror();

    if (finalProduct.stock > 0) {
      await this.recordInventoryMovement({
        productId: finalProduct.id,
        productName: finalProduct.name,
        type: 'stock_in',
        quantityChange: finalProduct.stock,
        stockBefore: 0,
        stockAfter: finalProduct.stock,
        reason: 'New product creation initial inventory',
      });
    }

    return finalProduct;
  }

  async updateProduct(id: string, updates: Partial<Product>, adminEmail?: string) {
    return this.withInventoryLock(async () => {
      const index = this.data.products.findIndex((p) => p.id === id);
      if (index === -1) return null;
      const oldProduct = this.data.products[index];

      const hasMediaUpdate =
        updates.images !== undefined ||
        updates.mainImage !== undefined ||
        updates.image !== undefined;

      const media = hasMediaUpdate
        ? normalizeProductMedia({
            image: updates.image !== undefined ? updates.image : oldProduct.image,
            mainImage: updates.mainImage !== undefined ? updates.mainImage : updates.image,
            images: updates.images !== undefined ? updates.images : oldProduct.images,
          })
        : normalizeProductMedia({
            image: oldProduct.image,
            mainImage: oldProduct.mainImage,
            images: oldProduct.images,
          });

      const nextVideoUrl =
        updates.videoUrl !== undefined
          ? typeof updates.videoUrl === 'string' && updates.videoUrl.trim()
            ? updates.videoUrl.trim()
            : undefined
          : oldProduct.videoUrl;

      const nextUnit =
        updates.unit !== undefined
          ? typeof updates.unit === 'string' && updates.unit.trim()
            ? updates.unit.trim()
            : 'pc'
          : oldProduct.unit || 'pc';

      const categoryLink =
        updates.category !== undefined || updates.categoryId !== undefined
          ? this.resolveProductCategoryLink(
              updates.category !== undefined ? updates.category : oldProduct.category,
              updates.categoryId
            )
          : this.resolveProductCategoryLink(oldProduct.category, oldProduct.categoryId);

      const oldSkuNormalized = (oldProduct.sku || '').trim().toUpperCase();
      const incomingSkuRaw = updates.sku !== undefined ? String(updates.sku) : oldProduct.sku || '';
      const incomingSkuClean = incomingSkuRaw.trim().toUpperCase();
      const skuChanged = updates.sku !== undefined && incomingSkuClean !== oldSkuNormalized;

      let finalSku = oldProduct.sku || '';
      if (skuChanged || !finalSku.trim()) {
        const skuToValidate = skuChanged ? incomingSkuRaw : '';
        if (!skuToValidate.trim()) {
          finalSku = await this.generateUniqueSkuFromFirestore(
            updates.name !== undefined ? updates.name : oldProduct.name,
            updates.description !== undefined ? updates.description : oldProduct.description,
            id
          );
        } else {
          const skuCheck = await this.validateSkuAvailability(skuToValidate, id);
          if (!skuCheck.valid) {
            const err: any = new Error(skuCheck.error || 'Invalid or duplicate SKU.');
            err.statusCode = skuCheck.unique === false && validateSkuFormat(skuToValidate).valid ? 409 : 400;
            throw err;
          }
          finalSku = skuCheck.normalized;
        }
      }

      const hasPackageQtyUpdate = 'packageQuantity' in updates;
      const nextPackageQuantity = hasPackageQtyUpdate
        ? updates.packageQuantity !== undefined &&
          updates.packageQuantity !== null &&
          Number.isFinite(Number(updates.packageQuantity)) &&
          Number(updates.packageQuantity) > 0
          ? Math.round(Number(updates.packageQuantity) * 10000) / 10000
          : undefined
        : oldProduct.packageQuantity;
      const nextPackageUnit = nextPackageQuantity
        ? updates.packageUnit !== undefined
          ? typeof updates.packageUnit === 'string' && updates.packageUnit.trim()
            ? updates.packageUnit.trim().slice(0, 50)
            : undefined
          : oldProduct.packageUnit
        : undefined;

      const nextStock =
        updates.stock !== undefined
          ? roundStockQty(Number(updates.stock) || 0)
          : roundStockQty(Number(oldProduct.stock) || 0);

      const updatedProduct: Product = {
        ...oldProduct,
        ...updates,
        stock: nextStock,
        sku: finalSku,
        category: categoryLink.category,
        categoryId: categoryLink.categoryId,
        unit: nextUnit,
        packageQuantity: nextPackageQuantity,
        packageUnit: nextPackageUnit,
        image: media.image,
        mainImage: media.mainImage,
        images: media.images,
        videoUrl: nextVideoUrl,
        updatedAt: new Date().toISOString(),
      };

      const commitRes = await persistProductWithAtomicSkuToFirestore(updatedProduct, oldProduct.sku);
      if (!commitRes.ok) {
        const err: any = new Error(commitRes.error || 'Failed to save product update to Cloud Firestore.');
        if (commitRes.conflict) err.statusCode = 409;
        throw err;
      }

      this.data.products[index] = updatedProduct;
      this.lastSyncAt = Date.now();
      this.persistLocalMirror();

      if (updates.stock !== undefined && nextStock !== oldProduct.stock) {
        const diff = Math.round((nextStock - oldProduct.stock) * 10000) / 10000;
        await this.recordInventoryMovement({
          productId: id,
          productName: updatedProduct.name,
          type: diff > 0 ? 'stock_in' : 'manual_adjustment',
          quantityChange: diff,
          stockBefore: oldProduct.stock,
          stockAfter: nextStock,
          reason: 'Manual stock adjustment from Admin Product Manager',
          adminEmail,
        });
      }

      return updatedProduct;
    });
  }

  async duplicateProduct(sourceProductId: string) {
    const source = this.data.products.find((p) => p.id === sourceProductId);
    if (!source) return null;

    const now = new Date().toISOString();
    const randomSuffix = Math.random().toString(36).substring(2, 8);
    const newId = `prod-${Date.now()}-${randomSuffix}`;
    const duplicatedName = `${(source.name || 'Product').trim()} (Copy)`;

    // Generate guaranteed-unique slug
    const existingSlugs = new Set(
      this.data.products.map((p) => (p.slug || '').trim().toLowerCase()).filter(Boolean)
    );
    const baseSlug =
      duplicatedName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'product-copy';
    let candidateSlug = baseSlug;
    let slugCounter = 2;
    while (existingSlugs.has(candidateSlug.toLowerCase())) {
      candidateSlug = `${baseSlug}-${slugCounter}`;
      slugCounter += 1;
    }

    const media = normalizeProductMedia({
      image: source.image,
      mainImage: source.mainImage,
      images: Array.isArray(source.images) ? [...source.images] : [],
    });

    const categoryLink = this.resolveProductCategoryLink(source.category, source.categoryId);

    // Never copy the original product's SKU; always generate a new unique BUB- SKU
    const blockedSkus: string[] = [];
    if (source.sku && source.sku.trim()) {
      blockedSkus.push(source.sku.trim());
    }

    let duplicatedProduct: Product | null = null;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidateSku = await this.generateUniqueSkuFromFirestore(
        source.name || 'Product',
        source.description || '',
        undefined,
        blockedSkus
      );

      const candidateProduct: Product = {
        id: newId,
        name: duplicatedName,
        slug: candidateSlug,
        image: media.image,
        mainImage: media.mainImage,
        images: media.images,
        videoUrl:
          typeof source.videoUrl === 'string' && source.videoUrl.trim()
            ? source.videoUrl.trim()
            : undefined,
        description: source.description || '',
        category: categoryLink.category,
        categoryId: categoryLink.categoryId,
        sku: candidateSku,
        price: Number(source.price) || 0,
        originalPrice:
          source.originalPrice !== undefined && source.originalPrice !== null
            ? Number(source.originalPrice)
            : undefined,
        stock: 0,
        sizeVariant: source.sizeVariant || '',
        unit: typeof source.unit === 'string' && source.unit.trim() ? source.unit.trim() : 'pc',
        packageQuantity:
          source.packageQuantity !== undefined &&
          source.packageQuantity !== null &&
          Number.isFinite(Number(source.packageQuantity)) &&
          Number(source.packageQuantity) > 0
            ? Number(source.packageQuantity)
            : undefined,
        packageUnit:
          source.packageQuantity !== undefined &&
          source.packageQuantity !== null &&
          Number(source.packageQuantity) > 0 &&
          typeof source.packageUnit === 'string' &&
          source.packageUnit.trim()
            ? source.packageUnit.trim()
            : undefined,
        status: 'inactive',
        isFeatured: Boolean(source.isFeatured),
        isBestSeller: Boolean(source.isBestSeller),
        promotionalDiscount:
          source.promotionalDiscount !== undefined && source.promotionalDiscount !== null
            ? Number(source.promotionalDiscount)
            : undefined,
        tags: Array.isArray(source.tags) ? [...source.tags] : undefined,
        createdAt: now,
        updatedAt: now,
      };

      const commitRes = await persistProductWithAtomicSkuToFirestore(candidateProduct);
      if (commitRes.ok) {
        duplicatedProduct = candidateProduct;
        break;
      }
      if (commitRes.conflict) {
        blockedSkus.push(candidateSku);
        continue;
      }
      throw new Error(commitRes.error || 'Failed to save duplicated product to Cloud Firestore.');
    }

    if (!duplicatedProduct) {
      throw new Error('Unable to reserve a unique SKU for duplicated product.');
    }

    this.data.products.unshift(duplicatedProduct);
    this.lastSyncAt = Date.now();
    this.persistLocalMirror();

    return duplicatedProduct;
  }

  async adjustProductStock(productId: string, adjustment: number, reason: string, adminEmail: string) {
    return this.withInventoryLock(async () => {
      const product = this.getProductById(productId);
      if (!product) return null;

      const cleanAdjustment = Math.round((Number(adjustment) || 0) * 10000) / 10000;
      let adjustRes: Awaited<ReturnType<typeof adjustProductStockAtomicallyInFirestore>> | null = null;

      for (let attempt = 0; attempt < 3; attempt += 1) {
        adjustRes = await adjustProductStockAtomicallyInFirestore(
          productId,
          cleanAdjustment,
          'delta',
          false,
          product
        );
        if (adjustRes.ok) break;
        if (!adjustRes.conflict) break;
      }

      if (!adjustRes || !adjustRes.ok || adjustRes.stockAfter === undefined || adjustRes.stockBefore === undefined) {
        throw new Error(adjustRes?.error || 'Failed to save inventory adjustment atomically to Cloud Firestore.');
      }

      const stockBefore = adjustRes.stockBefore;
      const stockAfter = adjustRes.stockAfter;
      product.stock = stockAfter;
      product.updatedAt = adjustRes.updatedAt || new Date().toISOString();

      this.lastSyncAt = Date.now();
      this.persistLocalMirror();

      const actualChange = Math.round((stockAfter - stockBefore) * 10000) / 10000;
      const movement = await this.recordInventoryMovement({
        productId: product.id,
        productName: product.name,
        type: actualChange >= 0 ? 'stock_in' : 'stock_out',
        quantityChange: actualChange,
        stockBefore,
        stockAfter,
        reason: reason || 'Manual adjustment from inventory manager',
        adminEmail,
      });

      await this.recordAudit({
        adminEmail,
        action: 'MANUAL_STOCK_ADJUSTMENT',
        details: `Adjusted "${product.name}" stock from ${stockBefore} to ${stockAfter} (${actualChange > 0 ? '+' : ''}${actualChange}). Reason: ${reason}`,
        targetType: 'PRODUCT',
        targetId: product.id,
      });

      return { product, movement };
    });
  }

  async deleteProduct(id: string) {
    const existing = this.data.products.find((p) => p.id === id);
    const deleted = await deleteProductFromFirestore(id, existing?.sku);
    if (!deleted) {
      throw new Error('Failed to delete product from Cloud Firestore.');
    }
    this.data.products = this.data.products.filter((p) => p.id !== id);
    this.persistLocalMirror();
    return true;
  }

  // --- Orders ---
  getOrders() {
    return this.data.orders
      .slice()
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getOrdersByCustomer(customerId: string) {
    return this.getOrders().filter((o) => o.customerId === customerId);
  }

  getOrderById(id: string) {
    return this.data.orders.find((o) => o.id === id);
  }

  async createOrder(
    orderData: Omit<Order, 'id' | 'orderNumber' | 'createdAt' | 'updatedAt' | 'statusHistory'>
  ) {
    return this.withInventoryLock(async () => {
      const now = new Date().toISOString();
      const orderNum = `ORD-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
      const orderId = `ord-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`;

      const normalizedAttachments: OrderPaymentAttachment[] = Array.isArray(orderData.paymentAttachments)
        ? orderData.paymentAttachments
            .filter((att) => att && (att.url || att.downloadUrl || att.mediaId))
            .map((att) => {
              const mediaId = att.mediaId || this.extractMediaIdFromUrl(att.url);
              if (mediaId && att.storageProvider !== 'firebase_storage') {
                const protectedUrl = `/api/orders/${encodeURIComponent(orderId)}/attachments/${encodeURIComponent(mediaId)}`;
                return {
                  ...att,
                  id: att.id || mediaId,
                  mediaId,
                  orderId,
                  url: protectedUrl,
                  downloadUrl: `${protectedUrl}?download=1`,
                  storagePath: att.storagePath || `firestore://media/${mediaId}`,
                  storageProvider: 'firestore_media' as const,
                };
              }
              return {
                ...att,
                orderId,
              };
            })
        : [];

      const fallbackProofUrl =
        orderData.paymentProofUrl ||
        normalizedAttachments[0]?.url ||
        normalizedAttachments[0]?.downloadUrl ||
        undefined;

      const customerAccount = this.getUserById(orderData.customerId);
      const matchedMethod = findMatchingPaymentMethod(this.data.settings, {
        paymentMethodId: orderData.paymentMethodId,
        paymentMethod: orderData.paymentMethod,
      });

      if (matchedMethod) {
        if (!matchedMethod.active) {
          throw new Error(`Payment method "${matchedMethod.name}" is currently inactive.`);
        }
        if (customerAccount && !isPaymentMethodAllowedForCustomer(matchedMethod, customerAccount)) {
          throw new Error(
            `Payment method "${matchedMethod.name}" is not enabled for your account. Please select another payment method.`
          );
        }
      } else if (String(orderData.paymentMethod || '').toLowerCase().trim() === 'cod') {
        if (!customerAccount || customerAccount.codEnabled !== true) {
          throw new Error('Cash on Delivery is not enabled for your account.');
        }
      }

      const proofIsRequired = matchedMethod
        ? Boolean(matchedMethod.requiresProof)
        : String(orderData.paymentMethod || 'cod').toLowerCase().trim() !== 'cod';

      if (proofIsRequired) {
        const hasInvalidTempUrl =
          fallbackProofUrl &&
          (/^(blob|data|file):/i.test(fallbackProofUrl) ||
            /^http:\/\/localhost/i.test(fallbackProofUrl));
        if (hasInvalidTempUrl || (normalizedAttachments.length === 0 && !fallbackProofUrl)) {
          throw new Error(
            'Payment proof is required. Please upload a payment screenshot or take a photo of your payment confirmation before placing your order.'
          );
        }
      }

      const displayMethodName =
        orderData.paymentMethodName ||
        matchedMethod?.name ||
        String(orderData.paymentMethod || 'Payment').toUpperCase();

      const newOrder: Order = {
        id: orderId,
        orderNumber: orderNum,
        ...orderData,
        paymentMethod: (matchedMethod?.type || orderData.paymentMethod) as Order['paymentMethod'],
        paymentMethodId: matchedMethod?.id || orderData.paymentMethodId,
        paymentMethodName: displayMethodName,
        paymentMethodType: matchedMethod?.type || orderData.paymentMethodType,
        paymentProofUrl: proofIsRequired || normalizedAttachments.length > 0 ? fallbackProofUrl : undefined,
        paymentAttachments: proofIsRequired || normalizedAttachments.length > 0 ? normalizedAttachments : [],
        statusHistory: [
          {
            status: orderData.orderStatus || 'Pending',
            timestamp: now,
            note: `Order placed via ${displayMethodName}`,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };

      // Aggregate quantities per productId so duplicate lines are summed cleanly
      const qtyByProduct = new Map<string, number>();
      for (const item of newOrder.items) {
        const cleanLineQty = roundStockQty(Number(item.quantity) || 0);
        if (cleanLineQty <= 0) {
          const err: any = new Error(`Invalid quantity specified for "${item.productName || item.productId}".`);
          err.statusCode = 400;
          throw err;
        }
        const prev = qtyByProduct.get(item.productId) || 0;
        qtyByProduct.set(item.productId, roundStockQty(prev + cleanLineQty));
      }

      const aggregatedDeductions = Array.from(qtyByProduct.entries()).map(([productId, quantity]) => ({
        productId,
        quantity,
      }));

      // Atomically verify live Firestore stock, deduct inventory, and create order in one Firestore :commit
      let commitRes: Awaited<ReturnType<typeof commitOrderAndDeductStockAtomically>> | null = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        commitRes = await commitOrderAndDeductStockAtomically(newOrder, aggregatedDeductions);
        if (commitRes.ok) break;
        if (commitRes.insufficientStock) {
          if (commitRes.productId && typeof commitRes.availableStock === 'number') {
            const localProd = this.getProductById(commitRes.productId);
            if (localProd) {
              localProd.stock = commitRes.availableStock;
              this.persistLocalMirror();
            }
          }
          const showAvailability = this.data.settings.showProductAvailability !== false;
          const isZeroStock = typeof commitRes.availableStock === 'number' && commitRes.availableStock <= 0;
          const errorMessage =
            showAvailability || isZeroStock
              ? commitRes.error || 'Insufficient stock for one or more items.'
              : 'Insufficient stock for one or more items in your order. Please reduce your quantity and try again.';
          const err: any = new Error(errorMessage);
          err.statusCode = 409;
          throw err;
        }
        if (!commitRes.conflict) break;
      }

      if (!commitRes || !commitRes.ok) {
        const err: any = new Error(
          commitRes?.error || 'Failed to save order atomically to Cloud Firestore. Please try again.'
        );
        err.statusCode = commitRes?.conflict ? 409 : 500;
        throw err;
      }

      // Sync in-memory products and record inventory audit movements
      for (const deducted of commitRes.updatedProducts || []) {
        const product = this.getProductById(deducted.productId);
        if (product) {
          product.stock = deducted.stockAfter;
          product.updatedAt = now;
        }
        await this.recordInventoryMovement({
          productId: deducted.productId,
          productName: deducted.productName,
          type: 'order_deduction',
          quantityChange: -deducted.quantityDeducted,
          stockBefore: deducted.stockBefore,
          stockAfter: deducted.stockAfter,
          reason: `Order ${orderNum} confirmed`,
          orderNumber: orderNum,
        });
      }

      // Link each uploaded Firestore media document directly to its orderId & customerId
      for (const att of normalizedAttachments) {
        if (att.mediaId && att.storageProvider !== 'firebase_storage') {
          await updateMediaMetadataInFirestore(att.mediaId, {
            orderId: newOrder.id,
            uploaderId: newOrder.customerId,
            storagePath: att.storagePath || `firestore://media/${att.mediaId}`,
          }).catch(() => {});
        }
      }

      // Increment discount code usage and persist to Cloud Firestore
      if (newOrder.discountCode) {
        const code = this.data.discountCodes.find(
          (c) => c.code.toUpperCase() === newOrder.discountCode?.toUpperCase()
        );
        if (code) {
          code.usedCount += 1;
          await persistDiscountToFirestore(code);
        }
      }

      this.data.orders.unshift(newOrder);
      this.lastSyncAt = Date.now();
      this.persistLocalMirror();

    // Send & persist order confirmation email
    const itemRows = newOrder.items
      .map((it) => {
        const displayTitle = formatProductDisplayName(it.productName, it.packageQuantity, it.packageUnit);
        const qtyLabel = formatQuantity(it.quantity, it.unit);
        return `<tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${displayTitle} (${qtyLabel})</td><td style="padding: 8px; text-align: right; border-bottom: 1px solid #e2e8f0;">₱${(it.total || it.price * it.quantity || 0).toLocaleString()}</td></tr>`;
      })
      .join('');

    await this.recordEmail({
      to: newOrder.customerEmail,
      recipientName: newOrder.customerName,
      subject: `Order Confirmation #${orderNum} - ${this.data.settings.businessName}`,
      type: 'order_confirmation',
      orderNumber: orderNum,
      bodyHtml: `
        <p>Dear ${newOrder.customerName},</p>
        <p>Thank you for purchasing from <strong>${this.data.settings.businessName}</strong>! Your order <strong>#${orderNum}</strong> has been received and is being processed.</p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
          <thead>
            <tr style="background-color: #f8fafc;">
              <th style="padding: 8px; text-align: left;">Item</th>
              <th style="padding: 8px; text-align: right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRows}
            <tr><td style="padding: 8px; font-weight: bold;">Subtotal:</td><td style="padding: 8px; text-align: right;">₱${(newOrder.subtotal || 0).toLocaleString()}</td></tr>
            ${(newOrder.discountAmount || 0) > 0 ? `<tr><td style="padding: 8px; color: #16a34a;">Discount:</td><td style="padding: 8px; text-align: right; color: #16a34a;">-₱${(newOrder.discountAmount || 0).toLocaleString()}</td></tr>` : ''}
            <tr><td style="padding: 8px;">Delivery Fee:</td><td style="padding: 8px; text-align: right;">₱${(newOrder.deliveryFee || 0).toLocaleString()}</td></tr>
            <tr style="border-top: 2px solid #0f172a;"><td style="padding: 8px; font-weight: bold; font-size: 16px;">Total Payable:</td><td style="padding: 8px; text-align: right; font-weight: bold; font-size: 16px;">₱${(newOrder.totalAmount || 0).toLocaleString()}</td></tr>
          </tbody>
        </table>
        <p><strong>Delivery Address:</strong><br/>${newOrder.deliveryAddress}, ${newOrder.city}, ${newOrder.province} ${newOrder.postalCode}</p>
        <p><strong>Payment Method:</strong> ${newOrder.paymentMethod.toUpperCase()}</p>
      `,
    });

    return newOrder;
    });
  }

  async updateOrderStatus(
    orderId: string,
    newStatus: Order['orderStatus'],
    note?: string,
    adminEmail?: string,
    trackingNumber?: string,
    trackingCarrier?: string
  ) {
    return this.withInventoryLock(async () => {
      const order = this.getOrderById(orderId);
      if (!order) return null;

    const previousStatus = order.orderStatus;
    order.orderStatus = newStatus;
    if (trackingNumber) {
      const cleanW = trackingNumber.trim().replace(/\s+/g, '');
      order.trackingNumber = cleanW;
      order.waybillNumber = cleanW;

      const prefix = cleanW.substring(0, 2).toUpperCase();
      if (prefix === 'JT') {
        order.courierName = 'J&T Express';
        order.trackingCarrier = 'J&T Express';
        order.courierTrackingUrl = 'https://www.jtexpress.ph/track-and-trace';
      } else if (prefix === 'PH') {
        order.courierName = 'Shopee Express (SPX)';
        order.trackingCarrier = 'Shopee Express (SPX)';
        order.courierTrackingUrl = 'https://spx.ph/en';
      } else if (trackingCarrier) {
        order.trackingCarrier = trackingCarrier;
        order.courierName = trackingCarrier;
      }

      if (!order.trackingHistory || order.trackingHistory.length === 0) {
        order.trackingHistory = [
          {
            status: 'Order Received',
            timestamp: new Date().toISOString(),
            location: 'Merchant Warehouse Dispatch',
            description: `Waybill ${cleanW} generated and assigned to courier.`,
          },
        ];
        order.latestTrackingStatus = 'Order Received';
        order.lastTrackingUpdate = new Date().toISOString();
      }
    } else if (trackingCarrier) {
      order.trackingCarrier = trackingCarrier;
      order.courierName = trackingCarrier;
    }
    order.updatedAt = new Date().toISOString();

    order.statusHistory.push({
      status: newStatus,
      timestamp: new Date().toISOString(),
      note: note || `Status updated to ${newStatus}`,
      updatedBy: adminEmail || 'Admin',
    });

    const persisted = await persistOrderToFirestore(order);
    if (!persisted) {
      throw new Error('Failed to save order status update to Cloud Firestore.');
    }

    // If order was cancelled, atomically restore inventory in Cloud Firestore too
    if (newStatus === 'Cancelled' && previousStatus !== 'Cancelled') {
      const restoreByProduct = new Map<string, number>();
      for (const item of order.items) {
        const qty = roundStockQty(Number(item.quantity) || 0);
        if (qty > 0) {
          restoreByProduct.set(
            item.productId,
            roundStockQty((restoreByProduct.get(item.productId) || 0) + qty)
          );
        }
      }

      for (const [productId, restoreQty] of restoreByProduct.entries()) {
        const product = this.getProductById(productId);
        let restoreRes: Awaited<ReturnType<typeof adjustProductStockAtomicallyInFirestore>> | null = null;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          restoreRes = await adjustProductStockAtomicallyInFirestore(
            productId,
            restoreQty,
            'delta',
            false,
            product
          );
          if (restoreRes.ok || !restoreRes.conflict) break;
        }

        if (restoreRes?.ok && restoreRes.stockAfter !== undefined && restoreRes.stockBefore !== undefined) {
          if (product) {
            product.stock = restoreRes.stockAfter;
            product.updatedAt = restoreRes.updatedAt || new Date().toISOString();
          }
          await this.recordInventoryMovement({
            productId,
            productName:
              product?.name || order.items.find((i) => i.productId === productId)?.productName || productId,
            type: 'order_cancellation_restore',
            quantityChange: restoreQty,
            stockBefore: restoreRes.stockBefore,
            stockAfter: restoreRes.stockAfter,
            reason: `Order ${order.orderNumber} cancelled`,
            orderNumber: order.orderNumber,
            adminEmail,
          });
        }
      }
    }

    this.lastSyncAt = Date.now();
    this.persistLocalMirror();

    let emailSubject = `Order #${order.orderNumber} Update: ${newStatus}`;
    let emailType: TransactionalEmail['type'] = 'order_processing';

    if (newStatus === 'Shipped') {
      emailType = 'shipped';
      emailSubject = `Your BubblesClean Order #${order.orderNumber} has been shipped!`;
    } else if (newStatus === 'Delivered') {
      emailType = 'delivered';
      emailSubject = `Your BubblesClean Order #${order.orderNumber} has been delivered!`;
    } else if (newStatus === 'Cancelled') {
      emailType = 'cancelled';
      emailSubject = `Notice: Order #${order.orderNumber} has been cancelled`;
    }

    await this.recordEmail({
      to: order.customerEmail,
      recipientName: order.customerName,
      subject: emailSubject,
      type: emailType,
      orderNumber: order.orderNumber,
      bodyHtml: `
        <p>Dear ${order.customerName},</p>
        <p>Your order <strong>#${order.orderNumber}</strong> status is now: <strong>${newStatus}</strong>.</p>
        ${trackingNumber ? `<p><strong>Courier:</strong> ${order.trackingCarrier || 'Standard Delivery'}<br/><strong>Tracking Number:</strong> <span style="font-family: monospace; font-size: 15px; font-weight: bold; background: #f1f5f9; padding: 2px 6px;">${trackingNumber}</span></p>` : ''}
        ${note ? `<p><em>Note from store: ${note}</em></p>` : ''}
        <p>You can track your real-time shipment updates directly from your customer account portal.</p>
      `,
    });

    return order;
    });
  }

  async updateOrderPayment(
    orderId: string,
    paymentStatus: 'pending' | 'verified' | 'failed',
    proofUrl?: string,
    _adminEmail?: string
  ) {
    const order = this.getOrderById(orderId);
    if (!order) return null;
    order.paymentStatus = paymentStatus;
    if (proofUrl) order.paymentProofUrl = proofUrl;
    order.updatedAt = new Date().toISOString();

    const persisted = await persistOrderToFirestore(order);
    if (!persisted) {
      throw new Error('Failed to save payment update to Cloud Firestore.');
    }

    this.persistLocalMirror();

    if (paymentStatus === 'verified') {
      await this.recordEmail({
        to: order.customerEmail,
        recipientName: order.customerName,
        subject: `Payment Verified for Order #${order.orderNumber}`,
        type: 'payment_verified',
        orderNumber: order.orderNumber,
        bodyHtml: `<p>Hi ${order.customerName},</p><p>We have successfully verified your payment for order <strong>#${order.orderNumber}</strong>. We will now prepare your package for shipment.</p>`,
      });
    }

    return order;
  }

  getOrderByWaybill(waybillNumber: string) {
    if (!waybillNumber) return null;
    const clean = waybillNumber.trim().replace(/\s+/g, '').toUpperCase();
    return this.data.orders.find((o) => {
      const w1 = (o.waybillNumber || '').trim().replace(/\s+/g, '').toUpperCase();
      const w2 = (o.trackingNumber || '').trim().replace(/\s+/g, '').toUpperCase();
      return w1 === clean || w2 === clean;
    });
  }

  async updateOrderWaybill(
    orderId: string,
    waybillNumber: string,
    courierName: string,
    courierTrackingUrl: string,
    latestTrackingStatus?: string,
    trackingHistory?: any[]
  ) {
    const order = this.getOrderById(orderId);
    if (!order) return null;
    const cleanWaybill = waybillNumber.trim().replace(/\s+/g, '');
    order.waybillNumber = cleanWaybill;
    order.trackingNumber = cleanWaybill;
    order.courierName = courierName;
    order.trackingCarrier = courierName;
    order.courierTrackingUrl = courierTrackingUrl;
    if (latestTrackingStatus) {
      order.latestTrackingStatus = latestTrackingStatus;
    }
    order.lastTrackingUpdate = new Date().toISOString();
    if (trackingHistory && trackingHistory.length) {
      order.trackingHistory = trackingHistory;
    }
    order.updatedAt = new Date().toISOString();

    const persisted = await persistOrderToFirestore(order);
    if (!persisted) {
      throw new Error('Failed to save waybill update to Cloud Firestore.');
    }

    this.persistLocalMirror();
    return order;
  }

  async deleteOrder(orderId: string, requesterAdminId: string, requesterEmail: string) {
    if (!this.isSuperAdmin(requesterAdminId, requesterEmail)) {
      throw new Error('Access denied. Only Super Administrators are authorized to delete customer orders.');
    }

    const orderIndex = this.data.orders.findIndex(
      (o) => o.id === orderId || o.orderNumber === orderId
    );

    if (orderIndex === -1) {
      await deleteOrderFromFirestore(orderId);
      return { success: true, message: 'Order record removed from database.' };
    }

    const order = this.data.orders[orderIndex];
    const orderNumber = order.orderNumber || order.id;
    const customerInfo = `${order.customerName} (${order.customerEmail})`;

    const deleted = await deleteOrderFromFirestore(order.id);
    if (!deleted) {
      throw new Error('Failed to delete order from Cloud Firestore.');
    }

    this.data.orders.splice(orderIndex, 1);
    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail: requesterEmail || 'super_admin',
      action: 'DELETE_ORDER',
      details: `Super Administrator permanently deleted customer order #${orderNumber} for ${customerInfo} (Total: ₱${order.totalAmount})`,
      targetType: 'ORDER',
      targetId: order.id,
    });

    return {
      success: true,
      message: `Order #${orderNumber} for ${order.customerName} was permanently deleted.`,
    };
  }

  // --- Inventory Movements ---
  getInventoryMovements() {
    return this.data.inventoryMovements
      .slice()
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  async recordInventoryMovement(movement: Omit<InventoryMovement, 'id' | 'timestamp'>) {
    const record: InventoryMovement = {
      id: `inv-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...movement,
    };
    this.data.inventoryMovements.unshift(record);
    this.persistLocalMirror();
    await persistInventoryMovementToFirestore(record);
    return record;
  }

  // --- Discounts ---
  getDiscounts() {
    return this.data.discountCodes;
  }

  async createDiscount(discountData: Omit<DiscountCode, 'id' | 'usedCount'>) {
    const newDiscount: DiscountCode = {
      id: `disc-${Date.now()}`,
      usedCount: 0,
      ...discountData,
      code: discountData.code.trim().toUpperCase(),
    };

    const persisted = await persistDiscountToFirestore(newDiscount);
    if (!persisted) {
      throw new Error('Failed to save promo code to Cloud Firestore.');
    }

    this.data.discountCodes.push(newDiscount);
    this.persistLocalMirror();
    return newDiscount;
  }

  async deleteDiscount(id: string) {
    const deleted = await deleteDiscountFromFirestore(id);
    if (!deleted) {
      throw new Error('Failed to delete promo code from Cloud Firestore.');
    }
    this.data.discountCodes = this.data.discountCodes.filter((d) => d.id !== id);
    this.persistLocalMirror();
    return true;
  }

  validateDiscount(codeStr: string, orderSubtotal: number) {
    const cleanCode = codeStr.trim().toUpperCase();
    const discount = this.data.discountCodes.find((d) => d.code === cleanCode && d.active);

    if (!discount) {
      return { valid: false, message: 'Invalid or inactive promo code.' };
    }

    const now = new Date();
    if (discount.validFrom && new Date(discount.validFrom) > now) {
      return { valid: false, message: 'This promo code is not active yet.' };
    }

    if (discount.validUntil && new Date(discount.validUntil) < now) {
      return { valid: false, message: 'This promo code has expired.' };
    }

    if (discount.maxUses && discount.usedCount >= discount.maxUses) {
      return { valid: false, message: 'Promo code usage limit reached.' };
    }

    if (orderSubtotal < discount.minOrder) {
      return {
        valid: false,
        message: `Minimum order amount for this code is ${this.data.settings.currency}${discount.minOrder.toLocaleString()}.`,
      };
    }

    let calculatedDeduction = 0;
    if (discount.type === 'percentage') {
      calculatedDeduction = (orderSubtotal * discount.value) / 100;
    } else if (discount.type === 'fixed') {
      calculatedDeduction = Math.min(orderSubtotal, discount.value);
    } else if (discount.type === 'free_shipping') {
      calculatedDeduction = this.data.settings.deliveryFee;
    }

    return {
      valid: true,
      discount,
      deduction: calculatedDeduction,
      message: `Discount code ${discount.code} applied successfully!`,
    };
  }

  // --- Website Settings ---
  getSettings() {
    return this.data.settings;
  }

  async updateSettings(updates: Partial<WebsiteSettings>) {
    const updated: WebsiteSettings = mergeStoreSettings(updates, this.data.settings);
    const persisted = await persistStoreSettingsToFirestore(updated);
    if (!persisted) {
      throw new Error('Failed to save store settings to Cloud Firestore.');
    }
    this.data.settings = updated;
    this.persistLocalMirror();
    return updated;
  }

  // --- Audit Logs ---
  getAuditLogs() {
    return this.data.auditLogs
      .slice()
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  async recordAudit(log: Omit<AuditLog, 'id' | 'timestamp'>) {
    const entry: AuditLog = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...log,
    };
    this.data.auditLogs.unshift(entry);
    if (this.data.auditLogs.length > 500) {
      this.data.auditLogs = this.data.auditLogs.slice(0, 500);
    }
    this.persistLocalMirror();
    await persistAuditLogToFirestore(entry);
    return entry;
  }

  // --- Transactional Emails ---
  getEmails(customerEmail?: string) {
    const list = this.data.emails
      .slice()
      .sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime());
    if (customerEmail) {
      return list.filter((e) => e.to.toLowerCase() === customerEmail.toLowerCase());
    }
    return list;
  }

  async recordEmail(emailData: Omit<TransactionalEmail, 'id' | 'sentAt'>) {
    const entry: TransactionalEmail = {
      id: `em-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      sentAt: new Date().toISOString(),
      ...emailData,
    };
    this.data.emails.unshift(entry);
    if (this.data.emails.length > 200) {
      this.data.emails = this.data.emails.slice(0, 200);
    }
    this.persistLocalMirror();
    await persistEmailToFirestore(entry);
    return entry;
  }

  // --- Analytics & Reports ---
  getAnalytics() {
    const orders = this.data.orders;
    const completedOrders = orders.filter((o) => o.orderStatus === 'Delivered');
    const validOrders = orders.filter((o) => o.orderStatus !== 'Cancelled');

    const totalSales = validOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const totalOrders = orders.length;
    const pendingOrders = orders.filter((o) => o.orderStatus === 'Pending').length;
    const processingOrders = orders.filter((o) =>
      ['Confirmed', 'Processing', 'Ready for Shipment', 'Shipped', 'Out for Delivery'].includes(o.orderStatus)
    ).length;
    const deliveredOrders = completedOrders.length;
    const cancelledOrders = orders.filter((o) => o.orderStatus === 'Cancelled').length;

    const customers = this.data.users.filter((u) => u.role === 'customer');
    const activeProducts = this.data.products.filter((p) => p.status === 'active');
    const lowStockProducts = this.data.products.filter((p) => p.stock > 0 && p.stock <= 10);
    const outOfStockProducts = this.data.products.filter((p) => p.stock === 0);

    const salesByDay: Record<string, { date: string; amount: number; count: number }> = {};
    const last7Days = Array.from({ length: 7 }).map((_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      return d.toISOString().split('T')[0];
    });

    for (const d of last7Days) {
      salesByDay[d] = { date: d, amount: 0, count: 0 };
    }

    for (const order of validOrders) {
      const orderDate = order.createdAt.split('T')[0];
      if (salesByDay[orderDate]) {
        salesByDay[orderDate].amount += order.totalAmount;
        salesByDay[orderDate].count += 1;
      }
    }

    return {
      totalSales,
      totalOrders,
      pendingOrders,
      processingOrders,
      deliveredOrders,
      cancelledOrders,
      totalCustomers: customers.length,
      totalActiveProducts: activeProducts.length,
      lowStockCount: lowStockProducts.length,
      outOfStockCount: outOfStockProducts.length,
      recentDailySales: Object.values(salesByDay),
    };
  }

  // --- Home Screen Slideshow ---
  getSlideshow(): SlideshowSettings {
    if (!this.data.slideshow || !Array.isArray(this.data.slideshow.photos)) {
      return { ...DEFAULT_SLIDESHOW, photos: [] };
    }
    return this.data.slideshow;
  }

  async updateSlideshow(updates: Partial<SlideshowSettings>, adminEmail: string): Promise<SlideshowSettings> {
    const current = this.getSlideshow();
    const updated: SlideshowSettings = {
      ...current,
      ...updates,
      photos: Array.isArray(updates.photos) ? updates.photos : current.photos,
      intervalSeconds:
        typeof updates.intervalSeconds === 'number' && updates.intervalSeconds >= 2
          ? updates.intervalSeconds
          : current.intervalSeconds || 5,
      enabled: typeof updates.enabled === 'boolean' ? updates.enabled : current.enabled,
      updatedAt: new Date().toISOString(),
      updatedBy: adminEmail,
    };

    const persisted = await persistSlideshowToFirestore(updated);
    if (!persisted) {
      throw new Error('Failed to save slideshow settings to Cloud Firestore.');
    }

    this.data.slideshow = updated;
    this.persistLocalMirror();

    await this.recordAudit({
      adminEmail,
      action: 'SLIDESHOW_UPDATED',
      details: `Updated home screen photo slideshow (${updated.photos.length} photos, ${updated.intervalSeconds}s interval)`,
      targetType: 'SYSTEM',
      targetId: 'settings/slideshow',
    });

    return updated;
  }
}

export const db = new Database();
