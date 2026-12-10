import { Product } from '../types/index.ts';

export type VideoSourceKind = 'youtube' | 'vimeo' | 'direct';

export interface ParsedVideoResult {
  valid: boolean;
  isEmpty?: boolean;
  kind?: VideoSourceKind;
  originalUrl?: string;
  embedUrl?: string;
  thumbnailUrl?: string;
  videoId?: string;
  error?: string;
}

export interface ImageUrlValidationResult {
  valid: boolean;
  normalized: string;
  isLocalAsset?: boolean;
  isExternalHttp?: boolean;
  error?: string;
}

const PRIVATE_OR_LOCAL_HOST_REGEX =
  /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\]|::1|169\.254\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)$/i;

const DIRECT_VIDEO_EXTENSIONS = /\.(mp4|webm|ogg|ogv|mov|m4v)$/i;
const SAFE_RELATIVE_ASSET_PREFIXES = ['/src/assets/', '/assets/', '/api/media/'];

function isSafeRelativeAssetPath(value: string): boolean {
  if (!value.startsWith('/')) return false;
  if (value.includes('..') || value.includes('\\') || /\s/.test(value)) return false;
  return SAFE_RELATIVE_ASSET_PREFIXES.some((prefix) => value.startsWith(prefix));
}

function isBlockedHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase();
  if (!clean) return true;
  if (PRIVATE_OR_LOCAL_HOST_REGEX.test(clean)) return true;
  if (clean.endsWith('.local') || clean.endsWith('.internal')) return true;
  return false;
}

export function validateProductImageUrlFormat(rawUrl: string): ImageUrlValidationResult {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Image URL is empty.' };
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return {
      valid: false,
      normalized: '',
      error: 'Unsupported or unsafe URL scheme.',
    };
  }

  if (lower.startsWith('data:')) {
    if (/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
      return { valid: true, normalized: trimmed, isLocalAsset: true };
    }
    return {
      valid: false,
      normalized: '',
      error: 'Only valid image URLs or uploaded photos are supported.',
    };
  }

  if (isSafeRelativeAssetPath(trimmed)) {
    return { valid: true, normalized: trimmed, isLocalAsset: true };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        normalized: '',
        error: 'Image link must begin with https:// or http://.',
      };
    }
    if (isBlockedHost(parsed.hostname) || !parsed.hostname.includes('.')) {
      return {
        valid: false,
        normalized: '',
        error: 'Please enter a valid, publicly accessible image URL.',
      };
    }
    return { valid: true, normalized: parsed.toString(), isExternalHttp: true };
  } catch {
    return {
      valid: false,
      normalized: '',
      error: 'Please enter a valid image URL (starting with https://) or upload a photo.',
    };
  }
}

export function parseProductVideoUrl(rawUrl?: string | null): ParsedVideoResult {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { valid: true, isEmpty: true };
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:')
  ) {
    return {
      valid: false,
      error: 'Unsupported video URL scheme. Please use a valid YouTube, Vimeo, or direct video link.',
    };
  }

  // Allow uploaded local media video paths if explicitly stored in /api/media/ or /assets/
  if (isSafeRelativeAssetPath(trimmed)) {
    const cleanPath = trimmed.split('?')[0].split('#')[0];
    if (trimmed.startsWith('/api/media/') || DIRECT_VIDEO_EXTENSIONS.test(cleanPath)) {
      return {
        valid: true,
        kind: 'direct',
        originalUrl: trimmed,
        embedUrl: trimmed,
      };
    }
    return {
      valid: false,
      error: 'Unsupported local video path. Supported formats: .mp4, .webm, .ogg, .mov.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Invalid video URL. Paste a valid YouTube, Vimeo, or direct video (.mp4, .webm) link.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      error: 'Video URL must start with https:// or http://.',
    };
  }

  if (isBlockedHost(parsed.hostname) || !parsed.hostname.includes('.')) {
    return {
      valid: false,
      error: 'Please enter a valid, publicly accessible video URL.',
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const pathname = parsed.pathname;

  // 1. YouTube URLs
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'youtu.be'
  ) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = pathname.split('/').filter(Boolean)[0] || '';
    } else if (pathname.startsWith('/watch')) {
      videoId = parsed.searchParams.get('v') || '';
    } else if (pathname.startsWith('/shorts/')) {
      videoId = pathname.split('/')[2] || '';
    } else if (pathname.startsWith('/embed/')) {
      videoId = pathname.split('/')[2] || '';
    } else if (pathname.startsWith('/live/')) {
      videoId = pathname.split('/')[2] || '';
    }

    if (/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return {
        valid: true,
        kind: 'youtube',
        videoId,
        originalUrl: trimmed,
        embedUrl: `https://www.youtube.com/embed/${videoId}?enablejsapi=1&rel=0&modestbranding=1&playsinline=1&autoplay=0`,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      };
    }

    return {
      valid: false,
      error: 'Invalid YouTube link. Please paste a valid YouTube video URL (watch, shorts, or youtu.be link).',
    };
  }

  // 2. Vimeo URLs
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const segments = pathname.split('/').filter(Boolean);
    const candidate = host === 'player.vimeo.com' && segments[0] === 'video' ? segments[1] : segments[segments.length - 1];
    if (candidate && /^\d{5,12}$/.test(candidate)) {
      return {
        valid: true,
        kind: 'vimeo',
        videoId: candidate,
        originalUrl: trimmed,
        embedUrl: `https://player.vimeo.com/video/${candidate}?autoplay=0&dnt=1`,
      };
    }

    return {
      valid: false,
      error: 'Invalid Vimeo link. Please paste a valid Vimeo video URL (e.g. https://vimeo.com/123456789).',
    };
  }

  // 3. Direct Video Files (.mp4, .webm, .ogg, .mov, .m4v)
  if (DIRECT_VIDEO_EXTENSIONS.test(pathname)) {
    return {
      valid: true,
      kind: 'direct',
      originalUrl: trimmed,
      embedUrl: parsed.toString(),
    };
  }

  return {
    valid: false,
    error: 'Unsupported video link. Please use a YouTube, Vimeo, or direct video URL (.mp4, .webm, .ogg, .mov).',
  };
}

