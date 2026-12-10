import path from 'path';
import fs from 'fs';
import { Router, Request, Response } from 'express';
import { db, hashPassword, timingSafeStringEqual } from './db.ts';
import {
  persistMediaToFirestore,
  fetchMediaByIdFromFirestore,
  verifyFirebaseAuthIdToken,
  roundStockQty,
} from './firestoreClient.ts';
import {
  validateProductImageUrlFormat,
  parseProductVideoUrl,
  normalizeProductMedia,
  getProductPrimaryImage,
} from '../utils/productMedia.ts';
import { formatStockPackageDisplay } from '../utils/productPricing.ts';
import { validateMessengerUrl } from '../utils/storeSettings.ts';
import {
  findMatchingPaymentMethod,
  isPaymentMethodAllowedForCustomer,
  resolveCustomerAvailablePaymentMethods,
} from '../utils/paymentMethods.ts';
import { Order, OrderPaymentAttachment } from '../types/index.ts';

export const apiRouter = Router();

// In-memory LRU-like cache for immutable permanent cloud media assets served via /api/media/:id
const mediaMemoryCache = new Map<string, { buffer: Buffer; mimeType: string }>();

// Sliding-window in-memory rate limiter for authentication & password reset endpoints
const rateLimitStore = new Map<string, number[]>();
const RESET_VERIFY_MISMATCH_MESSAGE =
  'The information provided does not match our records. Please check your details and try again.';

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(
  bucket: string,
  key: string,
  maxAttempts: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const compositeKey = `${bucket}:${key}`;
  const cutoff = now - windowMs;

  // Periodic pruning to keep memory bounded
  if (rateLimitStore.size > 5000) {
    for (const [k, timestamps] of rateLimitStore.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) rateLimitStore.delete(k);
      else rateLimitStore.set(k, fresh);
    }
  }

  const existing = (rateLimitStore.get(compositeKey) || []).filter((t) => t > cutoff);
  if (existing.length >= maxAttempts) {
    const oldest = existing[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateLimitStore.set(compositeKey, existing);
    return { allowed: false, retryAfterSec };
  }

  existing.push(now);
  rateLimitStore.set(compositeKey, existing);
  return { allowed: true, retryAfterSec: 0 };
}

function getRequesterAdmin(req: Request) {
  const adminId =
    (req.headers['x-admin-id'] as string) ||
    req.body?.requesterAdminId ||
    req.body?.creatorAdminId ||
    req.body?.actorUid ||
    '';
  const adminEmail =
    (req.headers['x-admin-email'] as string) ||
    req.body?.requesterEmail ||
    req.body?.creatorEmail ||
    req.body?.actorEmail ||
    '';
  return { adminId: adminId.trim(), adminEmail: adminEmail.trim().toLowerCase() };
}

function requireActiveAdmin(req: Request, res: Response): { adminId: string; adminEmail: string } | null {
  const { adminId, adminEmail } = getRequesterAdmin(req);
  if (!db.isActiveAdmin(adminId, adminEmail)) {
    res.status(403).json({
      error: 'Administrator authorization required for this action.',
    });
    return null;
  }
  return { adminId, adminEmail };
}

// Ensure Cloud Firestore initial sync is fully resolved before handling API requests
apiRouter.use(async (req, res, next) => {
  try {
    await db.ready();
    // Prevent stale browser/CDN caching on dynamic database JSON endpoints (media sets its own immutable cache)
    if (!req.path.startsWith('/media/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
  } catch (err) {
    console.warn('db.ready() notice:', err);
  }
  next();
});

function getAuthenticatedAttachmentRequester(req: Request): {
  authorizedAdmin: boolean;
  userId: string;
  userEmail: string;
} {
  const { adminId, adminEmail } = getRequesterAdmin(req);
  const authorizedAdmin = db.isActiveAdmin(adminId, adminEmail);
  const userId = String(
    req.headers['x-user-id'] ||
      req.headers['x-customer-id'] ||
      adminId ||
      ''
  ).trim();
  const userEmail = String(
    req.headers['x-user-email'] ||
      req.headers['x-customer-email'] ||
      adminEmail ||
      ''
  )
    .trim()
    .toLowerCase();

  return { authorizedAdmin, userId, userEmail };
}

function canRequesterViewOrderAttachments(
  req: Request,
  order: { customerId: string; customerEmail: string }
): boolean {
  const { authorizedAdmin, userId, userEmail } = getAuthenticatedAttachmentRequester(req);
  if (authorizedAdmin) return true;
  if (!userId && !userEmail) return false;

  const account = userId ? db.getUserById(userId) : undefined;
  if (account && account.status !== 'inactive') {
    if (account.role === 'admin') return true;
    if (account.id === order.customerId) return true;
    if (
      order.customerEmail &&
      account.email.toLowerCase().trim() === order.customerEmail.toLowerCase().trim()
    ) {
      return true;
    }
  }
  return false;
}

function buildContentDisposition(disposition: 'inline' | 'attachment', rawName: string): string {
  const cleaned = (rawName || 'attachment').replace(/[\r\n]/g, ' ').trim() || 'attachment';
  const asciiFallback = cleaned
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/["\\;]/g, '_')
    .replace(/\s+/g, ' ')
    .trim() || 'attachment';
  const utf8Encoded = encodeURIComponent(cleaned).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`;
}

// --- Permanent Cloud Media Endpoints (Product Photos, Slideshow Images, Payment Proofs) ---
apiRouter.post('/media/upload', async (req, res) => {
  try {
    const { dataUrl, fileName, folder, orderId, userId: bodyUserId } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string') {
      return res.status(400).json({ error: 'File data is required.' });
    }

    const match = dataUrl.match(
      /^data:((?:image\/(?:jpeg|jpg|png|webp|gif))|application\/pdf);base64,([A-Za-z0-9+/=\r\n]+)$/i
    );
    if (!match) {
      return res.status(400).json({
        error: 'Unsupported file format. Please upload a JPG, JPEG, PNG, WEBP image or a PDF document.',
      });
    }

    if (dataUrl.length > 940000) {
      return res.status(400).json({
        error: 'Uploaded file exceeds maximum cloud storage chunk size (900KB). Please compress the file or upload a smaller image/PDF.',
      });
    }

    const rawMime = match[1].toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const base64Data = match[2].replace(/\s+/g, '');
    const mediaId = `med-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    const normalizedFolder = typeof folder === 'string' && folder.trim() ? folder.trim().slice(0, 60) : 'uploads';
    const { authorizedAdmin, userId: headerUserId, userEmail } = getAuthenticatedAttachmentRequester(req);
    const uploaderId = headerUserId || (typeof bodyUserId === 'string' ? bodyUserId.trim() : '');
    const uploadedBy =
      (req.headers['x-admin-email'] as string) ||
      (req.headers['x-user-email'] as string) ||
      'user';

    if (normalizedFolder === 'hero') {
      const { adminId, adminEmail } = getRequesterAdmin(req);
      if (!db.isSuperAdmin(adminId, adminEmail)) {
        return res.status(403).json({
          error: 'Access denied. Only the Super Administrator can upload Hero Showcase media.',
        });
      }
    }

    if (normalizedFolder === 'payment_qr' && !authorizedAdmin) {
      return res.status(403).json({
        error: 'Access denied. Only authorized administrators can upload payment QR or instruction images.',
      });
    }

    if (normalizedFolder === 'categories' && !authorizedAdmin) {
      return res.status(403).json({
        error: 'Access denied. Only authorized administrators can upload category images.',
      });
    }

    if (normalizedFolder === 'payment_proofs' && !authorizedAdmin) {
      const uploaderAccount = uploaderId ? db.getUserById(uploaderId) : undefined;
      if (!uploaderAccount || uploaderAccount.status === 'inactive') {
        return res.status(401).json({
          error: 'Please log in with an active customer account to upload payment attachments.',
        });
      }
    }

    const cleanFileName =
      typeof fileName === 'string' && fileName.trim()
        ? fileName.trim().slice(0, 160)
        : `attachment.${mimeType === 'application/pdf' ? 'pdf' : 'jpg'}`;
    const sizeBytes = Buffer.byteLength(base64Data, 'base64');
    const storagePath = `firestore://media/${mediaId}`;
    const createdAt = new Date().toISOString();

    const saved = await persistMediaToFirestore({
      id: mediaId,
      dataUrl: `data:${mimeType};base64,${base64Data}`,
      mimeType,
      fileName: cleanFileName,
      folder: normalizedFolder,
      uploadedBy: userEmail || uploadedBy,
      uploaderId: uploaderId || undefined,
      orderId: typeof orderId === 'string' && orderId.trim() ? orderId.trim().slice(0, 128) : undefined,
      storagePath,
      sizeBytes,
      createdAt,
    });

    if (!saved) {
      return res.status(500).json({ error: 'Failed to store uploaded file in Cloud Firestore.' });
    }

    // Warm in-memory cache only for public non-private folders
    if (normalizedFolder !== 'payment_proofs') {
      mediaMemoryCache.set(mediaId, {
        buffer: Buffer.from(base64Data, 'base64'),
        mimeType,
      });
      if (mediaMemoryCache.size > 100) {
        const oldestKey = mediaMemoryCache.keys().next().value;
        if (oldestKey) mediaMemoryCache.delete(oldestKey);
      }
    }

    const fileType: 'image' | 'pdf' = mimeType === 'application/pdf' ? 'pdf' : 'image';
    const mediaUrl = `/api/media/${mediaId}`;

    res.status(201).json({
      success: true,
      id: mediaId,
      mediaId,
      url: mediaUrl,
      downloadUrl: `${mediaUrl}?download=1`,
      storagePath,
      storageProvider: 'firestore_media',
      fileName: cleanFileName,
      fileType,
      mimeType,
      sizeBytes,
      uploadedAt: createdAt,
      uploadedBy: userEmail || uploadedBy,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'File upload failed.' });
  }
});

apiRouter.get('/media/:id', async (req, res) => {
  try {
    const mediaId = req.params.id;
    if (!/^[a-zA-Z0-9_\-]+$/.test(mediaId)) {
      return res.status(400).json({ error: 'Invalid media ID.' });
    }

    const result = await fetchMediaByIdFromFirestore(mediaId);
    if (!result.ok || !result.data || !result.data.dataUrl) {
      return res.status(404).json({ error: 'Media asset not found or inaccessible.' });
    }

    const asset = result.data;

    // Enforce strict authentication & ownership/admin RBAC on private customer payment proofs
    if (asset.folder === 'payment_proofs') {
      const linkedOrder = asset.orderId
        ? db.getOrderById(asset.orderId)
        : db.getOrders().find(
            (o) =>
              o.paymentProofUrl?.includes(mediaId) ||
              (o.paymentAttachments || []).some((a) => a.mediaId === mediaId || a.id === mediaId)
          );

      let authorized = false;
      if (linkedOrder) {
        authorized = canRequesterViewOrderAttachments(req, linkedOrder);
      } else {
        const { authorizedAdmin, userId, userEmail } = getAuthenticatedAttachmentRequester(req);
        if (authorizedAdmin) {
          authorized = true;
        } else if (userId) {
          const account = db.getUserById(userId);
          const uploaderEmail = asset.uploadedBy ? asset.uploadedBy.toLowerCase().trim() : '';
          if (account && account.status !== 'inactive') {
            authorized =
              account.id === asset.uploaderId ||
              (Boolean(uploaderEmail) && account.email.toLowerCase().trim() === uploaderEmail) ||
              (Boolean(userEmail) && Boolean(uploaderEmail) && userEmail === uploaderEmail);
          }
        }
      }

      if (!authorized) {
        return res.status(403).json({
          error: 'Authentication and authorization required to view customer payment attachments.',
        });
      }
    } else {
      const cached = mediaMemoryCache.get(mediaId);
      if (cached) {
        res.setHeader('Content-Type', cached.mimeType);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        return res.send(cached.buffer);
      }
    }

    const match = asset.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      return res.status(404).json({ error: 'Corrupted media asset.' });
    }

    const mimeType = match[1] || asset.mimeType || 'image/jpeg';
    const buffer = Buffer.from(match[2], 'base64');

    if (asset.folder !== 'payment_proofs') {
      mediaMemoryCache.set(mediaId, { buffer, mimeType });
      if (mediaMemoryCache.size > 100) {
        const oldestKey = mediaMemoryCache.keys().next().value;
        if (oldestKey) mediaMemoryCache.delete(oldestKey);
      }
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'private, no-store');
      const disposition = req.query.download === '1' ? 'attachment' : 'inline';
      res.setHeader(
        'Content-Disposition',
        buildContentDisposition(disposition, asset.fileName || `attachment-${mediaId}`)
      );
    }

    res.setHeader('Content-Type', mimeType);
    return res.send(buffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load media asset.' });
  }
});

