import React, { useState, useEffect, useRef } from 'react';
import {
  Plus,
  Trash2,
  Star,
  CheckCircle2,
  AlertCircle,
  Upload,
  Film,
  Play,
  Pause,
  Image as ImageIcon,
  Loader2,
} from 'lucide-react';
import { uploadPermanentMedia } from '../utils/mediaUpload.ts';
import {
  validateProductImageUrlFormat,
  parseProductVideoUrl,
  normalizeProductMedia,
} from '../utils/productMedia.ts';

export type ImageCheckStatus = 'idle' | 'checking' | 'valid' | 'invalid';

export interface ImageCheckState {
  status: ImageCheckStatus;
  error?: string;
  dimensions?: string;
}

interface AdminProductMediaSectionProps {
  images: string[];
  mainImage: string;
  videoUrl: string;
  adminEmail?: string;
  onChangeMedia: (next: {
    images: string[];
    mainImage: string;
    image: string;
    videoUrl: string;
  }) => void;
  onValidationChange?: (state: { hasErrors: boolean; message?: string }) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const PRESET_CLEANING_PHOTOS = [
  {
    label: 'Lemon Citrus',
    url: '/src/assets/images/product_citrus_dishwashing_1793867869885.jpg',
  },
  {
    label: 'Eco Refill',
    url: '/src/assets/images/product_antibacterial_refill_1793867870607.jpg',
  },
  {
    label: 'Commercial Concentrate',
    url: '/src/assets/images/product_concentrate_formula_1793867872635.jpg',
  },
  {
    label: 'Spray Cleaner',
    url: '/src/assets/images/product_multisurface_cleaner_1793867871607.jpg',
  },
];

export const AdminProductMediaSection: React.FC<AdminProductMediaSectionProps> = ({
  images,
  mainImage,
  videoUrl,
  adminEmail,
  onChangeMedia,
  onValidationChange,
  onNotify,
}) => {
  // Maintain editable rows (allowing blank rows while admin clicks "Add Another Photo")
  const [rows, setRows] = useState<string[]>(() =>
    images.length > 0 ? images : ['']
  );
  const [imageChecks, setImageChecks] = useState<Record<string, ImageCheckState>>({});
  const [isUploadingIndex, setIsUploadingIndex] = useState<number | null>(null);
  const [isVideoPreviewOpen, setIsVideoPreviewOpen] = useState(false);
  const [isPreviewVideoPlaying, setIsPreviewVideoPlaying] = useState(false);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);

  // Keep rows synced if parent switches editingProduct (different product ID or reset)
  const lastPropSignatureRef = useRef<string>('');
  useEffect(() => {
    const incomingNonEmpty = images.filter((u) => u.trim());
    const currentNonEmpty = rows.map((r) => r.trim()).filter(Boolean);
    const incomingSig = JSON.stringify(incomingNonEmpty);
    const currentSig = JSON.stringify(currentNonEmpty);
    if (incomingSig !== currentSig && lastPropSignatureRef.current !== incomingSig) {
      setRows(incomingNonEmpty.length > 0 ? incomingNonEmpty : ['']);
    }
    lastPropSignatureRef.current = incomingSig;
  }, [images]);

