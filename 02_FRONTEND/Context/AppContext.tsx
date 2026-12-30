import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch, setAuthToken, getGuestSessionId, resolveMediaUrl } from '../Services/api.ts';
import type {
  IntegrationStatus,
  LanguageItem,
  LegalDocumentItem,
  LocationItem,
  PaymentGatewayPublicFlags,
  QrPaymentSettings,
  RouteItem,
  SeoSettings,
  SiteSettings,
  UserProfile,
  WebsiteCmsSettings,
} from '../Services/types.ts';

interface AppContextValue {
  settings: SiteSettings;
  integrations: IntegrationStatus;
  qrPayment: QrPaymentSettings;
  paymentMethodsStatus: PaymentGatewayPublicFlags;
  websiteCms: WebsiteCmsSettings;
  seo: SeoSettings;
  legalDocs: LegalDocumentItem[];
  languages: LanguageItem[];
  currentLang: string;
  setLanguage: (code: string) => void;
  t: (key: string, fallback?: string) => string;
  locations: LocationItem[];
  routes: RouteItem[];
  user: UserProfile | null;
  authPortal: 'customer' | 'admin' | null;
  authLoading: boolean;
  sessionId: string;
  loadingBootstrap: boolean;
  bootstrapError: string;
  refreshBootstrap: () => Promise<void>;
  setSessionUser: (token: string | null, user: UserProfile | null, portal?: 'customer' | 'admin') => void;
  logout: () => void;
  authModalOpen: boolean;
  openAuthModal: (onSuccess?: () => void) => void;
  closeAuthModal: () => void;
  completeAuthSuccess: () => void;
}

const DEFAULT_CLIENT_SETTINGS: SiteSettings = {
  companyName: 'Jharkhand Tourist',
  tagline: 'All India Intercity Bus Travel & Coach Booking',
  supportPhone: '+91 98765 43210',
  whatsappNumber: '919876543210',
  supportEmail: 'bookings@jharkhandtourist.in',
  officeAddress: 'Khadgarha Bus Terminal, Kantatoli, Ranchi, Jharkhand 834001',
  primaryColor: '#1E40AF',
  razorpayKeyId: '',
  razorpayEnabled: false,
  payAtBoardingEnabled: false,
  cashBookingEnabled: true,
  defaultLanguage: 'en',
  legalEntityName: 'Pending Owner Confirmation',
  businessModel: 'unconfirmed',
  cinOrRegNo: 'Pending Owner Confirmation',
  gstin: 'Pending Owner Confirmation',
  supportHours: '06:00 AM – 11:30 PM IST (Pending Owner Confirmation)',
  jurisdictionCity: 'Ranchi, Jharkhand (Pending Owner Confirmation)',
  grievanceOfficerName: 'Pending Owner Confirmation',
  grievanceOfficerDesignation: 'Designated Grievance Officer (Pending Owner Confirmation)',
  grievanceOfficerEmail: 'grievance@jharkhandtourist.in (Pending Owner Confirmation)',
  grievanceOfficerPhone: '+91 98765 43210 (Pending Owner Confirmation)',
  grievanceOfficerHours: 'Mon–Sat, 10:00 AM – 06:00 PM IST (Pending Owner Confirmation)',
};

const DEFAULT_INTEGRATIONS: IntegrationStatus = {
  smsConfigured: false,
  googleOAuthConfigured: false,
  razorpayLiveConfigured: false,
  razorpayWebhookConfigured: false,
};

const DEFAULT_QR_PAYMENT: QrPaymentSettings = {
  enabled: false,
  upiId: '',
  displayName: '',
  qrImageUrl: '',
  minAmount: 100,
  maxAmount: 50000,
  instructions: '',
  requireUtr: true,
  requireScreenshot: false,
  verificationMode: 'manual_admin',
};

const DEFAULT_PAYMENT_FLAGS: PaymentGatewayPublicFlags = {
  razorpayEnabled: false,
  upiEnabled: false,
  qrEnabled: false,
  bankTransferEnabled: false,
  payAtBoardingEnabled: false,
};

