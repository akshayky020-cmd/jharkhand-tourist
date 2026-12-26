import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Download,
  CheckCircle2,
  XCircle,
  MessageSquareWarning,
  Upload,
  Plus,
  Trash2,
  Eye,
  X,
  Wifi,
  ShieldCheck,
  QrCode,
} from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '../../Services/api.ts';
import { generateUpiQrDataUrl } from '../../Services/ticketPdf.ts';
import { useApp } from '../../Context/AppContext.tsx';
import type {
  BusItem,
  CouponInfo,
  PaymentGatewayItem,
  PaymentLedgerItem,
  QrPaymentSettings,
  QrPaymentSubmissionItem,
  RouteItem,
} from '../../Services/types.ts';
import { downloadCsvFile, type AdminReportData, type AdminSectionId } from '../Types/adminTypes.ts';

function formatQrHoldTime(iso?: string): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return '';
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function isQrHoldPast(iso?: string): boolean {
  return Boolean(iso && Number.isFinite(Date.parse(iso)) && Date.parse(iso) <= Date.now());
}

function formatQrStatusLabel(status: string): string {
  if (status === 'pending_review') return 'Pending';
  if (status === 'more_info_requested') return 'Info Requested';
  if (status === 'approved') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  return status.replace(/_/g, ' ');
}

interface AdminFinanceSectionProps {
  section: 'payments' | 'payment-gateways' | 'qr-settings' | 'coupons' | 'reports';
  payments: PaymentLedgerItem[];
  gateways: PaymentGatewayItem[];
  qrSettings: QrPaymentSettings;
  qrPayments: QrPaymentSubmissionItem[];
  coupons: CouponInfo[];
  routes: RouteItem[];
  buses: BusItem[];
  reports: AdminReportData;
  onRefresh: () => Promise<void>;
  onLoadReportsRange: (from: string, to: string) => Promise<void>;
  onNavigate: (sec: AdminSectionId) => void;
}

