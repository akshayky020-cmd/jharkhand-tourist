import React, { Suspense, lazy, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  Search,
  AlertCircle,
  RefreshCw,
  ArrowLeftRight,
  PhoneCall,
  MessageCircle,
  Mail,
  Globe,
  MapPin,
  Clock,
  Bus,
  CheckCircle2,
  ShieldCheck,
  Menu,
  X,
  Ticket,
  Route as RouteIcon,
  Headphones,
  SlidersHorizontal,
  Star,
  ArrowRight,
  Tag,
  Building2,
  ShieldCheck as GuaranteeIcon,
  Check,
  Calendar,
  User,
  Zap,
  CreditCard,
  Award,
} from 'lucide-react';
import { AppProvider } from '../Context/AppContext.tsx';
import { useApp } from '../Hooks/useApp.ts';
import { useDocumentSeo } from '../Hooks/useDocumentSeo.ts';
import { AdminPage } from '../Pages/AdminPage.tsx';
import { AuthModal } from '../Components/AuthModal.tsx';
import { BookingsPage } from '../Pages/BookingsPage.tsx';
import { RoutesPage } from '../Pages/RoutesPage.tsx';
import { SupportPage } from '../Pages/SupportPage.tsx';
import { apiFetch, resolveMediaUrl } from '../Services/api.ts';
import { LEGAL_PAGE_SLUGS, LegalPageView } from '../Components/LegalPageView.tsx';
import type { BookingChannel, CouponInfo, LegalDocSlug, TripSearchResult } from '../Services/types.ts';


const BusDetailModal = lazy(() =>
  import('../Components/BusDetailModal.tsx').then((m) => ({ default: m.BusDetailModal }))
);
const SupportChannelsModal = lazy(() =>
  import('../Components/SupportChannelsModal.tsx').then((m) => ({ default: m.SupportChannelsModal }))
);

type MainView = 'home' | 'routes' | 'bookings' | 'support' | LegalDocSlug;

const NON_LEGAL_VIEWS: MainView[] = ['home', 'routes', 'bookings', 'support'];

function isLegalView(v: MainView): v is LegalDocSlug {
  return (LEGAL_PAGE_SLUGS as string[]).includes(v);
}

function isAdminPathname(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname;
  return p === '/admin' || p.startsWith('/admin/');
}

