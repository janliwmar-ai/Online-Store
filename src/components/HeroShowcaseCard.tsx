import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { ArrowRight } from 'lucide-react';
import { HeroShowcaseMediaItem, WebsiteSettings } from '../types/index.ts';
import {
  DEFAULT_STORE_SETTINGS,
  interpolateSettingText,
  sanitizeActionUrl,
  sanitizeMediaUrl,
} from '../utils/storeSettings.ts';
import { parseProductVideoUrl } from '../utils/productMedia.ts';
import defaultHeroBannerImg from '../assets/images/hero_diy_dishwashing_kit_1795301150132.jpg';

interface HeroShowcaseCardProps {
  settings: WebsiteSettings;
  productCount: number;
  onShopClick: (category?: string) => void;
  onExploreKitsClick: () => void;
}

function buildAutoplayVideoEmbedUrl(
  kind: 'youtube' | 'vimeo',
  videoId: string,
  loopSingle: boolean
): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? encodeURIComponent(window.location.origin)
      : '';

  if (kind === 'youtube') {
    const loopPart = loopSingle ? `&loop=1&playlist=${videoId}` : '';
    const originPart = origin ? `&origin=${origin}` : '';
    return `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&controls=0&rel=0&modestbranding=1&playsinline=1&iv_load_policy=3&disablekb=1&enablejsapi=1${loopPart}${originPart}`;
  }

  return `https://player.vimeo.com/video/${videoId}?autoplay=1&muted=1&controls=0&title=0&byline=0&portrait=0&badge=0&dnt=1&playsinline=1&api=1&loop=${
    loopSingle ? '1' : '0'
  }`;
}

