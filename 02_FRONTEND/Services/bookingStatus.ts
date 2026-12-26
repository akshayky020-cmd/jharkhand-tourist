import type { BookingItem, RefundStatus } from './types.ts';

export interface RefundStatusDisplay {
  status: RefundStatus;
  label: string;
  description: string;
  tone: 'slate' | 'amber' | 'blue' | 'emerald' | 'red';
}

export function resolveRefundStatus(booking: BookingItem): RefundStatus {
  if (booking.refundStatus) return booking.refundStatus;
  if (booking.paymentStatus === 'refunded') return 'processed';
  if (booking.bookingStatus === 'cancelled' && booking.refundAmount > 0) return 'pending';
  if (booking.bookingStatus === 'cancelled') return 'not_applicable';
  if (booking.paymentStatus === 'refund_pending') return 'pending';
  return 'not_applicable';
}

export function getRefundStatusDisplay(booking: BookingItem): RefundStatusDisplay {
  const status = resolveRefundStatus(booking);
  switch (status) {
    case 'pending':
      return {
        status,
        label: 'Refund Pending',
        description:
          'Your cancellation is recorded. The refund has not yet been confirmed as processed by the payment provider or finance team.',
        tone: 'amber',
      };
    case 'processing':
      return {
        status,
        label: 'Refund Processing',
        description:
          'The refund has been accepted for processing. It is not complete until the payment provider confirms settlement to your original payment method.',
        tone: 'blue',
      };
    case 'processed':
      return {
        status,
        label: 'Refund Processed',
        description:
          'The payment provider has confirmed the refund as processed. Your bank or payment method may take additional time to post the credit.',
        tone: 'emerald',
      };
    case 'failed':
      return {
        status,
        label: 'Refund Failed',
        description:
          'The refund could not be completed automatically. Our support team will need to review and retry the refund manually.',
        tone: 'red',
      };
    default:
      return {
        status: 'not_applicable',
        label: 'Refund Not Applicable',
        description:
          'No refundable online payment was confirmed for this booking, or the booking has not been cancelled.',
        tone: 'slate',
      };
  }
}

export function refundToneClasses(tone: RefundStatusDisplay['tone']): string {
  switch (tone) {
    case 'amber':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'blue':
      return 'border-blue-200 bg-blue-50 text-blue-900';
    case 'emerald':
      return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    case 'red':
      return 'border-red-200 bg-red-50 text-red-900';
    default:
      return 'border-slate-200 bg-slate-50 text-slate-700';
  }
}

export function refundBadgeClasses(tone: RefundStatusDisplay['tone']): string {
  switch (tone) {
    case 'amber':
      return 'bg-amber-100 text-amber-900';
    case 'blue':
      return 'bg-blue-100 text-blue-900';
    case 'emerald':
      return 'bg-emerald-100 text-emerald-900';
    case 'red':
      return 'bg-red-100 text-red-900';
    default:
      return 'bg-slate-100 text-slate-700';
  }
}
