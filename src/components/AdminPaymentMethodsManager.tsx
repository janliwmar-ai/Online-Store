import React, { useState } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Upload,
  CheckCircle2,
  XCircle,
  QrCode,
  ShieldCheck,
  Smartphone,
  Banknote,
  Building2,
  Wallet,
  Loader2,
  AlertCircle,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  ConfiguredPaymentType,
  PaymentMethodConfig,
  WebsiteSettings,
} from '../types/index.ts';
import {
  getPaymentTypeLabel,
  getStorePaymentMethods,
  uploadPaymentMethodQrImage,
} from '../utils/paymentMethods.ts';

interface AdminPaymentMethodsManagerProps {
  settingsForm: WebsiteSettings;
  setSettingsForm: React.Dispatch<React.SetStateAction<WebsiteSettings>>;
  onPersistPaymentMethods?: (nextMethods: PaymentMethodConfig[]) => Promise<void>;
  adminId?: string;
  adminEmail?: string;
}

const TYPE_OPTIONS: { value: ConfiguredPaymentType; label: string }[] = [
  { value: 'gcash', label: 'GCash' },
  { value: 'maya', label: 'Maya (PayMaya)' },
  { value: 'cod', label: 'Cash on Delivery (COD)' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'other', label: 'Other Payment Method' },
];

function createBlankDraft(type: ConfiguredPaymentType = 'gcash'): PaymentMethodConfig {
  const isCod = type === 'cod';
  return {
    id: `pm-${type}-${Date.now().toString(36)}`,
    name:
      type === 'gcash'
        ? 'GCash Account'
        : type === 'maya'
        ? 'Maya Account'
        : type === 'cod'
        ? 'Cash on Delivery'
        : type === 'bank_transfer'
        ? 'Bank Transfer'
        : '',
    type,
    accountName: '',
    accountNumber: '',
    qrImageUrl: '',
    qrImageStoragePath: '',
    instructions: isCod
      ? 'Prepare exact cash amount for the courier upon delivery.'
      : 'Send the exact order total and upload or take a photo of your payment confirmation before placing your order.',
    requiresProof: !isCod,
    active: true,
    // New additional/other methods and COD stay hidden from customers by default until granted
    isDefaultForCustomers: false,
  };
}

function getTypeBadgeClass(type: ConfiguredPaymentType): string {
  switch (type) {
    case 'gcash':
      return 'bg-blue-100 text-blue-800 border-blue-200';
    case 'maya':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'cod':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'bank_transfer':
      return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    default:
      return 'bg-neutral-100 text-neutral-800 border-neutral-200';
  }
}

function TypeIcon({ type }: { type: ConfiguredPaymentType }) {
  switch (type) {
    case 'gcash':
      return <Smartphone className="w-4 h-4 text-blue-600" />;
    case 'maya':
      return <Wallet className="w-4 h-4 text-emerald-700" />;
    case 'cod':
      return <Banknote className="w-4 h-4 text-amber-600" />;
    case 'bank_transfer':
      return <Building2 className="w-4 h-4 text-indigo-600" />;
    default:
      return <ShieldCheck className="w-4 h-4 text-neutral-600" />;
  }
}