export const AdminFinanceSection: React.FC<AdminFinanceSectionProps> = ({
  section,
  payments,
  gateways,
  qrSettings,
  qrPayments,
  coupons,
  routes,
  buses,
  reports,
  onRefresh,
  onLoadReportsRange,
  onNavigate,
}) => {
  const { refreshBootstrap } = useApp();
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Payments Ledger filter
  const [paySearch, setPaySearch] = useState('');
  const [payStatusFilter, setPayStatusFilter] = useState('all');

  // QR Settings Form
  const [qrForm, setQrForm] = useState<QrPaymentSettings>(qrSettings);
  const [generatedQrPreview, setGeneratedQrPreview] = useState('');
  const [qrQueueFilter, setQrQueueFilter] = useState<'all' | 'pending_review' | 'approved' | 'rejected' | 'more_info_requested'>('all');
  const [qrSearch, setQrSearch] = useState('');
  const [qrAdminNotes, setQrAdminNotes] = useState<Record<number, string>>({});
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);

  // Coupon Form
  const [cpCode, setCpCode] = useState('');
  const [cpDesc, setCpDesc] = useState('');
  const [cpType, setCpType] = useState<'percent' | 'flat'>('percent');
  const [cpVal, setCpVal] = useState(10);
  const [cpMax, setCpMax] = useState(300);
  const [cpMinFare, setCpMinFare] = useState(500);
  const [cpStartDate, setCpStartDate] = useState('');
  const [cpExpiresAt, setCpExpiresAt] = useState('');
  const [cpUsageLimit, setCpUsageLimit] = useState(0);
  const [cpRouteId, setCpRouteId] = useState<string>('');
  const [cpBusId, setCpBusId] = useState<string>('');

  // Reports Date Filter
  const [repFrom, setRepFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [repTo, setRepTo] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    setQrForm(qrSettings);
  }, [qrSettings]);

  useEffect(() => {
    if (qrForm.upiId.includes('@')) {
      generateUpiQrDataUrl(qrForm.upiId, qrForm.displayName, 1000)
        .then(setGeneratedQrPreview)
        .catch(() => setGeneratedQrPreview(''));
    } else {
      setGeneratedQrPreview('');
    }
  }, [qrForm.upiId, qrForm.displayName]);

  const notify = (msg: string) => {
    setErrorMsg('');
    setStatusMsg(msg);
  };
  const fail = (err: unknown) => {
    setStatusMsg('');
    setErrorMsg(err instanceof Error ? err.message : 'Operation failed');
  };

  const filteredPayments = useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (payStatusFilter !== 'all' && p.status !== payStatusFilter) return false;
      if (q) {
        const hay = `${p.bookingCode || ''} ${p.passengerName || ''} ${p.gatewayRef} ${p.method}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [payments, paySearch, payStatusFilter]);

  const filteredQrPayments = useMemo(() => {
    const q = qrSearch.trim().toLowerCase();
    return qrPayments.filter((item) => {
      if (qrQueueFilter !== 'all' && item.status !== qrQueueFilter) return false;
      if (q) {
        const hay = `${item.bookingCode} ${item.passengerName} ${item.passengerPhone} ${item.utrReference}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [qrPayments, qrQueueFilter, qrSearch]);

  const handleUploadQrImage = (file: File) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      fail(new Error('Unsupported QR image format. Upload a PNG, JPG, or WEBP image.'));
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      fail(new Error('QR image must be smaller than 6 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => fail(new Error('Unable to read the selected QR image.'));
    reader.onload = async () => {
      try {
        const res = await apiFetch<{ url: string }>('/api/admin/upload-photo', {
          method: 'POST',
          body: JSON.stringify({ filename: `merchant_qr_${file.name}`, dataUrl: String(reader.result) }),
        });
        setQrForm((prev) => ({ ...prev, qrImageUrl: res.url }));
        notify('QR Code image uploaded. Review the preview, then click "Save QR Payment Settings" to publish.');
      } catch (err) {
        fail(err);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveQrSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    setErrorMsg('');
    try {
      await apiFetch('/api/admin/qr-settings', {
        method: 'PATCH',
        body: JSON.stringify(qrForm),
      });
      await onRefresh();
      await refreshBootstrap();
      notify(
        qrForm.enabled
          ? 'Manual QR Payment Settings saved and enabled for customer checkout.'
          : 'Manual QR Payment Settings saved. Manual QR Payment is disabled for customer checkout.'
      );
    } catch (err) {
      fail(err);
    }
  };

  const handleVerifyQrAction = async (item: QrPaymentSubmissionItem, action: 'approve' | 'reject' | 'request_info') => {
    setStatusMsg('');
    setErrorMsg('');
    try {
      const notes = qrAdminNotes[item.id] ?? item.adminNotes ?? '';
      await apiFetch(`/api/admin/qr-payments/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action, adminNotes: notes }),
      });
      setQrAdminNotes((prev) => ({ ...prev, [item.id]: '' }));
      await onRefresh();
      notify(
        action === 'approve'
          ? `Approved UTR ${item.utrReference} — Booking ${item.bookingCode} is now Confirmed & Paid.`
          : action === 'reject'
          ? `Rejected UTR ${item.utrReference} — Booking ${item.bookingCode} cancelled and seats released.`
          : `Requested updated UTR/screenshot from passenger for ${item.bookingCode}.`
      );
    } catch (err) {
      fail(err);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: cpCode,
          description: cpDesc,
          discountType: cpType,
          discountValue: Number(cpVal),
          maxDiscount: Number(cpMax),
          minFare: Number(cpMinFare),
          startDate: cpStartDate,
          expiresAt: cpExpiresAt,
          usageLimit: Number(cpUsageLimit || 0),
          routeId: cpRouteId ? Number(cpRouteId) : null,
          busId: cpBusId ? Number(cpBusId) : null,
        }),
      });
      setCpCode('');
      setCpDesc('');
      await onRefresh();
      notify('Promotional offer coupon created.');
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

      {/* PAGE: PAYMENT MANAGEMENT LEDGER */}
      {section === 'payments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
            <div className="flex w-full sm:flex-1 flex-wrap items-center gap-2.5 min-w-0">
              <div className="relative w-full sm:min-w-[220px] sm:flex-1">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  value={paySearch}
                  onChange={(e) => setPaySearch(e.target.value)}
                  placeholder="Search Booking ID, Passenger, Gateway Ref / UTR..."
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
                />
              </div>
              <select
                value={payStatusFilter}
                onChange={(e) => setPayStatusFilter(e.target.value)}
                className="min-h-[40px] w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
              >
                <option value="all">All Payment Statuses</option>
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
                <option value="refund_pending">Refund Pending</option>
                <option value="refunded">Refunded</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('qr-settings')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-800 px-3.5 text-xs font-bold text-white hover:bg-blue-900"
            >
              <QrCode className="h-3.5 w-3.5" /> Manual QR Payment Settings
            </button>
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  `payments_${new Date().toISOString().slice(0, 10)}.csv`,
                  ['Booking ID', 'Passenger', 'Method', 'Gateway/UTR Ref', 'Amount', 'Status', 'Server Verified', 'Date'],
                  filteredPayments.map((p) => [
                    p.bookingCode || '',
                    p.passengerName || '',
                    p.method,
                    p.gatewayRef,
                    p.amount,
                    p.status,
                    p.verifiedOnServer ? 'Yes' : 'No',
                    p.createdAt,
                  ])
                )
              }
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Export Ledger CSV
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Booking ID</th>
                  <th className="px-4 py-3">Passenger</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Transaction / UTR Ref</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPayments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">{p.bookingCode}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{p.passengerName}</td>
                    <td className="px-4 py-3 uppercase text-slate-600">{p.method.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3 font-mono text-slate-700">{p.gatewayRef || '-'}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                      ₹{p.amount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-semibold uppercase">
                      <span
                        className={
                          p.status === 'paid'
                            ? 'text-emerald-700'
                            : p.status === 'failed'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }
                      >
                        {p.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {p.verifiedOnServer ? 'Server Verified' : 'Awaiting Verification'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {p.status === 'pending' && (
                        p.method === 'qr_code' || p.method === 'bank_transfer' ? (
                          <button
                            type="button"
                            onClick={() => onNavigate('qr-settings')}
                            className="rounded bg-blue-800 px-2.5 py-1 font-semibold text-white hover:bg-blue-900"
                          >
                            Review UTR
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await apiFetch(`/api/admin/bookings/${p.bookingId}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ paymentStatus: 'paid', bookingStatus: 'confirmed' }),
                                });
                                await onRefresh();
                                notify(`Marked ${p.bookingCode} as Paid.`);
                              } catch (err) {
                                fail(err);
                              }
                            }}
                            className="rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white hover:bg-emerald-800"
                          >
                            Mark Paid
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PAGE: PAYMENT GATEWAY SETTINGS */}
      {section === 'payment-gateways' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
            Configure live and sandbox gateways. API Secrets and Webhook Secrets are stored exclusively on the backend and returned masked (<span className="font-mono">••••••••</span>). Leave secret inputs blank to preserve existing credentials.
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {gateways.map((gw) => (
              <GatewayConfigCard
                key={gw.id}
                gateway={gw}
                onSaved={async (msg) => {
                  await onRefresh();
                  await refreshBootstrap();
                  notify(msg);
                }}
                onError={fail}
              />
            ))}
          </div>
        </div>
      )}

      {/* PAGE: MANUAL QR PAYMENT SETTINGS & UTR VERIFICATION QUEUE */}
      {section === 'qr-settings' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_0.9fr]">
            <form onSubmit={handleSaveQrSettings} className="min-w-0 space-y-3.5 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Manual QR Payment Settings</h3>
                  <p className="text-xs text-slate-500">
                    Configure personal UPI QR, exact fare limits, enable/disable checkout &amp; verify submitted UTR payments.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={qrForm.enabled}
                    onChange={(e) => setQrForm({ ...qrForm, enabled: e.target.checked })}
                    className="h-4 w-4"
                  />
                  Enable Manual QR Payment
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Merchant UPI ID (VPA)</label>
                  <input
                    required={qrForm.enabled}
                    value={qrForm.upiId}
                    onChange={(e) => setQrForm({ ...qrForm, upiId: e.target.value })}
                    placeholder="merchant@sbi"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Merchant Display Name</label>
                  <input
                    required
                    value={qrForm.displayName}
                    onChange={(e) => setQrForm({ ...qrForm, displayName: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Min Fare Amount (₹)</label>
                  <input
                    type="number"
                    min={1}
                    value={qrForm.minAmount}
                    onChange={(e) => setQrForm({ ...qrForm, minAmount: Number(e.target.value) })}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Max Fare Amount (₹)</label>
                  <input
                    type="number"
                    min={100}
                    value={qrForm.maxAmount}
                    onChange={(e) => setQrForm({ ...qrForm, maxAmount: Number(e.target.value) })}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Personal UPI QR Code Image (PNG/JPG/WEBP, max 6 MB — upload/replace; leave blank for dynamic amount UPI QR)</label>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100">
                    <Upload className="h-3.5 w-3.5" /> Upload / Replace QR Image
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadQrImage(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    value={qrForm.qrImageUrl}
                    onChange={(e) => setQrForm({ ...qrForm, qrImageUrl: e.target.value })}
                    placeholder="/uploads/... or leave empty for dynamic UPI QR"
                    className="min-h-[40px] w-full sm:w-auto sm:flex-1 min-w-0 rounded-lg border border-slate-300 px-3 text-xs"
                  />
                  {qrForm.qrImageUrl && (
                    <button
                      type="button"
                      onClick={() => setQrForm({ ...qrForm, qrImageUrl: '' })}
                      className="text-xs font-semibold text-red-700 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Passenger Payment Instructions</label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={qrForm.instructions}
                  onChange={(e) => setQrForm({ ...qrForm, instructions: e.target.value })}
                  placeholder="Shown to customers under the QR code and UPI ID at checkout."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-950">
                <strong>Manual verification rules:</strong> UTR / Transaction Reference ID is always required; payment
                screenshot upload is optional for customers. Submitting a UTR never auto-confirms a booking. Seats stay
                pending for <strong>10 minutes</strong> awaiting an authorized admin decision; after timeout the booking
                is cancelled and seats are released.
              </div>

              <button
                type="submit"
                className="min-h-[42px] rounded-lg bg-blue-800 px-5 py-2 text-xs font-bold text-white hover:bg-blue-900"
              >
                Save QR Payment Settings
              </button>
            </form>

            {/* Live Checkout Preview Card */}
            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-4 sm:p-5 text-center space-y-2.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-blue-800">
                <QrCode className="h-4 w-4" /> Customer Checkout QR Preview
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  qrForm.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {qrForm.enabled ? 'Manual QR Payment Enabled' : 'Manual QR Payment Disabled'}
              </span>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                {qrForm.qrImageUrl ? (
                  <img src={resolveMediaUrl(qrForm.qrImageUrl)} alt="Uploaded Merchant UPI QR Preview" className="h-44 w-44 object-contain" />
                ) : generatedQrPreview ? (
                  <img src={generatedQrPreview} alt="Dynamic UPI QR Preview" className="h-44 w-44 object-contain" />
                ) : (
                  <div className="flex h-44 w-44 items-center justify-center text-xs text-slate-400">
                    Enter valid UPI ID
                  </div>
                )}
              </div>
              <div className="text-[11px] font-semibold text-slate-500">
                {qrForm.qrImageUrl ? 'Uploaded QR image (shown to customers)' : 'Dynamic UPI QR generated from UPI ID'}
              </div>
              <div className="text-sm font-bold text-slate-900">{qrForm.displayName || 'Merchant Display Name'}</div>
              <div className="font-mono text-xs text-slate-600">{qrForm.upiId || 'merchant@bank'}</div>
              <div className="text-[11px] text-slate-500">
                Verification Mode: <strong>Manual Admin UTR Approval</strong> · Exact booking fare is shown at checkout.
              </div>
            </div>
          </div>

          {/* QR Payment Verification Queue */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">Manual QR Payment Verification Queue ({filteredQrPayments.length})</h3>
                <p className="text-xs text-slate-500">
                  Review submitted UTR, amount &amp; optional screenshot. Bookings remain{' '}
                  <strong>pending admin verification</strong> and must be approved within the 10-minute seat hold.
                </p>
              </div>
              <div className="flex w-full sm:w-auto flex-wrap items-center gap-2 min-w-0">
                <input
                  value={qrSearch}
                  onChange={(e) => setQrSearch(e.target.value)}
                  placeholder="Search UTR or Booking Code..."
                  className="min-h-[38px] w-full sm:w-auto sm:flex-initial min-w-0 rounded-lg border border-slate-300 px-3 text-xs"
                />
                <select
                  value={qrQueueFilter}
                  onChange={(e) => setQrQueueFilter(e.target.value as typeof qrQueueFilter)}
                  className="min-h-[38px] w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
                >
                  <option value="all">All Submissions</option>
                  <option value="pending_review">Pending</option>
                  <option value="more_info_requested">Info Requested</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {filteredQrPayments.map((item) => (
                <div key={item.id} className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-[1.2fr_1fr_auto] lg:items-center">
                  <div className="min-w-0 space-y-1 text-xs break-words">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">{item.bookingCode}</span>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${
                          item.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.status === 'rejected'
                            ? 'bg-red-100 text-red-800'
                            : item.status === 'more_info_requested'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {formatQrStatusLabel(item.status)}
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        ₹{item.amount.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="text-slate-700">
                      {item.passengerName} · <span className="font-mono">{item.passengerPhone}</span>
                    </div>
                    <div className="font-mono text-xs font-bold text-blue-900 break-all">
                      UTR Reference: {item.utrReference}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Submitted {item.submittedAt ? item.submittedAt.slice(0, 16).replace('T', ' ') : '-'}
                      {item.reviewedBy ? ` · Reviewed by ${item.reviewedBy}` : ''}
                    </div>
                    {item.reviewedAt && (
                      <div className="text-[11px] text-slate-400">
                        Decision logged {item.reviewedAt.slice(0, 16).replace('T', ' ')}
                      </div>
                    )}
                    {item.expiresAt && (
                      <div
                        className={`text-[11px] font-semibold ${
                          isQrHoldPast(item.expiresAt) ? 'text-red-700' : 'text-amber-800'
                        }`}
                      >
                        {isQrHoldPast(item.expiresAt) ? 'Seat hold expired: ' : 'Seat hold expires: '}
                        {formatQrHoldTime(item.expiresAt)}
                      </div>
                    )}
                    {item.adminNotes && (
                      <div className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-600">
                        Admin remarks: {item.adminNotes}
                      </div>
                    )}
                  </div>

                  <div className="flex min-w-0 flex-col gap-2">
                    <input
                      value={qrAdminNotes[item.id] ?? item.adminNotes ?? ''}
                      onChange={(e) => setQrAdminNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      maxLength={500}
                      placeholder="Optional remarks / rejection reason..."
                      className="min-h-[38px] w-full rounded-lg border border-slate-300 px-3 text-xs"
                    />
                    {item.screenshotUrl && (
                      <button
                        type="button"
                        onClick={() => setProofPreviewUrl(item.screenshotUrl)}
                        className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-blue-800 hover:underline"
                      >
                        <Eye className="h-3.5 w-3.5" /> View Uploaded Screenshot Proof
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(item.status === 'pending_review' || item.status === 'more_info_requested') && !isQrHoldPast(item.expiresAt) && (
                      <button
                        type="button"
                        onClick={() => handleVerifyQrAction(item, 'approve')}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Mark Paid
                      </button>
                    )}
                    {item.status !== 'rejected' && item.status !== 'approved' && !isQrHoldPast(item.expiresAt) && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleVerifyQrAction(item, 'request_info')}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                        >
                          <MessageSquareWarning className="h-3.5 w-3.5" /> Request Info
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVerifyQrAction(item, 'reject')}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      </>
                    )}
                    {['pending_review', 'more_info_requested'].includes(item.status) && isQrHoldPast(item.expiresAt) && (
                      <span className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-700">
                        Hold expired — booking will be auto-cancelled and seats released
                      </span>
                    )}
                  </div>
                </div>
              ))}
              {filteredQrPayments.length === 0 && (
                <div className="px-4 py-6 text-center text-xs text-slate-500">
                  No QR UTR payment submissions match this filter.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PAGE: OFFERS & COUPONS */}
      {section === 'coupons' && (
        <div className="space-y-4">
          <form onSubmit={handleCreateCoupon} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 md:grid-cols-4">
            <h3 className="md:col-span-4 text-sm font-bold text-slate-900">Create Discount Coupon / Promotional Offer</h3>
            <input required placeholder="Code (e.g. RANCHI20)" value={cpCode} onChange={(e) => setCpCode(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 font-mono text-sm uppercase" />
            <input required placeholder="Short Description" value={cpDesc} onChange={(e) => setCpDesc(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm md:col-span-2" />
            <select value={cpType} onChange={(e) => setCpType(e.target.value as 'percent' | 'flat')} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="percent">Percentage (%)</option>
              <option value="flat">Flat Amount (₹)</option>
            </select>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-500">Discount Value</label>
              <input type="number" required min={1} value={cpVal} onChange={(e) => setCpVal(Number(e.target.value))} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-500">Max Discount (₹)</label>
              <input type="number" min={0} value={cpMax} onChange={(e) => setCpMax(Number(e.target.value))} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-500">Min Fare (₹)</label>
              <input type="number" min={0} value={cpMinFare} onChange={(e) => setCpMinFare(Number(e.target.value))} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-500">Usage Limit (0 = Unlimited)</label>
              <input type="number" min={0} value={cpUsageLimit} onChange={(e) => setCpUsageLimit(Number(e.target.value))} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-500">Start Date (Optional)</label>
              <input type="date" value={cpStartDate} onChange={(e) => setCpStartDate(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-xs" />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-500">Expiry Date (Optional)</label>
              <input type="date" value={cpExpiresAt} onChange={(e) => setCpExpiresAt(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-xs" />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-500">Specific Route (Optional)</label>
              <select value={cpRouteId} onChange={(e) => setCpRouteId(e.target.value)} className="mt-1 min-h-[40px] w-full max-w-full rounded-lg border border-slate-300 bg-white px-2 text-xs">
                <option value="">All Routes</option>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>{r.code} · {r.name}</option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-500">Specific Bus (Optional)</label>
              <select value={cpBusId} onChange={(e) => setCpBusId(e.target.value)} className="mt-1 min-h-[40px] w-full max-w-full rounded-lg border border-slate-300 bg-white px-2 text-xs">
                <option value="">All Buses</option>
                {buses.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div className="md:col-span-4">
              <button type="submit" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-800 px-5 text-xs font-bold text-white hover:bg-blue-900">
                <Plus className="h-4 w-4" /> Create Coupon
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Discount</th>
                  <th className="px-4 py-3">Validity</th>
                  <th className="px-4 py-3 text-right">Usage</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {coupons.map((cp) => (
                  <tr key={cp.code}>
                    <td className="px-4 py-3 font-mono font-bold text-blue-900">{cp.code}</td>
                    <td className="px-4 py-3 text-slate-700">{cp.description}</td>
                    <td className="px-4 py-3 font-mono">
                      {cp.discountType === 'percent' ? `${cp.discountValue}% (max ₹${cp.maxDiscount})` : `₹${cp.discountValue} flat`} · min ₹{cp.minFare}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                      {cp.startDate || 'Any'} → {cp.expiresAt || 'No expiry'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {cp.usedCount || 0} / {cp.usageLimit && cp.usageLimit > 0 ? cp.usageLimit : '∞'}
                    </td>
                    <td className="px-4 py-3 font-semibold">{cp.isActive !== false ? 'Active' : 'Disabled'}</td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/coupons/${cp.code}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ isActive: cp.isActive === false }),
                            });
                            await onRefresh();
                          } catch (err) {
                            fail(err);
                          }
                        }}
                        className="rounded border border-slate-300 px-2 py-1 font-semibold"
                      >
                        {cp.isActive !== false ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/coupons/${cp.code}`, { method: 'DELETE' });
                            await onRefresh();
                            notify(`Deleted coupon ${cp.code}.`);
                          } catch (err) {
                            fail(err);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 font-semibold text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PAGE: REPORTS & ANALYTICS */}
      {section === 'reports' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-semibold text-slate-600">Date Range:</label>
              <input
                type="date"
                value={repFrom}
                onChange={(e) => setRepFrom(e.target.value)}
                className="min-h-[38px] rounded-lg border border-slate-300 px-2.5 font-mono text-xs"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={repTo}
                onChange={(e) => setRepTo(e.target.value)}
                className="min-h-[38px] rounded-lg border border-slate-300 px-2.5 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => onLoadReportsRange(repFrom, repTo)}
                className="min-h-[38px] rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Apply Range
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadCsvFile(
                    `route_performance_${repFrom}_${repTo}.csv`,
                    ['Route Code', 'Route Name', 'Total Bookings', 'Total Revenue (INR)'],
                    reports.byRoute.map((r) => [r.routeCode, r.routeName, r.totalBookings, r.totalRevenue])
                  )
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Export Route CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCsvFile(
                    `daily_revenue_summary_${repFrom}_${repTo}.csv`,
                    ['Date', 'Bookings', 'Cancelled', 'Paid Revenue (INR)', 'Refunds (INR)'],
                    (reports.dailySummary || []).map((d) => [d.date, d.bookings, d.cancelledCount, d.paidRevenue, d.refunds])
                  )
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-800 px-3 text-xs font-semibold text-white hover:bg-blue-900"
              >
                <Download className="h-3.5 w-3.5" /> Export Daily Revenue CSV
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Channel Revenue Breakdown</h3>
              <div className="mt-3 divide-y divide-slate-100 text-xs">
                {reports.byChannel.map((c) => (
                  <div key={c.channel} className="flex justify-between py-2">
                    <span className="font-semibold capitalize text-slate-700">{c.channel}</span>
                    <span className="font-mono tabular-nums">{c.bookings} bookings · ₹{Number(c.revenue).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Payment Method Breakdown</h3>
              <div className="mt-3 divide-y divide-slate-100 text-xs">
                {reports.byPaymentMethod.map((pm) => (
                  <div key={pm.method} className="flex justify-between py-2">
                    <span className="font-semibold uppercase text-slate-700">{pm.method.replace(/_/g, ' ')}</span>
                    <span className="font-mono tabular-nums">{pm.count} txns · ₹{Number(pm.amount).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3 sm:px-5">
              <h3 className="text-sm font-bold text-slate-900">Daily Revenue &amp; Refund Summary</h3>
            </div>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5 text-right">Bookings</th>
                  <th className="px-4 py-2.5 text-right">Cancelled</th>
                  <th className="px-4 py-2.5 text-right">Paid Revenue</th>
                  <th className="px-4 py-2.5 text-right">Refunds</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(reports.dailySummary || []).map((d) => (
                  <tr key={d.date}>
                    <td className="px-4 py-2.5 font-mono font-semibold">{d.date}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{d.bookings}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-700">{d.cancelledCount}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-emerald-700">
                      ₹{Number(d.paidRevenue).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      ₹{Number(d.refunds).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3 sm:px-5">
              <h3 className="text-sm font-bold text-slate-900">Route-Wise Performance Report</h3>
            </div>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Route Name</th>
                  <th className="px-4 py-2.5 text-right">Bookings</th>
                  <th className="px-4 py-2.5 text-right">Total Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.byRoute.map((r) => (
                  <tr key={r.routeCode}>
                    <td className="px-4 py-2.5 font-mono font-semibold">{r.routeCode}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{r.routeName}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.totalBookings}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums">
                      ₹{Number(r.totalRevenue).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {/* Screenshot Preview Modal */}
      {proofPreviewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-2.5 sm:p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl">
            <button
              type="button"
              onClick={() => setProofPreviewUrl(null)}
              className="absolute right-3 top-3 rounded-lg bg-white/90 p-1.5 text-slate-700 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="mb-2 pr-8 text-xs font-bold text-slate-700">Customer Uploaded Payment Screenshot</div>
            <img src={resolveMediaUrl(proofPreviewUrl)} alt="Payment proof" className="mx-auto max-h-[75vh] w-full rounded-lg object-contain" />
          </div>
        </div>
      )}
    </div>
  );
};

const GatewayConfigCard: React.FC<{
  gateway: PaymentGatewayItem;
  onSaved: (msg: string) => Promise<void>;
  onError: (err: unknown) => void;
}> = ({ gateway, onSaved, onError }) => {
  const [enabled, setEnabled] = useState(gateway.enabled);
  const [mode, setMode] = useState<'test' | 'live'>(gateway.mode);
  const [merchantId, setMerchantId] = useState(gateway.merchantId);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiSecretInput, setApiSecretInput] = useState('');
  const [webhookSecretInput, setWebhookSecretInput] = useState('');
  const [upiVpa, setUpiVpa] = useState(gateway.upiVpa);
  const [bankAccountName, setBankAccountName] = useState(gateway.bankAccountName);
  const [bankAccountNumberInput, setBankAccountNumberInput] = useState('');
  const [bankIfsc, setBankIfsc] = useState(gateway.bankIfsc);
  const [bankName, setBankName] = useState(gateway.bankName);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setEnabled(gateway.enabled);
    setMode(gateway.mode);
    setMerchantId(gateway.merchantId);
    setUpiVpa(gateway.upiVpa);
    setBankAccountName(gateway.bankAccountName);
    setBankIfsc(gateway.bankIfsc);
    setBankName(gateway.bankName);
  }, [gateway]);

  const handleSave = async () => {
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        enabled,
        mode,
        merchantId,
        upiVpa,
        bankAccountName,
        bankIfsc,
        bankName,
      };
      if (apiKeyInput.trim()) payload.apiKey = apiKeyInput.trim();
      if (apiSecretInput.trim()) payload.apiSecret = apiSecretInput.trim();
      if (webhookSecretInput.trim()) payload.webhookSecret = webhookSecretInput.trim();
      if (bankAccountNumberInput.trim()) payload.bankAccountNumber = bankAccountNumberInput.trim();

      await apiFetch(`/api/admin/payment-gateways/${gateway.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setApiKeyInput('');
      setApiSecretInput('');
      setWebhookSecretInput('');
      setBankAccountNumberInput('');
      await onSaved(`${gateway.name} settings saved (${mode.toUpperCase()} mode).`);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; status: string; message: string }>('/api/admin/payment-gateways/test', {
        method: 'POST',
        body: JSON.stringify({ id: gateway.id }),
      });
      await onSaved(`${gateway.name}: ${res.message}`);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-3.5">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-blue-700" />
            <h3 className="text-sm font-bold text-slate-900">{gateway.name}</h3>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Status:{' '}
            <strong
              className={
                gateway.connectionStatus === 'connected'
                  ? 'text-emerald-700'
                  : gateway.connectionStatus === 'sandbox'
                  ? 'text-blue-700'
                  : gateway.connectionStatus === 'error'
                  ? 'text-red-700'
                  : 'text-slate-600'
              }
            >
              {gateway.connectionStatus.toUpperCase()}
            </strong>
            {gateway.lastTestMessage ? ` · ${gateway.lastTestMessage}` : ''}
          </div>
        </div>
        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4" />
          Enabled
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 text-xs">
        <div>
          <label className="block font-semibold text-slate-600">Environment Mode</label>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as 'test' | 'live')}
            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 font-semibold"
          >
            <option value="test">Test / Sandbox</option>
            <option value="live">Live Production</option>
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-600">Merchant ID</label>
          <input
            value={merchantId}
            onChange={(e) => setMerchantId(e.target.value)}
            placeholder="Merchant ID"
            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-2.5 font-mono"
          />
        </div>

        {(gateway.id === 'razorpay' || gateway.id === 'custom_gateway') && (
          <>
            <div>
              <label className="block font-semibold text-slate-600">
                API Key ({gateway.maskedApiKey || 'Not set'})
              </label>
              <input
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={gateway.hasApiKey ? 'Leave blank to keep existing' : 'Enter API Key'}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-2.5 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600">
                API Secret ({gateway.maskedApiSecret || 'Not set'})
              </label>
              <input
                type="password"
                value={apiSecretInput}
                onChange={(e) => setApiSecretInput(e.target.value)}
                placeholder={gateway.hasApiSecret ? '•••••••• (unchanged)' : 'Enter API Secret'}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-2.5 font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600">
                Webhook Secret ({gateway.maskedWebhookSecret || 'Not set'})
              </label>
              <input
                type="password"
                value={webhookSecretInput}
                onChange={(e) => setWebhookSecretInput(e.target.value)}
                placeholder={gateway.hasWebhookSecret ? '•••••••• (unchanged)' : 'Enter Webhook Signing Secret'}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-2.5 font-mono"
              />
            </div>
          </>
        )}

        {(gateway.id === 'upi' || gateway.id === 'qr_code') && (
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-600">Merchant UPI VPA</label>
            <input
              value={upiVpa}
              onChange={(e) => setUpiVpa(e.target.value)}
              placeholder="merchant@upi"
              className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-2.5 font-mono"
            />
          </div>
        )}

        {gateway.id === 'bank_transfer' && (
          <>
            <div>
              <label className="block font-semibold text-slate-600">Account Holder Name</label>
              <input
                value={bankAccountName}
                onChange={(e) => setBankAccountName(e.target.value)}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-2.5"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600">
                Account No. ({gateway.bankAccountNumberMasked || 'Not set'})
              </label>
              <input
                value={bankAccountNumberInput}
                onChange={(e) => setBankAccountNumberInput(e.target.value)}
                placeholder="Enter new account no."
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-2.5 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600">Bank Name</label>
              <input
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-2.5"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600">IFSC Code</label>
              <input
                value={bankIfsc}
                onChange={(e) => setBankIfsc(e.target.value)}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-2.5 font-mono uppercase"
              />
            </div>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
        <button
          type="button"
          disabled={busy}
          onClick={handleTest}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <Wifi className="h-3.5 w-3.5 text-blue-700" /> Test Connection
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleSave}
          className="min-h-[36px] rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
        >
          {busy ? 'Saving...' : 'Save Gateway'}
        </button>
      </div>
    </div>
  );
};
