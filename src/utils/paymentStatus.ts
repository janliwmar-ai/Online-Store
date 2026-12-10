import { PaymentStatus } from '../types/index.ts';

export function isPaymentPaid(status?: PaymentStatus | string | null): boolean {
  const s = (status || '').toLowerCase().trim();
  return s === 'paid' || s === 'verified';
}

export function isPaymentPendingOrProcessing(status?: PaymentStatus | string | null): boolean {
  const s = (status || '').toLowerCase().trim();
  return s === 'pending' || s === 'pending_payment' || s === 'processing_payment';
}

export function formatPaymentStatusLabel(status?: PaymentStatus | string | null): string {
  const s = (status || '').toLowerCase().trim();
  switch (s) {
    case 'paid':
    case 'verified':
      return 'Paid';
    case 'processing_payment':
      return 'Processing Payment';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    case 'pending':
    case 'pending_payment':
    default:
      return 'Pending Payment';
  }
}

export function getPaymentStatusBadgeClass(status?: PaymentStatus | string | null): string {
  const s = (status || '').toLowerCase().trim();
  if (s === 'paid' || s === 'verified') {
    return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  }
  if (s === 'processing_payment') {
    return 'bg-blue-100 text-blue-800 border-blue-200';
  }
  if (s === 'failed' || s === 'cancelled') {
    return 'bg-rose-100 text-rose-800 border-rose-200';
  }
  return 'bg-amber-100 text-amber-800 border-amber-200';
}
