import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type express from 'express';
import { dataDir, uploadsDir, buildSeatLayout } from '../Database/db.ts';
import {
  collections,
  getMongoClient,
  getNextSequenceId,
  pingMongo,
  sanitizeMongoError,
  type BookingDoc,
  type BusDoc,
  type CouponDoc,
  type LanguageDoc,
  type LocationDoc,
  type QrPaymentDoc,
  type RouteDoc,
  type TripDoc,
  type UserDoc,
} from '../Database/mongo.ts';
import {
  hashPassword,
  isLegacyPasswordHash,
  verifyPassword,
  validateStrongPassword,
  getUserById,
  optionalAuth,
  requireAuth,
  requireAdmin,
  requireAdminPermission,
  createSessionForUser,
  clearSessionCookie,
  revokeSessionById,
  revokeAllUserSessions,
  logSecurityEvent,
  getClientIp,
  logAudit,
  STAFF_ROLES,
  OPERATIONS_PORTAL_ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  type AuthedRequest,
} from '../Authentication/auth.ts';
import { mapLocation, mapBus, mapRoute, mapBooking, computeSeatsSubtotal } from '../Database/queries.ts';
import { asyncRoute, rateLimit } from '../Middleware/security.ts';
import { MAX_SEATS_PER_BOOKING } from '../Config/constants.ts';
import {
  getSettings,
  saveSettings,
  getStoredGateways,
  getPublicGateways,
  saveStoredGateway,
  getQrSettings,
  saveQrSettings,
  getPaymentMethodsStatus,
  getWebsiteCms,
  saveWebsiteCms,
  getSeoSettings,
  saveSeoSettings,
  getActiveRazorpayRuntime,
  getIntegrationStatus,
} from '../Services/settingsService.ts';
import {
  getLegalDocuments,
  getLegalDocumentBySlug,
  getLegalDocumentMetaBySlug,
  getLegalDocumentVersions,
  getPublishedPolicyVersionsMap,
  recordPolicyAcceptance,
  getPolicyAcceptances,
  updateLegalDocument,
  restoreLegalDocumentVersion,
  hasLegalCmsAccess,
} from '../Services/legalService.ts';
import { searchMongoTrips, getMongoTripSnapshot, computeCouponDiscount } from '../Services/tripService.ts';
import {
  MAX_LOGIN_ATTEMPTS,
  findMongoUserByIdentifier,
  checkLoginLockout,
  applyProgressiveDelay,
  recordFailedLoginAttempt,
  clearLoginAttempts,
  recordLoginHistory,
  createNotification,
} from '../Services/authSecurityService.ts';
import { sanitizeMediaUrl, hasValidImageMagicBytes, createBookingCode } from '../Services/mediaService.ts';
import type {
  BookingChannel,
  BusType,
  PaymentMethod,
  RouteStop,
  SeatSpec,
  TripStatus,
  UserRole,
} from '../Types/domain.ts';

