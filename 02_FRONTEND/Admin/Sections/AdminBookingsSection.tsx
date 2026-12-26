import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Download,
  Plus,
  Eye,
  X,
  CheckCircle2,
  Ban,
  RotateCcw,
  FileDown,
  Printer,
  QrCode,
} from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '../../Services/api.ts';
import { downloadTicketPdf } from '../../Services/ticketPdf.ts';
import { useApp } from '../../Context/AppContext.tsx';
import type { BookingChannel, BookingItem, TripSearchResult } from '../../Services/types.ts';
import { downloadCsvFile, type AdminSectionId } from '../Types/adminTypes.ts';

interface AdminBookingsSectionProps {
  section: 'bookings' | 'refunds' | 'cancellations';
  bookings: BookingItem[];
  trips: TripSearchResult[];
  initialSearch?: string;
  onRefresh: () => Promise<void>;
  onNavigate: (sec: AdminSectionId) => void;
}

export const AdminBookingsSection: React.FC<AdminBookingsSectionProps> = ({
  section,
  bookings,
  trips,
  initialSearch = '',
  onRefresh,
  onNavigate,
}) => {
  const { settings } = useApp();
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [query, setQuery] = useState(initialSearch);
  const [statusFilter, setStatusFilter] = useState<'all' | 'confirmed' | 'payment_pending' | 'pending' | 'cancelled'>('all');
  const [channelFilter, setChannelFilter] = useState<'all' | BookingChannel>('all');
  const [dateFilter, setDateFilter] = useState('');

  const [inspectBooking, setInspectBooking] = useState<BookingItem | null>(null);
  const [showManualModal, setShowManualModal] = useState(false);

  // Manual Booking state
  const [manualTripId, setManualTripId] = useState<number>(trips[0]?.id || 0);
  const [manualChannel, setManualChannel] = useState<BookingChannel>('phone');
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualSeats, setManualSeats] = useState('');
  const [manualPayStatus, setManualPayStatus] = useState<'paid' | 'pending'>('paid');

  // Cancellation modal/form
  const [cancelTargetId, setCancelTargetId] = useState<number | ''>('');
  const [cancelReason, setCancelReason] = useState('Cancelled by admin desk');

  // Refund editing
  const [refundDraftAmounts, setRefundDraftAmounts] = useState<Record<number, number>>({});

  useEffect(() => {
    if (initialSearch) setQuery(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    if (!manualTripId && trips[0]) setManualTripId(trips[0].id);
  }, [trips, manualTripId]);

  const notify = (msg: string) => {
    setErrorMsg('');
    setStatusMsg(msg);
  };
  const fail = (err: unknown) => {
    setStatusMsg('');
    setErrorMsg(err instanceof Error ? err.message : 'Operation failed');
  };

  const filteredBookings = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== 'all' && b.bookingStatus !== statusFilter) return false;
      if (channelFilter !== 'all' && b.channel !== channelFilter) return false;
      if (dateFilter && b.tripSnapshot.journeyDate !== dateFilter && !b.createdAt.startsWith(dateFilter)) return false;
      if (q) {
        const hay = [
          b.bookingCode,
          b.passengerName,
          b.passengerPhone,
          b.passengerEmail,
          b.utrReference || '',
          b.tripSnapshot.originCity,
          b.tripSnapshot.destinationCity,
          b.tripSnapshot.busName,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, query, statusFilter, channelFilter, dateFilter]);

  const refundQueue = useMemo(
    () => bookings.filter((b) => b.paymentStatus === 'refund_pending' || b.paymentStatus === 'refunded' || (b.bookingStatus === 'cancelled' && b.refundAmount > 0)),
    [bookings]
  );

  const cancelledList = useMemo(() => bookings.filter((b) => b.bookingStatus === 'cancelled'), [bookings]);
  const activeCancellable = useMemo(() => bookings.filter((b) => b.bookingStatus !== 'cancelled'), [bookings]);

  const handleManualBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const seatList = manualSeats
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      if (seatList.length === 0) {
        fail(new Error('Enter at least one seat number (e.g. L1, L2)'));
        return;
      }
      await apiFetch('/api/admin/bookings', {
        method: 'POST',
        body: JSON.stringify({
          tripId: Number(manualTripId || trips[0]?.id),
          channel: manualChannel,
          passengerName: manualName,
          passengerPhone: manualPhone,
          passengerEmail: manualEmail,
          seatNumbers: seatList,
          paymentMethod: manualChannel === 'website' ? 'upi' : 'cash',
          paymentStatus: manualPayStatus,
        }),
      });
      setManualName('');
      setManualPhone('');
      setManualEmail('');
      setManualSeats('');
      setShowManualModal(false);
      await onRefresh();
      notify(`Manual ${manualChannel} booking confirmed and seat inventory updated.`);
    } catch (err) {
      fail(err);
    }
  };

  const handleCancelBooking = async (bookingId: number, reason: string) => {
    try {
      await apiFetch(`/api/bookings/${bookingId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason || 'Cancelled by admin' }),
      });
      setInspectBooking(null);
      await onRefresh();
      notify('Booking cancelled and seats released back to live inventory.');
    } catch (err) {
      fail(err);
    }
  };

  const handleMarkPaid = async (b: BookingItem) => {
    if (b.paymentMethod === 'qr_code' || b.paymentMethod === 'bank_transfer') {
      onNavigate('qr-settings');
      return;
    }
    try {
      await apiFetch(`/api/admin/bookings/${b.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ paymentStatus: 'paid', bookingStatus: 'confirmed' }),
      });
      setInspectBooking(null);
      await onRefresh();
      notify(`Payment marked as Paid & booking ${b.bookingCode} confirmed.`);
    } catch (err) {
      fail(err);
    }
  };

  const handleApproveRefund = async (b: BookingItem) => {
    try {
      const amount = refundDraftAmounts[b.id] ?? b.refundAmount;
      await apiFetch(`/api/admin/bookings/${b.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ paymentStatus: 'refunded', refundAmount: Number(amount) }),
      });
      await onRefresh();
      notify(`Refund of ₹${Number(amount).toLocaleString('en-IN')} completed for ${b.bookingCode}.`);
    } catch (err) {
      fail(err);
    }
  };

  return (
    <div className="space-y-4">
      {statusMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      {/* PAGE: BOOKING MANAGEMENT */}
      {section === 'bookings' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
            <div className="flex w-full sm:flex-1 flex-wrap items-center gap-2.5 min-w-0">
              <div className="relative w-full sm:min-w-[220px] sm:flex-1">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search Booking ID, Passenger, Phone, UTR..."
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm focus:border-blue-700 focus:outline-none"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="min-h-[40px] w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
              >
                <option value="all">All Statuses</option>
                <option value="confirmed">Confirmed</option>
                <option value="payment_pending">Payment Pending (QR)</option>
                <option value="pending">Pending</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value as typeof channelFilter)}
                className="min-h-[40px] w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
              >
                <option value="all">All Channels</option>
                <option value="website">Website</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="phone">Phone</option>
                <option value="email">Email</option>
              </select>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="min-h-[40px] w-full sm:w-auto rounded-lg border border-slate-300 px-3 font-mono text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadCsvFile(
                    `bookings_${new Date().toISOString().slice(0, 10)}.csv`,
                    [
                      'Booking ID',
                      'Channel',
                      'Passenger',
                      'Phone',
                      'Route',
                      'Journey Date',
                      'Seats',
                      'Fare (INR)',
                      'Payment Method',
                      'Payment Status',
                      'UTR Reference',
                      'Booking Status',
                    ],
                    filteredBookings.map((b) => [
                      b.bookingCode,
                      b.channel,
                      b.passengerName,
                      b.passengerPhone,
                      `${b.tripSnapshot.originCity} -> ${b.tripSnapshot.destinationCity}`,
                      b.tripSnapshot.journeyDate,
                      b.seatNumbers.join(' '),
                      b.totalFare,
                      b.paymentMethod,
                      b.paymentStatus,
                      b.utrReference || '',
                      b.bookingStatus,
                    ])
                  )
                }
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
              <button
                type="button"
                onClick={() => setShowManualModal(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> New Manual Booking
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Booking ID</th>
                  <th className="px-4 py-3">Passenger</th>
                  <th className="px-4 py-3">Bus &amp; Route</th>
                  <th className="px-4 py-3">Journey Date</th>
                  <th className="px-4 py-3">Seats</th>
                  <th className="px-4 py-3 text-right">Fare</th>
                  <th className="px-4 py-3">Payment / UTR</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBookings.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slate-900">{b.bookingCode}</div>
                      <div className="text-[10px] uppercase text-slate-500">{b.channel}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{b.passengerName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{b.passengerPhone}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{b.tripSnapshot.busName}</div>
                      <div className="text-[11px] text-slate-500">
                        {b.tripSnapshot.originCity} → {b.tripSnapshot.destinationCity}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                      <div>{b.tripSnapshot.journeyDate}</div>
                      <div className="text-slate-500">{b.tripSnapshot.departureTime}</div>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">{b.seatNumbers.join(', ')}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                      ₹{b.totalFare.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold uppercase text-slate-700">
                        {b.paymentMethod.replace(/_/g, ' ')} ·{' '}
                        <span className={b.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'}>
                          {b.paymentStatus}
                        </span>
                      </div>
                      {b.utrReference && (
                        <div className="font-mono text-[10px] text-blue-800">UTR: {b.utrReference}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold capitalize">
                      <span
                        className={
                          b.bookingStatus === 'confirmed'
                            ? 'text-emerald-700'
                            : b.bookingStatus === 'payment_pending'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }
                      >
                        {b.bookingStatus.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setInspectBooking(b)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Eye className="h-3 w-3" /> View
                      </button>
                      {b.paymentStatus === 'pending' && b.bookingStatus !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => handleMarkPaid(b)}
                          className="rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white hover:bg-emerald-800"
                        >
                          {b.paymentMethod === 'qr_code' || b.paymentMethod === 'bank_transfer' ? 'Verify UTR' : 'Mark Paid'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {filteredBookings.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-6 text-center text-slate-500">
                      No bookings match the current search or filter criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* PAGE: REFUND MANAGEMENT */}
      {section === 'refunds' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 px-4 py-3">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900">Refund Requests &amp; Settlement Queue</h3>
              <p className="text-xs text-slate-500">
                Review cancelled paid bookings, adjust refund amounts if needed, and mark settlements complete.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  `refunds_${new Date().toISOString().slice(0, 10)}.csv`,
                  ['Booking ID', 'Passenger', 'Phone', 'Original Fare', 'Refund Amount', 'Payment Status', 'Reason'],
                  refundQueue.map((b) => [
                    b.bookingCode,
                    b.passengerName,
                    b.passengerPhone,
                    b.totalFare,
                    b.refundAmount,
                    b.paymentStatus,
                    b.cancellationReason || '',
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Export Refunds CSV
            </button>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Booking ID</th>
                <th className="px-4 py-3">Passenger</th>
                <th className="px-4 py-3">Cancellation Reason</th>
                <th className="px-4 py-3 text-right">Paid Fare</th>
                <th className="px-4 py-3 text-right">Refund Amount (₹)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {refundQueue.map((b) => {
                const draftVal = refundDraftAmounts[b.id] ?? b.refundAmount;
                return (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">{b.bookingCode}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{b.passengerName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{b.passengerPhone}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{b.cancellationReason || 'Customer cancellation'}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      ₹{b.totalFare.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {b.paymentStatus === 'refunded' ? (
                        <span className="font-mono font-bold text-emerald-700 tabular-nums">
                          ₹{b.refundAmount.toLocaleString('en-IN')}
                        </span>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          max={b.totalFare}
                          value={draftVal}
                          onChange={(e) =>
                            setRefundDraftAmounts((prev) => ({ ...prev, [b.id]: Number(e.target.value) }))
                          }
                          className="w-24 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs font-bold"
                        />
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold uppercase">
                      <span className={b.paymentStatus === 'refunded' ? 'text-emerald-700' : 'text-amber-700'}>
                        {b.paymentStatus.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {b.paymentStatus !== 'refunded' && (
                        <button
                          type="button"
                          onClick={() => handleApproveRefund(b)}
                          className="inline-flex items-center gap-1 rounded bg-blue-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-900"
                        >
                          <RotateCcw className="h-3 w-3" /> Complete Refund
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {refundQueue.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    No refund requests pending or completed right now.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* PAGE: CANCELLATION MANAGEMENT */}
      {section === 'cancellations' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
            <h3 className="text-sm font-bold text-slate-900">Cancel Active Booking &amp; Release Seats</h3>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-[1fr_1fr_auto]">
              <select
                value={cancelTargetId}
                onChange={(e) => setCancelTargetId(e.target.value ? Number(e.target.value) : '')}
                className="min-h-[42px] w-full max-w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select active booking to cancel...</option>
                {activeCancellable.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bookingCode} · {b.passengerName} ({b.seatNumbers.join(', ')}) · ₹{b.totalFare}
                  </option>
                ))}
              </select>
              <input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Cancellation reason..."
                className="min-h-[42px] w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm"
              />
              <button
                type="button"
                disabled={!cancelTargetId}
                onClick={() => {
                  if (cancelTargetId) {
                    handleCancelBooking(Number(cancelTargetId), cancelReason);
                    setCancelTargetId('');
                  }
                }}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                <Ban className="h-3.5 w-3.5" /> Cancel Booking
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3 sm:px-5">
              <h3 className="text-sm font-bold text-slate-900">Cancelled Bookings Ledger ({cancelledList.length})</h3>
            </div>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Booking ID</th>
                  <th className="px-4 py-3">Passenger</th>
                  <th className="px-4 py-3">Route &amp; Date</th>
                  <th className="px-4 py-3">Released Seats</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3 text-right">Refund Calc</th>
                  <th className="px-4 py-3">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cancelledList.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">{b.bookingCode}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{b.passengerName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{b.passengerPhone}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {b.tripSnapshot.originCity} → {b.tripSnapshot.destinationCity} ({b.tripSnapshot.journeyDate})
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-700">{b.seatNumbers.join(', ')}</td>
                    <td className="px-4 py-3 text-slate-600">{b.cancellationReason || '-'}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                      ₹{b.refundAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                      {b.updatedAt.slice(0, 16).replace('T', ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {/* MANUAL BOOKING MODAL */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4 backdrop-blur-xs">
          <form
            onSubmit={handleManualBookingSubmit}
            className="max-h-[92dvh] w-full max-w-lg overflow-y-auto space-y-3.5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">Create Manual Phone / WhatsApp / Email Booking</h3>
              <button type="button" onClick={() => setShowManualModal(false)} className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0 sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">Scheduled Trip</label>
                <select
                  value={manualTripId}
                  onChange={(e) => setManualTripId(Number(e.target.value))}
                  className="mt-1 min-h-[42px] w-full max-w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  {trips.slice(0, 30).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.journeyDate} {t.departureTime} · {t.originCity}→{t.destinationCity} ({t.availableSeats} avail)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Booking Channel</label>
                <select
                  value={manualChannel}
                  onChange={(e) => setManualChannel(e.target.value as BookingChannel)}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="phone">Phone Desk</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="email">Email Request</option>
                  <option value="website">Website Counter</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Seat Numbers</label>
                <input
                  required
                  placeholder="e.g. L1, L2"
                  value={manualSeats}
                  onChange={(e) => setManualSeats(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Passenger Name</label>
                <input
                  required
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Mobile Number</label>
                <input
                  required
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Email (Optional)</label>
                <input
                  type="email"
                  value={manualEmail}
                  onChange={(e) => setManualEmail(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Payment Collection</label>
                <select
                  value={manualPayStatus}
                  onChange={(e) => setManualPayStatus(e.target.value as 'paid' | 'pending')}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="paid">Cash / UPI Received (Paid)</option>
                  <option value="pending">Pay at Boarding (Pending)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="min-h-[40px] rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-blue-800 px-5 text-xs font-bold text-white hover:bg-blue-900"
              >
                Confirm &amp; Issue Ticket
              </button>
            </div>
          </form>
        </div>
      )}

      {/* FULL BOOKING INSPECTION MODAL (ALL 17 FIELDS + ACTIONS) */}
      {inspectBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4 backdrop-blur-xs">
          <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="min-w-0">
                <div className="font-mono text-xs font-semibold text-blue-800 break-words">
                  BOOKING #{inspectBooking.bookingCode} · {inspectBooking.channel.toUpperCase()}
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 break-words">
                  {inspectBooking.tripSnapshot.originCity} → {inspectBooking.tripSnapshot.destinationCity}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectBooking(null)}
                className="shrink-0 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1 break-words">
                <div className="font-bold text-slate-500 uppercase">Passenger Details</div>
                <div className="font-semibold text-slate-900">{inspectBooking.passengerName}</div>
                <div className="font-mono">Phone: {inspectBooking.passengerPhone}</div>
                {inspectBooking.passengerEmail && <div>Email: {inspectBooking.passengerEmail}</div>}
                <div>
                  Age/Gender: {inspectBooking.passengerAge ?? '-'} / {inspectBooking.passengerGender || '-'}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                <div className="font-bold text-slate-500 uppercase">Coach &amp; Schedule</div>
                <div className="font-semibold text-slate-900">
                  {inspectBooking.tripSnapshot.busName} ({inspectBooking.tripSnapshot.registrationNumber})
                </div>
                <div>Route: {inspectBooking.tripSnapshot.routeName}</div>
                <div className="font-mono">
                  Date: {inspectBooking.tripSnapshot.journeyDate} · {inspectBooking.tripSnapshot.departureTime} →{' '}
                  {inspectBooking.tripSnapshot.arrivalTime}
                </div>
                <div className="font-mono font-bold text-blue-900">
                  Seats: {inspectBooking.seatNumbers.join(', ')}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                <div className="font-bold text-slate-500 uppercase">Boarding &amp; Dropping</div>
                <div>Boarding: {inspectBooking.boardingPoint}</div>
                <div>Dropping: {inspectBooking.droppingPoint}</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                <div className="font-bold text-slate-500 uppercase">Payment &amp; Status</div>
                <div className="font-mono font-bold text-slate-900">
                  Total Fare: ₹{inspectBooking.totalFare.toLocaleString('en-IN')}
                  {inspectBooking.discountAmount ? ` (Saved ₹${inspectBooking.discountAmount})` : ''}
                </div>
                <div>
                  Method: {inspectBooking.paymentMethod.replace(/_/g, ' ').toUpperCase()} · Payment:{' '}
                  <strong>{inspectBooking.paymentStatus}</strong>
                </div>
                <div>Booking Status: <strong className="capitalize">{inspectBooking.bookingStatus.replace(/_/g, ' ')}</strong></div>
                {inspectBooking.utrReference && (
                  <div className="font-mono text-blue-800">UTR: {inspectBooking.utrReference}</div>
                )}
              </div>
            </div>

            {inspectBooking.paymentScreenshotUrl && (
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="mb-2 text-xs font-bold text-slate-700">Customer Payment Screenshot Proof</div>
                <img
                  src={resolveMediaUrl(inspectBooking.paymentScreenshotUrl)}
                  alt="Payment screenshot"
                  className="max-h-56 rounded-lg border border-slate-200 object-contain"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => downloadTicketPdf(inspectBooking, settings.companyName)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <FileDown className="h-3.5 w-3.5" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Ticket
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {(inspectBooking.paymentMethod === 'qr_code' || inspectBooking.paymentMethod === 'bank_transfer') &&
                  inspectBooking.bookingStatus === 'payment_pending' && (
                    <button
                      type="button"
                      onClick={() => {
                        setInspectBooking(null);
                        onNavigate('qr-settings');
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-900"
                    >
                      <QrCode className="h-3.5 w-3.5" /> Verify in QR Queue
                    </button>
                  )}
                {inspectBooking.paymentStatus === 'pending' &&
                  inspectBooking.paymentMethod !== 'qr_code' &&
                  inspectBooking.paymentMethod !== 'bank_transfer' &&
                  inspectBooking.bookingStatus !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => handleMarkPaid(inspectBooking)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Verify &amp; Mark Paid
                    </button>
                  )}
                {inspectBooking.bookingStatus !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => handleCancelBooking(inspectBooking.id, 'Cancelled via Admin Booking Console')}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Ban className="h-3.5 w-3.5" /> Cancel Booking
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
