import firebaseConfig from '../../firebase-applet-config.json';
import {
  User,
  AdministratorRecord,
  Order,
  Product,
  Category,
  DiscountCode,
  InventoryMovement,
  WebsiteSettings,
  AuditLog,
  TransactionalEmail,
  SlideshowSettings,
  SlideshowPhoto,
  PaymentRecord,
} from '../types/index.ts';
import { normalizeProductMedia } from '../utils/productMedia.ts';
import { mergeStoreSettings } from '../utils/storeSettings.ts';

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;
const API_KEY = firebaseConfig.apiKey;
const BASE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents`;

export interface FirestoreFetchResult<T> {
  ok: boolean;
  data: T;
  error?: string;
}

export interface BootstrapState {
  initialized: boolean;
  migratedAt?: string;
  version?: number;
  projectId?: string;
  databaseId?: string;
}

export interface MediaAssetRecord {
  id: string;
  dataUrl: string;
  mimeType: string;
  fileName?: string;
  folder?: string;
  uploadedBy?: string;
  uploaderId?: string;
  orderId?: string;
  storagePath?: string;
  sizeBytes?: number;
  createdAt: string;
}

/**
 * Helper to convert Firestore REST document fields to a plain JS object
 */
function parseFirestoreFields(fields: Record<string, any>): Record<string, any> {
  const result: Record<string, any> = {};
  if (!fields) return result;

  for (const [key, valueObj] of Object.entries(fields)) {
    if ('stringValue' in valueObj) {
      result[key] = valueObj.stringValue;
    } else if ('integerValue' in valueObj) {
      result[key] = parseInt(valueObj.integerValue, 10);
    } else if ('doubleValue' in valueObj) {
      result[key] = parseFloat(valueObj.doubleValue);
    } else if ('booleanValue' in valueObj) {
      result[key] = valueObj.booleanValue;
    } else if ('mapValue' in valueObj) {
      result[key] = parseFirestoreFields(valueObj.mapValue.fields || {});
    } else if ('arrayValue' in valueObj) {
      const values = valueObj.arrayValue.values || [];
      result[key] = values.map((item: any) => {
        if ('stringValue' in item) return item.stringValue;
        if ('integerValue' in item) return parseInt(item.integerValue, 10);
        if ('doubleValue' in item) return parseFloat(item.doubleValue);
        if ('booleanValue' in item) return item.booleanValue;
        if ('mapValue' in item) return parseFirestoreFields(item.mapValue.fields || {});
        return null;
      });
    } else if ('nullValue' in valueObj) {
      result[key] = null;
    }
  }

  return result;
}

/**
 * Helper to convert a plain JS object to Firestore REST fields (omits undefined keys cleanly)
 */
function toFirestoreValue(val: any): Record<string, any> {
  if (val === undefined || val === null) {
    return { nullValue: null };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { integerValue: '0' };
    return Number.isInteger(val) ? { integerValue: val.toString() } : { doubleValue: val };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((item) => item !== undefined).map((item) => toFirestoreValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    return { mapValue: { fields: toFirestoreFields(val) } };
  }
  return { stringValue: String(val) };
}

function toFirestoreFields(obj: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) continue;
    fields[key] = toFirestoreValue(val);
  }
  return fields;
}

/**
 * Generic collection fetch via Firestore REST :runQuery API
 * (Note: GET /documents/{collectionId} is the IAM-only listDocuments RPC, whereas
 * POST /documents:runQuery evaluates Firestore Security Rules cleanly.)
 */
async function listCollectionDocuments(
  collectionId: string
): Promise<FirestoreFetchResult<{ id: string; data: Record<string, any> }[]>> {
  try {
    const url = `${BASE_URL}:runQuery?key=${API_KEY}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
        },
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => res.statusText);
      console.error(`[Firestore] Failed to query "${collectionId}" (HTTP ${res.status}):`, errBody.slice(0, 300));
      return { ok: false, data: [], error: `HTTP ${res.status}: ${errBody}` };
    }

    const json: any = await res.json();
    if (!Array.isArray(json)) {
      return { ok: true, data: [] };
    }

    const docs: { id: string; data: Record<string, any> }[] = [];
    for (const item of json) {
      if (item?.document?.fields) {
        const id = (item.document.name || '').split('/').pop() || '';
        docs.push({ id, data: parseFirestoreFields(item.document.fields) });
      }
    }

    return { ok: true, data: docs };
  } catch (err: any) {
    console.error(`[Firestore] Network error querying "${collectionId}":`, err?.message || err);
    return { ok: false, data: [], error: err?.message || 'Network error' };
  }
}

export interface FirestoreDocWithMetaResult {
  ok: boolean;
  exists: boolean;
  data: Record<string, any> | null;
  updateTime?: string;
  error?: string;
}

export function roundStockQty(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.round(val * 10000) / 10000);
}

/**
 * Single-document fetch with Firestore updateTime metadata for atomic optimistic concurrency (:commit)
 */
async function getDocumentWithMetaByPath(docPath: string): Promise<FirestoreDocWithMetaResult> {
  try {
    const url = `${BASE_URL}/${docPath}?key=${API_KEY}`;
    const res = await fetch(url, { method: 'GET' });
    if (res.status === 404) {
      return { ok: true, exists: false, data: null };
    }
    if (!res.ok) {
      const errBody = await res.text().catch(() => res.statusText);
      console.error(`[Firestore] Failed to get "${docPath}" (HTTP ${res.status}):`, errBody.slice(0, 300));
      return { ok: false, exists: false, data: null, error: `HTTP ${res.status}: ${errBody}` };
    }
    const json = await res.json();
    if (!json || !json.fields) {
      return { ok: true, exists: false, data: null };
    }
    return {
      ok: true,
      exists: true,
      data: parseFirestoreFields(json.fields),
      updateTime: typeof json.updateTime === 'string' ? json.updateTime : undefined,
    };
  } catch (err: any) {
    console.error(`[Firestore] Network error getting "${docPath}":`, err?.message || err);
    return { ok: false, exists: false, data: null, error: err?.message || 'Network error' };
  }
}

/**
 * Generic single-document fetch via Firestore REST API
 */
async function getDocumentByPath(docPath: string): Promise<FirestoreFetchResult<Record<string, any> | null>> {
  const res = await getDocumentWithMetaByPath(docPath);
  return { ok: res.ok, data: res.data, error: res.error };
}

/**
 * Generic single-document upsert (PATCH) via Firestore REST API
 */
async function patchDocumentByPath(docPath: string, payloadObj: Record<string, any>): Promise<boolean> {
  try {
    const url = `${BASE_URL}/${docPath}?key=${API_KEY}`;
    const res = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: toFirestoreFields(payloadObj) }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => res.statusText);
      console.error(`[Firestore] Failed to write "${docPath}" (HTTP ${res.status}):`, errBody.slice(0, 400));
      return false;
    }
    return true;
  } catch (err: any) {
    console.error(`[Firestore] Network error writing "${docPath}":`, err?.message || err);
    return false;
  }
}

/**
 * Generic single-document delete via Firestore REST API
 */
