import React from 'react';
import {
  PackageCheck,
  FlaskConical,
  BadgePercent,
  ShoppingCart,
  Headphones,
  ArrowRight,
  Truck,
  ShieldCheck,
  MessageSquare,
  Check,
  Copy,
  Tag,
  CreditCard,
  Sparkles,
  Star,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { StorefrontIconKey } from '../types/index.ts';
import {
  DEFAULT_FEATURED_VOUCHERS,
  DEFAULT_GUARANTEE_BULLETS,
  DEFAULT_WHY_CHOOSE_US_ITEMS,
  interpolateSettingText,
} from '../utils/storeSettings.ts';

interface BrandExperienceSectionsProps {
  onShopClick: () => void;
  onContactClick: () => void;
  onTrackClick: () => void;
  onCopyCode: (code: string) => void;
  copiedCode: string | null;
}

function getStorefrontIconComponent(icon: StorefrontIconKey) {
  switch (icon) {
    case 'flask':
      return FlaskConical;
    case 'percent':
      return BadgePercent;
    case 'cart':
      return ShoppingCart;
    case 'headphones':
      return Headphones;
    case 'shield':
      return ShieldCheck;
    case 'truck':
      return Truck;
    case 'credit-card':
      return CreditCard;
    case 'check':
      return Check;
    case 'sparkles':
      return Sparkles;
    case 'package':
    default:
      return PackageCheck;
  }
}

export const WhyChooseUsSection: React.FC = () => {
  const { settings } = useStore();

  if (settings.showWhyChooseUs === false) {
    return null;
  }

  const pillars = settings.whyChooseUsItems || DEFAULT_WHY_CHOOSE_US_ITEMS;
  if (pillars.length === 0) {
    return null;
  }

  const kicker = settings.whyChooseUsKicker || 'Built for Households & Entrepreneurs';
  const title = settings.whyChooseUsTitle || 'Why Choose Us?';
  const subtitle =
    settings.whyChooseUsSubtitle ||
    'Trusted formulations, transparent pricing, and dependable fulfillment from our dispatch hub straight to your doorstep.';

  const desktopColsClass =
    pillars.length === 1
      ? 'lg:grid-cols-1'
      : pillars.length === 2
      ? 'lg:grid-cols-2'
      : pillars.length === 3
      ? 'lg:grid-cols-3'
      : pillars.length === 4
      ? 'lg:grid-cols-4'
      : 'lg:grid-cols-5';

  return (
    <section className="py-14 sm:py-18 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl space-y-2 mb-10">
          {kicker && (
            <p className="text-xs font-bold tracking-wider text-[#0B4F47]">
              {interpolateSettingText(kicker, settings)}
            </p>
          )}
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#182423] tracking-tight">
            {interpolateSettingText(title, settings)}
          </h2>
          {subtitle && (
            <p className="text-sm text-[#4A5D5A] leading-relaxed">
              {interpolateSettingText(subtitle, settings)}
            </p>
          )}
        </div>

        <div className={`grid grid-cols-1 sm:grid-cols-2 ${desktopColsClass} gap-5`}>
          {pillars.map((pillar, idx) => {
            const Icon = getStorefrontIconComponent(pillar.icon);
            return (
              <div
                key={`${pillar.title}-${idx}`}
                className="p-6 rounded-2xl bg-[#F5F8F7] border border-[#0B4F47]/10 flex flex-col gap-3.5 hover:bg-[#E6F7F2]/55 hover:border-[#0B4F47]/25 transition-colors"
              >
                <div className="w-11 h-11 rounded-xl bg-[#0B4F47] text-[#A3E635] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-[#182423] leading-snug">
                  {interpolateSettingText(pillar.title, settings)}
                </h3>
                <p className="text-xs text-[#4A5D5A] leading-relaxed">
                  {interpolateSettingText(pillar.description, settings)}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export const HowItWorksSection: React.FC<{ onShopClick: () => void }> = ({ onShopClick }) => {
  const steps = [
    {
      number: '01',
      title: 'Choose Your Dishwashing Kit',
      description:
        'Browse our live catalog to pick the dishwashing kit, concentrate, refill pouch, or cleaning supply suited to your home or business volume.',
      image: '/src/assets/images/step_choose_kit_1795301144285.jpg',
      alt: 'Selecting a DIY dishwashing liquid starter kit with measured pouches and bottles',
    },
    {
      number: '02',
      title: 'Receive Your Ingredients',
      description:
        'Every order is sealed securely against leaks and dispatched promptly with waybill tracking straight to your delivery address.',
      image: '/src/assets/images/step_receive_ingredients_1795301143781.jpg',
      alt: 'Receiving securely packed dishwashing ingredients and refill supplies at home',
    },
    {
      number: '03',
      title: 'Mix and Create Your Own Dishwashing Liquid',
      description:
        'Follow our straightforward dilution and blending steps to produce thick, grease-cutting dishwashing liquid ready to bottle and use.',
      image: '/src/assets/images/step_mix_create_1795301143554.jpg',
      alt: 'Pouring freshly mixed bright green dishwashing liquid into a pump dispenser bottle',
    },
  ];

  return (
    <section className="py-14 sm:py-18 bg-[#E6F7F2]/45 border-y border-[#0B4F47]/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-bold tracking-wider text-[#0B4F47]">
              Simple Three-Step Process
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#182423] tracking-tight">
              How It Works
            </h2>
            <p className="text-sm text-[#4A5D5A]">
              From ordering your ingredients online to bottling sparkling, commercial-quality dishwashing liquid at home.
            </p>
          </div>

          <button
            onClick={onShopClick}
            className="px-5 py-2.5 bg-[#0B4F47] hover:bg-[#083C36] text-white text-xs font-bold rounded-xl transition-colors flex items-center gap-2 cursor-pointer self-start md:self-auto whitespace-nowrap"
          >
            <span>Start Shopping Kits</span>
            <ArrowRight className="w-4 h-4 text-[#A3E635]" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
          {steps.map((step) => (
            <div
              key={step.number}
              className="bg-white rounded-2xl border border-[#0B4F47]/10 overflow-hidden shadow-xs flex flex-col"
            >
              <div className="aspect-4/3 bg-[#F5F8F7] overflow-hidden border-b border-neutral-100">
                <img
                  src={step.image}
                  alt={step.alt}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 space-y-2.5 flex-1 flex flex-col">
                <span className="font-mono text-xs font-bold text-[#0B4F47]">
                  Step {step.number}
                </span>
                <h3 className="text-base font-bold text-[#182423] leading-snug">
                  {step.title}
                </h3>
                <p className="text-xs text-[#4A5D5A] leading-relaxed">
                  {step.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export const PromoCouponBar: React.FC<{
  onCopyCode: (code: string) => void;
  copiedCode: string | null;
}> = ({ onCopyCode, copiedCode }) => {
  const { settings } = useStore();

  if (settings.showVoucherBar === false) {
    return null;
  }

  const vouchers = settings.featuredVouchers || DEFAULT_FEATURED_VOUCHERS;
  if (vouchers.length === 0) {
    return null;
  }

  const barTitle = settings.voucherBarTitle || 'Active Store Voucher Codes';
  const barSubtitle =
    settings.voucherBarSubtitle || 'Click a code to copy and apply at checkout';

  return (
    <section className="bg-[#0B4F47] text-white py-5 border-y border-[#07352F]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/10 text-[#A3E635] flex items-center justify-center shrink-0">
            <Tag className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">
              {interpolateSettingText(barTitle, settings)}
            </h3>
            {barSubtitle && (
              <p className="text-xs text-[#C5ECE1]">
                {interpolateSettingText(barSubtitle, settings)}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {vouchers.map((voucher, idx) => (
            <button
              key={`${voucher.code}-${idx}`}
              type="button"
              onClick={() => onCopyCode(voucher.code)}
              className="flex-1 sm:flex-initial px-4 py-2.5 bg-[#07352F] hover:bg-[#052723] border border-white/15 rounded-xl text-xs flex items-center justify-between sm:justify-start gap-2.5 transition-colors cursor-pointer"
            >
              <span className="font-mono font-bold text-[#A3E635]">{voucher.code}</span>
              {voucher.label && (
                <span className="text-[#DDF3EE] text-[11px]">
                  {interpolateSettingText(voucher.label, settings)}
                </span>
              )}
              {copiedCode === voucher.code ? (
                <Check className="w-3.5 h-3.5 text-[#A3E635] shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#A7E8D8] shrink-0" />
              )}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};

export const CustomerTrustSection: React.FC<
  Pick<BrandExperienceSectionsProps, 'onContactClick' | 'onTrackClick'>
> = ({ onContactClick, onTrackClick }) => {
  const { settings } = useStore();

  if (settings.showCustomerTrustSection === false) {
    return null;
  }

  const kicker = settings.customerTrustKicker || 'Customer Trust & Transparency';
  const title =
    settings.customerTrustTitle || 'Verified Customer Reviews & Order Assurance';
  const subtitle =
    settings.customerTrustSubtitle ||
    'We publish only genuine reviews from verified store records—never fabricated ratings or placeholder testimonials.';
  const showTrackBtn = settings.showTrackWaybillButton !== false;
  const trackBtnLabel = settings.trackWaybillButtonLabel || 'Track Your Waybill';

  const testimonialsTitle =
    settings.testimonialsTitle || 'Verified Customer Testimonials';
  const testimonialsEmptyMessage =
    settings.testimonialsEmptyMessage ||
    'No verified customer reviews are currently stored in the database yet. Once verified customers submit order reviews, their genuine feedback will be displayed directly here.';
  const testimonialsFooterPrompt = interpolateSettingText(
    settings.testimonialsFooterPrompt ||
      'Ordered from {businessName}? Share your experience with our support team.',
    settings
  );
  const testimonialsButtonLabel =
    settings.testimonialsButtonLabel || 'Send Customer Feedback';
  const verifiedReviews = settings.verifiedReviews || [];

  const guaranteeBadge = settings.guaranteeBadge || 'Official Store Guarantee';
  const guaranteeTitle =
    settings.guaranteeTitle || 'Direct Fulfillment & Verified Support';
  const guaranteeBullets =
    settings.guaranteeBullets && settings.guaranteeBullets.length > 0
      ? settings.guaranteeBullets
      : DEFAULT_GUARANTEE_BULLETS;
  const dispatchHubLabel = settings.dispatchHubLabel || 'Dispatch Hub';

  return (
    <section className="py-14 sm:py-18 bg-[#F5F8F7] border-t border-[#0B4F47]/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            {kicker && (
              <p className="text-xs font-bold tracking-wider text-[#0B4F47]">
                {interpolateSettingText(kicker, settings)}
              </p>
            )}
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#182423] tracking-tight">
              {interpolateSettingText(title, settings)}
            </h2>
            {subtitle && (
              <p className="text-sm text-[#4A5D5A]">
                {interpolateSettingText(subtitle, settings)}
              </p>
            )}
          </div>

          {showTrackBtn && (
            <button
              type="button"
              onClick={onTrackClick}
              className="px-4 py-2.5 bg-white hover:bg-[#E6F7F2] text-[#0B4F47] border border-[#0B4F47]/20 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer self-start md:self-auto whitespace-nowrap"
            >
              <Truck className="w-4 h-4" />
              <span>{trackBtnLabel}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Genuine Verified Reviews Panel */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-neutral-200/90 p-7 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[#E6F7F2] text-[#0B4F47] flex items-center justify-center shrink-0">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-bold text-[#182423]">
                    {interpolateSettingText(testimonialsTitle, settings)}
                  </h3>
                </div>
                {verifiedReviews.length > 0 && (
                  <span className="text-xs font-semibold text-[#0B4F47] tabular-nums">
                    {verifiedReviews.length}{' '}
                    {verifiedReviews.length === 1 ? 'Verified Review' : 'Verified Reviews'}
                  </span>
                )}
              </div>

              {verifiedReviews.length === 0 ? (
                <p className="text-sm text-[#4A5D5A] leading-relaxed">
                  {interpolateSettingText(testimonialsEmptyMessage, settings)}
                </p>
              ) : (
                <div className="space-y-3.5 max-h-80 overflow-y-auto pr-1">
                  {verifiedReviews.map((review) => (
                    <div
                      key={review.id}
                      className="p-4 rounded-xl bg-[#F7FAF9] border border-[#0B4F47]/10 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold text-[#182423]">
                            {review.customerName}
                          </span>
                          {review.location && (
                            <>
                              <span aria-hidden="true" className="text-neutral-300">·</span>
                              <span className="text-[#526461]">{review.location}</span>
                            </>
                          )}
                          {review.date && (
                            <>
                              <span aria-hidden="true" className="text-neutral-300">·</span>
                              <span className="text-[#6B7D7A]">{review.date}</span>
                            </>
                          )}
                        </div>
                        <div
                          className="flex items-center gap-0.5 text-amber-500 shrink-0"
                          aria-label={`${review.rating} out of 5 stars`}
                        >
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star
                              key={i}
                              className={`w-3.5 h-3.5 ${
                                i < review.rating
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-neutral-300'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-xs sm:text-sm text-[#354644] leading-relaxed">
                        {review.comment}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#526461]">{testimonialsFooterPrompt}</p>
              <button
                type="button"
                onClick={onContactClick}
                className="px-4 py-2 bg-[#0B4F47] hover:bg-[#083C36] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                {testimonialsButtonLabel}
              </button>
            </div>
          </div>

          {/* Store Verification & Fulfillment Guarantees backed by Store Settings */}
          <div className="lg:col-span-5 bg-[#07352F] text-white rounded-2xl p-7 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 text-[#A3E635]">
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <span className="text-xs font-bold tracking-wide">
                  {interpolateSettingText(guaranteeBadge, settings)}
                </span>
              </div>

              <h3 className="text-lg font-bold text-white leading-snug">
                {interpolateSettingText(guaranteeTitle, settings)}
              </h3>

              <ul className="space-y-3 text-xs text-[#DDF3EE]">
                {guaranteeBullets.map((bullet, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#A3E635] shrink-0 mt-0.5" />
                    <span>{interpolateSettingText(bullet, settings)}</span>
                  </li>
                ))}
              </ul>
            </div>

            {settings.address && (
              <div className="pt-4 border-t border-white/15 text-[11px] text-[#A7E8D8]">
                {dispatchHubLabel}: {settings.address}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
