import dns from 'node:dns';
import {
  MongoClient,
  type ClientSession,
  type Collection,
  type CreateIndexesOptions,
  type Db,
  type Document,
  type IndexSpecification,
} from 'mongodb';
import { loadBackendEnv, resolveMongoUri, validateBackendEnvironment } from '../Config/environment.ts';

export { loadBackendEnv };

export function sanitizeMongoError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown MongoDB error');
  return raw.replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb$1://***:***@');
}

export function isMongoDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 11000;
}

function getValidatedMongoUri(): string {
  loadBackendEnv();
  validateBackendEnvironment();
  return resolveMongoUri();
}

function extractDbNameFromUri(uri: string): string {
  try {
    const normalized = uri.replace(/^mongodb\+srv:/i, 'https:').replace(/^mongodb:/i, 'http:');
    const parsed = new URL(normalized);
    const pathnameDb = decodeURIComponent(parsed.pathname.replace(/^\/+/, '').split('/')[0] || '').trim();
    return pathnameDb || 'jharkhand_tourist';
  } catch {
    return 'jharkhand_tourist';
  }
}

// =============================================================================
// MongoDB document interfaces for application collections
// =============================================================================

export interface SettingDoc {
  key: string;
  value_json: string;
  updated_at: string;
}

export interface UserDoc {
  id: number;
  name: string;
  username?: string;
  phone: string;
  email: string;
  password_hash: string;
  auth_provider: string;
  role: string;
  preferred_lang: string;
  is_active: number;
  created_at: string;
  permissions_json: string;
  last_login_at: string;
  owner_id?: number | null;
}

export interface OtpCodeDoc {
  id: number;
  phone: string;
  code: string;
  expires_at: string;
  verified: number;
  attempts: number;
  created_at: string;
}

export interface LocationDoc {
  id: number;
  city: string;
  state: string;
  stand_name: string;
  landmark: string;
  type: string;
  is_active: number;
  created_at: string;
  is_demo?: number;
  seed_source?: string;
}

export interface BusDoc {
  id: number;
  name: string;
  registration_number: string;
  bus_type: string;
  total_seats: number;
  seat_layout_json: string;
  amenities_json: string;
  photos_json: string;
  driver_name: string;
  driver_phone: string;
  hide_driver_until_booked: number;
  contact_phone: string;
  is_active: number;
  created_at: string;
  is_primo: number;
  on_time_guarantee: number;
  operator_name: string;
  seat_config: string;
  owner_id?: number | null;
  driver_user_id?: number | null;
  is_demo?: number;
  seed_source?: string;
}

export interface RouteDoc {
  id: number;
  name: string;
  code: string;
  origin_location_id: number;
  destination_location_id: number;
  origin_city?: string;
  destination_city?: string;
  stops_json: string;
  distance_km: number;
  is_active: number;
  created_at: string;
  owner_id?: number | null;
  is_demo?: number;
  seed_source?: string;
}

export interface TripDoc {
  id: number;
  bus_id: number;
  route_id: number;
  journey_date: string;
  departure_time: string;
  arrival_time: string;
  duration_text: string;
  base_fare: number;
  custom_origin_city: string;
  custom_destination_city: string;
  custom_stops_json: string;
  status: string;
  created_at: string;
  updated_at: string;
  original_fare: number;
  is_demo?: number;
  seed_source?: string;
}

export interface SeatLockDoc {
  id: number;
  trip_id: number;
  seat_number: string;
  user_id: number | null;
  session_id: string;
  expires_at: string;
}

export interface BookingDoc {
  id: number;
  booking_code: string;
  trip_id: number;
  user_id: number | null;
  channel: string;
  passenger_name: string;
  passenger_phone: string;
  passenger_email: string;
  passenger_age: number | null;
  passenger_gender: string;
  seat_numbers_json: string;
  seat_numbers: string[];
  boarding_point: string;
  dropping_point: string;
  total_fare: number;
  payment_method: string;
  payment_status: string;
  booking_status: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  razorpay_signature: string | null;
  trip_snapshot_json: string;
  cancellation_reason: string | null;
  refund_amount: number;
  created_at: string;
  updated_at: string;
  coupon_code: string;
  discount_amount: number;
  utr_reference: string;
  payment_screenshot_url: string;
  qr_verification_status: string;
  payment_hold_expires_at?: string | null;
  idempotency_key?: string | null;
  cancellation_ref?: string | null;
  refund_status?: string | null;
}

