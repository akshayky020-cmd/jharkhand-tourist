import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeQrHoldExpiresAt,
  evaluateQrReviewAction,
  isQrHoldExpired,
  isValidUpiId,
  normalizeQrSettings,
  normalizeUtrReference,
  publicQrSettings,
  resolveQrHoldExpiresAt,
} from './qrPaymentPolicy.ts';
import { SEAT_LOCK_HOLD_MS } from '../Config/constants.ts';
import type { QrPaymentSettings } from '../Types/domain.ts';

const baseSettings: QrPaymentSettings = {
  enabled: false,
  upiId: 'merchant@bank',
  displayName: 'Jharkhand Tourist',
  qrImageUrl: '',
  minAmount: 1,
  maxAmount: 0,
  instructions: '',
  requireUtr: true,
  requireScreenshot: false,
  verificationMode: 'manual_admin',
};

test('normalizeQrSettings enables valid settings and always forces UTR required + screenshot optional', () => {
  const result = normalizeQrSettings(baseSettings, {
    enabled: true,
    upiId: ' jharkhand.travel@okaxis ',
    displayName: ' Jharkhand Tourist ',
    qrImageUrl: '/uploads/qr.png',
    minAmount: 100,
    maxAmount: 5000,
    instructions: ' Pay exact fare ',
    requireUtr: false,
    requireScreenshot: true,
  });
  assert.equal(result.error, undefined);
  assert.ok(result.settings);
  assert.equal(result.settings.enabled, true);
  assert.equal(result.settings.upiId, 'jharkhand.travel@okaxis');
  assert.equal(result.settings.displayName, 'Jharkhand Tourist');
  assert.equal(result.settings.qrImageUrl, '/uploads/qr.png');
  assert.equal(result.settings.minAmount, 100);
  assert.equal(result.settings.maxAmount, 5000);
  assert.equal(result.settings.instructions, 'Pay exact fare');
  assert.equal(result.settings.requireUtr, true);
  assert.equal(result.settings.requireScreenshot, false);
  assert.equal(result.settings.verificationMode, 'manual_admin');
});

test('normalizeQrSettings rejects invalid UPI, enabling without UPI, bad amount range and unsafe image URLs', () => {
  assert.match(normalizeQrSettings(baseSettings, { upiId: 'not-a-upi' }).error || '', /valid UPI/);
  assert.match(normalizeQrSettings({ ...baseSettings, upiId: '' }, { enabled: true }).error || '', /UPI ID is required/);
  assert.match(normalizeQrSettings(baseSettings, { minAmount: 100, maxAmount: 50 }).error || '', /Maximum fare/);
  assert.match(normalizeQrSettings(baseSettings, { minAmount: 0 }).error || '', /Minimum fare/);
  assert.match(normalizeQrSettings(baseSettings, { maxAmount: -1 }).error || '', /Maximum fare/);
  assert.match(normalizeQrSettings(baseSettings, { minAmount: 10.5 }).error || '', /Minimum fare/);
  assert.match(normalizeQrSettings(baseSettings, { qrImageUrl: 'javascript:alert(1)' }).error || '', /QR image URL/);
  assert.match(normalizeQrSettings(baseSettings, null).error || '', /JSON object/);
  assert.equal(isValidUpiId('merchant@bank'), true);
  assert.equal(isValidUpiId('merchant@bank@extra'), false);
});

test('normalizeQrSettings allows disabling with no UPI ID and supports HTTPS QR image URLs', () => {
  const disabled = normalizeQrSettings({ ...baseSettings, enabled: true, upiId: 'merchant@bank' }, { enabled: false, upiId: '' });
  assert.equal(disabled.error, undefined);
  assert.equal(disabled.settings?.enabled, false);
  assert.equal(disabled.settings?.upiId, '');

  const https = normalizeQrSettings(baseSettings, { qrImageUrl: 'https://cdn.example.com/qr.png' });
  assert.equal(https.error, undefined);
  assert.equal(https.settings?.qrImageUrl, 'https://cdn.example.com/qr.png');
});

