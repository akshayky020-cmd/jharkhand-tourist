import {
  LayoutDashboard,
  TicketCheck,
  Bus,
  Route,
  Armchair,
  Users,
  CreditCard,
  Sliders,
  QrCode,
  Building2,
  MapPin,
  Tag,
  RotateCcw,
  Ban,
  Star,
  LifeBuoy,
  Bell,
  LayoutTemplate,
  SearchCheck,
  BarChart3,
  ShieldCheck,
  ShieldAlert,
  Settings,
  Lock,
  UserCog,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { BookingItem, UserRole } from '../../Services/types.ts';

export type AdminSectionId =
  | 'dashboard'
  | 'bookings'
  | 'buses'
  | 'routes'
  | 'seats'
  | 'passengers'
  | 'payments'
  | 'payment-gateways'
  | 'qr-settings'
  | 'operators'
  | 'locations'
  | 'coupons'
  | 'refunds'
  | 'cancellations'
  | 'reviews'
  | 'support'
  | 'notifications'
  | 'website'
  | 'seo'
  | 'reports'
  | 'staff'
  | 'settings'
  | 'security'
  | 'security-activity'
  | 'profile';

export interface AdminNavItem {
  id: AdminSectionId;
  label: string;
  icon: LucideIcon;
  permissionKey: string;
  superAdminOnly?: boolean;
}

export interface AdminNavGroup {
  title: string;
  items: AdminNavItem[];
}

export const ADMIN_MENU_GROUPS: AdminNavGroup[] = [
  {
    title: 'Overview',
    items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, permissionKey: 'dashboard' }],
  },
  {
    title: 'Operations & Fleet',
    items: [
      { id: 'bookings', label: 'Booking Management', icon: TicketCheck, permissionKey: 'bookings' },
      { id: 'buses', label: 'Bus Management', icon: Bus, permissionKey: 'fleet' },
      { id: 'routes', label: 'Route Management', icon: Route, permissionKey: 'routes' },
      { id: 'seats', label: 'Seat Management', icon: Armchair, permissionKey: 'seats' },
      { id: 'operators', label: 'Bus Operators', icon: Building2, permissionKey: 'fleet' },
      { id: 'locations', label: 'Pickup & Drop Points', icon: MapPin, permissionKey: 'routes' },
      { id: 'passengers', label: 'Passenger Management', icon: Users, permissionKey: 'passengers' },
    ],
  },
  {
    title: 'Finance & Gateways',
    items: [
      { id: 'payments', label: 'Payment Management', icon: CreditCard, permissionKey: 'payments' },
      { id: 'payment-gateways', label: 'Payment Gateway Settings', icon: Sliders, permissionKey: 'payment_gateways' },
      { id: 'qr-settings', label: 'Manual QR Payment Settings', icon: QrCode, permissionKey: 'qr' },
      { id: 'coupons', label: 'Offers & Coupons', icon: Tag, permissionKey: 'coupons' },
      { id: 'refunds', label: 'Refund Management', icon: RotateCcw, permissionKey: 'refunds' },
      { id: 'cancellations', label: 'Cancellation Management', icon: Ban, permissionKey: 'cancellations' },
    ],
  },
  {
    title: 'Customer & Website',
    items: [
      { id: 'reviews', label: 'Reviews & Ratings', icon: Star, permissionKey: 'reviews' },
      { id: 'support', label: 'Customer Support', icon: LifeBuoy, permissionKey: 'support' },
      { id: 'notifications', label: 'Notifications', icon: Bell, permissionKey: 'notifications' },
      { id: 'website', label: 'Website Frontend CMS', icon: LayoutTemplate, permissionKey: 'cms' },
      { id: 'seo', label: 'SEO Management', icon: SearchCheck, permissionKey: 'seo' },
    ],
  },
  {
    title: 'Analytics & System',
    items: [
      { id: 'reports', label: 'Reports & Analytics', icon: BarChart3, permissionKey: 'reports' },
      { id: 'staff', label: 'Staff & Role Management', icon: ShieldCheck, permissionKey: 'staff' },
      { id: 'settings', label: 'General Settings', icon: Settings, permissionKey: 'settings' },
      { id: 'security', label: 'Security Settings', icon: Lock, permissionKey: 'security' },
      {
        id: 'security-activity',
        label: 'Security Activity',
        icon: ShieldAlert,
        permissionKey: 'security_activity',
        superAdminOnly: true,
      },
      { id: 'profile', label: 'Admin Profile', icon: UserCog, permissionKey: 'dashboard' },
    ],
  },
];

export interface AdminOverviewData {
  kpis: {
    totalRevenue: number;
    todayRevenue: number;
    monthlyRevenue: number;
    totalBookings: number;
    todayBookings: number;
    pendingBookings: number;
    confirmedBookings: number;
    cancelledBookings: number;
    activeBuses: number;
    activeRoutes: number;
    scheduledTrips: number;
    totalPassengers: number;
    pendingPayments: number;
    refundRequests: number;
    openSupportTickets: number;
  };
  charts: {
    dailyBookings: Array<{ date: string; bookings: number; revenue: number }>;
    monthlyRevenueSeries: Array<{ month: string; bookings: number; revenue: number }>;
    statusDistribution: Array<{ status: string; count: number }>;
    popularRoutes: Array<{ routeName: string; routeCode: string; bookings: number; revenue: number }>;
    topBuses: Array<{ busName: string; registrationNumber: string; bookings: number; revenue: number }>;
  };
  channelBreakdown: Array<{ channel: string; count: number; revenue: number }>;
  recentBookings: BookingItem[];
  recentActivities: Array<{
    id: number;
    actorName: string;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string;
    createdAt: string;
  }>;
}

export interface AdminUserRow {
  id: number;
  name: string;
  phone: string;
  email: string;
  authProvider: string;
  role: UserRole;
  permissions: string[];
  preferredLang: string;
  isActive: boolean;
  bookingCount: number;
  totalSpend: number;
  lastLoginAt: string;
  createdAt: string;
}

export interface AdminReportData {
  byRoute: Array<{ routeName: string; routeCode: string; totalBookings: number; totalRevenue: number }>;
  byChannel: Array<{ channel: string; bookings: number; revenue: number }>;
  byPaymentMethod: Array<{ method: string; count: number; amount: number }>;
  dailySummary?: Array<{ date: string; bookings: number; cancelledCount: number; paidRevenue: number; refunds: number }>;
}

export function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): void {
  const escape = (val: string | number | null | undefined) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