export function registerAuthRoutes(app: express.Express, isProd: boolean): void {
  // ---------------- AUTHENTICATION (OTP, GOOGLE, REGISTER, PASSWORD) ----------------
  app.post('/api/auth/otp/send', rateLimit('otp-send', 10, 10 * 60 * 1000), asyncRoute(async (req, res) => {
    const { phone } = req.body as { phone?: string };
    const cleaned = (phone || '').replace(/\D/g, '').slice(-10);
    if (cleaned.length < 10) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number' });
      return;
    }
    const latestOtp = await collections.otp_codes().findOne({ phone: cleaned }, { sort: { id: -1 } });
    if (latestOtp) {
      const elapsedMs = Date.now() - Date.parse(latestOtp.created_at);
      if (Number.isFinite(elapsedMs) && elapsedMs < 30 * 1000) {
        const waitSec = Math.max(1, Math.ceil((30 * 1000 - elapsedMs) / 1000));
        res.setHeader('Retry-After', String(waitSec));
        res.status(429).json({ error: `Please wait ${waitSec} seconds before requesting another OTP.` });
        return;
      }
    }

    const smsWebhookUrl = String(process.env.SMS_WEBHOOK_URL || '').trim();
    if (isProd && !smsWebhookUrl) {
      res.status(503).json({
        error: 'Mobile OTP is not available until an SMS provider is configured. Please use password or Google sign-in.',
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    if (smsWebhookUrl) {
      try {
        const smsRes = await fetch(smsWebhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(process.env.SMS_API_KEY ? { Authorization: `Bearer ${process.env.SMS_API_KEY}` } : {}),
          },
          body: JSON.stringify({
            phone: cleaned,
            otp: code,
            message: `${code} is your ${process.env.COMPANY_NAME || 'Jharkhand Tourist'} verification code. It expires in 10 minutes. Do not share it.`,
            senderId: process.env.SMS_SENDER_ID || '',
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!smsRes.ok) {
          console.error('OTP SMS provider rejected request with status', smsRes.status);
          res.status(502).json({ error: 'Unable to send OTP SMS right now. Please try again shortly.' });
          return;
        }
      } catch (err) {
        console.error('OTP SMS provider request failed:', err instanceof Error ? err.message : 'unknown error');
        res.status(502).json({ error: 'Unable to send OTP SMS right now. Please try again shortly.' });
        return;
      }
    }

    // Invalidate any previously unverified OTPs for this mobile number only after delivery succeeds.
    await collections.otp_codes().updateMany({ phone: cleaned, verified: 0 }, { $set: { verified: 1 } });

    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    await collections.otp_codes().insertOne({
      id: await getNextSequenceId('otp_codes'),
      phone: cleaned,
      code,
      expires_at: expiresAt,
      verified: 0,
      attempts: 0,
      created_at: now,
    });
    logSecurityEvent(req, {
      eventType: 'OTP_SENT',
      severity: 'info',
      identifier: cleaned,
      role: 'customer',
      status: 'sent',
      description: smsWebhookUrl
        ? 'Verification OTP sent through the configured SMS provider.'
        : 'Verification OTP generated in local sandbox mode.',
    });
    const exposePreview = !isProd && !smsWebhookUrl;
    res.json({
      ok: true,
      message: exposePreview ? 'OTP generated (Local SMS Sandbox Mode)' : 'OTP sent to your mobile number',
      sandboxMode: !smsWebhookUrl,
      ...(exposePreview ? { otpPreview: code } : {}),
    });
  }));

  app.post('/api/auth/otp/verify', rateLimit('otp-verify', 15, 10 * 60 * 1000), asyncRoute(async (req, res) => {
    const { phone, code, name, preferredLang } = req.body as {
      phone?: string;
      code?: string;
      name?: string;
      preferredLang?: string;
    };
    const cleaned = (phone || '').replace(/\D/g, '').slice(-10);
    if (cleaned.length < 10 || !code) {
      res.status(400).json({ error: 'Mobile number and OTP code are required' });
      return;
    }

    const row = await collections.otp_codes().findOne({ phone: cleaned, verified: 0 }, { sort: { id: -1 } });
    if (!row || String(row.expires_at) < new Date().toISOString()) {
      res.status(400).json({ error: 'Invalid or expired OTP code' });
      return;
    }
    const attempts = Number(row.attempts || 0);
    if (attempts >= 5) {
      res.status(429).json({ error: 'Too many incorrect OTP attempts. Please request a new OTP.' });
      return;
    }
    if (String(row.code) !== code.trim()) {
      await collections.otp_codes().updateOne({ id: row.id, verified: 0 }, { $inc: { attempts: 1 } });
      logSecurityEvent(req, {
        eventType: 'LOGIN_FAILED',
        severity: 'warning',
        identifier: cleaned,
        role: 'customer',
        status: 'failed',
        description: 'Incorrect mobile OTP submitted.',
      });
      res.status(400).json({ error: 'Invalid OTP code' });
      return;
    }

    const consumed = await collections.otp_codes().updateOne(
      { id: row.id, verified: 0, code: String(row.code), expires_at: { $gt: new Date().toISOString() } },
      { $set: { verified: 1 } }
    );
    if (consumed.matchedCount === 0) {
      res.status(400).json({ error: 'Invalid or expired OTP code' });
      return;
    }

    let userRow: UserDoc | null = await collections.users().findOne({ phone: cleaned, auth_provider: { $ne: 'deleted' } });
    if (!userRow) {
      const now = new Date().toISOString();
      try {
        userRow = {
          id: await getNextSequenceId('users'),
          name: (name || 'Guest Passenger').trim(),
          phone: cleaned,
          email: '',
          password_hash: '',
          auth_provider: 'otp',
          role: 'customer',
          preferred_lang: preferredLang || 'en',
          is_active: 1,
          created_at: now,
          permissions_json: '[]',
          last_login_at: '',
        };
        await collections.users().insertOne(userRow);
      } catch (err) {
        console.error('OTP account persistence error:', err);
        res.status(503).json({ error: 'Unable to create your account right now. Please try again.' });
        return;
      }
    } else if (Number(userRow.is_active) !== 1) {
      logSecurityEvent(req, {
        eventType: 'LOGIN_FAILED',
        severity: 'warning',
        userId: Number(userRow.id),
        identifier: cleaned,
        role: String(userRow.role),
        status: 'blocked',
        description: 'OTP sign-in blocked for deactivated account.',
      });
      res.status(403).json({ error: 'Account is deactivated. Contact support.' });
      return;
    }

    const user = (await getUserById(Number(userRow!.id)))!;
    await recordLoginHistory(req, { userId: user.id, identifier: cleaned, role: user.role, status: 'success' });
    logSecurityEvent(req, {
      eventType: 'LOGIN_SUCCESS',
      severity: 'info',
      userId: user.id,
      identifier: cleaned,
      role: user.role,
      status: 'success',
      description: 'Signed in via Mobile OTP verification.',
    });
    const token = await createSessionForUser(req, res, user, 'customer');
    res.json({ token, user });
  }));

  app.post('/api/auth/google', rateLimit('google-auth', 15, 15 * 60 * 1000), asyncRoute(async (req, res) => {
    const { email, name, preferredLang, idToken } = req.body as {
      email?: string;
      name?: string;
      preferredLang?: string;
      idToken?: string;
    };

    let verifiedEmail = (email || '').trim().toLowerCase();
    let verifiedName = (name || '').trim();

    // If GOOGLE_CLIENT_ID is configured in production/staging, enforce real Google ID Token verification
    if (process.env.GOOGLE_CLIENT_ID) {
      if (!idToken) {
        res.status(400).json({ error: 'Google ID token is required when Google OAuth is enabled' });
        return;
      }
      try {
        const tokenRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
        if (!tokenRes.ok) {
          res.status(401).json({ error: 'Invalid Google ID token' });
          return;
        }
        const payload = (await tokenRes.json()) as {
          aud?: string;
          email?: string;
          email_verified?: string | boolean;
          name?: string;
        };
        if (payload.aud !== process.env.GOOGLE_CLIENT_ID || !payload.email || String(payload.email_verified) !== 'true') {
          res.status(401).json({ error: 'Google token audience or email verification failed' });
          return;
        }
        verifiedEmail = payload.email.toLowerCase();
        verifiedName = payload.name || verifiedName || verifiedEmail.split('@')[0];
      } catch {
        res.status(502).json({ error: 'Unable to verify Google token' });
        return;
      }
    } else if (isProd) {
      res.status(503).json({ error: 'Google Sign-In requires GOOGLE_CLIENT_ID configuration in production' });
      return;
    }

    if (!verifiedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(verifiedEmail)) {
      res.status(400).json({ error: 'Valid Google email address is required' });
      return;
    }

    let userRow: UserDoc | null = await collections.users().findOne({
      email: verifiedEmail,
      auth_provider: { $ne: 'deleted' },
    });
    if (userRow) {
      // CRITICAL SECURITY CHECK: Never allow Google sandbox/email lookup to elevate into admin/operator roles
      if (String(userRow.role) !== 'customer') {
        logSecurityEvent(req, {
          eventType: 'UNAUTHORIZED_ADMIN_ACCESS',
          severity: 'critical',
          userId: Number(userRow.id),
          identifier: verifiedEmail,
          role: String(userRow.role),
          status: 'blocked',
          description: 'Blocked attempt to sign into staff/admin account via customer Google sign-in.',
        });
        res.status(403).json({ error: 'Staff and admin accounts must sign in via the Admin Portal with password credentials.' });
        return;
      }
      if (Number(userRow.is_active) !== 1) {
        res.status(403).json({ error: 'Account is deactivated. Contact support.' });
        return;
      }
    } else {
      const now = new Date().toISOString();
      const syntheticPhone = `G${crypto.randomInt(100000000, 999999999)}`;
      try {
        userRow = {
          id: await getNextSequenceId('users'),
          name: (verifiedName || verifiedEmail.split('@')[0]).trim(),
          phone: syntheticPhone,
          email: verifiedEmail,
          password_hash: '',
          auth_provider: 'google',
          role: 'customer',
          preferred_lang: preferredLang || 'en',
          is_active: 1,
          created_at: now,
          permissions_json: '[]',
          last_login_at: '',
        };
        await collections.users().insertOne(userRow);
      } catch (err) {
        console.error('Google account persistence error:', err);
        res.status(503).json({ error: 'Unable to create your account right now. Please try again.' });
        return;
      }
    }

    const user = (await getUserById(Number(userRow!.id)))!;
    await recordLoginHistory(req, { userId: user.id, identifier: verifiedEmail, role: user.role, status: 'success' });
    logSecurityEvent(req, {
      eventType: 'LOGIN_SUCCESS',
      severity: 'info',
      userId: user.id,
      identifier: verifiedEmail,
      role: user.role,
      status: 'success',
      description: 'Signed in via Google account.',
    });
    const token = await createSessionForUser(req, res, user, 'customer');
    res.json({ token, user });
  }));

  app.post('/api/auth/register', rateLimit('register', 10, 15 * 60 * 1000), asyncRoute(async (req, res) => {
    const { name, phone, email, password, preferredLang, policyConsentAccepted } = req.body as {
      name?: string;
      phone?: string;
      email?: string;
      password?: string;
      preferredLang?: string;
      policyConsentAccepted?: boolean;
    };
    const cleanedPhone = (phone || '').replace(/\D/g, '').slice(-10);
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!name || name.trim().length < 2 || cleanedPhone.length < 10) {
      res.status(400).json({ error: 'Full name (2+ characters) and a valid 10-digit mobile number are required.' });
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const pwdCheck = validateStrongPassword(password || '');
    if (!pwdCheck.valid) {
      res.status(400).json({ error: pwdCheck.error || 'Weak password' });
      return;
    }
    if (policyConsentAccepted !== true) {
      res.status(400).json({ error: 'Please accept the Terms & Conditions and Privacy Policy to create an account.' });
      return;
    }

    const existing = await collections.users().findOne({
      auth_provider: { $ne: 'deleted' },
      $or: [{ phone: cleanedPhone }, ...(cleanEmail ? [{ email: cleanEmail }] : [])],
    });
    if (existing) {
      res.status(409).json({ error: 'An account with this mobile number or email already exists.' });
      return;
    }

    const now = new Date().toISOString();
    let userRow: UserDoc;
    try {
      userRow = {
        id: await getNextSequenceId('users'),
        name: name.trim(),
        phone: cleanedPhone,
        email: cleanEmail,
        password_hash: hashPassword(password!),
        auth_provider: 'password',
        role: 'customer',
        preferred_lang: preferredLang || 'en',
        is_active: 1,
        created_at: now,
        permissions_json: '[]',
        last_login_at: '',
      };
      await collections.users().insertOne(userRow);
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
      if (code === '11000') {
        res.status(409).json({ error: 'An account with this mobile number or email already exists.' });
        return;
      }
      console.error('Registration persistence error:', err);
      res.status(503).json({ error: 'Unable to create your account right now. Please try again.' });
      return;
    }

    const user = (await getUserById(userRow.id))!;
    const versions = await getPublishedPolicyVersionsMap();
    await recordPolicyAcceptance({
      userId: user.id,
      passengerPhone: cleanedPhone,
      context: 'account_register',
      acceptedPolicies: ['terms', 'privacy'],
      policyVersions: { terms: versions.terms || 1, privacy: versions.privacy || 1 },
      ipAddress: getClientIp(req),
      userAgent: String(req.headers['user-agent'] || ''),
    });
    logSecurityEvent(req, {
      eventType: 'USER_REGISTERED',
      severity: 'info',
      userId: user.id,
      identifier: cleanedPhone,
      role: user.role,
      status: 'success',
      description: 'New customer account registered with password credentials.',
    });
    const token = await createSessionForUser(req, res, user, 'customer');
    res.json({ token, user });
  }));

  app.post('/api/auth/login', rateLimit('login', 20, 15 * 60 * 1000), asyncRoute(async (req, res) => {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    if (!identifier || !password) {
      res.status(400).json({ error: 'Email or phone and password are required' });
      return;
    }

    const cleanIdentifier = identifier.trim();
    const lockout = await checkLoginLockout(cleanIdentifier, 'customer');
    if (lockout.locked) {
      res.setHeader('Retry-After', String(lockout.retryAfterSec));
      res.status(429).json({
        error: `Too many failed sign-in attempts. Account temporarily locked for ${Math.ceil(lockout.retryAfterSec / 60)} minute(s).`,
      });
      return;
    }

    const userRow = await findMongoUserByIdentifier(cleanIdentifier);

    const passwordMatches = Boolean(
      userRow && userRow.password_hash && (await verifyPassword(password, String(userRow.password_hash)))
    );
    if (!userRow || !passwordMatches) {
      const attemptState = await recordFailedLoginAttempt(req, cleanIdentifier, 'customer');
      await recordLoginHistory(req, {
        userId: userRow ? Number(userRow.id) : null,
        identifier: cleanIdentifier,
        role: userRow ? String(userRow.role) : 'unknown',
        status: 'failed',
      });
      logSecurityEvent(req, {
        eventType: 'LOGIN_FAILED',
        severity: attemptState.failCount >= 3 ? 'warning' : 'info',
        userId: userRow ? Number(userRow.id) : null,
        identifier: cleanIdentifier,
        role: userRow ? String(userRow.role) : 'unknown',
        status: 'failed',
        description: `Customer password login failed (attempt ${attemptState.failCount} of ${MAX_LOGIN_ATTEMPTS}).`,
      });
      await applyProgressiveDelay(attemptState.failCount);
      if (attemptState.lockedNow) {
        res.setHeader('Retry-After', String(attemptState.retryAfterSec));
        res.status(429).json({
          error: `Too many failed sign-in attempts. Please wait ${Math.ceil(attemptState.retryAfterSec / 60)} minutes before trying again.`,
        });
        return;
      }
      res.status(401).json({ error: 'Invalid credentials. Please check your details and try again.' });
      return;
    }

    if (Number(userRow.is_active) !== 1) {
      await recordLoginHistory(req, {
        userId: Number(userRow.id),
        identifier: cleanIdentifier,
        role: String(userRow.role),
        status: 'failed',
      });
      logSecurityEvent(req, {
        eventType: 'LOGIN_FAILED',
        severity: 'warning',
        userId: Number(userRow.id),
        identifier: cleanIdentifier,
        role: String(userRow.role),
        status: 'blocked',
        description: 'Sign-in blocked because account is deactivated.',
      });
      res.status(403).json({ error: 'Unable to sign in with this account. Please contact support.' });
      return;
    }

    await clearLoginAttempts(cleanIdentifier, 'customer');
    await recordLoginHistory(req, {
      userId: Number(userRow.id),
      identifier: cleanIdentifier,
      role: String(userRow.role),
      status: 'success',
    });
    const user = (await getUserById(Number(userRow.id)))!;
    if (isLegacyPasswordHash(String(userRow.password_hash))) {
      await collections.users().updateOne({ id: user.id }, { $set: { password_hash: hashPassword(password) } });
    }
    logSecurityEvent(req, {
      eventType: 'LOGIN_SUCCESS',
      severity: 'info',
      userId: user.id,
      identifier: cleanIdentifier,
      role: user.role,
      status: 'success',
      description: 'Customer portal login succeeded.',
    });
    const token = await createSessionForUser(req, res, user, 'customer');
    res.json({ token, user });
  }));

  app.post('/api/admin/auth/login', rateLimit('admin-login', 15, 15 * 60 * 1000), asyncRoute(async (req, res) => {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    if (!identifier || !password) {
      res.status(400).json({ error: 'Admin username, email or mobile and password are required' });
      return;
    }

    const cleanIdentifier = identifier.trim();
    const lockout = await checkLoginLockout(cleanIdentifier, 'admin');
    if (lockout.locked) {
      res.setHeader('Retry-After', String(lockout.retryAfterSec));
      res.status(429).json({
        error: `Admin login temporarily locked after repeated failures. Try again in ${Math.ceil(lockout.retryAfterSec / 60)} minute(s).`,
      });
      return;
    }

    const cleanId = cleanIdentifier.toLowerCase();
    const cleanPhone = cleanIdentifier.replace(/\D/g, '').slice(-10);
    const hasValidPhone = cleanPhone.length === 10;
    const userRow = await findMongoUserByIdentifier(cleanIdentifier);

    const passwordMatches = Boolean(
      userRow && userRow.password_hash && (await verifyPassword(password, String(userRow.password_hash)))
    );
    if (!userRow || !passwordMatches) {
      const attemptState = await recordFailedLoginAttempt(req, cleanIdentifier, 'admin');
      await recordLoginHistory(req, {
        userId: userRow ? Number(userRow.id) : null,
        identifier: cleanIdentifier,
        role: userRow ? String(userRow.role) : 'unknown',
        status: 'failed',
      });
      logSecurityEvent(req, {
        eventType: 'ADMIN_LOGIN_FAILED',
        severity: attemptState.failCount >= 3 ? 'critical' : 'warning',
        userId: userRow ? Number(userRow.id) : null,
        identifier: cleanIdentifier,
        role: userRow ? String(userRow.role) : 'unknown',
        status: 'failed',
        description: `Admin login failed (attempt ${attemptState.failCount} of ${MAX_LOGIN_ATTEMPTS}).`,
      });
      await applyProgressiveDelay(attemptState.failCount);
      if (attemptState.lockedNow) {
        res.setHeader('Retry-After', String(attemptState.retryAfterSec));
        res.status(429).json({
          error: `Admin login temporarily locked for ${Math.ceil(attemptState.retryAfterSec / 60)} minutes due to repeated failed attempts.`,
        });
        return;
      }
      res.status(401).json({ error: 'Invalid credentials. Please check your details and try again.' });
      return;
    }

    const role = String(userRow.role || 'customer') as UserRole;
    if (!OPERATIONS_PORTAL_ROLES.includes(role)) {
      const attemptState = await recordFailedLoginAttempt(req, cleanIdentifier, 'admin');
      await recordLoginHistory(req, {
        userId: Number(userRow.id),
        identifier: cleanIdentifier,
        role,
        status: 'failed',
      });
      logSecurityEvent(req, {
        eventType: 'UNAUTHORIZED_ADMIN_ACCESS',
        severity: 'critical',
        userId: Number(userRow.id),
        identifier: cleanIdentifier,
        role,
        status: 'denied',
        description: 'Customer account attempted sign-in at Admin Portal.',
      });
      await applyProgressiveDelay(attemptState.failCount);
      res.status(403).json({ error: 'Access denied. This account does not have administrator or staff privileges.' });
      return;
    }

    if (Number(userRow.is_active) !== 1) {
      await recordLoginHistory(req, {
        userId: Number(userRow.id),
        identifier: cleanIdentifier,
        role,
        status: 'failed',
      });
      logSecurityEvent(req, {
        eventType: 'ADMIN_LOGIN_FAILED',
        severity: 'critical',
        userId: Number(userRow.id),
        identifier: cleanIdentifier,
        role,
        status: 'blocked',
        description: 'Deactivated staff/admin account attempted Admin Portal login.',
      });
      res.status(403).json({ error: 'Unable to sign in with this account. Please contact Super Admin.' });
      return;
    }

    await clearLoginAttempts(cleanIdentifier, 'admin');
    await recordLoginHistory(req, {
      userId: Number(userRow.id),
      identifier: cleanIdentifier,
      role,
      status: 'success',
    });
    const user = (await getUserById(Number(userRow.id)))!;
    if (isLegacyPasswordHash(String(userRow.password_hash))) {
      await collections.users().updateOne({ id: user.id }, { $set: { password_hash: hashPassword(password) } });
    }
    logSecurityEvent(req, {
      eventType: 'ADMIN_LOGIN_SUCCESS',
      severity: 'info',
      userId: user.id,
      identifier: cleanIdentifier,
      role,
      status: 'success',
      description: `Authorized Admin Portal login (${role}).`,
    });
    const token = await createSessionForUser(req, res, user, 'admin');
    res.json({ token, user, portal: 'admin' });
  }));

  app.post('/api/auth/logout', optionalAuth, asyncRoute(async (req: AuthedRequest, res) => {
    if (req.authSessionId) {
      await revokeSessionById(req.authSessionId);
      logSecurityEvent(req, {
        eventType: 'SESSION_REVOKED',
        severity: 'info',
        userId: req.authUser?.id ?? null,
        identifier: req.authUser?.email || req.authUser?.phone || '',
        role: req.authUser?.role || '',
        status: 'revoked',
        description: 'User signed out and server session was revoked.',
      });
    }
    clearSessionCookie(res, req);
    res.json({ ok: true });
  }));

  app.post('/api/admin/auth/logout', optionalAuth, asyncRoute(async (req: AuthedRequest, res) => {
    if (req.authSessionId) {
      await revokeSessionById(req.authSessionId);
      logSecurityEvent(req, {
        eventType: 'SESSION_REVOKED',
        severity: 'info',
        userId: req.authUser?.id ?? null,
        identifier: req.authUser?.email || req.authUser?.phone || '',
        role: req.authUser?.role || '',
        status: 'revoked',
        description: 'Admin signed out and server session was revoked.',
      });
    }
    clearSessionCookie(res, req);
    res.json({ ok: true });
  }));

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.authUser, portal: req.authPortal || 'customer' });
  });

  app.patch('/api/auth/me', requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
    const { name, email, phone, preferredLang } = req.body as {
      name?: string;
      email?: string;
      phone?: string;
      preferredLang?: string;
    };
    const current = req.authUser!;
    const nextName = (name ?? current.name).trim();
    if (!nextName || nextName.length < 2) {
      res.status(400).json({ error: 'Name must be at least 2 characters.' });
      return;
    }

    const nextEmail = (email ?? current.email).trim().toLowerCase();
    if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    let nextPhone = current.phone;
    if (phone !== undefined && phone.trim() !== current.phone) {
      const cleaned = phone.replace(/\D/g, '').slice(-10);
      if (cleaned.length !== 10) {
        res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
        return;
      }
      nextPhone = cleaned;
    }

    const conflict = await collections.users().findOne({
      id: { $ne: current.id },
      auth_provider: { $ne: 'deleted' },
      $or: [{ phone: nextPhone }, ...(nextEmail ? [{ email: nextEmail }] : [])],
    });
    if (conflict) {
      res.status(409).json({ error: 'This mobile number or email is already registered to another account.' });
      return;
    }

    const nextLang = (preferredLang ?? current.preferredLang).trim() || 'en';

    try {
      await collections.users().updateOne(
        { id: current.id, auth_provider: { $ne: 'deleted' } },
        { $set: { name: nextName, email: nextEmail, phone: nextPhone, preferred_lang: nextLang } }
      );
    } catch (err) {
      console.error('Profile update persistence error:', err);
      res.status(503).json({ error: 'Unable to update your profile right now.' });
      return;
    }
    res.json({ user: await getUserById(current.id) });
  }));

  app.post('/api/auth/change-password', requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
    const { currentPassword, newPassword } = req.body as { currentPassword?: string; newPassword?: string };
    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'Current password and new password are required.' });
      return;
    }
    const pwdCheck = validateStrongPassword(newPassword);
    if (!pwdCheck.valid) {
      res.status(400).json({ error: pwdCheck.error || 'Weak password' });
      return;
    }
    const userRow = await collections.users().findOne(
      { id: req.authUser!.id },
      { projection: { password_hash: 1 } }
    );
    if (!userRow?.password_hash || !(await verifyPassword(currentPassword, String(userRow.password_hash)))) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    try {
      await collections.users().updateOne(
        { id: req.authUser!.id },
        { $set: { password_hash: hashPassword(newPassword) } }
      );
    } catch (err) {
      console.error('Password change persistence error:', err);
      res.status(503).json({ error: 'Unable to update your password right now.' });
      return;
    }
    // Revoke all active sessions & rotate current session so leaked tokens are invalidated immediately
    await revokeAllUserSessions(req.authUser!.id);
    const rotatedToken = await createSessionForUser(req, res, req.authUser!, req.authPortal || 'customer');
    logAudit(req.authUser, 'CHANGE_PASSWORD', 'user', req.authUser!.id);
    logSecurityEvent(req, {
      eventType: 'PASSWORD_CHANGED',
      severity: 'warning',
      userId: req.authUser!.id,
      identifier: req.authUser!.email || req.authUser!.phone,
      role: req.authUser!.role,
      status: 'success',
      description: 'Password changed and all prior active sessions invalidated.',
    });
    res.json({ ok: true, token: rotatedToken });
  }));

  app.post('/api/auth/password/reset', rateLimit('pwd-reset', 10, 15 * 60 * 1000), asyncRoute(async (req, res) => {
    const { phone, code, newPassword } = req.body as {
      phone?: string;
      code?: string;
      newPassword?: string;
    };
    const cleanedPhone = (phone || '').replace(/\D/g, '').slice(-10);
    if (cleanedPhone.length !== 10 || !code || !newPassword) {
      res.status(400).json({ error: 'Mobile number, 6-digit OTP code, and new password are required.' });
      return;
    }
    const pwdCheck = validateStrongPassword(newPassword);
    if (!pwdCheck.valid) {
      res.status(400).json({ error: pwdCheck.error || 'Weak password' });
      return;
    }

    const otpRow = await collections.otp_codes().findOne(
      { phone: cleanedPhone, verified: 0 },
      { sort: { id: -1 } }
    );
    if (!otpRow || String(otpRow.expires_at) < new Date().toISOString()) {
      res.status(400).json({ error: 'Invalid or expired OTP code.' });
      return;
    }
    const attempts = Number(otpRow.attempts || 0);
    if (attempts >= 5) {
      res.status(429).json({ error: 'Too many incorrect OTP attempts. Please request a new OTP.' });
      return;
    }
    if (String(otpRow.code) !== code.trim()) {
      await collections.otp_codes().updateOne({ id: otpRow.id, verified: 0 }, { $inc: { attempts: 1 } });
      res.status(400).json({ error: 'Invalid OTP code.' });
      return;
    }

    const userRow = await collections.users().findOne(
      { phone: cleanedPhone, auth_provider: { $ne: 'deleted' } },
      { projection: { id: 1, role: 1, is_active: 1 } }
    );
    if (!userRow || Number(userRow.is_active) !== 1) {
      await collections.otp_codes().updateOne({ id: otpRow.id }, { $set: { verified: 1 } });
      res.status(400).json({ error: 'Unable to reset password for this mobile number. Please contact support.' });
      return;
    }

    // SECURITY: Never allow public SMS/sandbox OTP password reset on staff or admin accounts
    if (String(userRow.role) !== 'customer') {
      await collections.otp_codes().updateOne({ id: otpRow.id }, { $set: { verified: 1 } });
      logSecurityEvent(req, {
        eventType: 'UNAUTHORIZED_ADMIN_ACCESS',
        severity: 'critical',
        userId: userRow.id,
        identifier: cleanedPhone,
        role: String(userRow.role),
        status: 'blocked',
        description: 'Blocked customer OTP password reset attempt on staff/admin account.',
      });
      res.status(403).json({
        error: 'Staff and admin passwords cannot be reset via public OTP. Contact your Super Admin.',
      });
      return;
    }

    await collections.otp_codes().updateOne({ id: otpRow.id }, { $set: { verified: 1 } });
    try {
      await collections.users().updateOne(
        { id: userRow.id },
        { $set: { password_hash: hashPassword(newPassword), auth_provider: 'password' } }
      );
    } catch (err) {
      console.error('Password reset persistence error:', err);
      res.status(503).json({ error: 'Unable to reset your password right now.' });
      return;
    }
    await revokeAllUserSessions(userRow.id);
    await clearLoginAttempts(cleanedPhone, 'customer');
    logSecurityEvent(req, {
      eventType: 'PASSWORD_RESET',
      severity: 'warning',
      userId: userRow.id,
      identifier: cleanedPhone,
      role: 'customer',
      status: 'success',
      description: 'Customer password reset via verified OTP; all active sessions invalidated.',
    });
    res.json({ ok: true, message: 'Password updated successfully. You can now sign in with your new password.' });
  }));

}