async function deleteDocumentByPath(docPath: string): Promise<boolean> {
  try {
    const url = `${BASE_URL}/${docPath}?key=${API_KEY}`;
    const res = await fetch(url, { method: 'DELETE' });
    if (res.status === 404) return true;
    if (!res.ok) {
      const errBody = await res.text().catch(() => res.statusText);
      console.error(`[Firestore] Failed to delete "${docPath}" (HTTP ${res.status}):`, errBody.slice(0, 300));
      return false;
    }
    return true;
  } catch (err: any) {
    console.error(`[Firestore] Network error deleting "${docPath}":`, err?.message || err);
    return false;
  }
}

// ============================================================================
// 1. BOOTSTRAP / INITIALIZATION MARKER (Prevents Auto-Reset on Republish!)
// ============================================================================
export async function fetchBootstrapStateFromFirestore(): Promise<FirestoreFetchResult<BootstrapState | null>> {
  const res = await getDocumentByPath('settings/bootstrap');
  if (!res.ok) return { ok: false, data: null, error: res.error };
  if (!res.data) return { ok: true, data: null };
  return {
    ok: true,
    data: {
      initialized: Boolean(res.data.initialized),
      migratedAt: res.data.migratedAt,
      version: Number(res.data.version) || 1,
      projectId: res.data.projectId,
      databaseId: res.data.databaseId,
    },
  };
}

