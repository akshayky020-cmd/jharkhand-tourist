export type UserRole =
  | 'customer'
  | 'bus_owner'
  | 'driver'
  | 'operator'
  | 'manager'
  | 'booking_manager'
  | 'payment_manager'
  | 'support_staff'
  | 'admin'
  | 'super_admin';

export type AuthProvider = 'otp' | 'google' | 'password';

export type BusType =
  | 'Volvo Multi-Axle AC Sleeper'
  | 'AC Sleeper'
  | 'AC Seater + Sleeper'
  | 'AC Seater'
  | 'Non-AC Sleeper'
  | 'Non-AC Seater + Sleeper'
  | 'Non-AC Seater';

export type BookingChannel = 'website' | 'whatsapp' | 'phone' | 'email';

export type PaymentMethod =
  | 'razorpay'
  | 'upi'
  | 'qr_code'
  | 'bank_transfer'
  | 'card'
  | 'netbanking'
  | 'wallet'
  | 'cash'
  | 'pay_at_boarding';

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refund_pending' | 'refunded';
export type RefundStatus = 'not_applicable' | 'pending' | 'processing' | 'processed' | 'failed';
export type BookingStatus = 'confirmed' | 'pending' | 'payment_pending' | 'cancelled';
export type TripStatus = 'scheduled' | 'departed' | 'completed' | 'cancelled';
export type QrVerificationStatus =
  | ''
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'more_info_requested';

export interface SiteSettings {
  companyName: string;
  tagline: string;
  supportPhone: string;
  whatsappNumber: string;
  supportEmail: string;
  officeAddress: string;
  primaryColor: string;
  razorpayKeyId: string;
  razorpayEnabled: boolean;
  payAtBoardingEnabled: boolean;
  cashBookingEnabled: boolean;
  defaultLanguage: string;
  legalEntityName?: string;
  businessModel?: 'own_fleet' | 'marketplace' | 'hybrid' | 'unconfirmed';
  cinOrRegNo?: string;
  gstin?: string;
  supportHours?: string;
  jurisdictionCity?: string;
  grievanceOfficerName?: string;
  grievanceOfficerDesignation?: string;
  grievanceOfficerEmail?: string;
  grievanceOfficerPhone?: string;
  grievanceOfficerHours?: string;
}

export type LegalDocSlug =
  | 'terms'
  | 'privacy'
  | 'cancellation'
  | 'refund'
  | 'payment'
  | 'booking'
  | 'rescheduling'
  | 'cookies'
  | 'disclaimer'
  | 'passenger-policy'
  | 'driver-responsibilities'
  | 'data-retention'
  | 'child-travel'
  | 'boarding-dropping'
  | 'luggage'
  | 'no-show'
  | 'women-safety'
  | 'bus-operator'
  | 'coupon-offers'
  | 'customer-support'
  | 'grievance-redressal'
  | 'about'
  | 'contact'
  | 'faq';

export type LegalDocCategory = 'legal' | 'travel' | 'customer' | 'info';
export type LegalDocStatus = 'draft' | 'published' | 'unpublished';

export interface LegalDocumentItem {
  slug: LegalDocSlug;
  title: string;
  category: LegalDocCategory;
  summary: string;
  content: string;
  effectiveDate: string;
  lastUpdated: string;
  versionNumber: number;
  status: LegalDocStatus;
  seoTitle: string;
  seoDescription: string;
  updatedByName: string;
  updatedByRole: string;
  updatedAt: string;
}

export interface LegalDocumentVersionItem {
  id: number;
  slug: LegalDocSlug;
  versionNumber: number;
  title: string;
  summary: string;
  content: string;
  effectiveDate: string;
  status: LegalDocStatus;
  seoTitle: string;
  seoDescription: string;
  changeNote: string;
  editedByName: string;
  editedByRole: string;
  createdAt: string;
}

export interface PolicyAcceptanceItem {
  id: number;
  userId: number | null;
  bookingId: number | null;
  passengerPhone: string;
  context: string;
  acceptedPolicies: string[];
  policyVersions: Record<string, number>;
  acceptedAt: string;
}

export interface IntegrationStatus {
  smsConfigured: boolean;
  googleOAuthConfigured: boolean;
  razorpayLiveConfigured: boolean;
  razorpayWebhookConfigured: boolean;
}

