import { SEAT_LOCK_HOLD_MS } from '../Config/constants.ts';
import { sanitizeMediaUrl } from './mediaService.ts';
import type { QrPaymentSettings } from '../Types/domain.ts';

const UPI_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z][A-Za-z0-9.-]{1,63}$/;
const UTR_REFERENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{5,63}$/;
const MAX_QR_AMOUNT = 10_000_000;
export const QR_SETTINGS_INSTRUCTIONS_MAX = 500;
export const QR_SETTINGS_DISPLAY_NAME_MAX = 80;
export const QR_REVIEW_NOTES_MAX = 500;

export function isValidUpiId(value: string): boolean {
  const trimmed = String(value || '').trim();
  return trimmed.length <= 120 && UPI_ID_PATTERN.test(trimmed);
}

export function normalizeUtrReference(raw: unknown): { value: string; error: string } {
  const value = String(raw ?? '').trim();
  if (!value) {
    return { value: '', error: 'Please enter the UTR / Transaction Reference ID after completing the payment.' };
  }
  if (value.length > 64) {
    return { value: '', error: 'UTR / Transaction Reference ID must not exceed 64 characters.' };
  }
  if (!UTR_REFERENCE_PATTERN.test(value)) {
    return {
      value: '',
      error: 'Please enter a valid 6-64 character UTR / Transaction Reference ID using letters, numbers, hyphen or underscore.',
    };
  }
  return { value, error: '' };
}

function parseStrictInteger(raw: unknown): number | null {
  const numeric = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(numeric) || !Number.isInteger(numeric)) return null;
  return numeric;
}

export interface QrSettingsValidationResult {
  settings?: QrPaymentSettings;
  error?: string;
}

export function normalizeQrSettings(current: QrPaymentSettings, input: unknown): QrSettingsValidationResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'QR payment settings payload must be a JSON object.' };
  }
  const body = input as Record<string, unknown>;

  let enabled = Boolean(current.enabled);
  if (body.enabled !== undefined) {
    if (typeof body.enabled !== 'boolean') {
      return { error: 'enabled must be true or false.' };
    }
    enabled = body.enabled;
  }

  let upiId = String(current.upiId || '').trim();
  if (body.upiId !== undefined) {
    if (typeof body.upiId !== 'string') {
      return { error: 'UPI ID must be text.' };
    }
    upiId = body.upiId.trim();
  }
  if (upiId && !isValidUpiId(upiId)) {
    return { error: 'Enter a valid UPI ID (for example, merchant@bank).' };
  }
  if (enabled && !upiId) {
    return { error: 'A valid UPI ID is required before enabling Manual QR Payment.' };
  }

  let displayName = String(current.displayName || 'Jharkhand Tourist').trim() || 'Jharkhand Tourist';
  if (body.displayName !== undefined) {
    if (typeof body.displayName !== 'string') {
      return { error: 'Display name must be text.' };
    }
    displayName = body.displayName.trim();
  }
  if (!displayName) {
    return { error: 'Merchant display name is required.' };
  }
  if (displayName.length > QR_SETTINGS_DISPLAY_NAME_MAX) {
    return { error: `Merchant display name must not exceed ${QR_SETTINGS_DISPLAY_NAME_MAX} characters.` };
  }

  let qrImageUrl = sanitizeMediaUrl(current.qrImageUrl);
  if (body.qrImageUrl !== undefined) {
    if (typeof body.qrImageUrl !== 'string') {
      return { error: 'QR image URL must be text.' };
    }
    const rawUrl = body.qrImageUrl.trim();
    qrImageUrl = sanitizeMediaUrl(rawUrl);
    if (rawUrl && !qrImageUrl) {
      return { error: 'QR image URL must be a secure HTTPS URL or an uploaded /uploads/ image.' };
    }
  }

  let minAmount = Number.isInteger(Number(current.minAmount)) && Number(current.minAmount) >= 1 ? Number(current.minAmount) : 1;
  if (body.minAmount !== undefined) {
    const parsedMin = parseStrictInteger(body.minAmount);
    if (parsedMin === null || parsedMin < 1 || parsedMin > MAX_QR_AMOUNT) {
      return { error: `Minimum fare must be a whole number between ₹1 and ₹${MAX_QR_AMOUNT}.` };
    }
    minAmount = parsedMin;
  }
  if (minAmount < 1) minAmount = 1;

  let maxAmount = Number.isInteger(Number(current.maxAmount)) && Number(current.maxAmount) >= 0 ? Number(current.maxAmount) : 0;
  if (body.maxAmount !== undefined) {
    const parsedMax = parseStrictInteger(body.maxAmount);
    if (parsedMax === null || parsedMax < 0 || parsedMax > MAX_QR_AMOUNT) {
      return { error: `Maximum fare must be 0 (no limit) or a whole number up to ₹${MAX_QR_AMOUNT}.` };
    }
    maxAmount = parsedMax;
  }
  if (maxAmount !== 0 && maxAmount < minAmount) {
    return { error: 'Maximum fare must be 0 (no limit) or greater than or equal to the minimum fare.' };
  }

  let instructions = String(current.instructions || '').trim();
  if (body.instructions !== undefined) {
    if (typeof body.instructions !== 'string') {
      return { error: 'Payment instructions must be text.' };
    }
    instructions = body.instructions.trim();
  }
  if (instructions.length > QR_SETTINGS_INSTRUCTIONS_MAX) {
    return { error: `Payment instructions must not exceed ${QR_SETTINGS_INSTRUCTIONS_MAX} characters.` };
  }

  return {
    settings: {
      enabled,
      upiId,
      displayName,
      qrImageUrl,
      minAmount,
      maxAmount,
      instructions,
      // Manual QR verification always requires a UTR; screenshot proof is optional.
      requireUtr: true,
      requireScreenshot: false,
      verificationMode: 'manual_admin',
    },
  };
}

