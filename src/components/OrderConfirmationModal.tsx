import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { CheckCircle2, Printer, Truck, AlertCircle, Smartphone } from 'lucide-react';
import { Order } from '../types/index.ts';
import { useStore } from '../context/StoreContext.tsx';
import {
  formatPaymentStatusLabel,
  getPaymentStatusBadgeClass,
  isPaymentPaid,
} from '../utils/paymentStatus.ts';
import { formatProductDisplayName, formatQuantity } from '../utils/productPricing.ts';

interface OrderConfirmationModalProps {
  order: Order | null;
  onClose: () => void;
  onTrackOrder: (order: Order) => void;
}

export const OrderConfirmationModal: React.FC<OrderConfirmationModalProps> = ({
  order,
  onClose,
  onTrackOrder,
}) => {
  const { settings } = useStore();

  useEffect(() => {
    if (order && (order.paymentMethod !== 'gcash' || isPaymentPaid(order.paymentStatus))) {
      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#065f46', '#10b981', '#34d399', '#f59e0b'],
        });
      } catch {
        // Safe fallback
      }
    }
  }, [order]);

  if (!order) return null;

  const isGcashOrder = order.paymentMethod === 'gcash';
  const gcashPaid = !isGcashOrder || isPaymentPaid(order.paymentStatus);
  const gcashRef = order.gcashReferenceNumber || order.paymentTransactionId;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        className="w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden my-8 p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-200 text-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-center space-y-2">
          <div
            className={`w-16 h-16 rounded-full mx-auto flex items-center justify-center mb-4 ${
              gcashPaid ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
            }`}
          >
            {gcashPaid ? <CheckCircle2 className="w-9 h-9" /> : <Smartphone className="w-9 h-9" />}
          </div>

          <span
            className={`text-xs uppercase tracking-widest font-bold ${
              gcashPaid ? 'text-emerald-800' : 'text-blue-800'
            }`}
          >
            {gcashPaid ? 'Order Successfully Placed' : 'Order Saved — Payment Confirmation Needed'}
          </span>
          <h2 className="text-2xl font-extrabold text-neutral-900">
            {gcashPaid ? 'Thank You for Your Order!' : 'Complete or Verify Your GCash Payment'}
          </h2>
          <p className="text-xs text-neutral-600 max-w-md mx-auto">
            {gcashPaid ? (
              <>
                Your order has been recorded in our online database and confirmation details have been sent to <strong>{order.customerEmail}</strong>.
              </>
            ) : (
              <>
                Your order <strong>#{order.orderNumber}</strong> is saved. Please complete or verify your GCash payment from Order History to confirm your order.
              </>
            )}
          </p>
        </div>

        {/* Order Details Card */}
        <div className="mt-6 p-4 bg-neutral-50 rounded-2xl border border-neutral-200 space-y-3 text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-neutral-200">
            <div>
              <span className="text-[10px] uppercase text-neutral-500 font-semibold">Order Number</span>
              <p className="font-mono font-bold text-sm text-neutral-950">{order.orderNumber}</p>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase text-neutral-500 font-semibold">Order Status</span>
              <p className="font-semibold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded text-[11px]">
                {order.orderStatus}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-neutral-600">
            <div>
              <p className="font-medium text-neutral-800">Delivery Address:</p>
              <p>{order.deliveryAddress}, {order.city}, {order.province} {order.postalCode}</p>
            </div>
            <div className="space-y-1">
              <p className="font-medium text-neutral-800">Payment Details:</p>
              <p>
                Method:{' '}
                <strong className="text-neutral-900">
                  {order.paymentMethod === 'gcash'
                    ? 'GCash'
                    : order.paymentMethod.replace('_', ' ').toUpperCase()}
                </strong>
              </p>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span>Status:</span>
                <span
                  className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${getPaymentStatusBadgeClass(
                    order.paymentStatus
                  )}`}
                >
                  {formatPaymentStatusLabel(order.paymentStatus)}
                </span>
              </div>
              {order.paymentMerchantAccount && (
                <p className="text-[11px] text-neutral-600">
                  Merchant: <span className="font-medium text-neutral-800">{order.paymentMerchantAccount}</span>
                </p>
              )}
              {gcashRef && (
                <p className="text-[11px] text-neutral-600">
                  GCash Ref: <span className="font-mono font-semibold text-neutral-900">{gcashRef}</span>
                </p>
              )}
              {order.paymentPaidAt && (
                <p className="text-[11px] text-neutral-600">
                  Paid At: <span className="font-medium text-neutral-800">{new Date(order.paymentPaidAt).toLocaleString()}</span>
                </p>
              )}
            </div>
          </div>

          {!gcashPaid && (
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
              <span>
                This order will only be marked as <strong>Paid</strong> once verified directly by our GCash payment provider. Open Order History below to pay, retry, or refresh status.
              </span>
            </div>
          )}

          {/* Items snippet */}
          <div className="pt-2 border-t border-neutral-200 space-y-1.5">
            <p className="font-semibold text-neutral-800">Purchased Items:</p>
            {order.items.map((it, idx) => (
              <div key={idx} className="flex justify-between text-neutral-600">
                <span className="truncate pr-2">
                  {formatProductDisplayName(it.productName, it.packageQuantity, it.packageUnit)} — {formatQuantity(it.quantity, it.unit)}
                </span>
                <span className="font-mono font-medium text-neutral-900 shrink-0">
                  {settings.currency}{it.total.toLocaleString()}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-neutral-200 flex justify-between font-bold text-neutral-950 text-sm">
            <span>{gcashPaid ? 'Total Paid:' : 'Total Amount Due:'}</span>
            <span className="font-mono">{settings.currency}{order.totalAmount.toLocaleString()}</span>
          </div>
        </div>

        {/* Buttons */}
        <div className="mt-6 flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => {
              onClose();
              onTrackOrder(order);
            }}
            className="flex-1 py-3 px-4 bg-emerald-900 text-white font-bold text-xs rounded-xl hover:bg-emerald-950 transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm"
          >
            <Truck className="w-4 h-4 text-emerald-400" />
            <span>{gcashPaid ? 'Track Order & View History' : 'Complete / Check GCash Payment'}</span>
          </button>

          <button
            onClick={handlePrint}
            className="py-3 px-4 border border-neutral-300 text-neutral-700 font-semibold text-xs rounded-xl hover:bg-neutral-100 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print Receipt</span>
          </button>

          <button
            onClick={onClose}
            className="py-3 px-4 bg-neutral-100 text-neutral-800 font-semibold text-xs rounded-xl hover:bg-neutral-200 transition-colors flex items-center justify-center cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