function parseInitialViewFromUrl(): MainView {
  if (typeof window === 'undefined') return 'home';
  const params = new URLSearchParams(window.location.search);
  const pageParam = (params.get('page') || '').trim();
  const hashParam = window.location.hash.replace(/^#/, '').trim();
  const candidate = pageParam || hashParam;
  if (
    candidate &&
    ((NON_LEGAL_VIEWS as string[]).includes(candidate) || (LEGAL_PAGE_SLUGS as string[]).includes(candidate))
  ) {
    return candidate as MainView;
  }
  return 'home';
}

const FALLBACK_COACH_IMAGE = '/src/assets/images/bus_volvo_sleeper_1795159782213.jpg';
const HOME_ROUTE_IMAGES = [
  '/src/assets/images/hero_luxury_coach_1795159781429.jpg',
  '/src/assets/images/bus_executive_coach_1795159798029.jpg',
  '/src/assets/images/bus_volvo_sleeper_1795159782213.jpg',
  '/src/assets/images/bus_interior_sleeper_1795159780657.jpg',
  '/src/assets/images/bus_non_ac_deluxe_1795159782228.jpg',
];

function toLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

type TripStop = TripSearchResult['stops'][number];

function formatStopLabel(stop: TripStop | undefined): string {
  if (!stop) return 'Not specified';
  return `${stop.city} - ${stop.standName}`;
}

function matchesStopQuery(stop: TripStop, query: string): boolean {
  return (
    stop.city.toLowerCase().includes(query) ||
    stop.standName.toLowerCase().includes(query) ||
    stop.state.toLowerCase().includes(query)
  );
}

function getTripBoardingPoint(trip: TripSearchResult, fromQuery: string): string {
  const allowed = trip.stops.filter((stop) => stop.boardingAllowed);
  const candidates = allowed.length > 0 ? allowed : trip.stops;
  const rawQuery = fromQuery.trim().toLowerCase();
  const query = (rawQuery.includes(' - ') ? rawQuery.split(' - ')[0] : rawQuery).trim();
  const matched = query ? candidates.find((stop) => matchesStopQuery(stop, query)) : undefined;
  return formatStopLabel(matched || candidates[0]);
}

function getTripDroppingPoint(trip: TripSearchResult, toQuery: string): string {
  const allowed = trip.stops.filter((stop) => stop.droppingAllowed);
  const candidates = allowed.length > 0 ? allowed : trip.stops;
  const rawQuery = toQuery.trim().toLowerCase();
  const query = (rawQuery.includes(' - ') ? rawQuery.split(' - ')[0] : rawQuery).trim();
  const matched = query
    ? [...candidates].reverse().find((stop) => matchesStopQuery(stop, query))
    : undefined;
  return formatStopLabel(matched || candidates[candidates.length - 1]);
}

const PortalShell: React.FC = () => {
  const {
    settings,
    websiteCms,
    seo,
    legalDocs,
    languages,
    currentLang,
    setLanguage,
    t,
    locations,
    routes,
    user,
    sessionId,
    loadingBootstrap,
    bootstrapError,
    refreshBootstrap,
    authModalOpen,
    openAuthModal,
    logout,
  } = useApp();

  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => isAdminPathname());
  const [view, setView] = useState<MainView>(() => parseInitialViewFromUrl());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [activeVertical, setActiveVertical] = useState<'buses' | 'hotels'>('buses');
  const [hotelHubSearch, setHotelHubSearch] = useState('');

  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const tomorrowIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toLocalIsoDate(d);
  }, []);

  // Search filters (no hardcoded default origin/destination; users can search any city/stand across India)
  const [fromQuery, setFromQuery] = useState('');
  const [toQuery, setToQuery] = useState('');
  const [journeyDate, setJourneyDate] = useState(() => toLocalIsoDate(new Date()));
  const [busTypeFilter, setBusTypeFilter] = useState('all');

  // Bus listing filter & sort controls
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [sortBy, setSortBy] = useState<'recommended' | 'departure_asc' | 'price_asc' | 'price_desc' | 'rating_desc' | 'seats_desc'>('recommended');
  const [onlyPrimo, setOnlyPrimo] = useState(false);
  const [onlyOnTime, setOnlyOnTime] = useState(false);
  const [onlyDeals, setOnlyDeals] = useState(false);
  const [cabinFilter, setCabinFilter] = useState<'all' | 'ac' | 'non_ac' | 'sleeper' | 'seater'>('all');
  const [depWindow, setDepWindow] = useState<'all' | 'morning' | 'afternoon' | 'evening' | 'night'>('all');

  const [coupons, setCoupons] = useState<CouponInfo[]>([]);
  const [copiedCode, setCopiedCode] = useState('');

  const [trips, setTrips] = useState<TripSearchResult[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [searchError, setSearchError] = useState('');
  const [selectedTrip, setSelectedTrip] = useState<TripSearchResult | null>(null);
  const searchRequestRef = useRef(0);

  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [supportChannel, setSupportChannel] = useState<BookingChannel>('whatsapp');
  const [supportTripContext, setSupportTripContext] = useState<TripSearchResult | null>(null);
  const [swapFlipped, setSwapFlipped] = useState(false);

  // Unique city/stand options derived dynamically from DB locations
  const locationSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const loc of locations) {
      if (!seen.has(loc.city)) {
        seen.add(loc.city);
        list.push(loc.city);
      }
      const standLabel = `${loc.city} - ${loc.standName}`;
      if (!seen.has(standLabel)) {
        seen.add(standLabel);
        list.push(standLabel);
      }
    }
    return list;
  }, [locations]);

  const runSearch = useCallback(
    async (overrides?: { from?: string; to?: string; date?: string; busType?: string }) => {
      const requestId = ++searchRequestRef.current;
      setLoadingTrips(true);
      setSearchError('');
      try {
        const qFrom = overrides?.from !== undefined ? overrides.from : fromQuery;
        const qTo = overrides?.to !== undefined ? overrides.to : toQuery;
        const qDate = overrides?.date !== undefined ? overrides.date : journeyDate;
        const qType = overrides?.busType !== undefined ? overrides.busType : busTypeFilter;

        // Strip stand suffix if user chose "City - Stand" so partial city/stand matching works effortlessly
        const cleanFrom = (qFrom.includes(' - ') ? qFrom.split(' - ')[0] : qFrom).trim();
        const cleanTo = (qTo.includes(' - ') ? qTo.split(' - ')[0] : qTo).trim();

        if (cleanFrom && cleanTo && cleanFrom.toLowerCase() === cleanTo.toLowerCase()) {
          setTrips([]);
          setSearchError('Starting location and destination cannot be the same. Please select two different cities or stands.');
          setLoadingTrips(false);
          return;
        }

        const qs = new URLSearchParams({
          from: cleanFrom,
          to: cleanTo,
          date: qDate,
          busType: qType,
          sessionId,
        });
        const res = await apiFetch<{ trips: TripSearchResult[] }>(`/api/trips/search?${qs.toString()}`);
        if (requestId !== searchRequestRef.current) return;
        setTrips(res.trips);
      } catch (err) {
        if (requestId !== searchRequestRef.current) return;
        setSearchError(err instanceof Error ? err.message : 'Unable to fetch available buses');
      } finally {
        if (requestId === searchRequestRef.current) {
          setLoadingTrips(false);
        }
      }
    },
    [fromQuery, toQuery, journeyDate, busTypeFilter, sessionId]
  );

  useEffect(() => {
    runSearch();
  }, [runSearch]);

  useEffect(() => {
    apiFetch<{ coupons: CouponInfo[] }>('/api/coupons')
      .then((res) => setCoupons(res.coupons || []))
      .catch(() => {});
  }, []);

  const formattedJourneyHeader = useMemo(() => {
    if (!journeyDate) return 'All Upcoming Dates';
    const d = new Date(`${journeyDate}T00:00:00`);
    if (Number.isNaN(d.getTime())) return journeyDate;
    return d.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }, [journeyDate]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (onlyPrimo) count++;
    if (onlyOnTime) count++;
    if (onlyDeals) count++;
    if (cabinFilter !== 'all') count++;
    if (depWindow !== 'all') count++;
    if (sortBy !== 'recommended') count++;
    return count;
  }, [onlyPrimo, onlyOnTime, onlyDeals, cabinFilter, depWindow, sortBy]);

  const filteredTrips = useMemo(() => {
    const parseDepMinutes = (dep: string) => {
      const m = /^(\d{1,2}):(\d{2})/.exec(dep.trim());
      if (!m) return 0;
      return Number(m[1]) * 60 + Number(m[2]);
    };

    const list = trips.filter((trip) => {
      if (onlyPrimo && !trip.isPrimo) return false;
      if (onlyOnTime && !trip.onTimeGuarantee) return false;
      if (onlyDeals && !(trip.originalFare > trip.baseFare)) return false;

      const bt = trip.busType.toLowerCase();
      if (cabinFilter === 'ac' && (bt.includes('non-ac') || !bt.includes('ac'))) return false;
      if (cabinFilter === 'non_ac' && !bt.includes('non-ac')) return false;
      if (cabinFilter === 'sleeper' && !bt.includes('sleeper')) return false;
      if (cabinFilter === 'seater' && !bt.includes('seater')) return false;

      if (depWindow !== 'all') {
        const mins = parseDepMinutes(trip.departureTime);
        if (depWindow === 'morning' && !(mins >= 300 && mins < 720)) return false;
        if (depWindow === 'afternoon' && !(mins >= 720 && mins < 1020)) return false;
        if (depWindow === 'evening' && !(mins >= 1020 && mins < 1260)) return false;
        if (depWindow === 'night' && !(mins >= 1260 || mins < 300)) return false;
      }

      return true;
    });

    const sorted = [...list];
    if (sortBy === 'departure_asc') {
      sorted.sort((a, b) => parseDepMinutes(a.departureTime) - parseDepMinutes(b.departureTime));
    } else if (sortBy === 'price_asc') {
      sorted.sort((a, b) => a.baseFare - b.baseFare);
    } else if (sortBy === 'price_desc') {
      sorted.sort((a, b) => b.baseFare - a.baseFare);
    } else if (sortBy === 'rating_desc') {
      sorted.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    } else if (sortBy === 'seats_desc') {
      sorted.sort((a, b) => b.availableSeats - a.availableSeats);
    }
    return sorted;
  }, [trips, onlyPrimo, onlyOnTime, onlyDeals, cabinFilter, depWindow, sortBy]);

  const resetAllFilters = () => {
    setSortBy('recommended');
    setOnlyPrimo(false);
    setOnlyOnTime(false);
    setOnlyDeals(false);
    setCabinFilter('all');
    setDepWindow('all');
    if (busTypeFilter !== 'all') {
      setBusTypeFilter('all');
    }
  };

  const handleCopyCoupon = (code: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(''), 2000);
  };

  const filteredTerminalHubs = useMemo(() => {
    const q = hotelHubSearch.trim().toLowerCase();
    return locations.filter(
      (loc) =>
        loc.isActive &&
        (!q ||
          loc.city.toLowerCase().includes(q) ||
          loc.state.toLowerCase().includes(q) ||
          loc.standName.toLowerCase().includes(q))
    );
  }, [locations, hotelHubSearch]);

  const hasNoInventory =
    !loadingBootstrap && !bootstrapError && locations.length === 0 && routes.length === 0;

  const handleSwap = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.preventDefault();
    e?.stopPropagation();
    const nextFrom = toQuery;
    const nextTo = fromQuery;
    setSearchError('');
    setFromQuery(nextFrom);
    setToQuery(nextTo);
    setSwapFlipped((prev) => !prev);
  };

  const handleOpenSupport = (channel: BookingChannel, tripContext: TripSearchResult | null = null) => {
    setSupportChannel(channel);
    setSupportTripContext(tripContext);
    setSupportModalOpen(true);
  };

  const navigateTo = useCallback(
    (next: MainView) => {
      setIsAdminRoute(false);
      setView(next);
      setMobileMenuOpen(false);
      if (typeof window !== 'undefined') {
        const basePath = isAdminPathname() ? '/' : window.location.pathname;
        const targetUrl = next === 'home' ? basePath : `${basePath}?page=${encodeURIComponent(next)}`;
        if (window.location.pathname + window.location.search !== targetUrl) {
          window.history.pushState({ view: next }, '', targetUrl);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    []
  );

  const navigateToPublicHome = useCallback(() => {
    setIsAdminRoute(false);
    setView('home');
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== '/' || window.location.search) {
        window.history.pushState({ view: 'home' }, '', '/');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(isAdminPathname());
      setView(parseInitialViewFromUrl());
      setMobileMenuOpen(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useDocumentSeo({
    isAdminRoute,
    view,
    isLegalView: isLegalView(view),
    legalDocs,
    seo,
    settings,
    websiteCms,
  });

  if (isAdminRoute) {
    return <AdminPage onExitAdmin={navigateToPublicHome} />;
  }

  return (
    <div className="jt-site flex min-h-screen flex-col">
      {/* CMS ANNOUNCEMENT BAR */}
      {!announcementDismissed && websiteCms.announcementEnabled && websiteCms.announcementText && (
        <div className="jt-announcement px-3 py-1.5 text-center text-xs font-medium text-white">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-2.5">
            <span className="truncate">{websiteCms.announcementText}</span>
            <button
              type="button"
              onClick={() => setAnnouncementDismissed(true)}
              aria-label="Dismiss announcement"
              className="shrink-0 rounded p-0.5 text-blue-200 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* UTILITY TOP BAR */}
      <div className="jt-topbar hidden sm:block">
        <div className="jt-container jt-topbar-inner">
          <div className="jt-topbar-group">
            <span className="jt-topbar-item">
              <Headphones className="h-3.5 w-3.5" />
              Support: {settings.supportHours}
            </span>
            <span className="jt-topbar-divider" aria-hidden="true" />
            <span className="jt-topbar-item">
              <ShieldCheck className="h-3.5 w-3.5" />
              Safe &amp; Secure Booking
            </span>
          </div>
          <div className="jt-topbar-group">
            <span className="jt-topbar-item jt-hide-mobile">
              <MapPin className="h-3.5 w-3.5" />
              All India Intercity Bus Network
            </span>
            <span className="jt-topbar-divider jt-hide-mobile" aria-hidden="true" />
            <a href={`tel:${settings.supportPhone.replace(/\s+/g, '')}`} className="jt-topbar-item font-semibold hover:text-white">
              <PhoneCall className="h-3.5 w-3.5" />
              {settings.supportPhone}
            </a>
          </div>
        </div>
      </div>

      {/* MAIN NAVIGATION */}
      <header className="jt-header">
        <div className="jt-container jt-header-inner">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="jt-brand"
            aria-label={`${settings.companyName} home`}
          >
            <span className="jt-brand-mark">
              {websiteCms.logoUrl ? (
                <img src={resolveMediaUrl(websiteCms.logoUrl)} alt={settings.companyName} />
              ) : (
                <Bus className="h-6 w-6" />
              )}
            </span>
            <span className="min-w-0">
              <span className="jt-brand-name block">
                {settings.companyName === 'Jharkhand Tourist' ? (
                  <>Jharkhand <em>Tourist</em></>
                ) : (
                  settings.companyName
                )}
              </span>
              <span className="jt-brand-tagline block">
                {settings.tagline || 'Travel Smart... Travel Safe...'}
              </span>
            </span>
          </button>

          <nav className="jt-nav hidden lg:flex" aria-label="Primary navigation">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className={`jt-nav-link ${view === 'home' ? 'is-active' : ''}`}
            >
              {t('navHome', 'Home')}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('routes')}
              className={`jt-nav-link ${view === 'routes' ? 'is-active' : ''}`}
            >
              {t('navRoutes', 'Routes')}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('bookings')}
              className={`jt-nav-link ${view === 'bookings' ? 'is-active' : ''}`}
            >
              {t('navBookings', 'My Bookings')}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('support')}
              className={`jt-nav-link ${view === 'support' ? 'is-active' : ''}`}
            >
              {t('navSupport', 'Support')}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('about')}
              className={`jt-nav-link ${view === 'about' ? 'is-active' : ''}`}
            >
              {t('navAbout', 'About Us')}
            </button>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {user ? (
              <button
                type="button"
                onClick={logout}
                className="jt-btn jt-btn-outline jt-btn-sm jt-header-cta max-w-[130px] truncate sm:max-w-none"
              >
                {t('signOut', 'Sign Out')} ({user.name.split(' ')[0]})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal()}
                className="jt-btn jt-btn-navy jt-btn-sm jt-header-cta"
              >
                <User className="h-4 w-4" />
                <span className="hidden sm:inline">{t('signIn', 'Sign In / Sign Up')}</span>
                <span className="sm:hidden">{t('signIn', 'Sign In')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="jt-mobile-toggle lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="jt-mobile-drawer lg:hidden">
            <nav className="jt-container flex flex-col gap-1 py-3" aria-label="Mobile navigation">
              {(['home', 'routes', 'bookings', 'support'] as MainView[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => navigateTo(item)}
                  className={`jt-mobile-link ${view === item ? 'is-active' : ''}`}
                >
                  {item === 'home'
                    ? t('navHome', 'Home')
                    : item === 'routes'
                    ? t('navRoutes', 'Routes')
                    : item === 'bookings'
                    ? t('navBookings', 'My Bookings')
                    : t('navSupport', 'Support')}
                </button>
              ))}
              <button
                type="button"
                onClick={() => navigateTo('about')}
                className={`jt-mobile-link ${view === 'about' ? 'is-active' : ''}`}
              >
                {t('navAbout', 'About Us')}
              </button>
            </nav>
          </div>
        )}
      </header>

      {/* MAIN CONTENT */}
      <main className="flex-1 min-w-0">
        {bootstrapError && (
          <div className="border-b border-amber-200 bg-amber-50" role="alert">
            <div className="jt-container flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs text-amber-950 sm:text-sm">
              <span className="flex min-w-0 items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  <strong className="font-bold">Some website data could not be loaded.</strong>{' '}
                  {bootstrapError}
                </span>
              </span>
              <button
                type="button"
                onClick={() => { void refreshBootstrap(); }}
                disabled={loadingBootstrap}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:cursor-wait disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingBootstrap ? 'animate-spin' : ''}`} />
                {loadingBootstrap ? 'Retrying...' : 'Retry'}
              </button>
            </div>
          </div>
        )}
        {view === 'home' && (
          <div>
            {/* HERO + SEARCH */}
            <section className="jt-hero">
              <picture className="contents">
                {(!resolveMediaUrl(websiteCms.heroBannerUrl) ||
                  resolveMediaUrl(websiteCms.heroBannerUrl) ===
                    '/src/assets/images/hero_luxury_coach_1795159781429.jpg') && (
                  <>
                    <source
                      media="(max-width: 639px)"
                      srcSet="/src/assets/images/hero_luxury_coach_1795159781429-mobile.webp"
                      type="image/webp"
                    />
                    <source
                      srcSet="/src/assets/images/hero_luxury_coach_1795159781429.webp"
                      type="image/webp"
                    />
                  </>
                )}
                <img
                  src={resolveMediaUrl(websiteCms.heroBannerUrl) || '/src/assets/images/hero_luxury_coach_1795159781429.jpg'}
                  alt="Luxury intercity highway coach traveling across India"
                  referrerPolicy="no-referrer"
                  decoding="async"
                  fetchPriority="high"
                  className="jt-hero-bg"
                />
              </picture>
              <div aria-hidden="true" className="jt-hero-overlay" />
              <div aria-hidden="true" className="jt-hero-swoosh" />

              <div className="jt-hero-inner">
                <div className="jt-hero-copy">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="jt-hero-pill">
                      <Bus className="h-4 w-4" />
                      {websiteCms.promoBannerText || `${settings.tagline} · Pan-India Intercity Service`}
                    </span>
                    <div className="jt-language-pill">
                      <Globe className="h-3.5 w-3.5 text-[#FFC400]" />
                      <label htmlFor="lang-select" className="whitespace-nowrap text-[11px] font-semibold text-blue-100">
                        {t('languageLabel', 'Language')}:
                      </label>
                      <select
                        id="lang-select"
                        value={currentLang}
                        onChange={(e) => setLanguage(e.target.value)}
                        className="min-w-0 max-w-[150px] rounded-md border border-white/15 bg-white/10 px-2 py-1 text-xs font-semibold text-white outline-none"
                      >
                        {languages.map((lang) => (
                          <option key={lang.code} value={lang.code} className="text-slate-900">
                            {lang.nativeName} ({lang.name})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="jt-hero-brandline">{settings.companyName}</div>
                  <h1 className="jt-hero-title">
                    {currentLang === 'en' && websiteCms.heroTitle
                      ? websiteCms.heroTitle
                      : t('heroTitle', websiteCms.heroTitle || 'Trusted Intercity Bus Travel Across India')}
                  </h1>
                  <span className="jt-hero-underline" aria-hidden="true" />
                  <p className="jt-hero-sub">
                    {currentLang === 'en' && websiteCms.heroSubtitle
                      ? websiteCms.heroSubtitle
                      : t(
                          'heroSubtitle',
                          websiteCms.heroSubtitle ||
                            'Browse buses, fares, and live seat availability without creating an account. Sign in only when you are ready to reserve your seat.'
                        )}
                  </p>
                </div>
              </div>
            </section>

            {/* SEARCH CARD + TRUST STRIP */}
            <div className="jt-container jt-search-wrap">
              <div className="jt-search-card">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="jt-segment">
                    <button
                      type="button"
                      onClick={() => setActiveVertical('buses')}
                      className={`jt-segment-btn ${activeVertical === 'buses' ? 'is-active' : ''}`}
                    >
                      <Bus className="h-4 w-4" />
                      <span>Buses</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveVertical('hotels')}
                      className={`jt-segment-btn ${activeVertical === 'hotels' ? 'is-active' : ''}`}
                    >
                      <Building2 className="h-4 w-4" />
                      <span>Hotels</span>
                    </button>
                  </div>
                  <span className="hidden text-xs font-medium text-slate-500 sm:inline">
                    {activeVertical === 'buses'
                      ? 'Live seats, per-berth fares & instant QR tickets'
                      : 'Intercity transit hubs & boarding terminal stay desk'}
                  </span>
                </div>

                {activeVertical === 'buses' ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runSearch();
                    }}
                  >
                    <datalist id="india-bus-locations">
                      {locationSuggestions.map((item) => (
                        <option key={item} value={item} />
                      ))}
                    </datalist>

                    <div className="jt-search-row">
                      <div className="jt-search-pair">
                        <label htmlFor="from-input" className="jt-search-field">
                          <span className="jt-search-icon">
                            <MapPin className="h-4 w-4" />
                          </span>
                          <span className="jt-search-field-body">
                            <span className="jt-search-label">{t('fromLabel', 'From Location')}</span>
                            <input
                              id="from-input"
                              name="fromLocation"
                              list="india-bus-locations"
                              autoComplete="off"
                              value={fromQuery}
                              onChange={(e) => setFromQuery(e.target.value)}
                              placeholder={t('fromPlaceholder', 'City, town, or bus stand')}
                              className="jt-search-input"
                            />
                          </span>
                        </label>

                        <button
                          type="button"
                          onClick={handleSwap}
                          aria-label="Swap starting location and destination"
                          title="Swap From & To locations"
                          className="jt-swap-btn"
                        >
                          <ArrowLeftRight
                            className={`h-4 w-4 transition-transform duration-200 ${
                              swapFlipped ? 'rotate-[270deg] md:rotate-180' : 'rotate-90 md:rotate-0'
                            }`}
                          />
                        </button>

                        <label htmlFor="to-input" className="jt-search-field">
                          <span className="jt-search-icon is-red">
                            <MapPin className="h-4 w-4" />
                          </span>
                          <span className="jt-search-field-body">
                            <span className="jt-search-label">{t('toLabel', 'To Location')}</span>
                            <input
                              id="to-input"
                              name="toLocation"
                              list="india-bus-locations"
                              autoComplete="off"
                              value={toQuery}
                              onChange={(e) => setToQuery(e.target.value)}
                              placeholder={t('toPlaceholder', 'Destination city or stand')}
                              className="jt-search-input"
                            />
                          </span>
                        </label>
                      </div>

                      <div className="jt-search-field">
                        <span className="jt-search-icon is-yellow">
                          <Calendar className="h-4 w-4" />
                        </span>
                        <div className="jt-search-field-body">
                          <div className="flex items-center justify-between gap-1">
                            <label htmlFor="date-input" className="jt-search-label">
                              {t('dateLabel', 'Journey Date')}
                            </label>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setJourneyDate(todayIso);
                                }}
                                className={`jt-date-quick ${journeyDate === todayIso ? 'is-active' : ''}`}
                              >
                                Today
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setJourneyDate(tomorrowIso);
                                }}
                                className={`jt-date-quick ${journeyDate === tomorrowIso ? 'is-active' : ''}`}
                              >
                                Tomorrow
                              </button>
                            </div>
                          </div>
                          <input
                            id="date-input"
                            type="date"
                            min={todayIso}
                            value={journeyDate}
                            onChange={(e) => setJourneyDate(e.target.value)}
                            className="jt-search-input"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loadingTrips}
                        className="jt-btn jt-btn-yellow jt-search-submit disabled:cursor-wait disabled:opacity-70"
                      >
                        {loadingTrips ? (
                          <RefreshCw className="h-5 w-5 animate-spin" />
                        ) : (
                          <Search className="h-5 w-5" />
                        )}
                        {loadingTrips ? 'Searching...' : t('searchBuses', 'Search Bus')}
                      </button>
                    </div>

                    <div className="jt-search-footer">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenSupport('whatsapp')}
                          className="jt-quick-channel is-wa"
                        >
                          <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{t('whatsappBooking', 'WhatsApp Booking')}</span>
                        </button>
                        <a
                          href={`tel:${settings.supportPhone.replace(/\s+/g, '')}`}
                          className="jt-quick-channel"
                        >
                          <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{t('callNow', 'Call Now')} · {settings.supportPhone}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleOpenSupport('email')}
                          className="jt-quick-channel"
                        >
                          <Mail className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{t('emailBooking', 'Email Booking')}</span>
                        </button>
                      </div>

                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <label htmlFor="bus-type-filter" className="whitespace-nowrap text-[11px] font-semibold text-slate-500">
                          Coach Type:
                        </label>
                        <select
                          id="bus-type-filter"
                          value={busTypeFilter}
                          onChange={(e) => {
                            setBusTypeFilter(e.target.value);
                          }}
                          className="jt-coach-select max-w-full"
                        >
                          <option value="all">All Coaches</option>
                          <option value="Volvo Multi-Axle AC Sleeper">Volvo Multi-Axle AC Sleeper</option>
                          <option value="AC Sleeper">AC Sleeper</option>
                          <option value="AC Seater + Sleeper">AC Seater + Sleeper</option>
                          <option value="AC Seater">AC Seater</option>
                          <option value="Non-AC Sleeper">Non-AC Sleeper</option>
                          <option value="Non-AC Seater + Sleeper">Non-AC Seater + Sleeper</option>
                          <option value="Non-AC Seater">Non-AC Seater</option>
                        </select>
                        {(fromQuery || toQuery) && (
                          <button
                            type="button"
                            onClick={() => {
                              setFromQuery('');
                              setToQuery('');
                            }}
                            className="text-xs font-bold text-[#0756C9] hover:underline"
                          >
                            Show All Routes
                          </button>
                        )}
                      </div>
                    </div>
                    {locationSuggestions.length === 0 && !loadingBootstrap && !bootstrapError && (
                      <p className="mt-2.5 text-[11px] font-medium text-slate-500">
                        Destination suggestions are not available yet. You can type any city or bus stand manually, or check back soon.
                      </p>
                    )}
                  </form>
                ) : (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <label htmlFor="hotel-hub-search" className="jt-label">
                        Filter Boarding Terminal City or Stand
                      </label>
                      <input
                        id="hotel-hub-search"
                        type="text"
                        value={hotelHubSearch}
                        onChange={(e) => setHotelHubSearch(e.target.value)}
                        placeholder="Search Ranchi, Ahmedabad, Bangalore, Jaipur..."
                        className="jt-field"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenSupport('whatsapp')}
                        className="jt-btn jt-btn-yellow min-h-[46px] flex-1 sm:flex-initial"
                      >
                        Request Stay Assistance
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveVertical('buses')}
                        className="jt-btn jt-btn-outline min-h-[46px] flex-1 sm:flex-initial"
                      >
                        Back to Buses
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="jt-trust-strip">
                <div className="jt-trust-item">
                  <span className="jt-trust-icon"><ShieldCheck className="h-4 w-4" /></span>
                  <div>
                    <div className="jt-trust-title">100% Secure Payments</div>
                    <div className="jt-trust-sub">UPI, cards, net banking &amp; QR</div>
                  </div>
                </div>
                <div className="jt-trust-item">
                  <span className="jt-trust-icon is-yellow"><Zap className="h-4 w-4" /></span>
                  <div>
                    <div className="jt-trust-title">Instant Booking</div>
                    <div className="jt-trust-sub">Live seats &amp; instant confirmation</div>
                  </div>
                </div>
                <div className="jt-trust-item">
                  <span className="jt-trust-icon is-green"><Headphones className="h-4 w-4" /></span>
                  <div>
                    <div className="jt-trust-title">24x7 Customer Support</div>
                    <div className="jt-trust-sub">Call, WhatsApp or email us</div>
                  </div>
                </div>
                <div className="jt-trust-item">
                  <span className="jt-trust-icon is-yellow"><Award className="h-4 w-4" /></span>
                  <div>
                    <div className="jt-trust-title">Trusted Travel Partner</div>
                    <div className="jt-trust-sub">Serving passengers across India</div>
                  </div>
                </div>
              </div>
            </div>

            {/* POPULAR ROUTES */}
            {websiteCms.showPopularRoutes && routes.length > 0 && (
              <section className="jt-container jt-home-section">
                <div className="jt-section-head">
                  <div>
                    <span className="jt-kicker">Explore India</span>
                    <div className="jt-section-title-row mt-1">
                      <span className="jt-accent-bar" aria-hidden="true" />
                      <h2 className="jt-section-title">Popular Routes</h2>
                    </div>
                    <p className="jt-section-subtitle mt-1">Book intercity coaches on our most travelled corridors.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTo('routes')}
                    className="jt-btn jt-btn-soft jt-btn-sm"
                  >
                    View All Routes <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="jt-route-grid">
                  {routes.slice(0, 4).map((r, idx) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setFromQuery(r.originCity);
                        setToQuery(r.destinationCity);
                        setJourneyDate('');
                        runSearch({ from: r.originCity, to: r.destinationCity, date: '' });
                      }}
                      className="jt-route-card"
                      style={{ backgroundImage: `url('${HOME_ROUTE_IMAGES[idx % HOME_ROUTE_IMAGES.length]}')` }}
                    >
                      <span className="jt-route-code">{r.code} · {r.distanceKm} km</span>
                      <span className="jt-route-name">{r.originCity} → {r.destinationCity}</span>
                      <span className="jt-route-meta line-clamp-1 pr-9">{r.name}</span>
                      <span className="jt-route-arrow" aria-hidden="true"><ArrowRight className="h-4 w-4" /></span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* AVAILABLE BUSES OR HOTELS TERMINAL HUBS */}
            {activeVertical === 'hotels' ? (
              <section className="jt-container jt-home-section">
                <div className="jt-section-head">
                  <div>
                    <span className="jt-kicker">Stay &amp; Transit</span>
                    <div className="jt-section-title-row mt-1">
                      <span className="jt-accent-bar" aria-hidden="true" />
                      <h2 className="jt-section-title">Transit Terminal Hubs &amp; Stay Assistance</h2>
                    </div>
                    <p className="jt-section-subtitle mt-1 max-w-3xl">
                      Real boarding &amp; dropping terminals served by {settings.companyName}. Need nearby rest rooms or layover assistance? Contact our travel desk ({settings.supportHours}).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveVertical('buses')}
                    className="jt-btn jt-btn-navy jt-btn-sm"
                  >
                    Browse Available Buses
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredTerminalHubs.map((hub) => (
                    <div key={hub.id} className="jt-card flex flex-col justify-between p-5">
                      <div>
                        <div className="jt-badge jt-badge-blue uppercase tracking-wide">
                          <MapPin className="h-3 w-3" /> {hub.state}
                        </div>
                        <h3 className="mt-3 font-display text-base font-extrabold text-[#041D42]">{hub.city} — {hub.standName}</h3>
                        {hub.landmark && (
                          <p className="mt-1 text-xs leading-relaxed text-slate-600">Landmark: {hub.landmark}</p>
                        )}
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3.5">
                        <button
                          type="button"
                          onClick={() => {
                            setToQuery(hub.city);
                            setActiveVertical('buses');
                            runSearch({ to: hub.city });
                          }}
                          className="jt-btn jt-btn-soft jt-btn-sm flex-1"
                        >
                          Buses to {hub.city}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenSupport('whatsapp')}
                          className="jt-btn jt-btn-outline jt-btn-sm"
                        >
                          Stay Desk
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : (
              <section className="jt-container jt-home-section">
                {/* Route, Date & Total Available Buses Header */}
                <div className="jt-results-header">
                  <div className="min-w-0">
                    <span className="jt-kicker">Available Coaches</span>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-lg font-extrabold text-[#041D42] break-words sm:text-2xl">
                      <span>{fromQuery.trim() || 'All Origins'}</span>
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#eaf2ff] text-[#0756C9]">
                        <ArrowRight className="h-4 w-4 shrink-0" />
                      </span>
                      <span>{toQuery.trim() || 'All Destinations'}</span>
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-500">
                      {formattedJourneyHeader} ·{' '}
                      <strong className="font-mono text-[#062B63] tabular-nums">
                        {filteredTrips.length} {filteredTrips.length === 1 ? 'Bus' : 'Buses'}
                      </strong>{' '}
                      available
                    </div>
                  </div>
                  <div className="jt-badge jt-badge-slate">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Guest browsing enabled · Tap any bus to inspect live seats
                  </div>
                </div>

                {/* Filter & Sort Bar + Quick Filters */}
                <div className="mt-4 flex w-full min-w-0 items-center gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setFilterSheetOpen(true)}
                    className={`jt-filter-btn ${activeFilterCount > 0 ? 'is-active' : ''}`}
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                    <span>Filter &amp; Sort</span>
                    {activeFilterCount > 0 && (
                      <span className="rounded-full bg-white/20 px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setOnlyPrimo((v) => !v)}
                    className={`jt-filter-btn ${onlyPrimo ? 'is-active-yellow' : ''}`}
                  >
                    Primo Bus
                  </button>

                  <button
                    type="button"
                    onClick={() => setCabinFilter((c) => (c === 'ac' ? 'all' : 'ac'))}
                    className={`jt-filter-btn ${cabinFilter === 'ac' ? 'is-active' : ''}`}
                  >
                    AC
                  </button>

                  <button
                    type="button"
                    onClick={() => setCabinFilter((c) => (c === 'non_ac' ? 'all' : 'non_ac'))}
                    className={`jt-filter-btn ${cabinFilter === 'non_ac' ? 'is-active' : ''}`}
                  >
                    Non-AC
                  </button>

                  <button
                    type="button"
                    onClick={() => setCabinFilter((c) => (c === 'sleeper' ? 'all' : 'sleeper'))}
                    className={`jt-filter-btn ${cabinFilter === 'sleeper' ? 'is-active' : ''}`}
                  >
                    Sleeper
                  </button>

                  <button
                    type="button"
                    onClick={() => setCabinFilter((c) => (c === 'seater' ? 'all' : 'seater'))}
                    className={`jt-filter-btn ${cabinFilter === 'seater' ? 'is-active' : ''}`}
                  >
                    Seater
                  </button>

                  <button
                    type="button"
                    onClick={() => setOnlyOnTime((v) => !v)}
                    className={`jt-filter-btn ${onlyOnTime ? 'is-active' : ''}`}
                  >
                    On-Time Guarantee
                  </button>

                  <button
                    type="button"
                    onClick={() => setOnlyDeals((v) => !v)}
                    className={`jt-filter-btn ${onlyDeals ? 'is-active-yellow' : ''}`}
                  >
                    Deals
                  </button>

                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="min-h-[40px] shrink-0 px-2.5 text-xs font-bold text-[#0756C9] hover:underline"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                {/* Deals Section (Controlled by Admin Website CMS + Real Coupons) */}
                {websiteCms.showDealsSection &&
                  (coupons.length > 0 || trips.some((tr) => tr.originalFare > tr.baseFare)) && (
                  <div className="mt-4 rounded-2xl border border-amber-200 bg-gradient-to-r from-[#fff8df] via-[#fffdf5] to-white p-3.5 sm:p-4">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-amber-900">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100">
                          <Tag className="h-3.5 w-3.5 text-amber-700" />
                        </span>
                        <span>Deals &amp; Active Offers</span>
                      </div>
                      {trips.some((tr) => tr.originalFare > tr.baseFare) && (
                        <button
                          type="button"
                          onClick={() => setOnlyDeals((v) => !v)}
                          className="text-xs font-bold text-[#0756C9] hover:underline"
                        >
                          {onlyDeals ? 'Show All Coaches' : 'View Discounted Buses'}
                        </button>
                      )}
                    </div>
                    <div className="flex gap-2.5 overflow-x-auto pb-0.5">
                      {coupons.map((cp) => (
                        <button
                          key={cp.code}
                          type="button"
                          onClick={() => handleCopyCoupon(cp.code)}
                          className="flex min-h-[52px] shrink-0 items-center justify-between gap-3 rounded-xl border border-dashed border-amber-300 bg-white px-3.5 py-2 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#0756C9] hover:shadow-sm"
                        >
                          <div>
                            <div className="font-mono text-xs font-extrabold text-[#0756C9]">{cp.code}</div>
                            <div className="mt-0.5 text-[11px] text-slate-600">{cp.description}</div>
                          </div>
                          <span className="rounded-lg bg-[#FFC400] px-2.5 py-1 text-[11px] font-extrabold text-[#062B63]">
                            {copiedCode === cp.code ? 'Copied' : 'Copy'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {searchError && (
                  <div
                    className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
                    role="alert"
                  >
                    <span className="flex min-w-0 items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{searchError}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => { void runSearch(); }}
                      disabled={loadingTrips}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-800 hover:bg-red-100 disabled:cursor-wait disabled:opacity-60"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${loadingTrips ? 'animate-spin' : ''}`} />
                      {loadingTrips ? 'Retrying...' : 'Retry'}
                    </button>
                  </div>
                )}

                <div className="mt-4">
                  {loadingTrips ? (
                    <div className="grid gap-4">
                      {[1, 2, 3].map((n) => (
                        <div key={n} className="jt-skeleton h-44 w-full" />
                      ))}
                    </div>
                  ) : searchError ? null : filteredTrips.length === 0 ? (
                    <div className="jt-card px-6 py-12 text-center">
                      <span className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full bg-[#eaf2ff] text-[#0756C9]">
                        <Bus className="h-8 w-8" />
                      </span>
                      <p className="mt-4 font-display text-lg font-extrabold text-[#041D42]">
                        {trips.length > 0
                          ? 'No buses match your active filters.'
                          : hasNoInventory
                          ? 'No buses are currently available.'
                          : t('noBusesFound', 'No buses found for this route or date.')}
                      </p>
                      <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                        {trips.length > 0
                          ? 'Try changing your route, travel date, or coach filters to see more available options.'
                          : hasNoInventory
                          ? 'Our schedules are being updated. Please check back soon or contact support for assistance.'
                          : 'Try changing your route, travel date, or coach filters to see more available options.'}
                      </p>
                      <div className="mt-5 flex flex-wrap justify-center gap-3">
                        {trips.length > 0 ? (
                          <button
                            type="button"
                            onClick={resetAllFilters}
                            className="jt-btn jt-btn-blue"
                          >
                            Reset Filters
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setFromQuery('');
                              setToQuery('');
                              setJourneyDate('');
                            }}
                            className="jt-btn jt-btn-yellow"
                          >
                            Browse All Upcoming Buses
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenSupport('whatsapp')}
                          className="jt-btn jt-btn-outline"
                        >
                          <MessageCircle className="h-4 w-4" />
                          Ask Operator on WhatsApp
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {filteredTrips.map((trip) => {
                        const hasDiscount = trip.originalFare > trip.baseFare;
                        const discountPct = hasDiscount
                          ? Math.round(((trip.originalFare - trip.baseFare) / trip.originalFare) * 100)
                          : 0;
                        const operatorName = trip.operatorName || 'Jharkhand Tourist';
                        const boardingPoint = getTripBoardingPoint(trip, fromQuery);
                        const droppingPoint = getTripDroppingPoint(trip, toQuery);

                        return (
                          <article key={trip.id} className="jt-bus-card">
                            {/* Bus Thumbnail */}
                            <div className="jt-bus-photo">
                              <img
                                src={resolveMediaUrl(trip.photos[0]) || FALLBACK_COACH_IMAGE}
                                alt={trip.busName}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  if (e.currentTarget.src.endsWith(FALLBACK_COACH_IMAGE)) return;
                                  e.currentTarget.src = FALLBACK_COACH_IMAGE;
                                }}
                                className="h-full w-full object-cover"
                              />
                              <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[#041D42]/90 via-[#041D42]/30 to-transparent p-3 pt-12">
                                <span className="jt-badge jt-badge-yellow">
                                  <Bus className="h-3 w-3" /> Coach
                                </span>
                              </div>
                              {trip.isPrimo && (
                                <span className="jt-badge jt-badge-navy absolute left-3 top-3 z-10 !bg-[#041D42] !text-[#FFC400] shadow-md">
                                  <Star className="h-3 w-3 fill-current" /> Primo Bus
                                </span>
                              )}
                            </div>

                            {/* Bus Route, Rating, Timings & Facilities */}
                            <div className="jt-bus-info">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                                      Bus Operator
                                    </div>
                                    <h3 className="font-display text-base font-extrabold leading-snug text-[#041D42] break-words sm:text-lg">
                                      {operatorName}
                                    </h3>
                                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-slate-500">
                                      <span className="jt-badge jt-badge-blue">{trip.busType}</span>
                                      <span className="break-words font-semibold text-slate-600">{trip.busName}</span>
                                      <span>·</span>
                                      <span className="font-mono">{trip.registrationNumber}</span>
                                      <span>·</span>
                                      <span>{trip.journeyDate}</span>
                                    </div>
                                  </div>

                                  {trip.rating !== null ? (
                                    <div className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0e9f6e] px-2.5 py-1 text-xs font-extrabold text-white shadow-sm">
                                      <Star className="h-3 w-3 fill-current" />
                                      <span className="tabular-nums">{trip.rating.toFixed(1)}</span>
                                      <span className="font-normal text-emerald-50">({trip.reviewCount})</span>
                                    </div>
                                  ) : (
                                    <span className="jt-badge jt-badge-slate">New</span>
                                  )}
                                </div>

                                <p className="mt-2.5 text-xs font-semibold text-slate-700 break-words sm:text-sm">
                                  <span className="text-[#062B63]">{trip.originCity}</span> ({trip.originState}) → <span className="text-[#062B63]">{trip.destinationCity}</span> ({trip.destinationState})
                                </p>
                              </div>

                              <div>
                                {/* Departure / Duration / Arrival */}
                                <div className="jt-time-grid">
                                  <div className="min-w-0">
                                    <div className="jt-time-label">{t('departure', 'Departure')}</div>
                                    <div className="jt-time-value tabular-nums">{trip.departureTime}</div>
                                  </div>
                                  <div className="min-w-0 text-center">
                                    <div className="jt-time-label">{t('duration', 'Duration')}</div>
                                    <div className="jt-time-duration inline-flex max-w-full items-center justify-center gap-1">
                                      <Clock className="h-3 w-3 shrink-0 text-[#0756C9]" />
                                      <span className="truncate">{trip.durationText}</span>
                                    </div>
                                  </div>
                                  <div className="min-w-0 text-right">
                                    <div className="jt-time-label">{t('arrival', 'Arrival')}</div>
                                    <div className="jt-time-value tabular-nums">{trip.arrivalTime}</div>
                                  </div>
                                </div>

                                {/* Boarding & Dropping Points */}
                                <div className="mt-3 grid grid-cols-1 gap-1.5 text-xs text-slate-600 sm:grid-cols-2">
                                  <div className="flex min-w-0 items-start gap-1.5">
                                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0756C9]" />
                                    <span className="min-w-0 break-words">
                                      <span className="font-bold text-slate-700">Boarding Point: </span>
                                      {boardingPoint}
                                    </span>
                                  </div>
                                  <div className="flex min-w-0 items-start gap-1.5">
                                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
                                    <span className="min-w-0 break-words">
                                      <span className="font-bold text-slate-700">Dropping Point: </span>
                                      {droppingPoint}
                                    </span>
                                  </div>
                                </div>

                                {/* Guarantee + Amenities + Stops */}
                                <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                                  {trip.onTimeGuarantee && (
                                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                                      <GuaranteeIcon className="h-3.5 w-3.5 shrink-0" />
                                      On-Time Guarantee ·
                                    </span>
                                  )}
                                  <span className="min-w-0 break-words">
                                    {trip.amenities.slice(0, 4).join(' · ')}
                                    {trip.stops.length > 0 ? ` · ${trip.stops.length} Stops` : ''}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Price, Original Strikethrough & CTA */}
                            <div className="jt-bus-price-panel">
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[11px] font-semibold text-slate-500">Starts from</span>
                                  {hasDiscount && (
                                    <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                                      {discountPct}% OFF
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 flex flex-wrap items-baseline gap-2">
                                  <span className="font-mono text-2xl font-extrabold text-[#041D42] tabular-nums">
                                    ₹{trip.baseFare.toLocaleString('en-IN')}
                                  </span>
                                  {hasDiscount && (
                                    <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                                      ₹{trip.originalFare.toLocaleString('en-IN')}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-bold text-emerald-700 tabular-nums">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                  Available Seats: {trip.availableSeats} / Total Seats: {trip.totalSeats}
                                </div>
                              </div>

                              <div className="grid grid-cols-1 gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedTrip(trip)}
                                  aria-label={`Book now on ${operatorName}`}
                                  className="jt-btn jt-btn-yellow w-full"
                                >
                                  Book Now
                                  <ArrowRight className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenSupport('whatsapp', trip)}
                                  className="jt-btn jt-btn-outline min-h-[38px] w-full px-3 py-1.5 text-xs"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" />
                                  Book on WhatsApp / Call
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* CMS PROMO SLIDER BANNERS */}
            {websiteCms.showHeroSlider && websiteCms.sliderBanners.length > 0 && (
              <section className="jt-container pb-6 pt-2 sm:pb-8">
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {websiteCms.sliderBanners.map((banner, idx) => (
                    <div
                      key={`${banner.title}-${idx}`}
                      className="group relative overflow-hidden rounded-2xl border border-[#0a3b80] bg-[#062B63] p-5 text-white shadow-[0_12px_28px_rgba(4,29,66,0.16)] sm:p-6"
                    >
                      {banner.imageUrl && (
                        <img
                          src={resolveMediaUrl(banner.imageUrl)}
                          alt={banner.title}
                          loading="lazy"
                          className="absolute inset-0 h-full w-full object-cover opacity-35 transition-transform duration-500 group-hover:scale-105"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-r from-[#041D42]/95 via-[#062B63]/75 to-transparent" aria-hidden="true" />
                      <div className="relative z-10 flex h-full min-h-[120px] flex-col justify-between gap-4">
                        <div>
                          <span className="jt-badge jt-badge-yellow mb-2">Special Offer</span>
                          <h3 className="font-display text-lg font-extrabold text-white sm:text-xl">{banner.title}</h3>
                          <p className="mt-1 max-w-sm text-xs leading-relaxed text-blue-100 sm:text-sm">{banner.subtitle}</p>
                        </div>
                        {banner.ctaLabel && (
                          <button
                            type="button"
                            onClick={() => navigateTo('routes')}
                            className="jt-btn jt-btn-yellow jt-btn-sm w-fit"
                          >
                            {banner.ctaLabel}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* TRUST & MULTI-CHANNEL BOOKING HIGHLIGHTS */}
            <section className="border-t border-[#dfe8f5] bg-white py-8 sm:py-10">
              <div className="jt-container">
                <div className="mb-6 text-center">
                  <span className="jt-kicker">Why Book With Us</span>
                  <h2 className="jt-section-title mt-1">Travel With Confidence</h2>
                  <p className="jt-section-subtitle mx-auto mt-1 max-w-2xl">Everything you need for a smooth intercity journey, from transparent fares to instant tickets.</p>
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="jt-card group p-5 transition-all hover:-translate-y-1 hover:border-[#bfd4f0] hover:shadow-[0_14px_30px_rgba(6,43,99,0.1)] sm:p-6">
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#eaf2ff] text-[#0756C9]">
                      <ShieldCheck className="h-5 w-5" />
                    </span>
                    <h3 className="mt-3 font-display text-base font-extrabold text-[#041D42]">01. Transparent Guest Browsing</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                      Compare coaches, real bus photos, fixed ticket prices, boarding stands, and live seat maps before signing in.
                    </p>
                  </div>
                  <div className="jt-card group p-5 transition-all hover:-translate-y-1 hover:border-[#bfd4f0] hover:shadow-[0_14px_30px_rgba(6,43,99,0.1)] sm:p-6">
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#e9f9f1] text-[#0e9f6e]">
                      <CheckCircle2 className="h-5 w-5" />
                    </span>
                    <h3 className="mt-3 font-display text-base font-extrabold text-[#041D42]">02. Instant QR &amp; PDF Tickets</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                      Pay via UPI, QR Code, Razorpay, Cards, Net Banking, or Pay at Boarding and download your verified PDF pass.
                    </p>
                  </div>
                  <div className="jt-card group p-5 transition-all hover:-translate-y-1 hover:border-[#bfd4f0] hover:shadow-[0_14px_30px_rgba(6,43,99,0.1)] sm:p-6">
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#fff3c6] text-[#b87b00]">
                      <PhoneCall className="h-5 w-5" />
                    </span>
                    <h3 className="mt-3 font-display text-base font-extrabold text-[#041D42]">03. 4 Ways to Reserve Seats</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                      Book directly online, message us on WhatsApp, call our helpline {settings.supportPhone}, or send an email request.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ROUTES DIRECTORY VIEW */}
        {view === 'routes' && (
          <RoutesPage
            routes={routes}
            onSelectRoute={(r) => {
              setFromQuery(r.originCity);
              setToQuery(r.destinationCity);
              setJourneyDate('');
              navigateTo('home');
              runSearch({ from: r.originCity, to: r.destinationCity, date: '' });
            }}
          />
        )}

        {/* CUSTOMER ACCOUNT & BOOKINGS VIEW */}
        {view === 'bookings' && (
          <BookingsPage onOpenSupport={() => handleOpenSupport('website')} />
        )}

        {/* PASSENGER SUPPORT DESK */}
        {view === 'support' && (
          <SupportPage
            settings={settings}
            t={t}
            onOpenSupport={(channel) => handleOpenSupport(channel)}
            onNavigateLegal={(slug) => navigateTo(slug)}
          />
        )}

        {/* ALL 22 LEGAL, TRAVEL POLICY & PLATFORM INFORMATION PAGES */}
        {isLegalView(view) && (
          <LegalPageView
            slug={view}
            onNavigate={(slug) => navigateTo(slug)}
            onBackHome={() => navigateTo('home')}
            onOpenSupport={() => handleOpenSupport('website')}
          />
        )}
      </main>

      {/* MULTI-COLUMN INDIAN COMPLIANCE & INFORMATION FOOTER */}
      <footer className="jt-footer">
        <div className="jt-container relative z-10">
          <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr]">
            {/* Column 1: Brand, Head Office & Support */}
            <div className="space-y-3 text-xs">
              <div className="jt-footer-brand">
                <span className="jt-brand-mark !h-11 !w-11 !flex-[0_0_44px]">
                  {websiteCms.logoUrl ? (
                    <img src={resolveMediaUrl(websiteCms.logoUrl)} alt={settings.companyName} />
                  ) : (
                    <Bus className="h-5 w-5" />
                  )}
                </span>
                <span>
                  <span className="jt-footer-brand-name block">
                    {settings.companyName === 'Jharkhand Tourist' ? (
                      <>Jharkhand <em>Tourist</em></>
                    ) : (
                      settings.companyName
                    )}
                  </span>
                  <span className="mt-0.5 block text-[10px] font-semibold tracking-wide text-blue-200">
                    {settings.tagline || 'Travel Smart... Travel Safe...'}
                  </span>
                </span>
              </div>
              {websiteCms.footerAbout && <p className="max-w-sm leading-relaxed">{websiteCms.footerAbout}</p>}
              <div className="space-y-2 pt-1">
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FFC400]" />
                  <span><span className="font-semibold text-white">Office:</span> {settings.officeAddress}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <PhoneCall className="h-3.5 w-3.5 shrink-0 text-[#FFC400]" />
                  <span>
                    <span className="font-semibold text-white">Helpline:</span>{' '}
                    <a href={`tel:${settings.supportPhone.replace(/\s+/g, '')}`} className="font-mono">
                      {settings.supportPhone}
                    </a>
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[#FFC400]" />
                  <span><span className="font-semibold text-white">Hours:</span> {settings.supportHours}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-[#FFC400]" />
                  <span>
                    <span className="font-semibold text-white">Email:</span>{' '}
                    <a href={`mailto:${settings.supportEmail}`} className="break-all">
                      {settings.supportEmail}
                    </a>
                  </span>
                </div>
              </div>

              {(websiteCms.facebookUrl || websiteCms.instagramUrl || websiteCms.twitterUrl || websiteCms.youtubeUrl) && (
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {/^https?:\/\//i.test(websiteCms.facebookUrl) && (
                    <a href={websiteCms.facebookUrl} target="_blank" rel="noopener noreferrer" className="jt-footer-social">
                      Facebook
                    </a>
                  )}
                  {/^https?:\/\//i.test(websiteCms.instagramUrl) && (
                    <a href={websiteCms.instagramUrl} target="_blank" rel="noopener noreferrer" className="jt-footer-social">
                      Instagram
                    </a>
                  )}
                  {/^https?:\/\//i.test(websiteCms.twitterUrl) && (
                    <a href={websiteCms.twitterUrl} target="_blank" rel="noopener noreferrer" className="jt-footer-social">
                      X / Twitter
                    </a>
                  )}
                  {/^https?:\/\//i.test(websiteCms.youtubeUrl) && (
                    <a href={websiteCms.youtubeUrl} target="_blank" rel="noopener noreferrer" className="jt-footer-social">
                      YouTube
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Column 2: Legal & Website Policies */}
            <div>
              <h2>Legal &amp; Website Policies</h2>
              <ul className="mt-3 grid grid-cols-1 gap-1.5 text-xs">
                {(
                  [
                    ['terms', 'Terms & Conditions'],
                    ['privacy', 'Privacy Policy'],
                    ['data-retention', 'Data Retention & Deletion'],
                    ['cancellation', 'Cancellation Policy'],
                    ['refund', 'Refund Policy'],
                    ['payment', 'Payment Policy'],
                    ['booking', 'Booking Policy'],
                    ['rescheduling', 'Rescheduling Policy'],
                    ['cookies', 'Cookie Policy'],
                    ['disclaimer', 'Disclaimer'],
                  ] as [LegalDocSlug, string][]
                ).map(([slug, label]) => (
                  <li key={slug}>
                    <button
                      type="button"
                      onClick={() => navigateTo(slug)}
                      className={`py-0.5 text-left transition-colors hover:underline ${view === slug ? 'is-footer-active' : ''}`}
                    >
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Column 3: Bus Travel Policies */}
            <div>
              <h2>Bus Travel Policies</h2>
              <ul className="mt-3 grid grid-cols-1 gap-1.5 text-xs">
                {(
                  [
                    ['passenger-policy', 'Passenger Policy'],
                    ['driver-responsibilities', 'Driver Responsibilities'],
                    ['child-travel', 'Child & Infant Travel Policy'],
                    ['boarding-dropping', 'Boarding & Dropping Point Policy'],
                    ['luggage', 'Luggage & Baggage Policy'],
                    ['no-show', 'No-Show Policy'],
                    ['women-safety', 'Women Safety & Co-Passenger Policy'],
                    ['bus-operator', 'Bus Operator & Partner Policy'],
                  ] as [LegalDocSlug, string][]
                ).map(([slug, label]) => (
                  <li key={slug}>
                    <button
                      type="button"
                      onClick={() => navigateTo(slug)}
                      className={`py-0.5 text-left transition-colors hover:underline ${view === slug ? 'is-footer-active' : ''}`}
                    >
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Column 4: Customer Care, Offers & Information */}
            <div>
              <h2>Customer Care &amp; Info</h2>
              <ul className="mt-3 grid grid-cols-1 gap-1.5 text-xs">
                {(
                  [
                    ['coupon-offers', 'Coupon, Promo & Offers Policy'],
                    ['customer-support', 'Customer Support Policy'],
                    ['grievance-redressal', 'Grievance Redressal (India)'],
                    ['about', 'About Us'],
                    ['contact', 'Contact Us'],
                    ['faq', 'Frequently Asked Questions'],
                  ] as [LegalDocSlug, string][]
                ).map(([slug, label]) => (
                  <li key={slug}>
                    <button
                      type="button"
                      onClick={() => navigateTo(slug)}
                      className={`py-0.5 text-left transition-colors hover:underline ${view === slug ? 'is-footer-active' : ''}`}
                    >
                      {label}
                    </button>
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    onClick={() => navigateTo('support')}
                    className={`py-0.5 text-left font-bold transition-colors hover:underline ${view === 'support' ? 'is-footer-active' : ''}`}
                  >
                    Help &amp; Support Desk
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="jt-footer-bottom mt-7 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-[11px]">
            <div>
              © {new Date().getFullYear()} {settings.companyName} ({settings.legalEntityName}). Currency: INR (₹).
            </div>
            <div>
              Governed by the Laws of India · Jurisdiction: {settings.jurisdictionCity}
            </div>
          </div>
        </div>
      </footer>

      {/* THUMB-ZONE MOBILE BOTTOM NAVIGATION BAR */}
      <nav aria-label="Mobile quick navigation" className="jt-mobile-nav md:hidden">
        <button
          type="button"
          onClick={() => navigateTo('home')}
          className={`jt-mobile-nav-btn ${view === 'home' ? 'is-active' : ''}`}
        >
          <Search className="h-4 w-4" />
          <span>Search</span>
        </button>
        <button
          type="button"
          onClick={() => navigateTo('routes')}
          className={`jt-mobile-nav-btn ${view === 'routes' ? 'is-active' : ''}`}
        >
          <RouteIcon className="h-4 w-4" />
          <span>Routes</span>
        </button>
        <button
          type="button"
          onClick={() => navigateTo('bookings')}
          className={`jt-mobile-nav-btn ${view === 'bookings' ? 'is-active' : ''}`}
        >
          <Ticket className="h-4 w-4" />
          <span>Bookings</span>
        </button>
        <button
          type="button"
          onClick={() => navigateTo('support')}
          className={`jt-mobile-nav-btn ${view === 'support' ? 'is-active' : ''}`}
        >
          <Headphones className="h-4 w-4" />
          <span>Support</span>
        </button>
      </nav>

      {/* FILTER & SORT SHEET (Mobile Bottom Sheet / Desktop Modal) */}
      {filterSheetOpen && (
        <div className="jt-modal-backdrop" role="dialog" aria-modal="true">
          <div className="jt-filter-sheet">
            <div className="jt-filter-sheet-head">
              <h2>Filter &amp; Sort Buses</h2>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                aria-label="Close filter sheet"
                className="jt-modal-close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="jt-filter-sheet-body">
              {/* Sort By */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Sort By</h3>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {[
                    { id: 'recommended', label: 'Recommended' },
                    { id: 'departure_asc', label: 'Earliest Departure' },
                    { id: 'price_asc', label: 'Price: Low to High' },
                    { id: 'price_desc', label: 'Price: High to Low' },
                    { id: 'rating_desc', label: 'Top Rated' },
                    { id: 'seats_desc', label: 'Most Seats' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSortBy(opt.id as typeof sortBy)}
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                        sortBy === opt.id
                          ? 'border-blue-800 bg-blue-50 text-blue-900'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Coach Type */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Coach Category</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'ac', label: 'AC' },
                    { id: 'non_ac', label: 'Non-AC' },
                    { id: 'sleeper', label: 'Sleeper' },
                    { id: 'seater', label: 'Seater' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCabinFilter(opt.id as typeof cabinFilter)}
                      className={`min-h-[44px] rounded-xl border px-4 py-2 text-xs font-semibold transition-colors ${
                        cabinFilter === opt.id
                          ? 'border-blue-800 bg-blue-50 text-blue-900'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Departure Window */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Departure Window</h3>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {[
                    { id: 'all', label: 'Any Time' },
                    { id: 'morning', label: 'Morning (05:00 – 12:00)' },
                    { id: 'afternoon', label: 'Afternoon (12:00 – 17:00)' },
                    { id: 'evening', label: 'Evening (17:00 – 21:00)' },
                    { id: 'night', label: 'Night (21:00 – 05:00)' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDepWindow(opt.id as typeof depWindow)}
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                        depWindow === opt.id
                          ? 'border-blue-800 bg-blue-50 text-blue-900'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Special Guarantees & Deals */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Highlights</h3>
                <div className="mt-2 space-y-2">
                  {[
                    { checked: onlyPrimo, toggle: () => setOnlyPrimo((v) => !v), label: 'Primo Bus (Top-Rated Luxury Coaches)' },
                    { checked: onlyOnTime, toggle: () => setOnlyOnTime((v) => !v), label: 'On-Time Guarantee' },
                    { checked: onlyDeals, toggle: () => setOnlyDeals((v) => !v), label: 'Discounted Fares / Deals' },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.toggle}
                      className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                        item.checked
                          ? 'border-blue-800 bg-blue-50 text-blue-900'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      <span>{item.label}</span>
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded border ${
                          item.checked ? 'border-blue-800 bg-blue-800 text-white' : 'border-slate-300 bg-white'
                        }`}
                      >
                        {item.checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="jt-filter-sheet-foot">
              <button
                type="button"
                onClick={resetAllFilters}
                className="jt-btn jt-btn-outline jt-btn-sm"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="jt-btn jt-btn-yellow flex-1"
              >
                Show {filteredTrips.length} {filteredTrips.length === 1 ? 'Bus' : 'Buses'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LAZY MODALS (mounted only when active so initial JS bundle stays lean) */}
      {authModalOpen && (
        <AuthModal />
      )}
      {selectedTrip && (
        <Suspense fallback={null}>
          <BusDetailModal
            trip={selectedTrip}
            initialBoardingPoint={getTripBoardingPoint(selectedTrip, fromQuery)}
            initialDroppingPoint={getTripDroppingPoint(selectedTrip, toQuery)}
            onClose={() => setSelectedTrip(null)}
            onBookingCompleted={() => {
              runSearch();
            }}
            onOpenDirectSupport={(tripCtx) => {
              setSelectedTrip(null);
              handleOpenSupport('whatsapp', tripCtx);
            }}
            onNavigateToBookings={() => {
              setSelectedTrip(null);
              navigateTo('bookings');
            }}
            onReturnHome={() => {
              setSelectedTrip(null);
              navigateTo('home');
            }}
          />
        </Suspense>
      )}
      {supportModalOpen && (
        <Suspense fallback={null}>
          <SupportChannelsModal
            open={supportModalOpen}
            onClose={() => setSupportModalOpen(false)}
            initialChannel={supportChannel}
            selectedTrip={supportTripContext}
          />
        </Suspense>
      )}
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <PortalShell />
    </AppProvider>
  );
}
