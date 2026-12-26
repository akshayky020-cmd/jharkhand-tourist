import React, { useEffect, useState } from 'react';
import { Download, Send, Plus, CheckCircle2, ShieldAlert } from 'lucide-react';
import { apiFetch, getAuthToken, resolveApiUrl } from '../../Services/api.ts';
import { useApp } from '../../Context/AppContext.tsx';
import type {
  AuditLogItem,
  BookingChannel,
  BookingItem,
  LanguageItem,
  NotificationItem,
  PaymentLedgerItem,
  SiteSettings,
  SupportTicketItem,
  TripSearchResult,
  UserRole,
} from '../../Services/types.ts';

interface AdminUserRow {
  id: number;
  name: string;
  phone: string;
  email: string;
  authProvider: string;
  role: UserRole;
  preferredLang: string;
  isActive: boolean;
  bookingCount: number;
  createdAt: string;
}

interface AdminBookingsAndCmsProps {
  section: string;
  trips: TripSearchResult[];
  bookings: BookingItem[];
  users: AdminUserRow[];
  payments: PaymentLedgerItem[];
  notifications: NotificationItem[];
  languages: LanguageItem[];
  supportTickets: SupportTicketItem[];
  auditLogs: AuditLogItem[];
  reports: {
    byRoute: Array<{ routeName: string; routeCode: string; totalBookings: number; totalRevenue: number }>;
    byChannel: Array<{ channel: string; bookings: number; revenue: number }>;
    byPaymentMethod: Array<{ method: string; count: number; amount: number }>;
  };
  onRefresh: () => Promise<void>;
}

