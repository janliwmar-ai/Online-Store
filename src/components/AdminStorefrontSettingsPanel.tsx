import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  RotateCcw,
  Star,
  Store,
  Tag,
  Sparkles,
  ShieldCheck,
  FileText,
  Save,
  Image as ImageIcon,
  MessageCircle,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Lock,
  Smartphone,
  Copy,
  FolderOpen,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  Category,
  Product,
  WebsiteSettings,
  StorefrontIconKey,
  HeroTrustItem,
  FeaturedVoucherItem,
  WhyChooseUsItem,
  VerifiedCustomerReview,
  MessengerButtonPosition,
  PaymentGatewayProvider,
  PaymentGatewayMode,
  GcashGatewayConfigStatus,
  PaymentMethodConfig,
} from '../types/index.ts';
import {
  DEFAULT_HERO_TRUST_ITEMS,
  DEFAULT_FEATURED_VOUCHERS,
  DEFAULT_WHY_CHOOSE_US_ITEMS,
  DEFAULT_GUARANTEE_BULLETS,
  DEFAULT_POLICY_SHIPPING,
  DEFAULT_POLICY_RETURNS,
  DEFAULT_POLICY_PRIVACY,
  DEFAULT_POLICY_TERMS,
  DEFAULT_STORE_SETTINGS,
  validateMessengerUrl,
} from '../utils/storeSettings.ts';
import { AdminHeroShowcaseManager } from './AdminHeroShowcaseManager.tsx';
import { AdminPaymentMethodsManager } from './AdminPaymentMethodsManager.tsx';
import { AdminCategoryManager } from './AdminCategoryManager.tsx';
import { MessengerLogoSvg } from './MessengerChatButton.tsx';