export interface PaymentDoc {
  id: number;
  booking_id: number;
  amount: number;
  currency: string;
  method: string;
  gateway_ref: string;
  status: string;
  verified_on_server: number;
  notes: string;
  created_at: string;
  refund_id?: string | null;
  refund_status?: string;
}

export interface LanguageDoc {
  code: string;
  name: string;
  native_name: string;
  is_active: number;
  is_default: number;
  translations_json: string;
}

export interface NotificationDoc {
  id: number;
  user_id: number | null;
  booking_id: number | null;
  channel: string;
  recipient: string;
  title: string;
  message: string;
  status: string;
  created_at: string;
}

export interface SupportTicketDoc {
  id: number;
  user_id: number | null;
  name: string;
  phone: string;
  email: string;
  channel: string;
  subject: string;
  message: string;
  status: string;
  admin_notes: string;
  created_at: string;
}

export interface AuditLogDoc {
  id: number;
  actor_id: number | null;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details_json: string;
  created_at: string;
}

export interface PaymentOrderDoc {
  id: number;
  order_id: string;
  user_id: number;
  trip_id: number;
  seat_numbers_json: string;
  amount: number;
  currency: string;
  status: string;
  razorpay_payment_id: string | null;
  created_at: string;
  updated_at: string;
  coupon_code: string;
  discount_amount: number;
}

export interface WebhookEventDoc {
  id: number;
  provider: string;
  event_id: string;
  event_type: string;
  payload_json: string;
  processed_at: string;
}

export interface CouponDoc {
  code: string;
  description: string;
  discount_type: string;
  discount_value: number;
  max_discount: number;
  min_fare: number;
  is_active: number;
  expires_at: string;
  start_date: string;
  usage_limit: number;
  used_count: number;
  route_id: number | null;
  bus_id: number | null;
}