export function normalizeProductMedia(input: {
  image?: string;
  mainImage?: string;
  images?: unknown;
  videoUrl?: unknown;
}): { image: string; mainImage: string; images: string[]; videoUrl: string } {
  const seen = new Set<string>();
  const cleanList: string[] = [];

  const pushUnique = (val: unknown) => {
    if (typeof val !== 'string') return;
    const trimmed = val.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    cleanList.push(trimmed);
  };

  if (Array.isArray(input.images)) {
    for (const item of input.images) {
      pushUnique(item);
    }
  }

  const candidateMain = typeof input.mainImage === 'string' ? input.mainImage.trim() : '';
  const candidateLegacyImage = typeof input.image === 'string' ? input.image.trim() : '';

  if (candidateMain && !seen.has(candidateMain)) {
    cleanList.unshift(candidateMain);
    seen.add(candidateMain);
  }
  if (candidateLegacyImage && !seen.has(candidateLegacyImage)) {
    if (cleanList.length === 0) {
      cleanList.push(candidateLegacyImage);
    } else {
      cleanList.push(candidateLegacyImage);
    }
    seen.add(candidateLegacyImage);
  }

  let resolvedMain = '';
  if (candidateMain && seen.has(candidateMain)) {
    resolvedMain = candidateMain;
  } else if (candidateLegacyImage && seen.has(candidateLegacyImage)) {
    resolvedMain = candidateLegacyImage;
  } else if (cleanList.length > 0) {
    resolvedMain = cleanList[0];
  }

  const normalizedVideoUrl = typeof input.videoUrl === 'string' ? input.videoUrl.trim() : '';

  return {
    image: resolvedMain,
    mainImage: resolvedMain,
    images: cleanList,
    videoUrl: normalizedVideoUrl,
  };
}

export function getProductPrimaryImage(product: Partial<Product> | null | undefined): string {
  if (!product) return '';
  if (product.mainImage && product.mainImage.trim()) return product.mainImage.trim();
  if (product.image && product.image.trim()) return product.image.trim();
  if (Array.isArray(product.images) && product.images.length > 0) {
    const first = product.images.find((u) => typeof u === 'string' && u.trim());
    if (first) return first.trim();
  }
  return '';
}

export function getProductGalleryImages(product: Partial<Product> | null | undefined): string[] {
  if (!product) return [];
  const primary = getProductPrimaryImage(product);
  const rawList = Array.isArray(product.images) ? product.images : [];
  const seen = new Set<string>();
  const ordered: string[] = [];

  if (primary) {
    seen.add(primary);
    ordered.push(primary);
  }

  for (const url of rawList) {
    if (typeof url !== 'string') continue;
    const trimmed = url.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    ordered.push(trimmed);
  }

  if (product.image && product.image.trim() && !seen.has(product.image.trim())) {
    ordered.push(product.image.trim());
  }

  return ordered;
}
