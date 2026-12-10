import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { auth, storage } from '../firebase/config.ts';
import { compressImageToDataUrl } from './mediaUpload.ts';

export async function uploadCategoryImage(
  file: File,
  admin?: { id?: string; email?: string }
): Promise<{ url: string; storagePath: string }> {
  if (!file || file.size <= 0) {
    throw new Error('Selected category image is empty.');
  }

  const rawType = (file.type || '').toLowerCase();
  const lowerName = (file.name || '').toLowerCase();
  const isAllowedImage =
    ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'].includes(rawType) ||
    /\.(jpe?g|png|webp|gif)$/i.test(lowerName);

  if (!isAllowedImage) {
    throw new Error('Please upload a JPG, JPEG, PNG, WEBP, or GIF image for the category.');
  }

  const safeName =
    (file.name || 'category-image.png')
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'category-image.png';

  // 1. Try Firebase Storage first when Firebase Auth user session is active
  if (auth.currentUser) {
    try {
      const storagePath = `categories/${Date.now()}-${safeName}`;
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
      // Fallback seamlessly to permanent Cloud Firestore media storage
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
      folder: 'categories',
      userId: admin?.id,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || 'Failed to upload category image.');
  }

  return {
    url: data.url,
    storagePath: data.storagePath || `firestore://media/${data.id}`,
  };
}