export interface PaymentGatewayPublicFlags {
  razorpayEnabled: boolean;
  upiEnabled: boolean;
  qrEnabled: boolean;
  bankTransferEnabled: boolean;
  payAtBoardingEnabled: boolean;
}

export interface PaymentGatewayItem {
  id: 'razorpay' | 'upi' | 'qr_code' | 'bank_transfer' | 'custom_gateway';
  name: string;
  enabled: boolean;
  mode: 'test' | 'live';
  merchantId: string;
  maskedApiKey: string;
  maskedApiSecret: string;
  maskedWebhookSecret: string;
  hasApiKey: boolean;
  hasApiSecret: boolean;
  hasWebhookSecret: boolean;
  upiVpa: string;
  bankAccountName: string;
  bankAccountNumberMasked: string;
  bankIfsc: string;
  bankName: string;
  connectionStatus: 'untested' | 'connected' | 'sandbox' | 'error';
  lastTestedAt: string;
  lastTestMessage: string;
}

export interface QrPaymentSettings {
  enabled: boolean;
  upiId: string;
  displayName: string;
  qrImageUrl: string;
  minAmount: number;
  maxAmount: number;
  instructions: string;
  requireUtr: boolean;
  requireScreenshot: boolean;
  verificationMode: 'manual_admin';
}

export interface QrPaymentSubmissionItem {
  id: number;
  bookingId: number;
  bookingCode: string;
  passengerName: string;
  passengerPhone: string;
  userId: number | null;
  amount: number;
  utrReference: string;
  screenshotUrl: string;
  status: Exclude<QrVerificationStatus, ''>;
  adminNotes: string;
  reviewedBy: string;
  submittedAt: string;
  reviewedAt: string;
  expiresAt?: string;
}