export interface BusReviewDoc {
  id: number;
  bus_id: number;
  user_id: number | null;
  booking_id: number | null;
  reviewer_name: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface QrPaymentDoc {
  id: number;
  booking_id: number;
  booking_code: string;
  user_id: number | null;
  passenger_name: string;
  passenger_phone: string;
  amount: number;
  utr_reference: string;
  screenshot_url: string;
  status: string;
  admin_notes: string;
  reviewed_by: string;
  submitted_at: string;
  reviewed_at: string;
  expires_at?: string;
}

export interface LoginHistoryDoc {
  id: number;
  user_id: number | null;
  identifier: string;
  role: string;
  status: string;
  ip_address: string;
  user_agent: string;
  created_at: string;
}

export interface LegalDocumentDoc {
  slug: string;
  title: string;
  category: string;
  summary: string;
  content: string;
  effective_date: string;
  last_updated: string;
  version_number: number;
  status: string;
  seo_title: string;
  seo_description: string;
  updated_by_name: string;
  updated_by_role: string;
  updated_at: string;
}

export interface LegalDocumentVersionDoc {
  id: number;
  slug: string;
  version_number: number;
  title: string;
  summary: string;
  content: string;
  effective_date: string;
  status: string;
  seo_title: string;
  seo_description: string;
  change_note: string;
  edited_by_name: string;
  edited_by_role: string;
  created_at: string;
}

export interface PolicyAcceptanceDoc {
  id: number;
  user_id: number | null;
  booking_id: number | null;
  passenger_phone: string;
  context: string;
  accepted_policies_json: string;
  policy_versions_json: string;
  ip_address: string;
  user_agent: string;
  accepted_at: string;
}

export interface UserSessionDoc {
  session_id: string;
  user_id: number;
  role: string;
  portal: string;
  ip_address: string;
  user_agent: string;
  created_at: string;
  expires_at: string;
  revoked_at: string;
}

export interface LoginAttemptDoc {
  attempt_key: string;
  identifier: string;
  portal: string;
  ip_address: string;
  fail_count: number;
  last_failed_at: string;
  locked_until: string;
}

export interface SecurityEventDoc {
  id: number;
  event_type: string;
  severity: string;
  user_id: number | null;
  identifier: string;
  role: string;
  status: string;
  ip_address: string;
  user_agent: string;
  description: string;
  created_at: string;
}

export interface CounterDoc {
  _id: NumericIdCollectionName;
  seq: number;
}

export type NumericIdCollectionName =
  | 'users'
  | 'otp_codes'
  | 'locations'
  | 'buses'
  | 'routes'
  | 'trips'
  | 'seat_locks'
  | 'bookings'
  | 'payments'
  | 'notifications'
  | 'support_tickets'
  | 'audit_logs'
  | 'payment_orders'
  | 'webhook_events'
  | 'bus_reviews'
  | 'qr_payments'
  | 'login_history'
  | 'legal_document_versions'
  | 'policy_acceptances'
  | 'security_events';

export type AppCollectionName =
  | NumericIdCollectionName
  | 'settings'
  | 'languages'
  | 'coupons'
  | 'legal_documents'
  | 'user_sessions'
  | 'login_attempts';

export interface CollectionTypeMap {
  settings: SettingDoc;
  users: UserDoc;
  otp_codes: OtpCodeDoc;
  locations: LocationDoc;
  buses: BusDoc;
  routes: RouteDoc;
  trips: TripDoc;
  seat_locks: SeatLockDoc;
  bookings: BookingDoc;
  payments: PaymentDoc;
  languages: LanguageDoc;
  notifications: NotificationDoc;
  support_tickets: SupportTicketDoc;
  audit_logs: AuditLogDoc;
  payment_orders: PaymentOrderDoc;
  webhook_events: WebhookEventDoc;
  coupons: CouponDoc;
  bus_reviews: BusReviewDoc;
  qr_payments: QrPaymentDoc;
  login_history: LoginHistoryDoc;
  legal_documents: LegalDocumentDoc;
  legal_document_versions: LegalDocumentVersionDoc;
  policy_acceptances: PolicyAcceptanceDoc;
  user_sessions: UserSessionDoc;
  login_attempts: LoginAttemptDoc;
  security_events: SecurityEventDoc;
  counters: CounterDoc;
}

// =============================================================================
// Singleton MongoDB Client & Connection Lifecycle
// =============================================================================

let singletonClient: MongoClient | null = null;
let singletonDb: Db | null = null;
let pendingConnect: Promise<Db> | null = null;

function isSrvDnsError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /querySrv\s+(ECONNREFUSED|ETIMEOUT|EREFUSED|ESERVFAIL)/i.test(msg);
}

export function supportsMongoTransactions(hello: Document): boolean {
  const hasLogicalSessions = typeof hello.logicalSessionTimeoutMinutes === 'number';
  const supportsTransactions =
    (typeof hello.setName === 'string' && hello.setName.length > 0) || hello.msg === 'isdbgrid';
  return hasLogicalSessions && supportsTransactions;
}