export const AdminBookingsAndCms: React.FC<AdminBookingsAndCmsProps> = ({
  section,
  trips,
  bookings,
  users,
  payments,
  notifications,
  languages,
  supportTickets,
  auditLogs,
  reports,
  onRefresh,
}) => {
  const { settings, refreshBootstrap, user: currentUser } = useApp();
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Manual Booking state (WhatsApp, Phone, Email)
  const defaultChannel: BookingChannel =
    section === 'bookings-whatsapp'
      ? 'whatsapp'
      : section === 'bookings-email'
      ? 'email'
      : 'phone';
  const [manualTripId, setManualTripId] = useState<number>(trips[0]?.id || 0);
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualSeats, setManualSeats] = useState('');
  const [manualPayStatus, setManualPayStatus] = useState<'paid' | 'pending'>('paid');

  // Notification form
  const [notifChannel, setNotifChannel] = useState<'sms' | 'whatsapp' | 'email'>('sms');
  const [notifRecipient, setNotifRecipient] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');

  // Language editor
  const [selectedLangCode, setSelectedLangCode] = useState('hi');
  const [newLangCode, setNewLangCode] = useState('');
  const [newLangName, setNewLangName] = useState('');
  const [newLangNative, setNewLangNative] = useState('');
  const [editingTranslations, setEditingTranslations] = useState<Record<string, string> | null>(null);

  // Admin role creation
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPass, setStaffPass] = useState('');
  const [staffRole, setStaffRole] = useState<UserRole>('operator');

  // Branding settings
  const [brandForm, setBrandForm] = useState<SiteSettings>(settings);

  useEffect(() => {
    setBrandForm(settings);
  }, [settings]);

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

  const handleCreateManualBooking = async (e: React.FormEvent, channel: BookingChannel) => {
    e.preventDefault();
    try {
      const seatList = manualSeats
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      await apiFetch('/api/admin/bookings', {
        method: 'POST',
        body: JSON.stringify({
          tripId: Number(manualTripId || trips[0]?.id),
          channel,
          passengerName: manualName,
          passengerPhone: manualPhone,
          passengerEmail: manualEmail,
          seatNumbers: seatList,
          paymentMethod: channel === 'website' ? 'upi' : 'cash',
          paymentStatus: manualPayStatus,
        }),
      });
      setManualName('');
      setManualPhone('');
      setManualEmail('');
      setManualSeats('');
      await onRefresh();
      notify(`Confirmed ${channel} booking and updated live seat inventory.`);
    } catch (err) {
      fail(err);
    }
  };

  const handleDownloadCsv = (filename: string, headers: string[], rows: Array<Array<string | number>>) => {
    const csv = [headers.join(','), ...rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBackup = async () => {
    try {
      const token = getAuthToken();
      const res = await fetch(resolveApiUrl('/api/admin/backup'), {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Backup download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jharkhand_tourist_backup_${new Date().toISOString().slice(0, 10)}.jsonl`;
      a.click();
      URL.revokeObjectURL(url);
      notify('MongoDB Atlas backup downloaded.');
    } catch (err) {
      fail(err);
    }
  };

  const activeLang = languages.find((l) => l.code === selectedLangCode) || languages[0];
  const currentTranslationMap = editingTranslations || activeLang?.translations || {};

  return (
    <div className="space-y-6">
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

      {/* MODULES 12, 13, 14, 15: BOOKING CHANNELS */}
      {section.startsWith('bookings-') && (
        <div className="space-y-6">
          {section !== 'bookings-website' && (
            <form
              onSubmit={(e) => handleCreateManualBooking(e, defaultChannel)}
              className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-3"
            >
              <h3 className="md:col-span-3 text-base font-bold capitalize text-slate-900">
                Create Manual {defaultChannel} Booking (Syncs Seat Availability Immediately)
              </h3>
              <select
                value={manualTripId || trips[0]?.id || 0}
                onChange={(e) => setManualTripId(Number(e.target.value))}
                className="md:col-span-2 min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm"
              >
                {trips.slice(0, 25).map((tItem) => (
                  <option key={tItem.id} value={tItem.id}>
                    {tItem.journeyDate} {tItem.departureTime} · {tItem.originCity}→{tItem.destinationCity} ({tItem.availableSeats} avail)
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Seats (e.g. L3, L4)"
                value={manualSeats}
                onChange={(e) => setManualSeats(e.target.value)}
                className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 font-mono text-base sm:text-sm uppercase"
              />
              <input
                required
                placeholder="Passenger Name"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm"
              />
              <input
                required
                inputMode="tel"
                placeholder="Mobile Number"
                value={manualPhone}
                onChange={(e) => setManualPhone(e.target.value)}
                className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm"
              />
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={manualPayStatus}
                  onChange={(e) => setManualPayStatus(e.target.value as 'paid' | 'pending')}
                  className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm"
                >
                  <option value="paid">Cash / UPI Received (Paid)</option>
                  <option value="pending">Pay at Boarding (Pending)</option>
                </select>
                <button type="submit" className="min-h-[44px] rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900 whitespace-nowrap">
                  Confirm Seat
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Booking ID</th>
                  <th className="px-4 py-3">Channel</th>
                  <th className="px-4 py-3">Passenger</th>
                  <th className="px-4 py-3">Route &amp; Date</th>
                  <th className="px-4 py-3">Seats</th>
                  <th className="px-4 py-3 text-right">Fare</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookings
                  .filter((b) => {
                    if (section === 'bookings-website') return b.channel === 'website';
                    if (section === 'bookings-whatsapp') return b.channel === 'whatsapp';
                    if (section === 'bookings-phone') return b.channel === 'phone';
                    if (section === 'bookings-email') return b.channel === 'email';
                    return true;
                  })
                  .map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs font-bold">{b.bookingCode}</td>
                      <td className="px-4 py-3 text-xs uppercase text-slate-600">{b.channel}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{b.passengerName}</div>
                        <div className="font-mono text-xs text-slate-500">{b.passengerPhone}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {b.tripSnapshot.originCity} → {b.tripSnapshot.destinationCity} ({b.tripSnapshot.journeyDate})
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-bold">{b.seatNumbers.join(', ')}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">₹{b.totalFare.toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-xs">{b.paymentMethod} · {b.paymentStatus}</td>
                      <td className="px-4 py-3 text-xs font-semibold capitalize">{b.bookingStatus}</td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        {b.paymentStatus === 'pending' && b.bookingStatus !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/bookings/${b.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ paymentStatus: 'paid' }),
                              });
                              await onRefresh();
                              notify(`Marked ${b.bookingCode} as Paid.`);
                            }}
                            className="rounded bg-emerald-700 px-2 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            Mark Paid
                          </button>
                        )}
                        {b.bookingStatus !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/bookings/${b.id}/cancel`, {
                                method: 'POST',
                                body: JSON.stringify({ reason: 'Cancelled by operator' }),
                              });
                              await onRefresh();
                              notify(`Cancelled ${b.bookingCode} and released seats.`);
                            }}
                            className="rounded border border-red-200 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          {section !== 'bookings-website' && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h4 className="text-sm font-bold capitalize text-slate-900">
                Incoming {defaultChannel} Inquiries from Passengers
              </h4>
              {supportTickets.filter((st) => st.channel === defaultChannel).length === 0 ? (
                <p className="text-xs text-slate-500">No pending {defaultChannel} inquiries logged right now.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {supportTickets
                    .filter((st) => st.channel === defaultChannel)
                    .map((st) => (
                      <div key={st.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                        <div>
                          <span className="font-bold text-slate-900">#{st.id} · {st.name} ({st.phone})</span>
                          <p className="text-slate-600">{st.subject} — {st.message}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setManualName(st.name);
                            setManualPhone(st.phone);
                            setManualEmail(st.email);
                            notify(`Loaded ${st.name}'s details into manual booking form above.`);
                          }}
                          className="rounded border border-blue-200 px-2.5 py-1 font-semibold text-blue-800 hover:bg-blue-50"
                        >
                          Prefill Form
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODULE 16: CUSTOMER MANAGEMENT */}
      {section === 'customers' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="text-base font-bold text-slate-900">Registered Customer Accounts</h3>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Mobile</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Login Method</th>
                <th className="px-4 py-3 text-right">Bookings</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.filter((u) => u.role === 'customer').map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{c.name}</td>
                  <td className="px-4 py-3 font-mono text-xs">{c.phone}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{c.email || '-'}</td>
                  <td className="px-4 py-3 text-xs uppercase">{c.authProvider}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{c.bookingCount}</td>
                  <td className="px-4 py-3 text-xs font-semibold">{c.isActive ? 'Active' : 'Suspended'}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/users/${c.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ isActive: !c.isActive }),
                        });
                        await onRefresh();
                      }}
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold"
                    >
                      {c.isActive ? 'Suspend' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* MODULE 17: PAYMENT MANAGEMENT */}
      {section === 'payments' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="text-base font-bold text-slate-900">Payment Transactions &amp; Cash Verification</h3>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Booking ID</th>
                <th className="px-4 py-3">Passenger</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Gateway / Ref</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Manual Confirm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs font-bold">{p.bookingCode}</td>
                  <td className="px-4 py-3">{p.passengerName}</td>
                  <td className="px-4 py-3 text-xs uppercase">{p.method}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{p.gatewayRef}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">₹{p.amount.toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3 text-xs font-semibold uppercase">{p.status}</td>
                  <td className="px-4 py-3 text-right">
                    {p.status !== 'paid' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/bookings/${p.bookingId}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ paymentStatus: 'paid' }),
                          });
                          await onRefresh();
                          notify(`Payment verified for ${p.bookingCode}`);
                        }}
                        className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        Mark Paid
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* MODULE 18: CANCELLATIONS & REFUNDS */}
      {section === 'refunds' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="text-base font-bold text-slate-900">Cancellations &amp; Refund Processing</h3>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Booking ID</th>
                <th className="px-4 py-3">Passenger</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3 text-right">Refund (₹)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bookings.filter((b) => b.bookingStatus === 'cancelled' || b.paymentStatus === 'refund_pending').map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3 font-mono text-xs font-bold">{b.bookingCode}</td>
                  <td className="px-4 py-3">{b.passengerName} · {b.passengerPhone}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{b.cancellationReason || '-'}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">₹{b.refundAmount.toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3 text-xs font-semibold uppercase">{b.paymentStatus}</td>
                  <td className="px-4 py-3 text-right">
                    {b.paymentStatus !== 'refunded' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/bookings/${b.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ paymentStatus: 'refunded' }),
                          });
                          await onRefresh();
                          notify(`Refund marked completed for ${b.bookingCode}`);
                        }}
                        className="rounded bg-blue-800 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Mark Refunded
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* MODULE 19: NOTIFICATIONS */}
      {section === 'notifications' && (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/admin/notifications', {
                method: 'POST',
                body: JSON.stringify({ channel: notifChannel, recipient: notifRecipient, title: notifTitle, message: notifBody }),
              });
              setNotifRecipient('');
              setNotifTitle('');
              setNotifBody('');
              await onRefresh();
              notify('Notification dispatched and logged.');
            }}
            className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-3"
          >
            <h3 className="md:col-span-3 text-base font-bold text-slate-900">Send Passenger SMS / WhatsApp / Email Alert</h3>
            <select value={notifChannel} onChange={(e) => setNotifChannel(e.target.value as 'sms' | 'whatsapp' | 'email')} className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm">
              <option value="sms">SMS</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="email">Email</option>
            </select>
            <input required placeholder="Phone or Email" value={notifRecipient} onChange={(e) => setNotifRecipient(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <input required placeholder="Title" value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <textarea required rows={2} placeholder="Alert message..." value={notifBody} onChange={(e) => setNotifBody(e.target.value)} className="md:col-span-3 rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <div>
              <button type="submit" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white">
                <Send className="h-4 w-4" /> Dispatch Alert
              </button>
            </div>
          </form>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {notifications.map((n) => (
              <div key={n.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap justify-between gap-1 font-semibold text-slate-900">
                  <span>[{n.channel.toUpperCase()}] {n.title} → {n.recipient}</span>
                  <span className="font-mono text-xs text-slate-500">{n.createdAt.slice(0, 16).replace('T', ' ')}</span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{n.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODULE 20: LANGUAGE MANAGEMENT */}
      {section === 'languages' && (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/admin/languages', {
                method: 'POST',
                body: JSON.stringify({ code: newLangCode, name: newLangName, nativeName: newLangNative }),
              });
              setNewLangCode('');
              setNewLangName('');
              setNewLangNative('');
              await onRefresh();
              await refreshBootstrap();
              notify('New language added and activated.');
            }}
            className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-4"
          >
            <h3 className="md:col-span-4 text-base font-bold text-slate-900">Add New Language (16 Indian Languages Pre-Loaded)</h3>
            <input required placeholder="Code (e.g. mai)" value={newLangCode} onChange={(e) => setNewLangCode(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 font-mono text-base sm:text-sm" />
            <input required placeholder="English Name (Maithili)" value={newLangName} onChange={(e) => setNewLangName(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <input required placeholder="Native Name (मैथिली)" value={newLangNative} onChange={(e) => setNewLangNative(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <button type="submit" className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white">
              <Plus className="h-4 w-4" /> Add Language
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <label className="text-sm font-bold text-slate-900">Edit Human-Reviewed Translations:</label>
                <select
                  value={selectedLangCode}
                  onChange={(e) => {
                    setSelectedLangCode(e.target.value);
                    setEditingTranslations(null);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                >
                  {languages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeName} ({l.name})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeLang && !activeLang.isDefault && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/languages/${activeLang.code}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ isActive: !activeLang.isActive }),
                      });
                      await onRefresh();
                      await refreshBootstrap();
                      notify(`${activeLang.name} is now ${!activeLang.isActive ? 'Active' : 'Inactive'}.`);
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {activeLang.isActive ? 'Disable Language' : 'Enable Language'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/languages/${selectedLangCode}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ translations: currentTranslationMap }),
                    });
                    await onRefresh();
                    await refreshBootstrap();
                    notify(`Saved translations for ${activeLang?.name}.`);
                  }}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  Save Translation Updates
                </button>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2 max-h-96 overflow-y-auto pr-2">
              {Object.entries(currentTranslationMap).map(([key, val]) => (
                <div key={key} className="space-y-1">
                  <label className="block font-mono text-xs text-slate-500">{key}</label>
                  <input
                    value={val}
                    onChange={(e) =>
                      setEditingTranslations({ ...currentTranslationMap, [key]: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODULE 21: SUPPORT TICKETS */}
      {section === 'support' && (
        <div className="space-y-3">
          {supportTickets.map((st) => (
            <div key={st.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-900">
                  #{st.id} · {st.subject} <span className="font-normal text-xs text-slate-500">via {st.channel}</span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={st.status}
                    onChange={async (e) => {
                      await apiFetch(`/api/admin/support/${st.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: e.target.value }),
                      });
                      await onRefresh();
                    }}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
              </div>
              <p className="mt-1.5 text-sm text-slate-700">{st.message}</p>
              <div className="mt-2 text-xs text-slate-500">
                From: {st.name} · {st.phone} {st.email ? `· ${st.email}` : ''}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODULES 22 & 23: REVENUE & BOOKING REPORTS */}
      {(section === 'revenue-reports' || section === 'booking-reports') && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-slate-900">
              {section === 'revenue-reports' ? 'Revenue Breakdown Reports' : 'Booking Performance Reports'}
            </h3>
            <button
              type="button"
              onClick={() =>
                handleDownloadCsv(
                  `${section}_${new Date().toISOString().slice(0, 10)}.csv`,
                  ['Route Code', 'Route Name', 'Total Bookings', 'Total Revenue (INR)'],
                  reports.byRoute.map((r) => [r.routeCode, r.routeName, r.totalBookings, r.totalRevenue])
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h4 className="text-sm font-bold text-slate-900">By Booking Channel</h4>
              <div className="mt-3 divide-y divide-slate-100 text-sm">
                {reports.byChannel.map((c) => (
                  <div key={c.channel} className="flex justify-between py-2">
                    <span className="capitalize font-medium">{c.channel}</span>
                    <span className="font-mono tabular-nums">{c.bookings} bookings · ₹{Number(c.revenue).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h4 className="text-sm font-bold text-slate-900">By Payment Method</h4>
              <div className="mt-3 divide-y divide-slate-100 text-sm">
                {reports.byPaymentMethod.map((pm) => (
                  <div key={pm.method} className="flex justify-between py-2">
                    <span className="uppercase font-medium">{pm.method.replace(/_/g, ' ')}</span>
                    <span className="font-mono tabular-nums">{pm.count} txns · ₹{Number(pm.amount).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Route Code</th>
                  <th className="px-4 py-3">Route Name</th>
                  <th className="px-4 py-3 text-right">Bookings</th>
                  <th className="px-4 py-3 text-right">Revenue (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.byRoute.map((r) => (
                  <tr key={r.routeCode}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{r.routeCode}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{r.routeName}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{r.totalBookings}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">₹{Number(r.totalRevenue).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODULE 24: ADMIN ROLES & PERMISSIONS */}
      {section === 'roles' && (
        <div className="space-y-6">
          {currentUser?.role === 'super_admin' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/api/admin/users', {
                    method: 'POST',
                    body: JSON.stringify({
                      name: staffName,
                      phone: staffPhone,
                      email: staffEmail,
                      password: staffPass,
                      role: staffRole,
                    }),
                  });
                  setStaffName('');
                  setStaffPhone('');
                  setStaffEmail('');
                  setStaffPass('');
                  await onRefresh();
                  notify('Staff account created.');
                } catch (err) {
                  fail(err);
                }
              }}
              className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-5"
            >
              <h3 className="md:col-span-5 text-base font-bold text-slate-900">Create Admin / Operator Account</h3>
              <input required placeholder="Full Name" value={staffName} onChange={(e) => setStaffName(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
              <input required placeholder="Mobile" value={staffPhone} onChange={(e) => setStaffPhone(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
              <input type="email" placeholder="Email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
              <input type="password" required placeholder="Password" value={staffPass} onChange={(e) => setStaffPass(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
              <div className="flex gap-2">
                <select value={staffRole} onChange={(e) => setStaffRole(e.target.value as UserRole)} className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-2 py-2 text-base sm:text-sm">
                  <option value="operator">Operator</option>
                  <option value="manager">Manager</option>
                  <option value="super_admin">Super Admin</option>
                </select>
                <button type="submit" className="min-h-[44px] rounded-lg bg-blue-800 px-4 py-2 text-xs font-semibold text-white">Add</button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Staff Member</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.filter((u) => u.role !== 'customer').map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{u.name}</td>
                    <td className="px-4 py-3 font-mono text-xs">{u.phone}</td>
                    <td className="px-4 py-3 text-xs">{u.email}</td>
                    <td className="px-4 py-3">
                      <select
                        disabled={currentUser?.role !== 'super_admin'}
                        value={u.role}
                        onChange={async (e) => {
                          await apiFetch(`/api/admin/users/${u.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ role: e.target.value }),
                          });
                          await onRefresh();
                        }}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                      >
                        <option value="operator">Operator (Bookings &amp; Seats)</option>
                        <option value="manager">Manager (Fleet, Routes, Trips)</option>
                        <option value="super_admin">Super Admin (Full Control)</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">{u.isActive ? 'Active' : 'Disabled'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODULE 25: WEBSITE BRANDING, SETTINGS, BACKUP, AUDIT LOGS & GUIDE */}
      {section === 'settings' && (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch('/api/admin/settings', {
                  method: 'PATCH',
                  body: JSON.stringify(brandForm),
                });
                await refreshBootstrap();
                notify('Website branding and settings saved live across the portal!');
              } catch (err) {
                fail(err);
              }
            }}
            className="grid gap-4 rounded-xl border border-slate-200 bg-white p-6 md:grid-cols-2"
          >
            <div className="md:col-span-2 flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Editable Company Branding &amp; Payment Settings</h3>
                <p className="text-xs text-slate-600">Rename &quot;Jharkhand Tourist&quot; to your permanent brand anytime without rebuilding.</p>
              </div>
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5" /> Download MongoDB Backup (.jsonl)
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Company / Brand Name</label>
              <input value={brandForm.companyName} onChange={(e) => setBrandForm({ ...brandForm, companyName: e.target.value })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm font-semibold" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Tagline</label>
              <input value={brandForm.tagline} onChange={(e) => setBrandForm({ ...brandForm, tagline: e.target.value })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Support Phone</label>
              <input value={brandForm.supportPhone} onChange={(e) => setBrandForm({ ...brandForm, supportPhone: e.target.value })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">WhatsApp Number (with country code)</label>
              <input value={brandForm.whatsappNumber} onChange={(e) => setBrandForm({ ...brandForm, whatsappNumber: e.target.value })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Official Support Email</label>
              <input value={brandForm.supportEmail} onChange={(e) => setBrandForm({ ...brandForm, supportEmail: e.target.value })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Razorpay Key ID</label>
              <input value={brandForm.razorpayKeyId} onChange={(e) => setBrandForm({ ...brandForm, razorpayKeyId: e.target.value })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-base sm:text-sm" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Head Office / Bus Stand Address</label>
              <input value={brandForm.officeAddress} onChange={(e) => setBrandForm({ ...brandForm, officeAddress: e.target.value })} className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            </div>
            <div className="md:col-span-2 flex flex-wrap gap-5 pt-1 text-sm">
              <label className="flex min-h-[44px] items-center gap-2">
                <input type="checkbox" checked={brandForm.razorpayEnabled} onChange={(e) => setBrandForm({ ...brandForm, razorpayEnabled: e.target.checked })} className="h-4 w-4" />
                Enable Online Payments (UPI/Card/NetBanking)
              </label>
              <label className="flex min-h-[44px] items-center gap-2">
                <input type="checkbox" checked={brandForm.payAtBoardingEnabled} onChange={(e) => setBrandForm({ ...brandForm, payAtBoardingEnabled: e.target.checked })} className="h-4 w-4" />
                Enable Pay at Boarding
              </label>
            </div>
            <div className="md:col-span-2">
              <button type="submit" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-900">
                <CheckCircle2 className="h-4 w-4" /> Save Branding &amp; Settings
              </button>
            </div>
          </form>

          {/* Audit Logs */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3">
              <ShieldAlert className="h-4 w-4 text-slate-600" />
              <h4 className="text-sm font-bold text-slate-900">System Security Audit Log</h4>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
              {auditLogs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
                  <div>
                    <span className="font-mono font-bold text-slate-900">{log.action}</span> ·{' '}
                    <span className="text-slate-700">{log.entityType} #{log.entityId}</span> ·{' '}
                    <span className="text-slate-500">by {log.actorName} ({log.actorRole})</span>
                  </div>
                  <span className="font-mono text-slate-500">{log.createdAt.slice(0, 19).replace('T', ' ')}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Admin User Guide */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-700 space-y-2">
            <h4 className="text-base font-bold text-slate-900">Admin Quick-Start User Guide</h4>
            <p><strong>1. Rebrand Anytime:</strong> Update the Company Name above and save—the top bar, digital tickets, PDF boarding passes, and browser title update instantly.</p>
            <p><strong>2. Dynamic Routes &amp; Locations:</strong> Add any city or bus stand in <em>Locations</em>, assemble stop sequences in <em>Routes</em>, and schedule date-specific departures in <em>Trips</em>. Existing passenger tickets retain their original trip snapshot.</p>
            <p><strong>3. Synchronized Manual Bookings:</strong> If a customer books on WhatsApp, Phone, or Email, enter it in the corresponding Booking Desk tab—seats are locked atomically so they can never be double-booked online.</p>
          </div>
        </div>
      )}
    </div>
  );
};