export interface SliderBannerItem {
  title: string;
  subtitle: string;
  imageUrl: string;
  ctaLabel: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface WebsiteCmsSettings {
  logoUrl: string;
  heroTitle: string;
  heroSubtitle: string;
  heroBannerUrl: string;
  announcementEnabled: boolean;
  announcementText: string;
  promoBannerText: string;
  showHeroSlider: boolean;
  showPopularRoutes: boolean;
  showFeaturedBuses: boolean;
  showDealsSection: boolean;
  sliderBanners: SliderBannerItem[];
  footerAbout: string;
  facebookUrl: string;
  instagramUrl: string;
  twitterUrl: string;
  youtubeUrl: string;
  aboutContent: string;
  contactContent: string;
  privacyContent: string;
  termsContent: string;
  cancellationPolicyContent: string;
  faqItems: FaqItem[];
}

export interface SeoSettings {
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
}

export interface LocationItem {
  id: number;
  city: string;
  state: string;
  standName: string;
  landmark: string;
  type: 'city' | 'stand';
  isActive: boolean;
  createdAt: string;
}

export interface SeatSpec {
  number: string;
  deck: 'lower' | 'upper';
  row: number;
  col: number;
  kind: 'sleeper' | 'seater';
  berthStyle?: 'single' | 'double' | 'long' | 'seater';
  fareDelta?: number;
}

export interface BusItem {
  id: number;
  name: string;
  operatorName: string;
  registrationNumber: string;
  busType: BusType;
  seatConfig: '2+1' | '2+2';
  totalSeats: number;
  seatLayout: SeatSpec[];
  amenities: string[];
  photos: string[];
  driverName: string;
  driverPhone: string;
  hideDriverUntilBooked: boolean;
  contactPhone: string;
  isPrimo?: boolean;
  onTimeGuarantee?: boolean;
  isActive: boolean;
  createdAt: string;
  ownerId?: number | null;
  driverUserId?: number | null;
}

export interface RouteStop {
  locationId: number;
  city: string;
  state: string;
  standName: string;
  sequence: number;
  offsetMinutes: number;
  boardingAllowed: boolean;
  droppingAllowed: boolean;
}

export interface RouteItem {
  id: number;
  name: string;
  code: string;
  originLocationId: number;
  destinationLocationId: number;
  originCity: string;
  destinationCity: string;
  stops: RouteStop[];
  distanceKm: number;
  isActive: boolean;
  createdAt: string;
  ownerId?: number | null;
}

export interface TripSearchResult {
  id: number;
  busId: number;
  routeId: number;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  durationText: string;
  baseFare: number;
  originalFare: number;
  status: TripStatus;
  originCity: string;
  originState: string;
  destinationCity: string;
  destinationState: string;
  routeName: string;
  routeCode: string;
  stops: RouteStop[];
  busName: string;
  operatorName?: string;
  registrationNumber: string;
  busType: BusType;
  seatConfig?: '2+1' | '2+2';
  isPrimo: boolean;
  onTimeGuarantee: boolean;
  rating: number | null;
  reviewCount: number;
  totalSeats: number;
  availableSeats: number;
  bookedSeats: string[];
  bookedSeatGenders: Record<string, 'Male' | 'Female' | 'Other'>;
  lockedSeats: string[];
  myLockedSeats: string[];
  seatLayout: SeatSpec[];
  amenities: string[];
  photos: string[];
  driverName: string;
  driverPhone: string | null;
  driverPhoneMasked: string;
  hideDriverUntilBooked: boolean;
  contactPhone: string;
  distanceKm: number;
}

export interface TripSnapshot {
  busName: string;
  operatorName?: string;
  registrationNumber: string;
  busType: string;
  busPhoto: string;
  originCity: string;
  destinationCity: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  durationText: string;
  routeName: string;
  driverName: string;
  contactPhone: string;
}

export interface BookingItem {
  id: number;
  bookingCode: string;
  tripId: number;
  userId: number | null;
  channel: BookingChannel;
  passengerName: string;
  passengerPhone: string;
  passengerEmail: string;
  passengerAge: number | null;
  passengerGender: string;
  seatNumbers: string[];
  boardingPoint: string;
  droppingPoint: string;
  totalFare: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  bookingStatus: BookingStatus;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  utrReference?: string;
  paymentScreenshotUrl?: string;
  qrVerificationStatus?: QrVerificationStatus;
  qrHoldExpiresAt?: string;
  tripSnapshot: TripSnapshot;
  cancellationReason: string | null;
  cancellationReference?: string;
  refundAmount: number;
  refundStatus?: RefundStatus;
  couponCode?: string;
  discountAmount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CouponInfo {
  code: string;
  description: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  maxDiscount: number;
  minFare: number;
  startDate?: string;
  expiresAt?: string;
  usageLimit?: number;
  usedCount?: number;
  routeId?: number | null;
  busId?: number | null;
  isActive?: boolean;
}

export interface CouponValidationResult {
  valid: boolean;
  code: string;
  description: string;
  subtotal: number;
  discountAmount: number;
  finalFare: number;
}

export interface UserProfile {
  id: number;
  name: string;
  phone: string;
  email: string;
  authProvider: AuthProvider;
  role: UserRole;
  permissions?: string[];
  preferredLang: string;
  isActive: boolean;
  lastLoginAt?: string;
  createdAt: string;
}

export interface LanguageItem {
  code: string;
  name: string;
  nativeName: string;
  isActive: boolean;
  isDefault: boolean;
  translations: Record<string, string>;
}

export interface NotificationItem {
  id: number;
  userId: number | null;
  bookingId: number | null;
  channel: 'sms' | 'whatsapp' | 'email' | 'in_app';
  recipient: string;
  title: string;
  message: string;
  status: string;
  createdAt: string;
}

export interface SupportTicketItem {
  id: number;
  userId: number | null;
  name: string;
  phone: string;
  email: string;
  channel: BookingChannel;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminNotes: string;
  createdAt: string;
}

export interface PaymentLedgerItem {
  id: number;
  bookingId: number;
  bookingCode?: string;
  passengerName?: string;
  amount: number;
  currency: string;
  method: string;
  gatewayRef: string;
  status: string;
  verifiedOnServer: boolean;
  notes: string;
  createdAt: string;
}

export interface BusReviewAdminItem {
  id: number;
  busId: number;
  busName: string;
  registrationNumber: string;
  bookingId: number | null;
  reviewerName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface LoginHistoryItem {
  id: number;
  userId: number | null;
  identifier: string;
  role: string;
  status: 'success' | 'failed';
  ipAddress: string;
  userAgent: string;
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  actorId: number | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface SecurityEventItem {
  id: number;
  eventType: string;
  severity: 'info' | 'warning' | 'critical';
  userId: number | null;
  identifier: string;
  role: string;
  status: string;
  ipAddress: string;
  userAgent: string;
  description: string;
  createdAt: string;
}

export interface ActiveSessionItem {
  sessionId: string;
  userId: number;
  userName: string;
  userPhone: string;
  role: UserRole;
  portal: 'customer' | 'admin';
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  expiresAt: string;
}