// --- Auth Endpoints ---
apiRouter.get('/auth/me/:id', async (req, res) => {
  try {
    await db.ensureFreshSync();
    const user = db.getUserById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }
    const { passwordHash: _, ...safeUser } = user;
    res.json({ success: true, user: safeUser });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch account.' });
  }
});

apiRouter.post('/auth/register', async (req, res) => {
  try {
    const { name, email, password, phone, address, city, province, postalCode } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    await db.ensureFreshSync(0);
    const existing = db.getUserByEmail(cleanEmail);
    if (existing) {
      return res.status(400).json({ error: 'An account with this email address already exists.' });
    }

    const user = await db.createUser({
      name: name.trim(),
      email: cleanEmail,
      password,
      role: 'customer',
      phone: phone || '',
      address: address || '',
      city: city || '',
      province: province || '',
      postalCode: postalCode || '',
      status: 'active',
    });

    res.json({ success: true, user });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Registration failed.' });
  }
});

apiRouter.post('/auth/login', async (req, res) => {
  try {
    const clientIp = getClientIp(req);
    const ipLimit = checkRateLimit('login_ip', clientIp, 25, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      return res.status(429).json({
        error: 'Too many sign-in attempts. Please wait a few minutes before trying again.',
      });
    }

    const { email, password, firebaseIdToken } = req.body || {};
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password ||
      email.length > 200 ||
      password.length > 256
    ) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    await db.ensureFreshSync(3000);
    let user = db.getUserByEmail(cleanEmail);
    if (!user) {
      await db.syncFromFirestore();
      user = db.getUserByEmail(cleanEmail);
    }

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (user.status === 'inactive') {
      return res.status(403).json({ error: 'This account has been deactivated. Please contact support.' });
    }

    let authenticatedViaFirebase = false;
    if (typeof firebaseIdToken === 'string' && firebaseIdToken.trim().length >= 20) {
      const verified = await verifyFirebaseAuthIdToken(firebaseIdToken);
      if (verified.ok && verified.email === cleanEmail) {
        authenticatedViaFirebase = true;
      }
    }

    if (authenticatedViaFirebase) {
      // Once authenticated via Firebase Auth, ensure no legacy customer password hash remains stored in Firestore
      if (user.role === 'customer' && user.passwordHash) {
        await db.updateUser(user.id, { passwordHash: '' });
      }
    } else {
      const inputHash = hashPassword(password);
      if (!user.passwordHash || !timingSafeStringEqual(user.passwordHash, inputHash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
    }

    const { passwordHash: _, ...safeUser } = user;
    res.json({ success: true, user: safeUser });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Login failed.' });
  }
});

apiRouter.post('/auth/google-login', async (req, res) => {
  try {
    const { uid, email, name } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Google account email is required.' });
    }

    await db.ensureFreshSync(0);
    const safeUser = await db.upsertGoogleUser({ uid, email, name });
    res.json({ success: true, user: safeUser });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Google authentication failed.' });
  }
});

// Disabled legacy direct password reset endpoint: customers must verify account info + Firebase email link first
apiRouter.post('/auth/reset-password', (_req, res) => {
  return res.status(403).json({
    error:
      'Direct password reset is disabled. Please verify your registered account information and complete email verification first.',
  });
});

// Step 1 of Secure Password Reset: Verify Email + Contact Number + (Postal Code OR City) against same customer account
apiRouter.post('/auth/password-reset/verify', async (req, res) => {
  try {
    const clientIp = getClientIp(req);
    const ipLimit = checkRateLimit('pwd_reset_verify_ip', clientIp, 5, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      return res.status(429).json({
        error: 'Too many verification attempts. Please wait a few minutes before trying again.',
      });
    }

    const { email, phone, location } = req.body || {};
    if (
      typeof email !== 'string' ||
      typeof phone !== 'string' ||
      typeof location !== 'string' ||
      !email.trim() ||
      !phone.trim() ||
      !location.trim()
    ) {
      return res.status(400).json({
        error: 'Please provide your registered email address, contact number, and postal code or city.',
      });
    }

    if (email.length > 200 || phone.length > 40 || location.length > 120) {
      return res.status(400).json({ error: RESET_VERIFY_MISMATCH_MESSAGE });
    }

    const cleanEmail = email.trim().toLowerCase();
    const emailLimit = checkRateLimit('pwd_reset_verify_email', cleanEmail, 5, 15 * 60 * 1000);
    if (!emailLimit.allowed) {
      res.setHeader('Retry-After', String(emailLimit.retryAfterSec));
      return res.status(429).json({
        error: 'Too many verification attempts. Please wait a few minutes before trying again.',
      });
    }

    await db.ensureFreshSync(0);
    const verification = db.verifyCustomerResetIdentity({
      email: cleanEmail,
      phone,
      location,
    });

    if (!verification.matched || !verification.userId) {
      return res.status(400).json({ error: RESET_VERIFY_MISMATCH_MESSAGE });
    }

    await db.recordAudit({
      adminEmail: 'system',
      action: 'PASSWORD_RESET_IDENTITY_VERIFIED',
      details: `Customer account (${verification.userId}) passed identity verification; awaiting Firebase email verification.`,
      targetType: 'CUSTOMER',
      targetId: verification.userId,
    });

    return res.json({
      success: true,
      verified: true,
    });
  } catch {
    return res.status(500).json({
      error: 'Unable to verify account details right now. Please try again shortly.',
    });
  }
});