function applyMongoDnsFallbackIfNeeded(force = false): boolean {
  const current = dns.getServers();
  const loopbackOnly =
    current.length === 0 || current.every((ip) => ip === '127.0.0.1' || ip === '::1');
  if (!force && !loopbackOnly) return false;
  const configured = String(process.env.MONGODB_DNS_SERVERS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const fallback = configured.length > 0 ? configured : ['8.8.8.8', '1.1.1.1'];
  const alreadySet =
    current.length === fallback.length && fallback.every((ip, idx) => current[idx] === ip);
  if (alreadySet) return false;
  dns.setServers(fallback);
  return true;
}

function createMongoClient(uri: string): MongoClient {
  return new MongoClient(uri, {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 15000,
    connectTimeoutMS: 15000,
    socketTimeoutMS: 30000,
  });
}

export async function connectMongo(): Promise<Db> {
  if (singletonDb) return singletonDb;
  if (pendingConnect) return pendingConnect;

  pendingConnect = (async () => {
    const uri = getValidatedMongoUri();
    const dbName = extractDbNameFromUri(uri);
    const isSrvUri = /^mongodb\+srv:\/\//i.test(uri);

    if (isSrvUri) {
      applyMongoDnsFallbackIfNeeded(false);
    }

    let client = createMongoClient(uri);

    try {
      await client.connect();
      await client.db(dbName).command({ ping: 1 });
      singletonClient = client;
      singletonDb = client.db(dbName);
      return singletonDb;
    } catch (err) {
      await client.close().catch(() => undefined);
      if (isSrvUri && isSrvDnsError(err) && applyMongoDnsFallbackIfNeeded(true)) {
        client = createMongoClient(uri);
        try {
          await client.connect();
          await client.db(dbName).command({ ping: 1 });
          singletonClient = client;
          singletonDb = client.db(dbName);
          return singletonDb;
        } catch (retryErr) {
          await client.close().catch(() => undefined);
          throw new Error(`MongoDB connection failed: ${sanitizeMongoError(retryErr)}`);
        }
      }
      throw new Error(`MongoDB connection failed: ${sanitizeMongoError(err)}`);
    } finally {
      pendingConnect = null;
    }
  })();

  return pendingConnect;
}

export function getMongoClient(): MongoClient {
  if (!singletonClient) {
    throw new Error('MongoDB client is not initialized. Call connectMongo() first.');
  }
  return singletonClient;
}

export async function runInMongoTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = getMongoClient().startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(
      async () => {
        result = await fn(session);
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }
    );
    return result as T;
  } finally {
    await session.endSession();
  }
}

export function getMongoDb(): Db {
  if (!singletonDb) {
    throw new Error('MongoDB database is not initialized. Call connectMongo() first.');
  }
  return singletonDb;
}

export async function pingMongo(): Promise<{ ok: boolean; dbName: string; latencyMs: number }> {
  const started = Date.now();
  const db = await connectMongo();
  await db.command({ ping: 1 });
  return {
    ok: true,
    dbName: db.databaseName,
    latencyMs: Date.now() - started,
  };
}

export async function closeMongo(): Promise<void> {
  if (singletonClient) {
    const client = singletonClient;
    singletonClient = null;
    singletonDb = null;
    await client.close();
  }
}

// =============================================================================
// Typed Collection Accessors
// =============================================================================

export function getCollection<K extends keyof CollectionTypeMap>(
  name: K
): Collection<CollectionTypeMap[K]> {
  return getMongoDb().collection<CollectionTypeMap[K]>(name);
}

export const collections = {
  settings: () => getCollection('settings'),
  users: () => getCollection('users'),
  otp_codes: () => getCollection('otp_codes'),
  locations: () => getCollection('locations'),
  buses: () => getCollection('buses'),
  routes: () => getCollection('routes'),
  trips: () => getCollection('trips'),
  seat_locks: () => getCollection('seat_locks'),
  bookings: () => getCollection('bookings'),
  payments: () => getCollection('payments'),
  languages: () => getCollection('languages'),
  notifications: () => getCollection('notifications'),
  support_tickets: () => getCollection('support_tickets'),
  audit_logs: () => getCollection('audit_logs'),
  payment_orders: () => getCollection('payment_orders'),
  webhook_events: () => getCollection('webhook_events'),
  coupons: () => getCollection('coupons'),
  bus_reviews: () => getCollection('bus_reviews'),
  qr_payments: () => getCollection('qr_payments'),
  login_history: () => getCollection('login_history'),
  legal_documents: () => getCollection('legal_documents'),
  legal_document_versions: () => getCollection('legal_document_versions'),
  policy_acceptances: () => getCollection('policy_acceptances'),
  user_sessions: () => getCollection('user_sessions'),
  login_attempts: () => getCollection('login_attempts'),
  security_events: () => getCollection('security_events'),
  counters: () => getCollection('counters'),
} as const;

// =============================================================================
// Atomic Numeric ID Counters
// =============================================================================

export async function getNextSequenceId(
  collectionName: NumericIdCollectionName,
  session?: ClientSession
): Promise<number> {
  const result = await collections.counters().findOneAndUpdate(
    { _id: collectionName },
    { $inc: { seq: 1 } },
    {
      upsert: true,
      returnDocument: 'after',
      ...(session ? { session } : {}),
    }
  );
  if (!result || typeof result.seq !== 'number') {
    throw new Error(`Failed to allocate next numeric ID for ${collectionName}`);
  }
  return result.seq;
}

