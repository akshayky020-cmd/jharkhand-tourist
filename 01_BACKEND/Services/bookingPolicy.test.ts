import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeCancellationQuote } from '../Routes/bookingRoutes.ts';
import { deriveBookingRefundStatus } from '../Database/queries.ts';
import { mergeSeedLegalDocuments } from './legalService.ts';
import { SEED_LEGAL_POLICIES } from '../Database/legalPoliciesSeed.ts';
import type { LegalDocumentItem } from '../Types/domain.ts';

test('cancellation quote calculates 90% refund and 10% charge for paid bookings', () => {
  const quote = computeCancellationQuote(
    {
      booking_status: 'confirmed',
      payment_status: 'paid',
      total_fare: 1000,
      trip_snapshot_json: JSON.stringify({ journeyDate: '2026-12-25' }),
    },
    { allowPastJourney: false, today: '2026-12-23' }
  );
  assert.equal(quote.eligible, true);
  assert.equal(quote.refundEligible, true);
  assert.equal(quote.cancellationCharge, 100);
  assert.equal(quote.estimatedRefund, 900);
  assert.equal(quote.journeyDate, '2026-12-25');
});

test('cancellation quote gives zero refund for unpaid bookings and blocks past customer journeys', () => {
  const unpaid = computeCancellationQuote(
    {
      booking_status: 'confirmed',
      payment_status: 'pending',
      total_fare: 800,
      trip_snapshot_json: JSON.stringify({ journeyDate: '2026-12-25' }),
    },
    { allowPastJourney: false, today: '2026-12-23' }
  );
  assert.equal(unpaid.eligible, true);
  assert.equal(unpaid.refundEligible, false);
  assert.equal(unpaid.estimatedRefund, 0);
  assert.equal(unpaid.cancellationCharge, 0);

  const past = computeCancellationQuote(
    {
      booking_status: 'confirmed',
      payment_status: 'paid',
      total_fare: 800,
      trip_snapshot_json: JSON.stringify({ journeyDate: '2026-12-20' }),
    },
    { allowPastJourney: false, today: '2026-12-23' }
  );
  assert.equal(past.eligible, false);
  assert.match(past.ineligibleReason, /Past journeys/);
});

test('booking refund status derives all five UI states and preserves explicit values', () => {
  assert.equal(
    deriveBookingRefundStatus({ booking_status: 'cancelled', payment_status: 'refund_pending', refund_amount: 900, refund_status: null }),
    'pending'
  );
  assert.equal(
    deriveBookingRefundStatus({ booking_status: 'cancelled', payment_status: 'refund_pending', refund_amount: 900, refund_status: 'processing' }),
    'processing'
  );
  assert.equal(
    deriveBookingRefundStatus({ booking_status: 'cancelled', payment_status: 'refund_pending', refund_amount: 900, refund_status: 'failed' }),
    'failed'
  );
  assert.equal(
    deriveBookingRefundStatus({ booking_status: 'cancelled', payment_status: 'refunded', refund_amount: 900, refund_status: null }),
    'processed'
  );
  assert.equal(
    deriveBookingRefundStatus({ booking_status: 'cancelled', payment_status: 'failed', refund_amount: 0, refund_status: null }),
    'not_applicable'
  );
});

test('legal seed includes required driver and data-retention policies without overwriting CMS edits', () => {
  const slugs = SEED_LEGAL_POLICIES.map((policy) => policy.slug);
  assert.ok(slugs.includes('driver-responsibilities'));
  assert.ok(slugs.includes('data-retention'));

  const existing: LegalDocumentItem = {
    slug: 'terms',
    title: 'Admin-edited Terms',
    category: 'legal',
    summary: 'Edited summary',
    content: 'Admin edited content must win.',
    effectiveDate: '2026-12-01',
    lastUpdated: '2026-12-02',
    versionNumber: 4,
    status: 'published',
    seoTitle: 'Edited Terms',
    seoDescription: 'Edited description',
    updatedByName: 'Admin',
    updatedByRole: 'admin',
    updatedAt: '2026-12-02T00:00:00.000Z',
  };
  const merged = mergeSeedLegalDocuments([existing]);
  const terms = merged.find((doc) => doc.slug === 'terms');
  assert.equal(terms?.title, 'Admin-edited Terms');
  assert.equal(terms?.versionNumber, 4);
  assert.ok(merged.some((doc) => doc.slug === 'driver-responsibilities'));
  assert.ok(merged.some((doc) => doc.slug === 'data-retention'));
});