export async function markBootstrapInitializedInFirestore(): Promise<boolean> {
  return patchDocumentByPath('settings/bootstrap', {
    id: 'bootstrap',
    initialized: true,
    version: 1,
    projectId: FIREBASE_PROJECT_ID,
    databaseId: FIRESTORE_DATABASE_ID,
    migratedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

// ============================================================================
// 2. PRODUCTS
// ============================================================================
export async function fetchProductsFromFirestore(): Promise<FirestoreFetchResult<Product[]>> {
  const res = await listCollectionDocuments('products');
  if (!res.ok) return { ok: false, data: [], error: res.error };

  const products: Product[] = res.data.map(({ id, data }) => {
    const media = normalizeProductMedia({
      image: typeof data.image === 'string' ? data.image : '',
      mainImage: typeof data.mainImage === 'string' ? data.mainImage : '',
      images: Array.isArray(data.images) ? data.images : [],
    });

    return {
      id: data.id || id,
      name: data.name || '',
      slug: data.slug || id,
      image: media.image,
      mainImage: media.mainImage,
      images: media.images,
      videoUrl: typeof data.videoUrl === 'string' && data.videoUrl.trim() ? data.videoUrl.trim() : undefined,
      description: data.description || '',
      category: data.category || 'Dishwashing Liquid',
      categoryId: typeof data.categoryId === 'string' && data.categoryId.trim() ? data.categoryId.trim() : undefined,
      sku: data.sku || '',
      price: Number(data.price) || 0,
      originalPrice: data.originalPrice !== undefined && data.originalPrice !== null ? Number(data.originalPrice) : undefined,
      stock: Number(data.stock) || 0,
      sizeVariant: data.sizeVariant || '',
      unit:
        typeof data.unit === 'string' && data.unit.trim()
          ? data.unit.trim()
          : typeof data.unitOfMeasurement === 'string' && data.unitOfMeasurement.trim()
          ? data.unitOfMeasurement.trim()
          : 'pc',
      packageQuantity:
        data.packageQuantity !== undefined &&
        data.packageQuantity !== null &&
        Number.isFinite(Number(data.packageQuantity)) &&
        Number(data.packageQuantity) > 0
          ? Number(data.packageQuantity)
          : undefined,
      packageUnit:
        typeof data.packageUnit === 'string' && data.packageUnit.trim()
          ? data.packageUnit.trim()
          : undefined,
      status: data.status === 'inactive' ? 'inactive' : 'active',
      isFeatured: Boolean(data.isFeatured),
      isBestSeller: Boolean(data.isBestSeller),
      promotionalDiscount:
        data.promotionalDiscount !== undefined && data.promotionalDiscount !== null
          ? Number(data.promotionalDiscount)
          : undefined,
      tags: Array.isArray(data.tags) ? data.tags.filter((t: any) => typeof t === 'string') : undefined,
      variations: Array.isArray(data.variations) ? data.variations : undefined,
      createdAt: data.createdAt || new Date().toISOString(),
      updatedAt: data.updatedAt || new Date().toISOString(),
    };
  });

  products.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { ok: true, data: products };
}

const DOC_NAME_PREFIX = `projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents`;

export interface SkuLockRecord {
  sku: string;
  productId: string;
  updatedAt: string;
}

export function toSkuLockId(sku: string): string {
  const cleaned = (sku || '').trim().toUpperCase();
  if (!cleaned || cleaned.length > 80) return '';
  if (!/^[A-Za-z0-9_-]+$/.test(cleaned)) return '';
  return cleaned;
}

function buildProductFirestorePayload(product: Product): Record<string, any> {
  const media = normalizeProductMedia({
    image: product.image,
    mainImage: product.mainImage,
    images: product.images,
  });

  const docPayload: Record<string, any> = {
    id: product.id,
    name: product.name,
    slug: product.slug || product.id,
    image: media.image,
    mainImage: media.mainImage,
    images: media.images,
    videoUrl: typeof product.videoUrl === 'string' ? product.videoUrl.trim() : '',
    description: product.description || '',
    category: product.category || 'Dishwashing Liquid',
    categoryId: typeof product.categoryId === 'string' ? product.categoryId.trim().slice(0, 128) : '',
    sku: (product.sku || '').trim(),
    price: Number(product.price) || 0,
    stock: roundStockQty(Number(product.stock) || 0),
    sizeVariant: product.sizeVariant || '',
    unit: product.unit || 'pc',
    packageQuantity:
      product.packageQuantity !== undefined &&
      product.packageQuantity !== null &&
      Number.isFinite(Number(product.packageQuantity)) &&
      Number(product.packageQuantity) > 0
        ? Number(product.packageQuantity)
        : null,
    packageUnit:
      product.packageQuantity !== undefined &&
      product.packageQuantity !== null &&
      Number(product.packageQuantity) > 0 &&
      typeof product.packageUnit === 'string' &&
      product.packageUnit.trim()
        ? product.packageUnit.trim().slice(0, 50)
        : '',
    status: product.status === 'inactive' ? 'inactive' : 'active',
    isFeatured: Boolean(product.isFeatured),
    isBestSeller: Boolean(product.isBestSeller),
    createdAt: product.createdAt || new Date().toISOString(),
    updatedAt: product.updatedAt || new Date().toISOString(),
  };

  if (product.originalPrice !== undefined && product.originalPrice !== null) {
    docPayload.originalPrice = Number(product.originalPrice);
  }
  if (product.promotionalDiscount !== undefined && product.promotionalDiscount !== null) {
    docPayload.promotionalDiscount = Number(product.promotionalDiscount);
  }
  if (Array.isArray(product.tags)) {
    docPayload.tags = product.tags;
  }
  if (Array.isArray(product.variations)) {
    docPayload.variations = product.variations;
  }

  return docPayload;
}

async function commitFirestoreWrites(
  writes: Record<string, any>[]
): Promise<{ ok: boolean; conflict?: boolean; error?: string }> {
  try {
    const url = `${BASE_URL}:commit?key=${API_KEY}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => res.statusText);
      const isConflict =
        res.status === 409 ||
        /ALREADY_EXISTS|FAILED_PRECONDITION|ABORTED|already exists/i.test(errBody);
      console.error(
        `[Firestore] Atomic commit failed (HTTP ${res.status}):`,
        errBody.slice(0, 400)
      );
      return {
        ok: false,
        conflict: isConflict,
        error: isConflict
          ? 'Concurrent update conflict detected in Cloud Firestore.'
          : `HTTP ${res.status}: ${errBody}`,
      };
    }

    return { ok: true };
  } catch (err: any) {
    console.error('[Firestore] Network error during atomic commit:', err?.message || err);
    return { ok: false, error: err?.message || 'Network error' };
  }
}

export async function fetchSkuLocksFromFirestore(): Promise<FirestoreFetchResult<SkuLockRecord[]>> {
  const res = await listCollectionDocuments('productSkus');
  if (!res.ok) return { ok: false, data: [], error: res.error };

  const locks: SkuLockRecord[] = res.data.map(({ id, data }) => ({
    sku: (data.sku || id || '').trim().toUpperCase(),
    productId: data.productId || '',
    updatedAt: data.updatedAt || '',
  }));

  return { ok: true, data: locks };
}

export async function persistProductToFirestore(product: Product): Promise<boolean> {
  return patchDocumentByPath(`products/${product.id}`, buildProductFirestorePayload(product));
}

export async function persistProductWithAtomicSkuToFirestore(
  product: Product,
  previousSku?: string
): Promise<{ ok: boolean; conflict?: boolean; error?: string }> {
  const docPayload = buildProductFirestorePayload(product);
  const newSkuId = toSkuLockId(product.sku || '');
  const oldSkuId = previousSku ? toSkuLockId(previousSku) : '';

  if (!newSkuId) {
    const ok = await patchDocumentByPath(`products/${product.id}`, docPayload);
    return ok ? { ok: true } : { ok: false, error: 'Failed to save product to Cloud Firestore.' };
  }

  const existingLock = await getDocumentByPath(`productSkus/${newSkuId}`);
  if (!existingLock.ok) {
    return { ok: false, error: existingLock.error || 'Unable to verify SKU uniqueness in Firestore.' };
  }

  if (existingLock.data && existingLock.data.productId && existingLock.data.productId !== product.id) {
    return { ok: false, conflict: true, error: 'This SKU is already assigned to another product.' };
  }

  const now = new Date().toISOString();
  const writes: Record<string, any>[] = [
    {
      update: {
        name: `${DOC_NAME_PREFIX}/products/${product.id}`,
        fields: toFirestoreFields(docPayload),
      },
    },
    {
      update: {
        name: `${DOC_NAME_PREFIX}/productSkus/${newSkuId}`,
        fields: toFirestoreFields({
          sku: newSkuId,
          productId: product.id,
          updatedAt: now,
        }),
      },
      // Enforce atomic creation when claiming a new SKU lock document
      ...(existingLock.data ? {} : { currentDocument: { exists: false } }),
    },
  ];

  if (oldSkuId && oldSkuId !== newSkuId) {
    const oldLock = await getDocumentByPath(`productSkus/${oldSkuId}`);
    if (oldLock.ok && oldLock.data && oldLock.data.productId === product.id) {
      writes.push({
        delete: `${DOC_NAME_PREFIX}/productSkus/${oldSkuId}`,
      });
    }
  }

  return commitFirestoreWrites(writes);
}

export async function deleteProductFromFirestore(productId: string, sku?: string): Promise<boolean> {
  const skuId = sku ? toSkuLockId(sku) : '';
  if (!skuId) {
    return deleteDocumentByPath(`products/${productId}`);
  }

  const existingLock = await getDocumentByPath(`productSkus/${skuId}`);
  if (existingLock.ok && existingLock.data && existingLock.data.productId === productId) {
    const commitRes = await commitFirestoreWrites([
      { delete: `${DOC_NAME_PREFIX}/products/${productId}` },
      { delete: `${DOC_NAME_PREFIX}/productSkus/${skuId}` },
    ]);
    return commitRes.ok;
  }

  return deleteDocumentByPath(`products/${productId}`);
}

// ============================================================================
// 3. CATEGORIES
// ============================================================================
export async function fetchCategoriesFromFirestore(): Promise<FirestoreFetchResult<Category[]>> {
  const res = await listCollectionDocuments('categories');
  if (!res.ok) return { ok: false, data: [], error: res.error };

  const categories: Category[] = res.data.map(({ id, data }) => ({
    id: data.id || id,
    name: data.name || '',
    slug: data.slug || id,
    description: data.description || '',
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
    imageStoragePath: typeof data.imageStoragePath === 'string' ? data.imageStoragePath : '',
    status: data.status === 'hidden' ? 'hidden' : 'active',
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
  }));

  categories.sort((a, b) => a.id.localeCompare(b.id));
  return { ok: true, data: categories };
}

export async function persistCategoryToFirestore(category: Category): Promise<boolean> {
  const now = new Date().toISOString();
  const safeSlug =
    (category.slug || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') ||
    (category.name || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') ||
    category.id;

  return patchDocumentByPath(`categories/${category.id}`, {
    id: category.id,
    name: (category.name || '').trim().slice(0, 150),
    slug: safeSlug.slice(0, 150),
    description: (category.description || '').trim().slice(0, 2000),
    imageUrl: typeof category.imageUrl === 'string' ? category.imageUrl.trim() : '',
    imageStoragePath:
      typeof category.imageStoragePath === 'string' ? category.imageStoragePath.trim().slice(0, 500) : '',
    status: category.status === 'hidden' ? 'hidden' : 'active',
    createdAt: category.createdAt || now,
    updatedAt: category.updatedAt || now,
  });
}

export async function deleteCategoryFromFirestore(categoryId: string): Promise<boolean> {
  return deleteDocumentByPath(`categories/${categoryId}`);
}

// ============================================================================
// 4. CUSTOMERS
// ============================================================================
export async function fetchCustomersFromFirestore(): Promise<FirestoreFetchResult<(User & { passwordHash?: string })[]>> {
  const res = await listCollectionDocuments('customers');
  if (!res.ok) return { ok: false, data: [], error: res.error };

  const customers: (User & { passwordHash?: string })[] = res.data.map(({ id, data }) => ({
    id: data.uid || id,
    name: data.fullName || '',
    email: (data.email || '').toLowerCase().trim(),
    passwordHash: data.passwordHash || '',
    role: 'customer',
    phone: data.phone || '',
    address: data.address || '',
    city: data.city || '',
    province: data.province || '',
    postalCode: data.postalCode || '',
    status: data.accountStatus === 'inactive' ? 'inactive' : 'active',
    codEnabled: Boolean(data.codEnabled === true),
    allowedPaymentMethodIds: Array.isArray(data.allowedPaymentMethodIds)
      ? data.allowedPaymentMethodIds.filter((v: unknown): v is string => typeof v === 'string')
      : [],
    blockedPaymentMethodIds: Array.isArray(data.blockedPaymentMethodIds)
      ? data.blockedPaymentMethodIds.filter((v: unknown): v is string => typeof v === 'string')
      : [],
    paymentPermissionsUpdatedAt: data.paymentPermissionsUpdatedAt || undefined,
    paymentPermissionsUpdatedBy: data.paymentPermissionsUpdatedBy || undefined,
    createdAt: data.createdAt || new Date().toISOString(),
    updatedAt: data.updatedAt || new Date().toISOString(),
  }));

  return { ok: true, data: customers };
}

export async function persistCustomerToFirestore(customer: User & { passwordHash?: string }): Promise<boolean> {
  const payload: Record<string, any> = {
    uid: customer.id,
    fullName: customer.name || '',
    email: customer.email.toLowerCase().trim(),
    accountType: 'customer',
    phone: customer.phone || '',
    address: customer.address || '',
    city: customer.city || '',
    province: customer.province || '',
    postalCode: customer.postalCode || '',
    accountStatus: customer.status === 'inactive' ? 'inactive' : 'active',
    codEnabled: Boolean(customer.codEnabled === true),
    allowedPaymentMethodIds: Array.isArray(customer.allowedPaymentMethodIds)
      ? customer.allowedPaymentMethodIds.filter((v): v is string => typeof v === 'string')
      : [],
    blockedPaymentMethodIds: Array.isArray(customer.blockedPaymentMethodIds)
      ? customer.blockedPaymentMethodIds.filter((v): v is string => typeof v === 'string')
      : [],
    passwordHash: customer.passwordHash || '',
    createdAt: customer.createdAt || new Date().toISOString(),
    updatedAt: customer.updatedAt || new Date().toISOString(),
  };
  if (customer.paymentPermissionsUpdatedAt) {
    payload.paymentPermissionsUpdatedAt = customer.paymentPermissionsUpdatedAt;
  }
  if (customer.paymentPermissionsUpdatedBy) {
    payload.paymentPermissionsUpdatedBy = customer.paymentPermissionsUpdatedBy;
  }
  return patchDocumentByPath(`customers/${customer.id}`, payload);
}

export async function deleteCustomerFromFirestore(customerId: string): Promise<boolean> {
  return deleteDocumentByPath(`customers/${customerId}`);
}

// ============================================================================
// 5. ADMINISTRATORS
// ============================================================================
export async function fetchAdministratorsFromFirestore(): Promise<
  FirestoreFetchResult<(AdministratorRecord & { passwordHash?: string; address?: string; city?: string; province?: string; postalCode?: string })[]>
> {
  const res = await listCollectionDocuments('administrators');
  if (!res.ok) return { ok: false, data: [], error: res.error };

  const admins = res.data.map(({ id, data }) => ({
    adminUid: data.adminUid || id,
    fullName: data.fullName || '',
    email: (data.email || '').toLowerCase().trim(),
    accountType: 'administrator' as const,
    role: 'admin' as const,
    adminRole: (data.adminRole === 'admin' ? 'admin' : 'super_admin') as 'super_admin' | 'admin',
    accountStatus: (data.accountStatus === 'inactive' ? 'inactive' : 'active') as 'active' | 'inactive',
    phone: data.phone || '',
    address: data.address || '',
    city: data.city || '',
    province: data.province || '',
    postalCode: data.postalCode || '',
    passwordHash: data.passwordHash || '',
    createdAt: data.createdAt || new Date().toISOString(),
    updatedAt: data.updatedAt || new Date().toISOString(),
    createdBy: data.createdBy || 'system',
  }));

  return { ok: true, data: admins };
}

export async function persistAdministratorToFirestore(
  admin: AdministratorRecord & { passwordHash?: string; address?: string; city?: string; province?: string; postalCode?: string }
): Promise<boolean> {
  return patchDocumentByPath(`administrators/${admin.adminUid}`, {
    adminUid: admin.adminUid,
    fullName: admin.fullName || '',
    email: admin.email.toLowerCase().trim(),
    accountType: 'administrator',
    role: 'admin',
    adminRole: admin.adminRole === 'admin' ? 'admin' : 'super_admin',
    accountStatus: admin.accountStatus === 'inactive' ? 'inactive' : 'active',
    phone: admin.phone || '',
    address: admin.address || '',
    city: admin.city || '',
    province: admin.province || '',
    postalCode: admin.postalCode || '',
    passwordHash: admin.passwordHash || '',
    createdAt: admin.createdAt || new Date().toISOString(),
    updatedAt: admin.updatedAt || new Date().toISOString(),
    createdBy: admin.createdBy || 'system',
  });
}

export async function deleteAdministratorFromFirestore(adminId: string): Promise<boolean> {
  return deleteDocumentByPath(`administrators/${adminId}`);
}

export async function deleteCustomerFromFirebaseAuth(email: string, plainPassword?: string): Promise<boolean> {
  if (!email) return false;
  try {
    if (plainPassword) {
      const signInUrl = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`;
      const signInRes = await fetch(signInUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password: plainPassword,
          returnSecureToken: true,
        }),
      });

      if (signInRes.ok) {
        const data = await signInRes.json();
        if (data.idToken) {
          const deleteUrl = `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${API_KEY}`;
          const deleteRes = await fetch(deleteUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken: data.idToken }),
          });
          return deleteRes.ok;
        }
      }
    }
    return true;
  } catch (err) {
    console.warn('Firebase Auth user deletion warning:', err);
    return false;
  }
}

