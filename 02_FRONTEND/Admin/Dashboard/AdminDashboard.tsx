import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Lock,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Bell,
  RefreshCw,
  LogOut,
  ExternalLink,
  UserCog,
  ShieldAlert,
  ArrowLeft,
  Bus,
} from 'lucide-react';
import { apiFetch } from '../../Services/api.ts';
import { useApp } from '../../Context/AppContext.tsx';
import type {
  ActiveSessionItem,
  AuditLogItem,
  BookingItem,
  BusItem,
  BusReviewAdminItem,
  CouponInfo,
  LanguageItem,
  LocationItem,
  LoginHistoryItem,
  NotificationItem,
  PaymentGatewayItem,
  PaymentLedgerItem,
  QrPaymentSettings,
  QrPaymentSubmissionItem,
  RouteItem,
  SecurityEventItem,
  SeoSettings,
  SupportTicketItem,
  TripSearchResult,
  UserProfile,
  WebsiteCmsSettings,
} from '../../Services/types.ts';
import {
  ADMIN_MENU_GROUPS,
  type AdminOverviewData,
  type AdminReportData,
  type AdminNavItem,
  type AdminSectionId,
  type AdminUserRow,
} from '../Types/adminTypes.ts';
import { AdminOverviewSection } from '../Sections/AdminOverviewSection.tsx';
import { AdminBookingsSection } from '../Sections/AdminBookingsSection.tsx';
import { AdminFleetSection } from '../Sections/AdminFleetSection.tsx';
import { AdminFinanceSection } from '../Sections/AdminFinanceSection.tsx';
import { AdminWebsiteStaffSection } from '../Sections/AdminWebsiteStaffSection.tsx';
import { OwnerDashboard } from '../Operations/OwnerDashboard.tsx';
import { DriverDashboard } from '../Operations/DriverDashboard.tsx';

const STAFF_ROLE_SET = new Set([
  'super_admin',
  'admin',
  'manager',
  'booking_manager',
  'payment_manager',
  'support_staff',
  'operator',
]);

const OPERATIONS_PORTAL_ROLE_SET = new Set([...STAFF_ROLE_SET, 'bus_owner', 'driver']);

