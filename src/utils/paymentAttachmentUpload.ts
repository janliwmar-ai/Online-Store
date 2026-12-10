import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { auth, storage } from '../firebase/config.ts';
import { Order, OrderPaymentAttachment, PaymentMethodConfig, User } from '../types/index.ts';
import { compressImageToDataUrl } from './mediaUpload.ts';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_PDF_MIME = 'application/pdf';

export const PAYMENT_PROOF_REQUIRED_MESSAGE =
  'Payment proof is required. Please upload a payment screenshot or take a photo of your payment confirmation before placing your order.';

export function requiresPaymentProof(
  paymentMethodOrConfig: string | PaymentMethodConfig | undefined | null
): boolean {
  if (paymentMethodOrConfig && typeof paymentMethodOrConfig === 'object') {
    return Boolean(paymentMethodOrConfig.requiresProof);
  }
  const normalized = String(paymentMethodOrConfig || 'cod').toLowerCase().trim();
  return normalized !== 'cod';
}

export function detectAllowedPaymentFile(file: File): {
  valid: boolean;
  fileType?: 'image' | 'pdf';
  mimeType?: string;
  error?: string;
} {
  if (!file || file.size <= 0) {
    return {
      valid: false,
      error: `Selected file "${file?.name || 'attachment'}" is empty. Please choose or take a valid payment proof photo.`,
    };
  }

  const rawType = (file.type || '').toLowerCase().trim();
  const lowerName = (file.name || '').toLowerCase().trim();

  if (rawType === ALLOWED_PDF_MIME || lowerName.endsWith('.pdf')) {
    return { valid: true, fileType: 'pdf', mimeType: ALLOWED_PDF_MIME };
  }

  if (
    ALLOWED_IMAGE_MIMES.has(rawType) ||
    /\.(jpe?g|png|webp)$/i.test(lowerName)
  ) {
    const resolvedMime =
      rawType === 'image/png' || lowerName.endsWith('.png')
        ? 'image/png'
        : rawType === 'image/webp' || lowerName.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    return { valid: true, fileType: 'image', mimeType: resolvedMime };
  }

  return {
    valid: false,
    error: `Unsupported file format ("${file.name}"). Please upload a JPG, JPEG, PNG, WEBP, or PDF payment proof.`,
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

function sanitizeStorageFileName(fileName: string): string {
  const cleaned = (fileName || 'receipt')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.slice(0, 100) || 'receipt';
}

export async function uploadPaymentAttachment(
  file: File,
  options: {
    userId?: string;
    userEmail?: string;
    orderId?: string;
  }
): Promise<OrderPaymentAttachment> {
  const check = detectAllowedPaymentFile(file);
  if (!check.valid || !check.fileType || !check.mimeType) {
    throw new Error(check.error || 'Unsupported file type.');
  }

  const uploadedAt = new Date().toISOString();
  const safeName = sanitizeStorageFileName(file.name);

  // 1. Try Firebase Storage first if user has an active Firebase Auth session and Storage bucket is active
  if (auth.currentUser && (options.userId || auth.currentUser.uid)) {
    try {
      const ownerSegment = options.userId || auth.currentUser.uid;
      const storagePath = `payment_proofs/${ownerSegment}/${Date.now()}-${safeName}`;
      const storageRef = ref(storage, storagePath);
      const snapshot = await uploadBytes(storageRef, file, {
        contentType: check.mimeType,
        customMetadata: {
          originalName: file.name,
          uploadedBy: options.userEmail || auth.currentUser.email || '',
          ...(options.orderId ? { orderId: options.orderId } : {}),
        },
      });
      const downloadUrl = await getDownloadURL(snapshot.ref);
      const attId = `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      return {
        id: attId,
        url: downloadUrl,
        downloadUrl,
        storagePath,
        storageProvider: 'firebase_storage',
        fileName: file.name,
        fileType: check.fileType,
        mimeType: check.mimeType,
        sizeBytes: file.size,
        uploadedAt,
        uploadedBy: options.userEmail,
        orderId: options.orderId,
      };
    } catch {
      // Firebase Storage bucket unavailable/unprovisioned — fall back seamlessly to permanent Cloud Firestore storage
    }
  }

  // 2. Permanent Cloud Firestore storage via authenticated POST /api/media/upload
  let dataUrl: string;
  if (check.fileType === 'pdf') {
    if (file.size > 680 * 1024) {
      throw new Error(
        `PDF "${file.name}" is too large (${Math.round(file.size / 1024)}KB). Please upload a PDF under 650KB or a screenshot image (JPG/PNG/WEBP).`
      );
    }
    dataUrl = await readFileAsDataUrl(file);
    if (!dataUrl.startsWith('data:application/pdf;base64,')) {
      const base64Part = dataUrl.split(',')[1] || '';
      dataUrl = `data:application/pdf;base64,${base64Part}`;
    }
  } else {
    dataUrl = await compressImageToDataUrl(file, 1400, 0.84);
  }

  const res = await fetch('/api/media/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(options.userId ? { 'x-user-id': options.userId } : {}),
      ...(options.userEmail ? { 'x-user-email': options.userEmail } : {}),
    },
    body: JSON.stringify({
      dataUrl,
      fileName: file.name,
      folder: 'payment_proofs',
      userId: options.userId,
      orderId: options.orderId,
    }),
  });

  const data = await res.json();
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || `Failed to upload "${file.name}" permanently.`);
  }

  return {
    id: data.id,
    mediaId: data.mediaId || data.id,
    url: data.url,
    downloadUrl: data.downloadUrl || `${data.url}?download=1`,
    storagePath: data.storagePath || `firestore://media/${data.id}`,
    storageProvider: 'firestore_media',
    fileName: data.fileName || file.name,
    fileType: data.fileType || check.fileType,
    mimeType: data.mimeType || check.mimeType,
    sizeBytes: data.sizeBytes || file.size,
    uploadedAt: data.uploadedAt || uploadedAt,
    uploadedBy: options.userEmail,
    orderId: options.orderId,
  };
}

export function normalizeOrderAttachments(order: Order): OrderPaymentAttachment[] {
  const results: OrderPaymentAttachment[] = [];
  const seen = new Set<string>();

  const rawList = Array.isArray(order.paymentAttachments) ? order.paymentAttachments : [];
  for (const att of rawList) {
    if (!att || (!att.url && !att.downloadUrl && !att.mediaId)) continue;
    const key = att.mediaId || att.id || att.url;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(att);
  }

  if (order.paymentProofUrl && order.paymentProofUrl.trim()) {
    const legacyUrl = order.paymentProofUrl.trim();
    const m =
      legacyUrl.match(/\/api\/media\/([a-zA-Z0-9_-]+)/) ||
      legacyUrl.match(/\/api\/orders\/[^/]+\/attachments\/([a-zA-Z0-9_-]+)/);
    const mediaId = m?.[1];
    const alreadyPresent =
      seen.has(legacyUrl) ||
      (mediaId ? seen.has(mediaId) : false) ||
      results.some((r) => r.url === legacyUrl || (mediaId && r.mediaId === mediaId));

    if (!alreadyPresent) {
      const isPdf = /\.pdf(\?|$)/i.test(legacyUrl);
      const protectedUrl = mediaId
        ? `/api/orders/${encodeURIComponent(order.id)}/attachments/${encodeURIComponent(mediaId)}`
        : legacyUrl;
      results.push({
        id: mediaId || `legacy-${order.id}`,
        mediaId,
        url: protectedUrl,
        downloadUrl: mediaId ? `${protectedUrl}?download=1` : legacyUrl,
        storagePath: mediaId ? `firestore://media/${mediaId}` : legacyUrl,
        storageProvider: mediaId ? 'firestore_media' : 'firebase_storage',
        fileName: `payment-receipt-${order.orderNumber}.${isPdf ? 'pdf' : 'png'}`,
        fileType: isPdf ? 'pdf' : 'image',
        mimeType: isPdf ? 'application/pdf' : 'image/png',
        uploadedAt: order.createdAt,
        uploadedBy: order.customerEmail,
        orderId: order.id,
      });
    }
  }

  return results;
}

export async function fetchAuthorizedAttachmentBlobUrl(
  attachment: OrderPaymentAttachment,
  orderId: string,
  requester: User | null
): Promise<{ blobUrl: string; mimeType: string }> {
  if (!requester) {
    throw new Error('Authentication required to view payment attachments.');
  }

  const endpoint =
    attachment.storageProvider === 'firebase_storage' && /^https?:\/\//i.test(attachment.url)
      ? attachment.url
      : attachment.mediaId
      ? `/api/orders/${encodeURIComponent(orderId)}/attachments/${encodeURIComponent(attachment.mediaId)}`
      : attachment.url;

  const isLocalApi = endpoint.startsWith('/api/');
  const headers: Record<string, string> = isLocalApi
    ? {
        'x-user-id': requester.id,
        'x-user-email': requester.email,
        ...(requester.role === 'admin'
          ? {
              'x-admin-id': requester.id,
              'x-admin-email': requester.email,
            }
          : {}),
      }
    : {};

  const res = await fetch(endpoint, {
    headers,
    cache: 'no-store',
  });

  if (!res.ok) {
    let errMsg = 'Attachment file is missing or inaccessible.';
    try {
      const errJson = await res.json();
      if (errJson?.error) errMsg = errJson.error;
    } catch {
      // Keep default error message
    }
    throw new Error(errMsg);
  }

  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  return {
    blobUrl,
    mimeType: blob.type || attachment.mimeType || 'image/jpeg',
  };
}