export async function syncSequenceCounter(
  collectionName: NumericIdCollectionName,
  minSeq: number,
  session?: ClientSession
): Promise<number> {
  const safeMin = Math.max(0, Math.floor(Number(minSeq) || 0));
  const result = await collections.counters().findOneAndUpdate(
    { _id: collectionName },
    { $max: { seq: safeMin } },
    {
      upsert: true,
      returnDocument: 'after',
      ...(session ? { session } : {}),
    }
  );
  return result?.seq ?? safeMin;
}

// =============================================================================
// Index definitions for application uniqueness and query constraints.
// =============================================================================

export interface MongoIndexSpec {
  collection: AppCollectionName;
  key: IndexSpecification;
  options: CreateIndexesOptions;
}

export const MONGO_INDEX_SPECS: MongoIndexSpec[] = [
  // settings (PK: key)
  {
    collection: 'settings',
    key: { key: 1 },
    options: { name: 'pk_settings_key', unique: true },
  },

  // users (PK: id, UNIQUE: phone)
  {
    collection: 'users',
    key: { id: 1 },
    options: { name: 'pk_users_id', unique: true },
  },
  {
    collection: 'users',
    key: { phone: 1 },
    options: { name: 'uq_users_phone', unique: true },
  },
  {
    collection: 'users',
    key: { email: 1 },
    options: {
      name: 'uq_users_email',
      unique: true,
      partialFilterExpression: { email: { $gt: '' } },
      collation: { locale: 'en', strength: 2 },
    },
  },

  // otp_codes (PK: id)
  {
    collection: 'otp_codes',
    key: { id: 1 },
    options: { name: 'pk_otp_codes_id', unique: true },
  },
  {
    collection: 'otp_codes',
    key: { phone: 1, id: -1 },
    options: { name: 'ix_otp_codes_phone_id' },
  },

  // locations (PK: id)
  {
    collection: 'locations',
    key: { id: 1 },
    options: { name: 'pk_locations_id', unique: true },
  },

  // buses (PK: id, UNIQUE: registration_number)
  {
    collection: 'buses',
    key: { id: 1 },
    options: { name: 'pk_buses_id', unique: true },
  },
  {
    collection: 'buses',
    key: { registration_number: 1 },
    options: { name: 'uq_buses_registration_number', unique: true },
  },

  // routes (PK: id, UNIQUE: code)
  {
    collection: 'routes',
    key: { id: 1 },
    options: { name: 'pk_routes_id', unique: true },
  },
  {
    collection: 'routes',
    key: { code: 1 },
    options: { name: 'uq_routes_code', unique: true },
  },

  // trips (PK: id, INDEX: journey_date)
  {
    collection: 'trips',
    key: { id: 1 },
    options: { name: 'pk_trips_id', unique: true },
  },
  {
    collection: 'trips',
    key: { journey_date: 1 },
    options: { name: 'idx_trips_date' },
  },

  // seat_locks (PK: id, UNIQUE: (trip_id, seat_number), INDEX: (trip_id, expires_at))
  {
    collection: 'seat_locks',
    key: { id: 1 },
    options: { name: 'pk_seat_locks_id', unique: true },
  },
  {
    collection: 'seat_locks',
    key: { trip_id: 1, seat_number: 1 },
    options: { name: 'uq_seat_locks_trip_seat', unique: true },
  },
  {
    collection: 'seat_locks',
    key: { trip_id: 1, expires_at: 1 },
    options: { name: 'idx_locks_trip_exp' },
  },

  // bookings (PK: id, UNIQUE: booking_code, INDEXES: trip_id, user_id, partial unique rzp_payment_id & utr_reference)
  {
    collection: 'bookings',
    key: { id: 1 },
    options: { name: 'pk_bookings_id', unique: true },
  },
  {
    collection: 'bookings',
    key: { booking_code: 1 },
    options: { name: 'uq_bookings_booking_code', unique: true },
  },
  {
    collection: 'bookings',
    key: { trip_id: 1 },
    options: { name: 'idx_bookings_trip' },
  },
  {
    collection: 'bookings',
    key: { trip_id: 1, seat_numbers: 1 },
    options: {
      name: 'uq_bookings_trip_seat_active',
      unique: true,
      partialFilterExpression: {
        booking_status: { $in: ['pending', 'payment_pending', 'confirmed'] },
      },
    },
  },
  {
    collection: 'bookings',
    key: { user_id: 1 },
    options: { name: 'idx_bookings_user' },
  },
  {
    collection: 'bookings',
    key: { razorpay_payment_id: 1 },
    options: {
      name: 'idx_bookings_rzp_payment',
      unique: true,
      partialFilterExpression: { razorpay_payment_id: { $type: 'string' } },
    },
  },
  {
    collection: 'bookings',
    key: { utr_reference: 1 },
    options: {
      name: 'idx_bookings_utr_unique',
      unique: true,
      collation: { locale: 'en', strength: 2 },
      partialFilterExpression: { utr_reference: { $gt: '' } },
    },
  },
  {
    collection: 'bookings',
    key: { payment_method: 1, booking_status: 1, payment_hold_expires_at: 1 },
    options: { name: 'idx_bookings_qr_hold_expiry' },
  },

  // payments (PK: id)
  {
    collection: 'payments',
    key: { id: 1 },
    options: { name: 'pk_payments_id', unique: true },
  },

  // languages (PK: code)
  {
    collection: 'languages',
    key: { code: 1 },
    options: { name: 'pk_languages_code', unique: true },
  },

  // notifications (PK: id)
  {
    collection: 'notifications',
    key: { id: 1 },
    options: { name: 'pk_notifications_id', unique: true },
  },

  // support_tickets (PK: id)
  {
    collection: 'support_tickets',
    key: { id: 1 },
    options: { name: 'pk_support_tickets_id', unique: true },
  },

  // audit_logs (PK: id)
  {
    collection: 'audit_logs',
    key: { id: 1 },
    options: { name: 'pk_audit_logs_id', unique: true },
  },

  // payment_orders (PK: id, UNIQUE: order_id)
  {
    collection: 'payment_orders',
    key: { id: 1 },
    options: { name: 'pk_payment_orders_id', unique: true },
  },
  {
    collection: 'payment_orders',
    key: { order_id: 1 },
    options: { name: 'uq_payment_orders_order_id', unique: true },
  },

  // webhook_events (PK: id, UNIQUE: event_id)
  {
    collection: 'webhook_events',
    key: { id: 1 },
    options: { name: 'pk_webhook_events_id', unique: true },
  },
  {
    collection: 'webhook_events',
    key: { event_id: 1 },
    options: { name: 'uq_webhook_events_event_id', unique: true },
  },

  // coupons (PK: code)
  {
    collection: 'coupons',
    key: { code: 1 },
    options: { name: 'pk_coupons_code', unique: true },
  },

  // bus_reviews (PK: id, INDEX: bus_id)
  {
    collection: 'bus_reviews',
    key: { id: 1 },
    options: { name: 'pk_bus_reviews_id', unique: true },
  },
  {
    collection: 'bus_reviews',
    key: { bus_id: 1 },
    options: { name: 'idx_reviews_bus' },
  },

  // qr_payments (PK: id, INDEX: booking_id, PARTIAL UNIQUE: utr_reference where status != 'rejected')
  {
    collection: 'qr_payments',
    key: { id: 1 },
    options: { name: 'pk_qr_payments_id', unique: true },
  },
  {
    collection: 'qr_payments',
    key: { booking_id: 1 },
    options: { name: 'idx_qr_payments_booking' },
  },
  {
    collection: 'qr_payments',
    key: { utr_reference: 1 },
    options: {
      name: 'idx_qr_payments_utr_unique',
      unique: true,
      collation: { locale: 'en', strength: 2 },
      partialFilterExpression: {
        status: { $in: ['pending_review', 'approved', 'more_info_requested'] },
      },
    },
  },

  // login_history (PK: id, INDEX: created_at)
  {
    collection: 'login_history',
    key: { id: 1 },
    options: { name: 'pk_login_history_id', unique: true },
  },
  {
    collection: 'login_history',
    key: { created_at: 1 },
    options: { name: 'idx_login_history_created' },
  },

  // legal_documents (PK: slug)
  {
    collection: 'legal_documents',
    key: { slug: 1 },
    options: { name: 'pk_legal_documents_slug', unique: true },
  },

  // legal_document_versions (PK: id, INDEX: (slug, version_number DESC))
  {
    collection: 'legal_document_versions',
    key: { id: 1 },
    options: { name: 'pk_legal_document_versions_id', unique: true },
  },
  {
    collection: 'legal_document_versions',
    key: { slug: 1, version_number: -1 },
    options: { name: 'idx_legal_versions_slug' },
  },

  // policy_acceptances (PK: id, INDEX: (booking_id, accepted_at DESC))
  {
    collection: 'policy_acceptances',
    key: { id: 1 },
    options: { name: 'pk_policy_acceptances_id', unique: true },
  },
  {
    collection: 'policy_acceptances',
    key: { booking_id: 1, accepted_at: -1 },
    options: { name: 'idx_policy_acceptances_booking' },
  },

  // user_sessions (PK: session_id, INDEX: (user_id, revoked_at, expires_at))
  {
    collection: 'user_sessions',
    key: { session_id: 1 },
    options: { name: 'pk_user_sessions_session_id', unique: true },
  },
  {
    collection: 'user_sessions',
    key: { user_id: 1, revoked_at: 1, expires_at: 1 },
    options: { name: 'idx_user_sessions_user' },
  },

  // login_attempts (PK: attempt_key)
  {
    collection: 'login_attempts',
    key: { attempt_key: 1 },
    options: { name: 'pk_login_attempts_attempt_key', unique: true },
  },

  // security_events (PK: id, INDEX: (created_at DESC, severity))
  {
    collection: 'security_events',
    key: { id: 1 },
    options: { name: 'pk_security_events_id', unique: true },
  },
  {
    collection: 'security_events',
    key: { created_at: -1, severity: 1 },
    options: { name: 'idx_security_events_created' },
  },
];