// ============================================================================
// 6. ORDERS
// ============================================================================
export async function fetchOrdersFromFirestore(): Promise<FirestoreFetchResult<Order[]>> {
  const res = await listCollectionDocuments('orders');
  if (!res.ok) return { ok: false, data: [], error: res.error };

  const orders: Order[] = res.data.map(({ id, data }) => ({
    id: data.id || id,
    orderNumber: data.orderNumber || data.id || id,
    customerId: data.customerId || '',
    customerName: data.customerName || '',
    customerEmail: (data.customerEmail || '').toLowerCase().trim(),
    customerPhone: data.customerPhone || '',
    deliveryAddress: data.deliveryAddress || '',
    city: data.city || '',
    province: data.province || '',
    postalCode: data.postalCode || '',
    orderNotes: data.orderNotes || '',
    items: Array.isArray(data.items) ? data.items : [],
    subtotal: Number(data.subtotal) || 0,
    discountAmount: Number(data.discountAmount) || 0,
    discountCode: data.discountCode || '',
    deliveryFee: Number(data.deliveryFee) || 0,
    totalAmount: Number(data.totalAmount) || 0,
    paymentMethod: data.paymentMethod || 'cod',
    paymentMethodId: data.paymentMethodId || undefined,
    paymentMethodName: data.paymentMethodName || undefined,
    paymentMethodType: data.paymentMethodType || undefined,
    paymentStatus: data.paymentStatus || 'pending',
    paymentProofUrl: data.paymentProofUrl || '',
    paymentAttachments: Array.isArray(data.paymentAttachments) ? data.paymentAttachments : [],
    paymentProvider:
      data.paymentProvider === 'xendit' || data.paymentProvider === 'paymongo'
        ? data.paymentProvider
        : undefined,
    paymentMode:
      data.paymentMode === 'live' || data.paymentMode === 'test'
        ? data.paymentMode
        : undefined,
    paymentGatewaySessionId: data.paymentGatewaySessionId || undefined,
    paymentGatewayCheckoutUrl: data.paymentGatewayCheckoutUrl || undefined,
    paymentTransactionId: data.paymentTransactionId || undefined,
    gcashReferenceNumber: data.gcashReferenceNumber || undefined,
    paymentPaidAt: data.paymentPaidAt || undefined,
    paymentVerifiedByProvider:
      data.paymentVerifiedByProvider !== undefined
        ? Boolean(data.paymentVerifiedByProvider)
        : undefined,
    paymentMerchantAccount: data.paymentMerchantAccount || undefined,
    paymentLastError: data.paymentLastError || undefined,
    orderStatus: data.orderStatus || 'Pending',
    trackingNumber: data.trackingNumber || data.waybillNumber || '',
    trackingCarrier: data.trackingCarrier || data.courierName || '',
    waybillNumber: data.waybillNumber || data.trackingNumber || '',
    courierName: data.courierName || data.trackingCarrier || '',
    courierTrackingUrl: data.courierTrackingUrl || '',
    latestTrackingStatus: data.latestTrackingStatus || '',
    lastTrackingUpdate: data.lastTrackingUpdate || '',
    trackingHistory: Array.isArray(data.trackingHistory) ? data.trackingHistory : [],
    statusHistory: Array.isArray(data.statusHistory) ? data.statusHistory : [],
    createdAt: data.createdAt || new Date().toISOString(),
    updatedAt: data.updatedAt || new Date().toISOString(),
  }));

  orders.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { ok: true, data: orders };
}

