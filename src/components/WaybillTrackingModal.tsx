import React, { useState, useEffect } from 'react';
import {
  X,
  RefreshCw,
  ExternalLink,
  Copy,
  Check,
  AlertTriangle,
  Truck,
  MapPin,
  Clock,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  XCircle,
  RotateCcw,
  Search,
} from 'lucide-react';
import { detectCourierFromWaybill, openCourierTracking } from '../utils/courierDetector.ts';
import { TrackingHistoryItem } from '../types/index.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useStore } from '../context/StoreContext.tsx';

interface WaybillTrackingModalProps {
  isOpen: boolean;
  waybillNumber: string;
  onClose: () => void;
}

export const WaybillTrackingModal: React.FC<WaybillTrackingModalProps> = ({
  isOpen,
  waybillNumber,
  onClose,
}) => {
  const { user, isAdmin } = useAuth();
  const { showToast } = useStore();

  const [inputWaybill, setInputWaybill] = useState(waybillNumber);
  const [activeWaybill, setActiveWaybill] = useState(waybillNumber);
  const [copied, setCopied] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [trackingData, setTrackingData] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const detection = detectCourierFromWaybill(activeWaybill);

  useEffect(() => {
    if (isOpen) {
      setInputWaybill(waybillNumber);
      setActiveWaybill(waybillNumber);
      if (waybillNumber && waybillNumber.trim()) {
        fetchTrackingInfo(waybillNumber);
      }
    } else {
      setTrackingData(null);
      setErrorMsg('');
    }
  }, [isOpen, waybillNumber]);

  const fetchTrackingInfo = async (waybillToFetch: string) => {
    if (!waybillToFetch || !waybillToFetch.trim()) return;
    const clean = waybillToFetch.trim().replace(/\s+/g, '');
    const det = detectCourierFromWaybill(clean);

    if (!det.isSupported) {
      setErrorMsg('Courier not recognized. Please check the waybill number.');
      setTrackingData(null);
      return;
    }

    setIsLoading(true);
    setErrorMsg('');

    try {
      const url = `/api/tracking/${encodeURIComponent(clean)}${
        user && !isAdmin ? `?customerId=${encodeURIComponent(user.id)}` : ''
      }`;
      const res = await fetch(url, {
        headers: {
          'x-is-admin': isAdmin ? 'true' : 'false',
        },
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to retrieve tracking information.');
        setTrackingData(null);
      } else {
        setTrackingData(data);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Network error while contacting tracking server.');
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  const handleCopy = () => {
    if (!activeWaybill) return;
    const clean = activeWaybill.trim().replace(/\s+/g, '');
    navigator.clipboard.writeText(clean);
    setCopied(true);
    showToast(`Waybill ${clean} copied to clipboard!`, 'info');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSearchNewWaybill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputWaybill.trim()) return;
    const clean = inputWaybill.trim().replace(/\s+/g, '');
    setActiveWaybill(clean);
    fetchTrackingInfo(clean);
  };

  const openOfficialWebsite = () => {
    openCourierTracking(activeWaybill, (msg) => showToast(msg, 'error'));
  };

  // Status mapping and styling
  const STATUS_DETAILS: Record<string, { label: string; bg: string; text: string; border: string; icon: React.ReactNode; rank: number }> = {
    'Order Received': {
      label: 'Order Received',
      bg: 'bg-blue-50',
      text: 'text-blue-800',
      border: 'border-blue-200',
      icon: <CheckCircle2 className="w-4 h-4 text-blue-600" />,
      rank: 1,
    },
    'Parcel Picked Up': {
      label: 'Parcel Picked Up',
      bg: 'bg-sky-50',
      text: 'text-sky-800',
      border: 'border-sky-200',
      icon: <Truck className="w-4 h-4 text-sky-600" />,
      rank: 2,
    },
    'Arrived at Sorting Facility': {
      label: 'Arrived at Sorting Facility',
      bg: 'bg-purple-50',
      text: 'text-purple-800',
      border: 'border-purple-200',
      icon: <MapPin className="w-4 h-4 text-purple-600" />,
      rank: 3,
    },
    'In Transit': {
      label: 'In Transit',
      bg: 'bg-amber-50',
      text: 'text-amber-800',
      border: 'border-amber-200',
      icon: <Truck className="w-4 h-4 text-amber-600" />,
      rank: 4,
    },
    'Out for Delivery': {
      label: 'Out for Delivery',
      bg: 'bg-orange-50',
      text: 'text-orange-800',
      border: 'border-orange-200',
      icon: <Truck className="w-4 h-4 text-orange-600" />,
      rank: 5,
    },
    'Delivered': {
      label: 'Delivered',
      bg: 'bg-emerald-50',
      text: 'text-emerald-800',
      border: 'border-emerald-300',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-600" />,
      rank: 6,
    },
    'Delivery Failed': {
      label: 'Delivery Failed',
      bg: 'bg-rose-50',
      text: 'text-rose-800',
      border: 'border-rose-300',
      icon: <XCircle className="w-4 h-4 text-rose-600" />,
      rank: 0,
    },
    'Returned to Sender': {
      label: 'Returned to Sender',
      bg: 'bg-neutral-100',
      text: 'text-rose-900',
      border: 'border-rose-300',
      icon: <RotateCcw className="w-4 h-4 text-rose-600" />,
      rank: 0,
    },
  };

  const currentStatus = trackingData?.latestTrackingStatus || 'Order Received';
  const statusMeta = STATUS_DETAILS[currentStatus] || {
    label: currentStatus,
    bg: 'bg-neutral-100',
    text: 'text-neutral-800',
    border: 'border-neutral-200',
    icon: <Clock className="w-4 h-4 text-neutral-600" />,
    rank: 2,
  };

  const progressPercentage = Math.min(100, Math.max(16, (statusMeta.rank / 6) * 100));

  // Chronological tracking history (oldest to newest)
  const sortedHistory: TrackingHistoryItem[] = trackingData?.trackingHistory
    ? [...trackingData.trackingHistory].sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      )
    : [];

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-neutral-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-200 text-neutral-900 flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Bar */}
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between bg-neutral-900 text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-700 flex items-center justify-center text-white">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Real-Time Courier Waybill Tracking</h2>
              <p className="text-[11px] text-neutral-400">
                Official automated courier detection & parcel trace
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close tracking popup"
            className="w-8 h-8 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search / Waybill Input Strip */}
        <div className="px-6 py-3.5 bg-neutral-50 border-b border-neutral-200 shrink-0">
          <form onSubmit={handleSearchNewWaybill} className="flex gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                placeholder="Enter waybill number (e.g. JT988421004 or PH260948112)..."
                value={inputWaybill}
                onChange={(e) => setInputWaybill(e.target.value)}
                className="w-full pl-8 pr-3.5 py-2 text-xs border border-neutral-300 rounded-xl font-mono uppercase bg-white focus:outline-none focus:ring-1 focus:ring-emerald-700"
              />
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-3 pointer-events-none" />
            </div>
            <button
              type="submit"
              disabled={isLoading || !inputWaybill.trim()}
              className="px-4 py-2 bg-neutral-900 text-white text-xs font-bold rounded-xl hover:bg-neutral-800 disabled:opacity-50 cursor-pointer shrink-0 transition-colors"
            >
              Track Waybill
            </button>
          </form>
        </div>

        {/* Modal Content Scrollable Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Unsupported Courier State */}
          {!detection.isSupported ? (
            <div className="p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 mx-auto flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-rose-950">
                Courier Not Recognized
              </h3>
              <p className="text-xs text-rose-800 max-w-md mx-auto leading-relaxed">
                Courier not recognized. Please check the waybill number.
              </p>
              <div className="pt-2 text-xs text-neutral-600 bg-white p-3.5 rounded-xl border border-rose-200 max-w-sm mx-auto text-left space-y-1.5 shadow-xs">
                <p className="font-bold text-neutral-800 text-[11px] uppercase tracking-wider">
                  Supported Couriers:
                </p>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-rose-700 px-1.5 py-0.5 bg-rose-50 border border-rose-200 rounded text-[11px]">
                    JT
                  </span>
                  <span>J&T Express (e.g. <code>JT988421004</code>)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-orange-700 px-1.5 py-0.5 bg-orange-50 border border-orange-200 rounded text-[11px]">
                    PH
                  </span>
                  <span>Shopee Express (SPX) (e.g. <code>PH260948112</code>)</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Courier Header Card with Official Branding */}
              <div
                className={`p-5 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
                  detection.prefix === 'JT'
                    ? 'bg-rose-50/70 border-rose-200'
                    : 'bg-orange-50/70 border-orange-200'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  {/* Courier Official Logo / Brandmark */}
                  {detection.prefix === 'JT' ? (
                    <div
                      className="w-16 h-14 rounded-2xl bg-[#E30613] text-white flex flex-col items-center justify-center shadow-md shrink-0 px-2 select-none border border-red-700"
                      title="J&T Express Philippines"
                    >
                      <span className="text-base font-black italic tracking-tight font-sans leading-none">
                        J&amp;T
                      </span>
                      <span className="text-[8px] font-bold tracking-widest uppercase mt-0.5 opacity-95">
                        EXPRESS
                      </span>
                    </div>
                  ) : (
                    <div
                      className="w-16 h-14 rounded-2xl bg-[#EE4D2D] text-white flex flex-col items-center justify-center shadow-md shrink-0 px-2 select-none border border-orange-600"
                      title="Shopee Express (SPX) Philippines"
                    >
                      <span className="text-base font-black tracking-tight font-sans leading-none">
                        SPX
                      </span>
                      <span className="text-[8px] font-bold tracking-widest uppercase mt-0.5 opacity-95">
                        EXPRESS
                      </span>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-sm font-extrabold uppercase tracking-wide ${
                          detection.prefix === 'JT' ? 'text-rose-950' : 'text-orange-950'
                        }`}
                      >
                        {detection.courier}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white border font-bold text-neutral-700 shadow-xs">
                        {detection.prefix} Prefix Auto-Detected
                      </span>
                    </div>

                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-base font-extrabold font-mono text-neutral-900 tracking-wider">
                        {activeWaybill}
                      </span>
                      <button
                        onClick={handleCopy}
                        className="p-1 hover:bg-white rounded text-neutral-500 hover:text-neutral-800 transition-colors cursor-pointer"
                        title="Copy Waybill Number"
                      >
                        {copied ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    {trackingData?.orderNumber && (
                      <p className="text-[11px] text-neutral-600 mt-0.5">
                        Linked Order: <strong>{trackingData.orderNumber}</strong>
                        {trackingData.customerName ? ` (${trackingData.customerName})` : ''}
                      </p>
                    )}
                  </div>
                </div>

                {/* Current Status Badge */}
                <div className="sm:text-right">
                  <span className="text-[10px] uppercase font-bold text-neutral-500 block">
                    Current Delivery Status
                  </span>
                  <div
                    className={`inline-flex items-center gap-1.5 mt-1 text-xs font-extrabold px-3 py-1.5 rounded-xl border ${statusMeta.bg} ${statusMeta.text} ${statusMeta.border} shadow-xs`}
                  >
                    {statusMeta.icon}
                    <span>{statusMeta.label}</span>
                  </div>
                </div>
              </div>

              {/* Delivery Progress Bar & Journey Milestones */}
              {statusMeta.rank > 0 && (
                <div className="p-4 bg-white rounded-2xl border border-neutral-200 space-y-3">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-bold text-neutral-800">Delivery Journey Progress</span>
                    <span className="text-[11px] text-neutral-500 font-mono">
                      Last update:{' '}
                      {trackingData?.lastTrackingUpdate
                        ? new Date(trackingData.lastTrackingUpdate).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Just now'}
                    </span>
                  </div>

                  <div className="w-full bg-neutral-100 rounded-full h-2.5 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 ${
                        currentStatus === 'Delivered'
                          ? 'bg-emerald-600'
                          : detection.prefix === 'JT'
                          ? 'bg-[#E30613]'
                          : 'bg-[#EE4D2D]'
                      }`}
                      style={{ width: `${progressPercentage}%` }}
                    />
                  </div>

                  <div className="flex justify-between text-[10px] font-semibold text-neutral-500 pt-1">
                    <span className={statusMeta.rank >= 1 ? 'text-neutral-900 font-bold' : ''}>
                      Received
                    </span>
                    <span className={statusMeta.rank >= 2 ? 'text-neutral-900 font-bold' : ''}>
                      Picked Up
                    </span>
                    <span className={statusMeta.rank >= 3 ? 'text-neutral-900 font-bold' : ''}>
                      Sorting Hub
                    </span>
                    <span className={statusMeta.rank >= 4 ? 'text-neutral-900 font-bold' : ''}>
                      In Transit
                    </span>
                    <span className={statusMeta.rank >= 5 ? 'text-neutral-900 font-bold' : ''}>
                      Out for Delivery
                    </span>
                    <span className={statusMeta.rank >= 6 ? 'text-emerald-700 font-bold' : ''}>
                      Delivered
                    </span>
                  </div>
                </div>
              )}

              {/* Delivery Failure or Return Alert if applicable */}
              {(currentStatus === 'Delivery Failed' || currentStatus === 'Returned to Sender') && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-900 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <h5 className="font-bold">Shipment Notice: {currentStatus}</h5>
                    <p className="mt-0.5 text-[11px] leading-relaxed">
                      Delivery attempt encountered an issue or the package was routed back. Please check the chronological tracking history below or contact customer support.
                    </p>
                  </div>
                </div>
              )}

              {/* Tracking History in Chronological Order */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-600 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-neutral-400" />
                    <span>Tracking History</span>
                  </h4>
                  <span className="text-[11px] text-neutral-400 font-mono">
                    Chronological order (oldest to newest)
                  </span>
                </div>

                {isLoading ? (
                  <div className="p-8 text-center text-xs text-neutral-500 space-y-2 bg-neutral-50 rounded-2xl border border-neutral-200">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto text-emerald-700" />
                    <p>Contacting secure courier tracking gateway...</p>
                  </div>
                ) : sortedHistory.length > 0 ? (
                  <div className="bg-white rounded-2xl border border-neutral-200 divide-y divide-neutral-100 overflow-hidden shadow-xs">
                    {sortedHistory.map((item: TrackingHistoryItem, index: number) => {
                      const isLatest = index === sortedHistory.length - 1;
                      const itemMeta = STATUS_DETAILS[item.status] || {
                        label: item.status,
                        bg: 'bg-neutral-100',
                        text: 'text-neutral-800',
                        border: 'border-neutral-200',
                        icon: null,
                      };

                      return (
                        <div
                          key={index}
                          className={`p-4 flex items-start gap-3.5 transition-colors ${
                            isLatest ? 'bg-neutral-50/80 font-medium' : 'hover:bg-neutral-50/40'
                          }`}
                        >
                          {/* Chronological Step Counter */}
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-xs font-bold ${
                              isLatest
                                ? detection.prefix === 'JT'
                                  ? 'bg-[#E30613] text-white shadow-xs'
                                  : 'bg-[#EE4D2D] text-white shadow-xs'
                                : 'bg-neutral-200 text-neutral-700'
                            }`}
                          >
                            {index + 1}
                          </div>

                          {/* Event Text */}
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`text-xs font-bold px-2 py-0.5 rounded-md border ${itemMeta.bg} ${itemMeta.text} ${itemMeta.border}`}
                                >
                                  {item.status}
                                </span>
                                {isLatest && (
                                  <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                                    Latest Update
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] font-mono text-neutral-500 whitespace-nowrap">
                                {new Date(item.timestamp).toLocaleString()}
                              </span>
                            </div>

                            {item.location && (
                              <p className="text-[11px] text-neutral-500 flex items-center gap-1 font-medium mt-1">
                                <MapPin className="w-3 h-3 text-neutral-400 shrink-0" />
                                <span>{item.location}</span>
                              </p>
                            )}

                            <p className="text-xs text-neutral-700 leading-relaxed pt-0.5">
                              {item.description}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-6 bg-neutral-50 rounded-2xl border border-neutral-200 text-center text-xs text-neutral-600 space-y-2">
                    <p className="font-semibold text-neutral-800">
                      No internal scan events recorded yet for this waybill.
                    </p>
                    <p className="text-[11px] text-neutral-500 max-w-md mx-auto">
                      This order is registered with {detection.courier}. You can click "Open Official Tracking Website" below to view the courier's live public tracker.
                    </p>
                  </div>
                )}
              </div>

              {/* Official Gateway Information */}
              <div className="p-3.5 bg-neutral-50 border border-neutral-200 rounded-2xl text-xs text-neutral-600 flex items-start gap-2.5">
                <HelpCircle className="w-4 h-4 text-neutral-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-[11px] leading-relaxed">
                  <p>
                    <strong>Official Courier Gateway:</strong> {detection.courier} portal operates Turing CAPTCHA and real-time security token authentication. You can open the official tracker directly to view external rider checkpoints or proof of delivery photos.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Controls */}
        <div className="px-6 py-4 bg-neutral-50 border-t border-neutral-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchTrackingInfo(activeWaybill)}
              disabled={isLoading || !detection.isSupported}
              className="px-3.5 py-2 bg-white border border-neutral-300 hover:bg-neutral-100 rounded-xl text-xs font-semibold text-neutral-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Tracking</span>
            </button>

            {detection.isSupported && (
              <button
                onClick={handleCopy}
                className="px-3 py-2 bg-white border border-neutral-300 hover:bg-neutral-100 rounded-xl text-xs font-semibold text-neutral-700 flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Waybill'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {detection.isSupported && (
              <button
                onClick={openOfficialWebsite}
                className={`flex-1 sm:flex-none px-4 py-2 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs ${
                  detection.prefix === 'JT'
                    ? 'bg-[#E30613] hover:bg-[#c90510]'
                    : 'bg-[#EE4D2D] hover:bg-[#d44122]'
                }`}
              >
                <span>Open Official Tracking Website</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              onClick={onClose}
              className="px-4 py-2 border border-neutral-300 rounded-xl text-xs font-semibold hover:bg-neutral-100 transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