// Step 3 Finalization: Strictly requires a valid Firebase Authentication ID token issued AFTER confirmPasswordReset
apiRouter.post('/auth/password-reset/finalize', async (req, res) => {
  try {
    const clientIp = getClientIp(req);
    const ipLimit = checkRateLimit('pwd_reset_finalize_ip', clientIp, 10, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests. Please wait a few minutes before trying again.',
      });
    }

    const { firebaseIdToken } = req.body || {};
    if (typeof firebaseIdToken !== 'string' || firebaseIdToken.trim().length < 20) {
      return res.status(401).json({
        error: 'Verified email authentication is required to complete password reset.',
      });
    }

    const verified = await verifyFirebaseAuthIdToken(firebaseIdToken);
    if (!verified.ok || !verified.email) {
      return res.status(401).json({
        error: 'Unable to verify your password reset session. Please request a new reset link.',
      });
    }

    await db.ensureFreshSync(0);
    await db.finalizeFirebasePasswordReset(verified.email);

    return res.json({
      success: true,
      message: 'Your password has been updated successfully.',
    });
  } catch {
    return res.status(500).json({
      error: 'Unable to complete password reset synchronization. Please try signing in.',
    });
  }
});

apiRouter.put('/auth/profile', async (req, res) => {
  try {
    const { id, name, phone, address, city, province, postalCode } = req.body;
    if (!id) {
      return res.status(400).json({ error: 'User ID is required.' });
    }

    await db.ensureFreshSync(3000);
    // Customer profile updates are strictly scoped to personal contact/delivery fields; payment permissions cannot be self-modified
    const updated = await db.updateUser(id, {
      name,
      phone,
      address,
      city,
      province,
      postalCode,
    });

    if (!updated) {
      return res.status(404).json({ error: 'User not found.' });
    }

    res.json({ success: true, user: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Profile update failed.' });
  }
});

// --- Customer Available Payment Methods (Checkout) ---
apiRouter.get('/checkout/payment-methods', async (req, res) => {
  try {
    await db.ensureFreshSync(2000);
    const settings = db.getSettings();
    const customerId = String(
      req.query.customerId || req.headers['x-user-id'] || req.headers['x-customer-id'] || ''
    ).trim();

    let customerUser = customerId ? db.getUserById(customerId) : undefined;
    if (customerId && !customerUser) {
      await db.syncFromFirestore();
      customerUser = db.getUserById(customerId);
    }

    if (customerId && (!customerUser || customerUser.status === 'inactive')) {
      return res.status(403).json({
        error: 'Customer account not found or inactive.',
        paymentMethods: [],
        codEnabled: false,
      });
    }

    const available = resolveCustomerAvailablePaymentMethods(settings, customerUser || null);
    return res.json({
      success: true,
      authenticated: Boolean(customerUser),
      codEnabled: Boolean(customerUser?.codEnabled === true),
      paymentMethods: available,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to load checkout payment methods.' });
  }
});

// --- Account Management Endpoints (Customer & Admin) ---
apiRouter.post('/auth/change-email', async (req, res) => {
  try {
    const { id, currentPassword, newEmail, skipPasswordCheck } = req.body;
    if (!id || !newEmail) {
      return res.status(400).json({ error: 'User ID and new email address are required.' });
    }
    if (!skipPasswordCheck && !currentPassword) {
      return res.status(400).json({ error: 'Current password is required to verify identity.' });
    }

    await db.ensureFreshSync(0);
    const updatedUser = await db.changeUserEmail(id, currentPassword || '', newEmail, !!skipPasswordCheck);
    res.json({ success: true, user: updatedUser, message: 'Email address updated successfully.' });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update email address.' });
  }
});

apiRouter.post('/auth/change-password', async (req, res) => {
  try {
    const { id, currentPassword, newPassword } = req.body;
    if (!id || !currentPassword || !newPassword) {
      return res.status(400).json({ error: 'User ID, current password, and new password are required.' });
    }

    await db.ensureFreshSync(0);
    await db.changeUserPassword(id, currentPassword, newPassword);
    res.json({ success: true, message: 'Password changed successfully.' });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to change password.' });
  }
});

// --- Manage Administrator Accounts Endpoints ---
apiRouter.get('/admin/administrators', async (_req, res) => {
  try {
    await db.ensureFreshSync();
    const admins = db.getAdministrators();
    res.json(admins);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch administrator accounts.' });
  }
});

apiRouter.post('/admin/administrators', async (req, res) => {
  try {
    await db.ensureFreshSync(0);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const { fullName, email, password, adminRole } = req.body;
    if (!fullName || !email || !password) {
      return res.status(400).json({ error: 'Full name, email address, and password are required.' });
    }

    const adminRecord = await db.createAdministrator({
      name: fullName,
      email,
      password,
      adminRole: adminRole || 'admin',
      creatorAdminId: actor.adminId || 'system',
      creatorEmail: actor.adminEmail || 'admin@luminaclean.com',
    });

    res.status(201).json({ success: true, administrator: adminRecord });
  } catch (err: any) {
    const status = err.message?.includes('Access denied') ? 403 : 400;
    res.status(status).json({ error: err.message || 'Failed to create administrator account.' });
  }
});

apiRouter.patch('/admin/administrators/:id', async (req, res) => {
  try {
    await db.ensureFreshSync(0);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const { name, fullName, phone, adminRole, status, accountStatus, email } = req.body;
    const updated = await db.updateAdministrator(
      req.params.id,
      {
        name: name || fullName,
        phone,
        adminRole,
        status: status || accountStatus,
        email,
      },
      actor.adminId,
      actor.adminEmail
    );

    res.json({ success: true, administrator: updated });
  } catch (err: any) {
    const status = err.message?.includes('Access denied') ? 403 : 400;
    res.status(status).json({ error: err.message || 'Failed to update administrator account.' });
  }
});

apiRouter.post('/admin/administrators/:id/reset-password', async (req, res) => {
  try {
    await db.ensureFreshSync(0);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }

    await db.resetAdministratorPassword(req.params.id, newPassword, actor.adminId, actor.adminEmail);
    res.json({ success: true, message: 'Administrator password reset successfully.' });
  } catch (err: any) {
    const status = err.message?.includes('Access denied') ? 403 : 400;
    res.status(status).json({ error: err.message || 'Failed to reset administrator password.' });
  }
});

apiRouter.delete('/admin/administrators/:id', async (req, res) => {
  try {
    await db.ensureFreshSync(0);
    const { adminId, adminEmail } = getRequesterAdmin(req);
    const result = await db.deleteAdministrator(req.params.id, adminId, adminEmail);
    res.json(result);
  } catch (err: any) {
    const status = err.message?.includes('Access denied') ? 403 : 400;
    res.status(status).json({ error: err.message || 'Failed to delete administrator account.' });
  }
});

apiRouter.delete('/admin/customers/:id', async (req, res) => {
  try {
    await db.ensureFreshSync(0);
    const { adminId, adminEmail } = getRequesterAdmin(req);
    const result = await db.deleteCustomer(req.params.id, adminId, adminEmail);
    res.json(result);
  } catch (err: any) {
    const status = err.message?.includes('Access denied') ? 403 : 400;
    res.status(status).json({ error: err.message || 'Failed to delete customer account.' });
  }
});

apiRouter.delete('/admin/users/:id', async (req, res) => {
  try {
    await db.ensureFreshSync(0);
    const { adminId, adminEmail } = getRequesterAdmin(req);
    const accountType = req.query.accountType || req.body?.accountType;

    const user = db.getUserById(req.params.id);
    if (user?.role === 'admin' || accountType === 'administrator') {
      const result = await db.deleteAdministrator(req.params.id, adminId, adminEmail);
      return res.json(result);
    } else {
      const result = await db.deleteCustomer(req.params.id, adminId, adminEmail);
      return res.json(result);
    }
  } catch (err: any) {
    const status = err.message?.includes('Access denied') ? 403 : 400;
    res.status(status).json({ error: err.message || 'Failed to delete account.' });
  }
});

apiRouter.get('/admin/all-users', async (_req, res) => {
  try {
    await db.ensureFreshSync();
    const allUsers = db.getUsers();
    const formatted = allUsers.map((u) => {
      const accountType =
        u.role === 'admin'
          ? u.adminRole === 'super_admin'
            ? 'Super Administrator'
            : 'Administrator'
          : 'Customer';
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        adminRole: u.adminRole,
        accountType,
        status: u.status,
        phone: u.phone || '',
        address: u.address || '',
        createdAt: u.createdAt,
        updatedAt: u.updatedAt || u.createdAt,
      };
    });
    res.json(formatted);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch users list.' });
  }
});

apiRouter.get('/admin/activity-logs', async (_req, res) => {
  try {
    await db.ensureFreshSync();
    res.json(db.getAuditLogs());
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch activity logs.' });
  }
});

// --- Products Endpoints ---
apiRouter.get('/products', async (req, res) => {
  try {
    await db.ensureFreshSync();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const includeInactive = req.query.admin === 'true';
    res.json(db.getProducts(includeInactive));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch products.' });
  }
});

apiRouter.get('/products/:id', async (req, res) => {
  try {
    await db.ensureFreshSync();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const product = db.getProductById(req.params.id);
    const includeInactive = req.query.admin === 'true';
    if (!product || (!includeInactive && !db.isProductVisibleToPublic(product))) {
      return res.status(404).json({ error: 'This product is no longer available.' });
    }
    res.json(product);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch product.' });
  }
});

apiRouter.get('/products/:id/og-image', async (req, res) => {
  try {
    await db.ensureFreshSync();
    const product = db.getProductById(req.params.id);
    const primaryImage = product && product.status !== 'inactive' ? getProductPrimaryImage(product) : '';

    if (primaryImage) {
      const dataMatch = primaryImage.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/i);
      if (dataMatch) {
        const mimeType = dataMatch[1];
        const buffer = Buffer.from(dataMatch[2], 'base64');
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return res.status(200).send(buffer);
      }
      if (/^https?:\/\//i.test(primaryImage)) {
        return res.redirect(302, primaryImage);
      }
      if (primaryImage.startsWith('/')) {
        const localAssetPath = path.resolve(process.cwd(), 'public', primaryImage.replace(/^\/+/, ''));
        if (fs.existsSync(localAssetPath) && fs.statSync(localAssetPath).isFile()) {
          return res.sendFile(localAssetPath);
        }
        return res.redirect(302, primaryImage);
      }
    }

    const fallbackLogoPath = path.resolve(
      process.cwd(),
      'public',
      'assets/aistudio/bubbleogo.png_2K_20261020144829_db75bb48.jpg'
    );
    if (fs.existsSync(fallbackLogoPath)) {
      return res.sendFile(fallbackLogoPath);
    }
    return res.status(404).send('Image not found');
  } catch (err: any) {
    return res.status(500).send(err.message || 'Failed to load product preview image.');
  }
});

function validateSubmittedProductMedia(body: any): {
  ok: boolean;
  error?: string;
  image?: string;
  mainImage?: string;
  images?: string[];
  videoUrl?: string;
} {
  const rawImages: unknown[] = Array.isArray(body?.images) ? body.images : [];
  if (rawImages.length > 20) {
    return { ok: false, error: 'You can attach up to 20 photos per product.' };
  }

  const candidateUrls: string[] = [];
  for (const item of rawImages) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const check = validateProductImageUrlFormat(trimmed);
    if (!check.valid) {
      return { ok: false, error: check.error || 'One or more product photo URLs are invalid.' };
    }
    candidateUrls.push(check.normalized);
  }

  const rawMain = typeof body?.mainImage === 'string' ? body.mainImage.trim() : '';
  if (rawMain) {
    const checkMain = validateProductImageUrlFormat(rawMain);
    if (!checkMain.valid) {
      return { ok: false, error: checkMain.error || 'The selected main product photo URL is invalid.' };
    }
  }

  const rawLegacyImage = typeof body?.image === 'string' ? body.image.trim() : '';
  if (rawLegacyImage) {
    const checkImg = validateProductImageUrlFormat(rawLegacyImage);
    if (!checkImg.valid) {
      return { ok: false, error: checkImg.error || 'The product photo URL is invalid.' };
    }
  }

  const normalizedMedia = normalizeProductMedia({
    image: rawLegacyImage,
    mainImage: rawMain,
    images: candidateUrls,
  });

  if (normalizedMedia.images.length === 0) {
    return { ok: false, error: 'Please add at least one valid product photo.' };
  }

  const rawVideo = typeof body?.videoUrl === 'string' ? body.videoUrl.trim() : '';
  const videoParsed = parseProductVideoUrl(rawVideo);
  if (!videoParsed.valid) {
    return { ok: false, error: videoParsed.error || 'Invalid Product Video URL.' };
  }

  return {
    ok: true,
    image: normalizedMedia.image,
    mainImage: normalizedMedia.mainImage,
    images: normalizedMedia.images,
    videoUrl: videoParsed.isEmpty ? '' : videoParsed.originalUrl || rawVideo,
  };
}