function buildOrderFirestorePayload(order: Order): Record<string, any> {
  const payload: Record<string, any> = {
    id: order.id,
    orderNumber: order.orderNumber,
    customerId: order.customerId,
    customerName: order.customerName || '',
    customerEmail: (order.customerEmail || '').toLowerCase().trim(),
    customerPhone: order.customerPhone || '',
    deliveryAddress: order.deliveryAddress || '',
    city: order.city || '',
    province: order.province || '',
    postalCode: order.postalCode || '',
    orderNotes: order.orderNotes || '',
    items: order.items || [],
    subtotal: Number(order.subtotal) || 0,
    discountAmount: Number(order.discountAmount) || 0,
    discountCode: order.discountCode || '',
    deliveryFee: Number(order.deliveryFee) || 0,
    totalAmount: Number(order.totalAmount) || 0,
    paymentMethod: order.paymentMethod || 'cod',
    paymentStatus: order.paymentStatus || 'pending',
    paymentProofUrl: order.paymentProofUrl || '',
    paymentAttachments: Array.isArray(order.paymentAttachments) ? order.paymentAttachments : [],
    orderStatus: order.orderStatus || 'Pending',
    trackingNumber: order.trackingNumber || order.waybillNumber || '',
    trackingCarrier: order.trackingCarrier || order.courierName || '',
    waybillNumber: order.waybillNumber || order.trackingNumber || '',
    courierName: order.courierName || order.trackingCarrier || '',
    courierTrackingUrl: order.courierTrackingUrl || '',
    latestTrackingStatus: order.latestTrackingStatus || '',
    lastTrackingUpdate: order.lastTrackingUpdate || '',
    trackingHistory: order.trackingHistory || [],
    statusHistory: order.statusHistory || [],
    createdAt: order.createdAt || new Date().toISOString(),
    updatedAt: order.updatedAt || new Date().toISOString(),
  };

  if (order.paymentMethodId) payload.paymentMethodId = order.paymentMethodId;
  if (order.paymentMethodName) payload.paymentMethodName = order.paymentMethodName;
  if (order.paymentMethodType) payload.paymentMethodType = order.paymentMethodType;
  if (order.paymentProvider) payload.paymentProvider = order.paymentProvider;
  if (order.paymentMode) payload.paymentMode = order.paymentMode;
  if (order.paymentGatewaySessionId) payload.paymentGatewaySessionId = order.paymentGatewaySessionId;
  if (order.paymentGatewayCheckoutUrl) payload.paymentGatewayCheckoutUrl = order.paymentGatewayCheckoutUrl;
  if (order.paymentTransactionId) payload.paymentTransactionId = order.paymentTransactionId;
  if (order.gcashReferenceNumber) payload.gcashReferenceNumber = order.gcashReferenceNumber;
  if (order.paymentPaidAt) payload.paymentPaidAt = order.paymentPaidAt;
  if (order.paymentVerifiedByProvider !== undefined) {
    payload.paymentVerifiedByProvider = Boolean(order.paymentVerifiedByProvider);
  }
  if (order.paymentMerchantAccount) payload.paymentMerchantAccount = order.paymentMerchantAccount;
  if (order.paymentLastError) payload.paymentLastError = order.paymentLastError;

  return payload;
}

export async function persistOrderToFirestore(order: Order): Promise<boolean> {
  return patchDocumentByPath(`orders/${order.id}`, buildOrderFirestorePayload(order));
}

export interface AtomicStockDeductionResult {
  ok: boolean;
  conflict?: boolean;
  insufficientStock?: boolean;
  productId?: string;
  productName?: string;
  availableStock?: number;
  updatedProducts?: Array<{
    productId: string;
    productName: string;
    stockBefore: number;
    stockAfter: number;
    quantityDeducted: number;
  }>;
  error?: string;
}

/**
 * Atomically verifies live Firestore stock for all ordered products, deducts purchased quantities,
 * and creates the order document inside a single Firestore :commit transaction using updateTime
 * optimistic concurrency preconditions so simultaneous checkouts can never oversell.
 */
export async function commitOrderAndDeductStockAtomically(
  order: Order,
  itemDeductions: Array<{ productId: string; quantity: number }>
): Promise<AtomicStockDeductionResult> {
  const now = order.updatedAt || new Date().toISOString();
  const writes: Record<string, any>[] = [];
  const updatedProducts: NonNullable<AtomicStockDeductionResult['updatedProducts']> = [];

  for (const line of itemDeductions) {
    const cleanQty = roundStockQty(Number(line.quantity) || 0);
    if (cleanQty <= 0) {
      return { ok: false, error: 'Order item quantity must be greater than zero.' };
    }

    const docRes = await getDocumentWithMetaByPath(`products/${line.productId}`);
    if (!docRes.ok) {
      return { ok: false, error: docRes.error || 'Failed to read live product inventory from Firestore.' };
    }
    if (!docRes.exists || !docRes.data) {
      return {
        ok: false,
        insufficientStock: true,
        productId: line.productId,
        productName: line.productId,
        availableStock: 0,
        error: 'One or more products in your order are no longer available.',
      };
    }

    const liveData = docRes.data;
    const productName = String(liveData.name || line.productId);
    const liveStock = roundStockQty(Number(liveData.stock) || 0);

    if (liveStock < cleanQty) {
      return {
        ok: false,
        insufficientStock: true,
        productId: line.productId,
        productName,
        availableStock: liveStock,
        error:
          liveStock <= 0
            ? `"${productName}" is currently out of stock.`
            : `Insufficient stock for "${productName}". Only ${liveStock} remaining.`,
      };
    }

    const newStock = roundStockQty(liveStock - cleanQty);
    const nextPayload = {
      ...liveData,
      stock: newStock,
      updatedAt: now,
    };

    writes.push({
      update: {
        name: `${DOC_NAME_PREFIX}/products/${line.productId}`,
        fields: toFirestoreFields(nextPayload),
      },
      currentDocument: docRes.updateTime ? { updateTime: docRes.updateTime } : { exists: true },
    });

    updatedProducts.push({
      productId: line.productId,
      productName,
      stockBefore: liveStock,
      stockAfter: newStock,
      quantityDeducted: cleanQty,
    });
  }

  writes.push({
    update: {
      name: `${DOC_NAME_PREFIX}/orders/${order.id}`,
      fields: toFirestoreFields(buildOrderFirestorePayload(order)),
    },
    currentDocument: { exists: false },
  });

  const commitRes = await commitFirestoreWrites(writes);
  if (!commitRes.ok) {
    return {
      ok: false,
      conflict: commitRes.conflict,
      error: commitRes.conflict
        ? 'Inventory changed while placing your order. Please try again.'
        : commitRes.error || 'Failed to commit atomic order and stock deduction to Cloud Firestore.',
    };
  }

  return { ok: true, updatedProducts };
}

