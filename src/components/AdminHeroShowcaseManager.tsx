import React, { useState, useRef } from 'react';
import {
  Upload,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Image as ImageIcon,
  Film,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Lock,
  RotateCcw,
} from 'lucide-react';
import {
  HeroCaptionAlignment,
  HeroCaptionPosition,
  HeroShowcaseMediaItem,
  HeroShowcaseMediaType,
  HeroShowcaseOrderMode,
  WebsiteSettings,
} from '../types/index.ts';
import {
  DEFAULT_STORE_SETTINGS,
  sanitizeMediaUrl,
} from '../utils/storeSettings.ts';
import { parseProductVideoUrl } from '../utils/productMedia.ts';
import { uploadPermanentMedia } from '../utils/mediaUpload.ts';
import defaultHeroBannerImg from '../assets/images/hero_diy_dishwashing_kit_1795301150132.jpg';

interface AdminHeroShowcaseManagerProps {
  settingsForm: WebsiteSettings;
  setSettingsForm: React.Dispatch<React.SetStateAction<WebsiteSettings>>;
  isSuperAdmin: boolean;
  adminId?: string;
  adminEmail?: string;
}

export const AdminHeroShowcaseManager: React.FC<AdminHeroShowcaseManagerProps> = ({
  settingsForm,
  setSettingsForm,
  isSuperAdmin,
  adminId,
  adminEmail,
}) => {
  const [isUploadingBatch, setIsUploadingBatch] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [replacingItemId, setReplacingItemId] = useState<string | null>(null);
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);

  const multiPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const replacePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const pendingReplaceIdRef = useRef<string | null>(null);

  // Strictly hide all editing controls from Operations Admins and non-Super Administrators
  if (!isSuperAdmin) {
    return (
      <div className="p-6 bg-white border border-neutral-200 rounded-2xl flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-neutral-100 text-neutral-500 flex items-center justify-center shrink-0">
          <Lock className="w-4 h-4" />
        </div>
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
            Hero Showcase Media &amp; Bottom Caption Card
          </h4>
          <p className="text-[11px] text-neutral-500 mt-1">
            Only the Super Administrator can add, edit, reorder, enable, disable, or delete promotional Hero Showcase photos, videos, and caption card settings.
          </p>
        </div>
      </div>
    );
  }

  const mediaItems: HeroShowcaseMediaItem[] = Array.isArray(settingsForm.heroShowcaseMedia)
    ? settingsForm.heroShowcaseMedia
    : [];

  const updateField = <K extends keyof WebsiteSettings>(key: K, value: WebsiteSettings[K]) => {
    setSettingsForm((prev) => ({ ...prev, [key]: value }));
  };

  const setMediaItems = (next: HeroShowcaseMediaItem[]) => {
    const normalized = next.map((item, idx) => ({ ...item, order: idx }));
    updateField('heroShowcaseMedia', normalized);
  };

  const handleMultiPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setUploadError('');
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      setUploadError('Please choose valid JPG, PNG, WebP, or GIF image files.');
      return;
    }

    const remainingSlots = Math.max(0, 30 - mediaItems.length);
    if (remainingSlots === 0) {
      setUploadError('Maximum of 30 promotional showcase media items reached.');
      return;
    }

    const batch = imageFiles.slice(0, remainingSlots);
    setIsUploadingBatch(true);
    const newlyUploaded: HeroShowcaseMediaItem[] = [];
    const failedNames: string[] = [];

    for (let i = 0; i < batch.length; i++) {
      const file = batch[i];
      setUploadStatusText(`Uploading photo ${i + 1} of ${batch.length}...`);
      try {
        const uploadedUrl = await uploadPermanentMedia(file, {
          folder: 'hero',
          adminId,
          adminEmail,
          maxDimension: 1400,
        });
        newlyUploaded.push({
          id: `hero-photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: 'photo',
          url: uploadedUrl,
          headline: '',
          caption: '',
          alt: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120),
          active: true,
          order: mediaItems.length + newlyUploaded.length,
        });
      } catch {
        failedNames.push(file.name);
      }
    }

    if (newlyUploaded.length > 0) {
      setSettingsForm((prev) => {
        const existing = Array.isArray(prev.heroShowcaseMedia) ? prev.heroShowcaseMedia : [];
        const combined = [...existing, ...newlyUploaded].map((it, idx) => ({
          ...it,
          order: idx,
        }));
        return { ...prev, heroShowcaseMedia: combined };
      });
    }

    if (failedNames.length > 0) {
      setUploadError(`Could not upload: ${failedNames.join(', ')}. Please try smaller photos.`);
    }

    setIsUploadingBatch(false);
    setUploadStatusText('');
    if (multiPhotoInputRef.current) {
      multiPhotoInputRef.current.value = '';
    }
  };

  const triggerReplacePhoto = (itemId: string) => {
    pendingReplaceIdRef.current = itemId;
    replacePhotoInputRef.current?.click();
  };

  const handleReplacePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = pendingReplaceIdRef.current;
    if (!file || !targetId) return;

    setUploadError('');
    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file.');
      return;
    }

    setReplacingItemId(targetId);
    try {
      const uploadedUrl = await uploadPermanentMedia(file, {
        folder: 'hero',
        adminId,
        adminEmail,
        maxDimension: 1400,
      });
      setSettingsForm((prev) => {
        const existing = Array.isArray(prev.heroShowcaseMedia) ? prev.heroShowcaseMedia : [];
        return {
          ...prev,
          heroShowcaseMedia: existing.map((it) =>
            it.id === targetId ? { ...it, type: 'photo', url: uploadedUrl } : it
          ),
        };
      });
    } catch (err: any) {
      setUploadError(err?.message || 'Failed to replace photo.');
    } finally {
      setReplacingItemId(null);
      pendingReplaceIdRef.current = null;
      if (replacePhotoInputRef.current) {
        replacePhotoInputRef.current.value = '';
      }
    }
  };

  const addMediaItem = (type: HeroShowcaseMediaType) => {
    if (mediaItems.length >= 30) {
      setUploadError('Maximum of 30 showcase items reached.');
      return;
    }
    setUploadError('');
    const newItem: HeroShowcaseMediaItem = {
      id: `hero-${type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      url: '',
      headline: '',
      caption: '',
      alt: '',
      active: true,
      order: mediaItems.length,
    };
    setMediaItems([...mediaItems, newItem]);
  };

  const updateItem = (idx: number, patch: Partial<HeroShowcaseMediaItem>) => {
    const next = mediaItems.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    setMediaItems(next);
  };

  const moveItem = (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= mediaItems.length) return;
    const copy = [...mediaItems];
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    setMediaItems(copy);
  };

  const removeItem = (idx: number) => {
    const target = mediaItems[idx];
    if (target && previewItemId === target.id) {
      setPreviewItemId(null);
    }
    setMediaItems(mediaItems.filter((_, i) => i !== idx));
  };

  const activeCount = mediaItems.filter((i) => i.active && i.url.trim()).length;

  return (
    <div className="space-y-5">
      {/* Hidden File Inputs */}
      <input
        ref={multiPhotoInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleMultiPhotoUpload}
        className="hidden"
      />
      <input
        ref={replacePhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleReplacePhotoUpload}
        className="hidden"
      />

      {/* SECTION 1: Hero Showcase Multi-Photo & Auto-Video Playlist */}
      <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
              Hero Showcase Promotional Photos &amp; Auto-Playing Videos
            </h4>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Upload multiple photos at once, add image URLs, or add YouTube, Vimeo, or direct MP4 video links. Photos display uncropped (<code className="font-mono text-[#0B4F47]">object-fit: contain</code>) and rotate automatically; videos play muted inline and advance automatically when finished.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-[#E6F7F2] text-[#0B4F47] font-mono text-[11px] font-bold">
            {activeCount} Active / {mediaItems.length} Total
          </span>
        </div>

        {/* Playback & Rotation Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-xl bg-[#F7FAF9] border border-neutral-200">
          <div>
            <label className="block font-semibold text-neutral-700 mb-1">
              Rotation Order
            </label>
            <select
              value={settingsForm.heroShowcaseOrderMode === 'fixed' ? 'fixed' : 'random'}
              onChange={(e) =>
                updateField('heroShowcaseOrderMode', e.target.value as HeroShowcaseOrderMode)
              }
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
            >
              <option value="random">Random Order (No Consecutive Repeats)</option>
              <option value="fixed">Fixed Display Order (1, 2, 3...)</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-neutral-700 mb-1">
              Photo Interval (Seconds)
            </label>
            <input
              type="number"
              min={2}
              max={60}
              value={settingsForm.heroShowcaseIntervalSeconds ?? 5}
              onChange={(e) =>
                updateField(
                  'heroShowcaseIntervalSeconds',
                  Math.min(60, Math.max(2, Number(e.target.value) || 5))
                )
              }
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-neutral-700 mb-1">
              Max Video Duration (Sec)
            </label>
            <input
              type="number"
              min={0}
              max={300}
              value={settingsForm.heroShowcaseVideoMaxDurationSeconds ?? 0}
              onChange={(e) =>
                updateField(
                  'heroShowcaseVideoMaxDurationSeconds',
                  Math.max(0, Math.min(300, Number(e.target.value) || 0))
                )
              }
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white font-mono"
            />
            <p className="text-[10px] text-neutral-500 mt-0.5">
              0 = play full video until finished
            </p>
          </div>

          <div className="flex flex-col justify-center">
            <label className="inline-flex items-center gap-2 font-semibold text-neutral-700 cursor-pointer mt-2">
              <input
                type="checkbox"
                checked={settingsForm.heroShowcaseLoopSingleVideo !== false}
                onChange={(e) => updateField('heroShowcaseLoopSingleVideo', e.target.checked)}
                className="rounded text-[#0B4F47]"
              />
              <span>Loop if only 1 video is active</span>
            </label>
            <p className="text-[10px] text-neutral-500 mt-1">
              Videos always start muted inline for reliable autoplay.
            </p>
          </div>
        </div>

        {/* Add Media Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => multiPhotoInputRef.current?.click()}
            disabled={isUploadingBatch || mediaItems.length >= 30}
            className="px-4 py-2 rounded-xl bg-[#0B4F47] hover:bg-[#07352F] text-white font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#A3E635]" />
            <span>{isUploadingBatch ? uploadStatusText || 'Uploading...' : 'Upload Multiple Photos'}</span>
          </button>

          <button
            type="button"
            onClick={() => addMediaItem('photo')}
            disabled={mediaItems.length >= 30}
            className="px-3.5 py-2 rounded-xl bg-[#E6F7F2] hover:bg-[#0B4F47] text-[#0B4F47] hover:text-white font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Add Photo URL</span>
          </button>

          <button
            type="button"
            onClick={() => addMediaItem('video')}
            disabled={mediaItems.length >= 30}
            className="px-3.5 py-2 rounded-xl bg-[#E6F7F2] hover:bg-[#0B4F47] text-[#0B4F47] hover:text-white font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <Film className="w-3.5 h-3.5" />
            <span>Add Video URL</span>
          </button>
        </div>

        {uploadError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 text-[11px]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {/* Media Items List */}
        {mediaItems.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-neutral-300 bg-[#F7FAF9] flex flex-col sm:flex-row items-center gap-4">
            <div className="w-32 h-22 rounded-xl overflow-hidden bg-white border border-neutral-200 flex items-center justify-center p-1 shrink-0">
              <img
                src={sanitizeMediaUrl(settingsForm.heroImageUrl) || defaultHeroBannerImg}
                alt="Default hero showcase preview"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <p className="font-bold text-neutral-800">
                No custom promotional showcase items added yet
              </p>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                The homepage currently displays your default hero photo. Click <strong>Upload Multiple Photos</strong>, <strong>Add Photo URL</strong>, or <strong>Add Video URL</strong> above to build a rotating promotional showcase.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {mediaItems.map((item, idx) => {
              const isVideo = item.type === 'video';
              const videoCheck = isVideo ? parseProductVideoUrl(item.url) : null;
              const safePhotoUrl = !isVideo ? sanitizeMediaUrl(item.url) : '';
              const isExpandedPreview = previewItemId === item.id;

              return (
                <div
                  key={item.id}
                  className={`p-4 rounded-xl border transition-colors space-y-3 ${
                    item.active
                      ? 'bg-[#F7FAF9] border-neutral-200'
                      : 'bg-neutral-50 border-neutral-200 opacity-75'
                  }`}
                >
                  {/* Top Row: Order, Type, Active Toggle, Preview, Reorder, Delete */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-[#0B4F47] text-white font-mono text-[11px] font-bold">
                        #{idx + 1}
                      </span>

                      <select
                        value={item.type}
                        onChange={(e) =>
                          updateItem(idx, {
                            type: e.target.value as HeroShowcaseMediaType,
                            url: '',
                          })
                        }
                        className="px-2.5 py-1 border border-neutral-300 rounded-lg bg-white font-semibold"
                      >
                        <option value="photo">Photo</option>
                        <option value="video">Video</option>
                      </select>

                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-neutral-200 font-semibold text-neutral-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.active}
                          onChange={(e) => updateItem(idx, { active: e.target.checked })}
                          className="rounded text-[#0B4F47]"
                        />
                        <span>{item.active ? 'Active' : 'Inactive'}</span>
                      </label>

                      {isVideo && item.url.trim() && (
                        videoCheck?.valid && !videoCheck.isEmpty ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {videoCheck.kind === 'youtube'
                                ? 'YouTube Video Ready'
                                : videoCheck.kind === 'vimeo'
                                ? 'Vimeo Video Ready'
                                : 'Direct Video Ready'}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>{videoCheck?.error || 'Invalid video URL'}</span>
                          </span>
                        )
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewItemId(isExpandedPreview ? null : item.id)
                        }
                        className="px-2.5 py-1 rounded-lg border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isExpandedPreview ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Hide Preview</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Preview</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => moveItem(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Move item up"
                        className="p-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => moveItem(idx, 1)}
                        disabled={idx === mediaItems.length - 1}
                        aria-label="Move item down"
                        className="p-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        aria-label="Remove showcase item"
                        className="p-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Main Row: Thumbnail + Inputs */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                    {/* Thumbnail Preview (object-contain so full photo is visible) */}
                    <div className="md:col-span-3">
                      <div className="aspect-[16/10] w-full rounded-xl overflow-hidden border border-neutral-200 bg-white flex items-center justify-center p-1">
                        {isVideo ? (
                          videoCheck?.valid && videoCheck.thumbnailUrl ? (
                            <img
                              src={videoCheck.thumbnailUrl}
                              alt="Video thumbnail"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain bg-neutral-900 rounded-lg"
                            />
                          ) : videoCheck?.valid && videoCheck.kind === 'direct' ? (
                            <video
                              src={videoCheck.embedUrl}
                              muted
                              playsInline
                              className="w-full h-full object-contain bg-neutral-900 rounded-lg"
                            />
                          ) : (
                            <div className="flex flex-col items-center justify-center text-neutral-400 gap-1 p-2 text-center">
                              <Film className="w-5 h-5" />
                              <span className="text-[10px]">
                                {videoCheck?.kind === 'vimeo' ? 'Vimeo Video' : 'Paste Video URL'}
                              </span>
                            </div>
                          )
                        ) : safePhotoUrl ? (
                          <img
                            src={safePhotoUrl}
                            alt={item.alt || `Showcase photo ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center text-neutral-400 gap-1 p-2 text-center">
                            <ImageIcon className="w-5 h-5" />
                            <span className="text-[10px]">No Photo Selected</span>
                          </div>
                        )}
                      </div>

                      {!isVideo && (
                        <button
                          type="button"
                          onClick={() => triggerReplacePhoto(item.id)}
                          disabled={replacingItemId === item.id}
                          className="w-full mt-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-700 font-semibold text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Upload className="w-3 h-3" />
                          <span>
                            {replacingItemId === item.id ? 'Uploading...' : 'Upload / Replace'}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* URL + Optional Per-Item Headline & Caption */}
                    <div className="md:col-span-9 space-y-2.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-neutral-500 mb-1">
                          {isVideo
                            ? 'Video URL (YouTube, Vimeo, or direct .mp4 / .webm link) *'
                            : 'Photo URL (or use Upload / Replace button) *'}
                        </label>
                        <input
                          type="text"
                          value={item.url}
                          onChange={(e) => updateItem(idx, { url: e.target.value })}
                          placeholder={
                            isVideo
                              ? 'https://www.youtube.com/watch?v=... or https://example.com/promo.mp4'
                              : 'https://example.com/promo-banner.jpg'
                          }
                          className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white font-mono"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold text-neutral-500 mb-1">
                            Optional Slide Headline (overrides default card headline)
                          </label>
                          <input
                            type="text"
                            value={item.headline || ''}
                            onChange={(e) => updateItem(idx, { headline: e.target.value })}
                            placeholder="Leave blank to use Bottom Caption Card headline"
                            className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-neutral-500 mb-1">
                            Optional Bottom Caption Text (overrides default description)
                          </label>
                          <input
                            type="text"
                            value={item.caption || ''}
                            onChange={(e) => updateItem(idx, { caption: e.target.value })}
                            placeholder="Leave blank to use Bottom Caption Card description"
                            className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Inline Preview */}
                  {isExpandedPreview && (
                    <div className="pt-2 border-t border-neutral-200">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-2">
                        Live Item Preview (Uncropped Display)
                      </p>
                      <div className="w-full max-w-xl rounded-xl overflow-hidden border border-neutral-300 bg-[#062C27] aspect-video flex items-center justify-center">
                        {isVideo ? (
                          videoCheck?.valid && !videoCheck.isEmpty ? (
                            videoCheck.kind === 'direct' ? (
                              <video
                                src={videoCheck.embedUrl}
                                autoPlay
                                muted
                                loop
                                playsInline
                                controls
                                className="w-full h-full object-contain bg-black"
                              />
                            ) : (
                              <iframe
                                src={videoCheck.embedUrl}
                                title="Hero video preview"
                                allow="autoplay; encrypted-media; picture-in-picture"
                                referrerPolicy="strict-origin-when-cross-origin"
                                className="w-full h-full border-0"
                              />
                            )
                          ) : (
                            <p className="text-xs text-rose-300 px-4 text-center">
                              {videoCheck?.error || 'Paste a valid YouTube, Vimeo, or direct .mp4 URL to preview.'}
                            </p>
                          )
                        ) : safePhotoUrl ? (
                          <img
                            src={safePhotoUrl}
                            alt={item.alt || 'Hero photo preview'}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain bg-white p-2"
                          />
                        ) : (
                          <p className="text-xs text-neutral-300">
                            Upload a photo or enter a valid image URL to preview.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 2: Bottom Caption Card Customization */}
      <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
              Bottom Caption Card Settings
            </h4>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Customize the default headline, description, optional action button, card placement, and text alignment for the showcase caption card.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 font-semibold text-neutral-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.showHeroCardCaption !== false}
                onChange={(e) => updateField('showHeroCardCaption', e.target.checked)}
                className="rounded text-[#0B4F47]"
              />
              <span>Visible</span>
            </label>
            <button
              type="button"
              onClick={() => {
                updateField('showHeroCardCaption', true);
                updateField('heroCardTitle', DEFAULT_STORE_SETTINGS.heroCardTitle);
                updateField('heroCardSubtitle', DEFAULT_STORE_SETTINGS.heroCardSubtitle);
                updateField('heroCardBadge', DEFAULT_STORE_SETTINGS.heroCardBadge);
                updateField('heroCardButtonText', '');
                updateField('heroCardButtonUrl', '');
                updateField('heroCardPosition', 'overlay_bottom');
                updateField('heroCardAlignment', 'left');
              }}
              className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Caption</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-semibold text-neutral-700 mb-1">
              Caption Headline
            </label>
            <input
              type="text"
              value={settingsForm.heroCardTitle ?? DEFAULT_STORE_SETTINGS.heroCardTitle}
              onChange={(e) => updateField('heroCardTitle', e.target.value)}
              placeholder="Complete Formulations & Ready-to-Use Cleaning Supplies"
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-semibold text-neutral-700 mb-1">
              Corner Accent Badge (optional)
            </label>
            <input
              type="text"
              value={settingsForm.heroCardBadge ?? DEFAULT_STORE_SETTINGS.heroCardBadge}
              onChange={(e) => updateField('heroCardBadge', e.target.value)}
              placeholder="Direct Dispatch PH"
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-neutral-700 mb-1">
            Caption Description
          </label>
          <input
            type="text"
            value={settingsForm.heroCardSubtitle ?? DEFAULT_STORE_SETTINGS.heroCardSubtitle}
            onChange={(e) => updateField('heroCardSubtitle', e.target.value)}
            placeholder="Home kitchens · Small businesses · Commercial refills"
            className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-neutral-100">
          <div>
            <label className="block font-semibold text-neutral-700 mb-1">
              Action Button Text (optional)
            </label>
            <input
              type="text"
              value={settingsForm.heroCardButtonText || ''}
              onChange={(e) => updateField('heroCardButtonText', e.target.value)}
              placeholder="e.g. View Starter Kits (leave blank to hide button)"
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-semibold text-neutral-700 mb-1">
              Button Destination URL
            </label>
            <input
              type="text"
              value={settingsForm.heroCardButtonUrl || ''}
              onChange={(e) => updateField('heroCardButtonUrl', e.target.value)}
              placeholder="#products, #kits, or https://..."
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-neutral-100">
          <div>
            <label className="block font-semibold text-neutral-700 mb-1">
              Caption Card Position
            </label>
            <select
              value={
                settingsForm.heroCardPosition === 'below_media'
                  ? 'below_media'
                  : 'overlay_bottom'
              }
              onChange={(e) =>
                updateField('heroCardPosition', e.target.value as HeroCaptionPosition)
              }
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
            >
              <option value="overlay_bottom">Overlay at Bottom of Showcase</option>
              <option value="below_media">Below Showcase Media (No Overlap)</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-neutral-700 mb-1">
              Text Alignment
            </label>
            <select
              value={
                settingsForm.heroCardAlignment === 'center' ||
                settingsForm.heroCardAlignment === 'right'
                  ? settingsForm.heroCardAlignment
                  : 'left'
              }
              onChange={(e) =>
                updateField('heroCardAlignment', e.target.value as HeroCaptionAlignment)
              }
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
            >
              <option value="left">Left Aligned</option>
              <option value="center">Center Aligned</option>
              <option value="right">Right Aligned</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};