export const AdminPaymentMethodsManager: React.FC<AdminPaymentMethodsManagerProps> = ({
  settingsForm,
  setSettingsForm,
  onPersistPaymentMethods,
  adminId,
  adminEmail,
}) => {
  const methods = getStorePaymentMethods(settingsForm);
  const [editingMethod, setEditingMethod] = useState<PaymentMethodConfig | null>(null);
  const [isNewMethod, setIsNewMethod] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isUploadingQr, setIsUploadingQr] = useState(false);
  const [isPersisting, setIsPersisting] = useState(false);
  const [formError, setFormError] = useState('');

  const commitMethods = async (nextMethods: PaymentMethodConfig[]) => {
    setSettingsForm((prev) => ({
      ...prev,
      paymentMethods: nextMethods,
    }));
    if (onPersistPaymentMethods) {
      setIsPersisting(true);
      try {
        await onPersistPaymentMethods(nextMethods);
      } finally {
        setIsPersisting(false);
      }
    }
  };

  const handleOpenAdd = (presetType: ConfiguredPaymentType = 'gcash') => {
    setFormError('');
    setIsNewMethod(true);
    setEditingMethod(createBlankDraft(presetType));
  };

  const handleOpenEdit = (method: PaymentMethodConfig) => {
    setFormError('');
    setIsNewMethod(false);
    setEditingMethod({ ...method });
  };

  const handleSaveDraft = async () => {
    if (!editingMethod) return;
    const cleanName = editingMethod.name.trim();
    if (!cleanName) {
      setFormError('Payment method name is required.');
      return;
    }

    const now = new Date().toISOString();
    const finalMethod: PaymentMethodConfig = {
      ...editingMethod,
      name: cleanName,
      accountName: editingMethod.accountName.trim(),
      accountNumber: editingMethod.accountNumber.trim(),
      instructions: editingMethod.instructions.trim(),
      isDefaultForCustomers:
        editingMethod.type === 'cod' ? false : Boolean(editingMethod.isDefaultForCustomers),
      requiresProof:
        editingMethod.type === 'cod'
          ? Boolean(editingMethod.requiresProof)
          : Boolean(editingMethod.requiresProof),
      updatedAt: now,
      createdAt: editingMethod.createdAt || now,
    };

    const nextMethods = isNewMethod
      ? [...methods, finalMethod]
      : methods.map((m) => (m.id === finalMethod.id ? finalMethod : m));

    await commitMethods(nextMethods);
    setEditingMethod(null);
    setIsNewMethod(false);
  };

  const handleToggleActive = async (methodId: string) => {
    const now = new Date().toISOString();
    const nextMethods = methods.map((m) =>
      m.id === methodId ? { ...m, active: !m.active, updatedAt: now } : m
    );
    await commitMethods(nextMethods);
  };

  const handleDeleteMethod = async (methodId: string) => {
    const nextMethods = methods.filter((m) => m.id !== methodId);
    setConfirmDeleteId(null);
    await commitMethods(nextMethods);
  };

  const handleQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingMethod) return;
    setFormError('');
    setIsUploadingQr(true);
    try {
      const uploaded = await uploadPaymentMethodQrImage(file, {
        id: adminId,
        email: adminEmail,
      });
      setEditingMethod((prev) =>
        prev
          ? {
              ...prev,
              qrImageUrl: uploaded.url,
              qrImageStoragePath: uploaded.storagePath,
            }
          : null
      );
    } catch (err: any) {
      setFormError(err?.message || 'Failed to upload QR / payment instruction image.');
    } finally {
      setIsUploadingQr(false);
    }
  };

  return (
    <div className="p-5 sm:p-6 bg-white border border-neutral-200 rounded-2xl space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-800 flex items-center gap-2">
            <span>Store Payment Methods Management</span>
            {isPersisting && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 normal-case">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Saving...</span>
              </span>
            )}
          </h3>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            Add multiple GCash, Maya, Cash on Delivery, or custom payment methods. By default, customers see active GCash &amp; Maya options; Cash on Delivery and additional payment methods stay hidden until granted per customer in the Customers tab.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleOpenAdd('gcash')}
            className="px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add GCash</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenAdd('maya')}
            className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Maya</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenAdd('other')}
            className="px-3.5 py-2 rounded-xl bg-[#0B4F47] hover:bg-[#083B35] text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Payment Method</span>
          </button>
        </div>
      </div>

      {/* Add / Edit Payment Method Form */}
      {editingMethod && (
        <div className="p-4 sm:p-5 rounded-2xl border-2 border-[#0B4F47]/30 bg-[#F7FAF9] space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-2.5">
            <h4 className="text-xs font-extrabold text-neutral-900">
              {isNewMethod ? 'Add New Payment Method' : `Edit Payment Method: ${editingMethod.name}`}
            </h4>
            <button
              type="button"
              onClick={() => {
                setEditingMethod(null);
                setFormError('');
              }}
              className="text-[11px] font-semibold text-neutral-500 hover:text-neutral-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          {formError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Payment Method Name *
              </label>
              <input
                type="text"
                value={editingMethod.name}
                onChange={(e) =>
                  setEditingMethod({ ...editingMethod, name: e.target.value })
                }
                placeholder="e.g. GCash - Main Store, Maya Business, Cash on Delivery"
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Payment Type *
              </label>
              <select
                value={editingMethod.type}
                onChange={(e) => {
                  const nextType = e.target.value as ConfiguredPaymentType;
                  setEditingMethod((prev) =>
                    prev
                      ? {
                          ...prev,
                          type: nextType,
                          requiresProof: nextType === 'cod' ? false : prev.requiresProof,
                          isDefaultForCustomers:
                            nextType === 'cod' ? false : prev.isDefaultForCustomers,
                        }
                      : null
                  );
                }}
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
              >
                {TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Payment Account Name
              </label>
              <input
                type="text"
                value={editingMethod.accountName}
                onChange={(e) =>
                  setEditingMethod({ ...editingMethod, accountName: e.target.value })
                }
                placeholder="e.g. Bubbles Clean Store Enterprise"
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Mobile Number or Account Number
              </label>
              <input
                type="text"
                value={editingMethod.accountNumber}
                onChange={(e) =>
                  setEditingMethod({ ...editingMethod, accountNumber: e.target.value })
                }
                placeholder="e.g. 0917-554-9912 or 0045-8812-9931"
                className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-neutral-700 mb-1">
              Payment Instructions
            </label>
            <textarea
              rows={2}
              value={editingMethod.instructions}
              onChange={(e) =>
                setEditingMethod({ ...editingMethod, instructions: e.target.value })
              }
              placeholder="Step-by-step payment instructions shown to the customer at checkout"
              className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
            />
          </div>

          {/* QR Code / Instruction Image Upload */}
          <div className="p-3.5 rounded-xl bg-white border border-neutral-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-neutral-800 flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 text-[#0B4F47]" />
                  <span>QR Code or Payment Instruction Image (Optional)</span>
                </p>
                <p className="text-[10px] text-neutral-500">
                  Saved permanently in cloud storage so customers can scan or view instructions at checkout.
                </p>
              </div>
              <label className="px-3 py-1.5 rounded-lg bg-[#E6F7F2] hover:bg-[#0B4F47] text-[#0B4F47] hover:text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors">
                {isUploadingQr ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>{editingMethod.qrImageUrl ? 'Replace QR Image' : 'Upload QR Image'}</span>
                  </>
                )}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  onChange={handleQrFileChange}
                  disabled={isUploadingQr}
                  className="sr-only"
                />
              </label>
            </div>

            {editingMethod.qrImageUrl && (
              <div className="flex items-center gap-3 pt-1">
                <div className="w-24 h-24 rounded-xl border border-neutral-200 bg-neutral-50 p-1.5 flex items-center justify-center shrink-0">
                  <img
                    src={editingMethod.qrImageUrl}
                    alt={`${editingMethod.name} QR Code`}
                    className="w-full h-full object-contain object-center"
                  />
                </div>
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-emerald-700">
                    QR / Instruction image saved permanently
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingMethod({
                        ...editingMethod,
                        qrImageUrl: '',
                        qrImageStoragePath: '',
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[11px] cursor-pointer"
                  >
                    Remove Image
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Proof Requirement, Active Status, Default Visibility */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-white border border-neutral-200 space-y-1.5">
              <p className="font-bold text-neutral-800 text-[11px]">
                Payment Proof Required?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEditingMethod({ ...editingMethod, requiresProof: true })
                  }
                  className={`flex-1 py-1.5 rounded-lg font-bold text-[11px] border cursor-pointer ${
                    editingMethod.requiresProof
                      ? 'bg-[#0B4F47] text-white border-[#0B4F47]'
                      : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                  }`}
                >
                  Yes (Required)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditingMethod({ ...editingMethod, requiresProof: false })
                  }
                  className={`flex-1 py-1.5 rounded-lg font-bold text-[11px] border cursor-pointer ${
                    !editingMethod.requiresProof
                      ? 'bg-neutral-900 text-white border-neutral-900'
                      : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                  }`}
                >
                  No
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white border border-neutral-200 space-y-1.5">
              <p className="font-bold text-neutral-800 text-[11px]">Method Status</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingMethod({ ...editingMethod, active: true })}
                  className={`flex-1 py-1.5 rounded-lg font-bold text-[11px] border cursor-pointer ${
                    editingMethod.active
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                  }`}
                >
                  Active
                </button>
                <button
                  type="button"
                  onClick={() => setEditingMethod({ ...editingMethod, active: false })}
                  className={`flex-1 py-1.5 rounded-lg font-bold text-[11px] border cursor-pointer ${
                    !editingMethod.active
                      ? 'bg-neutral-700 text-white border-neutral-700'
                      : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                  }`}
                >
                  Inactive
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white border border-neutral-200 space-y-1">
              <p className="font-bold text-neutral-800 text-[11px]">
                Customer Availability
              </p>
              {editingMethod.type === 'cod' ? (
                <p className="text-[10px] text-amber-800 leading-snug">
                  COD is always disabled by default and enabled individually per customer account.
                </p>
              ) : (
                <label className="flex items-start gap-2 cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={Boolean(editingMethod.isDefaultForCustomers)}
                    onChange={(e) =>
                      setEditingMethod({
                        ...editingMethod,
                        isDefaultForCustomers: e.target.checked,
                      })
                    }
                    className="rounded text-[#0B4F47] mt-0.5"
                  />
                  <span className="text-[10px] text-neutral-700 leading-snug">
                    Show to all customers by default (leave unchecked to require per-customer permission)
                  </span>
                </label>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setEditingMethod(null);
                setFormError('');
              }}
              className="px-4 py-2 rounded-xl border border-neutral-300 bg-white text-neutral-700 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isUploadingQr || isPersisting}
              onClick={handleSaveDraft}
              className="px-5 py-2 rounded-xl bg-[#0B4F47] hover:bg-[#083B35] text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {isNewMethod ? 'Add Payment Method' : 'Save Payment Method'}
            </button>
          </div>
        </div>
      )}

      {/* Configured Payment Methods List */}
      <div className="space-y-2.5">
        {methods.map((method) => (
          <div
            key={method.id}
            className={`p-3.5 sm:p-4 rounded-2xl border transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3 ${
              method.active
                ? 'bg-white border-neutral-200'
                : 'bg-neutral-50 border-neutral-200 opacity-75'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-center shrink-0 mt-0.5">
                {method.qrImageUrl ? (
                  <img
                    src={method.qrImageUrl}
                    alt={`${method.name} QR`}
                    className="w-full h-full object-contain rounded-lg p-0.5"
                  />
                ) : (
                  <TypeIcon type={method.type} />
                )}
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-neutral-900 text-xs">{method.name}</span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold ${getTypeBadgeClass(
                      method.type
                    )}`}
                  >
                    {getPaymentTypeLabel(method.type)}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${
                      method.active
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-neutral-200 text-neutral-600'
                    }`}
                  >
                    {method.active ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Active</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-3 h-3" />
                        <span>Inactive</span>
                      </>
                    )}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      method.requiresProof
                        ? 'bg-blue-50 text-blue-800 border border-blue-200'
                        : 'bg-neutral-100 text-neutral-600 border border-neutral-200'
                    }`}
                  >
                    {method.requiresProof ? 'Proof Required' : 'No Proof Required'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold inline-flex items-center gap-1 ${
                      method.type === 'cod' || !method.isDefaultForCustomers
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    {method.type === 'cod' || !method.isDefaultForCustomers ? (
                      <>
                        <EyeOff className="w-3 h-3" />
                        <span>Per-Customer Permission</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3 h-3" />
                        <span>Default Visible</span>
                      </>
                    )}
                  </span>
                </div>

                {(method.accountName || method.accountNumber) && (
                  <p className="text-[11px] text-neutral-700 font-mono">
                    {method.accountName ? method.accountName : ''}
                    {method.accountName && method.accountNumber ? ' · ' : ''}
                    {method.accountNumber ? method.accountNumber : ''}
                  </p>
                )}
                {method.instructions && (
                  <p className="text-[11px] text-neutral-500 line-clamp-2">
                    {method.instructions}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleToggleActive(method.id)}
                className={`px-2.5 py-1.5 rounded-lg font-semibold text-[11px] cursor-pointer transition-colors ${
                  method.active
                    ? 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700'
                    : 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800'
                }`}
              >
                {method.active ? 'Deactivate' : 'Activate'}
              </button>
              <button
                type="button"
                onClick={() => handleOpenEdit(method)}
                className="px-2.5 py-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
              >
                <Edit2 className="w-3 h-3" />
                <span>Edit</span>
              </button>

              {confirmDeleteId === method.id ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleDeleteMethod(method.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-2 py-1.5 rounded-lg bg-neutral-100 text-neutral-700 font-semibold text-[11px] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(method.id)}
                  className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                  title={`Delete ${method.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