export const HeroShowcaseCard: React.FC<HeroShowcaseCardProps> = ({
  settings,
  productCount,
  onShopClick,
  onExploreKitsClick,
}) => {
  const tokenExtras = useMemo(() => ({ productCount }), [productCount]);

  // Build active playlist from heroShowcaseMedia, falling back cleanly to heroImageUrl or default bundled photo
  const rawActivePlaylist = useMemo<HeroShowcaseMediaItem[]>(() => {
    const configured = Array.isArray(settings.heroShowcaseMedia)
      ? settings.heroShowcaseMedia
          .filter((item) => item && item.active !== false && typeof item.url === 'string' && item.url.trim().length > 0)
          .slice()
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      : [];

    if (configured.length > 0) {
      return configured;
    }

    const legacySingle = sanitizeMediaUrl(settings.heroImageUrl);
    return [
      {
        id: 'default-hero-photo',
        type: 'photo',
        url: legacySingle || defaultHeroBannerImg,
        alt:
          (settings.heroImageAlt ?? DEFAULT_STORE_SETTINGS.heroImageAlt ?? '').trim() ||
          `${settings.businessName || 'BubblesClean Essentials'} showcase`,
        active: true,
        order: 0,
      },
    ];
  }, [settings.heroShowcaseMedia, settings.heroImageUrl, settings.heroImageAlt, settings.businessName]);

  const [failedIds, setFailedIds] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isVisible, setIsVisible] = useState(true);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ytDurationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset failed IDs when the admin changes the media playlist
  const playlistSignature = useMemo(
    () => rawActivePlaylist.map((i) => `${i.id}:${i.type}:${i.url}`).join('|'),
    [rawActivePlaylist]
  );

  useEffect(() => {
    setFailedIds([]);
    setCurrentIndex(0);
    setIsVisible(true);
  }, [playlistSignature]);

  const playableItems = useMemo(() => {
    const filtered = rawActivePlaylist.filter((item) => !failedIds.includes(item.id));
    if (filtered.length > 0) return filtered;
    return [
      {
        id: 'fallback-default-hero',
        type: 'photo' as const,
        url: defaultHeroBannerImg,
        alt: `${settings.businessName || 'BubblesClean Essentials'} showcase`,
        active: true,
        order: 0,
      },
    ];
  }, [rawActivePlaylist, failedIds, settings.businessName]);

  const safeIndex = currentIndex >= playableItems.length ? 0 : currentIndex;
  const activeItem = playableItems[safeIndex];
  const isSingleItem = playableItems.length <= 1;

  const orderMode = settings.heroShowcaseOrderMode === 'fixed' ? 'fixed' : 'random';
  const intervalSeconds = Math.min(60, Math.max(2, Number(settings.heroShowcaseIntervalSeconds) || 5));
  const maxVideoSeconds = Math.max(0, Number(settings.heroShowcaseVideoMaxDurationSeconds) || 0);
  const loopSingleVideo = settings.heroShowcaseLoopSingleVideo !== false;

  const pickNextIndex = useCallback(
    (fromIndex: number, count: number): number => {
      if (count <= 1) return 0;
      if (orderMode === 'fixed') {
        return (fromIndex + 1) % count;
      }
      // Random selection avoiding the exact same consecutive item
      const candidates: number[] = [];
      for (let i = 0; i < count; i++) {
        if (i !== fromIndex) candidates.push(i);
      }
      return candidates[Math.floor(Math.random() * candidates.length)];
    },
    [orderMode]
  );

  const advanceSlide = useCallback(() => {
    if (playableItems.length <= 1) return;
    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current);
    }
    setIsVisible(false);
    transitionTimerRef.current = setTimeout(() => {
      setCurrentIndex((prev) => pickNextIndex(prev >= playableItems.length ? 0 : prev, playableItems.length));
      setIsVisible(true);
    }, 320);
  }, [playableItems.length, pickNextIndex]);

  const handleItemError = useCallback(
    (itemId: string) => {
      if (itemId === 'fallback-default-hero') return;
      setFailedIds((prev) => (prev.includes(itemId) ? prev : [...prev, itemId]));
      setCurrentIndex(0);
      setIsVisible(true);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
      if (ytDurationTimerRef.current) clearTimeout(ytDurationTimerRef.current);
    };
  }, []);

  // Parse video metadata when activeItem is a video
  const parsedVideo = useMemo(() => {
    if (activeItem.type !== 'video') return null;
    return parseProductVideoUrl(activeItem.url);
  }, [activeItem.type, activeItem.url]);

  // If an invalid video somehow makes it into the playlist, skip it immediately
  useEffect(() => {
    if (activeItem.type === 'video' && (!parsedVideo || !parsedVideo.valid || parsedVideo.isEmpty)) {
      handleItemError(activeItem.id);
    }
  }, [activeItem.id, activeItem.type, parsedVideo, handleItemError]);

  // Photo automatic timer
  useEffect(() => {
    if (activeItem.type !== 'photo' || isSingleItem) return;
    const timer = setTimeout(() => {
      advanceSlide();
    }, intervalSeconds * 1000);
    return () => clearTimeout(timer);
  }, [activeItem.id, activeItem.type, safeIndex, isSingleItem, intervalSeconds, advanceSlide]);

  // Direct HTML5 <video> muted autoplay trigger
  useEffect(() => {
    if (activeItem.type !== 'video' || parsedVideo?.kind !== 'direct') return;
    const videoEl = videoRef.current;
    if (!videoEl) return;
    videoEl.muted = true;
    videoEl.playsInline = true;
    const playPromise = videoEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Autoplay blocked or unplayable: skip gracefully if other items exist
        if (!isSingleItem) {
          handleItemError(activeItem.id);
        }
      });
    }
  }, [activeItem.id, activeItem.type, parsedVideo?.kind, safeIndex, isSingleItem, handleItemError]);

  // Optional explicit max duration cutoff for videos (only when Super Admin configures > 0s)
  useEffect(() => {
    if (activeItem.type !== 'video' || isSingleItem || maxVideoSeconds <= 0) return;
    const timer = setTimeout(() => {
      advanceSlide();
    }, maxVideoSeconds * 1000);
    return () => clearTimeout(timer);
  }, [activeItem.id, activeItem.type, safeIndex, isSingleItem, maxVideoSeconds, advanceSlide]);

  // Listen to YouTube & Vimeo postMessage events for natural video-end & error skipping
  useEffect(() => {
    if (activeItem.type !== 'video' || !parsedVideo || parsedVideo.kind === 'direct') return;

    if (ytDurationTimerRef.current) {
      clearTimeout(ytDurationTimerRef.current);
      ytDurationTimerRef.current = null;
    }

    const onMessage = (event: MessageEvent) => {
      if (!event.origin) return;
      const isYoutubeOrigin =
        event.origin.includes('youtube.com') || event.origin.includes('youtube-nocookie.com');
      const isVimeoOrigin = event.origin.includes('vimeo.com');
      if (!isYoutubeOrigin && !isVimeoOrigin) return;

      let msg: any = event.data;
      if (typeof msg === 'string') {
        try {
          msg = JSON.parse(msg);
        } catch {
          return;
        }
      }
      if (!msg || typeof msg !== 'object') return;

      if (isYoutubeOrigin && parsedVideo.kind === 'youtube') {
        // YouTube Player State 0 = ENDED
        if (
          (msg.event === 'onStateChange' && msg.info === 0) ||
          (msg.event === 'infoDelivery' && msg.info && msg.info.playerState === 0)
        ) {
          if (!isSingleItem) {
            advanceSlide();
          }
          return;
        }
        if (msg.event === 'onError') {
          handleItemError(activeItem.id);
          return;
        }
        // Fallback safety timer using reported YouTube duration if no maxVideoSeconds set
        if (
          !isSingleItem &&
          maxVideoSeconds === 0 &&
          msg.event === 'infoDelivery' &&
          msg.info &&
          typeof msg.info.duration === 'number' &&
          msg.info.duration > 1 &&
          !ytDurationTimerRef.current
        ) {
          const fallbackMs = Math.ceil((msg.info.duration + 1.2) * 1000);
          ytDurationTimerRef.current = setTimeout(() => {
            advanceSlide();
          }, fallbackMs);
        }
      }

      if (isVimeoOrigin && parsedVideo.kind === 'vimeo') {
        if (msg.event === 'finish' || msg.event === 'ended') {
          if (!isSingleItem) {
            advanceSlide();
          }
          return;
        }
        if (msg.event === 'error') {
          handleItemError(activeItem.id);
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (ytDurationTimerRef.current) {
        clearTimeout(ytDurationTimerRef.current);
        ytDurationTimerRef.current = null;
      }
    };
  }, [activeItem.id, activeItem.type, parsedVideo, isSingleItem, maxVideoSeconds, advanceSlide, handleItemError]);

  const handleEmbedLoad = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !parsedVideo) return;
    try {
      if (parsedVideo.kind === 'youtube') {
        win.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*');
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }),
          '*'
        );
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'] }),
          '*'
        );
      } else if (parsedVideo.kind === 'vimeo') {
        win.postMessage(JSON.stringify({ method: 'addEventListener', value: 'finish' }), '*');
        win.postMessage(JSON.stringify({ method: 'addEventListener', value: 'error' }), '*');
      }
    } catch {
      // Ignore cross-origin postMessage restrictions
    }
  };

  // Bottom Caption Card content (per-item override falls back cleanly to global settings)
  const captionTitle = interpolateSettingText(
    activeItem.headline?.trim() ||
      settings.heroCardTitle ||
      DEFAULT_STORE_SETTINGS.heroCardTitle ||
      '',
    settings,
    tokenExtras
  );
  const captionSubtitle = interpolateSettingText(
    activeItem.caption?.trim() ||
      settings.heroCardSubtitle ||
      DEFAULT_STORE_SETTINGS.heroCardSubtitle ||
      '',
    settings,
    tokenExtras
  );
  const captionBadge = interpolateSettingText(
    settings.heroCardBadge ?? DEFAULT_STORE_SETTINGS.heroCardBadge ?? '',
    settings,
    tokenExtras
  );
  const captionButtonText = (settings.heroCardButtonText || '').trim();
  const captionButtonUrl = sanitizeActionUrl(settings.heroCardButtonUrl);
  const captionPosition =
    settings.heroCardPosition === 'below_media' ? 'below_media' : 'overlay_bottom';
  const captionAlignment =
    settings.heroCardAlignment === 'center' || settings.heroCardAlignment === 'right'
      ? settings.heroCardAlignment
      : 'left';

  const hasCaptionContent = Boolean(
    captionTitle || captionSubtitle || captionBadge || captionButtonText
  );
  const showCaption = settings.showHeroCardCaption !== false && hasCaptionContent;

  const alignmentClasses =
    captionAlignment === 'center'
      ? 'items-center text-center justify-center'
      : captionAlignment === 'right'
      ? 'items-end text-right justify-end'
      : 'items-start text-left justify-between';

  const handleCaptionCtaClick = () => {
    if (!captionButtonUrl || captionButtonUrl === '#products' || captionButtonUrl === '#shop') {
      onShopClick('all');
      return;
    }
    if (captionButtonUrl === '#kits') {
      onExploreKitsClick();
      return;
    }
    if (captionButtonUrl.startsWith('#')) {
      const target = document.getElementById(captionButtonUrl.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
        return;
      }
      onShopClick('all');
      return;
    }
    window.location.href = captionButtonUrl;
  };

  const renderCaptionButton = () => {
    if (!captionButtonText) return null;
    const isExternal =
      captionButtonUrl.startsWith('https://') || captionButtonUrl.startsWith('http://');
    const btnClasses =
      'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#A3E635] hover:bg-[#B4F04A] text-[#072E29] font-extrabold text-xs tracking-wide transition-colors cursor-pointer whitespace-nowrap shadow-xs';
    if (isExternal) {
      return (
        <a
          href={captionButtonUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={btnClasses}
        >
          <span>{captionButtonText}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </a>
      );
    }
    return (
      <button type="button" onClick={handleCaptionCtaClick} className={btnClasses}>
        <span>{captionButtonText}</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    );
  };

  const renderCaptionContent = (isBelow: boolean) => (
    <div
      className={
        isBelow
          ? `bg-[#052420] border-t border-white/10 px-5 py-4 sm:px-6 sm:py-4 flex flex-col gap-2.5 ${alignmentClasses}`
          : `absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[#052420]/95 via-[#052420]/70 to-transparent px-5 py-4 sm:px-6 sm:py-5 flex ${
              captionAlignment === 'left' ? 'flex-wrap items-end justify-between' : 'flex-col'
            } gap-3 ${alignmentClasses}`
      }
    >
      <div className={captionAlignment === 'left' ? 'min-w-0 flex-1' : 'w-full'}>
        {captionTitle && <p className="text-sm font-bold text-white leading-snug">{captionTitle}</p>}
        {captionSubtitle && (
          <p className="text-xs text-[#C5ECE1] mt-0.5 leading-relaxed">{captionSubtitle}</p>
        )}
      </div>
      <div
        className={`flex flex-wrap items-center gap-2.5 ${
          captionAlignment === 'center'
            ? 'justify-center'
            : captionAlignment === 'right'
            ? 'justify-end'
            : ''
        }`}
      >
        {renderCaptionButton()}
        {captionBadge && (
          <span className="font-mono text-xs font-semibold text-[#A3E635] whitespace-nowrap">
            {captionBadge}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <div className="relative w-full rounded-2xl overflow-hidden bg-[#062C27] border border-white/15 shadow-2xl flex flex-col min-h-[300px] sm:min-h-[370px] lg:min-h-[430px]">
      {/* Media Viewport — Full Uncropped Photo (object-contain) or Responsive Inline Video */}
      <div className="relative flex-1 w-full min-h-[250px] sm:min-h-[310px] lg:min-h-[340px] bg-[#062C27] flex items-center justify-center overflow-hidden">
        <div
          key={`${activeItem.id}-${safeIndex}`}
          className={`w-full h-full flex items-center justify-center transition-opacity duration-500 ease-in-out ${
            isVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {activeItem.type === 'video' && parsedVideo && parsedVideo.valid && !parsedVideo.isEmpty ? (
            parsedVideo.kind === 'direct' ? (
              <video
                ref={videoRef}
                key={activeItem.url}
                src={parsedVideo.embedUrl}
                autoPlay
                muted
                playsInline
                loop={isSingleItem && loopSingleVideo}
                controls={false}
                onEnded={() => {
                  if (!isSingleItem) advanceSlide();
                }}
                onError={() => handleItemError(activeItem.id)}
                className="w-full h-full max-h-[430px] object-contain bg-[#052420]"
              />
            ) : (
              <div className="w-full h-full min-h-[250px] sm:min-h-[310px] lg:min-h-[340px] flex items-center justify-center bg-[#052420]">
                <div className="w-full aspect-video max-h-full">
                  <iframe
                    ref={iframeRef}
                    key={`${parsedVideo.kind}-${parsedVideo.videoId}-${safeIndex}`}
                    src={buildAutoplayVideoEmbedUrl(
                      parsedVideo.kind!,
                      parsedVideo.videoId!,
                      isSingleItem && loopSingleVideo
                    )}
                    title={activeItem.headline || activeItem.alt || 'Promotional showcase video'}
                    onLoad={handleEmbedLoad}
                    onError={() => handleItemError(activeItem.id)}
                    allow="autoplay; encrypted-media; picture-in-picture"
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="w-full h-full border-0"
                  />
                </div>
              </div>
            )
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-white/95 p-2 sm:p-3">
              <img
                src={activeItem.url}
                alt={
                  activeItem.alt ||
                  activeItem.headline ||
                  settings.heroImageAlt ||
                  `${settings.businessName || 'BubblesClean Essentials'} showcase`
                }
                referrerPolicy="no-referrer"
                onError={() => handleItemError(activeItem.id)}
                className="w-full h-full max-h-[420px] object-contain select-none"
              />
            </div>
          )}
        </div>

        {/* Subtle progress indicator bars when multiple media items are active */}
        {playableItems.length > 1 && (
          <div
            aria-hidden="true"
            className="absolute top-3 inset-x-4 z-10 flex items-center gap-1.5 pointer-events-none"
          >
            {playableItems.map((it, idx) => (
              <span
                key={it.id}
                className={`h-1 rounded-full transition-all duration-300 ${
                  idx === safeIndex
                    ? 'flex-[2] bg-[#A3E635] shadow-xs'
                    : 'flex-1 bg-white/35'
                }`}
              />
            ))}
          </div>
        )}

        {/* Overlay Bottom Caption Card */}
        {showCaption && captionPosition === 'overlay_bottom' && renderCaptionContent(false)}
      </div>

      {/* Below-Media Bottom Caption Card */}
      {showCaption && captionPosition === 'below_media' && renderCaptionContent(true)}
    </div>
  );
};