export interface AtomicStockAdjustResult {
  ok: boolean;
  conflict?: boolean;
  insufficientStock?: boolean;
  stockBefore?: number;
  stockAfter?: number;
  availableStock?: number;
  updatedAt?: string;
  error?: string;
}

/**
 * Atomically adjusts a single product's stock in Firestore using updateTime precondition.
 */
export async function adjustProductStockAtomicallyInFirestore(
  productId: string,
  amount: number,
  mode: 'delta' | 'absolute' = 'delta',
  rejectNegativeDelta = false,
  fallbackProduct?: Product
): Promise<AtomicStockAdjustResult> {
  const docRes = await getDocumentWithMetaByPath(`products/${productId}`);
  if (!docRes.ok) {
    return { ok: false, error: docRes.error || 'Failed to read product stock from Firestore.' };
  }

  const now = new Date().toISOString();
  let baseData: Record<string, any>;
  let currentDocCondition: Record<string, any>;

  if (docRes.exists && docRes.data) {
    baseData = docRes.data;
    currentDocCondition = docRes.updateTime ? { updateTime: docRes.updateTime } : { exists: true };
  } else if (fallbackProduct) {
    baseData = buildProductFirestorePayload(fallbackProduct);
    currentDocCondition = { exists: false };
  } else {
    return { ok: false, error: 'Product not found in Firestore.' };
  }

  const liveStock = roundStockQty(Number(baseData.stock) || 0);
  const rawNext = mode === 'absolute' ? Number(amount) : liveStock + Number(amount);

  if (!Number.isFinite(rawNext)) {
    return { ok: false, error: 'Invalid stock quantity value.' };
  }

  if (rejectNegativeDelta && rawNext < 0) {
    return {
      ok: false,
      insufficientStock: true,
      availableStock: liveStock,
      error: `Insufficient stock. Only ${liveStock} remaining.`,
    };
  }

  const stockAfter = roundStockQty(rawNext);
  const commitRes = await commitFirestoreWrites([
    {
      update: {
        name: `${DOC_NAME_PREFIX}/products/${productId}`,
        fields: toFirestoreFields({
          ...baseData,
          stock: stockAfter,
          updatedAt: now,
        }),
      },
      currentDocument: currentDocCondition,
    },
  ]);

  if (!commitRes.ok) {
    return {
      ok: false,
      conflict: commitRes.conflict,
      error: commitRes.error || 'Failed to update stock atomically in Cloud Firestore.',
    };
  }

  return {
    ok: true,
    stockBefore: liveStock,
    stockAfter,
    updatedAt: now,
  };
}

export async function deleteOrderFromFirestore(orderId: string): Promise<boolean> {
  return deleteDocumentByPath(`orders/${orderId}`);
}

// ============================================================================
// 6B. PAYMENT RECORDS (GCash Gateway Transactions & Webhook Idempotency)
// ============================================================================
export async function fetchPaymentRecordsFromFirestore(): Promise<FirestoreFetchResult<PaymentRecord[]>> {
  const res = await listCollectionDocuments('paymentRecords');
  if (!res.ok) return { ok: false, data: [], error: res.error };

  const records: PaymentRecord[] = res.data.map(({ id, data }) => ({
    id: data.id || id,
    orderId: data.orderId || '',
    orderNumber: data.orderNumber || '',
    customerId: data.customerId || '',
    provider: data.provider === 'xendit' ? 'xendit' : 'paymongo',
    mode: data.mode === 'live' ? 'live' : 'test',
    paymentMethod: 'gcash',
    amountCentavos: Number(data.amountCentavos) || 0,
    amount: Number(data.amount) || 0,
    currency: 'PHP',
    merchantName: data.merchantName || '',
    merchantAccount: data.merchantAccount || '',
    gatewaySessionId: data.gatewaySessionId || undefined,
    gatewayTransactionId: data.gatewayTransactionId || undefined,
    gcashReferenceNumber: data.gcashReferenceNumber || undefined,
    idempotencyKey: data.idempotencyKey || id,
    status: (['pending_payment', 'processing_payment', 'paid', 'failed', 'cancelled'].includes(data.status)
      ? data.status
      : 'pending_payment') as PaymentRecord['status'],
    checkoutUrl: data.checkoutUrl || undefined,
    verifiedViaWebhook: data.verifiedViaWebhook !== undefined ? Boolean(data.verifiedViaWebhook) : undefined,
    webhookEventId: data.webhookEventId || undefined,
    paidAt: data.paidAt || undefined,
    failureReason: data.failureReason || undefined,
    createdAt: data.createdAt || new Date().toISOString(),
    updatedAt: data.updatedAt || new Date().toISOString(),
  }));

  records.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { ok: true, data: records };
}

export async function persistPaymentRecordToFirestore(record: PaymentRecord): Promise<boolean> {
  const payload: Record<string, any> = {
    id: record.id,
    orderId: record.orderId,
    orderNumber: record.orderNumber,
    customerId: record.customerId,
    provider: record.provider,
    mode: record.mode,
    paymentMethod: 'gcash',
    amountCentavos: Math.max(0, Math.round(Number(record.amountCentavos) || 0)),
    amount: Number(record.amount) || 0,
    currency: 'PHP',
    merchantName: record.merchantName || '',
    merchantAccount: record.merchantAccount || '',
    idempotencyKey: record.idempotencyKey,
    status: record.status,
    createdAt: record.createdAt || new Date().toISOString(),
    updatedAt: record.updatedAt || new Date().toISOString(),
  };

  if (record.gatewaySessionId) payload.gatewaySessionId = record.gatewaySessionId;
  if (record.gatewayTransactionId) payload.gatewayTransactionId = record.gatewayTransactionId;
  if (record.gcashReferenceNumber) payload.gcashReferenceNumber = record.gcashReferenceNumber;
  if (record.checkoutUrl) payload.checkoutUrl = record.checkoutUrl;
  if (record.verifiedViaWebhook !== undefined) payload.verifiedViaWebhook = Boolean(record.verifiedViaWebhook);
  if (record.webhookEventId) payload.webhookEventId = record.webhookEventId;
  if (record.paidAt) payload.paidAt = record.paidAt;
  if (record.failureReason) payload.failureReason = record.failureReason;

  return patchDocumentByPath(`paymentRecords/${record.id}`, payload);
}

