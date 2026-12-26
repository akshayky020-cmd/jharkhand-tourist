import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import type { Request, Response, NextFunction } from 'express';
import { collections, getNextSequenceId } from '../Database/mongo.ts';
import type { UserProfile, UserRole } from '../Types/domain.ts';

function resolveAuthSecret(): string {
  const envSecret = process.env.AUTH_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  const secretFile = path.join(process.cwd(), 'data', '.session_secret');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const AUTH_SECRET = resolveAuthSecret();

export const CUSTOMER_SESSION_TTL_MS = 7 * 24 * 3600 * 1000;
export const ADMIN_SESSION_TTL_MS = 12 * 3600 * 1000;

export type AuthPortal = 'customer' | 'admin';

export interface TokenPayload {
  userId: number;
  role: UserRole;
  sid: string;
  portal: AuthPortal;
  exp: number;
}

const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'admin123',
  'admin@1234',
  'welcome123',
  'letmein123',
  'jharkhand123',
]);

export function validateStrongPassword(password: string): { valid: boolean; error?: string } {
  const p = String(password || '');
  if (p.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (p.length > 128) {
    return { valid: false, error: 'Password must not exceed 128 characters.' };
  }
  if (!/[A-Z]/.test(p) || !/[a-z]/.test(p) || !/\d/.test(p)) {
    return {
      valid: false,
      error: 'Password must include at least 1 uppercase letter, 1 lowercase letter, and 1 number.',
    };
  }
  if (COMMON_WEAK_PASSWORDS.has(p.toLowerCase())) {
    return { valid: false, error: 'Please choose a stronger, less common password.' };
  }
  return { valid: true };
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 12);
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (/^\$2[aby]\$\d\d\$/.test(stored)) {
    try {
      return await bcrypt.compare(password, stored);
    } catch {
      return false;
    }
  }

  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, original] = parts;
  const candidate = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(original, 'hex');
  if (candidate.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(candidate, originalBuf);
}

export function isLegacyPasswordHash(stored: string): boolean {
  return !/^\$2[aby]\$\d\d\$/.test(stored);
}

export function signToken(payload: TokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expected = crypto.createHmac('sha256', AUTH_SECRET).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<TokenPayload>;
    if (!decoded.userId || !decoded.sid || !decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    const portal: AuthPortal = decoded.portal === 'admin' ? 'admin' : 'customer';
    return {
      userId: Number(decoded.userId),
      role: (decoded.role || 'customer') as UserRole,
      sid: String(decoded.sid),
      portal,
      exp: Number(decoded.exp),
    };
  } catch {
    return null;
  }
}

export interface AuthedRequest extends Request {
  authUser?: UserProfile;
  authSessionId?: string;
  authPortal?: AuthPortal;
}

export const STAFF_ROLES: UserRole[] = [
  'super_admin',
  'admin',
  'manager',
  'booking_manager',
  'payment_manager',
  'operator',
  'support_staff',
];

/** Roles allowed to sign in to the operations/admin portal. */
export const OPERATIONS_PORTAL_ROLES: UserRole[] = [...STAFF_ROLES, 'bus_owner', 'driver'];

/** Roles that admins may assign to user accounts. */
export const ASSIGNABLE_USER_ROLES: UserRole[] = [...OPERATIONS_PORTAL_ROLES, 'customer'];

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  super_admin: ['all'],
  admin: ['bookings', 'fleet', 'routes', 'passengers', 'payments', 'qr', 'coupons', 'cms', 'seo', 'reports', 'staff', 'settings', 'security'],
  manager: ['bookings', 'fleet', 'routes', 'passengers', 'coupons', 'cms', 'seo', 'reports', 'support', 'notifications'],
  booking_manager: ['bookings', 'seats', 'cancellations', 'passengers', 'support', 'notifications'],
  payment_manager: ['bookings', 'payments', 'payment_gateways', 'qr', 'refunds', 'reports'],
  operator: ['bookings', 'seats', 'routes', 'trips', 'support'],
  support_staff: ['bookings', 'cancellations', 'reviews', 'support', 'notifications'],
  bus_owner: [],
  driver: [],
  customer: [],
};

