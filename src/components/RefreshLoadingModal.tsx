import React from 'react';
import { Loader2, RefreshCw, AlertCircle, Database, X } from 'lucide-react';

interface RefreshLoadingModalProps {
  isOpen: boolean;
  message?: string;
  subMessage?: string;
  error?: string | null;
  onRetry?: () => void;
  onCancel?: () => void;
  onDismiss?: () => void;
}

export const RefreshLoadingModal: React.FC<RefreshLoadingModalProps> = ({
  isOpen,
  message = 'Refreshing your account and order information...',
  subMessage = 'Fetching the latest records directly from Firebase Firestore...',
  error = null,
  onRetry,
  onCancel,
  onDismiss,
}) => {
  if (!isOpen) return null;

  const handleClose = onDismiss || onCancel;

  return (
    <div
      className="fixed inset-0 z-[60] bg-neutral-950/70 backdrop-blur-xs flex items-center justify-center p-4 select-none animate-in fade-in duration-150"
      aria-modal="true"
      role="dialog"
    >
      <div
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden text-neutral-900 p-6 sm:p-7 relative animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Badge + Close Button */}
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
            <Database className="w-3.5 h-3.5 text-emerald-700" />
            <span>Firebase Firestore Sync</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] text-neutral-400 font-mono">Live Database</span>
            {handleClose && (
              <button
                type="button"
                onClick={handleClose}
                aria-label="Cancel and return to page"
                className="w-7 h-7 rounded-lg border border-neutral-200 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {error ? (
          /* Error State */
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-rose-900">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-bold">Database Refresh Notice</p>
                <p className="text-rose-700 leading-relaxed">{error}</p>
              </div>
            </div>

            <p className="text-xs text-neutral-600">
              We encountered an issue communicating with Firebase. You can retry refreshing your records or continue with current cached data.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-neutral-300 text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer"
                >
                  Continue Anyway
                </button>
              )}
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Refresh</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Refreshing / Loading State */
          <div className="py-2 flex flex-col items-center text-center space-y-4">
            <div className="relative flex items-center justify-center">
              <div className="w-16 h-16 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-800">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-800" />
              </div>
              <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                <RefreshCw className="w-3 h-3 animate-spin" />
              </div>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-sm font-bold text-neutral-900 leading-snug">
                {message}
              </h3>
              <p className="text-xs text-neutral-500 max-w-xs mx-auto">
                {subMessage}
              </p>
            </div>

            {/* Progress Bar Animation */}
            <div className="w-full bg-neutral-100 h-1.5 rounded-full overflow-hidden mt-1">
              <div className="bg-emerald-700 h-full rounded-full animate-pulse w-3/4"></div>
            </div>

            <p className="text-[11px] text-neutral-400">
              Please wait a moment while your updated data is prepared...
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
