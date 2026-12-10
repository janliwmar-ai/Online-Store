import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  ShieldCheck,
  CreditCard,
  Banknote,
  Upload,
  Camera,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  Loader2,
  FileText,
  Trash2,
  RefreshCw,
  Smartphone,
  Building2,
  Wallet,
  Copy,
  ZoomIn,
} from 'lucide-react';
import { useCart } from '../context/CartContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useStore } from '../context/StoreContext.tsx';
import {
  ConfiguredPaymentType,
  Order,
  OrderPaymentAttachment,
  PaymentMethodConfig,
} from '../types/index.ts';
import {
  formatProductDisplayName,
  formatQuantity,
  formatStockPackageDisplay,
  formatUnitPrice,
} from '../utils/productPricing.ts';
import { syncOrderToFirestore } from '../services/firestoreSync.ts';
import {
  uploadPaymentAttachment,
  PAYMENT_PROOF_REQUIRED_MESSAGE,
} from '../utils/paymentAttachmentUpload.ts';
import {
  getPaymentTypeLabel,
  resolveCustomerAvailablePaymentMethods,
  sanitizePaymentQrUrl,
} from '../utils/paymentMethods.ts';
import { getProductPrimaryImage } from '../utils/productMedia.ts';
import { CameraCaptureModal } from './CameraCaptureModal.tsx';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBack?: () => void;
  backLabel?: string;
  onOrderSuccess: (order: Order) => void;
  onRequireLogin?: () => void;
}

function getMethodIcon(type: ConfiguredPaymentType) {
  switch (type) {
    case 'gcash':
      return Smartphone;
    case 'maya':
      return Wallet;
    case 'cod':
      return Banknote;
    case 'bank_transfer':
      return Building2;
    default:
      return CreditCard;
  }
}