const DEFAULT_CMS: WebsiteCmsSettings = {
  logoUrl: '',
  heroTitle: 'Safe, Sleeper & Intercity Coach Travel Across India',
  heroSubtitle:
    'Direct daily Volvo 9600 & AC Sleeper coaches from Ranchi, Jamshedpur, and Dhanbad to Ahmedabad, Surat, Bengaluru, Jaipur, Kolkata & Patna.',
  heroBannerUrl: '/src/assets/images/hero_luxury_coach_1795159781429.jpg',
  announcementEnabled: true,
  announcementText: 'Festive Yatra Offer: Use code YATRA10 for 10% instant savings on intercity coaches.',
  promoBannerText: 'Verified Coaches · Live Seat Selection · Instant Digital Ticket',
  showHeroSlider: true,
  showPopularRoutes: true,
  showFeaturedBuses: true,
  showDealsSection: true,
  sliderBanners: [],
  footerAbout:
    'Jharkhand Tourist operates scheduled intercity AC Sleeper, Volvo Multi-Axle, and Executive Seater services across India.',
  facebookUrl: '',
  instagramUrl: '',
  twitterUrl: '',
  youtubeUrl: '',
  aboutContent: '',
  contactContent: '',
  privacyContent: '',
  termsContent: '',
  cancellationPolicyContent: '',
  faqItems: [],
};

