import { collections, getNextSequenceId, type BookingDoc, type QrPaymentDoc } from '../Database/mongo.ts';
import { SEAT_LOCK_HOLD_MS } from '../Config/constants.ts';
import { isQrHoldExpired, resolveQrHoldExpiresAt } from './qrPaymentPolicy.ts';

export const MANUAL_PAYMENT_METHODS = ['qr_code', 'bank_transfer'] as const;
export const QR_HOLD_EXPIRED_REASON =
  'QR payment was not verified by admin before the seat-hold timeout expired.';

export interface ExpireQrBookingsResult {
  expired: number;
  bookingIds: number[];
}

/**
 * Lazily cancels unpaid manual-payment (QR/bank transfer) bookings whose 10-minute
 * verification hold has expired, fails their pending payment, rejects the pending
 * QR submission and releases seats (all active-seat queries exclude cancelled bookings).
 */
export async function expireOverdueQrBookings(options?: {
  now?: Date;
  bookingId?: number;
  limit?: number;
}): Promise<ExpireQrBookingsResult> {
  const nowMs = options?.now ? options.now.getTime() : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const legacyCutoffIso = new Date(nowMs - SEAT_LOCK_HOLD_MS).toISOString();
  const filter: Record<string, unknown> = {
    payment_method: { $in: [...MANUAL_PAYMENT_METHODS] },
    booking_status: 'payment_pending',
    $or: [
      { payment_hold_expires_at: { $type: 'string', $lte: nowIso } },
      { payment_hold_expires_at: { $exists: false }, created_at: { $lte: legacyCutoffIso } },
      { payment_hold_expires_at: null, created_at: { $lte: legacyCutoffIso } },
      { payment_hold_expires_at: '', created_at: { $lte: legacyCutoffIso } },
    ],
  };
  if (options?.bookingId !== undefined) filter.id = options.bookingId;

  const due = await collections.bookings()
    .find(filter)
    .sort({ payment_hold_expires_at: 1, id: 1 })
    .limit(Math.max(1, Math.min(options?.limit ?? 100, 500)))
    .toArray();

  const bookingIds: number[] = [];
  for (const booking of due) {
    const holdExpiresAt = resolveQrHoldExpiresAt(booking);
    if (!isQrHoldExpired(holdExpiresAt, nowIso)) continue;

    const bookingUpdate = await collections.bookings().updateOne(
      {
        id: booking.id,
        booking_status: 'payment_pending',
        payment_method: { $in: [...MANUAL_PAYMENT_METHODS] },
      },
      {
        $set: {
          booking_status: 'cancelled',
          payment_status: 'failed',
          qr_verification_status: 'rejected',
          cancellation_reason: QR_HOLD_EXPIRED_REASON,
          updated_at: nowIso,
        },
      }
    );
    if (bookingUpdate.modifiedCount !== 1) continue;

    try {
      await collections.payments().updateMany(
        { booking_id: booking.id, status: 'pending' },
        {
          $set: {
            status: 'failed',
            verified_on_server: 0,
            notes: 'QR payment verification timed out; seat hold expired and seats were released.',
          },
        }
      );
      await collections.qr_payments().updateMany(
        { booking_id: booking.id, status: { $in: ['pending_review', 'more_info_requested'] } },
        {
          $set: {
            status: 'rejected',
            admin_notes: 'Verification timeout: payment was not approved before the seat hold expired. Seats released automatically.',
            reviewed_by: 'System (auto-expiry)',
            reviewed_at: nowIso,
          },
        }
      );
      await notifyCustomerOfExpiry(booking, nowIso);
    } catch (err) {
      console.error(
        `QR expiry side-effect failed for booking ${booking.id}:`,
        err instanceof Error ? err.message : 'unknown error'
      );
    }
    bookingIds.push(booking.id);
  }

  return { expired: bookingIds.length, bookingIds };
}

async function notifyCustomerOfExpiry(booking: BookingDoc, nowIso: string): Promise<void> {
  if (!booking.user_id) return;
  const id = await getNextSequenceId('notifications');
  await collections.notifications().insertOne({
    id,
    user_id: booking.user_id,
    booking_id: booking.id,
    channel: 'in_app',
    recipient: String(booking.passenger_phone || ''),
    title: `QR Payment Hold Expired: ${booking.booking_code}`,
    message: 'Your QR payment could not be verified within the 10-minute hold window. The booking was cancelled and seats were released. Please book again if seats are still available.',
    status: 'unread',
    created_at: nowIso,
  });
}

export function mapQrSubmission(row: QrPaymentDoc) {
  return {
    id: row.id,
    bookingId: row.booking_id,
    bookingCode: row.booking_code,
    passengerName: row.passenger_name,
    passengerPhone: row.passenger_phone,
    userId: row.user_id,
    amount: row.amount,
    utrReference: row.utr_reference,
    screenshotUrl: row.screenshot_url || '',
    status: row.status,
    adminNotes: row.admin_notes || '',
    reviewedBy: row.reviewed_by || '',
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at || '',
    expiresAt: row.expires_at || '',
  };
}