function getMethodAccentClasses(type: ConfiguredPaymentType) {
  switch (type) {
    case 'gcash':
      return {
        icon: 'text-blue-600',
        box: 'bg-blue-50/60 border-blue-200 text-blue-950',
        heading: 'text-blue-900',
        border: 'border-blue-200',
        button: 'bg-blue-600 hover:bg-blue-700 text-white border-blue-700',
      };
    case 'maya':
      return {
        icon: 'text-emerald-600',
        box: 'bg-emerald-50/60 border-emerald-200 text-emerald-950',
        heading: 'text-emerald-900',
        border: 'border-emerald-200',
        button: 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-800',
      };
    case 'cod':
      return {
        icon: 'text-emerald-700',
        box: 'bg-neutral-50 border-neutral-200 text-neutral-800',
        heading: 'text-neutral-900',
        border: 'border-neutral-200',
        button: 'bg-emerald-800 hover:bg-emerald-900 text-white border-emerald-900',
      };
    case 'bank_transfer':
      return {
        icon: 'text-amber-600',
        box: 'bg-amber-50/60 border-amber-200 text-amber-950',
        heading: 'text-amber-900',
        border: 'border-amber-200',
        button: 'bg-amber-600 hover:bg-amber-700 text-white border-amber-700',
      };
    default:
      return {
        icon: 'text-purple-600',
        box: 'bg-purple-50/50 border-purple-200 text-purple-950',
        heading: 'text-purple-900',
        border: 'border-purple-200',
        button: 'bg-purple-700 hover:bg-purple-800 text-white border-purple-800',
      };
  }
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  onBack,
  backLabel = 'Back',
  onOrderSuccess,
  onRequireLogin,
}) => {
  const { cart, subtotal, deliveryFee, appliedDiscount, discountDeduction, totalAmount, clearCart } = useCart();
  const { user, refreshCustomerProfileFromFirestore } = useAuth();
  const { settings, products, showToast, refreshStoreData } = useStore();

  const [recipientName, setRecipientName] = useState(user?.name || '');
  const [recipientEmail, setRecipientEmail] = useState(user?.email || '');
  const [recipientPhone, setRecipientPhone] = useState(user?.phone || '');
  const [deliveryAddress, setDeliveryAddress] = useState(user?.address || '');
  const [city, setCity] = useState(user?.city || 'Pasig City');
  const [province, setProvince] = useState(user?.province || 'Metro Manila');
  const [postalCode, setPostalCode] = useState(user?.postalCode || '1600');
  const [orderNotes, setOrderNotes] = useState('');

  const [serverAvailableMethods, setServerAvailableMethods] = useState<PaymentMethodConfig[] | null>(
    null
  );
  const [isLoadingMethods, setIsLoadingMethods] = useState(false);
  const [selectedMethodId, setSelectedMethodId] = useState<string>('');
  const [copiedAccountNumber, setCopiedAccountNumber] = useState(false);
  const [expandedQrUrl, setExpandedQrUrl] = useState<string | null>(null);

  const [paymentAttachments, setPaymentAttachments] = useState<OrderPaymentAttachment[]>([]);
  const [localPreviewUrls, setLocalPreviewUrls] = useState<Record<string, string>>({});
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [failedFile, setFailedFile] = useState<File | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  // Sync live customer permissions and active payment methods from backend + Firestore when Checkout opens
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setIsLoadingMethods(true);

    const loadLivePaymentOptions = async () => {
      try {
        if (user?.id) {
          refreshCustomerProfileFromFirestore().catch(() => {});
        }
        const query = user?.id ? `?customerId=${encodeURIComponent(user.id)}` : '';
        const res = await fetch(`/api/checkout/payment-methods${query}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (active && Array.isArray(data.paymentMethods)) {
            setServerAvailableMethods(data.paymentMethods);
          }
        }
      } catch {
        // Fallback to local resolved methods below
      } finally {
        if (active) setIsLoadingMethods(false);
      }
    };

    loadLivePaymentOptions();
    return () => {
      active = false;
    };
  }, [isOpen, user?.id]);

  const fallbackAvailableMethods = useMemo(
    () => resolveCustomerAvailablePaymentMethods(settings, user),
    [settings, user]
  );

  const availableMethods: PaymentMethodConfig[] = useMemo(() => {
    if (serverAvailableMethods !== null) {
      return serverAvailableMethods;
    }
    return fallbackAvailableMethods;
  }, [serverAvailableMethods, fallbackAvailableMethods]);

  // Ensure selectedMethodId is always valid for the customer's available methods
  useEffect(() => {
    if (!isOpen) return;
    if (availableMethods.length === 0) {
      setSelectedMethodId('');
      return;
    }
    const stillValid = availableMethods.some((m) => m.id === selectedMethodId);
    if (!stillValid) {
      setSelectedMethodId(availableMethods[0].id);
    }
  }, [isOpen, availableMethods, selectedMethodId]);

  const selectedMethod: PaymentMethodConfig | null = useMemo(() => {
    if (availableMethods.length === 0) return null;
    return availableMethods.find((m) => m.id === selectedMethodId) || availableMethods[0];
  }, [availableMethods, selectedMethodId]);

  const needsPaymentProof = selectedMethod ? selectedMethod.requiresProof : false;
  const hasValidPaymentProof =
    paymentAttachments.length > 0 &&
    paymentAttachments.every((att) =>
      Boolean(
        att &&
          att.url &&
          att.storagePath &&
          !att.url.startsWith('blob:') &&
          !att.url.startsWith('data:')
      )
    );

  // Auto-populate when user signs in
  useEffect(() => {
    if (user) {
      if (!recipientName) setRecipientName(user.name);
      if (!recipientEmail) setRecipientEmail(user.email);
      if (user.phone && !recipientPhone) setRecipientPhone(user.phone);
      if (user.address && !deliveryAddress) setDeliveryAddress(user.address);
      if (user.city && !city) setCity(user.city);
      if (user.province && !province) setProvince(user.province);
      if (user.postalCode && !postalCode) setPostalCode(user.postalCode);
    }
  }, [user]);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      for (const previewUrl of Object.values(localPreviewUrls)) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, []);

  // Lock background page scroll while Checkout is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Allow Escape key to close top-most layer cleanly
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (expandedQrUrl) {
        setExpandedQrUrl(null);
        return;
      }
      if (!isCameraOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, expandedQrUrl, isCameraOpen, onClose]);

  if (!isOpen) return null;

  const processUploadFiles = async (files: File[], targetReplaceId: string | null = null) => {
    if (files.length === 0) return;

    if (!user) {
      const msg = 'Please log in or create an account before uploading payment proof.';
      setUploadError(msg);
      showToast(msg, 'error');
      if (onRequireLogin) onRequireLogin();
      return;
    }

    setUploadError('');
    setErrorMessage('');
    setFailedFile(null);
    setUploadingCount((c) => c + files.length);

    let successCount = 0;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const uploaded = await uploadPaymentAttachment(file, {
          userId: user.id,
          userEmail: user.email,
        });
        if (uploaded.fileType === 'image') {
          const previewObjUrl = URL.createObjectURL(file);
          setLocalPreviewUrls((prev) => ({ ...prev, [uploaded.id]: previewObjUrl }));
        }

        if (targetReplaceId && i === 0) {
          setLocalPreviewUrls((prev) => {
            const next = { ...prev };
            if (next[targetReplaceId]) {
              URL.revokeObjectURL(next[targetReplaceId]);
              delete next[targetReplaceId];
            }
            return next;
          });
          setPaymentAttachments((prev) =>
            prev.map((item) => (item.id === targetReplaceId ? uploaded : item))
          );
        } else {
          setPaymentAttachments((prev) => [...prev, uploaded]);
        }
        successCount++;
      } catch (err: any) {
        const msg = err?.message || `Failed to upload "${file.name}". Please try again.`;
        setUploadError(msg);
        setFailedFile(file);
        showToast(msg, 'error');
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }

    if (successCount > 0) {
      showToast(
        targetReplaceId
          ? 'Payment proof updated and saved securely.'
          : successCount === 1
          ? 'Payment proof uploaded and saved securely.'
          : `${successCount} payment proof files uploaded and saved securely.`,
        'success'
      );
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = '';
    await processUploadFiles(files, null);
  };

  const handleReplaceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetId = replaceTargetId;
    setReplaceTargetId(null);
    if (!file) return;
    await processUploadFiles([file], targetId);
  };

  const handleOpenCamera = (targetId: string | null = null) => {
    if (!user) {
      const msg = 'Please log in or create an account before taking a payment proof photo.';
      setUploadError(msg);
      showToast(msg, 'error');
      if (onRequireLogin) onRequireLogin();
      return;
    }
    setReplaceTargetId(targetId);
    setIsCameraOpen(true);
  };

  const handleCameraCapturedFile = async (file: File) => {
    const targetId = replaceTargetId;
    setReplaceTargetId(null);
    await processUploadFiles([file], targetId);
  };

  const handleTriggerReplace = (attId: string) => {
    if (!user) {
      if (onRequireLogin) onRequireLogin();
      return;
    }
    setReplaceTargetId(attId);
    replaceInputRef.current?.click();
  };

  const handleRetryFailedUpload = async () => {
    if (!failedFile) return;
    const retryTarget = failedFile;
    await processUploadFiles([retryTarget], null);
  };

  const handleRemoveAttachment = (attId: string) => {
    setPaymentAttachments((prev) => prev.filter((item) => item.id !== attId));
    setLocalPreviewUrls((prev) => {
      const next = { ...prev };
      if (next[attId]) {
        URL.revokeObjectURL(next[attId]);
        delete next[attId];
      }
      return next;
    });
  };

  const handleCopyNumber = (value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedAccountNumber(true);
    setTimeout(() => setCopiedAccountNumber(false), 1800);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!recipientName.trim() || !recipientEmail.trim() || !recipientPhone.trim() || !deliveryAddress.trim()) {
      setErrorMessage('Please fill in all recipient contact and delivery fields.');
      return;
    }

    if (uploadingCount > 0) {
      setErrorMessage('Please wait for your payment proof upload to finish before placing your order.');
      return;
    }

    if (!user) {
      setErrorMessage('Please log in or create an account to continue with your purchase.');
      showToast('Please log in or create an account to continue with your purchase.', 'error');
      if (onRequireLogin) onRequireLogin();
      return;
    }

    if (!selectedMethod) {
      setErrorMessage('No payment method is currently available for your account. Please contact support.');
      return;
    }

    if (needsPaymentProof && !hasValidPaymentProof) {
      setErrorMessage(PAYMENT_PROOF_REQUIRED_MESSAGE);
      showToast(PAYMENT_PROOF_REQUIRED_MESSAGE, 'error');
      return;
    }

    // Verify every cart item against live stock before submitting
    for (const item of cart) {
      const liveProd = products.find((p) => p.id === item.productId || p.sku === item.sku);
      const available = liveProd ? liveProd.stock : item.maxStock;
      const pkgQty = liveProd ? liveProd.packageQuantity : item.packageQuantity;
      const pkgUnit = liveProd ? liveProd.packageUnit : item.packageUnit;
      const itemUnit = liveProd?.unit || item.unit || 'pc';
      const label = formatProductDisplayName(liveProd?.name || item.productName, pkgQty, pkgUnit);
      if (available <= 0) {
        const msg = `"${label}" is currently Out of Stock. Please remove it from your cart before checking out.`;
        setErrorMessage(msg);
        showToast(msg, 'error');
        return;
      }
      if (item.quantity > available) {
        const showAvailability = settings.showProductAvailability !== false;
        const stockText = formatStockPackageDisplay(available, pkgQty, pkgUnit, itemUnit);
        const msg = showAvailability
          ? `Insufficient stock for "${label}". Available: ${stockText}.`
          : `Insufficient stock for "${label}". Please reduce the quantity in your cart.`;
        setErrorMessage(msg);
        showToast(msg, 'error');
        return;
      }
    }

    setIsSubmitting(true);

    try {
      const primaryAttachment = needsPaymentProof ? paymentAttachments[0] : undefined;
      const orderAttachments =
        needsPaymentProof && paymentAttachments.length > 0 ? paymentAttachments : undefined;
      const merchantAccountSummary = [selectedMethod.accountName, selectedMethod.accountNumber]
        .map((s) => (s || '').trim())
        .filter(Boolean)
        .join(' · ');

      const orderPayload = {
        customerId: user.id,
        customerName: recipientName.trim(),
        customerEmail: recipientEmail.trim(),
        customerPhone: recipientPhone.trim(),
        deliveryAddress: deliveryAddress.trim(),
        city: city.trim(),
        province: province.trim(),
        postalCode: postalCode.trim(),
        orderNotes: orderNotes.trim(),
        items: cart.map((it) => {
          const liveProduct = products.find((p) => p.id === it.productId || p.sku === it.sku);
          const resolvedUnit = liveProduct?.unit || it.unit || 'pc';
          const resolvedPrice = liveProduct?.price ?? it.price;
          const resolvedPkgQty = liveProduct ? liveProduct.packageQuantity : it.packageQuantity;
          const resolvedPkgUnit = liveProduct ? liveProduct.packageUnit : it.packageUnit;
          return {
            productId: it.productId,
            productName: liveProduct?.name || it.productName,
            productImage: liveProduct ? getProductPrimaryImage(liveProduct) : it.productImage,
            sku: it.sku,
            unit: resolvedUnit,
            packageQuantity: resolvedPkgQty,
            packageUnit: resolvedPkgUnit,
            price: resolvedPrice,
            quantity: it.quantity,
            total: Math.round(resolvedPrice * it.quantity * 100) / 100,
          };
        }),
        subtotal,
        discountAmount: discountDeduction,
        discountCode: appliedDiscount?.code,
        deliveryFee,
        totalAmount,
        paymentMethod: selectedMethod.type,
        paymentMethodId: selectedMethod.id,
        paymentMethodName: selectedMethod.name,
        paymentMethodType: selectedMethod.type,
        paymentMerchantAccount: merchantAccountSummary || undefined,
        paymentStatus: 'pending',
        paymentProofUrl: primaryAttachment?.url || undefined,
        paymentAttachments: orderAttachments,
        orderStatus: 'Pending',
      };

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderPayload),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data.error || 'Failed to submit order');
        if (res.status === 409) {
          await refreshStoreData();
        }
        setIsSubmitting(false);
        return;
      }

      // Order created successfully!
      syncOrderToFirestore(data).catch(() => {});
      clearCart();
      await refreshStoreData();
      showToast(`Order #${data.orderNumber} placed successfully!`, 'success');
      onOrderSuccess(data);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'An error occurred while creating order.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedAccent = selectedMethod
    ? getMethodAccentClasses(selectedMethod.type)
    : getMethodAccentClasses('gcash');
  const selectedQrUrl = selectedMethod ? sanitizePaymentQrUrl(selectedMethod.qrImageUrl) : '';

  return (
    <div
      className="fixed inset-0 z-50 bg-neutral-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6 overflow-hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      <div
        className="relative w-full max-w-4xl max-h-[94dvh] sm:max-h-[90dvh] bg-white rounded-t-2xl sm:rounded-3xl shadow-2xl border border-neutral-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pinned Top Header — Back & Close remain visible while scrolling */}
        <div className="shrink-0 sticky top-0 z-10 px-4 sm:px-6 py-3 sm:py-4 border-b border-neutral-200 flex items-center justify-between gap-3 bg-white/95 backdrop-blur-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack || onClose}
              aria-label={backLabel}
              className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700 hover:text-neutral-950 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>{backLabel}</span>
            </button>
            <h2
              id="checkout-modal-title"
              className="text-sm sm:text-lg font-bold text-neutral-900 truncate"
            >
              Secure Order Checkout
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="min-h-[40px] min-w-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-800 hover:text-neutral-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>

        <form
          onSubmit={handleSubmitOrder}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-6 lg:p-7"
        >
          {!user && (
            <div className="mb-5 p-4 bg-amber-50 border border-amber-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 font-medium shadow-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertCircle className="w-5 h-5 text-amber-700 shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold text-amber-950">Please log in or create an account to continue with your purchase.</p>
                  <p className="text-[11px] text-amber-700">Account authentication is required to process and record your order.</p>
                </div>
              </div>
              {onRequireLogin && (
                <button
                  type="button"
                  onClick={onRequireLogin}
                  className="min-h-[40px] px-3.5 py-2 bg-emerald-800 text-white rounded-xl font-bold text-xs hover:bg-emerald-900 transition-colors cursor-pointer shrink-0 text-center"
                >
                  Log In / Register
                </button>
              )}
            </div>
          )}

          {errorMessage && (
            <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2.5 text-xs text-rose-800 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="min-w-0 break-words">{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7">
            {/* Left Column: Contact, Delivery, Payment */}
            <div className="lg:col-span-7 min-w-0 space-y-6">
              {/* Section 1: Customer Contact */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                  1. Recipient &amp; Contact Information
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="e.g. Maria Santos"
                      className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Contact Mobile Number *
                    </label>
                    <input
                      type="tel"
                      required
                      value={recipientPhone}
                      onChange={(e) => setRecipientPhone(e.target.value)}
                      placeholder="+63 9XX XXX XXXX"
                      className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Email Address (for order receipts &amp; tracking updates) *
                    </label>
                    <input
                      type="email"
                      required
                      value={recipientEmail}
                      onChange={(e) => setRecipientEmail(e.target.value)}
                      placeholder="maria@example.com"
                      className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Delivery Address */}
              <div className="space-y-3 pt-4 border-t border-neutral-100">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                  2. Delivery Address
                </h3>
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Street Address, Building, House/Unit No. *
                    </label>
                    <input
                      type="text"
                      required
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Unit 12A, Sunset Residences, Acacia St."
                      className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        City / Municipality *
                      </label>
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Pasig City"
                        className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Province / Region *
                      </label>
                      <input
                        type="text"
                        required
                        value={province}
                        onChange={(e) => setProvince(e.target.value)}
                        placeholder="Metro Manila"
                        className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Postal Code *
                      </label>
                      <input
                        type="text"
                        required
                        value={postalCode}
                        onChange={(e) => setPostalCode(e.target.value)}
                        placeholder="1600"
                        className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Delivery Landmarks or Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      placeholder="e.g. Near village clubhouse, leave at gate"
                      className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Dynamic Permitted Payment Methods */}
              <div className="space-y-3 pt-4 border-t border-neutral-100">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                    3. Payment Method
                  </h3>
                  {isLoadingMethods && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-neutral-500">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Checking available methods...</span>
                    </span>
                  )}
                </div>

                {availableMethods.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">No payment methods are currently enabled for your account.</p>
                      <p className="text-[11px] text-rose-700 mt-0.5">
                        Please contact store support so an administrator can activate a payment method for your account.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {availableMethods.map((method) => {
                      const Icon = getMethodIcon(method.type);
                      const accent = getMethodAccentClasses(method.type);
                      const isSelected = selectedMethod?.id === method.id;
                      return (
                        <button
                          key={method.id}
                          type="button"
                          onClick={() => setSelectedMethodId(method.id)}
                          className={`p-3.5 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                            isSelected
                              ? 'border-emerald-700 bg-emerald-50/70 ring-1 ring-emerald-700 text-emerald-950 shadow-2xs'
                              : 'border-neutral-200 bg-white hover:border-neutral-300 text-neutral-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5 w-full">
                            <Icon className={`w-5 h-5 ${accent.icon} shrink-0`} />
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600">
                              {getPaymentTypeLabel(method.type)}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-neutral-900">{method.name}</span>
                          <span className="text-[10px] text-neutral-500 mt-0.5 line-clamp-1">
                            {method.accountNumber
                              ? `${method.accountName ? `${method.accountName} · ` : ''}${method.accountNumber}`
                              : method.requiresProof
                              ? 'Payment confirmation required'
                              : 'Pay upon delivery'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Selected Payment Method Details, QR Code & Conditional Payment Proof */}
                {selectedMethod && (
                  <div className={`p-4 rounded-2xl border text-xs space-y-3 ${selectedAccent.box}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className={`font-bold ${selectedAccent.heading}`}>
                        {selectedMethod.name} Details
                      </p>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/80 border border-neutral-200 text-neutral-700">
                        Amount Due: {settings.currency}{totalAmount.toLocaleString()}
                      </span>
                    </div>

                    {(selectedMethod.accountName || selectedMethod.accountNumber) && (
                      <div
                        className={`p-3 bg-white rounded-xl border ${selectedAccent.border} space-y-1.5`}
                      >
                        {selectedMethod.accountName && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-neutral-500 font-medium">Account Name:</span>
                            <span className="font-bold text-neutral-900 break-words">
                              {selectedMethod.accountName}
                            </span>
                          </div>
                        )}
                        {selectedMethod.accountNumber && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-neutral-500 font-medium">
                              Mobile / Account No.:
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span className="font-mono font-bold text-neutral-900 break-all">
                                {selectedMethod.accountNumber}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyNumber(selectedMethod.accountNumber)}
                                className="px-2 py-1 rounded-md bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                <Copy className="w-3 h-3" />
                                <span>{copiedAccountNumber ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {selectedMethod.instructions && (
                      <p className="text-[11px] leading-relaxed whitespace-pre-line">
                        {selectedMethod.instructions}
                      </p>
                    )}

                    {selectedQrUrl && (
                      <div className="p-3 bg-white rounded-xl border border-neutral-200 flex flex-col sm:flex-row items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setExpandedQrUrl(selectedQrUrl)}
                          className="w-28 h-28 rounded-xl border border-neutral-200 bg-neutral-50 p-1.5 flex items-center justify-center shrink-0 relative group cursor-pointer overflow-hidden"
                          title="Click to enlarge QR code"
                        >
                          <img
                            src={selectedQrUrl}
                            alt={`${selectedMethod.name} QR Code`}
                            className="w-full h-full max-w-full max-h-full object-contain object-center"
                          />
                          <span className="absolute bottom-1 right-1 p-1 rounded-md bg-neutral-900/75 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                            <ZoomIn className="w-3 h-3" />
                          </span>
                        </button>
                        <div className="space-y-1 text-[11px] text-neutral-700 text-center sm:text-left">
                          <p className="font-bold text-neutral-900">
                            Scan QR Code to Pay {settings.currency}{totalAmount.toLocaleString()}
                          </p>
                          <p className="text-neutral-500">
                            Open your {getPaymentTypeLabel(selectedMethod.type)} app, scan this code, and save a screenshot of your confirmation receipt.
                          </p>
                          <button
                            type="button"
                            onClick={() => setExpandedQrUrl(selectedQrUrl)}
                            className="inline-flex items-center gap-1 text-emerald-800 font-bold hover:underline cursor-pointer pt-0.5"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                            <span>View Larger QR Image</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Hidden single-file input for Replace Photo actions */}
                    <input
                      ref={replaceInputRef}
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                      onChange={handleReplaceFileSelected}
                      className="sr-only"
                    />

                    {/* Mandatory Payment Proof Box when selectedMethod.requiresProof is true */}
                    {needsPaymentProof ? (
                      <div className="pt-2 border-t border-neutral-200/80 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-neutral-900 uppercase tracking-wide">
                            Payment Proof <span className="text-rose-600">* (Required)</span>
                          </span>
                          <span className="text-[10px] text-neutral-600">
                            JPG, JPEG, PNG, WEBP, PDF
                          </span>
                        </div>

                        {/* Two Primary Options: Upload Photo & Take Photo */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label
                            className={`min-h-[42px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl font-bold text-xs cursor-pointer transition-colors border ${selectedAccent.button}`}
                          >
                            <Upload className="w-4 h-4 shrink-0" />
                            <span>{uploadingCount > 0 ? 'Uploading...' : 'Upload Photo'}</span>
                            <input
                              type="file"
                              multiple
                              accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                              onChange={handleFileUpload}
                              className="sr-only"
                            />
                          </label>

                          <button
                            type="button"
                            onClick={() => handleOpenCamera(null)}
                            className="min-h-[42px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-neutral-100 text-neutral-900 font-bold text-xs border border-neutral-300 cursor-pointer transition-colors"
                          >
                            <Camera className="w-4 h-4 text-emerald-700 shrink-0" />
                            <span>Take Photo</span>
                          </button>
                        </div>

                        {uploadingCount > 0 && (
                          <div className="p-2.5 rounded-xl bg-white border border-blue-200 text-[11px] text-blue-900 font-medium flex items-center gap-2">
                            <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" />
                            <span>Uploading payment proof securely to cloud storage...</span>
                          </div>
                        )}

                        {uploadError && (
                          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-800 font-medium flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                              <span>{uploadError}</span>
                            </div>
                            {failedFile && (
                              <button
                                type="button"
                                onClick={handleRetryFailedUpload}
                                className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-900 font-bold text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>Retry</span>
                              </button>
                            )}
                          </div>
                        )}

                        {/* Mandatory Validation Warning when no proof attached yet */}
                        {!hasValidPaymentProof && uploadingCount === 0 && (
                          <div className="p-3 rounded-xl bg-rose-50/90 border border-rose-300 text-[11px] text-rose-900 font-semibold flex items-start gap-2">
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                            <span>{PAYMENT_PROOF_REQUIRED_MESSAGE}</span>
                          </div>
                        )}

                        {/* Uploaded Image Previews with Replace, Retake, and Remove */}
                        {paymentAttachments.length > 0 && (
                          <div className="space-y-2.5 pt-1">
                            <p className="text-[11px] text-emerald-800 font-bold flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                              <span>
                                Payment proof uploaded &amp; saved ({paymentAttachments.length}{' '}
                                {paymentAttachments.length === 1 ? 'file' : 'files'})
                              </span>
                            </p>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {paymentAttachments.map((att) => (
                                <div
                                  key={att.id}
                                  className="rounded-2xl bg-white border border-neutral-200 overflow-hidden shadow-2xs flex flex-col justify-between"
                                >
                                  <div className="h-40 bg-neutral-50 border-b border-neutral-100 flex items-center justify-center p-2">
                                    {att.fileType === 'pdf' ? (
                                      <div className="flex flex-col items-center gap-1.5 text-rose-700">
                                        <FileText className="w-8 h-8" />
                                        <span className="text-[11px] font-bold">PDF Receipt Attached</span>
                                      </div>
                                    ) : localPreviewUrls[att.id] ? (
                                      <img
                                        src={localPreviewUrls[att.id]}
                                        alt={att.fileName}
                                        className="w-full h-full max-w-full max-h-full object-contain object-center"
                                      />
                                    ) : (
                                      <div className="flex flex-col items-center gap-1 text-emerald-700">
                                        <CheckCircle2 className="w-7 h-7" />
                                        <span className="text-[11px] font-semibold">Saved Proof Image</span>
                                      </div>
                                    )}
                                  </div>

                                  <div className="p-2.5 space-y-2">
                                    <div className="min-w-0">
                                      <p className="text-[11px] font-bold text-neutral-900 truncate" title={att.fileName}>
                                        {att.fileName}
                                      </p>
                                      <p className="text-[10px] text-neutral-500 uppercase">
                                        {att.fileType} {att.sizeBytes ? `· ${Math.round(att.sizeBytes / 1024)} KB` : ''}
                                      </p>
                                    </div>

                                    <div className="grid grid-cols-3 gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleTriggerReplace(att.id)}
                                        className="py-1.5 px-2 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                                        title="Replace with another image"
                                      >
                                        <Upload className="w-3 h-3 shrink-0" />
                                        <span>Replace</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenCamera(att.id)}
                                        className="py-1.5 px-2 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                                        title="Retake photo with camera"
                                      >
                                        <Camera className="w-3 h-3 shrink-0" />
                                        <span>Retake</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveAttachment(att.id)}
                                        className="py-1.5 px-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                                        title="Remove payment proof"
                                      >
                                        <Trash2 className="w-3 h-3 shrink-0" />
                                        <span>Remove</span>
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-white/80 border border-neutral-200 text-[11px] text-neutral-700 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>
                          No payment proof upload is required for <strong>{selectedMethod.name}</strong>. Please prepare{' '}
                          <strong>{settings.currency}{totalAmount.toLocaleString()}</strong> upon delivery.
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Order Summary Review */}
            <div className="lg:col-span-5 min-w-0 bg-neutral-50 p-4 sm:p-5 rounded-2xl border border-neutral-200 flex flex-col justify-between space-y-4 lg:self-start">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-3">
                  Order Summary ({cart.length} {cart.length === 1 ? 'item' : 'items'})
                </h3>

                <div className="max-h-60 overflow-y-auto space-y-3 pr-1">
                  {cart.map((item) => {
                    const liveProduct = products.find((p) => p.id === item.productId || p.sku === item.sku);
                    const displayImage = liveProduct
                      ? getProductPrimaryImage(liveProduct)
                      : item.productImage;
                    const itemUnit = liveProduct?.unit || item.unit || 'pc';
                    const itemPrice = liveProduct?.price ?? item.price;
                    const itemPkgQty = liveProduct ? liveProduct.packageQuantity : item.packageQuantity;
                    const itemPkgUnit = liveProduct ? liveProduct.packageUnit : item.packageUnit;
                    const liveStock = liveProduct ? liveProduct.stock : item.maxStock;
                    const isItemOutOfStock = liveStock <= 0;
                    const isOverStock = !isItemOutOfStock && item.quantity > liveStock;
                    const stockText = formatStockPackageDisplay(
                      liveStock,
                      itemPkgQty,
                      itemPkgUnit,
                      itemUnit
                    );
                    const displayName = formatProductDisplayName(
                      liveProduct?.name || item.productName,
                      itemPkgQty,
                      itemPkgUnit
                    );
                    const itemTotal = Math.round(itemPrice * item.quantity * 100) / 100;
                    return (
                    <div key={item.sku} className="flex items-center gap-3 text-xs min-w-0">
                      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-white border border-neutral-200 p-1 flex items-center justify-center shrink-0">
                        <img
                          src={displayImage}
                          alt={displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full max-w-full max-h-full object-contain object-center"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p title={displayName} className="font-bold text-neutral-900 truncate">{displayName}</p>
                        <p className="text-[11px] text-neutral-500 truncate">
                          {formatQuantity(item.quantity, itemUnit)}
                          <span className="text-neutral-400 font-mono ml-1.5">
                            ({formatUnitPrice(itemPrice, itemUnit, itemPkgQty, itemPkgUnit)})
                          </span>
                        </p>
                        {(isItemOutOfStock || settings.showProductAvailability !== false || isOverStock) && (
                          <p
                            className={`text-[10px] font-mono truncate ${
                              isItemOutOfStock || isOverStock
                                ? 'text-rose-600 font-bold'
                                : 'text-[#0B4F47] font-semibold'
                            }`}
                          >
                            {isItemOutOfStock
                              ? 'Out of Stock'
                              : settings.showProductAvailability !== false
                              ? isOverStock
                                ? `Exceeds stock (${stockText})`
                                : `Stock: ${stockText}`
                              : 'Quantity exceeds available supply'}
                          </p>
                        )}
                      </div>
                      <span className="font-mono font-bold text-neutral-900 tabular-nums shrink-0">
                        {settings.currency}{itemTotal.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    );
                  })}
                </div>

                {/* Calculation */}
                <div className="border-t border-neutral-200 mt-4 pt-3 space-y-2 text-xs">
                  <div className="flex justify-between text-neutral-600">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{settings.currency}{subtotal.toLocaleString()}</span>
                  </div>

                  {discountDeduction > 0 && (
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>Discount ({appliedDiscount?.code})</span>
                      <span className="font-mono tabular-nums">-{settings.currency}{discountDeduction.toLocaleString()}</span>
                    </div>
                  )}

                  <div className="flex justify-between text-neutral-600">
                    <span>Delivery Fee</span>
                    <span className="font-mono tabular-nums">
                      {deliveryFee === 0 ? (
                        <span className="text-emerald-700 font-semibold">FREE</span>
                      ) : (
                        `${settings.currency}${deliveryFee.toLocaleString()}`
                      )}
                    </span>
                  </div>

                  <div className="border-t border-neutral-200 pt-2 flex justify-between text-base font-bold text-neutral-950">
                    <span>Total Payable</span>
                    <span className="font-mono tabular-nums">{settings.currency}{totalAmount.toLocaleString()}</span>
                  </div>
                </div>
              </div>

              {/* Submit Button */}
              {(() => {
                const hasStockIssue = cart.some((item) => {
                  const liveProd = products.find((p) => p.id === item.productId || p.sku === item.sku);
                  const liveMax = liveProd ? liveProd.stock : item.maxStock;
                  return liveMax <= 0 || item.quantity > liveMax;
                });
                return (
              <div className="space-y-2 pt-2">
                {hasStockIssue && (
                  <p className="text-[11px] text-rose-700 font-semibold bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>One or more items exceed available stock or are out of stock.</span>
                  </p>
                )}

                {needsPaymentProof && !hasValidPaymentProof && uploadingCount === 0 && (
                  <p className="text-[11px] text-rose-700 font-semibold bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Upload or capture payment proof to enable Place Order.</span>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    uploadingCount > 0 ||
                    cart.length === 0 ||
                    hasStockIssue ||
                    !selectedMethod ||
                    (needsPaymentProof && !hasValidPaymentProof)
                  }
                  className="w-full py-3.5 px-4 bg-emerald-900 text-white font-bold text-sm rounded-xl hover:bg-emerald-950 active:scale-98 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-md cursor-pointer"
                >
                  {uploadingCount > 0 ? (
                    <span>Uploading Payment Proof...</span>
                  ) : isSubmitting ? (
                    <span>Processing Order &amp; Inventory...</span>
                  ) : !user ? (
                    <>
                      <span>Log In to Complete Purchase ({settings.currency}{totalAmount.toLocaleString()})</span>
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    </>
                  ) : (
                    <>
                      <span>Place Order ({settings.currency}{totalAmount.toLocaleString()})</span>
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    </>
                  )}
                </button>

                <p className="text-[11px] text-center text-neutral-500">
                  By confirming, your order will be permanently recorded in our database and a receipt will be dispatched to your email.
                </p>
              </div>
                );
              })()}
            </div>
          </div>
        </form>
      </div>

      {/* QR Code Lightbox Modal */}
      {expandedQrUrl && (
        <div
          className="fixed inset-0 z-60 bg-neutral-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setExpandedQrUrl(null)}
        >
          <div
            className="bg-white rounded-3xl p-5 max-w-md w-full space-y-3 shadow-2xl border border-neutral-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-neutral-900">
                {selectedMethod?.name || 'Payment'} QR Code
              </h4>
              <button
                type="button"
                onClick={() => setExpandedQrUrl(null)}
                className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-neutral-50 border border-neutral-200 rounded-2xl p-4 flex items-center justify-center max-h-[65vh]">
              <img
                src={expandedQrUrl}
                alt="Expanded Payment QR Code"
                className="max-w-full max-h-[55vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}

      <CameraCaptureModal
        isOpen={isCameraOpen}
        onClose={() => {
          setIsCameraOpen(false);
          setReplaceTargetId(null);
        }}
        onCaptureFile={handleCameraCapturedFile}
      />
    </div>
  );
};