interface AdminStorefrontSettingsPanelProps {
  settingsForm: WebsiteSettings;
  setSettingsForm: React.Dispatch<React.SetStateAction<WebsiteSettings>>;
  onSubmit: (e: React.FormEvent) => void;
  onPersistPaymentMethods?: (nextMethods: PaymentMethodConfig[]) => Promise<void>;
  onPersistProductAvailability?: (showAvailability: boolean) => Promise<boolean>;
  isSaving?: boolean;
  isSuperAdmin?: boolean;
  adminId?: string;
  adminEmail?: string;
  categories?: Category[];
  adminProducts?: Product[];
  onCategoriesUpdated?: () => Promise<void>;
  showToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type SettingsSectionTab =
  | 'general'
  | 'categories'
  | 'hero_banner'
  | 'trust_vouchers'
  | 'why_choose_us'
  | 'reviews_assurance'
  | 'footer_policies'
  | 'messenger_chat';

const ICON_OPTIONS: { value: StorefrontIconKey; label: string }[] = [
  { value: 'package', label: 'Package / Kit' },
  { value: 'flask', label: 'Lab / Ingredients' },
  { value: 'percent', label: 'Pricing / Discount' },
  { value: 'cart', label: 'Online Ordering' },
  { value: 'headphones', label: 'Customer Support' },
  { value: 'truck', label: 'Delivery / Shipping' },
  { value: 'credit-card', label: 'Payment Methods' },
  { value: 'shield', label: 'Guarantee / Tracking' },
  { value: 'check', label: 'Verified Check' },
  { value: 'sparkles', label: 'Quality / Clean' },
];

export const AdminStorefrontSettingsPanel: React.FC<AdminStorefrontSettingsPanelProps> = ({
  settingsForm,
  setSettingsForm,
  onSubmit,
  onPersistPaymentMethods,
  onPersistProductAvailability,
  isSaving = false,
  isSuperAdmin = false,
  adminId,
  adminEmail,
  categories = [],
  adminProducts = [],
  onCategoriesUpdated,
  showToast,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SettingsSectionTab>('general');
  const [gatewayStatus, setGatewayStatus] = useState<GcashGatewayConfigStatus | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [isSavingAvailability, setIsSavingAvailability] = useState(false);

  React.useEffect(() => {
    let active = true;
    fetch('/api/payments/gcash/config-status', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setGatewayStatus(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isSaving]);

  const trustItems: HeroTrustItem[] =
    settingsForm.heroTrustItems ?? DEFAULT_HERO_TRUST_ITEMS;
  const featuredVouchers: FeaturedVoucherItem[] =
    settingsForm.featuredVouchers ?? DEFAULT_FEATURED_VOUCHERS;
  const whyItems: WhyChooseUsItem[] =
    settingsForm.whyChooseUsItems ?? DEFAULT_WHY_CHOOSE_US_ITEMS;
  const verifiedReviews: VerifiedCustomerReview[] =
    settingsForm.verifiedReviews ?? [];
  const guaranteeBullets: string[] =
    settingsForm.guaranteeBullets ?? DEFAULT_GUARANTEE_BULLETS;

  const updateField = <K extends keyof WebsiteSettings>(
    key: K,
    value: WebsiteSettings[K]
  ) => {
    setSettingsForm((prev) => ({ ...prev, [key]: value }));
  };

  // --- Hero Trust Strip Helpers ---
  const updateTrustItem = (idx: number, patch: Partial<HeroTrustItem>) => {
    const next = trustItems.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    updateField('heroTrustItems', next);
  };
  const addTrustItem = () => {
    if (trustItems.length >= 8) return;
    updateField('heroTrustItems', [...trustItems, { icon: 'check', text: '' }]);
  };
  const removeTrustItem = (idx: number) => {
    updateField(
      'heroTrustItems',
      trustItems.filter((_, i) => i !== idx)
    );
  };

  // --- Voucher Bar Helpers ---
  const updateVoucher = (idx: number, patch: Partial<FeaturedVoucherItem>) => {
    const next = featuredVouchers.map((it, i) =>
      i === idx ? { ...it, ...patch } : it
    );
    updateField('featuredVouchers', next);
  };
  const addVoucher = () => {
    if (featuredVouchers.length >= 8) return;
    updateField('featuredVouchers', [
      ...featuredVouchers,
      { code: '', label: '' },
    ]);
  };
  const removeVoucher = (idx: number) => {
    updateField(
      'featuredVouchers',
      featuredVouchers.filter((_, i) => i !== idx)
    );
  };

  // --- Why Choose Us Helpers ---
  const updateWhyItem = (idx: number, patch: Partial<WhyChooseUsItem>) => {
    const next = whyItems.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    updateField('whyChooseUsItems', next);
  };
  const addWhyItem = () => {
    if (whyItems.length >= 10) return;
    updateField('whyChooseUsItems', [
      ...whyItems,
      { icon: 'sparkles', title: '', description: '' },
    ]);
  };
  const removeWhyItem = (idx: number) => {
    updateField(
      'whyChooseUsItems',
      whyItems.filter((_, i) => i !== idx)
    );
  };

  // --- Verified Customer Reviews Helpers ---
  const updateReview = (idx: number, patch: Partial<VerifiedCustomerReview>) => {
    const next = verifiedReviews.map((it, i) =>
      i === idx ? { ...it, ...patch } : it
    );
    updateField('verifiedReviews', next);
  };
  const addReview = () => {
    if (verifiedReviews.length >= 30) return;
    updateField('verifiedReviews', [
      ...verifiedReviews,
      {
        id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        customerName: '',
        location: '',
        rating: 5,
        comment: '',
        date: new Date().toLocaleDateString('en-US', {
          month: 'short',
          year: 'numeric',
        }),
      },
    ]);
  };
  const removeReview = (idx: number) => {
    updateField(
      'verifiedReviews',
      verifiedReviews.filter((_, i) => i !== idx)
    );
  };

  // --- Guarantee Bullets Helpers ---
  const updateGuaranteeBullet = (idx: number, val: string) => {
    const next = guaranteeBullets.map((b, i) => (i === idx ? val : b));
    updateField('guaranteeBullets', next);
  };
  const addGuaranteeBullet = () => {
    if (guaranteeBullets.length >= 12) return;
    updateField('guaranteeBullets', [...guaranteeBullets, '']);
  };
  const removeGuaranteeBullet = (idx: number) => {
    updateField(
      'guaranteeBullets',
      guaranteeBullets.filter((_, i) => i !== idx)
    );
  };

  // --- Policy Textarea Helpers (newline-separated lines) ---
  const policyLinesToText = (lines: string[] | undefined, fallback: string[]) =>
    (lines && lines.length > 0 ? lines : fallback).join('\n');

  const textToPolicyLines = (raw: string) =>
    raw
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

  const tabs: { id: SettingsSectionTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'general', label: 'General & Payments', icon: Store },
    { id: 'categories', label: 'Category Management', icon: FolderOpen },
    { id: 'hero_banner', label: 'Hero Banner', icon: ImageIcon },
    { id: 'trust_vouchers', label: 'Trust Bar & Vouchers', icon: Tag },
    { id: 'why_choose_us', label: 'Why Choose Us', icon: Sparkles },
    { id: 'reviews_assurance', label: 'Reviews & Assurance', icon: ShieldCheck },
    { id: 'footer_policies', label: 'Footer & Policies', icon: FileText },
    { id: 'messenger_chat', label: 'Messenger Chat', icon: MessageCircle },
  ];

  return (
    <form onSubmit={onSubmit} className="max-w-5xl space-y-5 text-xs">
      {/* Sub-navigation bar */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-2 flex flex-wrap gap-1.5">
        {tabs.map((t) => {
          const Icon = t.icon;
          const isActive = activeSubTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveSubTab(t.id)}
              className={`px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-[#0B4F47] text-white shadow-xs'
                  : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB: CATEGORY MANAGEMENT */}
      {activeSubTab === 'categories' && (
        <AdminCategoryManager
          categories={categories}
          adminProducts={adminProducts}
          adminId={adminId}
          adminEmail={adminEmail}
          onCategoriesUpdated={async () => {
            if (onCategoriesUpdated) await onCategoriesUpdated();
          }}
          showToast={showToast || (() => {})}
        />
      )}

      {/* TAB 1: GENERAL & PAYMENTS */}
      {activeSubTab === 'general' && (
        <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
              Business Identity, Delivery &amp; Payments
            </h3>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Core store information shared across your header, footer, checkout, receipts, and store guarantees.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Business Name</label>
              <input
                type="text"
                value={settingsForm.businessName}
                onChange={(e) => updateField('businessName', e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Customer Service Email</label>
              <input
                type="email"
                value={settingsForm.customerServiceEmail}
                onChange={(e) => updateField('customerServiceEmail', e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Contact Phone Number</label>
              <input
                type="text"
                value={settingsForm.contactNumber}
                onChange={(e) => updateField('contactNumber', e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Physical Business / Dispatch Address</label>
              <input
                type="text"
                value={settingsForm.address}
                onChange={(e) => updateField('address', e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-neutral-100">
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Store Currency</label>
              <input
                type="text"
                value={settingsForm.currency}
                onChange={(e) => updateField('currency', e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Standard Delivery Fee</label>
              <input
                type="number"
                min="0"
                value={settingsForm.deliveryFee}
                onChange={(e) => updateField('deliveryFee', Number(e.target.value))}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Free Delivery Threshold</label>
              <input
                type="number"
                min="0"
                value={settingsForm.freeDeliveryThreshold}
                onChange={(e) => updateField('freeDeliveryThreshold', Number(e.target.value))}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
              />
            </div>
          </div>

          {/* Product Availability Display Settings */}
          {(() => {
            const showAvailability = settingsForm.showProductAvailability !== false;
            const handleSelectAvailability = async (nextShow: boolean) => {
              if (isSavingAvailability) return;
              if (nextShow === showAvailability) return;
              updateField('showProductAvailability', nextShow);
              if (onPersistProductAvailability) {
                setIsSavingAvailability(true);
                try {
                  await onPersistProductAvailability(nextShow);
                } finally {
                  setIsSavingAvailability(false);
                }
              }
            };

            return (
              <div className="pt-4 border-t border-neutral-100">
                <div className="p-4 sm:p-5 rounded-2xl border border-[#0B4F47]/20 bg-[#F5F8F7] space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-[#0B4F47] text-white flex items-center justify-center shrink-0">
                        {showAvailability ? (
                          <Eye className="w-4 h-4 text-[#A3E635]" />
                        ) : (
                          <EyeOff className="w-4 h-4 text-[#A3E635]" />
                        )}
                      </div>
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-900">
                          Product Availability Display Settings
                        </h4>
                        <p className="text-[11px] text-neutral-600 mt-0.5">
                          Control whether available stock quantities are visible on the customer storefront while keeping Firebase inventory tracking active.
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                        isSavingAvailability
                          ? 'bg-neutral-200 text-neutral-700'
                          : showAvailability
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {isSavingAvailability ? (
                        <span>Saving to Firebase...</span>
                      ) : showAvailability ? (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Showing Stock (e.g., 65 / 100g)</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Stock Hidden (Package Size Only)</span>
                        </>
                      )}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={isSavingAvailability}
                      onClick={() => handleSelectAvailability(true)}
                      aria-pressed={showAvailability}
                      className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer disabled:opacity-60 ${
                        showAvailability
                          ? 'border-[#0B4F47] bg-white shadow-xs'
                          : 'border-neutral-200 bg-white/70 hover:border-neutral-300'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            showAvailability ? 'border-[#0B4F47]' : 'border-neutral-400'
                          }`}
                        >
                          {showAvailability && (
                            <span className="w-2 h-2 rounded-full bg-[#0B4F47]" />
                          )}
                        </span>
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs font-bold text-neutral-900">
                            Show Product Availability
                          </p>
                          <p className="text-[11px] text-neutral-600 leading-relaxed">
                            Display the available stock quantity on the customer storefront (e.g.,{' '}
                            <span className="font-mono font-semibold text-[#0B4F47]">65 / 100g</span>,{' '}
                            <span className="font-mono font-semibold text-[#0B4F47]">30 / 1kg</span>,{' '}
                            <span className="font-mono font-semibold text-[#0B4F47]">20 / 1L</span>).
                          </p>
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={isSavingAvailability}
                      onClick={() => handleSelectAvailability(false)}
                      aria-pressed={!showAvailability}
                      className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer disabled:opacity-60 ${
                        !showAvailability
                          ? 'border-[#0B4F47] bg-white shadow-xs'
                          : 'border-neutral-200 bg-white/70 hover:border-neutral-300'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            !showAvailability ? 'border-[#0B4F47]' : 'border-neutral-400'
                          }`}
                        >
                          {!showAvailability && (
                            <span className="w-2 h-2 rounded-full bg-[#0B4F47]" />
                          )}
                        </span>
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs font-bold text-neutral-900">
                            Hide Product Availability
                          </p>
                          <p className="text-[11px] text-neutral-600 leading-relaxed">
                            Hide stock quantities from customers while showing package sizes (e.g.,{' '}
                            <span className="font-mono font-semibold text-[#0B4F47]">100g</span>,{' '}
                            <span className="font-mono font-semibold text-[#0B4F47]">1kg</span>,{' '}
                            <span className="font-mono font-semibold text-[#0B4F47]">500mL</span>) and keeping inventory tracking active.
                          </p>
                        </div>
                      </div>
                    </button>
                  </div>

                  <p className="text-[11px] text-neutral-600 leading-relaxed bg-white/80 border border-neutral-200/80 rounded-xl px-3.5 py-2.5">
                    <strong>Inventory Protection Active:</strong> Even when stock quantities are hidden, Firebase continues tracking and deducting inventory after orders, stock remains visible in the Admin Dashboard, and zero-stock items still display <strong className="text-rose-700">Out of Stock</strong> with purchasing disabled.
                  </p>
                </div>
              </div>
            );
          })()}

          {/* Multi-Payment Method Management (GCash, Maya, COD, Bank Transfer, Custom) */}
          <div className="pt-4 border-t border-neutral-100">
            <AdminPaymentMethodsManager
              settingsForm={settingsForm}
              setSettingsForm={setSettingsForm}
              onPersistPaymentMethods={onPersistPaymentMethods}
              adminId={adminId}
              adminEmail={adminEmail}
            />
          </div>

          {/* Optional Direct Automated GCash Merchant Payment Gateway Settings */}
          <div className="pt-4 border-t border-neutral-100 space-y-4">
            <div className="p-4 sm:p-5 rounded-2xl border border-blue-200 bg-blue-50/40 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-xs font-bold text-neutral-900">
                        GCash Direct Merchant Payment Gateway
                      </h4>
                      {!isSuperAdmin && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                          <Lock className="w-3 h-3" />
                          <span>Super Admin Only</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-600 mt-0.5">
                      Route customer GCash checkout payments directly to your registered store merchant account with automatic backend webhook verification.
                    </p>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 font-semibold text-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isSuperAdmin}
                    checked={settingsForm.gcashEnabled !== false}
                    onChange={(e) => updateField('gcashEnabled', e.target.checked)}
                    className="rounded text-blue-600 disabled:opacity-50"
                  />
                  <span>Enable GCash Online Payment</span>
                </label>
              </div>

              {!isSuperAdmin && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center gap-2">
                  <Lock className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Merchant payout destination and payment gateway configuration can only be modified by a Super Administrator.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Payment Gateway Provider
                  </label>
                  <select
                    disabled={!isSuperAdmin}
                    value={settingsForm.gcashGatewayProvider || 'paymongo'}
                    onChange={(e) =>
                      updateField('gcashGatewayProvider', e.target.value as PaymentGatewayProvider)
                    }
                    className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white disabled:bg-neutral-100 disabled:text-neutral-500"
                  >
                    <option value="paymongo">PayMongo (Official PH GCash Checkout)</option>
                    <option value="xendit">Xendit (PH_GCASH eWallet API)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Environment Mode
                  </label>
                  <select
                    disabled={!isSuperAdmin}
                    value={settingsForm.gcashPaymentMode || 'test'}
                    onChange={(e) =>
                      updateField('gcashPaymentMode', e.target.value as PaymentGatewayMode)
                    }
                    className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white disabled:bg-neutral-100 disabled:text-neutral-500"
                  >
                    <option value="test">Test / Sandbox Mode</option>
                    <option value="live">Live Production Mode</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Registered Merchant Name *
                  </label>
                  <input
                    type="text"
                    disabled={!isSuperAdmin}
                    value={settingsForm.gcashAccountName}
                    onChange={(e) => updateField('gcashAccountName', e.target.value)}
                    placeholder="e.g. Bubbles Clean Store Enterprise"
                    className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white disabled:bg-neutral-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Registered GCash Merchant Number *
                  </label>
                  <input
                    type="text"
                    disabled={!isSuperAdmin}
                    value={settingsForm.gcashNumber}
                    onChange={(e) => updateField('gcashNumber', e.target.value)}
                    placeholder="09XX-XXX-XXXX"
                    className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono bg-white disabled:bg-neutral-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Merchant ID / Account Code (Optional)
                  </label>
                  <input
                    type="text"
                    disabled={!isSuperAdmin}
                    value={settingsForm.gcashMerchantId || ''}
                    onChange={(e) => updateField('gcashMerchantId', e.target.value)}
                    placeholder="e.g. merch_..."
                    className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono bg-white disabled:bg-neutral-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Customer Checkout Instructions
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={settingsForm.gcashInstructions || ''}
                  onChange={(e) => updateField('gcashInstructions', e.target.value)}
                  placeholder="Instructions displayed beside Pay with GCash during checkout"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white disabled:bg-neutral-100"
                />
              </div>

              {/* Server Environment Credentials & Webhook Verification Readiness (Zero Secrets Exposed) */}
              <div className="p-3.5 rounded-xl bg-white border border-blue-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-neutral-800">
                    Server Secret &amp; Webhook Status ({(settingsForm.gcashGatewayProvider || 'paymongo').toUpperCase()} · {(settingsForm.gcashPaymentMode || 'test').toUpperCase()})
                  </span>
                  {gatewayStatus && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                        gatewayStatus.ready
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {gatewayStatus.ready ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Gateway Ready</span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="w-3 h-3" />
                          <span>Server Env Setup Required</span>
                        </>
                      )}
                    </span>
                  )}
                </div>

                {gatewayStatus && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    <div className="flex items-center justify-between p-2 rounded-lg bg-neutral-50 border border-neutral-200">
                      <span className="text-neutral-600">API Secret Key (Server Env):</span>
                      <span
                        className={`font-bold ${
                          (settingsForm.gcashGatewayProvider === 'xendit'
                            ? gatewayStatus.xenditKeyConfigured
                            : gatewayStatus.paymongoKeyConfigured)
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {(settingsForm.gcashGatewayProvider === 'xendit'
                          ? gatewayStatus.xenditKeyConfigured
                          : gatewayStatus.paymongoKeyConfigured)
                          ? 'Configured'
                          : 'Missing in Server Env'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between p-2 rounded-lg bg-neutral-50 border border-neutral-200">
                      <span className="text-neutral-600">Webhook Signature Secret:</span>
                      <span
                        className={`font-bold ${
                          (settingsForm.gcashGatewayProvider === 'xendit'
                            ? gatewayStatus.xenditWebhookConfigured
                            : gatewayStatus.paymongoWebhookConfigured)
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {(settingsForm.gcashGatewayProvider === 'xendit'
                          ? gatewayStatus.xenditWebhookConfigured
                          : gatewayStatus.paymongoWebhookConfigured)
                          ? 'Configured'
                          : 'Missing in Server Env'}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-[11px] text-neutral-600">
                  <div className="min-w-0">
                    <span className="font-semibold text-neutral-700">Webhook Endpoint URL: </span>
                    <code className="font-mono text-[10px] bg-neutral-100 px-1.5 py-0.5 rounded break-all">
                      {typeof window !== 'undefined'
                        ? `${window.location.origin}/api/webhooks/${
                            settingsForm.gcashGatewayProvider === 'xendit' ? 'xendit' : 'paymongo'
                          }`
                        : `/api/webhooks/${
                            settingsForm.gcashGatewayProvider === 'xendit' ? 'xendit' : 'paymongo'
                          }`}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const webhookUrl = `${window.location.origin}/api/webhooks/${
                        settingsForm.gcashGatewayProvider === 'xendit' ? 'xendit' : 'paymongo'
                      }`;
                      navigator.clipboard.writeText(webhookUrl);
                      setCopiedWebhook(true);
                      setTimeout(() => setCopiedWebhook(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 font-semibold text-neutral-700 cursor-pointer shrink-0 self-start sm:self-auto"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedWebhook ? 'Copied' : 'Copy Webhook URL'}</span>
                  </button>
                </div>

                <p className="text-[10px] text-neutral-500">
                  For security, private API secret keys and webhook signing secrets are managed strictly via server environment variables (<code className="font-mono">PAYMONGO_SECRET_KEY</code> / <code className="font-mono">PAYMONGO_WEBHOOK_SECRET</code> or <code className="font-mono">XENDIT_SECRET_KEY</code> / <code className="font-mono">XENDIT_CALLBACK_TOKEN</code>) and are never stored in browser code or Firestore.
                </p>
              </div>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-neutral-700 mb-1">Bank Deposit Details</label>
            <input
              type="text"
              value={settingsForm.bankDetails}
              onChange={(e) => updateField('bankDetails', e.target.value)}
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
            />
          </div>

          <div className="pt-3 border-t border-neutral-100 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label className="font-semibold text-neutral-700">Announcement Top Banner Text</label>
              <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.showAnnouncement}
                  onChange={(e) => updateField('showAnnouncement', e.target.checked)}
                  className="rounded text-[#0B4F47]"
                />
                <span>Show top announcement banner</span>
              </label>
            </div>
            <input
              type="text"
              value={settingsForm.announcementBanner}
              onChange={(e) => updateField('announcementBanner', e.target.value)}
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
            />
          </div>
        </div>
      )}

      {/* TAB 2: HERO BANNER */}
      {activeSubTab === 'hero_banner' && (
        <div className="space-y-5">
          {/* Headline, Tagline & CTA Buttons */}
          <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                  Hero Banner Copy &amp; Action Buttons
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Customize the top homepage banner headline, lime accent text, subtitle, and primary/secondary call-to-action buttons.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  updateField('heroTagline', DEFAULT_STORE_SETTINGS.heroTagline);
                  updateField('heroHeadline', DEFAULT_STORE_SETTINGS.heroHeadline);
                  updateField('heroHeadlineHighlight', DEFAULT_STORE_SETTINGS.heroHeadlineHighlight);
                  updateField('heroSubheadline', DEFAULT_STORE_SETTINGS.heroSubheadline);
                  updateField('heroPrimaryCtaLabel', DEFAULT_STORE_SETTINGS.heroPrimaryCtaLabel);
                  updateField('showHeroSecondaryCta', true);
                  updateField('heroSecondaryCtaLabel', DEFAULT_STORE_SETTINGS.heroSecondaryCtaLabel);
                  updateField('showHeroStats', true);
                  updateField('heroStat1Value', DEFAULT_STORE_SETTINGS.heroStat1Value);
                  updateField('heroStat1Label', DEFAULT_STORE_SETTINGS.heroStat1Label);
                  updateField('heroStat2Value', DEFAULT_STORE_SETTINGS.heroStat2Value);
                  updateField('heroStat2Label', DEFAULT_STORE_SETTINGS.heroStat2Label);
                  updateField('heroStat3Value', DEFAULT_STORE_SETTINGS.heroStat3Value);
                  updateField('heroStat3Label', DEFAULT_STORE_SETTINGS.heroStat3Label);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Copy Defaults</span>
              </button>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Eyebrow Tagline (displayed beside Business Name)
              </label>
              <input
                type="text"
                value={settingsForm.heroTagline ?? DEFAULT_STORE_SETTINGS.heroTagline}
                onChange={(e) => updateField('heroTagline', e.target.value)}
                placeholder="e.g. DIY Kits & Cleaning Supplies"
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Main Headline (White Text)
                </label>
                <input
                  type="text"
                  value={settingsForm.heroHeadline ?? DEFAULT_STORE_SETTINGS.heroHeadline}
                  onChange={(e) => updateField('heroHeadline', e.target.value)}
                  placeholder="e.g. MAKE YOUR OWN QUALITY"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Highlighted Headline Ending (Lime Green Text)
                </label>
                <input
                  type="text"
                  value={
                    settingsForm.heroHeadlineHighlight ??
                    DEFAULT_STORE_SETTINGS.heroHeadlineHighlight
                  }
                  onChange={(e) => updateField('heroHeadlineHighlight', e.target.value)}
                  placeholder="e.g. DISHWASHING LIQUID!"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-semibold text-[#0B4F47]"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Hero Subtitle / Description
              </label>
              <textarea
                rows={2}
                value={settingsForm.heroSubheadline ?? DEFAULT_STORE_SETTINGS.heroSubheadline}
                onChange={(e) => updateField('heroSubheadline', e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-neutral-100">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Primary Button Label (Lime CTA)
                </label>
                <input
                  type="text"
                  value={
                    settingsForm.heroPrimaryCtaLabel ?? DEFAULT_STORE_SETTINGS.heroPrimaryCtaLabel
                  }
                  onChange={(e) => updateField('heroPrimaryCtaLabel', e.target.value)}
                  placeholder="SHOP NOW"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-semibold text-neutral-700">
                    Secondary Button Label
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-neutral-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsForm.showHeroSecondaryCta !== false}
                      onChange={(e) => updateField('showHeroSecondaryCta', e.target.checked)}
                      className="rounded text-[#0B4F47]"
                    />
                    <span>Show Button</span>
                  </label>
                </div>
                <input
                  type="text"
                  value={
                    settingsForm.heroSecondaryCtaLabel ??
                    DEFAULT_STORE_SETTINGS.heroSecondaryCtaLabel
                  }
                  onChange={(e) => updateField('heroSecondaryCtaLabel', e.target.value)}
                  placeholder="EXPLORE OUR KITS"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Hero Quick Metrics Strip (3 Columns) */}
          <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                  Hero Quick Metrics Row (3 Columns)
                </h4>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Supports live tokens:{' '}
                  <code className="font-mono text-[#0B4F47]">{'{productCount}'}</code>,{' '}
                  <code className="font-mono text-[#0B4F47]">{'{currency}'}</code>, and{' '}
                  <code className="font-mono text-[#0B4F47]">{'{freeDeliveryThreshold}'}</code>.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 font-semibold text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.showHeroStats !== false}
                  onChange={(e) => updateField('showHeroStats', e.target.checked)}
                  className="rounded text-[#0B4F47]"
                />
                <span>Visible</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-3.5 rounded-xl bg-[#F7FAF9] border border-neutral-200 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#0B4F47]">
                  Metric 1
                </p>
                <input
                  type="text"
                  value={settingsForm.heroStat1Value ?? DEFAULT_STORE_SETTINGS.heroStat1Value}
                  onChange={(e) => updateField('heroStat1Value', e.target.value)}
                  placeholder="{productCount} Items"
                  className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white font-mono"
                />
                <input
                  type="text"
                  value={settingsForm.heroStat1Label ?? DEFAULT_STORE_SETTINGS.heroStat1Label}
                  onChange={(e) => updateField('heroStat1Label', e.target.value)}
                  placeholder="Active catalog products"
                  className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-[#F7FAF9] border border-neutral-200 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#0B4F47]">
                  Metric 2 (Lime Accent)
                </p>
                <input
                  type="text"
                  value={settingsForm.heroStat2Value ?? DEFAULT_STORE_SETTINGS.heroStat2Value}
                  onChange={(e) => updateField('heroStat2Value', e.target.value)}
                  placeholder="{currency}{freeDeliveryThreshold}+"
                  className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white font-mono"
                />
                <input
                  type="text"
                  value={settingsForm.heroStat2Label ?? DEFAULT_STORE_SETTINGS.heroStat2Label}
                  onChange={(e) => updateField('heroStat2Label', e.target.value)}
                  placeholder="Free nationwide delivery"
                  className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-[#F7FAF9] border border-neutral-200 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#0B4F47]">
                  Metric 3
                </p>
                <input
                  type="text"
                  value={settingsForm.heroStat3Value ?? DEFAULT_STORE_SETTINGS.heroStat3Value}
                  onChange={(e) => updateField('heroStat3Value', e.target.value)}
                  placeholder="COD · GCash"
                  className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white font-mono"
                />
                <input
                  type="text"
                  value={settingsForm.heroStat3Label ?? DEFAULT_STORE_SETTINGS.heroStat3Label}
                  onChange={(e) => updateField('heroStat3Label', e.target.value)}
                  placeholder="Flexible payment options"
                  className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white"
                />
              </div>
            </div>
          </div>

          {/* Right Hero Showcase Photo & Bottom Caption Card (Super Admin Exclusive) */}
          <AdminHeroShowcaseManager
            settingsForm={settingsForm}
            setSettingsForm={setSettingsForm}
            isSuperAdmin={isSuperAdmin}
            adminId={adminId}
            adminEmail={adminEmail}
          />
        </div>
      )}

      {/* TAB 3: TRUST BAR & ACTIVE STORE VOUCHER CODES */}
      {activeSubTab === 'trust_vouchers' && (
        <div className="space-y-5">
          {/* Hero Trust Strip */}
          <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                  Hero Store Assurances Strip
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  The dark green highlight bar below the hero banner. Supports dynamic tokens like{' '}
                  <code className="font-mono text-[#0B4F47]">{'{currency}'}</code> and{' '}
                  <code className="font-mono text-[#0B4F47]">{'{freeDeliveryThreshold}'}</code>.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 font-semibold text-neutral-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.showHeroTrustStrip !== false}
                    onChange={(e) => updateField('showHeroTrustStrip', e.target.checked)}
                    className="rounded text-[#0B4F47]"
                  />
                  <span>Visible</span>
                </label>
                <button
                  type="button"
                  onClick={() => updateField('heroTrustItems', DEFAULT_HERO_TRUST_ITEMS)}
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {trustItems.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center p-2.5 rounded-xl bg-[#F7FAF9] border border-neutral-200"
                >
                  <div className="sm:col-span-4">
                    <select
                      value={item.icon}
                      onChange={(e) =>
                        updateTrustItem(idx, { icon: e.target.value as StorefrontIconKey })
                      }
                      className="w-full px-2.5 py-2 border border-neutral-300 rounded-xl bg-white"
                    >
                      {ICON_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-7">
                    <input
                      type="text"
                      value={item.text}
                      onChange={(e) => updateTrustItem(idx, { text: e.target.value })}
                      placeholder="e.g. Free Delivery over {currency}{freeDeliveryThreshold}"
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeTrustItem(idx)}
                      aria-label="Remove trust item"
                      className="p-2 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addTrustItem}
              disabled={trustItems.length >= 8}
              className="px-3.5 py-2 rounded-xl bg-[#E6F7F2] hover:bg-[#0B4F47] text-[#0B4F47] hover:text-white font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Highlight Item</span>
            </button>
          </div>

          {/* Active Store Voucher Codes Bar */}
          <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                  Active Store Voucher Codes Banner
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Configure the clickable copy-to-clipboard promo code buttons displayed on the homepage.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 font-semibold text-neutral-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.showVoucherBar !== false}
                    onChange={(e) => updateField('showVoucherBar', e.target.checked)}
                    className="rounded text-[#0B4F47]"
                  />
                  <span>Visible</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    updateField('voucherBarTitle', DEFAULT_STORE_SETTINGS.voucherBarTitle);
                    updateField('voucherBarSubtitle', DEFAULT_STORE_SETTINGS.voucherBarSubtitle);
                    updateField('featuredVouchers', DEFAULT_FEATURED_VOUCHERS);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Banner Title</label>
                <input
                  type="text"
                  value={settingsForm.voucherBarTitle ?? DEFAULT_STORE_SETTINGS.voucherBarTitle}
                  onChange={(e) => updateField('voucherBarTitle', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Banner Subtitle</label>
                <input
                  type="text"
                  value={settingsForm.voucherBarSubtitle ?? DEFAULT_STORE_SETTINGS.voucherBarSubtitle}
                  onChange={(e) => updateField('voucherBarSubtitle', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              {featuredVouchers.map((voucher, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center p-2.5 rounded-xl bg-[#F7FAF9] border border-neutral-200"
                >
                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      value={voucher.code}
                      onChange={(e) =>
                        updateVoucher(idx, { code: e.target.value.toUpperCase() })
                      }
                      placeholder="Voucher Code (e.g. BUBBLES15)"
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono uppercase bg-white"
                    />
                  </div>
                  <div className="sm:col-span-7">
                    <input
                      type="text"
                      value={voucher.label}
                      onChange={(e) => updateVoucher(idx, { label: e.target.value })}
                      placeholder="Offer Label (e.g. 15% OFF min ₱500)"
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeVoucher(idx)}
                      aria-label="Remove featured voucher"
                      className="p-2 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addVoucher}
              disabled={featuredVouchers.length >= 8}
              className="px-3.5 py-2 rounded-xl bg-[#E6F7F2] hover:bg-[#0B4F47] text-[#0B4F47] hover:text-white font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Voucher Button</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: WHY CHOOSE US */}
      {activeSubTab === 'why_choose_us' && (
        <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                &ldquo;Why Choose Us?&rdquo; Homepage Section
              </h3>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                Edit the heading, subtitle, icons, and feature cards shown in the Why Choose Us section.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 font-semibold text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.showWhyChooseUs !== false}
                  onChange={(e) => updateField('showWhyChooseUs', e.target.checked)}
                  className="rounded text-[#0B4F47]"
                />
                <span>Visible</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  updateField('whyChooseUsKicker', DEFAULT_STORE_SETTINGS.whyChooseUsKicker);
                  updateField('whyChooseUsTitle', DEFAULT_STORE_SETTINGS.whyChooseUsTitle);
                  updateField('whyChooseUsSubtitle', DEFAULT_STORE_SETTINGS.whyChooseUsSubtitle);
                  updateField('whyChooseUsItems', DEFAULT_WHY_CHOOSE_US_ITEMS);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Section Kicker</label>
              <input
                type="text"
                value={settingsForm.whyChooseUsKicker ?? DEFAULT_STORE_SETTINGS.whyChooseUsKicker}
                onChange={(e) => updateField('whyChooseUsKicker', e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Section Title</label>
              <input
                type="text"
                value={settingsForm.whyChooseUsTitle ?? DEFAULT_STORE_SETTINGS.whyChooseUsTitle}
                onChange={(e) => updateField('whyChooseUsTitle', e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-neutral-700 mb-1">Section Subtitle</label>
            <textarea
              rows={2}
              value={settingsForm.whyChooseUsSubtitle ?? DEFAULT_STORE_SETTINGS.whyChooseUsSubtitle}
              onChange={(e) => updateField('whyChooseUsSubtitle', e.target.value)}
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
            />
          </div>

          <div className="space-y-3 pt-2 border-t border-neutral-100">
            <div className="flex items-center justify-between">
              <p className="font-bold text-neutral-700">Feature Cards ({whyItems.length})</p>
              <button
                type="button"
                onClick={addWhyItem}
                disabled={whyItems.length >= 10}
                className="px-3 py-1.5 rounded-xl bg-[#E6F7F2] hover:bg-[#0B4F47] text-[#0B4F47] hover:text-white font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Feature Card</span>
              </button>
            </div>

            <div className="space-y-3">
              {whyItems.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-[#F7FAF9] border border-neutral-200 space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold text-neutral-500 mb-1">
                        Icon
                      </label>
                      <select
                        value={item.icon}
                        onChange={(e) =>
                          updateWhyItem(idx, { icon: e.target.value as StorefrontIconKey })
                        }
                        className="w-full px-2.5 py-2 border border-neutral-300 rounded-xl bg-white"
                      >
                        {ICON_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-7">
                      <label className="block text-[10px] font-semibold text-neutral-500 mb-1">
                        Card Title
                      </label>
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) => updateWhyItem(idx, { title: e.target.value })}
                        placeholder="e.g. Complete DIY Dishwashing Kits"
                        className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end pt-4">
                      <button
                        type="button"
                        onClick={() => removeWhyItem(idx)}
                        aria-label="Remove feature card"
                        className="p-2 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-neutral-500 mb-1">
                      Card Description
                    </label>
                    <textarea
                      rows={2}
                      value={item.description}
                      onChange={(e) => updateWhyItem(idx, { description: e.target.value })}
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: VERIFIED CUSTOMER REVIEWS & ORDER ASSURANCE */}
      {activeSubTab === 'reviews_assurance' && (
        <div className="space-y-5">
          {/* Section Header */}
          <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                  Verified Customer Reviews &amp; Order Assurance
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Control the section headers, verified customer testimonials, and official store guarantee bullets.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 font-semibold text-neutral-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.showCustomerTrustSection !== false}
                    onChange={(e) => updateField('showCustomerTrustSection', e.target.checked)}
                    className="rounded text-[#0B4F47]"
                  />
                  <span>Visible</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    updateField('customerTrustKicker', DEFAULT_STORE_SETTINGS.customerTrustKicker);
                    updateField('customerTrustTitle', DEFAULT_STORE_SETTINGS.customerTrustTitle);
                    updateField('customerTrustSubtitle', DEFAULT_STORE_SETTINGS.customerTrustSubtitle);
                    updateField('showTrackWaybillButton', true);
                    updateField('trackWaybillButtonLabel', DEFAULT_STORE_SETTINGS.trackWaybillButtonLabel);
                    updateField('testimonialsTitle', DEFAULT_STORE_SETTINGS.testimonialsTitle);
                    updateField('testimonialsEmptyMessage', DEFAULT_STORE_SETTINGS.testimonialsEmptyMessage);
                    updateField('testimonialsFooterPrompt', DEFAULT_STORE_SETTINGS.testimonialsFooterPrompt);
                    updateField('testimonialsButtonLabel', DEFAULT_STORE_SETTINGS.testimonialsButtonLabel);
                    updateField('guaranteeBadge', DEFAULT_STORE_SETTINGS.guaranteeBadge);
                    updateField('guaranteeTitle', DEFAULT_STORE_SETTINGS.guaranteeTitle);
                    updateField('guaranteeBullets', DEFAULT_GUARANTEE_BULLETS);
                    updateField('dispatchHubLabel', DEFAULT_STORE_SETTINGS.dispatchHubLabel);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Defaults</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Section Kicker</label>
                <input
                  type="text"
                  value={settingsForm.customerTrustKicker ?? DEFAULT_STORE_SETTINGS.customerTrustKicker}
                  onChange={(e) => updateField('customerTrustKicker', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Section Title</label>
                <input
                  type="text"
                  value={settingsForm.customerTrustTitle ?? DEFAULT_STORE_SETTINGS.customerTrustTitle}
                  onChange={(e) => updateField('customerTrustTitle', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Section Subtitle</label>
              <textarea
                rows={2}
                value={settingsForm.customerTrustSubtitle ?? DEFAULT_STORE_SETTINGS.customerTrustSubtitle}
                onChange={(e) => updateField('customerTrustSubtitle', e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-2 border-t border-neutral-100">
              <label className="inline-flex items-center gap-2 font-semibold text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.showTrackWaybillButton !== false}
                  onChange={(e) => updateField('showTrackWaybillButton', e.target.checked)}
                  className="rounded text-[#0B4F47]"
                />
                <span>Show &ldquo;Track Your Waybill&rdquo; Button</span>
              </label>
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Waybill Button Label</label>
                <input
                  type="text"
                  value={settingsForm.trackWaybillButtonLabel ?? DEFAULT_STORE_SETTINGS.trackWaybillButtonLabel}
                  onChange={(e) => updateField('trackWaybillButtonLabel', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Left Card: Verified Customer Testimonials */}
          <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
              Verified Customer Testimonials Panel
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Card Heading</label>
                <input
                  type="text"
                  value={settingsForm.testimonialsTitle ?? DEFAULT_STORE_SETTINGS.testimonialsTitle}
                  onChange={(e) => updateField('testimonialsTitle', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Feedback Button Label</label>
                <input
                  type="text"
                  value={settingsForm.testimonialsButtonLabel ?? DEFAULT_STORE_SETTINGS.testimonialsButtonLabel}
                  onChange={(e) => updateField('testimonialsButtonLabel', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Empty State Message (shown when no verified reviews are added yet)
              </label>
              <textarea
                rows={2}
                value={settingsForm.testimonialsEmptyMessage ?? DEFAULT_STORE_SETTINGS.testimonialsEmptyMessage}
                onChange={(e) => updateField('testimonialsEmptyMessage', e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Footer Prompt (supports {'{businessName}'})
              </label>
              <input
                type="text"
                value={settingsForm.testimonialsFooterPrompt ?? DEFAULT_STORE_SETTINGS.testimonialsFooterPrompt}
                onChange={(e) => updateField('testimonialsFooterPrompt', e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
              />
            </div>

            <div className="pt-3 border-t border-neutral-100 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-bold text-neutral-700">
                    Published Verified Customer Reviews ({verifiedReviews.length})
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    Add verified buyer reviews here to display them in the Testimonials card. Leave empty to display the empty-state message above.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addReview}
                  disabled={verifiedReviews.length >= 30}
                  className="px-3 py-1.5 rounded-xl bg-[#E6F7F2] hover:bg-[#0B4F47] text-[#0B4F47] hover:text-white font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Verified Review</span>
                </button>
              </div>

              {verifiedReviews.map((review, idx) => (
                <div
                  key={review.id || idx}
                  className="p-3.5 rounded-xl bg-[#F7FAF9] border border-neutral-200 space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold text-neutral-500 mb-1">
                        Customer Name *
                      </label>
                      <input
                        type="text"
                        value={review.customerName}
                        onChange={(e) => updateReview(idx, { customerName: e.target.value })}
                        placeholder="e.g. Maria Santos"
                        className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-semibold text-neutral-500 mb-1">
                        City / Location
                      </label>
                      <input
                        type="text"
                        value={review.location || ''}
                        onChange={(e) => updateReview(idx, { location: e.target.value })}
                        placeholder="e.g. Pasig City"
                        className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold text-neutral-500 mb-1">
                        Date
                      </label>
                      <input
                        type="text"
                        value={review.date || ''}
                        onChange={(e) => updateReview(idx, { date: e.target.value })}
                        placeholder="Nov 2026"
                        className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold text-neutral-500 mb-1">
                        Rating
                      </label>
                      <div className="flex items-center gap-0.5 py-1">
                        {[1, 2, 3, 4, 5].map((starVal) => (
                          <button
                            key={starVal}
                            type="button"
                            onClick={() => updateReview(idx, { rating: starVal })}
                            className="p-0.5 cursor-pointer"
                            aria-label={`Set ${starVal} stars`}
                          >
                            <Star
                              className={`w-4 h-4 ${
                                starVal <= review.rating
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-neutral-300'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="sm:col-span-1 flex justify-end pt-4">
                      <button
                        type="button"
                        onClick={() => removeReview(idx)}
                        aria-label="Remove review"
                        className="p-2 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-neutral-500 mb-1">
                      Review Comment *
                    </label>
                    <textarea
                      rows={2}
                      value={review.comment}
                      onChange={(e) => updateReview(idx, { comment: e.target.value })}
                      placeholder="Customer feedback from verified order..."
                      className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Card: Official Store Guarantee */}
          <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
              Official Store Guarantee Panel (Dark Green Card)
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Top Badge Text</label>
                <input
                  type="text"
                  value={settingsForm.guaranteeBadge ?? DEFAULT_STORE_SETTINGS.guaranteeBadge}
                  onChange={(e) => updateField('guaranteeBadge', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Card Title</label>
                <input
                  type="text"
                  value={settingsForm.guaranteeTitle ?? DEFAULT_STORE_SETTINGS.guaranteeTitle}
                  onChange={(e) => updateField('guaranteeTitle', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Address Prefix Label</label>
                <input
                  type="text"
                  value={settingsForm.dispatchHubLabel ?? DEFAULT_STORE_SETTINGS.dispatchHubLabel}
                  onChange={(e) => updateField('dispatchHubLabel', e.target.value)}
                  placeholder="Dispatch Hub"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-neutral-700">
                  Guarantee Bullet Points
                </label>
                <button
                  type="button"
                  onClick={addGuaranteeBullet}
                  disabled={guaranteeBullets.length >= 12}
                  className="px-3 py-1 rounded-xl bg-[#E6F7F2] hover:bg-[#0B4F47] text-[#0B4F47] hover:text-white font-bold inline-flex items-center gap-1 transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Point</span>
                </button>
              </div>
              <p className="text-[11px] text-neutral-500">
                Supports dynamic tokens:{' '}
                <code className="font-mono text-[#0B4F47]">{'{currency}'}</code>,{' '}
                <code className="font-mono text-[#0B4F47]">{'{deliveryFee}'}</code>,{' '}
                <code className="font-mono text-[#0B4F47]">{'{freeDeliveryThreshold}'}</code>,{' '}
                <code className="font-mono text-[#0B4F47]">{'{gcashNumber}'}</code>,{' '}
                <code className="font-mono text-[#0B4F47]">{'{customerServiceEmail}'}</code>,{' '}
                <code className="font-mono text-[#0B4F47]">{'{contactNumber}'}</code>.
              </p>

              <div className="space-y-2">
                {guaranteeBullets.map((bullet, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={bullet}
                      onChange={(e) => updateGuaranteeBullet(idx, e.target.value)}
                      className="flex-1 px-3 py-2 border border-neutral-300 rounded-xl"
                    />
                    <button
                      type="button"
                      onClick={() => removeGuaranteeBullet(idx)}
                      aria-label="Remove guarantee point"
                      className="p-2 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: FOOTER & STORE POLICIES */}
      {activeSubTab === 'footer_policies' && (
        <div className="space-y-5">
          {/* Footer Brand, Social & Payments */}
          <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                  Footer Brand Summary, Social Links &amp; Copyright
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Contact address, phone, email, and business name are synced automatically from General &amp; Payments.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  updateField('footerDescription', DEFAULT_STORE_SETTINGS.footerDescription);
                  updateField('footerFacebookLabel', DEFAULT_STORE_SETTINGS.footerFacebookLabel);
                  updateField('footerInstagramLabel', DEFAULT_STORE_SETTINGS.footerInstagramLabel);
                  updateField('footerAcceptedPaymentsTitle', DEFAULT_STORE_SETTINGS.footerAcceptedPaymentsTitle);
                  updateField('footerAcceptedPaymentsText', DEFAULT_STORE_SETTINGS.footerAcceptedPaymentsText);
                  updateField('footerRegionLabel', DEFAULT_STORE_SETTINGS.footerRegionLabel);
                  updateField('footerCopyrightText', '');
                }}
                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Footer Copy</span>
              </button>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Footer Brand Description
              </label>
              <textarea
                rows={3}
                value={settingsForm.footerDescription ?? DEFAULT_STORE_SETTINGS.footerDescription}
                onChange={(e) => updateField('footerDescription', e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-neutral-100">
              <div className="space-y-2">
                <label className="block font-semibold text-neutral-700">Facebook Link &amp; Label</label>
                <input
                  type="text"
                  value={settingsForm.socialFacebook || ''}
                  onChange={(e) => updateField('socialFacebook', e.target.value)}
                  placeholder="https://facebook.com/yourpage (leave blank to hide)"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
                />
                <input
                  type="text"
                  value={settingsForm.footerFacebookLabel ?? 'Facebook'}
                  onChange={(e) => updateField('footerFacebookLabel', e.target.value)}
                  placeholder="Link label (e.g. Facebook)"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>

              <div className="space-y-2">
                <label className="block font-semibold text-neutral-700">Instagram Link &amp; Label</label>
                <input
                  type="text"
                  value={settingsForm.socialInstagram || ''}
                  onChange={(e) => updateField('socialInstagram', e.target.value)}
                  placeholder="https://instagram.com/yourpage (leave blank to hide)"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
                />
                <input
                  type="text"
                  value={settingsForm.footerInstagramLabel ?? 'Instagram'}
                  onChange={(e) => updateField('footerInstagramLabel', e.target.value)}
                  placeholder="Link label (e.g. Instagram)"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-neutral-100">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Accepted Payments Heading
                </label>
                <input
                  type="text"
                  value={
                    settingsForm.footerAcceptedPaymentsTitle ??
                    DEFAULT_STORE_SETTINGS.footerAcceptedPaymentsTitle
                  }
                  onChange={(e) => updateField('footerAcceptedPaymentsTitle', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Accepted Payments Text
                </label>
                <input
                  type="text"
                  value={
                    settingsForm.footerAcceptedPaymentsText ??
                    DEFAULT_STORE_SETTINGS.footerAcceptedPaymentsText
                  }
                  onChange={(e) => updateField('footerAcceptedPaymentsText', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-neutral-100">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Bottom Region Label
                </label>
                <input
                  type="text"
                  value={settingsForm.footerRegionLabel ?? 'Philippines'}
                  onChange={(e) => updateField('footerRegionLabel', e.target.value)}
                  placeholder="Philippines"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Custom Copyright Line (optional)
                </label>
                <input
                  type="text"
                  value={settingsForm.footerCopyrightText ?? ''}
                  onChange={(e) => updateField('footerCopyrightText', e.target.value)}
                  placeholder="Leave blank for © Current Year {businessName}. All rights reserved."
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Store Policies Content */}
          <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                  Footer Policy Modals (One Bullet Point Per Line)
                </h4>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Shown when customers click Shipping Information, Return Policy, Privacy Policy, or Terms and Conditions in the footer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  updateField('policyShipping', DEFAULT_POLICY_SHIPPING);
                  updateField('policyReturns', DEFAULT_POLICY_RETURNS);
                  updateField('policyPrivacy', DEFAULT_POLICY_PRIVACY);
                  updateField('policyTerms', DEFAULT_POLICY_TERMS);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Policies</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Shipping Information
                </label>
                <textarea
                  rows={5}
                  value={policyLinesToText(settingsForm.policyShipping, DEFAULT_POLICY_SHIPPING)}
                  onChange={(e) =>
                    updateField('policyShipping', textToPolicyLines(e.target.value))
                  }
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl leading-relaxed"
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Return Policy
                </label>
                <textarea
                  rows={5}
                  value={policyLinesToText(settingsForm.policyReturns, DEFAULT_POLICY_RETURNS)}
                  onChange={(e) =>
                    updateField('policyReturns', textToPolicyLines(e.target.value))
                  }
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl leading-relaxed"
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Privacy Policy
                </label>
                <textarea
                  rows={5}
                  value={policyLinesToText(settingsForm.policyPrivacy, DEFAULT_POLICY_PRIVACY)}
                  onChange={(e) =>
                    updateField('policyPrivacy', textToPolicyLines(e.target.value))
                  }
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl leading-relaxed"
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Terms and Conditions
                </label>
                <textarea
                  rows={5}
                  value={policyLinesToText(settingsForm.policyTerms, DEFAULT_POLICY_TERMS)}
                  onChange={(e) =>
                    updateField('policyTerms', textToPolicyLines(e.target.value))
                  }
                  className="w-full px-3 py-2 border border-neutral-300 rounded-xl leading-relaxed"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: MESSENGER CHAT SUPPORT */}
      {activeSubTab === 'messenger_chat' && (() => {
        const messengerEnabled = settingsForm.messengerEnabled !== false;
        const messengerUrlRaw = settingsForm.messengerUrl ?? '';
        const urlCheck = validateMessengerUrl(messengerUrlRaw);
        const previewPageName =
          (settingsForm.messengerPageName || settingsForm.businessName || 'BubblesClean Essentials').trim();
        const previewWelcome =
          (settingsForm.messengerWelcomeMessage || '').trim() || 'Chat with us on Messenger';
        const isBottomLeft = settingsForm.messengerPosition === 'bottom-left';

        return (
          <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                  Messenger Chat Support
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Configure the floating Facebook Messenger live chat button on the live customer storefront. Never shown inside the Admin Portal.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 font-semibold text-neutral-800 cursor-pointer px-3 py-1.5 rounded-xl bg-[#F0F7FF] border border-[#0084FF]/25">
                  <input
                    type="checkbox"
                    checked={messengerEnabled}
                    onChange={(e) => updateField('messengerEnabled', e.target.checked)}
                    className="rounded text-[#0084FF]"
                  />
                  <span>{messengerEnabled ? 'Enabled on Storefront' : 'Disabled (Hidden)'}</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    updateField('messengerEnabled', true);
                    updateField('messengerPageName', settingsForm.businessName || DEFAULT_STORE_SETTINGS.messengerPageName);
                    updateField('messengerUrl', DEFAULT_STORE_SETTINGS.messengerUrl);
                    updateField('messengerPosition', 'bottom-right');
                    updateField('messengerShowDesktop', true);
                    updateField('messengerShowMobile', true);
                    updateField('messengerWelcomeMessage', DEFAULT_STORE_SETTINGS.messengerWelcomeMessage);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Defaults</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Configuration Fields */}
              <div className="lg:col-span-7 space-y-4">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Facebook Page Name
                  </label>
                  <input
                    type="text"
                    value={settingsForm.messengerPageName ?? DEFAULT_STORE_SETTINGS.messengerPageName}
                    onChange={(e) => updateField('messengerPageName', e.target.value)}
                    placeholder="e.g. BubblesClean Essentials"
                    className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="font-semibold text-neutral-700">
                      Facebook Messenger URL *
                    </label>
                    {urlCheck.valid && (
                      <a
                        href={urlCheck.normalized}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0084FF] hover:underline"
                      >
                        <span>Test Messenger Link</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <input
                    type="text"
                    value={messengerUrlRaw}
                    onChange={(e) => updateField('messengerUrl', e.target.value)}
                    placeholder="https://m.me/YourFacebookPageUsername"
                    className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
                  />
                  {messengerUrlRaw.trim() ? (
                    urlCheck.valid ? (
                      <p className="mt-1.5 text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Valid Facebook Messenger link: {urlCheck.normalized}</span>
                      </p>
                    ) : (
                      <p className="mt-1.5 text-[11px] text-rose-600 font-semibold flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{urlCheck.error}</span>
                      </p>
                    )
                  ) : messengerEnabled ? (
                    <p className="mt-1.5 text-[11px] text-amber-700 font-semibold flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Enter your Facebook Messenger link (e.g., https://m.me/YourFacebookPageUsername) before saving.</span>
                    </p>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-neutral-100">
                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">
                      Floating Button Position
                    </label>
                    <select
                      value={isBottomLeft ? 'bottom-left' : 'bottom-right'}
                      onChange={(e) =>
                        updateField('messengerPosition', e.target.value as MessengerButtonPosition)
                      }
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
                    >
                      <option value="bottom-right">Bottom Right</option>
                      <option value="bottom-left">Bottom Left</option>
                    </select>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F7FAF9] border border-neutral-200 flex items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-700">Display on Desktop</span>
                    <input
                      type="checkbox"
                      checked={settingsForm.messengerShowDesktop !== false}
                      onChange={(e) => updateField('messengerShowDesktop', e.target.checked)}
                      className="rounded text-[#0084FF]"
                    />
                  </div>

                  <div className="p-3 rounded-xl bg-[#F7FAF9] border border-neutral-200 flex items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-700">Display on Mobile</span>
                    <input
                      type="checkbox"
                      checked={settingsForm.messengerShowMobile !== false}
                      onChange={(e) => updateField('messengerShowMobile', e.target.checked)}
                      className="rounded text-[#0084FF]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Optional Custom Welcome Message (Hover Tooltip)
                  </label>
                  <textarea
                    rows={2}
                    value={settingsForm.messengerWelcomeMessage ?? ''}
                    onChange={(e) => updateField('messengerWelcomeMessage', e.target.value)}
                    placeholder="Chat with us on Messenger"
                    className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                  />
                  <p className="text-[10px] text-neutral-500 mt-1">
                    Shown in the floating tooltip beside the Messenger button on hover. Leave blank to display &ldquo;Chat with us on Messenger&rdquo;.
                  </p>
                </div>
              </div>

              {/* Live Button & Tooltip Preview */}
              <div className="lg:col-span-5">
                <div className="rounded-2xl border border-neutral-200 bg-gradient-to-br from-[#F7FAF9] to-[#EDF4F2] p-5 min-h-[210px] flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] text-neutral-500">
                    <span className="font-bold uppercase tracking-wider text-neutral-600">
                      Storefront Preview
                    </span>
                    <span className="font-mono">
                      {isBottomLeft ? 'Bottom Left' : 'Bottom Right'}
                    </span>
                  </div>

                  {messengerEnabled ? (
                    <div
                      className={`flex items-center gap-3 pt-6 ${
                        isBottomLeft ? 'justify-start' : 'justify-end'
                      }`}
                    >
                      <div
                        className={`max-w-[210px] px-3.5 py-2.5 rounded-2xl bg-white border border-neutral-200 shadow-sm ${
                          isBottomLeft ? 'order-2 text-left' : 'order-1 text-right'
                        }`}
                      >
                        <p className="text-[11px] font-bold text-[#0084FF] leading-tight">
                          {previewPageName}
                        </p>
                        <p className="text-xs font-medium text-neutral-700 leading-snug mt-0.5">
                          {previewWelcome}
                        </p>
                      </div>
                      <div
                        className={`${
                          isBottomLeft ? 'order-1' : 'order-2'
                        } w-14 h-14 rounded-full bg-gradient-to-b from-[#0099FF] to-[#006AFF] text-white flex items-center justify-center shadow-[0_10px_24px_rgba(0,132,255,0.38)] ring-1 ring-white/25 shrink-0`}
                      >
                        <MessengerLogoSvg className="w-8 h-8" />
                      </div>
                    </div>
                  ) : (
                    <div className="py-10 text-center text-neutral-500 text-xs">
                      Messenger Chat Support is currently disabled and completely hidden from customers.
                    </div>
                  )}

                  <p className="text-[10px] text-neutral-500 pt-3 border-t border-neutral-200/80">
                    Clicking opens your Messenger conversation in a new tab on desktop or the Messenger app on mobile.
                  </p>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Persistent Save Footer Bar (hidden on Category Management since category changes save immediately) */}
      {activeSubTab !== 'categories' && (
        <div className="sticky bottom-0 z-10 p-4 bg-white/95 backdrop-blur-xs border border-neutral-200 rounded-2xl shadow-md flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-neutral-600">
            Changes across Store Settings tabs are saved together permanently to Cloud Firestore and sync live to your storefront.
          </p>
          <button
            type="submit"
            disabled={isSaving}
            className="px-6 py-2.5 bg-[#0B4F47] hover:bg-[#07352F] text-white font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center gap-2 shadow-sm disabled:opacity-60"
          >
            <Save className="w-4 h-4 text-[#A3E635]" />
            <span>{isSaving ? 'Saving Settings...' : 'Save All Settings Permanently'}</span>
          </button>
        </div>
      )}
    </form>
  );
};
