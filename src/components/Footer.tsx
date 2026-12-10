import React, { useState } from 'react';
import { Phone, Mail, MapPin, Truck, Shield, X } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import {
  DEFAULT_POLICY_SHIPPING,
  DEFAULT_POLICY_RETURNS,
  DEFAULT_POLICY_PRIVACY,
  DEFAULT_POLICY_TERMS,
  interpolateSettingText,
  sanitizeExternalUrl,
} from '../utils/storeSettings.ts';

interface FooterProps {
  onOpenAbout: () => void;
  onOpenContact: () => void;
  onOpenAdmin: () => void;
  onCategorySelect: (cat: string) => void;
  onOpenTracking?: () => void;
}

type PolicyKey = 'shipping' | 'returns' | 'privacy' | 'terms';

export const Footer: React.FC<FooterProps> = ({
  onOpenAbout,
  onOpenContact,
  onOpenAdmin,
  onCategorySelect,
  onOpenTracking,
}) => {
  const { settings, categories } = useStore();
  const [activePolicy, setActivePolicy] = useState<PolicyKey | null>(null);

  const brandName = settings.businessName || 'BubblesClean Essentials';
  const facebookHref = sanitizeExternalUrl(settings.socialFacebook);
  const instagramHref = sanitizeExternalUrl(settings.socialInstagram);
  const facebookLabel = settings.footerFacebookLabel || 'Facebook';
  const instagramLabel = settings.footerInstagramLabel || 'Instagram';
  const footerDescription = interpolateSettingText(
    settings.footerDescription ||
      'Your trusted online source for dishwashing liquid making kits, cleaning ingredients, concentrates, eco-refills, and everyday household cleaning supplies.',
    settings
  );
  const acceptedPaymentsTitle = settings.footerAcceptedPaymentsTitle || 'Accepted Payments';
  const acceptedPaymentsText = interpolateSettingText(
    settings.footerAcceptedPaymentsText || 'Cash on Delivery (COD) · GCash · Bank Transfer',
    settings
  );
  const regionLabel = settings.footerRegionLabel || 'Philippines';
  const copyrightLine = settings.footerCopyrightText?.trim()
    ? interpolateSettingText(settings.footerCopyrightText, settings)
    : `© ${new Date().getFullYear()} ${brandName}. All rights reserved.`;

  const policyContent: Record<PolicyKey, { title: string; items: string[] }> = {
    shipping: {
      title: 'Shipping Information',
      items: (settings.policyShipping && settings.policyShipping.length > 0
        ? settings.policyShipping
        : DEFAULT_POLICY_SHIPPING
      ).map((line) => interpolateSettingText(line, settings)),
    },
    returns: {
      title: 'Return Policy',
      items: (settings.policyReturns && settings.policyReturns.length > 0
        ? settings.policyReturns
        : DEFAULT_POLICY_RETURNS
      ).map((line) => interpolateSettingText(line, settings)),
    },
    privacy: {
      title: 'Privacy Policy',
      items: (settings.policyPrivacy && settings.policyPrivacy.length > 0
        ? settings.policyPrivacy
        : DEFAULT_POLICY_PRIVACY
      ).map((line) => interpolateSettingText(line, settings)),
    },
    terms: {
      title: 'Terms and Conditions',
      items: (settings.policyTerms && settings.policyTerms.length > 0
        ? settings.policyTerms
        : DEFAULT_POLICY_TERMS
      ).map((line) => interpolateSettingText(line, settings)),
    },
  };

  return (
    <footer className="bg-[#072E29] text-[#DDF3EE] border-t border-[#0B4F47] text-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-10 space-y-12">
        {/* Main 4-Column Footer Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-10">
          {/* Column 1: Brand Logo, Description & Social Links */}
          <div className="lg:col-span-4 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-12 rounded-xl overflow-hidden flex items-center justify-center bg-white p-1 shrink-0">
                <img
                  src="/assets/aistudio/bubbleogo.png_2K_20261020144829_db75bb48.jpg"
                  alt={brandName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>
              <span className="text-lg font-extrabold text-white tracking-tight">
                {brandName}
              </span>
            </div>

            {footerDescription && (
              <p className="text-xs text-[#B5E5DA] leading-relaxed max-w-sm">
                {footerDescription}
              </p>
            )}

            {/* Social Media Links */}
            {(facebookHref || instagramHref) && (
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-semibold">
                {facebookHref && (
                  <a
                    href={facebookHref}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#A3E635] hover:underline"
                  >
                    {facebookLabel}
                  </a>
                )}
                {facebookHref && instagramHref && (
                  <span aria-hidden="true" className="text-white/25">·</span>
                )}
                {instagramHref && (
                  <a
                    href={instagramHref}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#A3E635] hover:underline"
                  >
                    {instagramLabel}
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Column 2: Shop Categories (Live from DB) */}
          <div className="lg:col-span-3 space-y-3">
            <h4 className="font-bold text-white text-xs tracking-wide">
              Shop Categories
            </h4>
            <ul className="space-y-2 text-[#B5E5DA]">
              <li>
                <button
                  type="button"
                  onClick={() => onCategorySelect('all')}
                  className="hover:text-[#A3E635] transition-colors cursor-pointer text-left"
                >
                  All Products
                </button>
              </li>
              {categories.map((cat) => (
                <li key={cat.id}>
                  <button
                    type="button"
                    onClick={() => onCategorySelect(cat.name)}
                    className="hover:text-[#A3E635] transition-colors cursor-pointer text-left"
                  >
                    {cat.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Company, Customer Support & Policies */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="font-bold text-white text-xs tracking-wide">
              Customer Support & Policies
            </h4>
            <ul className="space-y-2 text-[#B5E5DA]">
              <li>
                <button
                  type="button"
                  onClick={onOpenAbout}
                  className="hover:text-[#A3E635] transition-colors cursor-pointer text-left"
                >
                  About Us
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenContact}
                  className="hover:text-[#A3E635] transition-colors cursor-pointer text-left"
                >
                  Customer Support
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenTracking?.()}
                  className="text-[#A3E635] hover:underline font-semibold transition-colors cursor-pointer flex items-center gap-1.5 text-left"
                >
                  <Truck className="w-3.5 h-3.5 shrink-0" />
                  <span>Track Waybill</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActivePolicy('shipping')}
                  className="hover:text-[#A3E635] transition-colors cursor-pointer text-left"
                >
                  Shipping Information
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActivePolicy('returns')}
                  className="hover:text-[#A3E635] transition-colors cursor-pointer text-left"
                >
                  Return Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActivePolicy('privacy')}
                  className="hover:text-[#A3E635] transition-colors cursor-pointer text-left"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActivePolicy('terms')}
                  className="hover:text-[#A3E635] transition-colors cursor-pointer text-left"
                >
                  Terms and Conditions
                </button>
              </li>
            </ul>
          </div>

          {/* Column 4: Contact Information & Payment Methods */}
          <div className="lg:col-span-3 space-y-3">
            <h4 className="font-bold text-white text-xs tracking-wide">
              Contact Information
            </h4>
            <div className="space-y-2.5 text-[#B5E5DA]">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#A3E635] shrink-0 mt-0.5" />
                <span className="leading-relaxed">{settings.address}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#A3E635] shrink-0" />
                <span>{settings.contactNumber}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#A3E635] shrink-0" />
                <span className="break-all">{settings.customerServiceEmail}</span>
              </div>
            </div>

            {(acceptedPaymentsTitle || acceptedPaymentsText) && (
              <div className="pt-3 border-t border-white/10 space-y-1 text-[11px] text-[#99D6C9]">
                {acceptedPaymentsTitle && (
                  <p className="font-semibold text-white">{acceptedPaymentsTitle}</p>
                )}
                {acceptedPaymentsText && <p>{acceptedPaymentsText}</p>}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Copyright & Admin Portal Access */}
        <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-[#99D6C9]">
          <p>{copyrightLine}</p>
          <div className="flex items-center gap-4">
            <span>
              {regionLabel} ({settings.currency})
            </span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 text-[#B5E5DA] hover:text-[#A3E635] transition-colors cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Admin Portal</span>
            </button>
          </div>
        </div>
      </div>

      {/* Store Policy Modal (Shipping, Return, Privacy, Terms) */}
      {activePolicy && (
        <div
          className="fixed inset-0 z-50 bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setActivePolicy(null)}
        >
          <div
            className="w-full max-w-lg bg-white text-[#182423] rounded-2xl shadow-2xl border border-neutral-200 p-6 sm:p-7 space-y-5 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-neutral-100 pb-4">
              <div>
                <p className="text-[11px] font-bold text-[#0B4F47]">{brandName}</p>
                <h3 className="text-lg font-extrabold text-[#182423]">
                  {policyContent[activePolicy].title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActivePolicy(null)}
                aria-label="Close policy modal"
                className="w-8 h-8 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ul className="space-y-3 text-xs sm:text-sm text-[#4A5D5A] leading-relaxed list-disc pl-5">
              {policyContent[activePolicy].items.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>

            <div className="pt-3 border-t border-neutral-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setActivePolicy(null);
                  onOpenContact();
                }}
                className="px-4 py-2 text-xs font-semibold text-[#0B4F47] hover:bg-[#E6F7F2] rounded-xl transition-colors cursor-pointer"
              >
                Contact Support
              </button>
              <button
                type="button"
                onClick={() => setActivePolicy(null)}
                className="px-5 py-2 bg-[#0B4F47] hover:bg-[#083C36] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </footer>
  );
};