function validateSubmittedPackageSize(body: any): {
  ok: boolean;
  error?: string;
  packageQuantity?: number;
  packageUnit?: string;
} {
  const rawQty = body?.packageQuantity;
  if (rawQty === undefined || rawQty === null || rawQty === '') {
    return { ok: true, packageQuantity: undefined, packageUnit: undefined };
  }

  const parsedQty = Number(rawQty);
  if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
    return {
      ok: false,
      error: 'Product Quantity / Package Size must be a numerical value greater than 0.',
    };
  }

  const rawUnit = typeof body?.packageUnit === 'string' ? body.packageUnit.trim() : '';
  if (!rawUnit) {
    return {
      ok: false,
      error: 'Please select a Unit of Measurement for Product Quantity / Package Size.',
    };
  }
  if (rawUnit.length > 50) {
    return {
      ok: false,
      error: 'Package Size Unit of Measurement must be 50 characters or fewer.',
    };
  }

  return {
    ok: true,
    packageQuantity: Math.round(parsedQty * 10000) / 10000,
    packageUnit: rawUnit,
  };
}

apiRouter.post('/products/sku/generate', async (req, res) => {
  try {
    await db.ensureFreshSync(3000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    const description = typeof req.body?.description === 'string' ? req.body.description : '';
    const excludeProductId =
      typeof req.body?.excludeProductId === 'string' && req.body.excludeProductId.trim()
        ? req.body.excludeProductId.trim()
        : undefined;

    const sku = await db.generateUniqueSkuFromFirestore(name, description, excludeProductId);
    res.json({ sku });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to generate unique SKU.' });
  }
});

apiRouter.post('/products/sku/validate', async (req, res) => {
  try {
    await db.ensureFreshSync(3000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const rawSku = typeof req.body?.sku === 'string' ? req.body.sku : '';
    const excludeProductId =
      typeof req.body?.excludeProductId === 'string' && req.body.excludeProductId.trim()
        ? req.body.excludeProductId.trim()
        : undefined;

    const result = await db.validateSkuAvailability(rawSku, excludeProductId);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to validate SKU.' });
  }
});

apiRouter.post('/products', async (req, res) => {
  try {
    await db.ensureFreshSync(3000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const mediaCheck = validateSubmittedProductMedia(req.body);
    if (!mediaCheck.ok) {
      return res.status(400).json({ error: mediaCheck.error });
    }

    const packageSizeCheck = validateSubmittedPackageSize(req.body);
    if (!packageSizeCheck.ok) {
      return res.status(400).json({ error: packageSizeCheck.error });
    }

    const rawStock = req.body?.stock;
    const parsedStock = rawStock === undefined || rawStock === null || rawStock === '' ? 0 : Number(rawStock);
    if (!Number.isFinite(parsedStock) || parsedStock < 0) {
      return res.status(400).json({ error: 'Stock Quantity (QTY) must be zero or a positive number.' });
    }

    const product = await db.addProduct({
      ...req.body,
      stock: roundStockQty(parsedStock),
      image: mediaCheck.image!,
      mainImage: mediaCheck.mainImage!,
      images: mediaCheck.images!,
      videoUrl: mediaCheck.videoUrl || undefined,
      packageQuantity: packageSizeCheck.packageQuantity,
      packageUnit: packageSizeCheck.packageUnit,
    });
    await db.recordAudit({
      adminEmail: actor.adminEmail || 'admin',
      action: 'PRODUCT_CREATED',
      details: `Created new product "${product.name}" (SKU: ${product.sku}, Stock: ${product.stock}, Price: ₱${product.price})`,
      targetType: 'PRODUCT',
      targetId: product.id,
    });

    res.status(201).json(product);
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    res.status(status).json({ error: err.message || 'Failed to create product.' });
  }
});

apiRouter.post('/products/:id/duplicate', async (req, res) => {
  try {
    await db.ensureFreshSync(3000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const source = db.getProductById(req.params.id);
    if (!source) {
      return res.status(404).json({ error: 'Original product not found.' });
    }

    const duplicated = await db.duplicateProduct(source.id);
    if (!duplicated) {
      return res.status(404).json({ error: 'Original product not found.' });
    }

    await db.recordAudit({
      adminEmail: actor.adminEmail || 'admin',
      action: 'PRODUCT_DUPLICATED',
      details: `Duplicated product "${source.name}" (${source.sku}) into draft "${duplicated.name}" (ID: ${duplicated.id}, SKU: ${duplicated.sku}, Stock: 0, Status: Draft/Inactive)`,
      targetType: 'PRODUCT',
      targetId: duplicated.id,
    });

    res.status(201).json(duplicated);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to duplicate product.' });
  }
});

apiRouter.put('/products/:id', async (req, res) => {
  try {
    await db.ensureFreshSync(3000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const mediaCheck = validateSubmittedProductMedia(req.body);
    if (!mediaCheck.ok) {
      return res.status(400).json({ error: mediaCheck.error });
    }

    const packageSizeCheck = validateSubmittedPackageSize(req.body);
    if (!packageSizeCheck.ok) {
      return res.status(400).json({ error: packageSizeCheck.error });
    }

    let sanitizedStockUpdate: number | undefined = undefined;
    if (req.body?.stock !== undefined && req.body?.stock !== null && req.body?.stock !== '') {
      const parsedStock = Number(req.body.stock);
      if (!Number.isFinite(parsedStock) || parsedStock < 0) {
        return res.status(400).json({ error: 'Stock Quantity (QTY) must be zero or a positive number.' });
      }
      sanitizedStockUpdate = roundStockQty(parsedStock);
    }

    const updated = await db.updateProduct(
      req.params.id,
      {
        ...req.body,
        ...(sanitizedStockUpdate !== undefined ? { stock: sanitizedStockUpdate } : {}),
        image: mediaCheck.image!,
        mainImage: mediaCheck.mainImage!,
        images: mediaCheck.images!,
        videoUrl: mediaCheck.videoUrl,
        packageQuantity: packageSizeCheck.packageQuantity ?? null,
        packageUnit: packageSizeCheck.packageUnit ?? '',
      },
      actor.adminEmail || 'admin'
    );
    if (!updated) return res.status(404).json({ error: 'Product not found.' });

    await db.recordAudit({
      adminEmail: actor.adminEmail || 'admin',
      action: 'PRODUCT_UPDATED',
      details: `Updated product "${updated.name}" (SKU: ${updated.sku}, Price: ₱${updated.price}, Stock: ${updated.stock}, Status: ${updated.status})`,
      targetType: 'PRODUCT',
      targetId: updated.id,
    });

    res.json(updated);
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    res.status(status).json({ error: err.message || 'Failed to update product.' });
  }
});

apiRouter.delete('/products/:id', async (req, res) => {
  try {
    await db.ensureFreshSync(3000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const prod = db.getProductById(req.params.id);
    const success = await db.deleteProduct(req.params.id);

    if (prod) {
      await db.recordAudit({
        adminEmail: actor.adminEmail || 'admin',
        action: 'PRODUCT_DELETED',
        details: `Deleted product "${prod.name}" (SKU: ${prod.sku})`,
        targetType: 'PRODUCT',
        targetId: req.params.id,
      });
    }

    res.json({ success });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to delete product.' });
  }
});

// --- Categories Endpoints ---
function validateCategoryPayload(body: any, requireName: boolean): {
  ok: boolean;
  error?: string;
  data?: {
    name?: string;
    description?: string;
    imageUrl?: string;
    imageStoragePath?: string;
    status?: 'active' | 'hidden';
  };
} {
  const payload: {
    name?: string;
    description?: string;
    imageUrl?: string;
    imageStoragePath?: string;
    status?: 'active' | 'hidden';
  } = {};

  if (requireName || body?.name !== undefined) {
    if (typeof body?.name !== 'string' || !body.name.trim()) {
      return { ok: false, error: 'Category name is required.' };
    }
    const trimmedName = body.name.trim();
    if (trimmedName.length > 150) {
      return { ok: false, error: 'Category name must be 150 characters or fewer.' };
    }
    payload.name = trimmedName;
  }

  if (body?.description !== undefined) {
    if (typeof body.description !== 'string') {
      return { ok: false, error: 'Category description must be text.' };
    }
    payload.description = body.description.trim().slice(0, 2000);
  }

  if (body?.imageUrl !== undefined) {
    if (typeof body.imageUrl !== 'string') {
      return { ok: false, error: 'Category image URL must be text.' };
    }
    const rawImg = body.imageUrl.trim();
    if (rawImg) {
      const check = validateProductImageUrlFormat(rawImg);
      if (!check.valid) {
        return { ok: false, error: check.error || 'Invalid category image URL.' };
      }
      payload.imageUrl = check.normalized;
    } else {
      payload.imageUrl = '';
      payload.imageStoragePath = '';
    }
  }

  if (body?.imageStoragePath !== undefined && payload.imageUrl !== '') {
    if (typeof body.imageStoragePath === 'string') {
      payload.imageStoragePath = body.imageStoragePath.trim().slice(0, 500);
    }
  }

  if (body?.status !== undefined) {
    if (body.status !== 'active' && body.status !== 'hidden') {
      return { ok: false, error: 'Category status must be active or hidden.' };
    }
    payload.status = body.status;
  }

  return { ok: true, data: payload };
}

apiRouter.get('/categories', async (req, res) => {
  try {
    await db.ensureFreshSync();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (req.query.admin === 'true') {
      const actor = requireActiveAdmin(req, res);
      if (!actor) return;
      return res.json(db.getCategories(true));
    }
    return res.json(db.getCategories(false));
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch categories.' });
  }
});

apiRouter.post('/categories', async (req, res) => {
  try {
    await db.ensureFreshSync(3000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const validation = validateCategoryPayload(req.body, true);
    if (!validation.ok || !validation.data?.name) {
      return res.status(400).json({ error: validation.error || 'Invalid category data.' });
    }

    const newCat = await db.addCategory({
      name: validation.data.name,
      description: validation.data.description,
      imageUrl: validation.data.imageUrl,
      imageStoragePath: validation.data.imageStoragePath,
      status: validation.data.status || 'active',
      adminEmail: actor.adminEmail,
    });
    return res.status(201).json(newCat);
  } catch (err: any) {
    const status = err?.statusCode || 500;
    return res.status(status).json({ error: err.message || 'Failed to create category.' });
  }
});

apiRouter.put('/categories/:id', async (req, res) => {
  try {
    await db.ensureFreshSync(3000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const validation = validateCategoryPayload(req.body, false);
    if (!validation.ok || !validation.data) {
      return res.status(400).json({ error: validation.error || 'Invalid category data.' });
    }

    const updated = await db.updateCategory(req.params.id, {
      ...validation.data,
      adminEmail: actor.adminEmail,
    });
    if (!updated) return res.status(404).json({ error: 'Category not found.' });
    return res.json(updated);
  } catch (err: any) {
    const status = err?.statusCode || 500;
    return res.status(status).json({ error: err.message || 'Failed to update category.' });
  }
});

apiRouter.patch('/categories/:id/visibility', async (req, res) => {
  try {
    await db.ensureFreshSync(3000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const status = req.body?.status;
    if (status !== 'active' && status !== 'hidden') {
      return res.status(400).json({ error: 'Category status must be active or hidden.' });
    }

    const updated = await db.setCategoryVisibility(req.params.id, status, actor.adminEmail);
    if (!updated) return res.status(404).json({ error: 'Category not found.' });
    return res.json(updated);
  } catch (err: any) {
    const code = err?.statusCode || 500;
    return res.status(code).json({ error: err.message || 'Failed to update category visibility.' });
  }
});

apiRouter.delete('/categories/:id', async (req, res) => {
  try {
    await db.ensureFreshSync(3000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const rawMode = req.body?.reassignmentMode || req.query?.reassignmentMode;
    const reassignmentMode =
      rawMode === 'reassign' || rawMode === 'uncategorized' ? rawMode : undefined;
    const targetCategoryId =
      typeof (req.body?.targetCategoryId || req.query?.targetCategoryId) === 'string'
        ? String(req.body?.targetCategoryId || req.query?.targetCategoryId).trim()
        : undefined;

    const result = await db.deleteCategory(req.params.id, {
      reassignmentMode,
      targetCategoryId,
      adminEmail: actor.adminEmail,
    });

    if (!result.found) {
      return res.status(404).json({ error: 'Category not found.' });
    }

    return res.json({
      success: true,
      reassignedCount: result.reassignedCount,
      targetCategoryName: result.targetCategoryName,
    });
  } catch (err: any) {
    const status = err?.statusCode || 500;
    return res.status(status).json({
      error: err.message || 'Failed to delete category.',
      ...(err?.assignedCount !== undefined ? { assignedCount: err.assignedCount } : {}),
    });
  }
});

// --- Orders Endpoints ---
apiRouter.get('/orders', async (req, res) => {
  try {
    await db.ensureFreshSync();
    const customerId = req.query.customerId as string;
    if (customerId) {
      return res.json(db.getOrdersByCustomer(customerId));
    }
    res.json(db.getOrders());
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch orders.' });
  }
});

apiRouter.get('/orders/:id', async (req, res) => {
  try {
    await db.ensureFreshSync();
    const order = db.getOrderById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    res.json(order);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Protected payment attachment access scoped to owning customer or active Super/Operations Admin
apiRouter.get('/orders/:id/attachments/:attachmentId', async (req, res) => {
  try {
    await db.ensureFreshSync();
    const order = db.getOrderById(req.params.id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    if (!canRequesterViewOrderAttachments(req, order)) {
      return res.status(403).json({
        error: 'Access denied. Only the order owner or an authorized administrator may view payment attachments.',
      });
    }

    const targetId = req.params.attachmentId;
    const attachments = Array.isArray(order.paymentAttachments) ? order.paymentAttachments : [];
    const matched = attachments.find(
      (att) => att.id === targetId || att.mediaId === targetId
    );

    const mediaId =
      matched?.mediaId ||
      (/^[a-zA-Z0-9_\-]+$/.test(targetId) ? targetId : undefined);

    if (matched?.storageProvider === 'firebase_storage' && matched.downloadUrl && /^https?:\/\//i.test(matched.downloadUrl)) {
      return res.redirect(302, matched.downloadUrl);
    }

    if (!mediaId) {
      return res.status(404).json({ error: 'Attachment file reference not found for this order.' });
    }

    const mediaRes = await fetchMediaByIdFromFirestore(mediaId);
    if (!mediaRes.ok || !mediaRes.data || !mediaRes.data.dataUrl) {
      return res.status(404).json({ error: 'Attachment file is missing or inaccessible in cloud storage.' });
    }

    const dataMatch = mediaRes.data.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!dataMatch) {
      return res.status(404).json({ error: 'Attachment file appears corrupted.' });
    }

    const mimeType = dataMatch[1] || matched?.mimeType || mediaRes.data.mimeType || 'image/jpeg';
    const buffer = Buffer.from(dataMatch[2], 'base64');
    const rawFileName = matched?.fileName || mediaRes.data.fileName || `attachment-${order.orderNumber}`;
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', buildContentDisposition(disposition, rawFileName));
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).send(buffer);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to retrieve order attachment.' });
  }
});

apiRouter.post('/orders', async (req, res) => {
  try {
    await db.ensureFreshSync(2000);
    const { customerId, items, customerName, customerEmail, customerPhone, deliveryAddress } = req.body;

    if (!customerId) {
      return res.status(401).json({ error: 'Please log in or create an account to continue with your purchase.' });
    }

    let customerUser = db.getUserById(customerId);
    if (!customerUser) {
      await db.syncFromFirestore();
      customerUser = db.getUserById(customerId);
    }

    if (!customerUser) {
      return res.status(401).json({ error: 'Authentication required. Please log in or create an account to complete your purchase.' });
    }

    if (customerUser.status === 'inactive') {
      return res.status(403).json({ error: 'Your account is currently inactive. Please contact support.' });
    }

    if (!items || !items.length) {
      return res.status(400).json({ error: 'Order must contain at least one product.' });
    }
    if (!customerName || !customerEmail || !customerPhone || !deliveryAddress) {
      return res.status(400).json({ error: 'Please provide full recipient and delivery details.' });
    }

    const resolvedOrderItems = [];
    const requestedTotalsByProduct = new Map<string, number>();

    for (const item of items) {
      const product = db.getProductById(item.productId);
      if (!product) {
        return res.status(400).json({ error: `Product "${item.productName}" is no longer available.` });
      }
      const parsedQty = Number(item.quantity);
      if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
        return res.status(400).json({
          error: `Invalid quantity specified for "${product.name}".`,
        });
      }
      const cleanQty = Math.round(parsedQty * 10000) / 10000;
      const cumulativeQty = Math.round(((requestedTotalsByProduct.get(product.id) || 0) + cleanQty) * 10000) / 10000;
      requestedTotalsByProduct.set(product.id, cumulativeQty);

      if (product.stock < cumulativeQty) {
        const showAvailability = db.getSettings().showProductAvailability !== false;
        const stockDisplay = formatStockPackageDisplay(
          product.stock,
          product.packageQuantity,
          product.packageUnit,
          product.unit
        );
        return res.status(409).json({
          error:
            product.stock <= 0
              ? `"${product.name}" is currently Out of Stock.`
              : showAvailability
              ? `Insufficient stock for "${product.name}". Available: ${stockDisplay}.`
              : `Insufficient stock for "${product.name}". Please reduce the quantity in your cart.`,
        });
      }
      const unitPrice = Number(product.price) || 0;
      const lineTotal = Math.round(unitPrice * cleanQty * 100) / 100;
      resolvedOrderItems.push({
        productId: product.id,
        productName: product.name,
        productImage: getProductPrimaryImage(product) || item.productImage || '',
        sku: product.sku || item.sku || '',
        sizeVariant: product.sizeVariant || '',
        unit: product.unit || 'pc',
        ...(product.packageQuantity && product.packageQuantity > 0
          ? { packageQuantity: product.packageQuantity }
          : {}),
        ...(product.packageQuantity && product.packageQuantity > 0 && product.packageUnit
          ? { packageUnit: product.packageUnit }
          : {}),
        price: unitPrice,
        quantity: cleanQty,
        total: lineTotal,
      });
    }

    const settings = db.getSettings();
    const authoritativeSubtotal =
      Math.round(resolvedOrderItems.reduce((sum, it) => sum + it.total, 0) * 100) / 100;
    let authoritativeDiscount = 0;
    let authoritativeDiscountCode: string | undefined = undefined;
    let freeShippingByDiscount = false;

    const requestedDiscountCode =
      typeof req.body?.discountCode === 'string' ? req.body.discountCode.trim() : '';
    if (requestedDiscountCode) {
      const discountCheck = db.validateDiscount(requestedDiscountCode, authoritativeSubtotal);
      if (discountCheck.valid && discountCheck.discount) {
        authoritativeDiscountCode = discountCheck.discount.code;
        if (discountCheck.discount.type === 'free_shipping') {
          freeShippingByDiscount = true;
          authoritativeDiscount = 0;
        } else {
          authoritativeDiscount = Math.round((discountCheck.deduction || 0) * 100) / 100;
        }
      }
    }

    const authoritativeDeliveryFee =
      resolvedOrderItems.length === 0
        ? 0
        : freeShippingByDiscount || authoritativeSubtotal >= settings.freeDeliveryThreshold
        ? 0
        : settings.deliveryFee;

    const authoritativeTotalAmount = Math.max(
      0,
      Math.round((authoritativeSubtotal - authoritativeDiscount + authoritativeDeliveryFee) * 100) / 100
    );
    const requestedMethodId =
      typeof req.body?.paymentMethodId === 'string' ? req.body.paymentMethodId.trim() : '';
    const rawMethod = String(req.body?.paymentMethod || '').toLowerCase().trim();

    const matchedMethod = findMatchingPaymentMethod(settings, {
      paymentMethodId: requestedMethodId,
      paymentMethod: rawMethod,
    });

    if (!matchedMethod) {
      return res.status(400).json({ error: 'Invalid or unavailable payment method selected.' });
    }

    if (!matchedMethod.active) {
      return res.status(400).json({
        error: `The payment method "${matchedMethod.name}" is currently inactive. Please select another payment option.`,
      });
    }

    if (!isPaymentMethodAllowedForCustomer(matchedMethod, customerUser)) {
      return res.status(403).json({
        error:
          matchedMethod.type === 'cod'
            ? 'Cash on Delivery is not enabled for your account. Please select GCash, Maya, or another enabled payment method.'
            : `The payment method "${matchedMethod.name}" is not enabled for your account.`,
      });
    }

    let verifiedAttachments: OrderPaymentAttachment[] | undefined = undefined;
    let verifiedProofUrl: string | undefined = undefined;

    if (matchedMethod.requiresProof) {
      const candidateList: any[] = Array.isArray(req.body?.paymentAttachments)
        ? req.body.paymentAttachments
        : [];
      const fallbackUrl =
        typeof req.body?.paymentProofUrl === 'string' ? req.body.paymentProofUrl.trim() : '';

      const rawItems =
        candidateList.length > 0
          ? candidateList
          : fallbackUrl
          ? [{ url: fallbackUrl, downloadUrl: fallbackUrl }]
          : [];

      const checkedList: OrderPaymentAttachment[] = [];

      for (const rawAtt of rawItems) {
        if (!rawAtt || typeof rawAtt !== 'object') continue;
        const rawUrl = String(rawAtt.url || rawAtt.downloadUrl || '').trim();
        if (
          rawUrl.startsWith('blob:') ||
          rawUrl.startsWith('data:') ||
          rawUrl.startsWith('file:') ||
          rawUrl.startsWith('http://localhost')
        ) {
          return res.status(400).json({
            error:
              'Temporary or local-only payment images cannot be used. Please upload your payment proof photo cleanly before placing your order.',
          });
        }

        const extractedMediaId =
          (typeof rawAtt.mediaId === 'string' && rawAtt.mediaId.trim()) ||
          rawUrl.match(/\/api\/media\/([a-zA-Z0-9_-]+)/)?.[1] ||
          rawUrl.match(/\/api\/orders\/[^/]+\/attachments\/([a-zA-Z0-9_-]+)/)?.[1] ||
          '';

        if (extractedMediaId && rawAtt.storageProvider !== 'firebase_storage') {
          if (!/^[a-zA-Z0-9_\-]+$/.test(extractedMediaId)) {
            return res.status(400).json({
              error: 'Invalid payment proof reference. Please re-upload your payment confirmation photo.',
            });
          }

          const mediaRes = await fetchMediaByIdFromFirestore(extractedMediaId);
          if (!mediaRes.ok || !mediaRes.data || !mediaRes.data.dataUrl) {
            return res.status(400).json({
              error:
                'Payment proof upload was incomplete or missing in cloud storage. Please re-upload your payment confirmation photo.',
            });
          }

          const dataMatch = mediaRes.data.dataUrl.match(
            /^data:((?:image\/(?:jpeg|jpg|png|webp|gif))|application\/pdf);base64,([A-Za-z0-9+/=\r\n]+)$/i
          );
          if (!dataMatch || dataMatch[2].replace(/\s+/g, '').length < 20) {
            return res.status(400).json({
              error:
                'Uploaded payment proof file is invalid or empty. Please upload a valid JPG, JPEG, PNG, WEBP, or PDF file.',
            });
          }

          const asset = mediaRes.data;
          const customerEmailLower = customerUser.email.toLowerCase().trim();
          const assetUploaderEmail = (asset.uploadedBy || '').toLowerCase().trim();
          const ownerMatches =
            (asset.uploaderId ? asset.uploaderId === customerUser.id : true) &&
            (assetUploaderEmail && !asset.uploaderId
              ? assetUploaderEmail === customerEmailLower
              : true);

          if (!ownerMatches && !db.isActiveAdmin(customerUser.id, customerUser.email)) {
            return res.status(403).json({
              error: 'Unauthorized payment attachment reference.',
            });
          }

          const mimeType = dataMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataMatch[1].toLowerCase();
          const fileType: 'image' | 'pdf' = mimeType === 'application/pdf' ? 'pdf' : 'image';

          checkedList.push({
            id: extractedMediaId,
            mediaId: extractedMediaId,
            url: `/api/media/${extractedMediaId}`,
            downloadUrl: `/api/media/${extractedMediaId}?download=1`,
            storagePath: asset.storagePath || `firestore://media/${extractedMediaId}`,
            storageProvider: 'firestore_media',
            fileName: asset.fileName || String(rawAtt.fileName || `payment-proof.${fileType === 'pdf' ? 'pdf' : 'jpg'}`),
            fileType,
            mimeType,
            sizeBytes: asset.sizeBytes || Number(rawAtt.sizeBytes) || undefined,
            uploadedAt: asset.createdAt || String(rawAtt.uploadedAt || new Date().toISOString()),
            uploadedBy: customerUser.email,
          });
        } else if (
          rawAtt.storageProvider === 'firebase_storage' &&
          /^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com)\//i.test(rawUrl) &&
          typeof rawAtt.storagePath === 'string' &&
          rawAtt.storagePath.startsWith('payment_proofs/')
        ) {
          const fileName = String(rawAtt.fileName || '').trim();
          if (!fileName) {
            return res.status(400).json({
              error: 'Invalid Firebase Storage payment proof filename.',
            });
          }
          checkedList.push({
            id: String(rawAtt.id || `att-${Date.now()}`),
            url: rawUrl,
            downloadUrl: String(rawAtt.downloadUrl || rawUrl),
            storagePath: rawAtt.storagePath,
            storageProvider: 'firebase_storage',
            fileName,
            fileType: rawAtt.fileType === 'pdf' ? 'pdf' : 'image',
            mimeType: String(rawAtt.mimeType || 'image/jpeg'),
            sizeBytes: Number(rawAtt.sizeBytes) || undefined,
            uploadedAt: String(rawAtt.uploadedAt || new Date().toISOString()),
            uploadedBy: customerUser.email,
          });
        }
      }

      if (checkedList.length === 0) {
        return res.status(400).json({
          error:
            'Payment proof is required. Please upload a payment screenshot or take a photo of your payment confirmation before placing your order.',
        });
      }

      verifiedAttachments = checkedList;
      verifiedProofUrl = checkedList[0].url;
    }

    const merchantSummary = matchedMethod.accountNumber
      ? `${matchedMethod.accountName ? `${matchedMethod.accountName} · ` : ''}${matchedMethod.accountNumber}`
      : matchedMethod.accountName || undefined;

    const order = await db.createOrder({
      ...req.body,
      items: resolvedOrderItems,
      subtotal: authoritativeSubtotal,
      discountAmount: authoritativeDiscount,
      discountCode: authoritativeDiscountCode,
      deliveryFee: authoritativeDeliveryFee,
      totalAmount: authoritativeTotalAmount,
      paymentMethod: matchedMethod.type as Order['paymentMethod'],
      paymentMethodId: matchedMethod.id,
      paymentMethodName: matchedMethod.name,
      paymentMethodType: matchedMethod.type,
      paymentMerchantAccount: merchantSummary || req.body?.paymentMerchantAccount,
      paymentStatus: 'pending',
      orderStatus: 'Pending',
      paymentAttachments: verifiedAttachments,
      paymentProofUrl: verifiedProofUrl,
      customerId: customerUser.id,
      customerEmail: customerEmail || customerUser.email,
    });
    res.status(201).json(order);
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    res.status(status).json({ error: err.message || 'Failed to place order.' });
  }
});

apiRouter.patch('/orders/:id/status', async (req, res) => {
  try {
    await db.ensureFreshSync(2000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const { status, note, trackingNumber, trackingCarrier } = req.body;
    if (!status) {
      return res.status(400).json({ error: 'New status is required.' });
    }

    const order = await db.updateOrderStatus(
      req.params.id,
      status,
      note,
      actor.adminEmail || 'admin',
      trackingNumber,
      trackingCarrier
    );
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    await db.recordAudit({
      adminEmail: actor.adminEmail || 'admin',
      action: 'ORDER_STATUS_CHANGED',
      details: `Order #${order.orderNumber} status changed to "${status}"${trackingNumber ? ` (Carrier: ${trackingCarrier}, Tracking: ${trackingNumber})` : ''}`,
      targetType: 'ORDER',
      targetId: order.id,
    });

    res.json(order);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.patch('/orders/:id/payment', async (req, res) => {
  try {
    await db.ensureFreshSync(2000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const { paymentStatus, proofUrl } = req.body;
    const order = await db.updateOrderPayment(req.params.id, paymentStatus, proofUrl, actor.adminEmail || 'admin');
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    await db.recordAudit({
      adminEmail: actor.adminEmail || 'admin',
      action: 'ORDER_PAYMENT_UPDATED',
      details: `Payment for order #${order.orderNumber} set to "${paymentStatus}"`,
      targetType: 'ORDER',
      targetId: order.id,
    });

    res.json(order);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.delete('/orders/:id', async (req, res) => {
  try {
    await db.ensureFreshSync(0);
    const { adminId, adminEmail } = getRequesterAdmin(req);
    const result = await db.deleteOrder(req.params.id, adminId, adminEmail);
    res.json(result);
  } catch (err: any) {
    const status = err.message?.includes('Access denied') ? 403 : 400;
    res.status(status).json({ error: err.message || 'Failed to delete order.' });
  }
});

apiRouter.delete('/admin/orders/:id', async (req, res) => {
  try {
    await db.ensureFreshSync(0);
    const { adminId, adminEmail } = getRequesterAdmin(req);
    const result = await db.deleteOrder(req.params.id, adminId, adminEmail);
    res.json(result);
  } catch (err: any) {
    const status = err.message?.includes('Access denied') ? 403 : 400;
    res.status(status).json({ error: err.message || 'Failed to delete order.' });
  }
});

// --- Waybill Courier Tracking Endpoints ---
apiRouter.get('/tracking/:waybill', async (req, res) => {
  try {
    await db.ensureFreshSync();
    const rawWaybill = req.params.waybill || '';
    const cleanWaybill = rawWaybill.trim().replace(/\s+/g, '');
    const prefix = cleanWaybill.substring(0, 2).toUpperCase();

    let courier: 'J&T Express' | 'Shopee Express' | null = null;
    let officialUrl = '';

    if (prefix === 'JT') {
      courier = 'J&T Express';
      officialUrl = `https://www.jtexpress.ph/track-and-trace?waybillNo=${encodeURIComponent(cleanWaybill)}`;
    } else if (prefix === 'PH') {
      courier = 'Shopee Express';
      officialUrl = `https://spx.ph/track?${encodeURIComponent(cleanWaybill)}`;
    } else {
      return res.status(400).json({
        isSupported: false,
        error: 'Courier not recognized. Please check the waybill number.',
        waybillNumber: cleanWaybill,
        prefix,
      });
    }

    const order = db.getOrderByWaybill(cleanWaybill);

    const requesterCustomerId = req.query.customerId as string;
    const isAdmin = req.headers['x-is-admin'] === 'true';

    if (order && requesterCustomerId && !isAdmin && order.customerId !== requesterCustomerId) {
      return res.status(403).json({
        error: 'Unauthorized: You are only permitted to track your own orders.',
      });
    }

    if (order) {
      const sortedHistory = (order.trackingHistory || [])
        .slice()
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      const latestStatus =
        sortedHistory.length > 0
          ? sortedHistory[sortedHistory.length - 1].status
          : order.latestTrackingStatus || (order.orderStatus === 'Delivered' ? 'Delivered' : 'Order Received');

      const lastUpdate =
        sortedHistory.length > 0
          ? sortedHistory[sortedHistory.length - 1].timestamp
          : order.lastTrackingUpdate || order.updatedAt;

      return res.json({
        isSupported: true,
        courier,
        courierName: courier,
        waybillNumber: cleanWaybill,
        officialUrl,
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        latestTrackingStatus: latestStatus,
        lastTrackingUpdate: lastUpdate,
        trackingHistory: sortedHistory,
        deliveryAddress: `${order.city}, ${order.province}`,
        source: 'database_verified',
      });
    }

    res.json({
      isSupported: true,
      courier,
      courierName: courier,
      waybillNumber: cleanWaybill,
      officialUrl,
      latestTrackingStatus: 'Registered with Courier',
      lastTrackingUpdate: new Date().toISOString(),
      trackingHistory: [],
      source: 'courier_portal',
      note: `Waybill is recognized as an active ${courier} consignment number. Live checkpoint events are maintained on the official courier portal.`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Tracking inquiry failed.' });
  }
});

apiRouter.patch('/orders/:id/waybill', async (req, res) => {
  try {
    await db.ensureFreshSync(2000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const { waybillNumber, courierName: customCourier, trackingStatus, location, note } = req.body;
    if (!waybillNumber) {
      return res.status(400).json({ error: 'Waybill number is required.' });
    }

    const cleanW = waybillNumber.trim().replace(/\s+/g, '');
    const prefix = cleanW.substring(0, 2).toUpperCase();

    let courier = customCourier || 'Standard Delivery';
    let url = '';
    if (prefix === 'JT') {
      courier = 'J&T Express';
      url = `https://www.jtexpress.ph/track-and-trace?waybillNo=${encodeURIComponent(cleanW)}`;
    } else if (prefix === 'PH') {
      courier = 'Shopee Express';
      url = `https://spx.ph/track?${encodeURIComponent(cleanW)}`;
    }

    const existingOrder = db.getOrderById(req.params.id);
    if (!existingOrder) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const currentHistory = existingOrder.trackingHistory ? [...existingOrder.trackingHistory] : [];
    if (trackingStatus) {
      currentHistory.push({
        status: trackingStatus,
        timestamp: new Date().toISOString(),
        location: location || 'Transit Hub',
        description: note || `Status update: ${trackingStatus}`,
      });
    }

    const updated = await db.updateOrderWaybill(
      req.params.id,
      cleanW,
      courier,
      url,
      trackingStatus || existingOrder.latestTrackingStatus || 'In Transit',
      currentHistory
    );

    await db.recordAudit({
      adminEmail: actor.adminEmail || 'admin',
      action: 'WAYBILL_ASSIGNED',
      details: `Assigned waybill ${cleanW} (${courier}) to Order #${existingOrder.orderNumber}`,
      targetType: 'ORDER',
      targetId: existingOrder.id,
    });

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- Inventory Endpoints ---
apiRouter.get('/inventory', async (_req, res) => {
  try {
    await db.ensureFreshSync();
    res.json(db.getInventoryMovements());
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/inventory/adjust', async (req, res) => {
  try {
    await db.ensureFreshSync(2000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const { productId, adjustment, reason } = req.body;
    const parsedAdjustment = Number(adjustment);
    if (!Number.isFinite(parsedAdjustment) || parsedAdjustment === 0) {
      return res.status(400).json({ error: 'Please enter a valid non-zero stock adjustment quantity.' });
    }
    const cleanAdjustment = Math.round(parsedAdjustment * 10000) / 10000;

    const result = await db.adjustProductStock(
      productId,
      cleanAdjustment,
      reason || 'Manual adjustment from inventory manager',
      actor.adminEmail || 'admin'
    );
    if (!result) return res.status(404).json({ error: 'Product not found.' });

    res.json({ success: true, product: result.product, movement: result.movement });
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    res.status(status).json({ error: err.message || 'Failed to adjust inventory stock.' });
  }
});

// --- Discounts Endpoints ---
apiRouter.get('/discounts', async (_req, res) => {
  try {
    await db.ensureFreshSync();
    res.json(db.getDiscounts());
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/discounts', async (req, res) => {
  try {
    await db.ensureFreshSync(2000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const discount = await db.createDiscount(req.body);
    await db.recordAudit({
      adminEmail: actor.adminEmail || 'admin',
      action: 'DISCOUNT_CREATED',
      details: `Created promo code "${discount.code}" (${discount.type}: ${discount.value})`,
      targetType: 'DISCOUNT',
      targetId: discount.id,
    });

    res.status(201).json(discount);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.delete('/discounts/:id', async (req, res) => {
  try {
    await db.ensureFreshSync(2000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    await db.deleteDiscount(req.params.id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/discounts/validate', async (req, res) => {
  try {
    await db.ensureFreshSync();
    const { code, subtotal } = req.body;
    if (!code) return res.status(400).json({ error: 'Promo code is required.' });
    const result = db.validateDiscount(code, subtotal || 0);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- Store Settings Endpoints ---
apiRouter.get('/settings', async (_req, res) => {
  try {
    await db.ensureFreshSync();
    res.json(db.getSettings());
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.put('/settings', async (req, res) => {
  try {
    await db.ensureFreshSync(2000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const payload = { ...(req.body || {}) };
    const isSuper = db.isSuperAdmin(actor.adminId, actor.adminEmail);

    // Only the Super Administrator can modify Hero Showcase media, rotation settings, or bottom caption card
    if (!isSuper) {
      const superOnlyKeys = [
        'heroImageUrl',
        'heroImageFit',
        'heroImageAlt',
        'heroShowcaseMedia',
        'heroShowcaseIntervalSeconds',
        'heroShowcaseOrderMode',
        'heroShowcaseVideoMaxDurationSeconds',
        'heroShowcaseLoopSingleVideo',
        'showHeroCardCaption',
        'heroCardTitle',
        'heroCardSubtitle',
        'heroCardBadge',
        'heroCardButtonText',
        'heroCardButtonUrl',
        'heroCardPosition',
        'heroCardAlignment',
      ];
      for (const key of superOnlyKeys) {
        delete payload[key];
      }
    }

    // Validate Messenger URL if Messenger Chat Support is being enabled
    if (payload.messengerEnabled === true) {
      const candidateUrl =
        payload.messengerUrl !== undefined
          ? String(payload.messengerUrl)
          : db.getSettings().messengerUrl || '';
      const check = validateMessengerUrl(candidateUrl);
      if (!check.valid) {
        return res.status(400).json({
          error:
            check.error ||
            'Please provide a valid Facebook Messenger URL (e.g., https://m.me/YourFacebookPageUsername).',
        });
      }
      payload.messengerUrl = check.normalized;
    } else if (payload.messengerUrl && String(payload.messengerUrl).trim()) {
      const check = validateMessengerUrl(String(payload.messengerUrl));
      if (!check.valid) {
        return res.status(400).json({
          error: check.error || 'Invalid Facebook Messenger URL format.',
        });
      }
      payload.messengerUrl = check.normalized;
    }

    const updated = await db.updateSettings(payload);
    await db.recordAudit({
      adminEmail: actor.adminEmail || 'admin',
      action: 'SETTINGS_UPDATED',
      details: `Updated store settings (Product Availability: ${updated.showProductAvailability !== false ? 'Shown' : 'Hidden'}, Delivery Fee: ₱${updated.deliveryFee}, Free Delivery: ₱${updated.freeDeliveryThreshold})`,
      targetType: 'SETTINGS',
    });

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- Home Screen Photo Slideshow Endpoints ---
apiRouter.get('/slideshow', async (_req, res) => {
  try {
    await db.ensureFreshSync();
    res.json(db.getSlideshow());
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch slideshow.' });
  }
});

apiRouter.put('/slideshow', async (req, res) => {
  try {
    await db.ensureFreshSync(2000);
    const { adminId, adminEmail } = getRequesterAdmin(req);

    if (!db.isSuperAdmin(adminId, adminEmail)) {
      return res.status(403).json({
        error: 'Access denied. Only Super Administrators are authorized to manage and update the Home Screen Photo Slideshow.',
      });
    }

    const { photos, intervalSeconds, enabled } = req.body;
    const updated = await db.updateSlideshow({ photos, intervalSeconds, enabled }, adminEmail || 'super_admin');
    res.json({ success: true, slideshow: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to update slideshow.' });
  }
});

// --- Customer Management (Admin) ---
apiRouter.get('/customers', async (_req, res) => {
  try {
    await db.ensureFreshSync();
    const allUsers = db.getUsers();
    const safeCustomers = allUsers
      .filter((u) => u.role === 'customer')
      .map(({ passwordHash: _, ...safe }) => safe);
    res.json(safeCustomers);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.patch('/customers/:id/status', async (req, res) => {
  try {
    await db.ensureFreshSync(2000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const { status } = req.body;
    const updated = await db.updateUser(req.params.id, { status });
    if (!updated) return res.status(404).json({ error: 'Customer not found.' });

    await db.recordAudit({
      adminEmail: actor.adminEmail || 'admin',
      action: 'CUSTOMER_STATUS_CHANGED',
      details: `Changed customer status for "${updated.name}" (${updated.email}) to "${status}"`,
      targetType: 'USER',
      targetId: updated.id,
    });

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.patch('/admin/customers/:id/payment-permissions', async (req, res) => {
  try {
    await db.ensureFreshSync(2000);
    const actor = requireActiveAdmin(req, res);
    if (!actor) return;

    const { codEnabled, allowedPaymentMethodIds, blockedPaymentMethodIds } = req.body || {};

    if (codEnabled !== undefined && typeof codEnabled !== 'boolean') {
      return res.status(400).json({ error: 'codEnabled must be a boolean.' });
    }
    if (allowedPaymentMethodIds !== undefined && !Array.isArray(allowedPaymentMethodIds)) {
      return res.status(400).json({ error: 'allowedPaymentMethodIds must be an array.' });
    }
    if (blockedPaymentMethodIds !== undefined && !Array.isArray(blockedPaymentMethodIds)) {
      return res.status(400).json({ error: 'blockedPaymentMethodIds must be an array.' });
    }

    const updated = await db.updateCustomerPaymentPermissions(
      req.params.id,
      {
        codEnabled,
        allowedPaymentMethodIds,
        blockedPaymentMethodIds,
      },
      actor.adminId,
      actor.adminEmail
    );

    if (!updated) {
      return res.status(404).json({ error: 'Customer account not found.' });
    }

    return res.json({ success: true, customer: updated });
  } catch (err: any) {
    const status = err.message?.includes('Access denied') ? 403 : 500;
    return res.status(status).json({ error: err.message || 'Failed to update customer payment permissions.' });
  }
});

// --- Audit History (Admin) ---
apiRouter.get('/audit-logs', async (_req, res) => {
  try {
    await db.ensureFreshSync();
    res.json(db.getAuditLogs());
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- Transactional Emails Logs ---
apiRouter.get('/emails', async (req, res) => {
  try {
    await db.ensureFreshSync();
    const customerEmail = req.query.customerEmail as string;
    res.json(db.getEmails(customerEmail));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- Sales & Dashboard Analytics (Admin) ---
apiRouter.get('/analytics', async (_req, res) => {
  try {
    await db.ensureFreshSync();
    res.json(db.getAnalytics());
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});
