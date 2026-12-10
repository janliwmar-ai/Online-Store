import React, { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { SlideshowPhoto } from '../types/index.ts';

export const HomeSlideshow: React.FC = () => {
  const { slideshow } = useStore();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const lastIndexRef = useRef(0);

  const activePhotos: SlideshowPhoto[] = React.useMemo(() => {
    if (!slideshow || !slideshow.enabled || !Array.isArray(slideshow.photos)) {
      return [];
    }
    return [...slideshow.photos].sort((a, b) => a.order - b.order);
  }, [slideshow]);

  // Keep index within bounds if photos length changes
  useEffect(() => {
    if (currentIndex >= activePhotos.length && activePhotos.length > 0) {
      setCurrentIndex(0);
      lastIndexRef.current = 0;
    }
  }, [activePhotos.length, currentIndex]);

  // Automatic random photo switching every configured interval (default 5s)
  useEffect(() => {
    if (activePhotos.length <= 1 || isPaused) {
      return;
    }

    const intervalMs = Math.max(2, slideshow?.intervalSeconds || 5) * 1000;

    const timer = setInterval(() => {
      setCurrentIndex((prevIndex) => {
        const total = activePhotos.length;
        if (total <= 1) return 0;

        let nextIndex: number;
        do {
          nextIndex = Math.floor(Math.random() * total);
        } while (nextIndex === prevIndex && total > 1);

        lastIndexRef.current = nextIndex;
        return nextIndex;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [activePhotos.length, isPaused, slideshow?.intervalSeconds]);

  if (activePhotos.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Promotional Photo Slideshow"
      className="w-full bg-white py-12 sm:py-14 border-b border-[#0B4F47]/10"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
          <div>
            <p className="text-xs font-bold tracking-wider text-[#0B4F47]">
              Promotional Showcase
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#182423] tracking-tight mt-0.5">
              Featured Highlights & Product Gallery
            </h2>
          </div>
          <p className="text-xs font-mono text-[#526461] tabular-nums">
            Slide {currentIndex + 1} of {activePhotos.length}
            {isPaused ? ' · Paused' : ''}
          </p>
        </div>

        {/* Slideshow Frame */}
        <div className="relative overflow-hidden rounded-2xl shadow-md bg-[#072E29] border border-[#0B4F47]/15">
          <div className="relative w-full aspect-[4/3] sm:aspect-[16/8] md:aspect-[21/9] min-h-[260px] sm:min-h-[340px] md:min-h-[420px] max-h-[500px] bg-[#062622] flex items-center justify-center overflow-hidden">
            {activePhotos.map((photo, idx) => {
              const isActive = idx === currentIndex;
              return (
                <div
                  key={photo.id || idx}
                  className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
                    isActive ? 'opacity-100 z-10 pointer-events-auto' : 'opacity-0 z-0 pointer-events-none'
                  }`}
                  aria-hidden={!isActive}
                >
                  {/* Soft blurred backdrop preserving natural image aspect ratio */}
                  <div
                    className="absolute inset-0 bg-cover bg-center filter blur-2xl scale-110 opacity-25"
                    style={{ backgroundImage: `url(${photo.url})` }}
                  />

                  <img
                    src={photo.url}
                    alt={photo.title || `Promotional slideshow photo ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="relative w-full h-full object-contain z-10"
                    loading={idx === 0 ? 'eager' : 'lazy'}
                  />

                  {(photo.title || photo.caption) && (
                    <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[#052420]/90 via-[#052420]/50 to-transparent p-5 sm:p-8 text-white">
                      <div className="max-w-3xl space-y-1">
                        {photo.title && (
                          <h3 className="text-lg sm:text-2xl font-extrabold tracking-tight text-white">
                            {photo.title}
                          </h3>
                        )}
                        {photo.caption && (
                          <p className="text-xs sm:text-sm text-[#DDF3EE] line-clamp-2 max-w-2xl leading-relaxed">
                            {photo.caption}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Navigation Arrows */}
            {activePhotos.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setCurrentIndex((prev) => (prev - 1 + activePhotos.length) % activePhotos.length)
                  }
                  className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-xl bg-[#072E29]/70 hover:bg-[#072E29] text-white border border-white/15 backdrop-blur-xs transition-all flex items-center justify-center cursor-pointer"
                  aria-label="Previous promotional photo"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentIndex((prev) => (prev + 1) % activePhotos.length)}
                  className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-xl bg-[#072E29]/70 hover:bg-[#072E29] text-white border border-white/15 backdrop-blur-xs transition-all flex items-center justify-center cursor-pointer"
                  aria-label="Next promotional photo"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            {/* Pagination Indicators */}
            {activePhotos.length > 1 && (
              <div className="absolute bottom-4 right-4 sm:right-6 z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#052420]/70 backdrop-blur-xs border border-white/10">
                {activePhotos.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`transition-all duration-300 rounded-full cursor-pointer ${
                      idx === currentIndex
                        ? 'w-6 h-2 bg-[#A3E635]'
                        : 'w-2 h-2 bg-white/45 hover:bg-white'
                    }`}
                    aria-label={`View slide ${idx + 1}`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