// ============================================================================
// 7. STORE SETTINGS & SLIDESHOW
// ============================================================================
export async function fetchStoreSettingsFromFirestore(): Promise<FirestoreFetchResult<WebsiteSettings | null>> {
  const res = await getDocumentByPath('settings/store');
  if (!res.ok) return { ok: false, data: null, error: res.error };
  if (!res.data) return { ok: true, data: null };

  const d = res.data as Partial<WebsiteSettings>;
  return {
    ok: true,
    data: mergeStoreSettings(d),
  };
}

export async function persistStoreSettingsToFirestore(settings: WebsiteSettings): Promise<boolean> {
  const normalized = mergeStoreSettings(settings);
  return patchDocumentByPath('settings/store', {
    id: 'store',
    ...normalized,
    updatedAt: new Date().toISOString(),
  });
}

export async function fetchSlideshowFromFirestore(): Promise<FirestoreFetchResult<SlideshowSettings | null>> {
  const res = await getDocumentByPath('settings/slideshow');
  if (!res.ok) return { ok: false, data: null, error: res.error };
  if (!res.data) return { ok: true, data: null };

  const parsed = res.data;
  const rawPhotos = Array.isArray(parsed.photos) ? parsed.photos : [];
  const photos: SlideshowPhoto[] = rawPhotos.map((p: any, idx: number) => ({
    id: p.id || `slide-${idx}`,
    url: p.url || '',
    title: p.title || '',
    caption: p.caption || '',
    order: typeof p.order === 'number' ? p.order : idx,
    uploadedAt: p.uploadedAt || new Date().toISOString(),
  }));

  return {
    ok: true,
    data: {
      photos: photos.sort((a, b) => a.order - b.order),
      intervalSeconds: Number(parsed.intervalSeconds) || 5,
      enabled: parsed.enabled !== undefined ? Boolean(parsed.enabled) : true,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      updatedBy: parsed.updatedBy || '',
    },
  };
}

export async function persistSlideshowToFirestore(slideshow: SlideshowSettings): Promise<boolean> {
  return patchDocumentByPath('settings/slideshow', {
    id: 'slideshow',
    photos: (slideshow.photos || []).map((p, idx) => ({
      id: p.id || `slide-${idx}`,
      url: p.url || '',
      title: p.title || '',
      caption: p.caption || '',
      order: typeof p.order === 'number' ? p.order : idx,
      uploadedAt: p.uploadedAt || new Date().toISOString(),
    })),
    intervalSeconds: Number(slideshow.intervalSeconds) || 5,
    enabled: slideshow.enabled !== undefined ? Boolean(slideshow.enabled) : true,
    updatedAt: new Date().toISOString(),
    updatedBy: slideshow.updatedBy || 'super_admin',
  });
}

// ============================================================================
// 8. DISCOUNT CODES
// ============================================================================
export async function fetchDiscountsFromFirestore(): Promise<FirestoreFetchResult<DiscountCode[]>> {
  const res = await listCollectionDocuments('discountCodes');
  if (!res.ok) return { ok: false, data: [], error: res.error };

  const discounts: DiscountCode[] = res.data.map(({ id, data }) => ({
    id: data.id || id,
    code: data.code || '',
    type: data.type || 'percentage',
    value: Number(data.value) || 0,
    minOrder: Number(data.minOrder) || 0,
    maxUses: data.maxUses !== undefined && data.maxUses !== null ? Number(data.maxUses) : undefined,
    usedCount: Number(data.usedCount) || 0,
    validFrom: data.validFrom || new Date().toISOString(),
    validUntil: data.validUntil || new Date().toISOString(),
    active: data.active !== undefined ? Boolean(data.active) : true,
  }));

  return { ok: true, data: discounts };
}

export async function persistDiscountToFirestore(discount: DiscountCode): Promise<boolean> {
  const payload: Record<string, any> = {
    id: discount.id,
    code: discount.code.trim().toUpperCase(),
    type: discount.type,
    value: Number(discount.value) || 0,
    minOrder: Number(discount.minOrder) || 0,
    usedCount: Number(discount.usedCount) || 0,
    validFrom: discount.validFrom || new Date().toISOString(),
    validUntil: discount.validUntil || new Date().toISOString(),
    active: Boolean(discount.active),
  };
  if (discount.maxUses !== undefined && discount.maxUses !== null) {
    payload.maxUses = Number(discount.maxUses);
  }
  return patchDocumentByPath(`discountCodes/${discount.id}`, payload);
}

export async function deleteDiscountFromFirestore(discountId: string): Promise<boolean> {
  return deleteDocumentByPath(`discountCodes/${discountId}`);
}

// ============================================================================
// 9. INVENTORY MOVEMENTS
// ============================================================================
export async function fetchInventoryMovementsFromFirestore(): Promise<FirestoreFetchResult<InventoryMovement[]>> {
  const res = await listCollectionDocuments('inventoryMovements');
  if (!res.ok) return { ok: false, data: [], error: res.error };

  const movements: InventoryMovement[] = res.data.map(({ id, data }) => ({
    id: data.id || id,
    productId: data.productId || '',
    productName: data.productName || '',
    type: data.type || 'manual_adjustment',
    quantityChange: Number(data.quantityChange) || 0,
    stockBefore: Number(data.stockBefore) || 0,
    stockAfter: Number(data.stockAfter) || 0,
    reason: data.reason || '',
    orderNumber: data.orderNumber || undefined,
    adminEmail: data.adminEmail || undefined,
    timestamp: data.timestamp || new Date().toISOString(),
  }));

  movements.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return { ok: true, data: movements };
}

export async function persistInventoryMovementToFirestore(movement: InventoryMovement): Promise<boolean> {
  const payload: Record<string, any> = {
    id: movement.id,
    productId: movement.productId,
    productName: movement.productName,
    type: movement.type,
    quantityChange: Number(movement.quantityChange) || 0,
    stockBefore: Number(movement.stockBefore) || 0,
    stockAfter: Number(movement.stockAfter) || 0,
    reason: movement.reason || '',
    timestamp: movement.timestamp || new Date().toISOString(),
  };
  if (movement.orderNumber) payload.orderNumber = movement.orderNumber;
  if (movement.adminEmail) payload.adminEmail = movement.adminEmail;
  return patchDocumentByPath(`inventoryMovements/${movement.id}`, payload);
}

// ============================================================================
// 10. AUDIT LOGS & TRANSACTIONAL EMAILS
// ============================================================================
export async function fetchAuditLogsFromFirestore(): Promise<FirestoreFetchResult<AuditLog[]>> {
  const res = await listCollectionDocuments('adminActivityLogs');
  if (!res.ok) return { ok: false, data: [], error: res.error };

  const logs: AuditLog[] = res.data.map(({ id, data }) => ({
    id: data.id || id,
    timestamp: data.timestamp || new Date().toISOString(),
    adminEmail: data.adminEmail || 'admin',
    action: data.action || 'ACTION',
    details: data.details || '',
    targetType: data.targetType || 'SYSTEM',
    targetId: data.targetId || data.targetAccountId || undefined,
  }));

  logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return { ok: true, data: logs.slice(0, 500) };
}

