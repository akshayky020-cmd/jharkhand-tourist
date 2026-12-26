import React, { useEffect, useMemo, useState } from 'react';
import {
  Send,
  Plus,
  Trash2,
  Download,
  Upload,
  Eye,
  X,
  Star,
  Shield,
  LogOut,
  KeyRound,
  Globe,
  FileText,
  History,
  RotateCcw,
  CheckCircle2,
  Scale,
  ShieldAlert,
  AlertTriangle,
  Activity,
} from 'lucide-react';
import { apiFetch, getAuthToken, resolveApiUrl } from '../../Services/api.ts';
import { useApp } from '../../Context/AppContext.tsx';
import { interpolatePolicyText, PolicyRichContent } from '../../Components/LegalPageView.tsx';
import type {
  ActiveSessionItem,
  AuditLogItem,
  BookingItem,
  BusReviewAdminItem,
  LanguageItem,
  LegalDocCategory,
  LegalDocStatus,
  LegalDocumentItem,
  LegalDocumentVersionItem,
  LoginHistoryItem,
  NotificationItem,
  PolicyAcceptanceItem,
  SecurityEventItem,
  SeoSettings,
  SiteSettings,
  SupportTicketItem,
  UserRole,
  WebsiteCmsSettings,
} from '../../Services/types.ts';
import type { AdminUserRow } from '../Types/adminTypes.ts';

interface AdminWebsiteStaffSectionProps {
  section:
    | 'passengers'
    | 'reviews'
    | 'support'
    | 'notifications'
    | 'website'
    | 'seo'
    | 'staff'
    | 'settings'
    | 'security'
    | 'security-activity'
    | 'profile';
  users: AdminUserRow[];
  bookings: BookingItem[];
  reviews: BusReviewAdminItem[];
  supportTickets: SupportTicketItem[];
  notifications: NotificationItem[];
  languages: LanguageItem[];
  websiteCms: WebsiteCmsSettings;
  seo: SeoSettings;
  loginHistory: LoginHistoryItem[];
  auditLogs: AuditLogItem[];
  securityEvents?: SecurityEventItem[];
  activeSessions?: ActiveSessionItem[];
  onRefresh: () => Promise<void>;
}

const ALL_PERMISSION_MODULES = [
  { key: 'bookings', label: 'Bookings' },
  { key: 'fleet', label: 'Buses & Operators' },
  { key: 'routes', label: 'Routes & Points' },
  { key: 'seats', label: 'Seat Holds' },
  { key: 'passengers', label: 'Passengers' },
  { key: 'payments', label: 'Payments' },
  { key: 'payment_gateways', label: 'Gateways' },
  { key: 'qr', label: 'QR & UTR Verify' },
  { key: 'coupons', label: 'Coupons' },
  { key: 'refunds', label: 'Refunds' },
  { key: 'cancellations', label: 'Cancellations' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'support', label: 'Support' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'cms', label: 'Website CMS' },
  { key: 'seo', label: 'SEO' },
  { key: 'reports', label: 'Reports' },
  { key: 'staff', label: 'Staff & Roles' },
  { key: 'settings', label: 'Settings' },
  { key: 'security', label: 'Security' },
];