test('publicQrSettings redacts merchant details when Manual QR Payment is disabled', () => {
  const enabled = publicQrSettings({ ...baseSettings, enabled: true }, true);
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.upiId, 'merchant@bank');

  const disabled = publicQrSettings({ ...baseSettings, enabled: true }, false);
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.upiId, '');
  assert.equal(disabled.displayName, '');
  assert.equal(disabled.qrImageUrl, '');
  assert.equal(disabled.instructions, '');
});

test('normalizeUtrReference accepts typical UTR formats and rejects missing, short or malformed references', () => {
  assert.deepEqual(normalizeUtrReference(' 429812349012 '), { value: '429812349012', error: '' });
  assert.equal(normalizeUtrReference('UTR-AB_123456').value, 'UTR-AB_123456');
  assert.match(normalizeUtrReference('').error, /Please enter/i);
  assert.match(normalizeUtrReference('12345').error, /6-64/);
  assert.match(normalizeUtrReference('UTR 123456').error, /letters, numbers/);
  assert.match(normalizeUtrReference('A'.repeat(65)).error, /64/);
});

test('QR hold expiry helpers use the 10-minute seat-lock window and fall back to created_at for legacy bookings', () => {
  const created = '2026-12-24T10:00:00.000Z';
  const expires = computeQrHoldExpiresAt(created);
  assert.equal(Date.parse(expires) - Date.parse(created), SEAT_LOCK_HOLD_MS);
  assert.equal(SEAT_LOCK_HOLD_MS, 10 * 60 * 1000);
  assert.equal(resolveQrHoldExpiresAt({ payment_hold_expires_at: expires, created_at: created }), expires);
  assert.equal(resolveQrHoldExpiresAt({ created_at: created }), expires);
  assert.equal(isQrHoldExpired(expires, '2026-12-24T10:09:59.999Z'), false);
  assert.equal(isQrHoldExpired(expires, expires), true);
  assert.equal(isQrHoldExpired(expires, '2026-12-24T10:10:01.000Z'), true);
});

test('evaluateQrReviewAction enforces amount match, hold expiry, state transitions and idempotent approval', () => {
  const base = {
    action: 'approve' as const,
    submissionStatus: 'pending_review',
    bookingStatus: 'payment_pending',
    submissionAmount: 1200,
    bookingTotalFare: 1200,
    utrReference: '429812349012',
    holdExpiresAt: '2026-12-24T10:10:00.000Z',
    nowIso: '2026-12-24T10:05:00.000Z',
  };
  assert.equal(evaluateQrReviewAction(base), 'allow');
  assert.equal(evaluateQrReviewAction({ ...base, action: 'reject' }), 'allow');
  assert.equal(evaluateQrReviewAction({ ...base, action: 'request_info' }), 'allow');
  assert.equal(evaluateQrReviewAction({ ...base, nowIso: '2026-12-24T10:10:00.000Z' }), 'expired');
  assert.equal(evaluateQrReviewAction({ ...base, submissionAmount: 1199 }), 'amount_mismatch');
  assert.equal(evaluateQrReviewAction({ ...base, utrReference: '  ' }), 'missing_utr');
  assert.equal(evaluateQrReviewAction({ ...base, bookingStatus: 'confirmed' }), 'invalid_state');
  assert.equal(evaluateQrReviewAction({ ...base, bookingStatus: 'cancelled' }), 'cancelled');
  assert.equal(evaluateQrReviewAction({ ...base, submissionStatus: 'rejected' }), 'already_rejected');
  assert.equal(evaluateQrReviewAction({ ...base, submissionStatus: 'approved' }), 'idempotent_approved');
  assert.equal(evaluateQrReviewAction({ ...base, submissionStatus: 'approved', action: 'reject' }), 'approved_lock');
});