export function publicQrSettings(settings: QrPaymentSettings, enabled: boolean): QrPaymentSettings {
  if (enabled) return { ...settings, enabled: true, requireUtr: true, requireScreenshot: false, verificationMode: 'manual_admin' };
  return {
    ...settings,
    enabled: false,
    upiId: '',
    displayName: '',
    qrImageUrl: '',
    instructions: '',
    requireUtr: true,
    requireScreenshot: false,
    verificationMode: 'manual_admin',
  };
}

export function computeQrHoldExpiresAt(createdAtIso: string): string {
  const baseMs = Date.parse(createdAtIso);
  return new Date((Number.isFinite(baseMs) ? baseMs : Date.now()) + SEAT_LOCK_HOLD_MS).toISOString();
}

export function resolveQrHoldExpiresAt(booking: {
  payment_hold_expires_at?: unknown;
  created_at?: unknown;
}): string {
  const explicit = typeof booking.payment_hold_expires_at === 'string' ? booking.payment_hold_expires_at.trim() : '';
  const explicitMs = explicit ? Date.parse(explicit) : NaN;
  if (Number.isFinite(explicitMs)) return new Date(explicitMs).toISOString();
  const createdAt = typeof booking.created_at === 'string' ? booking.created_at : '';
  const createdMs = createdAt ? Date.parse(createdAt) : NaN;
  return new Date((Number.isFinite(createdMs) ? createdMs : Date.now()) + SEAT_LOCK_HOLD_MS).toISOString();
}

export function isQrHoldExpired(expiresAtIso: string, nowIso: string): boolean {
  const expiresMs = Date.parse(expiresAtIso);
  const nowMs = Date.parse(nowIso);
  return Number.isFinite(expiresMs) && Number.isFinite(nowMs) && nowMs >= expiresMs;
}

export type QrReviewAction = 'approve' | 'reject' | 'request_info';

export type QrReviewDecision =
  | 'allow'
  | 'idempotent_approved'
  | 'already_rejected'
  | 'cancelled'
  | 'approved_lock'
  | 'expired'
  | 'invalid_state'
  | 'amount_mismatch'
  | 'missing_utr';

export function evaluateQrReviewAction(params: {
  action: QrReviewAction;
  submissionStatus: string;
  bookingStatus: string;
  submissionAmount: number;
  bookingTotalFare: number;
  utrReference: string;
  holdExpiresAt: string;
  nowIso: string;
}): QrReviewDecision {
  const { action, submissionStatus, bookingStatus } = params;
  if (submissionStatus === 'rejected') return 'already_rejected';
  if (bookingStatus === 'cancelled') return 'cancelled';
  if (submissionStatus === 'approved') {
    return action === 'approve' ? 'idempotent_approved' : 'approved_lock';
  }
  if (!['pending_review', 'more_info_requested'].includes(submissionStatus)) return 'invalid_state';
  if (isQrHoldExpired(params.holdExpiresAt, params.nowIso)) return 'expired';
  if (action === 'approve') {
    if (!String(params.utrReference || '').trim()) return 'missing_utr';
    if (Math.round(Number(params.submissionAmount) * 100) !== Math.round(Number(params.bookingTotalFare) * 100)) {
      return 'amount_mismatch';
    }
    if (bookingStatus !== 'payment_pending') return 'invalid_state';
  }
  if (action === 'reject' || action === 'request_info') {
    if (bookingStatus !== 'payment_pending') return 'invalid_state';
  }
  return 'allow';
}