export function getClientIp(req: Request): string {
  const raw = req.ip || req.socket.remoteAddress || 'unknown';
  return String(raw).replace(/^::ffff:/, '').slice(0, 80);
}

export function logSecurityEvent(
  req: Request | null,
  params: {
    eventType: string;
    severity?: 'info' | 'warning' | 'critical';
    userId?: number | null;
    identifier?: string;
    role?: string;
    status?: string;
    description: string;
  }
): void {
  void (async () => {
    try {
    const ip = req ? getClientIp(req) : '';
    const ua = req ? String(req.headers['user-agent'] || '').slice(0, 220) : '';
      await collections.security_events().insertOne({
        id: await getNextSequenceId('security_events'),
        event_type: params.eventType,
        severity: params.severity || 'info',
        user_id: params.userId ?? null,
        identifier: String(params.identifier || '').slice(0, 120),
        role: String(params.role || '').slice(0, 40),
        status: String(params.status || '').slice(0, 30),
        ip_address: ip,
        user_agent: ua,
        description: params.description.slice(0, 500),
        created_at: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Security event log error:', err);
    }
  })();
}

export async function getUserById(userId: number): Promise<UserProfile | null> {
  const row = await collections.users().findOne({ id: userId, auth_provider: { $ne: 'deleted' } });
  if (!row) return null;
  const role = String(row.role || 'customer') as UserRole;
  let customPerms: string[] = [];
  try {
    customPerms = JSON.parse(String(row.permissions_json || '[]')) as string[];
  } catch {
    customPerms = [];
  }
  const permissions = customPerms.length > 0 ? customPerms : DEFAULT_ROLE_PERMISSIONS[role] || [];
  return {
    id: Number(row.id),
    name: String(row.name || ''),
    phone: String(row.phone || ''),
    email: String(row.email || ''),
    authProvider: String(row.auth_provider || 'otp') as UserProfile['authProvider'],
    role,
    permissions,
    preferredLang: String(row.preferred_lang || 'en'),
    isActive: Number(row.is_active) === 1,
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : '',
    createdAt: String(row.created_at),
  };
}

export const SESSION_COOKIE_NAME = 'jt_session';

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function setSessionCookie(
  res: Response,
  req: Request,
  token: string,
  ttlMs = CUSTOMER_SESSION_TTL_MS
): void {
  const maxAge = Math.max(60, Math.floor(ttlMs / 1000));
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const isSecure = req.secure || forwardedProto === 'https';
  const cookiePolicy = isSecure ? '; Secure; SameSite=None; Partitioned' : '; SameSite=Lax';
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly${cookiePolicy}; Max-Age=${maxAge}`
  );
}

export function clearSessionCookie(res: Response, req: Request): void {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const isSecure = req.secure || forwardedProto === 'https';
  const cookiePolicy = isSecure ? '; Secure; SameSite=None; Partitioned' : '; SameSite=Lax';
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly${cookiePolicy}; Max-Age=0`
  );
}

export async function revokeSessionById(sid: string | undefined): Promise<void> {
  if (!sid) return;
  try {
    await collections.user_sessions().updateOne(
      { session_id: sid, revoked_at: '' },
      { $set: { revoked_at: new Date().toISOString() } }
    );
  } catch (err) {
    console.error('Session revoke error:', err);
  }
}

export async function revokeAllUserSessions(userId: number, exceptSid?: string): Promise<void> {
  try {
    const now = new Date().toISOString();
    if (exceptSid) {
      await collections.user_sessions().updateMany(
        { user_id: userId, session_id: { $ne: exceptSid }, revoked_at: '' },
        { $set: { revoked_at: now } }
      );
    } else {
      await collections.user_sessions().updateMany(
        { user_id: userId, revoked_at: '' },
        { $set: { revoked_at: now } }
      );
    }
  } catch (err) {
    console.error('Revoke all user sessions error:', err);
  }
}

export async function createSessionForUser(
  req: Request,
  res: Response,
  user: UserProfile,
  portal: AuthPortal
): Promise<string> {
  const ttlMs = portal === 'admin' ? ADMIN_SESSION_TTL_MS : CUSTOMER_SESSION_TTL_MS;
  const sid = crypto.randomBytes(24).toString('hex');
  const now = new Date().toISOString();
  const expiresAtMs = Date.now() + ttlMs;
  const expiresAtIso = new Date(expiresAtMs).toISOString();
  const ip = getClientIp(req);
  const ua = String(req.headers['user-agent'] || '').slice(0, 220);

  if (portal === 'admin') {
    const prevAdminIp = await collections.login_history()
      .find({ user_id: user.id, status: 'success' })
      .sort({ id: -1 })
      .limit(10)
      .toArray();
    const knownIps = new Set(prevAdminIp.map((r) => String(r.ip_address || '').replace(/^::ffff:/, '')));
    if (knownIps.size > 0 && ip && !knownIps.has(ip)) {
      logSecurityEvent(req, {
        eventType: 'UNUSUAL_ADMIN_LOGIN',
        severity: 'warning',
        userId: user.id,
        identifier: user.email || user.phone,
        role: user.role,
        status: 'alert',
        description: `Admin sign-in from a new IP address (${ip}).`,
      });
    }
  }

  await collections.user_sessions().insertOne({
    session_id: sid,
    user_id: user.id,
    role: user.role,
    portal,
    ip_address: ip,
    user_agent: ua,
    created_at: now,
    expires_at: expiresAtIso,
    revoked_at: '',
  });

  // Periodically prune expired/revoked sessions older than 30 days
  try {
    const cutoff = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
    await collections.user_sessions().deleteMany({ expires_at: { $lt: cutoff } });
  } catch {
    // ignore cleanup error
  }

  const token = signToken({ userId: user.id, role: user.role, sid, portal, exp: expiresAtMs });
  setSessionCookie(res, req, token, ttlMs);
  return token;
}

function isSameOriginOrXhr(req: Request): boolean {
  const xhr = String(req.headers['x-requested-with'] || '').toLowerCase();
  if (xhr === 'xmlhttprequest') return true;
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

export function extractRequestToken(req: Request): { token: string; fromCookie: boolean } {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return { token: header.slice(7).trim(), fromCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], fromCookie: true };
  }
  return { token: '', fromCookie: false };
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  void (async () => {
    const { token, fromCookie } = extractRequestToken(req);
    if (token) {
      const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
      if (fromCookie && isMutation && !isSameOriginOrXhr(req)) {
        next();
        return;
      }
      const parsed = verifyToken(token);
      if (parsed) {
        const sessionRow = await collections.user_sessions().findOne({ session_id: parsed.sid });
        const nowIso = new Date().toISOString();
        if (
          sessionRow &&
          Number(sessionRow.user_id) === parsed.userId &&
          !sessionRow.revoked_at &&
          sessionRow.expires_at > nowIso
        ) {
          const user = await getUserById(parsed.userId);
          if (user && user.isActive) {
            req.authUser = user;
            req.authSessionId = parsed.sid;
            req.authPortal = sessionRow.portal === 'admin' ? 'admin' : 'customer';
          }
        }
      }
    }
    next();
  })().catch((err) => {
    console.error('Authentication middleware error:', err);
    next();
  });
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  optionalAuth(req, res, () => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
      return;
    }
    next();
  });
}

