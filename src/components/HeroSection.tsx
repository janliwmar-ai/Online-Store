import React from 'react';
import {
  ArrowRight,
  Layers,
  ShieldCheck,
  Truck,
  CreditCard,
  PackageCheck,
  FlaskConical,
  BadgePercent,
  ShoppingCart,
  Headphones,
  Check,
  Sparkles,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { StorefrontIconKey } from '../types/index.ts';
import {
  DEFAULT_HERO_TRUST_ITEMS,
  DEFAULT_STORE_SETTINGS,
  interpolateSettingText,
} from '../utils/storeSettings.ts';
import { HeroShowcaseCard } from './HeroShowcaseCard.tsx';

function renderTrustIcon(icon: StorefrontIconKey) {
  switch (icon) {
    case 'truck':
      return <Truck className="w-4 h-4 text-[#A3E635] shrink-0" />;
    case 'credit-card':
      return <CreditCard className="w-4 h-4 text-[#A3E635] shrink-0" />;
    case 'shield':
      return <ShieldCheck className="w-4 h-4 text-[#A3E635] shrink-0" />;
    case 'flask':
      return <FlaskConical className="w-4 h-4 text-[#A3E635] shrink-0" />;
    case 'percent':
      return <BadgePercent className="w-4 h-4 text-[#A3E635] shrink-0" />;
    case 'cart':
      return <ShoppingCart className="w-4 h-4 text-[#A3E635] shrink-0" />;
    case 'headphones':
      return <Headphones className="w-4 h-4 text-[#A3E635] shrink-0" />;
    case 'sparkles':
      return <Sparkles className="w-4 h-4 text-[#A3E635] shrink-0" />;
    case 'check':
      return <Check className="w-4 h-4 text-[#A3E635] shrink-0" />;
    case 'package':
    default:
      return <PackageCheck className="w-4 h-4 text-[#A3E635] shrink-0" />;
  }
}

interface HeroSectionProps {
  onShopClick: (category?: string) => void;
  onExploreKitsClick: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onShopClick,
  onExploreKitsClick,
}) => {
  const { settings, products } = useStore();

  const tokenExtras = { productCount: products.length };
  const heroTagline = (
    settings.heroTagline ?? DEFAULT_STORE_SETTINGS.heroTagline ?? ''
  ).trim();
  const heroHeadline = (
    settings.heroHeadline ?? DEFAULT_STORE_SETTINGS.heroHeadline
  ).trim();
  const heroHeadlineHighlight = (
    settings.heroHeadlineHighlight ?? DEFAULT_STORE_SETTINGS.heroHeadlineHighlight ?? ''
  ).trim();
  const heroSubheadline = interpolateSettingText(
    settings.heroSubheadline ?? DEFAULT_STORE_SETTINGS.heroSubheadline,
    settings,
    tokenExtras
  );
  const primaryCtaLabel = (
    settings.heroPrimaryCtaLabel ?? DEFAULT_STORE_SETTINGS.heroPrimaryCtaLabel ?? 'SHOP NOW'
  ).trim();
  const secondaryCtaLabel = (
    settings.heroSecondaryCtaLabel ??
    DEFAULT_STORE_SETTINGS.heroSecondaryCtaLabel ??
    'EXPLORE OUR KITS'
  ).trim();

  const stat1Raw =
    settings.heroStat1Value ?? DEFAULT_STORE_SETTINGS.heroStat1Value ?? '{productCount} Items';
  const stat1Value =
    stat1Raw.includes('{productCount}') && products.length === 0
      ? 'Ready Stock'
      : interpolateSettingText(stat1Raw, settings, tokenExtras);
  const stat1Label = interpolateSettingText(
    settings.heroStat1Label ?? DEFAULT_STORE_SETTINGS.heroStat1Label ?? '',
    settings,
    tokenExtras
  );

  const stat2Value = interpolateSettingText(
    settings.heroStat2Value ?? DEFAULT_STORE_SETTINGS.heroStat2Value ?? '',
    settings,
    tokenExtras
  );
  const stat2Label = interpolateSettingText(
    settings.heroStat2Label ?? DEFAULT_STORE_SETTINGS.heroStat2Label ?? '',
    settings,
    tokenExtras
  );

  const stat3Value = interpolateSettingText(
    settings.heroStat3Value ?? DEFAULT_STORE_SETTINGS.heroStat3Value ?? '',
    settings,
    tokenExtras
  );
  const stat3Label = interpolateSettingText(
    settings.heroStat3Label ?? DEFAULT_STORE_SETTINGS.heroStat3Label ?? '',
    settings,
    tokenExtras
  );

  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-[#07352F] via-[#0B4F47] to-[#0E6258] text-white">
      {/* Subtle geometric mint radial glow for clean depth without clutter */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 w-[480px] h-[480px] rounded-full bg-[#34B399]/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -left-24 w-[420px] h-[420px] rounded-full bg-[#A3E635]/10 blur-3xl"
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          {/* Left Column: Primary Promotional Message & CTAs */}
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tracking-wide text-[#A7E8D8]">
              <span>{settings.businessName || 'BubblesClean Essentials'}</span>
              {heroTagline && (
                <>
                  <span aria-hidden="true" className="text-white/40">·</span>
                  <span>{heroTagline}</span>
                </>
              )}
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[3.1rem] font-extrabold text-white tracking-tight leading-[1.1] [text-wrap:balance]">
              {heroHeadline}
              {heroHeadline && heroHeadlineHighlight ? ' ' : ''}
              {heroHeadlineHighlight && (
                <span className="text-[#A3E635]">{heroHeadlineHighlight}</span>
              )}
            </h1>

            {heroSubheadline && (
              <p className="text-base sm:text-lg text-[#DDF3EE] leading-relaxed max-w-xl">
                {heroSubheadline}
              </p>
            )}

            {/* Primary & Secondary Action Buttons */}
            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              {primaryCtaLabel && (
                <button
                  onClick={() => onShopClick('all')}
                  className="px-7 py-3.5 bg-[#A3E635] hover:bg-[#B4F04A] active:scale-[0.98] text-[#072E29] font-extrabold text-sm tracking-wide rounded-xl shadow-md hover:shadow-lg transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <span>{primaryCtaLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {settings.showHeroSecondaryCta !== false && secondaryCtaLabel && (
                <button
                  onClick={onExploreKitsClick}
                  className="px-7 py-3.5 bg-white/10 hover:bg-white/20 active:scale-[0.98] text-white border border-white/25 font-bold text-sm tracking-wide rounded-xl backdrop-blur-xs transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Layers className="w-4 h-4 text-[#A7E8D8]" />
                  <span>{secondaryCtaLabel}</span>
                </button>
              )}
            </div>

            {/* Concise Real Store Specifications */}
            {settings.showHeroStats !== false && (
              <div className="pt-6 mt-2 border-t border-white/15 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                {(stat1Value || stat1Label) && (
                  <div>
                    <p className="font-mono text-lg font-bold text-white tabular-nums">
                      {stat1Value}
                    </p>
                    <p className="text-[#B5E5DA]">{stat1Label}</p>
                  </div>
                )}
                {(stat2Value || stat2Label) && (
                  <div>
                    <p className="font-mono text-lg font-bold text-[#A3E635] tabular-nums">
                      {stat2Value}
                    </p>
                    <p className="text-[#B5E5DA]">{stat2Label}</p>
                  </div>
                )}
                {(stat3Value || stat3Label) && (
                  <div className="col-span-2 sm:col-span-1">
                    <p className="font-mono text-lg font-bold text-white">{stat3Value}</p>
                    <p className="text-[#B5E5DA]">{stat3Label}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Commercial Hero Multi-Photo & Auto-Video Showcase */}
          <div className="lg:col-span-6 flex">
            <HeroShowcaseCard
              settings={settings}
              productCount={products.length}
              onShopClick={onShopClick}
              onExploreKitsClick={onExploreKitsClick}
            />
          </div>
        </div>
      </div>

      {/* Clean Store Assurances Strip (Managed in Store Settings) */}
      {settings.showHeroTrustStrip !== false &&
        (settings.heroTrustItems || DEFAULT_HERO_TRUST_ITEMS).length > 0 && (
          <div className="bg-[#062C27]/80 border-t border-white/10">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
              <div
                className={`grid grid-cols-2 ${
                  (settings.heroTrustItems || DEFAULT_HERO_TRUST_ITEMS).length <= 3
                    ? 'lg:grid-cols-3'
                    : 'lg:grid-cols-4'
                } gap-4 text-xs text-[#DDF3EE]`}
              >
                {(settings.heroTrustItems || DEFAULT_HERO_TRUST_ITEMS).map((item, idx) => (
                  <div key={`${item.text}-${idx}`} className="flex items-center gap-2.5">
                    {renderTrustIcon(item.icon)}
                    <span>{interpolateSettingText(item.text, settings, tokenExtras)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
    </section>
  );
};