export const AdminWebsiteStaffSection: React.FC<AdminWebsiteStaffSectionProps> = ({
  section,
  users,
  bookings,
  reviews,
  supportTickets,
  notifications,
  languages,
  websiteCms,
  seo,
  loginHistory,
  auditLogs,
  securityEvents = [],
  activeSessions = [],
  onRefresh,
}) => {
  const { settings, user: currentUser, setSessionUser, logout, refreshBootstrap } = useApp();
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [secSeverityFilter, setSecSeverityFilter] = useState<'all' | 'critical' | 'warning' | 'info'>('all');
  const [revokingSid, setRevokingSid] = useState<string | null>(null);

  // Passenger detail drawer
  const [passSearch, setPassSearch] = useState('');
  const [inspectPassenger, setInspectPassenger] = useState<AdminUserRow | null>(null);
  const [passengerForm, setPassengerForm] = useState<{ name: string; email: string; phone: string } | null>(null);

  // Support ticket response notes
  const [supportFilter, setSupportFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');
  const [ticketNotes, setTicketNotes] = useState<Record<number, string>>({});

  // Notification dispatch
  const [notifChannel, setNotifChannel] = useState<'sms' | 'whatsapp' | 'email' | 'in_app'>('sms');
  const [notifRecipient, setNotifRecipient] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');

  // Website CMS form + Legal Policies CMS
  const [cmsForm, setCmsForm] = useState<WebsiteCmsSettings>(websiteCms);
  const [cmsSubTab, setCmsSubTab] = useState<'homepage' | 'legal' | 'consents'>('homepage');
  const [legalDocsList, setLegalDocsList] = useState<LegalDocumentItem[]>([]);
  const [legalCategoryFilter, setLegalCategoryFilter] = useState<'all' | LegalDocCategory>('all');
  const [selectedLegalSlug, setSelectedLegalSlug] = useState<string>('terms');
  const [legalForm, setLegalForm] = useState<{
    title: string;
    summary: string;
    content: string;
    effectiveDate: string;
    status: LegalDocStatus;
    seoTitle: string;
    seoDescription: string;
    changeNote: string;
  }>({
    title: '',
    summary: '',
    content: '',
    effectiveDate: '',
    status: 'published',
    seoTitle: '',
    seoDescription: '',
    changeNote: '',
  });
  const [legalVersions, setLegalVersions] = useState<LegalDocumentVersionItem[]>([]);
  const [legalPreviewOpen, setLegalPreviewOpen] = useState(false);
  const [legalSaving, setLegalSaving] = useState(false);
  const [policyAcceptances, setPolicyAcceptances] = useState<PolicyAcceptanceItem[]>([]);

  // SEO form
  const [seoForm, setSeoForm] = useState<SeoSettings>(seo);

  // Staff creation
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPass, setStaffPass] = useState('');
  const [staffRole, setStaffRole] = useState<UserRole>('operator');

  // General Settings + Language Management
  const [brandForm, setBrandForm] = useState<SiteSettings>(settings);
  const [selectedLangCode, setSelectedLangCode] = useState('hi');
  const [editingTranslations, setEditingTranslations] = useState<Record<string, string> | null>(null);
  const [newLangCode, setNewLangCode] = useState('');
  const [newLangName, setNewLangName] = useState('');
  const [newLangNative, setNewLangNative] = useState('');

  // Security / Profile password & profile edit
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [profileName, setProfileName] = useState(currentUser?.name || '');
  const [profileEmail, setProfileEmail] = useState(currentUser?.email || '');

  useEffect(() => {
    setCmsForm(websiteCms);
  }, [websiteCms]);
  useEffect(() => {
    setSeoForm(seo);
  }, [seo]);
  useEffect(() => {
    setBrandForm(settings);
  }, [settings]);
  useEffect(() => {
    if (currentUser) {
      setProfileName(currentUser.name);
      setProfileEmail(currentUser.email);
    }
  }, [currentUser]);

  const loadLegalCmsData = async (slugToKeep?: string) => {
    try {
      const [docsRes, accRes] = await Promise.all([
        apiFetch<{ legalDocs: LegalDocumentItem[] }>('/api/admin/legal-docs'),
        apiFetch<{ acceptances: PolicyAcceptanceItem[] }>('/api/admin/policy-acceptances'),
      ]);
      setLegalDocsList(docsRes.legalDocs || []);
      setPolicyAcceptances(accRes.acceptances || []);
      const targetSlug = slugToKeep || selectedLegalSlug || docsRes.legalDocs?.[0]?.slug || 'terms';
      const targetDoc = docsRes.legalDocs.find((d) => d.slug === targetSlug) || docsRes.legalDocs[0];
      if (targetDoc) {
        setSelectedLegalSlug(targetDoc.slug);
        setLegalForm({
          title: targetDoc.title,
          summary: targetDoc.summary,
          content: targetDoc.content,
          effectiveDate: targetDoc.effectiveDate,
          status: targetDoc.status,
          seoTitle: targetDoc.seoTitle,
          seoDescription: targetDoc.seoDescription,
          changeNote: '',
        });
        const verRes = await apiFetch<{ versions: LegalDocumentVersionItem[] }>(
          `/api/admin/legal-docs/${targetDoc.slug}/versions`
        );
        setLegalVersions(verRes.versions || []);
      }
    } catch {
      // ignore if user lacks cms permission
    }
  };

  useEffect(() => {
    if (section === 'website') {
      loadLegalCmsData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  const handleSelectLegalSlug = async (slug: string) => {
    setSelectedLegalSlug(slug);
    const found = legalDocsList.find((d) => d.slug === slug);
    if (found) {
      setLegalForm({
        title: found.title,
        summary: found.summary,
        content: found.content,
        effectiveDate: found.effectiveDate,
        status: found.status,
        seoTitle: found.seoTitle,
        seoDescription: found.seoDescription,
        changeNote: '',
      });
    }
    try {
      const verRes = await apiFetch<{ versions: LegalDocumentVersionItem[] }>(`/api/admin/legal-docs/${slug}/versions`);
      setLegalVersions(verRes.versions || []);
    } catch {
      setLegalVersions([]);
    }
  };

  const notify = (msg: string) => {
    setErrorMsg('');
    setStatusMsg(msg);
  };
  const fail = (err: unknown) => {
    setStatusMsg('');
    setErrorMsg(err instanceof Error ? err.message : 'Operation failed');
  };

  const passengers = useMemo(() => {
    const q = passSearch.trim().toLowerCase();
    return users
      .filter((u) => u.role === 'customer')
      .filter((u) => !q || `${u.name} ${u.phone} ${u.email}`.toLowerCase().includes(q));
  }, [users, passSearch]);

  const staffList = useMemo(() => users.filter((u) => u.role !== 'customer'), [users]);

  const filteredTickets = useMemo(
    () => supportTickets.filter((t) => supportFilter === 'all' || t.status === supportFilter),
    [supportTickets, supportFilter]
  );

  const handleUploadAsset = (file: File, onUrl: (url: string) => void) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiFetch<{ url: string }>('/api/admin/upload-photo', {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, dataUrl: String(reader.result) }),
        });
        onUrl(res.url);
        notify('Media asset uploaded. Click Save to apply.');
      } catch (err) {
        fail(err);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadBackup = async () => {
    try {
      const token = getAuthToken();
      const res = await fetch(resolveApiUrl('/api/admin/backup'), {
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) throw new Error('Backup download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jharkhand_tourist_backup_${new Date().toISOString().slice(0, 10)}.jsonl`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Live MongoDB Atlas database snapshot downloaded.');
    } catch (err) {
      fail(err);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ ok: boolean; token?: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (res.token && currentUser) {
        setSessionUser(res.token, currentUser);
      }
      setCurrentPassword('');
      setNewPassword('');
      notify('Password updated securely and prior sessions invalidated.');
    } catch (err) {
      fail(err);
    }
  };

  const activeLang = languages.find((l) => l.code === selectedLangCode) || languages[0];
  const currentTranslationMap = editingTranslations || activeLang?.translations || {};
  const canManageStaff = currentUser?.role === 'super_admin' || currentUser?.role === 'admin';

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

      {/* PAGE: PASSENGER MANAGEMENT */}
      {section === 'passengers' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-bold text-slate-900">Registered Passengers ({passengers.length})</h3>
            <input
              value={passSearch}
              onChange={(e) => setPassSearch(e.target.value)}
              placeholder="Search name, mobile, or email..."
              className="min-h-[38px] w-full sm:w-72 rounded-lg border border-slate-300 px-3 text-xs"
            />
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Passenger</th>
                  <th className="px-4 py-3">Mobile &amp; Email</th>
                  <th className="px-4 py-3">Auth / Lang</th>
                  <th className="px-4 py-3 text-right">Bookings</th>
                  <th className="px-4 py-3 text-right">Total Spend</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {passengers.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-900">{p.name}</td>
                    <td className="px-4 py-3">
                      <div className="font-mono">{p.phone}</div>
                      <div className="text-[11px] text-slate-500">{p.email || '-'}</div>
                    </td>
                    <td className="px-4 py-3 uppercase text-slate-600">
                      {p.authProvider} · {p.preferredLang}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">{p.bookingCount}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                      ₹{(p.totalSpend || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      <span className={p.isActive ? 'text-emerald-700' : 'text-red-700'}>
                        {p.isActive ? 'Active' : 'Blocked'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setInspectPassenger(p);
                          setPassengerForm({ name: p.name, email: p.email, phone: p.phone });
                        }}
                        className="inline-flex items-center gap-1 rounded border border-blue-200 px-2 py-1 font-semibold text-blue-800 hover:bg-blue-50"
                      >
                        <Eye className="h-3 w-3" /> History
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/users/${p.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ isActive: !p.isActive }),
                            });
                            await onRefresh();
                          } catch (err) {
                            fail(err);
                          }
                        }}
                        className="rounded border border-slate-300 px-2 py-1 font-semibold"
                      >
                        {p.isActive ? 'Block' : 'Unblock'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`Delete ${p.name}'s account? Booking records will be retained.`)) return;
                          try {
                            await apiFetch(`/api/admin/users/${p.id}`, { method: 'DELETE' });
                            if (inspectPassenger?.id === p.id) {
                              setInspectPassenger(null);
                              setPassengerForm(null);
                            }
                            await onRefresh();
                            notify('User account deleted; booking records were retained.');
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

      {/* PAGE: REVIEWS & RATINGS */}
      {section === 'reviews' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3">
            <h3 className="text-base font-bold text-slate-900">Passenger Ratings &amp; Reviews ({reviews.length})</h3>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Coach</th>
                <th className="px-4 py-3">Reviewer</th>
                <th className="px-4 py-3">Rating</th>
                <th className="px-4 py-3">Review Comment</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Moderation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reviews.map((rev) => (
                <tr key={rev.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{rev.busName}</div>
                    <div className="font-mono text-[11px] text-slate-500">{rev.registrationNumber}</div>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800">{rev.reviewerName}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-0.5 font-mono font-bold text-white">
                      <Star className="h-3 w-3 fill-current" /> {rev.rating.toFixed(1)}
                    </span>
                  </td>
                  <td className="px-4 py-3 max-w-md text-slate-700">{rev.comment || '-'}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">{rev.createdAt.slice(0, 10)}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await apiFetch(`/api/admin/reviews/${rev.id}`, { method: 'DELETE' });
                          await onRefresh();
                          notify('Review removed.');
                        } catch (err) {
                          fail(err);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </td>
                </tr>
              ))}
              {reviews.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No customer reviews posted yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* PAGE: CUSTOMER SUPPORT */}
      {section === 'support' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-bold text-slate-900">Support Desk &amp; Booking Inquiries ({filteredTickets.length})</h3>
            <select
              value={supportFilter}
              onChange={(e) => setSupportFilter(e.target.value as typeof supportFilter)}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>
          <div className="space-y-3">
            {filteredTickets.map((st) => (
              <div key={st.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-blue-800">#{st.id}</span> ·{' '}
                    <strong className="text-sm text-slate-900">{st.subject}</strong>{' '}
                    <span className="text-xs uppercase text-slate-500">via {st.channel}</span>
                  </div>
                  <select
                    value={st.status}
                    onChange={async (e) => {
                      try {
                        await apiFetch(`/api/admin/support/${st.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: e.target.value, adminNotes: ticketNotes[st.id] ?? st.adminNotes }),
                        });
                        await onRefresh();
                        notify(`Ticket #${st.id} updated.`);
                      } catch (err) {
                        fail(err);
                      }
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{st.message}</p>
                <div className="text-[11px] text-slate-500">
                  Passenger: <strong>{st.name}</strong> · <span className="font-mono">{st.phone}</span>{' '}
                  {st.email ? `· ${st.email}` : ''}
                </div>
                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-2">
                  <input
                    value={ticketNotes[st.id] ?? st.adminNotes}
                    onChange={(e) => setTicketNotes((p) => ({ ...p, [st.id]: e.target.value }))}
                    placeholder="Admin resolution notes..."
                    className="min-h-[36px] flex-1 rounded-lg border border-slate-300 px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch(`/api/admin/support/${st.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ adminNotes: ticketNotes[st.id] ?? st.adminNotes }),
                        });
                        await onRefresh();
                        notify(`Saved notes for ticket #${st.id}.`);
                      } catch (err) {
                        fail(err);
                      }
                    }}
                    className="min-h-[36px] rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white"
                  >
                    Save Note
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PAGE: NOTIFICATIONS */}
      {section === 'notifications' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch('/api/admin/notifications', {
                  method: 'POST',
                  body: JSON.stringify({
                    channel: notifChannel,
                    recipient: notifRecipient,
                    title: notifTitle,
                    message: notifMessage,
                  }),
                });
                setNotifRecipient('');
                setNotifTitle('');
                setNotifMessage('');
                await onRefresh();
                notify('Notification dispatched and logged.');
              } catch (err) {
                fail(err);
              }
            }}
            className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 md:grid-cols-3"
          >
            <h3 className="md:col-span-3 text-sm font-bold text-slate-900">Send SMS / WhatsApp / Email / In-App Alert</h3>
            <select
              value={notifChannel}
              onChange={(e) => setNotifChannel(e.target.value as typeof notifChannel)}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="sms">SMS</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="email">Email</option>
              <option value="in_app">In-App</option>
            </select>
            <input required placeholder="Phone or Email" value={notifRecipient} onChange={(e) => setNotifRecipient(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm" />
            <input required placeholder="Alert Subject" value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm" />
            <textarea required rows={2} placeholder="Message body..." value={notifMessage} onChange={(e) => setNotifMessage(e.target.value)} className="md:col-span-3 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <div>
              <button type="submit" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-800 px-4 text-xs font-bold text-white">
                <Send className="h-3.5 w-3.5" /> Dispatch Alert
              </button>
            </div>
          </form>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {notifications.map((n) => (
              <div key={n.id} className="px-4 py-3 text-xs">
                <div className="flex flex-wrap justify-between gap-1 font-semibold text-slate-900">
                  <span>[{n.channel.toUpperCase()}] {n.title} → {n.recipient}</span>
                  <span className="font-mono text-[11px] text-slate-400">{n.createdAt.slice(0, 16).replace('T', ' ')}</span>
                </div>
                <p className="mt-1 text-slate-600">{n.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PAGE: WEBSITE FRONTEND MANAGEMENT CMS & LEGAL POLICIES */}
      {section === 'website' && (
        <div className="space-y-4">
          {/* Sub-Tab Bar */}
          <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2">
            <button
              type="button"
              onClick={() => setCmsSubTab('homepage')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                cmsSubTab === 'homepage' ? 'bg-blue-800 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Globe className="h-3.5 w-3.5" /> Homepage, Banners &amp; FAQs
            </button>
            <button
              type="button"
              onClick={() => setCmsSubTab('legal')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                cmsSubTab === 'legal' ? 'bg-blue-800 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Scale className="h-3.5 w-3.5" /> Legal &amp; Info Pages ({legalDocsList.length || 22})
            </button>
            <button
              type="button"
              onClick={() => setCmsSubTab('consents')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                cmsSubTab === 'consents' ? 'bg-blue-800 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Consent Audit Log ({policyAcceptances.length})
            </button>
          </div>

          {cmsSubTab === 'homepage' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/api/admin/website-cms', {
                    method: 'PATCH',
                    body: JSON.stringify(cmsForm),
                  });
                  await onRefresh();
                  await refreshBootstrap();
                  notify('Website Frontend CMS & FAQs updated live across the public portal.');
                } catch (err) {
                  fail(err);
                }
              }}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
            >
              <div className="border-b border-slate-200 pb-3">
                <h3 className="text-base font-bold text-slate-900">Website Frontend CMS &amp; Homepage Controls</h3>
                <p className="text-xs text-slate-500">All updates immediately reflect on the customer homepage, banners, footer, and FAQ accordion.</p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700">Header Brand Logo URL</label>
                  <div className="mt-1 flex flex-wrap sm:flex-nowrap gap-2">
                    <input
                      value={cmsForm.logoUrl}
                      onChange={(e) => setCmsForm({ ...cmsForm, logoUrl: e.target.value })}
                      placeholder="/uploads/logo.png (optional)"
                      className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-slate-300 px-3"
                    />
                    <label className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 px-3 font-semibold hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" /> Upload
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadAsset(f, (url) => setCmsForm((p) => ({ ...p, logoUrl: url })));
                      }} />
                    </label>
                  </div>
                </div>
                <div className="min-w-0">
                  <label className="block font-semibold text-slate-700">Hero Banner Image URL</label>
                  <div className="mt-1 flex flex-wrap sm:flex-nowrap gap-2">
                    <input
                      value={cmsForm.heroBannerUrl}
                      onChange={(e) => setCmsForm({ ...cmsForm, heroBannerUrl: e.target.value })}
                      className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-slate-300 px-3"
                    />
                    <label className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 px-3 font-semibold hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" /> Upload
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadAsset(f, (url) => setCmsForm((p) => ({ ...p, heroBannerUrl: url })));
                      }} />
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700">Hero Headline</label>
                  <input
                    value={cmsForm.heroTitle}
                    onChange={(e) => setCmsForm({ ...cmsForm, heroTitle: e.target.value })}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">Promo Eyebrow Text</label>
                  <input
                    value={cmsForm.promoBannerText}
                    onChange={(e) => setCmsForm({ ...cmsForm, promoBannerText: e.target.value })}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-700">Hero Subtitle</label>
                  <textarea
                    rows={2}
                    value={cmsForm.heroSubtitle}
                    onChange={(e) => setCmsForm({ ...cmsForm, heroSubtitle: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <label className="flex items-center gap-2 font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={cmsForm.announcementEnabled}
                      onChange={(e) => setCmsForm({ ...cmsForm, announcementEnabled: e.target.checked })}
                      className="h-4 w-4"
                    />
                    Show Top Announcement Strip
                  </label>
                  <input
                    value={cmsForm.announcementText}
                    onChange={(e) => setCmsForm({ ...cmsForm, announcementText: e.target.value })}
                    placeholder="Top banner offer or schedule notice..."
                    className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs"
                  />
                </div>

                <div className="md:col-span-2 flex flex-wrap gap-5 font-semibold text-slate-700">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={cmsForm.showHeroSlider} onChange={(e) => setCmsForm({ ...cmsForm, showHeroSlider: e.target.checked })} />
                    Show Featured Promo Banners
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={cmsForm.showPopularRoutes} onChange={(e) => setCmsForm({ ...cmsForm, showPopularRoutes: e.target.checked })} />
                    Show Popular Corridors Section
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={cmsForm.showDealsSection} onChange={(e) => setCmsForm({ ...cmsForm, showDealsSection: e.target.checked })} />
                    Show Deals &amp; Coupons Bar
                  </label>
                </div>

                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-700">Footer About Summary</label>
                  <textarea rows={2} value={cmsForm.footerAbout} onChange={(e) => setCmsForm({ ...cmsForm, footerAbout: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
                </div>
                <input placeholder="Facebook URL" value={cmsForm.facebookUrl} onChange={(e) => setCmsForm({ ...cmsForm, facebookUrl: e.target.value })} className="min-h-[38px] rounded-lg border border-slate-300 px-3" />
                <input placeholder="Instagram URL" value={cmsForm.instagramUrl} onChange={(e) => setCmsForm({ ...cmsForm, instagramUrl: e.target.value })} className="min-h-[38px] rounded-lg border border-slate-300 px-3" />
                <input placeholder="Twitter / X URL" value={cmsForm.twitterUrl} onChange={(e) => setCmsForm({ ...cmsForm, twitterUrl: e.target.value })} className="min-h-[38px] rounded-lg border border-slate-300 px-3" />
                <input placeholder="YouTube URL" value={cmsForm.youtubeUrl} onChange={(e) => setCmsForm({ ...cmsForm, youtubeUrl: e.target.value })} className="min-h-[38px] rounded-lg border border-slate-300 px-3" />

                {/* Interactive FAQ Items Manager */}
                <div className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">Quick FAQ Accordion Items ({cmsForm.faqItems.length})</div>
                      <div className="text-[11px] text-slate-500">Shown interactively at the top of the public FAQ page.</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCmsForm((p) => ({
                          ...p,
                          faqItems: [...p.faqItems, { question: '', answer: '' }],
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-white px-3 py-1.5 font-semibold text-blue-800 hover:bg-blue-50"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add FAQ Item
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {cmsForm.faqItems.map((fq, idx) => (
                      <div key={idx} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            placeholder="FAQ Question"
                            value={fq.question}
                            onChange={(e) =>
                              setCmsForm((p) => ({
                                ...p,
                                faqItems: p.faqItems.map((it, i) => (i === idx ? { ...it, question: e.target.value } : it)),
                              }))
                            }
                            className="min-h-[36px] flex-1 rounded border border-slate-300 px-2.5 font-semibold"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setCmsForm((p) => ({
                                ...p,
                                faqItems: p.faqItems.filter((_, i) => i !== idx),
                              }))
                            }
                            className="p-2 text-red-600 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          placeholder="FAQ Answer"
                          value={fq.answer}
                          onChange={(e) =>
                            setCmsForm((p) => ({
                              ...p,
                              faqItems: p.faqItems.map((it, i) => (i === idx ? { ...it, answer: e.target.value } : it)),
                            }))
                          }
                          className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <button type="submit" className="min-h-[42px] rounded-lg bg-blue-800 px-6 py-2 text-xs font-bold text-white hover:bg-blue-900">
                Save &amp; Publish Website CMS
              </button>
            </form>
          )}

          {cmsSubTab === 'legal' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Left Sidebar: 22 Policy Selector */}
              <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-4 space-y-3 h-fit">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-blue-700" /> All Policies ({legalDocsList.length})
                  </h3>
                  <select
                    value={legalCategoryFilter}
                    onChange={(e) => setLegalCategoryFilter(e.target.value as 'all' | LegalDocCategory)}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold"
                  >
                    <option value="all">All Categories</option>
                    <option value="legal">Legal &amp; Website (9)</option>
                    <option value="travel">Bus Travel (7)</option>
                    <option value="customer">Customer &amp; Offers (3)</option>
                    <option value="info">Information (3)</option>
                  </select>
                </div>

                <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-100 pr-1">
                  {legalDocsList
                    .filter((d) => legalCategoryFilter === 'all' || d.category === legalCategoryFilter)
                    .map((doc) => {
                      const active = doc.slug === selectedLegalSlug;
                      return (
                        <button
                          key={doc.slug}
                          type="button"
                          onClick={() => handleSelectLegalSlug(doc.slug)}
                          className={`w-full text-left px-3 py-2.5 rounded-lg transition ${
                            active ? 'bg-blue-50 border border-blue-200' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 truncate">{doc.title}</span>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                doc.status === 'published'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : doc.status === 'draft'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {doc.status}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-500">
                            <span className="font-mono">?page={doc.slug}</span>
                            <span>v{doc.versionNumber}</span>
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* Right Editor & Version History */}
              <div className="lg:col-span-8 space-y-5">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setLegalSaving(true);
                    try {
                      await apiFetch(`/api/admin/legal-docs/${selectedLegalSlug}`, {
                        method: 'PATCH',
                        body: JSON.stringify(legalForm),
                      });
                      await loadLegalCmsData(selectedLegalSlug);
                      await refreshBootstrap();
                      notify(`Saved "${legalForm.title}" as a new version.`);
                    } catch (err) {
                      fail(err);
                    } finally {
                      setLegalSaving(false);
                    }
                  }}
                  className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Editing: {legalForm.title || selectedLegalSlug}
                      </h3>
                      <p className="text-slate-500">
                        Supports <code className="font-mono">## Heading</code>, <code className="font-mono">- bullet</code>,{' '}
                        <code className="font-mono">**bold**</code>, and live{' '}
                        <code className="font-mono">{'{{companyName}}'}</code> /{' '}
                        <code className="font-mono">{'{{supportPhone}}'}</code> tokens.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLegalPreviewOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5 text-blue-700" /> Live Preview
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700">Page Title</label>
                      <input
                        required
                        value={legalForm.title}
                        onChange={(e) => setLegalForm({ ...legalForm, title: e.target.value })}
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700">Effective Date</label>
                      <input
                        value={legalForm.effectiveDate}
                        onChange={(e) => setLegalForm({ ...legalForm, effectiveDate: e.target.value })}
                        placeholder="e.g. 2026-12-01"
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700">Publish Status</label>
                      <select
                        value={legalForm.status}
                        onChange={(e) => setLegalForm({ ...legalForm, status: e.target.value as LegalDocStatus })}
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 font-semibold"
                      >
                        <option value="published">Published (Live)</option>
                        <option value="draft">Draft (Hidden)</option>
                        <option value="unpublished">Unpublished (Paused)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700">Executive Summary</label>
                    <input
                      value={legalForm.summary}
                      onChange={(e) => setLegalForm({ ...legalForm, summary: e.target.value })}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700">Policy / Page Content</label>
                    <textarea
                      required
                      rows={14}
                      value={legalForm.content}
                      onChange={(e) => setLegalForm({ ...legalForm, content: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-mono text-xs leading-relaxed"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700">SEO Title</label>
                      <input
                        value={legalForm.seoTitle}
                        onChange={(e) => setLegalForm({ ...legalForm, seoTitle: e.target.value })}
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700">SEO Description</label>
                      <input
                        value={legalForm.seoDescription}
                        onChange={(e) => setLegalForm({ ...legalForm, seoDescription: e.target.value })}
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <input
                      value={legalForm.changeNote}
                      onChange={(e) => setLegalForm({ ...legalForm, changeNote: e.target.value })}
                      placeholder="Version change note (e.g. Verified GSTIN & Grievance Officer)"
                      className="min-h-[40px] flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3"
                    />
                    <button
                      type="submit"
                      disabled={legalSaving}
                      className="min-h-[40px] rounded-lg bg-blue-800 px-5 text-xs font-bold text-white hover:bg-blue-900 disabled:opacity-50"
                    >
                      {legalSaving ? 'Saving...' : 'Save New Version'}
                    </button>
                  </div>
                </form>

                {/* Version History & Restore */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <History className="h-4 w-4 text-blue-700" />
                    Version History ({legalVersions.length})
                  </div>
                  <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto text-xs">
                    {legalVersions.map((ver) => (
                      <div key={ver.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900">
                            v{ver.versionNumber} · <span className="uppercase text-[10px] text-slate-500">{ver.status}</span>{' '}
                            {ver.changeNote && <span className="font-normal text-slate-600">— {ver.changeNote}</span>}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Edited by {ver.editedByName} ({ver.editedByRole}) · {ver.createdAt.slice(0, 16).replace('T', ' ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/admin/legal-docs/${selectedLegalSlug}/restore/${ver.id}`, {
                                method: 'POST',
                              });
                              await loadLegalCmsData(selectedLegalSlug);
                              await refreshBootstrap();
                              notify(`Restored ${selectedLegalSlug} from v${ver.versionNumber}.`);
                            } catch (err) {
                              fail(err);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                        >
                          <RotateCcw className="h-3 w-3" /> Restore
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {cmsSubTab === 'consents' && (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Customer Policy Consent Audit Log ({policyAcceptances.length})</h3>
                  <p className="text-xs text-slate-500">Server-recorded affirmative consent timestamps &amp; exact policy versions accepted at registration and booking checkout.</p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Context</th>
                      <th className="px-4 py-3">User / Booking</th>
                      <th className="px-4 py-3">Phone</th>
                      <th className="px-4 py-3">Accepted Policies &amp; Versions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {policyAcceptances.map((acc) => (
                      <tr key={acc.id}>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                          {acc.acceptedAt.slice(0, 19).replace('T', ' ')}
                        </td>
                        <td className="px-4 py-3 font-semibold uppercase text-[11px] text-blue-800">{acc.context}</td>
                        <td className="px-4 py-3 font-mono text-[11px]">
                          User #{acc.userId ?? '-'} {acc.bookingId ? `· Booking #${acc.bookingId}` : ''}
                        </td>
                        <td className="px-4 py-3 font-mono">{acc.passengerPhone || '-'}</td>
                        <td className="px-4 py-3 text-[11px] text-slate-700">
                          {Object.entries(acc.policyVersions)
                            .map(([k, v]) => `${k} v${v}`)
                            .join(', ') || acc.acceptedPolicies.join(', ')}
                        </td>
                      </tr>
                    ))}
                    {policyAcceptances.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                          No consent acceptances recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Live Preview Modal */}
          {legalPreviewOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
              <div className="max-h-[88dvh] w-full max-w-3xl flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
                  <div>
                    <div className="text-xs font-bold text-blue-700 uppercase">{legalForm.status} Preview</div>
                    <h3 className="text-lg font-bold text-slate-900">{legalForm.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLegalPreviewOpen(false)}
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-200"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <div className="overflow-y-auto p-6">
                  <PolicyRichContent content={interpolatePolicyText(legalForm.content, settings)} />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PAGE: SEO MANAGEMENT */}
      {section === 'seo' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch('/api/admin/seo', {
                  method: 'PATCH',
                  body: JSON.stringify(seoForm),
                });
                await onRefresh();
                await refreshBootstrap();
                notify('SEO & OpenGraph metadata saved and applied live.');
              } catch (err) {
                fail(err);
              }
            }}
            className="min-w-0 space-y-3.5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 text-xs"
          >
            <h3 className="text-base font-bold text-slate-900">Search Engine &amp; Social Share Metadata</h3>
            <div>
              <label className="block font-semibold text-slate-700">Meta Title</label>
              <input value={seoForm.metaTitle} onChange={(e) => setSeoForm({ ...seoForm, metaTitle: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700">Meta Description</label>
              <textarea rows={2} value={seoForm.metaDescription} onChange={(e) => setSeoForm({ ...seoForm, metaDescription: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700">Meta Keywords (Comma-separated)</label>
              <input value={seoForm.metaKeywords} onChange={(e) => setSeoForm({ ...seoForm, metaKeywords: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700">OpenGraph Share Title</label>
              <input value={seoForm.ogTitle} onChange={(e) => setSeoForm({ ...seoForm, ogTitle: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700">OpenGraph Description</label>
              <textarea rows={2} value={seoForm.ogDescription} onChange={(e) => setSeoForm({ ...seoForm, ogDescription: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700">OpenGraph Image URL</label>
              <input value={seoForm.ogImageUrl} onChange={(e) => setSeoForm({ ...seoForm, ogImageUrl: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3" />
            </div>
            <button type="submit" className="min-h-[40px] rounded-lg bg-blue-800 px-5 text-xs font-bold text-white hover:bg-blue-900">
              Save SEO Settings
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 h-fit">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-500">
              <Globe className="h-3.5 w-3.5" /> Search Result Preview
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1">
              <div className="text-[11px] text-emerald-700">https://jharkhandtourist.in</div>
              <div className="text-base font-bold text-blue-800 leading-snug">{seoForm.metaTitle || settings.companyName}</div>
              <div className="text-xs text-slate-600 leading-relaxed">{seoForm.metaDescription}</div>
            </div>
          </div>
        </div>
      )}

      {/* PAGE: STAFF & ROLE MANAGEMENT */}
      {section === 'staff' && (
        <div className="space-y-4">
          {canManageStaff && (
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
                  notify('Staff account created with assigned role permissions.');
                } catch (err) {
                  fail(err);
                }
              }}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 md:grid-cols-5"
            >
              <h3 className="md:col-span-5 text-sm font-bold text-slate-900">Create Staff / Sub-Admin Account</h3>
              <input required placeholder="Full Name" value={staffName} onChange={(e) => setStaffName(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
              <input required placeholder="Mobile" value={staffPhone} onChange={(e) => setStaffPhone(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 font-mono text-sm" />
              <input type="email" placeholder="Email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
              <input type="password" required minLength={8} placeholder="Strong Password (8+ chars)" value={staffPass} onChange={(e) => setStaffPass(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
              <div className="flex min-w-0 gap-2">
                <select value={staffRole} onChange={(e) => setStaffRole(e.target.value as UserRole)} className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold">
                  <option value="bus_owner">Bus Owner</option>
                  <option value="driver">Bus Driver</option>
                  <option value="operator">Operator</option>
                  <option value="support_staff">Support Staff</option>
                  <option value="booking_manager">Booking Manager</option>
                  <option value="payment_manager">Payment Manager</option>
                  <option value="manager">Manager</option>
                  <option value="admin">Admin</option>
                  <option value="super_admin">Super Admin</option>
                </select>
                <button type="submit" className="min-h-[40px] shrink-0 rounded-lg bg-blue-800 px-4 text-xs font-bold text-white">Add</button>
              </div>
              <p className="md:col-span-5 text-[11px] text-slate-500">
                Staff passwords require at least 8 characters with uppercase, lowercase, and a number.
              </p>
            </form>
          )}

          <div className="space-y-3">
            {staffList.map((u) => (
              <div key={u.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 break-all">
                      <Shield className="h-4 w-4 shrink-0 text-blue-700" />
                      <strong className="text-sm text-slate-900">{u.name}</strong>
                      <span className="font-mono text-xs text-slate-500">{u.phone}</span>
                      {u.email && <span className="text-xs text-slate-500">· {u.email}</span>}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      Last Login: {u.lastLoginAt ? u.lastLoginAt.slice(0, 16).replace('T', ' ') : 'Never'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      disabled={!canManageStaff}
                      value={u.role}
                      onChange={async (e) => {
                        try {
                          await apiFetch(`/api/admin/users/${u.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ role: e.target.value }),
                          });
                          await onRefresh();
                          notify(`Role updated for ${u.name}.`);
                        } catch (err) {
                          fail(err);
                        }
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                    >
                      <option value="super_admin">Super Admin</option>
                      <option value="admin">Admin</option>
                      <option value="manager">Manager</option>
                      <option value="booking_manager">Booking Manager</option>
                      <option value="payment_manager">Payment Manager</option>
                      <option value="support_staff">Support Staff</option>
                      <option value="operator">Operator</option>
                      <option value="bus_owner">Bus Owner</option>
                      <option value="driver">Bus Driver</option>
                    </select>
                    <button
                      type="button"
                      disabled={!canManageStaff}
                      onClick={async () => {
                        try {
                          await apiFetch(`/api/admin/users/${u.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isActive: !u.isActive }),
                          });
                          await onRefresh();
                        } catch (err) {
                          fail(err);
                        }
                      }}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    >
                      {u.isActive ? 'Disable' : 'Activate'}
                    </button>
                  </div>
                </div>

                {u.role !== 'super_admin' && (
                  <div className="border-t border-slate-100 pt-2.5">
                    <div className="mb-1.5 text-[11px] font-semibold text-slate-500">Module Permissions:</div>
                    <div className="flex flex-wrap gap-2">
                      {ALL_PERMISSION_MODULES.map((pm) => {
                        const checked = u.permissions.includes('all') || u.permissions.includes(pm.key);
                        return (
                          <label key={pm.key} className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700">
                            <input
                              type="checkbox"
                              disabled={!canManageStaff}
                              checked={checked}
                              onChange={async (e) => {
                                try {
                                  const next = e.target.checked
                                    ? Array.from(new Set([...u.permissions, pm.key]))
                                    : u.permissions.filter((x) => x !== pm.key && x !== 'all');
                                  await apiFetch(`/api/admin/users/${u.id}`, {
                                    method: 'PATCH',
                                    body: JSON.stringify({ permissions: next }),
                                  });
                                  await onRefresh();
                                } catch (err) {
                                  fail(err);
                                }
                              }}
                            />
                            {pm.label}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PAGE: GENERAL SETTINGS & LANGUAGES */}
      {section === 'settings' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch('/api/admin/settings', {
                  method: 'PATCH',
                  body: JSON.stringify(brandForm),
                });
                await refreshBootstrap();
                notify('Company branding & operational settings saved.');
              } catch (err) {
                fail(err);
              }
            }}
            className="grid grid-cols-1 gap-3.5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 md:grid-cols-2 text-xs"
          >
            <div className="md:col-span-2 border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Editable Company Branding &amp; Portal Settings</h3>
              <p className="text-slate-500">Change brand name, tagline, contact helplines, and default language anytime.</p>
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Brand / Company Name</label>
              <input value={brandForm.companyName} onChange={(e) => setBrandForm({ ...brandForm, companyName: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Tagline</label>
              <input value={brandForm.tagline} onChange={(e) => setBrandForm({ ...brandForm, tagline: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Support Phone</label>
              <input value={brandForm.supportPhone} onChange={(e) => setBrandForm({ ...brandForm, supportPhone: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">WhatsApp Number (Country code, no +)</label>
              <input value={brandForm.whatsappNumber} onChange={(e) => setBrandForm({ ...brandForm, whatsappNumber: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Support Email</label>
              <input value={brandForm.supportEmail} onChange={(e) => setBrandForm({ ...brandForm, supportEmail: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Head Office Address</label>
              <input value={brandForm.officeAddress} onChange={(e) => setBrandForm({ ...brandForm, officeAddress: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>

            <div className="md:col-span-2 border-t border-slate-200 pt-4 mt-2">
              <h4 className="text-sm font-bold text-slate-900">Indian Legal Entity, Operations &amp; Statutory Grievance Officer</h4>
              <p className="text-slate-500">Values saved here automatically populate across all 22 published Legal &amp; Travel Policy pages.</p>
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Registered Legal Entity Name</label>
              <input value={brandForm.legalEntityName || ''} onChange={(e) => setBrandForm({ ...brandForm, legalEntityName: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Operating Business Model</label>
              <select
                value={brandForm.businessModel || 'unconfirmed'}
                onChange={(e) => setBrandForm({ ...brandForm, businessModel: e.target.value as SiteSettings['businessModel'] })}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="unconfirmed">Pending Owner Confirmation</option>
                <option value="own_fleet">Own Fleet Operator Only</option>
                <option value="marketplace">Ticketing Marketplace / Aggregator</option>
                <option value="hybrid">Hybrid (Own Fleet + Partner Operators)</option>
              </select>
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">CIN / LLPIN / Business Reg No.</label>
              <input value={brandForm.cinOrRegNo || ''} onChange={(e) => setBrandForm({ ...brandForm, cinOrRegNo: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">GSTIN</label>
              <input value={brandForm.gstin || ''} onChange={(e) => setBrandForm({ ...brandForm, gstin: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Verified Support Operating Hours</label>
              <input value={brandForm.supportHours || ''} onChange={(e) => setBrandForm({ ...brandForm, supportHours: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Governing Court Jurisdiction</label>
              <input value={brandForm.jurisdictionCity || ''} onChange={(e) => setBrandForm({ ...brandForm, jurisdictionCity: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Grievance Officer Name</label>
              <input value={brandForm.grievanceOfficerName || ''} onChange={(e) => setBrandForm({ ...brandForm, grievanceOfficerName: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Grievance Officer Designation</label>
              <input value={brandForm.grievanceOfficerDesignation || ''} onChange={(e) => setBrandForm({ ...brandForm, grievanceOfficerDesignation: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Grievance Officer Email</label>
              <input value={brandForm.grievanceOfficerEmail || ''} onChange={(e) => setBrandForm({ ...brandForm, grievanceOfficerEmail: e.target.value })} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-700">Grievance Officer Phone &amp; Hours</label>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <input value={brandForm.grievanceOfficerPhone || ''} onChange={(e) => setBrandForm({ ...brandForm, grievanceOfficerPhone: e.target.value })} placeholder="Phone" className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm" />
                <input value={brandForm.grievanceOfficerHours || ''} onChange={(e) => setBrandForm({ ...brandForm, grievanceOfficerHours: e.target.value })} placeholder="Hours" className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm" />
              </div>
            </div>

            <div className="md:col-span-2 flex flex-wrap gap-6 pt-2 font-semibold text-slate-700">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={brandForm.payAtBoardingEnabled} onChange={(e) => setBrandForm({ ...brandForm, payAtBoardingEnabled: e.target.checked })} />
                Enable Pay at Boarding
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={brandForm.cashBookingEnabled} onChange={(e) => setBrandForm({ ...brandForm, cashBookingEnabled: e.target.checked })} />
                Enable Counter Cash Bookings
              </label>
            </div>
            <div className="md:col-span-2">
              <button type="submit" className="min-h-[40px] rounded-lg bg-blue-800 px-5 text-xs font-bold text-white hover:bg-blue-900">
                Save General Settings
              </button>
            </div>
          </form>

          {/* Multi-Language Editor */}
          <div className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Multi-Language Support ({languages.length} Indian Languages)</h3>
                <p className="text-xs text-slate-500">Add new languages or refine translation labels per language.</p>
              </div>
              <div className="flex w-full sm:w-auto flex-wrap items-center gap-2 min-w-0">
                <select
                  value={selectedLangCode}
                  onChange={(e) => {
                    setSelectedLangCode(e.target.value);
                    setEditingTranslations(null);
                  }}
                  className="min-h-[36px] min-w-0 flex-1 sm:flex-initial max-w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                >
                  {languages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeName} ({l.name})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch(`/api/admin/languages/${selectedLangCode}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ translations: currentTranslationMap }),
                      });
                      await onRefresh();
                      await refreshBootstrap();
                      notify(`Saved translations for ${activeLang?.name}.`);
                    } catch (err) {
                      fail(err);
                    }
                  }}
                  className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  Save Translations
                </button>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/api/admin/languages', {
                    method: 'POST',
                    body: JSON.stringify({ code: newLangCode, name: newLangName, nativeName: newLangNative }),
                  });
                  setNewLangCode('');
                  setNewLangName('');
                  setNewLangNative('');
                  await onRefresh();
                  await refreshBootstrap();
                  notify('Language added.');
                } catch (err) {
                  fail(err);
                }
              }}
              className="grid gap-2 md:grid-cols-4"
            >
              <input required placeholder="Code (e.g. mai)" value={newLangCode} onChange={(e) => setNewLangCode(e.target.value)} className="min-h-[38px] rounded-lg border border-slate-300 px-3 font-mono text-xs" />
              <input required placeholder="Name (Maithili)" value={newLangName} onChange={(e) => setNewLangName(e.target.value)} className="min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs" />
              <input required placeholder="Native (मैथिली)" value={newLangNative} onChange={(e) => setNewLangNative(e.target.value)} className="min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs" />
              <button type="submit" className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white">
                <Plus className="h-3.5 w-3.5" /> Add Language
              </button>
            </form>

            <div className="grid gap-2.5 md:grid-cols-2 max-h-64 overflow-y-auto pr-1">
              {Object.entries(currentTranslationMap).map(([k, v]) => (
                <div key={k}>
                  <label className="block font-mono text-[10px] text-slate-500">{k}</label>
                  <input
                    value={v}
                    onChange={(e) => setEditingTranslations({ ...currentTranslationMap, [k]: e.target.value })}
                    className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PAGE: SECURITY SETTINGS */}
      {section === 'security' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <form onSubmit={handleChangePassword} className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                <KeyRound className="h-4 w-4 text-blue-700" />
                <h3 className="text-sm font-bold text-slate-900">Change Your Admin Password</h3>
              </div>
              <input
                type="password"
                required
                placeholder="Current Password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="New Strong Password (8+ chars, A-Z, a-z, 0-9)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              <p className="text-[11px] text-slate-500">
                Changing your password rotates your active session and invalidates older sessions.
              </p>
              <button type="submit" className="min-h-[40px] rounded-lg bg-slate-900 px-4 text-xs font-bold text-white">
                Update Password
              </button>
            </form>

            <div className="min-w-0 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Live MongoDB Atlas Backup &amp; Session Guard</h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Download a MongoDB Atlas snapshot containing bookings, fleet, routes, QR submissions, and audit records.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="mt-4 inline-flex min-h-[42px] w-fit max-w-full items-center gap-2 rounded-lg bg-blue-800 px-4 text-xs font-bold text-white hover:bg-blue-900"
              >
                <Download className="h-4 w-4 shrink-0" /> Download MongoDB Backup (.jsonl)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900">
                Recent Login History ({loginHistory.length})
              </div>
              <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Identifier</th>
                    <th className="px-3 py-2">Role</th>
                    <th className="px-3 py-2">IP Address</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loginHistory.slice(0, 20).map((lh) => (
                    <tr key={lh.id}>
                      <td className="px-3 py-2 font-mono">{lh.identifier}</td>
                      <td className="px-3 py-2 capitalize">{lh.role.replace(/_/g, ' ')}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600">{lh.ipAddress || '-'}</td>
                      <td className="px-3 py-2 font-bold">
                        <span className={lh.status === 'success' ? 'text-emerald-700' : 'text-red-700'}>
                          {lh.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                        {lh.createdAt.slice(0, 16).replace('T', ' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>

            <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900">
                Staff Activity &amp; Audit Logs ({auditLogs.length})
              </div>
              <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-xs">
                {auditLogs.slice(0, 30).map((log) => (
                  <div key={log.id} className="px-4 py-2.5">
                    <div className="flex flex-wrap justify-between gap-1 font-mono text-[11px]">
                      <strong className="text-slate-900">{log.action}</strong>
                      <span className="text-slate-400">{log.createdAt.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <div className="text-[11px] text-slate-600 break-words">
                      {log.actorName} ({log.actorRole}) · {log.entityType} #{log.entityId}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PAGE: SUPER ADMIN SECURITY ACTIVITY MONITORING */}
      {section === 'security-activity' && (
        currentUser?.role !== 'super_admin' ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
            <ShieldAlert className="mx-auto h-8 w-8 text-red-700" />
            <h3 className="mt-2 text-base font-bold text-slate-900">Super Admin Access Required</h3>
            <p className="mt-1 text-xs text-slate-600">
              Security activity telemetry and session revocation are restricted strictly to Super Admin accounts.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
              <strong>Real-Time Local Database Monitoring:</strong> Failed login attempts, temporary lockouts, blocked admin portal access,
              role changes, and session revocations are recorded server-side in MongoDB Atlas. External Email/SMS notifications are not dispatched
              until carrier/SMTP credentials are configured in environment variables.
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Critical Security Alerts</span>
                  <ShieldAlert className="h-4 w-4 text-red-600" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-red-700">
                  {securityEvents.filter((ev) => ev.severity === 'critical').length}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Warnings &amp; Lockouts</span>
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-amber-700">
                  {securityEvents.filter((ev) => ev.severity === 'warning').length}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Active Signed-In Sessions</span>
                  <Activity className="h-4 w-4 text-emerald-700" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-slate-900">
                  {activeSessions.length}
                </div>
              </div>
            </div>

            {/* Security Event Log */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Security Activity Log ({securityEvents.length})</h3>
                  <p className="text-[11px] text-slate-500">
                    Tracks failed logins, account lockouts, unusual admin IPs, blocked access attempts, and privilege updates.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['all', 'critical', 'warning', 'info'] as const).map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSecSeverityFilter(sev)}
                      className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-bold uppercase ${
                        secSeverityFilter === sev
                          ? 'bg-slate-900 text-white'
                          : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {sev}
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-3.5 py-2.5">Date / Time</th>
                      <th className="px-3.5 py-2.5">Severity</th>
                      <th className="px-3.5 py-2.5">Event Type</th>
                      <th className="px-3.5 py-2.5">IP Address</th>
                      <th className="px-3.5 py-2.5">Identifier / Role</th>
                      <th className="px-3.5 py-2.5">Status</th>
                      <th className="px-3.5 py-2.5">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {securityEvents
                      .filter((ev) => secSeverityFilter === 'all' || ev.severity === secSeverityFilter)
                      .map((ev) => (
                        <tr key={ev.id} className="hover:bg-slate-50">
                          <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {ev.createdAt.slice(0, 19).replace('T', ' ')}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                ev.severity === 'critical'
                                  ? 'bg-red-100 text-red-800'
                                  : ev.severity === 'warning'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {ev.severity}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[11px] font-bold text-slate-900">
                            {ev.eventType}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600">{ev.ipAddress || '-'}</td>
                          <td className="px-3.5 py-2.5">
                            <div className="font-mono text-[11px] text-slate-900">{ev.identifier || '-'}</div>
                            {ev.role && <div className="text-[10px] capitalize text-slate-500">{ev.role.replace(/_/g, ' ')}</div>}
                          </td>
                          <td className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-700">
                            {ev.status || '-'}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-700 max-w-md break-words">{ev.description}</td>
                        </tr>
                      ))}
                    {securityEvents.filter((ev) => secSeverityFilter === 'all' || ev.severity === secSeverityFilter).length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                          No matching security events recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Active Sessions Control */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-4 py-3.5">
                <h3 className="text-sm font-bold text-slate-900">Active Sessions &amp; Token Revocation ({activeSessions.length})</h3>
                <p className="text-[11px] text-slate-500">
                  Revoking a session immediately invalidates both its HTTP-only cookie and API token on the next request.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-3.5 py-2.5">User</th>
                      <th className="px-3.5 py-2.5">Role &amp; Portal</th>
                      <th className="px-3.5 py-2.5">IP Address</th>
                      <th className="px-3.5 py-2.5">Started</th>
                      <th className="px-3.5 py-2.5">Expires</th>
                      <th className="px-3.5 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeSessions.map((sess) => (
                      <tr key={sess.sessionId} className="hover:bg-slate-50">
                        <td className="px-3.5 py-2.5">
                          <div className="font-semibold text-slate-900">{sess.userName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{sess.userPhone}</div>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span className="capitalize font-medium text-slate-800">{sess.role.replace(/_/g, ' ')}</span>
                          <span
                            className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              sess.portal === 'admin' ? 'bg-slate-900 text-white' : 'bg-blue-50 text-blue-800'
                            }`}
                          >
                            {sess.portal}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600">{sess.ipAddress || '-'}</td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {sess.createdAt.slice(0, 16).replace('T', ' ')}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {sess.expiresAt.slice(0, 16).replace('T', ' ')}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={revokingSid === sess.sessionId}
                            onClick={async () => {
                              setRevokingSid(sess.sessionId);
                              try {
                                await apiFetch(`/api/admin/sessions/${sess.sessionId}/revoke`, { method: 'POST' });
                                await onRefresh();
                                notify(`Revoked active ${sess.portal} session for ${sess.userName}.`);
                              } catch (err) {
                                fail(err);
                              } finally {
                                setRevokingSid(null);
                              }
                            }}
                            className="min-h-[32px] rounded-lg border border-red-200 px-3 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            {revokingSid === sess.sessionId ? 'Revoking...' : 'Revoke'}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {activeSessions.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          No active sessions currently recorded.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )
      )}

      {/* PAGE: ADMIN PROFILE */}
      {section === 'profile' && currentUser && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const res = await apiFetch<{ user: typeof currentUser }>('/api/auth/me', {
                  method: 'PATCH',
                  body: JSON.stringify({ name: profileName, email: profileEmail }),
                });
                const tok = getAuthToken();
                setSessionUser(tok, res.user);
                notify('Admin profile updated.');
              } catch (err) {
                fail(err);
              }
            }}
            className="min-w-0 space-y-3.5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
          >
            <h3 className="text-base font-bold text-slate-900">Admin Account Details</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700">Full Name</label>
                <input required value={profileName} onChange={(e) => setProfileName(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700">Email Address</label>
                <input type="email" value={profileEmail} onChange={(e) => setProfileEmail(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700">Mobile &amp; Assigned Role</label>
                <div className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-700">
                  {currentUser.phone} · <strong className="uppercase">{currentUser.role.replace(/_/g, ' ')}</strong>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button type="submit" className="min-h-[40px] rounded-lg bg-blue-800 px-5 text-xs font-bold text-white hover:bg-blue-900">
                Save Profile
              </button>
              <button
                type="button"
                onClick={logout}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-4 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </div>
          </form>

          <form onSubmit={handleChangePassword} className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 h-fit">
            <h3 className="text-base font-bold text-slate-900">Change Account Password</h3>
            <input
              type="password"
              required
              placeholder="Current Password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="New Strong Password (8+ chars, A-Z, a-z, 0-9)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
            <button type="submit" className="min-h-[40px] rounded-lg bg-slate-900 px-5 text-xs font-bold text-white">
              Update Password
            </button>
          </form>
        </div>
      )}

      {/* Passenger Booking History Modal */}
      {inspectPassenger && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4 backdrop-blur-xs">
          <div className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xl space-y-3.5">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 break-words">{inspectPassenger.name}</h3>
                <p className="font-mono text-xs text-slate-500 break-all">{inspectPassenger.phone} · {inspectPassenger.email || 'No email'}</p>
              </div>
              <button type="button" onClick={() => setInspectPassenger(null)} className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            {passengerForm && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const saved = await apiFetch<{ user: { name: string; email: string; phone: string } }>(
                      `/api/admin/users/${inspectPassenger.id}`,
                      {
                        method: 'PATCH',
                        body: JSON.stringify(passengerForm),
                      }
                    );
                    setInspectPassenger((current) => (current ? { ...current, ...saved.user } : current));
                    setPassengerForm(saved.user);
                    await onRefresh();
                    notify('Passenger details updated.');
                  } catch (err) {
                    fail(err);
                  }
                }}
                className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2"
              >
                <label className="text-[11px] font-semibold text-slate-600">
                  Name
                  <input
                    required
                    minLength={2}
                    value={passengerForm.name}
                    onChange={(e) => setPassengerForm({ ...passengerForm, name: e.target.value })}
                    className="mt-1 min-h-[36px] w-full rounded border border-slate-300 bg-white px-2 text-sm"
                  />
                </label>
                <label className="text-[11px] font-semibold text-slate-600">
                  Phone
                  <input
                    required
                    value={passengerForm.phone}
                    onChange={(e) => setPassengerForm({ ...passengerForm, phone: e.target.value })}
                    className="mt-1 min-h-[36px] w-full rounded border border-slate-300 bg-white px-2 text-sm"
                  />
                </label>
                <label className="text-[11px] font-semibold text-slate-600 sm:col-span-2">
                  Email
                  <input
                    type="email"
                    value={passengerForm.email}
                    onChange={(e) => setPassengerForm({ ...passengerForm, email: e.target.value })}
                    className="mt-1 min-h-[36px] w-full rounded border border-slate-300 bg-white px-2 text-sm"
                  />
                </label>
                <button
                  type="submit"
                  className="min-h-[36px] rounded bg-blue-800 px-3 text-xs font-bold text-white sm:col-span-2"
                >
                  Save Passenger Details
                </button>
              </form>
            )}
            <div className="divide-y divide-slate-100 text-xs">
              {bookings
                .filter((b) => b.userId === inspectPassenger.id || b.passengerPhone === inspectPassenger.phone)
                .map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <div className="font-mono font-bold text-slate-900">{b.bookingCode} · {b.seatNumbers.join(', ')}</div>
                      <div className="text-slate-600">
                        {b.tripSnapshot.originCity} → {b.tripSnapshot.destinationCity} ({b.tripSnapshot.journeyDate})
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="font-bold">₹{b.totalFare.toLocaleString('en-IN')}</div>
                      <div className="text-[11px] capitalize text-slate-500">{b.bookingStatus}</div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