export function requireAdmin(roles: UserRole[] = STAFF_ROLES) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    optionalAuth(req, res, () => {
      if (!req.authUser) {
        logSecurityEvent(req, {
          eventType: 'UNAUTHORIZED_ADMIN_ACCESS',
          severity: 'warning',
          status: 'blocked',
          description: `Unauthenticated request blocked on ${req.method} ${req.originalUrl}`,
        });
        res.status(401).json({ error: 'Admin sign in required.' });
        return;
      }
      if (req.authPortal !== 'admin' || !STAFF_ROLES.includes(req.authUser.role) || !roles.includes(req.authUser.role)) {
        logSecurityEvent(req, {
          eventType: 'UNAUTHORIZED_ADMIN_ACCESS',
          severity: 'critical',
          userId: req.authUser.id,
          identifier: req.authUser.email || req.authUser.phone,
          role: req.authUser.role,
          status: 'denied',
          description: `Unauthorized admin access attempt (${req.authPortal || 'unknown'} portal, role=${req.authUser.role}) on ${req.method} ${req.originalUrl}`,
        });
        res.status(403).json({ error: 'Insufficient permissions for this action.' });
        return;
      }
      next();
    });
  };
}

export function requireAdminPermission(
  requiredPerms: string | string[],
  allowedRoles: UserRole[] = STAFF_ROLES
) {
  const permList = Array.isArray(requiredPerms) ? requiredPerms : [requiredPerms];
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    optionalAuth(req, res, () => {
      if (!req.authUser) {
        logSecurityEvent(req, {
          eventType: 'UNAUTHORIZED_ADMIN_ACCESS',
          severity: 'warning',
          status: 'blocked',
          description: `Unauthenticated request blocked on ${req.method} ${req.originalUrl}`,
        });
        res.status(401).json({ error: 'Admin sign in required.' });
        return;
      }
      if (
        req.authPortal !== 'admin' ||
        !STAFF_ROLES.includes(req.authUser.role) ||
        !allowedRoles.includes(req.authUser.role)
      ) {
        logSecurityEvent(req, {
          eventType: 'UNAUTHORIZED_ADMIN_ACCESS',
          severity: 'critical',
          userId: req.authUser.id,
          identifier: req.authUser.email || req.authUser.phone,
          role: req.authUser.role,
          status: 'denied',
          description: `Unauthorized module access (${req.authPortal || 'unknown'} portal, role=${req.authUser.role}) on ${req.method} ${req.originalUrl}`,
        });
        res.status(403).json({ error: 'Insufficient permissions for this action.' });
        return;
      }
      const perms = req.authUser.permissions ?? [];
      if (
        req.authUser.role === 'super_admin' ||
        req.authUser.role === 'admin' ||
        perms.includes('all') ||
        permList.some((p) => perms.includes(p))
      ) {
        next();
        return;
      }
      logSecurityEvent(req, {
        eventType: 'UNAUTHORIZED_ADMIN_ACCESS',
        severity: 'warning',
        userId: req.authUser.id,
        identifier: req.authUser.email || req.authUser.phone,
        role: req.authUser.role,
        status: 'denied',
        description: `Missing permission [${permList.join(', ')}] on ${req.method} ${req.originalUrl}`,
      });
      res.status(403).json({ error: 'Insufficient module permissions for this action.' });
    });
  };
}

