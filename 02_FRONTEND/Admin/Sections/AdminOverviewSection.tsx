import React, { useState } from 'react';
import {
  Plus,
  QrCode,
  CalendarPlus,
  Bus,
  ArrowUpRight,
  Activity,
  Ticket,
  CheckCircle2,
  Clock,
  XCircle,
  Users,
  Wallet,
  CreditCard,
  Headphones,
  Star,
  Tag,
  ShieldCheck,
} from 'lucide-react';
import type { AdminOverviewData, AdminSectionId } from '../Types/adminTypes.ts';

interface AdminOverviewSectionProps {
  overview: AdminOverviewData;
  pendingQrCount: number;
  onNavigate: (section: AdminSectionId) => void;
}

const STATUS_COLORS: Record<string, string> = {
  confirmed: '#0e9f6e',
  payment_pending: '#f5a623',
  pending: '#f5a623',
  cancelled: '#e13b4d',
  refunded: '#6d4fd8',
  completed: '#0756c9',
};

const statusLabel = (status: string) => status.replace(/_/g, ' ');

export const AdminOverviewSection: React.FC<AdminOverviewSectionProps> = ({
  overview,
  pendingQrCount,
  onNavigate,
}) => {
  const [chartWindow, setChartWindow] = useState<'daily' | 'monthly'>('daily');
  const { kpis, charts, recentBookings, recentActivities } = overview;

  const primaryKpis: Array<{
    label: string;
    value: string;
    subtext: string;
    tone: 'blue' | 'green' | 'amber' | 'red' | 'teal' | 'navy';
    icon: React.ReactNode;
    target: AdminSectionId;
  }> = [
    {
      label: 'Total Bookings',
      value: kpis.totalBookings.toLocaleString('en-IN'),
      subtext: 'All time bookings',
      tone: 'blue',
      icon: <Ticket className="h-5 w-5" />,
      target: 'bookings',
    },
    {
      label: 'Confirmed Bookings',
      value: kpis.confirmedBookings.toLocaleString('en-IN'),
      subtext: `${kpis.totalBookings > 0 ? Math.round((kpis.confirmedBookings / kpis.totalBookings) * 100) : 0}% of total bookings`,
      tone: 'green',
      icon: <CheckCircle2 className="h-5 w-5" />,
      target: 'bookings',
    },
    {
      label: 'Pending Bookings',
      value: kpis.pendingBookings.toLocaleString('en-IN'),
      subtext: `${pendingQrCount} awaiting QR verify`,
      tone: 'amber',
      icon: <Clock className="h-5 w-5" />,
      target: pendingQrCount > 0 ? 'qr-settings' : 'bookings',
    },
    {
      label: 'Cancelled Bookings',
      value: kpis.cancelledBookings.toLocaleString('en-IN'),
      subtext: 'Seats released to inventory',
      tone: 'red',
      icon: <XCircle className="h-5 w-5" />,
      target: 'cancellations',
    },
    {
      label: 'Total Passengers',
      value: kpis.totalPassengers.toLocaleString('en-IN'),
      subtext: 'Registered customer accounts',
      tone: 'teal',
      icon: <Users className="h-5 w-5" />,
      target: 'passengers',
    },
    {
      label: 'Total Revenue',
      value: `₹${kpis.totalRevenue.toLocaleString('en-IN')}`,
      subtext: 'Verified paid bookings',
      tone: 'green',
      icon: <Wallet className="h-5 w-5" />,
      target: 'reports',
    },
    {
      label: "Today's Revenue",
      value: `₹${kpis.todayRevenue.toLocaleString('en-IN')}`,
      subtext: 'Collected today',
      tone: 'blue',
      icon: <CreditCard className="h-5 w-5" />,
      target: 'payments',
    },
    {
      label: 'Active Buses',
      value: kpis.activeBuses.toLocaleString('en-IN'),
      subtext: `${kpis.scheduledTrips} scheduled trips`,
      tone: 'navy',
      icon: <Bus className="h-5 w-5" />,
      target: 'buses',
    },
  ];

  const secondaryMetrics: Array<{
    label: string;
    value: string;
    icon: React.ReactNode;
    target: AdminSectionId;
  }> = [
    {
      label: "Today's Bookings",
      value: kpis.todayBookings.toLocaleString('en-IN'),
      icon: <Ticket className="h-4 w-4" />,
      target: 'bookings',
    },
    {
      label: 'Monthly Revenue',
      value: `₹${kpis.monthlyRevenue.toLocaleString('en-IN')}`,
      icon: <Wallet className="h-4 w-4" />,
      target: 'reports',
    },
    {
      label: 'Total Routes',
      value: kpis.activeRoutes.toLocaleString('en-IN'),
      icon: <Activity className="h-4 w-4" />,
      target: 'routes',
    },
    {
      label: 'Scheduled Trips',
      value: kpis.scheduledTrips.toLocaleString('en-IN'),
      icon: <CalendarPlus className="h-4 w-4" />,
      target: 'routes',
    },
    {
      label: 'Pending Payments',
      value: kpis.pendingPayments.toLocaleString('en-IN'),
      icon: <CreditCard className="h-4 w-4" />,
      target: 'payments',
    },
    {
      label: 'Refund Requests',
      value: kpis.refundRequests.toLocaleString('en-IN'),
      icon: <XCircle className="h-4 w-4" />,
      target: 'refunds',
    },
    {
      label: 'Open Support Tickets',
      value: kpis.openSupportTickets.toLocaleString('en-IN'),
      icon: <Headphones className="h-4 w-4" />,
      target: 'support',
    },
  ];

  const series =
    chartWindow === 'daily'
      ? charts.dailyBookings.map((d) => ({ label: d.date.slice(5), bookings: d.bookings, revenue: d.revenue }))
      : charts.monthlyRevenueSeries.map((m) => ({ label: m.month, bookings: m.bookings, revenue: m.revenue }));

  const maxRev = Math.max(1, ...series.map((s) => s.revenue));
  const maxBookings = Math.max(1, ...series.map((s) => s.bookings));
  const totalDist = Math.max(
    1,
    charts.statusDistribution.reduce((acc, s) => acc + Number(s.count || 0), 0)
  );
  const hasStatusData = charts.statusDistribution.some((s) => Number(s.count) > 0);

  let cumulative = 0;
  const donutStops = charts.statusDistribution
    .filter((s) => Number(s.count) > 0)
    .map((s) => {
      const startPct = (cumulative / totalDist) * 100;
      cumulative += Number(s.count);
      const endPct = (cumulative / totalDist) * 100;
      const color = STATUS_COLORS[s.status] || '#0756c9';
      return `${color} ${startPct.toFixed(2)}% ${endPct.toFixed(2)}%`;
    })
    .join(', ');
  const donutBackground = hasStatusData
    ? `conic-gradient(${donutStops})`
    : 'conic-gradient(#e5edf7 0% 100%)';

  const maxChannelRevenue = Math.max(1, ...overview.channelBreakdown.map((ch) => Number(ch.revenue)));

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Welcome Banner */}
      <section className="jt-admin-welcome">
        <div className="jt-admin-welcome-copy">
          <span className="jt-admin-welcome-kicker">
            <Activity className="h-3 w-3" /> Admin Dashboard
          </span>
          <h2>Welcome back, <em>Admin!</em> 👋</h2>
          <p>Here&apos;s what&apos;s happening with your bus bookings today.</p>
          <span className="jt-admin-welcome-tagline">Your Journey, Our Priority.</span>
        </div>
      </section>

      {/* Quick Actions Bar */}
      <div className="jt-quick-actions">
        <div className="jt-quick-actions-label">
          Quick Actions: Jump directly to daily dispatch, verification, or fleet workflows
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('bookings')}
            className="jt-quick-action is-navy"
          >
            <Plus className="h-3.5 w-3.5" /> New Manual Booking
          </button>
          <button
            type="button"
            onClick={() => onNavigate('qr-settings')}
            className="jt-quick-action is-yellow"
          >
            <QrCode className="h-3.5 w-3.5" />
            Verify QR UTRs ({pendingQrCount})
          </button>
          <button
            type="button"
            onClick={() => onNavigate('routes')}
            className="jt-quick-action"
          >
            <CalendarPlus className="h-3.5 w-3.5 text-emerald-600" /> Schedule Trip
          </button>
          <button
            type="button"
            onClick={() => onNavigate('buses')}
            className="jt-quick-action"
          >
            <Bus className="h-3.5 w-3.5" /> Manage Buses
          </button>
        </div>
      </div>

      {/* 8 Primary KPI Cards */}
      <div className="jt-kpi-grid">
        {primaryKpis.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigate(card.target)}
            className={`jt-kpi-card group tone-${card.tone}`}
          >
            <div className="jt-kpi-top">
              <span className="jt-kpi-icon">{card.icon}</span>
              <span className="jt-kpi-label">{card.label}</span>
              <ArrowUpRight className="ml-auto h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </div>
            <div className="jt-kpi-value tabular-nums">{card.value}</div>
            <div className="jt-kpi-sub">{card.subtext}</div>
          </button>
        ))}
      </div>

      {/* Secondary Live Metrics */}
      <div className="jt-secondary-metrics">
        {secondaryMetrics.map((metric) => (
          <button
            key={metric.label}
            type="button"
            onClick={() => onNavigate(metric.target)}
            className="jt-metric-mini"
          >
            <span className="min-w-0">
              <span className="jt-metric-mini-label block">{metric.label}</span>
              <span className="jt-metric-mini-value block tabular-nums">{metric.value}</span>
            </span>
            {metric.icon}
          </button>
        ))}
      </div>

      {/* Analytics Row: Booking Analytics, Status Overview, Recent Activity */}
      <div className="jt-admin-grid-3">
        {/* Booking Analytics */}
        <div className="jt-admin-panel">
          <div className="jt-admin-panel-head">
            <h3>
              <Activity className="h-4 w-4" />
              Booking Analytics
            </h3>
            <div className="jt-segment">
              <button
                type="button"
                onClick={() => setChartWindow('daily')}
                className={`jt-segment-btn ${chartWindow === 'daily' ? 'is-active' : ''}`}
              >
                Daily
              </button>
              <button
                type="button"
                onClick={() => setChartWindow('monthly')}
                className={`jt-segment-btn ${chartWindow === 'monthly' ? 'is-active' : ''}`}
              >
                Monthly
              </button>
            </div>
          </div>
          <div className="jt-admin-panel-body">
            <p className="text-[11px] text-slate-500">
              {chartWindow === 'daily'
                ? 'Daily bookings & paid revenue (last 14 days)'
                : 'Monthly revenue trend (last 6 months)'}{' '}
              · calculated from the live bookings ledger
            </p>
            {series.length === 0 ? (
              <div className="jt-admin-empty">No bookings recorded in this window yet.</div>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="overflow-x-auto pb-1">
                  <div className="jt-chart">
                    {series.map((pt) => {
                      const pct = Math.max(8, Math.round((pt.revenue / maxRev) * 100));
                      const bPct = Math.max(6, Math.round((pt.bookings / maxBookings) * 100));
                      return (
                        <div key={pt.label} className="jt-chart-col">
                          <div className="jt-chart-bars">
                            <div
                              title={`${pt.label}: ₹${Number(pt.revenue).toLocaleString('en-IN')}`}
                              style={{ height: `${pct}%` }}
                              className="jt-chart-bar revenue"
                            />
                            <div
                              title={`${pt.label}: ${pt.bookings} bookings`}
                              style={{ height: `${bPct}%` }}
                              className="jt-chart-bar bookings"
                            />
                          </div>
                          <span className="jt-chart-label">{pt.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="jt-chart-legend">
                    <span><span className="jt-chart-swatch bg-[#0756C9]" /> Paid Revenue (₹)</span>
                    <span><span className="jt-chart-swatch bg-[#FFC400]" /> Booking Count</span>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-slate-600">
                    Peak: ₹{maxRev.toLocaleString('en-IN')} · {maxBookings} bookings
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Booking Status Overview */}
        <div className="jt-admin-panel">
          <div className="jt-admin-panel-head">
            <h3>
              <ShieldCheck className="h-4 w-4" />
              Booking Status Overview
            </h3>
          </div>
          <div className="jt-admin-panel-body">
            <div className="jt-donut-wrap">
              <div className="jt-donut" style={{ background: donutBackground }}>
                <div className="jt-donut-center">
                  <strong>{hasStatusData ? totalDist.toLocaleString('en-IN') : '0'}</strong>
                  <span>Total</span>
                </div>
              </div>
              <div className="jt-status-legend">
                {charts.statusDistribution.length === 0 ? (
                  <div className="jt-admin-empty !py-2">No status data yet.</div>
                ) : (
                  charts.statusDistribution.map((item) => {
                    const pct = Math.round((Number(item.count) / totalDist) * 100);
                    const color = STATUS_COLORS[item.status] || '#0756c9';
                    return (
                      <div key={item.status} className="jt-status-legend-row">
                        <span>
                          <span className="jt-status-dot" style={{ background: color }} />
                          <span className="capitalize">{statusLabel(item.status)}</span>
                        </span>
                        <strong>{item.count} ({pct}%)</strong>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Recent Booking Activity */}
        <div className="jt-admin-panel">
          <div className="jt-admin-panel-head">
            <h3>
              <Activity className="h-4 w-4" />
              Recent Booking Activity
            </h3>
            <button type="button" onClick={() => onNavigate('security')} className="jt-admin-link">
              Full Logs
            </button>
          </div>
          <div className="jt-admin-panel-body">
            {recentActivities.length === 0 ? (
              <div className="jt-admin-empty">No recent staff audit actions logged yet.</div>
            ) : (
              <div className="jt-activity-list">
                {recentActivities.slice(0, 6).map((act, idx) => (
                  <div key={act.id} className="jt-activity-item">
                    <span className={`jt-activity-dot ${idx % 3 === 1 ? 'is-warn' : idx % 3 === 2 ? 'is-info' : ''}`}>
                      <Activity className="h-3.5 w-3.5" />
                    </span>
                    <div className="jt-activity-copy">
                      <div className="jt-activity-title font-mono">{act.action}</div>
                      <div className="jt-activity-meta">
                        {act.actorName} ({act.actorRole}) · {act.entityType} #{act.entityId}
                      </div>
                    </div>
                    <span className="jt-activity-time">
                      {act.createdAt.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Latest Bookings Table */}
      <div className="jt-admin-panel">
        <div className="jt-admin-panel-head">
          <h3>
            <Ticket className="h-4 w-4" />
            Latest Bookings
          </h3>
          <button type="button" onClick={() => onNavigate('bookings')} className="jt-admin-link">
            Open All Bookings →
          </button>
        </div>
        {recentBookings.length === 0 ? (
          <div className="jt-admin-empty flex flex-col items-center gap-2 !py-10">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#eaf2ff] text-[#0756C9]">
              <Ticket className="h-6 w-6" />
            </span>
            <strong className="font-display text-sm font-extrabold text-[#041D42]">No bookings yet</strong>
            <span>New customer bookings will appear here as soon as they are created.</span>
          </div>
        ) : (
          <div className="jt-admin-table-wrap">
            <table className="jt-admin-table">
              <thead>
                <tr>
                  <th>Booking ID</th>
                  <th>Passenger</th>
                  <th>Route</th>
                  <th>Travel Date</th>
                  <th>Seats</th>
                  <th className="text-right">Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {recentBookings.slice(0, 8).map((b) => (
                  <tr key={b.id}>
                    <td className="font-mono font-bold text-[#041D42]">{b.bookingCode}</td>
                    <td>
                      <div className="font-semibold text-[#041D42]">{b.passengerName}</div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        {b.channel}
                      </div>
                    </td>
                    <td>
                      <div className="font-semibold text-[#062B63]">
                        {b.tripSnapshot.originCity} → {b.tripSnapshot.destinationCity}
                      </div>
                      <div className="text-[10px] text-slate-400">{b.tripSnapshot.busName}</div>
                    </td>
                    <td className="font-mono text-[11px] text-slate-600">{b.tripSnapshot.journeyDate}</td>
                    <td className="font-mono font-semibold">{b.seatNumbers.join(', ')}</td>
                    <td className="text-right font-mono font-bold tabular-nums text-[#041D42]">
                      ₹{b.totalFare.toLocaleString('en-IN')}
                    </td>
                    <td>
                      <span
                        className={`jt-badge ${
                          b.bookingStatus === 'confirmed'
                            ? 'jt-badge-green'
                            : b.bookingStatus === 'payment_pending' || b.bookingStatus === 'pending'
                            ? 'jt-badge-amber'
                            : 'jt-badge-red'
                        } capitalize`}
                      >
                        {statusLabel(b.bookingStatus)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Popular Routes & Top Performing Buses */}
      <div className="jt-admin-grid-2">
        <div className="jt-admin-panel">
          <div className="jt-admin-panel-head">
            <h3>
              <Tag className="h-4 w-4" />
              Popular Routes
            </h3>
            <button type="button" onClick={() => onNavigate('routes')} className="jt-admin-link">
              Manage Routes
            </button>
          </div>
          <div className="jt-admin-panel-body">
            {charts.popularRoutes.length === 0 ? (
              <div className="jt-admin-empty">No route performance data yet.</div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {charts.popularRoutes.map((rt) => (
                  <div key={rt.routeCode} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#041D42]">{rt.routeName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{rt.routeCode}</div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="font-bold text-[#041D42]">₹{Number(rt.revenue).toLocaleString('en-IN')}</div>
                      <div className="text-[11px] text-slate-500">{rt.bookings} bookings</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="jt-admin-panel">
          <div className="jt-admin-panel-head">
            <h3>
              <Star className="h-4 w-4" />
              Top Performing Buses
            </h3>
            <button type="button" onClick={() => onNavigate('buses')} className="jt-admin-link">
              View Fleet
            </button>
          </div>
          <div className="jt-admin-panel-body">
            {charts.topBuses.length === 0 ? (
              <div className="jt-admin-empty">No fleet performance data yet.</div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {charts.topBuses.map((bs) => (
                  <div key={bs.registrationNumber} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#041D42]">{bs.busName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{bs.registrationNumber}</div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="font-bold text-[#041D42]">₹{Number(bs.revenue).toLocaleString('en-IN')}</div>
                      <div className="text-[11px] text-slate-500">{bs.bookings} bookings</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Channel Revenue Split */}
      <div className="jt-admin-panel">
        <div className="jt-admin-panel-head">
          <h3>
            <CreditCard className="h-4 w-4" />
            Channel Revenue Split
          </h3>
        </div>
        <div className="jt-admin-panel-body">
          {overview.channelBreakdown.length === 0 ? (
            <div className="jt-admin-empty">No channel revenue data yet.</div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {overview.channelBreakdown.map((ch) => {
                const width = Math.max(6, Math.round((Number(ch.revenue) / maxChannelRevenue) * 100));
                return (
                  <div key={ch.channel} className="rounded-xl border border-[#e3ecf7] bg-[#f8fbff] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-extrabold capitalize text-[#041D42]">
                        {ch.channel}
                      </span>
                      <span className="jt-badge jt-badge-blue font-mono">{ch.count} bookings</span>
                    </div>
                    <div className="mt-2 font-mono text-lg font-extrabold text-[#0756C9] tabular-nums">
                      ₹{Number(ch.revenue).toLocaleString('en-IN')}
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e3edf9]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#0756C9] to-[#3b8df4]"
                        style={{ width: `${width}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
