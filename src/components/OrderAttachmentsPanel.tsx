import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Eye,
  Download,
  FileText,
  Image as ImageIcon,
  AlertCircle,
  Loader2,
  RefreshCw,
  X,
  ExternalLink,
  Paperclip,
  Calendar,
} from 'lucide-react';
import { Order, OrderPaymentAttachment } from '../types/index.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  normalizeOrderAttachments,
  fetchAuthorizedAttachmentBlobUrl,
} from '../utils/paymentAttachmentUpload.ts';

interface OrderAttachmentsPanelProps {
  order: Order;
  viewerRole: 'admin' | 'customer';
}

interface AttachmentLoadState {
  status: 'loading' | 'loaded' | 'error';
  blobUrl?: string;
  mimeType?: string;
  error?: string;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const OrderAttachmentsPanel: React.FC<OrderAttachmentsPanelProps> = ({
  order,
  viewerRole,
}) => {
  const { user } = useAuth();
  const attachments = useMemo(() => normalizeOrderAttachments(order), [order]);

  const [loadMap, setLoadMap] = useState<Record<string, AttachmentLoadState>>({});
  const [previewAttachment, setPreviewAttachment] = useState<OrderPaymentAttachment | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const loadAttachment = useCallback(
    async (att: OrderPaymentAttachment, signal: { cancelled: boolean }) => {
      const key = att.id || att.mediaId || att.url;
      setLoadMap((prev) => ({
        ...prev,
        [key]: { status: 'loading' },
      }));

      try {
        const { blobUrl, mimeType } = await fetchAuthorizedAttachmentBlobUrl(att, order.id, user);
        if (signal.cancelled) {
          URL.revokeObjectURL(blobUrl);
          return;
        }
        setLoadMap((prev) => {
          const old = prev[key]?.blobUrl;
          if (old && old !== blobUrl) URL.revokeObjectURL(old);
          return {
            ...prev,
            [key]: { status: 'loaded', blobUrl, mimeType },
          };
        });
      } catch (err: any) {
        if (signal.cancelled) return;
        setLoadMap((prev) => ({
          ...prev,
          [key]: {
            status: 'error',
            error: err?.message || 'Attachment file is missing or inaccessible.',
          },
        }));
      }
    },
    [order.id, user]
  );

  useEffect(() => {
    const signal = { cancelled: false };
    setLoadMap({});

    for (const att of attachments) {
      loadAttachment(att, signal);
    }

    return () => {
      signal.cancelled = true;
      setLoadMap((prev) => {
        for (const item of Object.values(prev)) {
          if (item.blobUrl) URL.revokeObjectURL(item.blobUrl);
        }
        return {};
      });
    };
  }, [attachments, loadAttachment, reloadNonce]);

  useEffect(() => {
    setPreviewAttachment(null);
  }, [order.id]);

  useEffect(() => {
    if (!previewAttachment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewAttachment(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewAttachment]);

  const handleRetryOne = (att: OrderPaymentAttachment) => {
    loadAttachment(att, { cancelled: false });
  };

  if (attachments.length === 0) {
    return (
      <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 text-xs text-neutral-500 flex items-center gap-2">
        <Paperclip className="w-4 h-4 text-neutral-400 shrink-0" />
        <span>
          {order.paymentMethod === 'cod'
            ? 'No payment attachments required for Cash on Delivery.'
            : 'No payment receipt or file attachments uploaded for this order yet.'}
        </span>
      </div>
    );
  }

  const previewKey = previewAttachment
    ? previewAttachment.id || previewAttachment.mediaId || previewAttachment.url
    : '';
  const previewState = previewKey ? loadMap[previewKey] : undefined;
  const previewIsPdf =
    previewAttachment?.fileType === 'pdf' ||
    previewAttachment?.mimeType === 'application/pdf' ||
    previewState?.mimeType === 'application/pdf';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Paperclip className="w-4 h-4 text-[#0B4F47] shrink-0" />
          <h4 className="text-xs font-bold text-[#182423] uppercase tracking-wide">
            {viewerRole === 'admin'
              ? `Customer Payment Attachments (${attachments.length})`
              : `Your Uploaded Payment Attachments (${attachments.length})`}
          </h4>
        </div>
        <button
          type="button"
          onClick={() => setReloadNonce((n) => n + 1)}
          className="text-[11px] font-semibold text-[#0B4F47] hover:text-[#07352F] flex items-center gap-1 cursor-pointer"
          title="Refresh attachment previews"
        >
          <RefreshCw className="w-3 h-3" />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {attachments.map((att, idx) => {
          const key = att.id || att.mediaId || att.url;
          const state = loadMap[key] || { status: 'loading' };
          const isPdf =
            att.fileType === 'pdf' ||
            att.mimeType === 'application/pdf' ||
            state.mimeType === 'application/pdf';
          const formattedSize = formatFileSize(att.sizeBytes);
          const formattedDate = att.uploadedAt
            ? new Date(att.uploadedAt).toLocaleString()
            : 'Date unavailable';

          return (
            <div
              key={`${key}-${idx}`}
              className="rounded-2xl border border-neutral-200 bg-white overflow-hidden flex flex-col justify-between shadow-2xs"
            >
              {/* Preview Area */}
              <div className="relative h-44 bg-[#F6F8F7] border-b border-neutral-100 flex items-center justify-center p-2.5">
                {state.status === 'loading' ? (
                  <div className="flex flex-col items-center gap-2 text-neutral-500 text-xs">
                    <Loader2 className="w-6 h-6 animate-spin text-[#0B4F47]" />
                    <span>Loading secure attachment...</span>
                  </div>
                ) : state.status === 'error' || !state.blobUrl ? (
                  <div className="flex flex-col items-center justify-center text-center gap-2 px-3 text-rose-700">
                    <AlertCircle className="w-7 h-7 text-rose-500 shrink-0" />
                    <p className="text-[11px] font-semibold leading-snug">
                      {state.error || 'Attachment file is missing or inaccessible.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleRetryOne(att)}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-[10px] font-bold cursor-pointer"
                    >
                      Retry Loading
                    </button>
                  </div>
                ) : isPdf ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-rose-50 to-white rounded-xl border border-rose-200/70 p-4 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center">
                      <FileText className="w-6 h-6" />
                    </div>
                    <span className="text-[11px] font-bold text-rose-900">
                      PDF Document Ready
                    </span>
                    <span className="text-[10px] text-rose-700 truncate max-w-full px-2">
                      {att.fileName}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPreviewAttachment(att)}
                    className="w-full h-full flex items-center justify-center cursor-zoom-in group"
                    title="Click to enlarge receipt"
                  >
                    <img
                      src={state.blobUrl}
                      alt={att.fileName}
                      className="w-full h-full max-w-full max-h-full object-contain object-center transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  </button>
                )}

                {/* File Type Badge */}
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-neutral-900/80 text-white text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 pointer-events-none">
                  {isPdf ? <FileText className="w-3 h-3" /> : <ImageIcon className="w-3 h-3" />}
                  <span>{isPdf ? 'PDF' : 'Image'}</span>
                </span>
              </div>

              {/* Metadata & Action Buttons */}
              <div className="p-3 space-y-2.5">
                <div className="space-y-0.5">
                  <p
                    className="text-xs font-bold text-[#182423] truncate"
                    title={att.fileName}
                  >
                    {att.fileName}
                  </p>
                  <p className="text-[10px] text-[#526461] flex items-center gap-1">
                    <Calendar className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {formattedDate}
                      {formattedSize ? ` · ${formattedSize}` : ''}
                    </span>
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={state.status !== 'loaded' || !state.blobUrl}
                    onClick={() => setPreviewAttachment(att)}
                    className="py-2 px-2.5 rounded-xl bg-[#0B4F47] hover:bg-[#07352F] text-white font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>View Attachment</span>
                  </button>

                  {state.status === 'loaded' && state.blobUrl ? (
                    <a
                      href={state.blobUrl}
                      download={att.fileName || `attachment-${idx + 1}`}
                      className="py-2 px-2.5 rounded-xl border border-neutral-300 bg-neutral-50 hover:bg-neutral-100 text-neutral-800 font-semibold text-[11px] flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Download</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="py-2 px-2.5 rounded-xl border border-neutral-200 bg-neutral-100 text-neutral-400 font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-not-allowed whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Download</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Fullscreen Attachment Lightbox / PDF Viewer Modal */}
      {previewAttachment &&
        previewState?.status === 'loaded' &&
        previewState.blobUrl &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] bg-neutral-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
            onClick={() => setPreviewAttachment(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="attachment-preview-title"
          >
            <div
              className="w-full max-w-4xl max-h-[92vh] bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Top Bar */}
              <div className="px-4 sm:px-6 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-3 bg-[#F6F8F7]">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#0B4F47]">
                    Order #{order.orderNumber} · Payment Attachment
                  </p>
                  <h3
                    id="attachment-preview-title"
                    className="text-sm font-extrabold text-[#182423] truncate"
                  >
                    {previewAttachment.fileName}
                  </h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={previewState.blobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-800 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Open in Tab</span>
                  </a>
                  <a
                    href={previewState.blobUrl}
                    download={previewAttachment.fileName || 'payment-attachment'}
                    className="px-3 py-1.5 rounded-xl bg-[#0B4F47] hover:bg-[#07352F] text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Attachment</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setPreviewAttachment(null)}
                    aria-label="Close attachment preview"
                    className="w-9 h-9 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-300 text-neutral-700 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4.5 h-4.5" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="flex-1 min-h-[320px] sm:min-h-[480px] bg-neutral-900/95 flex items-center justify-center p-3 sm:p-5 overflow-auto">
                {previewIsPdf ? (
                  <iframe
                    src={previewState.blobUrl}
                    title={previewAttachment.fileName}
                    className="w-full h-[70vh] rounded-xl bg-white border-0"
                  />
                ) : (
                  <img
                    src={previewState.blobUrl}
                    alt={previewAttachment.fileName}
                    className="max-w-full max-h-[75vh] object-contain object-center rounded-lg shadow-lg"
                  />
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
