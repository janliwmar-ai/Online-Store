/**
 * Compresses an uploaded image file cleanly in the browser and persists it to
 * permanent Cloud Firestore media storage via POST /api/media/upload.
 * Returns a permanent relative URL (/api/media/<id>) that survives republishing
 * and works across all devices and browser sessions.
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1280,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const originalDataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(originalDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        const preferredMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        let compressed = canvas.toDataURL(preferredMime, quality);

        // If PNG is still large, convert to JPEG to keep well within Firestore 1MB limit
        if (compressed.length > 750000) {
          compressed = canvas.toDataURL('image/jpeg', 0.78);
        }
        if (compressed.length > 850000) {
          compressed = canvas.toDataURL('image/jpeg', 0.62);
        }

        resolve(compressed);
      };
      img.src = originalDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadPermanentMedia(
  file: File,
  options?: {
    folder?: string;
    adminId?: string;
    adminEmail?: string;
    userEmail?: string;
    maxDimension?: number;
  }
): Promise<string> {
  const dataUrl = await compressImageToDataUrl(file, options?.maxDimension || 1280, 0.82);

  const res = await fetch('/api/media/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.adminId ? { 'x-admin-id': options.adminId } : {}),
      ...(options?.adminEmail ? { 'x-admin-email': options.adminEmail } : {}),
      ...(options?.userEmail ? { 'x-user-email': options.userEmail } : {}),
    },
    body: JSON.stringify({
      dataUrl,
      fileName: file.name,
      folder: options?.folder || 'uploads',
    }),
  });

  const data = await res.json();
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || 'Failed to upload image to permanent cloud storage.');
  }

  return data.url as string;
}
