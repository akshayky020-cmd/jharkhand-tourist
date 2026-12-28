import React, { useEffect, useState, useCallback } from 'react';
import { Ticket, Bell, User, MessageSquare, AlertCircle, CheckCircle2, Star, Upload, RefreshCw } from 'lucide-react';
import { apiFetch, getAuthToken } from '../Services/api.ts';
import { useApp } from '../Context/AppContext.tsx';
import { TicketCard } from './TicketCard.tsx';
import { getRefundStatusDisplay, refundBadgeClasses } from '../Services/bookingStatus.ts';
import type { BookingItem, NotificationItem } from '../Services/types.ts';

interface CancellationPreview {
  bookingId: number;
  bookingCode: string;
  passengerName: string;
  seatNumbers: string[];
  paymentStatus: string;
  refundStatus?: BookingItem['refundStatus'];
  eligible: boolean;
  ineligibleReason: string;
  totalFare: number;
  cancellationCharge: number;
  estimatedRefund: number;
  refundEligible: boolean;
  journeyDate: string;
}

type CancelOutcome =
  | {
      kind: 'success';
      booking: BookingItem;
      reference: string;
      message: string;
    }
  | {
      kind: 'failure';
      booking: BookingItem;
      message: string;
    };

interface CustomerAccountViewProps {
  onOpenSupport: () => void;
}

const QrResubmitInline: React.FC<{ booking: BookingItem; onSubmitted: () => void }> = ({
  booking,
  onSubmitted,
}) => {
  const [utr, setUtr] = useState(booking.utrReference || '');
  const [proofUrl, setProofUrl] = useState(booking.paymentScreenshotUrl || '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Read error'));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch<{ url: string }>('/api/uploads/payment-proof', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, dataUrl }),
      });
      setProofUrl(res.url);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Upload failed');
    } finally {
      setSaving(false);
    }
  };

  const handleResubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setSaving(true);
    try {
      await apiFetch(`/api/bookings/${booking.id}/qr-resubmit`, {
        method: 'POST',
        body: JSON.stringify({ utrReference: utr, screenshotUrl: proofUrl }),
      });
      onSubmitted();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not update UTR');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleResubmit} className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2.5">
      <div className="text-xs font-bold text-amber-900">
        Admin Requested Additional Verification Info — Update UTR or Optional Payment Screenshot
      </div>
      {err && <div className="text-xs font-medium text-red-700">{err}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          required
          value={utr}
          onChange={(e) => setUtr(e.target.value)}
          placeholder="Updated UTR / Transaction Reference ID"
          className="min-h-[40px] w-full min-w-0 sm:w-auto sm:flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-mono text-xs"
        />
        <label className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
          <Upload className="h-3.5 w-3.5" />
          {proofUrl ? 'Proof Attached ✓' : 'Upload Proof (optional)'}
          <input type="file" accept="image/*" onChange={handleFile} className="hidden" />
        </label>
        <button
          type="submit"
          disabled={saving}
          className="min-h-[40px] rounded-lg bg-amber-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50"
        >
          {saving ? 'Sending...' : 'Re-submit UTR'}
        </button>
      </div>
    </form>
  );
};

