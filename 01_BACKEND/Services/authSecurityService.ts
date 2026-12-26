import type express from 'express';
import { getClientIp, logSecurityEvent } from '../Authentication/auth.ts';
import { collections, getNextSequenceId, type UserDoc } from '../Database/mongo.ts';

export async function findMongoUserByIdentifier(identifier: string): Promise<UserDoc | null> {
  const cleanId = identifier.trim().toLowerCase();
  if (!cleanId) return null;
  const cleanPhone = identifier.replace(/\D/g, '').slice(-10);
  const filters: Array<Record<string, string>> = [];
  if (cleanId.includes('@')) filters.push({ email: cleanId });
  if (cleanPhone.length === 10) filters.push({ phone: cleanPhone });
  filters.push({ username: cleanId });
  return collections.users().findOne({ $or: filters, auth_provider: { $ne: 'deleted' } });
}

export const MAX_LOGIN_ATTEMPTS = 5;
const CUSTOMER_LOCKOUT_MS = 10 * 60 * 1000;
const ADMIN_LOCKOUT_MS = 15 * 60 * 1000;
const ATTEMPT_RESET_WINDOW_MS = 15 * 60 * 1000;

function normalizeAttemptKey(identifier: string, portal: 'customer' | 'admin'): string {
  const trimmed = identifier.trim().toLowerCase();
  const digits = trimmed.replace(/\D/g, '').slice(-10);
  const canonical = trimmed.includes('@') ? trimmed : digits.length === 10 ? digits : trimmed;
  return `${portal}:${canonical}`;
}

export async function checkLoginLockout(
  identifier: string,
  portal: 'customer' | 'admin'
): Promise<{ locked: boolean; retryAfterSec: number; failCount: number }> {
  const key = normalizeAttemptKey(identifier, portal);
  const row = await collections.login_attempts().findOne({ attempt_key: key });
  if (!row) return { locked: false, retryAfterSec: 0, failCount: 0 };

  const now = Date.now();
  if (row.locked_until) {
    const lockUntilMs = Date.parse(row.locked_until);
    if (Number.isFinite(lockUntilMs) && lockUntilMs > now) {
      return {
        locked: true,
        retryAfterSec: Math.max(1, Math.ceil((lockUntilMs - now) / 1000)),
        failCount: Number(row.fail_count || 0),
      };
    }
    await collections.login_attempts().deleteOne({ attempt_key: key });
    return { locked: false, retryAfterSec: 0, failCount: 0 };
  }

  const lastFailedMs = Date.parse(row.last_failed_at);
  if (Number.isFinite(lastFailedMs) && now - lastFailedMs > ATTEMPT_RESET_WINDOW_MS) {
    await collections.login_attempts().deleteOne({ attempt_key: key });
    return { locked: false, retryAfterSec: 0, failCount: 0 };
  }

  return { locked: false, retryAfterSec: 0, failCount: Number(row.fail_count || 0) };
}

export async function applyProgressiveDelay(failCount: number): Promise<void> {
  if (failCount < 2) return;
  const delayMs = Math.min(2500, (failCount - 1) * 700);
  await new Promise((resolve) => setTimeout(resolve, delayMs));
}

export async function recordFailedLoginAttempt(
  req: express.Request,
  identifier: string,
  portal: 'customer' | 'admin'
): Promise<{ lockedNow: boolean; retryAfterSec: number; failCount: number }> {
  const key = normalizeAttemptKey(identifier, portal);
  const ip = getClientIp(req);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const lockoutMs = portal === 'admin' ? ADMIN_LOCKOUT_MS : CUSTOMER_LOCKOUT_MS;

  const existing = await collections.login_attempts().findOne({ attempt_key: key });

  let nextCount = 1;
  if (existing) {
    const prevMs = Date.parse(existing.last_failed_at);
    if (Number.isFinite(prevMs) && nowMs - prevMs <= ATTEMPT_RESET_WINDOW_MS) {
      nextCount = Number(existing.fail_count || 0) + 1;
    }
  }

  const lockedNow = nextCount >= MAX_LOGIN_ATTEMPTS;
  const lockedUntilIso = lockedNow ? new Date(nowMs + lockoutMs).toISOString() : '';

  await collections.login_attempts().updateOne(
    { attempt_key: key },
    {
      $set: {
        attempt_key: key,
        identifier: identifier.trim().slice(0, 120),
        portal,
        ip_address: ip,
        fail_count: nextCount,
        last_failed_at: nowIso,
        locked_until: lockedUntilIso,
      },
    },
    { upsert: true }
  );

  if (lockedNow) {
    const mins = Math.round(lockoutMs / 60000);
    logSecurityEvent(req, {
      eventType: 'ACCOUNT_LOCKOUT',
      severity: portal === 'admin' ? 'critical' : 'warning',
      identifier: identifier.trim(),
      role: portal,
      status: 'locked',
      description: `${portal === 'admin' ? 'Admin' : 'Customer'} account temporarily locked for ${mins} minutes after ${nextCount} failed login attempts.`,
    });
  }

  try {
    const tenMinsAgo = new Date(nowMs - 10 * 60 * 1000).toISOString();
    const recentIpFails = await collections.login_history().countDocuments({
      ip_address: ip,
      status: 'failed',
      created_at: { $gte: tenMinsAgo },
    });
    if (recentIpFails >= 8) {
      logSecurityEvent(req, {
        eventType: 'SUSPICIOUS_IP_ACTIVITY',
        severity: 'critical',
        identifier: identifier.trim(),
        role: portal,
        status: 'flagged',
        description: `High rate of failed login attempts (${recentIpFails}) detected from IP ${ip}.`,
      });
    }
  } catch {
    // ignore monitoring check failure
  }

  return {
    lockedNow,
    retryAfterSec: lockedNow ? Math.ceil(lockoutMs / 1000) : 0,
    failCount: nextCount,
  };
}

export async function clearLoginAttempts(identifier: string, portal: 'customer' | 'admin'): Promise<void> {
  try {
    const key = normalizeAttemptKey(identifier, portal);
    await collections.login_attempts().deleteOne({ attempt_key: key });
  } catch {
    // ignore
  }
}

export async function createNotification(params: {
  userId?: number | null;
  bookingId?: number | null;
  channel: 'sms' | 'whatsapp' | 'email' | 'in_app';
  recipient: string;
  title: string;
  message: string;
}): Promise<void> {
  await collections.notifications().insertOne({
    id: await getNextSequenceId('notifications'),
    user_id: params.userId ?? null,
    booking_id: params.bookingId ?? null,
    channel: params.channel,
    recipient: params.recipient,
    title: params.title,
    message: params.message,
    status: 'sent',
    created_at: new Date().toISOString(),
  });
}

export async function recordLoginHistory(
  req: express.Request,
  params: { userId: number | null; identifier: string; role: string; status: 'success' | 'failed' }
): Promise<void> {
  try {
    const now = new Date().toISOString();
    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || '').slice(0, 220);
    await collections.login_history().insertOne({
      id: await getNextSequenceId('login_history'),
      user_id: params.userId,
      identifier: params.identifier,
      role: params.role,
      status: params.status,
      ip_address: ip,
      user_agent: ua,
      created_at: now,
    });
    if (params.userId && params.status === 'success') {
      await collections.users().updateOne({ id: params.userId }, { $set: { last_login_at: now } });
    }
  } catch (err) {
    console.error('Login history error:', err);
  }
}