export async function initMongoIndexes(): Promise<{
  totalSpecs: number;
  collectionsEnsured: number;
  indexesByCollection: Record<string, string[]>;
}> {
  const db = await connectMongo();
  const grouped = new Map<AppCollectionName, MongoIndexSpec[]>();

  for (const spec of MONGO_INDEX_SPECS) {
    const list = grouped.get(spec.collection) || [];
    list.push(spec);
    grouped.set(spec.collection, list);
  }

  // Ensure counters collection exists as well
  const existingNames = new Set((await db.listCollections().toArray()).map((c) => c.name));
  if (!existingNames.has('counters')) {
    await db.createCollection('counters').catch(() => undefined);
  }

  const indexesByCollection: Record<string, string[]> = {};
  for (const [collectionName, specs] of grouped.entries()) {
    const col: Collection<Document> = db.collection(collectionName);
    const createdNames: string[] = [];
    for (const spec of specs) {
      const idxName = await col.createIndex(spec.key, spec.options);
      createdNames.push(idxName);
    }
    indexesByCollection[collectionName] = createdNames;
  }

  return {
    totalSpecs: MONGO_INDEX_SPECS.length,
    collectionsEnsured: grouped.size,
    indexesByCollection,
  };
}

export async function listMongoIndexes(): Promise<Record<string, Array<{ name: string; unique: boolean; key: Record<string, unknown> }>>> {
  const db = await connectMongo();
  const out: Record<string, Array<{ name: string; unique: boolean; key: Record<string, unknown> }>> = {};
  const names = new Set(MONGO_INDEX_SPECS.map((s) => s.collection));
  for (const name of names) {
    const col = db.collection(name);
    const exists = (await db.listCollections({ name }).toArray()).length > 0;
    if (!exists) {
      out[name] = [];
      continue;
    }
    const rawIndexes = await col.listIndexes().toArray();
    out[name] = rawIndexes.map((idx) => ({
      name: String(idx.name || ''),
      unique: Boolean(idx.unique),
      key: (idx.key || {}) as Record<string, unknown>,
    }));
  }
  return out;
}