export const CustomerAccountView: React.FC<CustomerAccountViewProps> = ({ onOpenSupport }) => {
  const { user, settings, openAuthModal, languages, currentLang, setLanguage, setSessionUser, t } = useApp();
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'upcoming' | 'past' | 'notifications' | 'profile'>('upcoming');
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileEmail, setProfileEmail] = useState(user?.email || '');
  const [profilePhone, setProfilePhone] = useState(user?.phone || '');
  const [profileMsg, setProfileMsg] = useState('');
  const [cancelTarget, setCancelTarget] = useState<BookingItem | null>(null);
  const [cancelPreview, setCancelPreview] = useState<CancellationPreview | null>(null);
  const [cancelPreviewLoading, setCancelPreviewLoading] = useState(false);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [cancelOutcome, setCancelOutcome] = useState<CancelOutcome | null>(null);
  const [reviewTarget, setReviewTarget] = useState<BookingItem | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewFeedback, setReviewFeedback] = useState('');
  const [profileError, setProfileError] = useState('');
  const [loadError, setLoadError] = useState('');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError('');
    try {
      const [bkRes, notifRes] = await Promise.all([
        apiFetch<{ bookings: BookingItem[] }>('/api/bookings/mine'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/notifications/mine'),
      ]);
      setBookings(bkRes.bookings);
      setNotifications(notifRes.notifications);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load your bookings right now.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      setProfileName(user.name);
      setProfileEmail(user.email);
      setProfilePhone(user.phone);
      loadData();
    }
  }, [user, loadData]);

  if (!user) {
    return (
      <div className="jt-card mx-auto max-w-2xl p-6 text-center sm:p-8">
        <span className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full bg-[#eaf2ff] text-[#0756C9] shadow-[inset_0_0_0_6px_rgba(7,86,201,0.08)]">
          <Ticket className="h-7 w-7" />
        </span>
        <h2 className="mt-4 font-display text-xl font-extrabold text-[#041D42]">{t('myBookingsTitle', 'My Journeys & Tickets')}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
          Sign in to view upcoming journeys, download PDF tickets, or check refund status.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal(() => loadData())}
          className="jt-btn jt-btn-yellow mt-6"
        >
          {t('signIn', 'Sign In to View Bookings')}
        </button>
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const upcoming = bookings.filter(
    (b) => b.bookingStatus !== 'cancelled' && (b.tripSnapshot.journeyDate || today) >= today
  );
  const past = bookings.filter(
    (b) => b.bookingStatus === 'cancelled' || (b.tripSnapshot.journeyDate || '') < today
  );

  const openCancelDialog = async (booking: BookingItem) => {
    setCancelTarget(booking);
    setCancelPreview(null);
    setCancelError('');
    setCancelReason('');
    setCancelPreviewLoading(true);
    try {
      const preview = await apiFetch<CancellationPreview>(`/api/bookings/${booking.id}/cancellation-preview`);
      setCancelPreview(preview);
    } catch (err) {
      setCancelError(
        err instanceof Error
          ? err.message
          : 'Unable to load cancellation charges and refund estimate. Please retry or contact support.'
      );
    } finally {
      setCancelPreviewLoading(false);
    }
  };

  const closeCancelDialog = () => {
    if (cancelSubmitting) return;
    setCancelTarget(null);
    setCancelPreview(null);
    setCancelReason('');
    setCancelError('');
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget || cancelSubmitting) return;
    if (cancelPreview && !cancelPreview.eligible) {
      setCancelError(cancelPreview.ineligibleReason || 'This booking is not eligible for online cancellation.');
      return;
    }
    setCancelError('');
    setCancelSubmitting(true);
    try {
      const res = await apiFetch<{
        booking: BookingItem;
        refundGatewayStatus?: string;
        cancellationReference?: string;
      }>(`/api/bookings/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason.trim() || 'Passenger requested cancellation' }),
      });
      const reference =
        res.cancellationReference ||
        res.booking.cancellationReference ||
        `CXL-${cancelTarget.bookingCode}`;
      const wasRefundEligible = res.booking.refundAmount > 0;
      const message = wasRefundEligible
        ? `Cancellation recorded. Estimated refund: ₹${res.booking.refundAmount.toLocaleString('en-IN')}. The refund status below reflects the latest confirmed state and is not marked complete until verified.`
        : `Cancellation recorded for ${res.booking.bookingCode}. No refund is applicable under the current booking/payment status.`;
      setCancelTarget(null);
      setCancelPreview(null);
      setCancelReason('');
      setCancelOutcome({ kind: 'success', booking: res.booking, reference, message });
      await loadData();
    } catch (err) {
      const failureMessage = err instanceof Error ? err.message : 'Unable to cancel booking right now.';
      setCancelTarget(null);
      setCancelPreview(null);
      setCancelOutcome({ kind: 'failure', booking: cancelTarget, message: failureMessage });
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setReviewFeedback('');
    try {
      await apiFetch(`/api/bookings/${reviewTarget.id}/review`, {
        method: 'POST',
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
      });
      setReviewTarget(null);
      setReviewComment('');
      setReviewRating(5);
      setReviewFeedback('Thank you! Your coach rating has been saved.');
    } catch (err) {
      setReviewFeedback(err instanceof Error ? err.message : 'Unable to save review');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg('');
    setProfileError('');
    try {
      const res = await apiFetch<{ user: typeof user }>('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name: profileName,
          email: profileEmail,
          phone: profilePhone,
          preferredLang: currentLang,
        }),
      });
      if (res.user) {
        setSessionUser(getAuthToken(), res.user);
        setProfileMsg('Profile details saved.');
      }
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save profile details');
    }
  };

  return (
    <div className="jt-account-view">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('myBookingsTitle', 'My Journeys & Tickets')}</h2>
          <p className="mt-1 text-sm text-slate-600">
            Signed in as <strong className="text-slate-900">{user.name}</strong> · {user.phone}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSupport}
          className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          <MessageSquare className="h-4 w-4 text-blue-700" />
          Contact Support
        </button>
      </div>

      {/* Tabs (horizontally scrollable on narrow mobile viewports) */}
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-[#e9f0fa] p-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('upcoming')}
          className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap ${
            activeTab === 'upcoming' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Ticket className="h-4 w-4" />
          {t('upcomingJourneys', 'Upcoming Journeys')} ({upcoming.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('past')}
          className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap ${
            activeTab === 'past' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t('pastBookings', 'Previous & Cancelled')} ({past.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('notifications')}
          className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap ${
            activeTab === 'notifications' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Bell className="h-4 w-4" />
          Alerts ({notifications.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap ${
            activeTab === 'profile' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <User className="h-4 w-4" />
          Personal Details
        </button>
      </div>

      {loading && <div className="py-8 text-center text-sm text-slate-500">Loading your records...</div>}

      {loadError && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
          role="alert"
        >
          <span className="flex min-w-0 items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </span>
          <button
            type="button"
            onClick={() => { void loadData(); }}
            disabled={loading}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-800 hover:bg-red-100 disabled:cursor-wait disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Retrying...' : 'Retry'}
          </button>
        </div>
      )}

      {reviewFeedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {reviewFeedback}
        </div>
      )}

      {!loading && activeTab === 'upcoming' && (
        <div className="space-y-4">
          {upcoming.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 text-center text-sm text-slate-600">
              You have no upcoming journeys yet. Search for a route above to reserve your seat.
            </div>
          ) : (
            upcoming.map((b) => (
              <div key={b.id} className="space-y-2">
                <TicketCard booking={b} onCancelRequested={(bk) => void openCancelDialog(bk)} />
                {b.qrVerificationStatus === 'more_info_requested' && (
                  <QrResubmitInline booking={b} onSubmitted={loadData} />
                )}
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setReviewTarget(b);
                      setReviewRating(5);
                      setReviewComment('');
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Star className="h-3.5 w-3.5 text-amber-500" />
                    Rate Coach
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {!loading && activeTab === 'past' && (
        <div className="space-y-4">
          {past.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 text-center text-sm text-slate-600">
              No previous or cancelled bookings found.
            </div>
          ) : (
            past.map((b) => (
              <div key={b.id} className="space-y-2">
                <TicketCard booking={b} />
                {b.bookingStatus !== 'cancelled' && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setReviewTarget(b);
                        setReviewRating(5);
                        setReviewComment('');
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Star className="h-3.5 w-3.5 text-amber-500" />
                      Rate Coach
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {!loading && activeTab === 'notifications' && (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {notifications.length === 0 ? (
            <div className="p-5 sm:p-6 text-center text-sm text-slate-600">No schedule alerts or notifications yet.</div>
          ) : (
            notifications.map((n) => (
              <div key={n.id} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{n.title}</span>
                  <span className="font-mono text-xs text-slate-500">{n.createdAt.slice(0, 10)}</span>
                </div>
                <p className="mt-1 text-sm text-slate-600">{n.message}</p>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'profile' && (
        <div className="max-w-lg space-y-3.5">
          <form onSubmit={handleSaveProfile} className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <div>
              <label className="block text-sm font-medium text-slate-700">Full Name</label>
              <input
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Mobile Number</label>
              <input
                type="tel"
                required
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Email Address</label>
              <input
                type="email"
                value={profileEmail}
                onChange={(e) => setProfileEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Preferred Language</label>
              <select
                value={currentLang}
                onChange={(e) => setLanguage(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
              >
                {languages.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeName} ({l.name})
                  </option>
                ))}
              </select>
            </div>
            {profileMsg && <div className="text-sm font-medium text-emerald-700">{profileMsg}</div>}
            {profileError && <div className="text-sm font-medium text-red-700">{profileError}</div>}
            <button
              type="submit"
              className="rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-900"
            >
              Save Personal Details
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs text-slate-600">
            <div className="font-bold text-slate-900 text-sm">Privacy &amp; Data Rights (DPDP Act, 2023)</div>
            <p className="leading-relaxed">
              You can update your profile details above at any time. To request a personal data access summary,
              consent withdrawal, or lawful account erasure (subject to statutory tax &amp; manifest retention rules),
              contact our Grievance Officer at <strong>{settings.grievanceOfficerEmail || settings.supportEmail}</strong> or log a tracked request.
            </p>
            <button
              type="button"
              onClick={onOpenSupport}
              className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              Request Data Access / Erasure via Support
            </button>
          </div>
        </div>
      )}

      {/* Cancellation Confirmation Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-booking-title"
        >
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 shadow-xl sm:rounded-xl sm:p-5">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-red-600" />
              <div>
                <h3 id="cancel-booking-title" className="text-lg font-bold text-slate-900">
                  Are you sure you want to cancel this booking?
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Cancelling releases all seats under this booking. Partial seat cancellation is not supported.
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Booking ID</div>
                <div className="mt-0.5 font-mono font-bold text-slate-900">{cancelTarget.bookingCode}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Passenger name</div>
                <div className="mt-0.5 font-semibold text-slate-900 break-words">{cancelTarget.passengerName}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Travel date</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-900">{cancelTarget.tripSnapshot.journeyDate}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Seat numbers</div>
                <div className="mt-0.5 font-mono font-semibold text-blue-800 break-words">
                  {cancelTarget.seatNumbers.join(', ')}
                </div>
              </div>
              {cancelPreviewLoading ? (
                <div className="col-span-2 text-xs text-slate-600">Calculating cancellation charges and refund estimate...</div>
              ) : cancelPreview ? (
                <>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Cancellation charge</div>
                    <div className="mt-0.5 font-mono font-bold text-slate-900">
                      ₹{cancelPreview.cancellationCharge.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Estimated refund</div>
                    <div className="mt-0.5 font-mono font-bold text-emerald-800">
                      ₹{cancelPreview.estimatedRefund.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Refund eligibility</div>
                    <div className="mt-0.5 text-xs font-semibold text-slate-800">
                      {cancelPreview.refundEligible
                        ? 'Refund eligible — paid online booking (90% of net fare paid under current policy).'
                        : cancelPreview.eligible
                        ? 'Refund not applicable — no confirmed online payment was collected for this booking.'
                        : cancelPreview.ineligibleReason}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
            <p className="mt-2 text-xs text-slate-600">
              A refund is shown as pending or processing until it is confirmed by the payment provider or finance team. No fixed settlement time is promised unless stated in the Refund Policy.
            </p>
            {cancelError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">
                {cancelError}
              </div>
            )}
            <div className="mt-4">
              <label htmlFor="cancel-reason" className="block text-xs font-semibold text-slate-700">
                Reason for cancellation (optional)
              </label>
              <input
                id="cancel-reason"
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                disabled={cancelSubmitting}
                placeholder="Change of travel plans"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm disabled:bg-slate-100"
              />
            </div>
            <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={closeCancelDialog}
                disabled={cancelSubmitting}
                className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Keep My Booking
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCancel()}
                disabled={
                  cancelSubmitting ||
                  cancelPreviewLoading ||
                  !cancelPreview ||
                  !cancelPreview.eligible
                }
                className="min-h-[44px] rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {cancelSubmitting ? 'Cancelling Booking...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancellation Outcome Modal */}
      {cancelOutcome && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/65 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-outcome-title"
        >
          <div className="w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-xl">
            {cancelOutcome.kind === 'success' ? (
              <>
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-600" />
                  <div>
                    <h3 id="cancel-outcome-title" className="text-lg font-bold text-slate-900">
                      Booking Cancelled Successfully
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">{cancelOutcome.message}</p>
                  </div>
                </div>
                {(() => {
                  const refundDisplay = getRefundStatusDisplay(cancelOutcome.booking);
                  return (
                    <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cancellation reference</span>
                        <span className="font-mono font-bold text-slate-900">{cancelOutcome.reference}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Booking ID</span>
                        <span className="font-mono font-semibold text-slate-900">{cancelOutcome.booking.bookingCode}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Refund status</span>
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${refundBadgeClasses(refundDisplay.tone)}`}>
                          {refundDisplay.label}
                        </span>
                      </div>
                      {cancelOutcome.booking.refundAmount > 0 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Refund amount</span>
                          <span className="font-mono font-bold text-slate-900">
                            ₹{cancelOutcome.booking.refundAmount.toLocaleString('en-IN')}
                          </span>
                        </div>
                      )}
                      <p className="pt-1 text-xs text-slate-600">{refundDisplay.description}</p>
                    </div>
                  );
                })()}
              </>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-7 w-7 shrink-0 text-red-600" />
                  <div>
                    <h3 id="cancel-outcome-title" className="text-lg font-bold text-slate-900">
                      Cancellation Failed
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">{cancelOutcome.message}</p>
                    <p className="mt-1 font-mono text-xs text-slate-500">
                      Booking ID: {cancelOutcome.booking.bookingCode}
                    </p>
                  </div>
                </div>
              </>
            )}
            <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              {cancelOutcome.kind === 'failure' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setCancelOutcome(null);
                      onOpenSupport();
                    }}
                    className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Contact Support
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const failedBooking = cancelOutcome.booking;
                      setCancelOutcome(null);
                      void openCancelDialog(failedBooking);
                    }}
                    className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Try Again
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setCancelOutcome(null)}
                className="min-h-[44px] rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900"
              >
                {cancelOutcome.kind === 'success' ? 'View My Bookings' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Review Coach Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4">
          <form
            onSubmit={handleSubmitReview}
            className="w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-4 shadow-xl sm:rounded-xl sm:p-5 space-y-3.5"
          >
            <div>
              <h3 className="text-lg font-bold text-slate-900">Rate {reviewTarget.tripSnapshot.busName}</h3>
              <p className="text-xs text-slate-600">
                Booking {reviewTarget.bookingCode} · {reviewTarget.tripSnapshot.originCity} → {reviewTarget.tripSnapshot.destinationCity}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Your Rating</label>
              <div className="mt-2 flex gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReviewRating(star)}
                    className={`flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg border text-sm font-bold ${
                      reviewRating >= star
                        ? 'border-amber-500 bg-amber-50 text-amber-700'
                        : 'border-slate-200 text-slate-400'
                    }`}
                  >
                    <Star className={`h-4 w-4 ${reviewRating >= star ? 'fill-current' : ''}`} />
                    <span>{star}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Review Comment (optional)</label>
              <textarea
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share punctuality, cleanliness, or comfort feedback..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm"
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-lg bg-blue-800 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-900"
              >
                Submit Rating
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