export async function persistAuditLogToFirestore(log: AuditLog): Promise<boolean> {
  const payload: Record<string, any> = {
    id: log.id,
    adminId: log.adminEmail || 'admin',
    adminEmail: log.adminEmail || 'admin',
    action: log.action,
    details: log.details || '',
    targetType: log.targetType || 'SYSTEM',
    timestamp: log.timestamp || new Date().toISOString(),
    result: 'SUCCESS',
  };
  if (log.targetId) payload.targetId = log.targetId;
  return patchDocumentByPath(`adminActivityLogs/${log.id}`, payload);
}

export async function fetchEmailsFromFirestore(): Promise<FirestoreFetchResult<TransactionalEmail[]>> {
  const res = await listCollectionDocuments('emails');
  if (!res.ok) return { ok: false, data: [], error: res.error };

  const emails: TransactionalEmail[] = res.data.map(({ id, data }) => ({
    id: data.id || id,
    to: data.to || '',
    recipientName: data.recipientName || '',
    subject: data.subject || '',
    bodyHtml: data.bodyHtml || '',
    type: data.type || 'order_confirmation',
    orderNumber: data.orderNumber || undefined,
    sentAt: data.sentAt || new Date().toISOString(),
  }));

  emails.sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime());
  return { ok: true, data: emails.slice(0, 200) };
}

export async function persistEmailToFirestore(email: TransactionalEmail): Promise<boolean> {
  const payload: Record<string, any> = {
    id: email.id,
    to: email.to,
    recipientName: email.recipientName || '',
    subject: email.subject || '',
    bodyHtml: email.bodyHtml || '',
    type: email.type || 'order_confirmation',
    sentAt: email.sentAt || new Date().toISOString(),
  };
  if (email.orderNumber) payload.orderNumber = email.orderNumber;
  return patchDocumentByPath(`emails/${email.id}`, payload);
}

// ============================================================================
// 11. PERMANENT CLOUD MEDIA ASSETS (Product Photos, Slideshow Images, Payment Proofs)
// ============================================================================
export async function persistMediaToFirestore(media: MediaAssetRecord): Promise<boolean> {
  const payload: Record<string, any> = {
    id: media.id,
    dataUrl: media.dataUrl,
    mimeType: media.mimeType,
    fileName: media.fileName || '',
    folder: media.folder || 'uploads',
    uploadedBy: media.uploadedBy || 'user',
    createdAt: media.createdAt || new Date().toISOString(),
  };
  if (media.uploaderId) payload.uploaderId = media.uploaderId;
  if (media.orderId) payload.orderId = media.orderId;
  if (media.storagePath) payload.storagePath = media.storagePath;
  if (typeof media.sizeBytes === 'number' && Number.isFinite(media.sizeBytes)) {
    payload.sizeBytes = media.sizeBytes;
  }
  return patchDocumentByPath(`media/${media.id}`, payload);
}

export async function updateMediaMetadataInFirestore(
  mediaId: string,
  updates: { orderId?: string; uploaderId?: string; storagePath?: string }
): Promise<boolean> {
  const existing = await fetchMediaByIdFromFirestore(mediaId);
  if (!existing.ok || !existing.data) return false;
  return persistMediaToFirestore({
    ...existing.data,
    ...(updates.orderId ? { orderId: updates.orderId } : {}),
    ...(updates.uploaderId ? { uploaderId: updates.uploaderId } : {}),
    ...(updates.storagePath ? { storagePath: updates.storagePath } : {}),
  });
}

export async function listMediaMetadataFromFirestore(): Promise<
  FirestoreFetchResult<Omit<MediaAssetRecord, 'dataUrl'>[]>
> {
  const res = await listCollectionDocuments('media');
  if (!res.ok) return { ok: false, data: [], error: res.error };

  const items: Omit<MediaAssetRecord, 'dataUrl'>[] = res.data.map(({ id, data }) => ({
    id: data.id || id,
    mimeType: data.mimeType || 'image/jpeg',
    fileName: data.fileName || '',
    folder: data.folder || 'uploads',
    uploadedBy: data.uploadedBy || '',
    uploaderId: data.uploaderId || undefined,
    orderId: data.orderId || undefined,
    storagePath: data.storagePath || undefined,
    sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : undefined,
    createdAt: data.createdAt || new Date().toISOString(),
  }));

  return { ok: true, data: items };
}

export async function fetchMediaByIdFromFirestore(mediaId: string): Promise<FirestoreFetchResult<MediaAssetRecord | null>> {
  const res = await getDocumentByPath(`media/${mediaId}`);
  if (!res.ok) return { ok: false, data: null, error: res.error };
  if (!res.data) return { ok: true, data: null };

  return {
    ok: true,
    data: {
      id: res.data.id || mediaId,
      dataUrl: res.data.dataUrl || '',
      mimeType: res.data.mimeType || 'image/jpeg',
      fileName: res.data.fileName || '',
      folder: res.data.folder || 'uploads',
      uploadedBy: res.data.uploadedBy || '',
      uploaderId: res.data.uploaderId || undefined,
      orderId: res.data.orderId || undefined,
      storagePath: res.data.storagePath || undefined,
      sizeBytes: typeof res.data.sizeBytes === 'number' ? res.data.sizeBytes : undefined,
      createdAt: res.data.createdAt || new Date().toISOString(),
    },
  };
}

export async function deleteMediaFromFirestore(mediaId: string): Promise<boolean> {
  return deleteDocumentByPath(`media/${mediaId}`);
}

// ============================================================================
// 12. FIREBASE AUTHENTICATION ID TOKEN VERIFICATION (Identity Toolkit)
// ============================================================================
export interface VerifiedFirebaseTokenResult {
  ok: boolean;
  uid?: string;
  email?: string;
  emailVerified?: boolean;
  error?: string;
}

/**
 * Verifies a Firebase Authentication ID token server-side via Google Identity Toolkit
 * (accounts:lookup). Never logs tokens or sensitive user data.
 */
export async function verifyFirebaseAuthIdToken(
  idToken: string
): Promise<VerifiedFirebaseTokenResult> {
  if (!idToken || typeof idToken !== 'string' || idToken.trim().length < 20) {
    return { ok: false, error: 'Invalid verification token.' };
  }

  try {
    const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(API_KEY)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: idToken.trim() }),
    });

    if (!res.ok) {
      return { ok: false, error: 'Unable to verify authentication session.' };
    }

    const data: any = await res.json();
    const account = Array.isArray(data?.users) ? data.users[0] : null;
    if (!account || !account.localId || !account.email) {
      return { ok: false, error: 'Authentication account not found.' };
    }

    return {
      ok: true,
      uid: String(account.localId),
      email: String(account.email).trim().toLowerCase(),
      emailVerified: Boolean(account.emailVerified),
    };
  } catch {
    return { ok: false, error: 'Authentication verification service unavailable.' };
  }
}