function requireOperationsPortalRole(expectedRole: 'bus_owner' | 'driver', label: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    optionalAuth(req, res, () => {
      if (!req.authUser) {
        res.status(401).json({ error: `${label} sign in required.` });
        return;
      }
      if (req.authPortal !== 'admin' || req.authUser.role !== expectedRole) {
        logSecurityEvent(req, {
          eventType: 'UNAUTHORIZED_ADMIN_ACCESS',
          severity: 'critical',
          userId: req.authUser.id,
          identifier: req.authUser.email || req.authUser.phone,
          role: req.authUser.role,
          status: 'denied',
          description: `Unauthorized ${label} API access (${req.authPortal || 'unknown'} portal, role=${req.authUser.role}) on ${req.method} ${req.originalUrl}`,
        });
        res.status(403).json({ error: `Insufficient permissions for ${label} operations.` });
        return;
      }
      next();
    });
  };
}

export function requireBusOwner() {
  return requireOperationsPortalRole('bus_owner', 'Bus Owner');
}

export function requireDriver() {
  return requireOperationsPortalRole('driver', 'Bus Driver');
}

export function logAudit(
  actor: UserProfile | null | undefined,
  action: string,
  entityType: string,
  entityId: string | number,
  details: Record<string, unknown> = {}
): void {
  void (async () => {
    try {
      await collections.audit_logs().insertOne({
        id: await getNextSequenceId('audit_logs'),
        actor_id: actor?.id ?? null,
        actor_name: actor?.name ?? 'System',
        actor_role: actor?.role ?? 'system',
        action,
        entity_type: entityType,
        entity_id: String(entityId),
        details_json: JSON.stringify(details),
        created_at: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Audit log error:', err);
    }
  })();
}