  // Verify each distinct non-empty URL via format check + real browser image load probe
  useEffect(() => {
    const urlsToVerify = Array.from(
      new Set(rows.map((r) => r.trim()).filter(Boolean))
    );

    const activeTimers: number[] = [];
    let cancelled = false;

    for (const url of urlsToVerify) {
      const formatCheck = validateProductImageUrlFormat(url);
      if (!formatCheck.valid) {
        setImageChecks((prev) => ({
          ...prev,
          [url]: { status: 'invalid', error: formatCheck.error || 'Invalid image URL.' },
        }));
        continue;
      }

      const existing = imageChecks[url];
      if (existing && (existing.status === 'valid' || existing.status === 'checking')) {
        continue;
      }

      setImageChecks((prev) => ({
        ...prev,
        [url]: { status: 'checking' },
      }));

      const probe = new Image();
      probe.referrerPolicy = 'no-referrer';

      const timeoutId = window.setTimeout(() => {
        if (cancelled) return;
        probe.onload = null;
        probe.onerror = null;
        setImageChecks((prev) => ({
          ...prev,
          [url]: {
            status: 'invalid',
            error: 'Image timed out or could not be accessed. Verify the URL is public.',
          },
        }));
      }, 9000);
      activeTimers.push(timeoutId);

      probe.onload = () => {
        window.clearTimeout(timeoutId);
        if (cancelled) return;
        if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
          setImageChecks((prev) => ({
            ...prev,
            [url]: {
              status: 'valid',
              dimensions: `${probe.naturalWidth}×${probe.naturalHeight}`,
            },
          }));
        } else {
          setImageChecks((prev) => ({
            ...prev,
            [url]: {
              status: 'invalid',
              error: 'The link does not point to a valid image.',
            },
          }));
        }
      };

      probe.onerror = () => {
        window.clearTimeout(timeoutId);
        if (cancelled) return;
        setImageChecks((prev) => ({
          ...prev,
          [url]: {
            status: 'invalid',
            error: 'Unable to load image from this URL. Verify the link points to an accessible image.',
          },
        }));
      };

      probe.src = formatCheck.normalized;
    }

    return () => {
      cancelled = true;
      for (const id of activeTimers) window.clearTimeout(id);
    };
  }, [rows]);

  const parsedVideo = parseProductVideoUrl(videoUrl);
  const nonEmptyUrls = rows.map((r) => r.trim()).filter(Boolean);

  // Report combined photo + video validation status back to parent form
  useEffect(() => {
    if (!onValidationChange) return;

    if (nonEmptyUrls.length === 0) {
      onValidationChange({
        hasErrors: true,
        message: 'Please add at least one valid product photo.',
      });
      return;
    }

    for (const url of nonEmptyUrls) {
      const format = validateProductImageUrlFormat(url);
      if (!format.valid) {
        onValidationChange({
          hasErrors: true,
          message: format.error || 'One or more photo links are invalid.',
        });
        return;
      }
      const check = imageChecks[url];
      if (check?.status === 'invalid') {
        onValidationChange({
          hasErrors: true,
          message: check.error || 'One or more photo links failed image accessibility validation.',
        });
        return;
      }
      if (check?.status === 'checking') {
        onValidationChange({
          hasErrors: true,
          message: 'Please wait while product photo links finish loading...',
        });
        return;
      }
    }

    if (!parsedVideo.valid) {
      onValidationChange({
        hasErrors: true,
        message: parsedVideo.error || 'Please fix or clear the invalid Product Video URL.',
      });
      return;
    }

    onValidationChange({ hasErrors: false });
  }, [nonEmptyUrls.join('|'), imageChecks, parsedVideo.valid, parsedVideo.error, onValidationChange]);

  const commitRows = (nextRows: string[], preferredMain?: string, nextVideo?: string) => {
    setRows(nextRows);
    const cleaned = nextRows.map((r) => r.trim()).filter(Boolean);
    const normalized = normalizeProductMedia({
      images: cleaned,
      mainImage: preferredMain !== undefined ? preferredMain : mainImage,
      image: preferredMain !== undefined ? preferredMain : mainImage,
    });
    lastPropSignatureRef.current = JSON.stringify(normalized.images);
    onChangeMedia({
      images: normalized.images,
      mainImage: normalized.mainImage,
      image: normalized.image,
      videoUrl: nextVideo !== undefined ? nextVideo : videoUrl,
    });
  };

  const handleRowChange = (index: number, value: string) => {
    const oldVal = rows[index]?.trim() || '';
    const nextRows = [...rows];
    nextRows[index] = value;

    const trimmedNew = value.trim();
    const shouldUpdateMain = oldVal === mainImage || !mainImage;
    commitRows(nextRows, shouldUpdateMain ? trimmedNew : mainImage);
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, '']);
  };

  const handleRemoveRow = (index: number) => {
    const removedUrl = rows[index]?.trim() || '';
    const nextRows = rows.filter((_, i) => i !== index);
    if (nextRows.length === 0) {
      commitRows([''], '');
      return;
    }
    const nextNonEmpty = nextRows.map((r) => r.trim()).filter(Boolean);
    const nextMain =
      removedUrl === mainImage ? nextNonEmpty[0] || '' : mainImage;
    commitRows(nextRows, nextMain);
  };

  const handleSetMainPhoto = (url: string) => {
    const clean = url.trim();
    if (!clean) return;
    commitRows(rows, clean);
    onNotify('Main product photo selected.', 'success');
  };

  const handleUploadPhoto = async (index: number, file: File) => {
    setIsUploadingIndex(index);
    try {
      const uploadedUrl = await uploadPermanentMedia(file, {
        folder: 'products',
        adminEmail,
      });
      const nextRows = [...rows];
      const previousUrl = nextRows[index]?.trim() || '';
      nextRows[index] = uploadedUrl;
      const shouldSetMain = !mainImage || previousUrl === mainImage;
      commitRows(nextRows, shouldSetMain ? uploadedUrl : mainImage);
      onNotify('Photo uploaded and saved permanently to cloud media!', 'success');
    } catch (err: any) {
      onNotify(err.message || 'Photo upload failed.', 'error');
    } finally {
      setIsUploadingIndex(null);
    }
  };

  const handleAddPresetPhoto = (presetUrl: string) => {
    const existingEmptyIdx = rows.findIndex((r) => !r.trim());
    if (rows.some((r) => r.trim() === presetUrl)) {
      handleSetMainPhoto(presetUrl);
      return;
    }
    if (existingEmptyIdx !== -1) {
      const nextRows = [...rows];
      nextRows[existingEmptyIdx] = presetUrl;
      commitRows(nextRows, mainImage || presetUrl);
    } else {
      const nextRows = [...rows, presetUrl];
      commitRows(nextRows, mainImage || presetUrl);
    }
  };

  const handleTogglePreviewPlayPause = () => {
    if (!parsedVideo.valid || parsedVideo.isEmpty) return;

    if (parsedVideo.kind === 'direct' && previewVideoRef.current) {
      if (previewVideoRef.current.paused) {
        previewVideoRef.current
          .play()
          .then(() => setIsPreviewVideoPlaying(true))
          .catch(() => setIsPreviewVideoPlaying(false));
      } else {
        previewVideoRef.current.pause();
        setIsPreviewVideoPlaying(false);
      }
      return;
    }

    if (parsedVideo.kind === 'youtube' && previewIframeRef.current?.contentWindow) {
      const func = isPreviewVideoPlaying ? 'pauseVideo' : 'playVideo';
      previewIframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func, args: [] }),
        '*'
      );
      setIsPreviewVideoPlaying((prev) => !prev);
      return;
    }

    if (parsedVideo.kind === 'vimeo' && previewIframeRef.current?.contentWindow) {
      const method = isPreviewVideoPlaying ? 'pause' : 'play';
      previewIframeRef.current.contentWindow.postMessage(JSON.stringify({ method }), '*');
      setIsPreviewVideoPlaying((prev) => !prev);
    }
  };

  const uniqueValidThumbnails = Array.from(
    new Set(rows.map((r) => r.trim()).filter(Boolean))
  );

  return (
    <div className="space-y-4">
      {/* 1. MULTIPLE PRODUCT PHOTOS & MAIN PHOTO PICKER */}
      <div className="p-4 rounded-2xl bg-[#F7FAF9] border border-neutral-200 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-neutral-900 flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4 text-[#0B4F47]" />
              <span>Product Photos &amp; Main Image *</span>
            </h4>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Add multiple image URLs or upload photos, then select which image appears as the main storefront photo.
            </p>
          </div>

          <button
            type="button"
            onClick={handleAddRow}
            className="px-3 py-1.5 bg-[#0B4F47] hover:bg-[#07352F] text-white text-[11px] font-bold rounded-xl inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Another Photo</span>
          </button>
        </div>

        {/* Thumbnail Gallery Selector (Choose the Main Product Photo) */}
        {uniqueValidThumbnails.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-neutral-700">
              Choose Main Product Photo ({uniqueValidThumbnails.length}{' '}
              {uniqueValidThumbnails.length === 1 ? 'photo' : 'photos'})
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {uniqueValidThumbnails.map((url, idx) => {
                const isMain = mainImage === url || (!mainImage && idx === 0);
                const status = imageChecks[url];
                return (
                  <div
                    key={`${url}-${idx}`}
                    className={`rounded-xl border bg-white overflow-hidden transition-all flex flex-col justify-between ${
                      isMain
                        ? 'border-[#0B4F47] ring-2 ring-[#0B4F47] shadow-xs'
                        : 'border-neutral-200 hover:border-[#0B4F47]/50'
                    }`}
                  >
                    <div className="relative aspect-4/3 bg-[#F8FAFA] p-2 flex items-center justify-center">
                      {status?.status === 'invalid' ? (
                        <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center bg-rose-50 text-rose-700 rounded-lg">
                          <AlertCircle className="w-5 h-5 mb-1" />
                          <span className="text-[10px] font-semibold">Invalid Image</span>
                        </div>
                      ) : (
                        <img
                          src={url}
                          alt={`Product preview ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full max-w-full max-h-full object-contain object-center"
                        />
                      )}

                      {isMain && (
                        <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-[#0B4F47] text-[#A3E635] text-[10px] font-bold flex items-center gap-1 shadow-xs pointer-events-none">
                          <Star className="w-2.5 h-2.5 fill-current" />
                          <span>Main Photo</span>
                        </span>
                      )}
                    </div>

                    <div className="p-2 flex items-center justify-between gap-1 bg-white border-t border-neutral-100">
                      {isMain ? (
                        <span className="text-[10px] font-bold text-[#0B4F47] flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Selected Main
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSetMainPhoto(url)}
                          className="w-full py-1 px-2 rounded-lg bg-[#E6F7F2] hover:bg-[#0B4F47] text-[#0B4F47] hover:text-white text-[10px] font-bold transition-colors cursor-pointer"
                        >
                          Set as Main Photo
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Photo URL Inputs + Previews + Actions */}
        <div className="space-y-2.5">
          {rows.map((urlValue, idx) => {
            const trimmed = urlValue.trim();
            const isMain = Boolean(trimmed) && (mainImage === trimmed || (!mainImage && idx === 0));
            const status = trimmed ? imageChecks[trimmed] : undefined;

            return (
              <div
                key={idx}
                className={`p-3 rounded-xl border bg-white space-y-2 ${
                  status?.status === 'invalid'
                    ? 'border-rose-300 bg-rose-50/30'
                    : isMain
                    ? 'border-[#0B4F47]/50'
                    : 'border-neutral-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  {/* Small Thumbnail Preview */}
                  <div className="w-14 h-14 rounded-lg bg-[#F8FAFA] border border-neutral-200 p-1 shrink-0 flex items-center justify-center">
                    {!trimmed ? (
                      <ImageIcon className="w-4 h-4 text-neutral-400" />
                    ) : status?.status === 'checking' ? (
                      <Loader2 className="w-4 h-4 text-[#0B4F47] animate-spin" />
                    ) : status?.status === 'invalid' ? (
                      <AlertCircle className="w-4 h-4 text-rose-600" />
                    ) : (
                      <img
                        src={trimmed}
                        alt={`Slot ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full max-w-full max-h-full object-contain object-center"
                      />
                    )}
                  </div>

                  {/* URL Text Field */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-semibold text-neutral-700">
                        Photo #{idx + 1} {isMain && <span className="text-[#0B4F47] font-bold">· Main Store Photo</span>}
                      </span>
                      {status?.status === 'valid' && (
                        <span className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Verified {status.dimensions ? `(${status.dimensions})` : ''}
                        </span>
                      )}
                      {status?.status === 'checking' && (
                        <span className="text-[10px] font-semibold text-neutral-500">
                          Checking image...
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={urlValue}
                      onChange={(e) => handleRowChange(idx, e.target.value)}
                      placeholder="https://... or /src/assets/images/... or upload a photo"
                      className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-xl font-mono focus:ring-1 focus:ring-[#0B4F47] focus:border-[#0B4F47] focus:outline-none"
                    />
                  </div>

                  {/* Row Actions: Upload / Set Main / Remove */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="px-2.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isUploadingIndex === idx ? 'Uploading...' : 'Upload'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={isUploadingIndex === idx}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (file) await handleUploadPhoto(idx, file);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    {trimmed && !isMain && (
                      <button
                        type="button"
                        onClick={() => handleSetMainPhoto(trimmed)}
                        title="Set as Main Photo"
                        className="px-2.5 py-2 bg-[#E6F7F2] hover:bg-[#0B4F47] text-[#0B4F47] hover:text-white rounded-xl text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Set Main
                      </button>
                    )}

                    {(rows.length > 1 || trimmed) && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(idx)}
                        title="Remove Photo"
                        aria-label={`Remove photo ${idx + 1}`}
                        className="p-2 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {status?.status === 'invalid' && (
                  <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1.5 pl-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{status.error}</span>
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Quick Preset Product Photos */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] text-neutral-500">Quick add preset photo:</span>
          {PRESET_CLEANING_PHOTOS.map((preset) => (
            <button
              key={preset.url}
              type="button"
              onClick={() => handleAddPresetPhoto(preset.url)}
              className="text-[11px] text-[#0B4F47] font-semibold hover:underline cursor-pointer"
            >
              + {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2. PRODUCT VIDEO URL */}
      <div className="p-4 rounded-2xl bg-[#F7FAF9] border border-neutral-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <label
              htmlFor="admin-product-video-url"
              className="text-xs font-bold text-neutral-900 flex items-center gap-1.5"
            >
              <Film className="w-4 h-4 text-[#0B4F47]" />
              <span>Product Video URL (Optional)</span>
            </label>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Supports YouTube links, Vimeo links, or direct video files (.mp4, .webm, .ogg, .mov).
            </p>
          </div>
          {videoUrl.trim() && parsedVideo.valid && !parsedVideo.isEmpty && (
            <button
              type="button"
              onClick={() => {
                setIsVideoPreviewOpen((prev) => !prev);
                setIsPreviewVideoPlaying(false);
              }}
              className="px-3 py-1.5 rounded-xl bg-white border border-neutral-300 hover:bg-neutral-50 text-xs font-semibold text-neutral-800 cursor-pointer whitespace-nowrap"
            >
              {isVideoPreviewOpen ? 'Hide Preview' : 'Preview Video'}
            </button>
          )}
        </div>

        <input
          id="admin-product-video-url"
          type="text"
          value={videoUrl}
          onChange={(e) => {
            setIsPreviewVideoPlaying(false);
            onChangeMedia({
              images: uniqueValidThumbnails,
              mainImage,
              image: mainImage,
              videoUrl: e.target.value,
            });
          }}
          placeholder="https://www.youtube.com/watch?v=... or https://.../demo.mp4"
          className={`w-full px-3.5 py-2.5 text-xs border rounded-xl font-mono bg-white focus:outline-none ${
            !parsedVideo.valid
              ? 'border-rose-400 focus:ring-1 focus:ring-rose-500'
              : 'border-neutral-300 focus:ring-1 focus:ring-[#0B4F47]'
          }`}
        />

        {!parsedVideo.valid && (
          <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{parsedVideo.error}</span>
          </p>
        )}

        {parsedVideo.valid && !parsedVideo.isEmpty && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-emerald-700 font-semibold">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Valid {parsedVideo.kind === 'youtube' ? 'YouTube' : parsedVideo.kind === 'vimeo' ? 'Vimeo' : 'Direct'} video link
              </span>
              {isVideoPreviewOpen && (
                <button
                  type="button"
                  onClick={handleTogglePreviewPlayPause}
                  className="px-2.5 py-1 rounded-lg bg-[#0B4F47] text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  {isPreviewVideoPlaying ? (
                    <>
                      <Pause className="w-3 h-3" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3" />
                      <span>Play</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {isVideoPreviewOpen && (
              <div className="w-full aspect-video rounded-xl overflow-hidden bg-neutral-950 border border-neutral-300">
                {parsedVideo.kind === 'direct' ? (
                  <video
                    ref={previewVideoRef}
                    src={parsedVideo.embedUrl}
                    controls
                    playsInline
                    preload="metadata"
                    onPlay={() => setIsPreviewVideoPlaying(true)}
                    onPause={() => setIsPreviewVideoPlaying(false)}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <iframe
                    ref={previewIframeRef}
                    src={parsedVideo.embedUrl}
                    title="Product video preview"
                    allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