const DEFAULT_SEO: SeoSettings = {
  metaTitle: 'Jharkhand Tourist – All India Bus Booking & Travel Portal',
  metaDescription:
    'Book AC Sleeper, Volvo Multi-Axle, and Executive bus tickets across India from Ranchi, Jamshedpur, and Dhanbad.',
  metaKeywords: 'Jharkhand Tourist, Ranchi bus booking, All India bus ticket',
  ogTitle: 'Jharkhand Tourist – All India Bus Booking & Sleeper Coaches',
  ogDescription: 'Trusted intercity bus booking across India with live sleeper berth selection.',
  ogImageUrl: '/src/assets/images/hero_luxury_coach_1795159781429.jpg',
};

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined' || !content) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_CLIENT_SETTINGS);
  const [integrations, setIntegrations] = useState<IntegrationStatus>(DEFAULT_INTEGRATIONS);
  const [qrPayment, setQrPayment] = useState<QrPaymentSettings>(DEFAULT_QR_PAYMENT);
  const [paymentMethodsStatus, setPaymentMethodsStatus] = useState<PaymentGatewayPublicFlags>(DEFAULT_PAYMENT_FLAGS);
  const [websiteCms, setWebsiteCms] = useState<WebsiteCmsSettings>(DEFAULT_CMS);
  const [seo, setSeo] = useState<SeoSettings>(DEFAULT_SEO);
  const [legalDocs, setLegalDocs] = useState<LegalDocumentItem[]>([]);
  const [languages, setLanguages] = useState<LanguageItem[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [routes, setRoutes] = useState<RouteItem[]>([]);
  const [currentLang, setCurrentLang] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem('jt_lang') || 'en';
    }
    return 'en';
  });
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authPortal, setAuthPortal] = useState<'customer' | 'admin' | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);
  const [bootstrapError, setBootstrapError] = useState('');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pendingAuthCallback, setPendingAuthCallback] = useState<(() => void) | null>(null);
  const authVersionRef = useRef(0);
  const sessionId = getGuestSessionId();

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dir = currentLang === 'ur' ? 'rtl' : 'ltr';
      document.documentElement.lang = currentLang || 'en';
    }
  }, [currentLang]);

  const refreshBootstrap = useCallback(async () => {
    setLoadingBootstrap(true);
    setBootstrapError('');
    try {
      const data = await apiFetch<{
        settings: SiteSettings;
        integrations?: IntegrationStatus;
        qrPayment?: QrPaymentSettings;
        paymentMethodsStatus?: PaymentGatewayPublicFlags;
        websiteCms?: WebsiteCmsSettings;
        seo?: SeoSettings;
        legalDocs?: LegalDocumentItem[];
        languages: LanguageItem[];
        locations: LocationItem[];
        routes: RouteItem[];
      }>('/api/bootstrap');
      setSettings(data.settings);
      if (data.integrations) setIntegrations(data.integrations);
      if (data.qrPayment) setQrPayment(data.qrPayment);
      if (data.paymentMethodsStatus) setPaymentMethodsStatus(data.paymentMethodsStatus);
      if (data.websiteCms) setWebsiteCms(data.websiteCms);
      if (data.legalDocs) setLegalDocs(data.legalDocs);
      if (data.seo) {
        setSeo(data.seo);
        if (data.seo.metaTitle) {
          document.title = data.seo.metaTitle;
        } else if (data.settings.companyName) {
          document.title = `${data.settings.companyName} – All India Bus Booking & Travel Portal`;
        }
        upsertMetaTag('name', 'description', data.seo.metaDescription);
        upsertMetaTag('name', 'keywords', data.seo.metaKeywords);
        upsertMetaTag('property', 'og:title', data.seo.ogTitle || data.seo.metaTitle);
        upsertMetaTag('property', 'og:description', data.seo.ogDescription || data.seo.metaDescription);
        upsertMetaTag('property', 'og:image', resolveMediaUrl(data.seo.ogImageUrl));
      } else if (data.settings.companyName) {
        document.title = `${data.settings.companyName} – All India Bus Booking & Travel Portal`;
      }
      setLanguages(data.languages);
      setLocations(data.locations);
      setRoutes(data.routes);
      setBootstrapError('');
    } catch (err) {
      console.error('Bootstrap load failed:', err);
      setBootstrapError(
        err instanceof Error
          ? err.message
          : 'Unable to load website information right now. Please check your connection and try again.'
      );
    } finally {
      setLoadingBootstrap(false);
    }
  }, []);

  useEffect(() => {
    refreshBootstrap();
    const authVersion = authVersionRef.current;
    apiFetch<{ user: UserProfile; portal?: 'customer' | 'admin' }>('/api/auth/me')
      .then((res) => {
        if (authVersionRef.current !== authVersion) return;
        setUser(res.user);
        setAuthPortal(res.portal || 'customer');
        if (res.user.preferredLang && !window.localStorage.getItem('jt_lang')) {
          setCurrentLang(res.user.preferredLang);
        }
      })
      .catch(() => {
        if (authVersionRef.current !== authVersion) return;
        setAuthToken(null);
        setUser(null);
        setAuthPortal(null);
      })
      .finally(() => {
        if (authVersionRef.current === authVersion) {
          setAuthLoading(false);
        }
      });
  }, [refreshBootstrap]);

  const setLanguage = useCallback(
    (code: string) => {
      setCurrentLang(code);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('jt_lang', code);
      }
      if (user) {
        apiFetch('/api/auth/me', {
          method: 'PATCH',
          body: JSON.stringify({ preferredLang: code }),
        }).catch(() => {
          // ignore silent sync error
        });
      }
    },
    [user]
  );

  const t = useCallback(
    (key: string, fallback?: string): string => {
      const active = languages.find((l) => l.code === currentLang);
      const en = languages.find((l) => l.code === 'en');
      return active?.translations[key] || en?.translations[key] || fallback || key;
    },
    [languages, currentLang]
  );

  const setSessionUser = useCallback(
    (token: string | null, nextUser: UserProfile | null, portal: 'customer' | 'admin' = 'customer') => {
      authVersionRef.current += 1;
      setAuthToken(token);
      setUser(nextUser);
      setAuthPortal(nextUser ? portal : null);
      setAuthLoading(false);
    },
    []
  );

  const logout = useCallback(() => {
    authVersionRef.current += 1;
    setAuthToken(null);
    setUser(null);
    setAuthPortal(null);
    setAuthLoading(false);
    apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {
      // ignore cookie clear error
    });
  }, []);

  const openAuthModal = useCallback((onSuccess?: () => void) => {
    setPendingAuthCallback(() => onSuccess || null);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setPendingAuthCallback(null);
  }, []);

  const completeAuthSuccess = useCallback(() => {
    setAuthModalOpen(false);
    if (pendingAuthCallback) {
      const cb = pendingAuthCallback;
      setPendingAuthCallback(null);
      cb();
    }
  }, [pendingAuthCallback]);

  return (
    <AppContext.Provider
      value={{
        settings,
        integrations,
        qrPayment,
        paymentMethodsStatus,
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
        authPortal,
        authLoading,
        sessionId,
        loadingBootstrap,
        bootstrapError,
        refreshBootstrap,
        setSessionUser,
        logout,
        authModalOpen,
        openAuthModal,
        closeAuthModal,
        completeAuthSuccess,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