interface AdminDashboardProps {
  onExitAdmin?: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onExitAdmin }) => {
  const { user, authPortal, authLoading, setSessionUser, logout, settings, qrPayment, websiteCms, seo } = useApp();

  const [section, setSection] = useState<AdminSectionId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Auth form state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [submittingLogin, setSubmittingLogin] = useState(false);
  const [loading, setLoading] = useState(false);

  // Header utilities
  const [globalQuery, setGlobalQuery] = useState('');
  const [bookingSearchPreset, setBookingSearchPreset] = useState('');
  const [notifPopoverOpen, setNotifPopoverOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  // Enterprise Admin Data State
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [buses, setBuses] = useState<BusItem[]>([]);
  const [routes, setRoutes] = useState<RouteItem[]>([]);
  const [trips, setTrips] = useState<TripSearchResult[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [payments, setPayments] = useState<PaymentLedgerItem[]>([]);
  const [gateways, setGateways] = useState<PaymentGatewayItem[]>([]);
  const [adminQrSettings, setAdminQrSettings] = useState<QrPaymentSettings>(qrPayment);
  const [qrPayments, setQrPayments] = useState<QrPaymentSubmissionItem[]>([]);
  const [coupons, setCoupons] = useState<CouponInfo[]>([]);
  const [reviews, setReviews] = useState<BusReviewAdminItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [languages, setLanguages] = useState<LanguageItem[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicketItem[]>([]);
  const [adminCms, setAdminCms] = useState<WebsiteCmsSettings>(websiteCms);
  const [adminSeo, setAdminSeo] = useState<SeoSettings>(seo);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEventItem[]>([]);
  const [activeSessions, setActiveSessions] = useState<ActiveSessionItem[]>([]);
  const [reports, setReports] = useState<AdminReportData>({
    byRoute: [],
    byChannel: [],
    byPaymentMethod: [],
    dailySummary: [],
  });

  const isStaff = Boolean(user && authPortal === 'admin' && STAFF_ROLE_SET.has(user.role));
  const isBusOwnerPortal = Boolean(user && authPortal === 'admin' && user.role === 'bus_owner');
  const isDriverPortal = Boolean(user && authPortal === 'admin' && user.role === 'driver');
  const isSuperAdmin = user?.role === 'super_admin';

  const hasPermission = useCallback(
    (permKey: string, item?: AdminNavItem) => {
      if (!user || !STAFF_ROLE_SET.has(user.role)) return false;
      if (item?.superAdminOnly || permKey === 'security_activity') {
        return user.role === 'super_admin';
      }
      if (user.role === 'super_admin' || permKey === 'dashboard') return true;
      const perms = user.permissions || [];
      return perms.includes('all') || perms.includes(permKey);
    },
    [user]
  );

  const loadAllAdminData = useCallback(async () => {
    if (!isStaff) return;
    setLoading(true);
    try {
      const allow = <T,>(permitted: boolean, path: string): Promise<T | null> =>
        permitted ? apiFetch<T>(path) : Promise.resolve(null);

      const results = await Promise.allSettled([
        allow<AdminOverviewData>(hasPermission('dashboard'), '/api/admin/overview'),
        allow<{ locations: LocationItem[] }>(
          hasPermission('routes') || hasPermission('fleet') || hasPermission('bookings') || hasPermission('locations'),
          '/api/admin/locations'
        ),
        allow<{ buses: BusItem[] }>(
          hasPermission('fleet') ||
            hasPermission('routes') ||
            hasPermission('trips') ||
            hasPermission('seats') ||
            hasPermission('buses') ||
            hasPermission('operators'),
          '/api/admin/buses'
        ),
        allow<{ routes: RouteItem[] }>(
          hasPermission('routes') ||
            hasPermission('fleet') ||
            hasPermission('trips') ||
            hasPermission('coupons') ||
            hasPermission('buses') ||
            hasPermission('reports'),
          '/api/admin/routes'
        ),
        allow<{ trips: TripSearchResult[] }>(
          hasPermission('routes') ||
            hasPermission('fleet') ||
            hasPermission('trips') ||
            hasPermission('seats') ||
            hasPermission('bookings') ||
            hasPermission('buses'),
          '/api/admin/trips'
        ),
        allow<{ bookings: BookingItem[] }>(
          hasPermission('bookings') ||
            hasPermission('refunds') ||
            hasPermission('cancellations') ||
            hasPermission('passengers') ||
            hasPermission('qr'),
          '/api/admin/bookings'
        ),
        allow<{ users: AdminUserRow[] }>(hasPermission('passengers') || hasPermission('staff'), '/api/admin/users'),
        allow<{ payments: PaymentLedgerItem[] }>(
          hasPermission('payments') || hasPermission('refunds'),
          '/api/admin/payments'
        ),
        allow<{ gateways: PaymentGatewayItem[] }>(
          hasPermission('payment_gateways') || hasPermission('payment-gateways') || hasPermission('payments'),
          '/api/admin/payment-gateways'
        ),
        allow<{ qrSettings: QrPaymentSettings }>(
          hasPermission('qr') || hasPermission('qr-settings') || hasPermission('payments'),
          '/api/admin/qr-settings'
        ),
        allow<{ qrPayments: QrPaymentSubmissionItem[] }>(
          hasPermission('qr') || hasPermission('qr-settings') || hasPermission('payments'),
          '/api/admin/qr-payments'
        ),
        allow<{ coupons: CouponInfo[] }>(hasPermission('coupons'), '/api/admin/coupons'),
        allow<{ reviews: BusReviewAdminItem[] }>(hasPermission('reviews'), '/api/admin/reviews'),
        allow<{ notifications: NotificationItem[] }>(hasPermission('notifications'), '/api/admin/notifications'),
        allow<{ languages: LanguageItem[] }>(
          hasPermission('cms') || hasPermission('settings') || hasPermission('website'),
          '/api/admin/languages'
        ),
        allow<{ tickets: SupportTicketItem[] }>(hasPermission('support'), '/api/admin/support'),
        allow<{ websiteCms: WebsiteCmsSettings }>(hasPermission('cms') || hasPermission('website'), '/api/admin/website-cms'),
        allow<{ seo: SeoSettings }>(hasPermission('seo'), '/api/admin/seo'),
        allow<{ history: LoginHistoryItem[] }>(hasPermission('security'), '/api/admin/login-history'),
        allow<{ logs: AuditLogItem[] }>(hasPermission('security'), '/api/admin/audit-logs'),
        allow<AdminReportData>(hasPermission('reports'), '/api/admin/reports'),
        allow<{ events: SecurityEventItem[] }>(isSuperAdmin, '/api/admin/security-events'),
        allow<{ sessions: ActiveSessionItem[] }>(isSuperAdmin, '/api/admin/sessions'),
      ]);

      const pick = <T,>(idx: number): T | null => {
        const res = results[idx];
        return res && res.status === 'fulfilled' ? (res.value as T) : null;
      };

      const ov = pick<AdminOverviewData>(0);
      if (ov) setOverview(ov);
      const loc = pick<{ locations: LocationItem[] }>(1);
      if (loc) setLocations(loc.locations);
      const bs = pick<{ buses: BusItem[] }>(2);
      if (bs) setBuses(bs.buses);
      const rt = pick<{ routes: RouteItem[] }>(3);
      if (rt) setRoutes(rt.routes);
      const tr = pick<{ trips: TripSearchResult[] }>(4);
      if (tr) setTrips(tr.trips);
      const bk = pick<{ bookings: BookingItem[] }>(5);
      if (bk) setBookings(bk.bookings);
      const us = pick<{ users: AdminUserRow[] }>(6);
      if (us) setUsers(us.users);
      const pay = pick<{ payments: PaymentLedgerItem[] }>(7);
      if (pay) setPayments(pay.payments);
      const gw = pick<{ gateways: PaymentGatewayItem[] }>(8);
      if (gw) setGateways(gw.gateways);
      const qrs = pick<{ qrSettings: QrPaymentSettings }>(9);
      if (qrs) setAdminQrSettings(qrs.qrSettings);
      const qrp = pick<{ qrPayments: QrPaymentSubmissionItem[] }>(10);
      if (qrp) setQrPayments(qrp.qrPayments);
      const cp = pick<{ coupons: CouponInfo[] }>(11);
      if (cp) setCoupons(cp.coupons);
      const rv = pick<{ reviews: BusReviewAdminItem[] }>(12);
      if (rv) setReviews(rv.reviews);
      const ntf = pick<{ notifications: NotificationItem[] }>(13);
      if (ntf) setNotifications(ntf.notifications);
      const lng = pick<{ languages: LanguageItem[] }>(14);
      if (lng) setLanguages(lng.languages);
      const sup = pick<{ tickets: SupportTicketItem[] }>(15);
      if (sup) setSupportTickets(sup.tickets);
      const cms = pick<{ websiteCms: WebsiteCmsSettings }>(16);
      if (cms) setAdminCms(cms.websiteCms);
      const seoRes = pick<{ seo: SeoSettings }>(17);
      if (seoRes) setAdminSeo(seoRes.seo);
      const lh = pick<{ history: LoginHistoryItem[] }>(18);
      if (lh) setLoginHistory(lh.history);
      const aud = pick<{ logs: AuditLogItem[] }>(19);
      if (aud) setAuditLogs(aud.logs);
      const rep = pick<AdminReportData>(20);
      if (rep) setReports(rep);
      const secEv = pick<{ events: SecurityEventItem[] }>(21);
      setSecurityEvents(secEv ? secEv.events : []);
      const sessRes = pick<{ sessions: ActiveSessionItem[] }>(22);
      setActiveSessions(sessRes ? sessRes.sessions : []);
    } finally {
      setLoading(false);
    }
  }, [isStaff, isSuperAdmin, hasPermission]);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData]);

  useEffect(() => {
    if (!authLoading && !user && typeof window !== 'undefined' && window.location.pathname !== '/admin') {
      window.history.replaceState({}, '', '/admin');
    }
  }, [authLoading, user]);

  const handleLoadReportsRange = async (from: string, to: string) => {
    const rep = await apiFetch<AdminReportData>(`/api/admin/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
    setReports(rep);
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setSubmittingLogin(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/admin/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      if (!OPERATIONS_PORTAL_ROLE_SET.has(res.user.role)) {
        setLoginError('Access denied. This account does not have admin, staff, bus owner, or driver privileges.');
        return;
      }
      setPassword('');
      setSessionUser(res.token, res.user, 'admin');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Admin sign-in failed');
    } finally {
      setSubmittingLogin(false);
    }
  };

  const pendingQrCount = useMemo(
    () => qrPayments.filter((q) => q.status === 'pending_review' || q.status === 'more_info_requested').length,
    [qrPayments]
  );
  const openSupportCount = useMemo(
    () => supportTickets.filter((t) => t.status !== 'resolved').length,
    [supportTickets]
  );
  const pendingRefundCount = useMemo(
    () => bookings.filter((b) => b.paymentStatus === 'refund_pending').length,
    [bookings]
  );

  const globalResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    const hits: Array<{ title: string; subtitle: string; target: AdminSectionId; searchKey?: string }> = [];

    for (const b of bookings) {
      if (
        b.bookingCode.toLowerCase().includes(q) ||
        b.passengerName.toLowerCase().includes(q) ||
        b.passengerPhone.includes(q) ||
        (b.utrReference || '').toLowerCase().includes(q)
      ) {
        hits.push({
          title: `Booking ${b.bookingCode} · ${b.passengerName}`,
          subtitle: `${b.tripSnapshot.originCity} → ${b.tripSnapshot.destinationCity} (${b.bookingStatus})`,
          target: 'bookings',
          searchKey: b.bookingCode,
        });
      }
      if (hits.length >= 6) break;
    }

    for (const bus of buses) {
      if (bus.name.toLowerCase().includes(q) || bus.registrationNumber.toLowerCase().includes(q)) {
        hits.push({
          title: `Bus: ${bus.name}`,
          subtitle: `${bus.registrationNumber} · ${bus.busType}`,
          target: 'buses',
        });
      }
    }

    for (const rt of routes) {
      if (rt.name.toLowerCase().includes(q) || rt.code.toLowerCase().includes(q)) {
        hits.push({
          title: `Route: ${rt.name}`,
          subtitle: `${rt.code} · ${rt.distanceKm} km`,
          target: 'routes',
        });
      }
    }

    for (const qp of qrPayments) {
      if (qp.utrReference.toLowerCase().includes(q)) {
        hits.push({
          title: `QR UTR ${qp.utrReference}`,
          subtitle: `${qp.bookingCode} · ₹${qp.amount} (${qp.status})`,
          target: 'qr-settings',
        });
      }
    }

    return hits.slice(0, 10);
  }, [globalQuery, bookings, buses, routes, qrPayments]);

  const navigateSection = (next: AdminSectionId) => {
    setSection(next);
    setMobileDrawerOpen(false);
    setNotifPopoverOpen(false);
    setProfileMenuOpen(false);
  };

  if (authLoading) {
    return (
      <div className="jt-admin-gate">
        <div className="jt-admin-gate-card p-8 text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-[#d5e2f4] border-t-[#0756C9]" />
          <p className="mt-4 text-sm font-bold text-[#062B63]">Verifying Admin Session...</p>
        </div>
      </div>
    );
  }

  if (isBusOwnerPortal && user) {
    return <OwnerDashboard onExitAdmin={onExitAdmin} />;
  }

  if (isDriverPortal && user) {
    return <DriverDashboard onExitAdmin={onExitAdmin} />;
  }

  if (user && !isStaff) {
    return (
      <div className="jt-admin-gate">
        <div className="jt-admin-gate-card">
          <div className="jt-admin-gate-head">
            <div className="jt-admin-gate-brand">
              <span className="jt-sidebar-logo"><Bus className="h-5 w-5" /></span>
              <div>
                <div className="jt-admin-gate-brand-name">Jharkhand <em>Tourist</em></div>
                <small>Restricted Admin Portal</small>
              </div>
            </div>
            <h1>Access Denied (403)</h1>
            <p>{settings.companyName} Restricted Admin Portal</p>
          </div>
          <div className="jt-admin-gate-body">
            <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <p>
                You are signed in as <strong>{user.name}</strong> ({authPortal === 'customer' ? 'customer portal session' : user.role}).
                Only authorized Admin, Manager, Finance, Support Staff, Bus Owner, or Bus Driver accounts signed in through
                this operations portal can access it.
              </p>
            </div>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={logout}
                className="jt-btn jt-btn-yellow jt-btn-block min-h-[46px]"
              >
                Sign Out &amp; Switch to Admin Account
              </button>
              {onExitAdmin && (
                <button
                  type="button"
                  onClick={onExitAdmin}
                  className="jt-btn jt-btn-outline jt-btn-block min-h-[46px]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Return to Public Website
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="jt-admin-gate">
        <div className="jt-admin-gate-card">
          <div className="jt-admin-gate-head">
            <div className="jt-admin-gate-brand">
              <span className="jt-sidebar-logo"><Bus className="h-5 w-5" /></span>
              <div>
                <div className="jt-admin-gate-brand-name">Jharkhand <em>Tourist</em></div>
                <small>Enterprise Management Console</small>
              </div>
            </div>
            <h1>Admin &amp; Operations Login</h1>
            <p>{settings.companyName} Enterprise Management</p>
          </div>
          <div className="jt-admin-gate-body">
            <form onSubmit={handleAdminLogin} className="space-y-4">
              {loginError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">
                  {loginError}
                </div>
              )}
              <div>
                <label htmlFor="admin-identifier" className="jt-form-label">
                  Admin Username, Email or Mobile
                </label>
                <input
                  id="admin-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="admin"
                  className="jt-field"
                />
              </div>
              <div>
                <label htmlFor="admin-password" className="jt-form-label">
                  Password
                </label>
                <input
                  id="admin-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="jt-field"
                />
              </div>
              <button
                type="submit"
                disabled={submittingLogin}
                className="jt-btn jt-btn-yellow jt-btn-block min-h-[48px]"
              >
                {submittingLogin ? 'Signing In...' : 'Sign In to Admin Dashboard'}
              </button>
            </form>

            {onExitAdmin && (
              <button
                type="button"
                onClick={onExitAdmin}
                className="jt-btn jt-btn-outline jt-btn-block mt-4 min-h-[42px] text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to Public Website
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const activeNavItem = ADMIN_MENU_GROUPS.flatMap((g) => g.items).find((i) => i.id === section);
  const canViewActiveSection = !activeNavItem || hasPermission(activeNavItem.permissionKey, activeNavItem);

  const renderSidebarContent = (collapsed: boolean) => (
    <div className="jt-admin-sidebar-scroll">
      <div className="jt-sidebar-brand">
        {!collapsed && (
          <div className="jt-sidebar-brand-main">
            <span className="jt-sidebar-logo"><Bus className="h-5 w-5" /></span>
            <div className="min-w-0">
              <div className="jt-sidebar-brand-name">
                {settings.companyName === 'Jharkhand Tourist' ? (
                  <>Jharkhand <em>Tourist</em></>
                ) : (
                  settings.companyName
                )}
              </div>
              <div className="jt-sidebar-role">{user!.role.replace(/_/g, ' ')} Console</div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          aria-label="Toggle sidebar width"
          className="jt-sidebar-collapse"
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      <nav className="jt-sidebar-nav">
        {ADMIN_MENU_GROUPS.map((group) => {
          const visibleItems = group.items.filter((it) => hasPermission(it.permissionKey, it));
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.title}>
              {!collapsed && (
                <div className="jt-sidebar-group-title">{group.title}</div>
              )}
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  const badgeCount =
                    item.id === 'qr-settings'
                      ? pendingQrCount
                      : item.id === 'support'
                      ? openSupportCount
                      : item.id === 'refunds'
                      ? pendingRefundCount
                      : 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={collapsed ? item.label : undefined}
                      onClick={() => navigateSection(item.id)}
                      className={`jt-sidebar-link ${active ? 'is-active' : ''} ${collapsed ? 'jt-sidebar-collapsed-link' : ''}`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!collapsed && badgeCount > 0 && (
                        <span className="jt-sidebar-badge">{badgeCount}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {!collapsed && (
        <div className="jt-sidebar-promo">
          <div className="jt-sidebar-promo-title">Operations at a glance</div>
          <div className="jt-sidebar-promo-text">Track bookings, verify payments and keep your fleet moving smoothly.</div>
        </div>
      )}
    </div>
  );

  return (
    <div className={`jt-admin-shell ${sidebarCollapsed ? 'is-collapsed' : ''}`}>
      {/* DESKTOP SIDEBAR */}
      <aside className={`jt-admin-sidebar ${sidebarCollapsed ? 'is-collapsed' : ''}`}>
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* MOBILE DRAWER */}
      {mobileDrawerOpen && (
        <div className="jt-admin-mobile-drawer">
          <div className="jt-admin-mobile-scrim" onClick={() => setMobileDrawerOpen(false)} />
          <aside className="jt-admin-mobile-panel">
            <div className="jt-admin-mobile-head">
              <span>Admin Navigation</span>
              <button type="button" onClick={() => setMobileDrawerOpen(false)} className="jt-sidebar-collapse" aria-label="Close admin navigation">
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* MAIN WORKSPACE */}
      <div className="jt-admin-main">
        {/* Enterprise Top Header Bar */}
        <header className="jt-admin-topbar">
          <div className="jt-admin-topbar-left">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open admin menu"
              className="jt-admin-mobile-menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="jt-admin-breadcrumb">
                Admin Console / <strong>{activeNavItem?.label || 'Dashboard'}</strong>
              </div>
              <h1 className="jt-admin-page-title">{activeNavItem?.label || 'Dashboard'}</h1>
            </div>
          </div>

          {/* Global Search Input */}
          <div className="jt-admin-search">
            <Search className="jt-admin-search-icon" />
            <input
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder="Search booking, UTR, bus, route..."
              className="jt-admin-search-input"
            />
            {globalQuery.trim() && (
              <div className="jt-admin-search-results">
                {globalResults.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-slate-500">No matching records found.</div>
                ) : (
                  globalResults.map((hit, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (hit.searchKey) setBookingSearchPreset(hit.searchKey);
                        setGlobalQuery('');
                        navigateSection(hit.target);
                      }}
                      className="flex w-full flex-col rounded-lg px-3 py-2 text-left hover:bg-slate-100"
                    >
                      <span className="text-xs font-bold text-slate-900">{hit.title}</span>
                      <span className="text-[11px] text-slate-500">{hit.subtitle}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Right Controls: Refresh, Notification Bell, Profile */}
          <div className="jt-admin-topbar-actions">
            <button
              type="button"
              onClick={loadAllAdminData}
              disabled={loading}
              title="Refresh admin metrics"
              className="jt-admin-icon-btn"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{loading ? 'Syncing...' : 'Refresh'}</span>
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setNotifPopoverOpen((v) => !v);
                }}
                aria-label="Action notifications"
                className="jt-admin-icon-btn relative"
              >
                <Bell className="h-4 w-4" />
                {pendingQrCount + openSupportCount + pendingRefundCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white">
                    {pendingQrCount + openSupportCount + pendingRefundCount}
                  </span>
                )}
              </button>
              {notifPopoverOpen && (
                <div className="jt-admin-popover space-y-2">
                  <div className="font-bold text-slate-900">Pending Operational Alerts</div>
                  <button
                    type="button"
                    onClick={() => navigateSection('qr-settings')}
                    className="flex w-full items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-left hover:bg-amber-100"
                  >
                    <span className="font-semibold text-amber-900">QR UTRs Awaiting Review</span>
                    <span className="font-mono font-bold text-amber-900">{pendingQrCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('refunds')}
                    className="flex w-full items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-left hover:bg-slate-100"
                  >
                    <span className="font-semibold text-slate-800">Pending Refund Requests</span>
                    <span className="font-mono font-bold text-slate-900">{pendingRefundCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('support')}
                    className="flex w-full items-center justify-between rounded-lg bg-blue-50 px-3 py-2 text-left hover:bg-blue-100"
                  >
                    <span className="font-semibold text-blue-900">Open Support Tickets</span>
                    <span className="font-mono font-bold text-blue-900">{openSupportCount}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Admin Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifPopoverOpen(false);
                  setProfileMenuOpen((v) => !v);
                }}
                className="jt-admin-profile-btn"
              >
                <span className="jt-admin-avatar">
                  {user!.name.charAt(0).toUpperCase()}
                </span>
                <span className="hidden max-w-[110px] truncate sm:inline">{user!.name}</span>
              </button>
              {profileMenuOpen && (
                <div className="jt-admin-popover !w-56">
                  <div className="border-b border-slate-100 px-3 py-2">
                    <div className="truncate font-bold text-slate-900">{user!.name}</div>
                    <div className="text-[11px] capitalize text-slate-500">{user!.role.replace(/_/g, ' ')}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateSection('profile')}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <UserCog className="h-3.5 w-3.5" /> Admin Profile &amp; Security
                  </button>
                  {onExitAdmin && (
                    <button
                      type="button"
                      onClick={onExitAdmin}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Back to Customer Portal
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={logout}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-red-700 hover:bg-red-50"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="jt-admin-content">
          {!canViewActiveSection ? (
            <div className="jt-card p-6 text-center">
              <ShieldAlert className="mx-auto h-8 w-8 text-amber-600" />
              <h2 className="mt-2 font-display text-base font-extrabold text-[#041D42]">Restricted Module</h2>
              <p className="mt-1 text-xs text-slate-600">
                Your current role (<strong className="capitalize">{user!.role.replace(/_/g, ' ')}</strong>) does not have permission to access {activeNavItem?.label}.
              </p>
            </div>
          ) : section === 'dashboard' && overview ? (
            <AdminOverviewSection
              overview={overview}
              pendingQrCount={pendingQrCount}
              onNavigate={navigateSection}
            />
          ) : section === 'bookings' || section === 'refunds' || section === 'cancellations' ? (
            <AdminBookingsSection
              section={section}
              bookings={bookings}
              trips={trips}
              initialSearch={bookingSearchPreset}
              onRefresh={loadAllAdminData}
              onNavigate={navigateSection}
            />
          ) : section === 'buses' ||
            section === 'routes' ||
            section === 'seats' ||
            section === 'operators' ||
            section === 'locations' ? (
            <AdminFleetSection
              section={section}
              locations={locations}
              buses={buses}
              routes={routes}
              trips={trips}
              onRefresh={loadAllAdminData}
            />
          ) : section === 'payments' ||
            section === 'payment-gateways' ||
            section === 'qr-settings' ||
            section === 'coupons' ||
            section === 'reports' ? (
            <AdminFinanceSection
              section={section}
              payments={payments}
              gateways={gateways}
              qrSettings={adminQrSettings}
              qrPayments={qrPayments}
              coupons={coupons}
              routes={routes}
              buses={buses}
              reports={reports}
              onRefresh={loadAllAdminData}
              onLoadReportsRange={handleLoadReportsRange}
              onNavigate={navigateSection}
            />
          ) : section === 'passengers' ||
            section === 'reviews' ||
            section === 'support' ||
            section === 'notifications' ||
            section === 'website' ||
            section === 'seo' ||
            section === 'staff' ||
            section === 'settings' ||
            section === 'security' ||
            section === 'security-activity' ||
            section === 'profile' ? (
            <AdminWebsiteStaffSection
              section={section}
              users={users}
              bookings={bookings}
              reviews={reviews}
              supportTickets={supportTickets}
              notifications={notifications}
              languages={languages}
              websiteCms={adminCms}
              seo={adminSeo}
              loginHistory={loginHistory}
              auditLogs={auditLogs}
              securityEvents={securityEvents}
              activeSessions={activeSessions}
              onRefresh={loadAllAdminData}
            />
          ) : (
            <div className="jt-skeleton h-48 w-full" />
          )}
        </main>
      </div>
    </div>
  );

};
