import React, { useEffect, useState } from 'react';
import { Download, CheckCircle2, XCircle, Clock, Printer, AlertTriangle } from 'lucide-react';
import { generateQrDataUrl, downloadTicketPdf } from '../Services/ticketPdf.ts';
import { useApp } from '../Context/AppContext.tsx';
import { getRefundStatusDisplay, refundBadgeClasses } from '../Services/bookingStatus.ts';
import type { BookingItem } from '../Services/types.ts';

interface TicketCardProps {
  booking: BookingItem;
  onCancelRequested?: (booking: BookingItem) => void;
}

export const TicketCard: React.FC<TicketCardProps> = ({ booking, onCancelRequested }) => {
  const { settings, t } = useApp();
  const [qrUrl, setQrUrl] = useState<string>('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    generateQrDataUrl(booking)
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [booking]);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadTicketPdf(booking, settings.companyName);
    } finally {
      setDownloading(false);
    }
  };

  const snap = booking.tripSnapshot;
  const isCancelled = booking.bookingStatus === 'cancelled';
  const isPendingQr = booking.bookingStatus === 'payment_pending';
  const needsMoreInfo = booking.qrVerificationStatus === 'more_info_requested';
  const refundDisplay = getRefundStatusDisplay(booking);
  const showRefundStatus =
    isCancelled || booking.refundAmount > 0 || booking.paymentStatus === 'refund_pending' || booking.paymentStatus === 'refunded';
  const holdExpiresLabel =
    booking.qrHoldExpiresAt && Number.isFinite(Date.parse(booking.qrHoldExpiresAt))
      ? new Date(booking.qrHoldExpiresAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
      : '';

  return (
    <div className="jt-ticket-card overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="jt-ticket-head flex flex-wrap items-center justify-between gap-2.5 px-4 py-3.5 text-white sm:px-5">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wide text-blue-200">{settings.companyName}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-sm font-bold tabular-nums sm:text-base">
            <span>{booking.bookingCode}</span>
            <span aria-hidden="true">·</span>
            <span className="text-xs font-normal uppercase text-slate-300">{booking.channel}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold sm:text-sm">
          {isCancelled ? (
            <span className="inline-flex items-center gap-1.5 text-red-300">
              <XCircle className="h-4 w-4" />
              Cancelled
            </span>
          ) : needsMoreInfo ? (
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <AlertTriangle className="h-4 w-4" />
              UTR Verification Needs Info
            </span>
          ) : isPendingQr ? (
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <Clock className="h-4 w-4" />
              Pending QR Verification
            </span>
          ) : booking.paymentStatus === 'paid' ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Confirmed &amp; Paid
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <Clock className="h-4 w-4" />
              Confirmed · Pay at Boarding
            </span>
          )}
        </div>
      </div>

      {isPendingQr && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium leading-relaxed text-amber-950 sm:px-5">
          {needsMoreInfo
            ? `Admin requested updated payment details for UTR ${booking.utrReference || '-'}. Booking confirmation is still pending admin verification.`
            : `Booking confirmation is pending admin verification for UTR ${booking.utrReference || '-'}.`}
          {holdExpiresLabel ? ` Seats are held until ${holdExpiresLabel}.` : ' Seats are held for 10 minutes from submission.'}
          {!needsMoreInfo
            ? ' The booking is not confirmed or marked paid until an authorized admin approves the UTR; if the hold expires first, it is cancelled and seats are released.'
            : ''}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 p-3.5 sm:gap-5 sm:p-4 md:grid-cols-[1fr_170px]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2.5 border-b border-slate-100 pb-2.5">
            <div className="min-w-0">
              <div className="font-display text-base font-extrabold text-[#041D42] sm:text-lg break-words">
                {snap.originCity} <span className="text-[#0756C9]">→</span> {snap.destinationCity}
              </div>
              <div className="mt-0.5 text-xs text-slate-600 sm:text-sm break-words">
                {snap.busName} · <span className="font-mono">{snap.registrationNumber}</span> · {snap.busType}
              </div>
            </div>
            <div className="min-w-0 text-left sm:text-right">
              <div className="font-mono text-xl font-extrabold text-[#0756C9] tabular-nums">
                ₹{booking.totalFare.toLocaleString('en-IN')}
              </div>
              <div className="text-xs uppercase text-slate-500">
                {booking.paymentMethod.replace(/_/g, ' ')} · {booking.paymentStatus.replace(/_/g, ' ')}
              </div>
              {booking.utrReference && (
                <div className="font-mono text-xs text-slate-600 break-all">UTR: {booking.utrReference}</div>
              )}
              {booking.discountAmount && booking.discountAmount > 0 ? (
                <div className="font-mono text-xs text-emerald-700">
                  Coupon {booking.couponCode || ''} (-₹{booking.discountAmount.toLocaleString('en-IN')})
                </div>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div className="min-w-0">
              <div className="text-xs text-slate-500">Passenger</div>
              <div className="font-semibold text-slate-900 break-words">{booking.passengerName}</div>
              <div className="font-mono text-xs text-slate-600 break-all">{booking.passengerPhone}</div>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-slate-500">Journey Date &amp; Time</div>
              <div className="font-mono font-semibold text-slate-900 tabular-nums">{snap.journeyDate}</div>
              <div className="font-mono text-xs text-slate-600 tabular-nums">Dep: {snap.departureTime}</div>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-slate-500">Seat Numbers</div>
              <div className="font-mono text-base font-bold text-blue-800 tabular-nums break-words">
                {booking.seatNumbers.join(', ')}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-slate-500">{t('boardingPoints', 'Boarding Point')}</div>
              <div className="font-medium text-slate-900 break-words">{booking.boardingPoint}</div>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-slate-500">{t('droppingPoints', 'Dropping Point')}</div>
              <div className="font-medium text-slate-900 break-words">{booking.droppingPoint}</div>
            </div>
            {showRefundStatus && (
              <div className="col-span-2 min-w-0 sm:col-span-3">
                <div className="text-xs text-slate-500">Refund Status</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${refundBadgeClasses(refundDisplay.tone)}`}
                  >
                    {refundDisplay.label}
                  </span>
                  {booking.refundAmount > 0 && (
                    <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      ₹{booking.refundAmount.toLocaleString('en-IN')}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-600">{refundDisplay.description}</p>
                {booking.cancellationReference && (
                  <p className="mt-1 font-mono text-[11px] text-slate-500">
                    Cancellation Ref: {booking.cancellationReference}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col items-center justify-between gap-2.5 border-t border-slate-100 pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
          {qrUrl ? (
            <img
              src={qrUrl}
              alt={`QR Code for booking ${booking.bookingCode}`}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-28 w-28 rounded-lg border border-slate-200 bg-white p-1"
            />
          ) : (
            <div className="flex h-28 w-28 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-400">
              QR Ready
            </div>
          )}
          <div className="flex w-full flex-col gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="jt-btn jt-btn-yellow jt-btn-sm w-full whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              {downloading ? 'Preparing...' : t('downloadPdfTicket', 'Download PDF')}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="jt-btn jt-btn-outline jt-btn-sm w-full whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Ticket
            </button>
            {!isCancelled && onCancelRequested && (
              <button
                type="button"
                onClick={() => onCancelRequested(booking)}
                className="min-h-[38px] w-full rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 whitespace-nowrap"
              >
                {t('requestCancel', 'Cancel Ticket')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
