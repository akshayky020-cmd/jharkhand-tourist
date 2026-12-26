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
  isMongoDuplicateKeyError,
  runInMongoTransaction,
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
  DEFAULT_ROLE_PERMISSIONS,
  type AuthedRequest,
} from '../Authentication/auth.ts';
import { mapLocation, mapBus, mapRoute, mapBooking, computeSeatsSubtotal } from '../Database/queries.ts';
import { asyncRoute, rateLimit } from '../Middleware/security.ts';
import { MAX_SEATS_PER_BOOKING } from '../Config/constants.ts';
import { computeQrHoldExpiresAt, isQrHoldExpired, normalizeUtrReference, resolveQrHoldExpiresAt } from '../Services/qrPaymentPolicy.ts';
import { expireOverdueQrBookings, MANUAL_PAYMENT_METHODS } from '../Services/qrPaymentService.ts';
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
import { isDemoDataVisible, isProductionRuntime, isRazorpayLiveApproved } from '../Config/dataPolicy.ts';
import {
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

class BookingTxError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface CancellationQuote {
  eligible: boolean;
  ineligibleReason: string;
  totalFare: number;
  cancellationCharge: number;
  estimatedRefund: number;
  refundEligible: boolean;
  journeyDate: string;
}

export function computeCancellationQuote(
  row: Pick<BookingDoc, 'booking_status' | 'payment_status' | 'total_fare' | 'trip_snapshot_json'>,
  options: { allowPastJourney: boolean; today?: string }
): CancellationQuote {
  const totalFare = Math.max(0, Number(row.total_fare || 0));
  let snap: { journeyDate?: string } = {};
  try {
    snap = JSON.parse(String(row.trip_snapshot_json || '{}')) as { journeyDate?: string };
  } catch {
    snap = {};
  }
  const journeyDate = String(snap.journeyDate || '');
  const today = options.today || new Date().toISOString().slice(0, 10);
  const alreadyCancelled = String(row.booking_status) === 'cancelled';
  const pastJourney = Boolean(journeyDate && journeyDate < today);
  const wasPaid = String(row.payment_status) === 'paid';
  const estimatedRefund = wasPaid ? Math.round(totalFare * 0.9) : 0;
  let ineligibleReason = '';
  if (alreadyCancelled) {
    ineligibleReason = 'This booking is already cancelled.';
  } else if (pastJourney && !options.allowPastJourney) {
    ineligibleReason = 'Past journeys cannot be cancelled online. Please contact support.';
  }
  return {
    eligible: !ineligibleReason,
    ineligibleReason,
    totalFare,
    cancellationCharge: wasPaid ? totalFare - estimatedRefund : 0,
    estimatedRefund,
    refundEligible: wasPaid && estimatedRefund > 0,
    journeyDate,
  };
}

export function registerBookingRoutes(app: express.Express): void {
  app.post('/api/uploads/payment-proof', requireAuth, (req: AuthedRequest, res) => {
    const { filename, dataUrl } = req.body as { filename?: string; dataUrl?: string };
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'Valid image screenshot is required.' });
      return;
    }
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Only PNG, JPG, or WEBP payment screenshots are accepted.' });
      return;
    }
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Screenshot file size must be under 5 MB.' });
      return;
    }
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    if (!hasValidImageMagicBytes(buf, ext)) {
      res.status(400).json({ error: 'File contents do not match the declared PNG/JPG/WEBP image format.' });
      return;
    }
    const safeBase = (filename || 'qr_proof').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
    const outName = `${safeBase}_${req.authUser!.id}_${Date.now()}.${ext}`;
    const outPath = path.resolve(uploadsDir, outName);
    if (!outPath.startsWith(path.resolve(uploadsDir) + path.sep)) {
      res.status(400).json({ error: 'Invalid upload filename' });
      return;
    }
    fs.writeFileSync(outPath, buf);
    res.json({ url: `/uploads/${outName}` });
  });

  // ---------------- PAYMENTS & CUSTOMER BOOKINGS ----------------
  app.post('/api/payments/create-order', rateLimit('payment-order', 30, 15 * 60 * 1000), requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
    if (!(await getPaymentMethodsStatus()).razorpayEnabled) {
      res.status(400).json({ error: 'Online Razorpay payment is currently disabled by administrator.' });
      return;
    }
    const { tripId, seatNumbers, couponCode } = req.body as {
      tripId?: number;
      seatNumbers?: string[];
      couponCode?: string;
    };
    if (!Number.isInteger(tripId) || !Array.isArray(seatNumbers) || seatNumbers.length === 0) {
      res.status(400).json({ error: 'tripId and seatNumbers are required' });
      return;
    }
    const uniqueSeats = Array.from(new Set(seatNumbers.map((s) => String(s).trim().toUpperCase()).filter(Boolean)));
    if (uniqueSeats.length === 0 || uniqueSeats.length > MAX_SEATS_PER_BOOKING) {
      res.status(400).json({ error: `You can book up to ${MAX_SEATS_PER_BOOKING} seats per transaction.` });
      return;
    }
    const trip = await collections.trips().findOne({ id: tripId });
    const bus = trip ? await collections.buses().findOne({ id: trip.bus_id }) : null;
    const route = trip ? await collections.routes().findOne({ id: trip.route_id }) : null;
    const today = new Date().toISOString().slice(0, 10);
    if (!trip || !bus || !route || !bus.is_active || !route.is_active || trip.status !== 'scheduled' || trip.journey_date < today) {
      res.status(404).json({ error: 'Trip not found or unavailable' });
      return;
    }
    if (!isDemoDataVisible() && (Number(trip.is_demo) === 1 || Number(bus.is_demo) === 1 || Number(route.is_demo) === 1)) {
      res.status(404).json({ error: 'Trip not found or unavailable' });
      return;
    }
    if (Number(trip.is_demo) === 1 || Number(bus.is_demo) === 1 || Number(route.is_demo) === 1) {
      res.status(400).json({ error: 'Demo trips cannot be paid online. Use Pay at Boarding for demo inventory.' });
      return;
    }
    const seatLayout = JSON.parse(String(bus.seat_layout_json || '[]')) as SeatSpec[];
    const validSeatSet = new Set(seatLayout.map((s) => s.number));
    for (const s of uniqueSeats) {
      if (!validSeatSet.has(s)) {
        res.status(400).json({ error: `Invalid seat number: ${s}` });
        return;
      }
    }

    const subtotal = computeSeatsSubtotal(Number(trip.base_fare), seatLayout, uniqueSeats);
    const couponRes = await computeCouponDiscount(couponCode, subtotal, { routeId: trip.route_id, busId: trip.bus_id });
    if (couponRes.error) {
      res.status(400).json({ error: couponRes.error });
      return;
    }
    const amount = subtotal - couponRes.discountAmount;
    const rzp = await getActiveRazorpayRuntime();
    if (rzp.isLive && !isRazorpayLiveApproved()) {
      res.status(503).json({ error: 'Live Razorpay payments are not approved for activation yet.' });
      return;
    }
    if (rzp.isLive && !rzp.webhookSecret) {
      res.status(503).json({ error: 'Razorpay live webhook secret is not configured.' });
      return;
    }
    let orderId = `order_${crypto.randomBytes(8).toString('hex')}`;

    if (rzp.isLive) {
      try {
        const auth = Buffer.from(`${rzp.keyId}:${rzp.keySecret}`).toString('base64');
        const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: Math.round(amount * 100),
            currency: 'INR',
            receipt: `jt_${tripId}_${Date.now()}`,
          }),
        });
        if (!rzpRes.ok) {
          res.status(502).json({ error: `Razorpay live order creation failed (HTTP ${rzpRes.status}). Check gateway credentials.` });
          return;
        }
        const rzpData = (await rzpRes.json()) as { id?: string };
        if (!rzpData.id) {
          res.status(502).json({ error: 'Razorpay live order API returned an invalid response.' });
          return;
        }
        orderId = rzpData.id;
      } catch {
        res.status(502).json({ error: 'Unable to reach Razorpay live API from this server.' });
        return;
      }
    }

    const now = new Date().toISOString();

    await collections.payment_orders().insertOne({
      id: await getNextSequenceId('payment_orders'),
      order_id: orderId,
      user_id: req.authUser!.id,
      trip_id: Number(tripId),
      seat_numbers_json: JSON.stringify(uniqueSeats.sort()),
      amount,
      currency: 'INR',
      status: 'created',
      razorpay_payment_id: null,
      created_at: now,
      updated_at: now,
      coupon_code: couponRes.code,
      discount_amount: couponRes.discountAmount,
    });

    res.json({
      orderId,
      amount,
      subtotal,
      discountAmount: couponRes.discountAmount,
      couponCode: couponRes.code,
      amountPaise: amount * 100,
      currency: 'INR',
      keyId: rzp.keyId,
      sandboxMode: !rzp.isLive,
    });
  }));

  app.post('/api/payments/sign-checkout', requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
    const rzp = await getActiveRazorpayRuntime();
    if (rzp.isLive || isProductionRuntime()) {
      res.status(403).json({ error: 'Sandbox checkout signing is disabled in production or when live Razorpay credentials are configured' });
      return;
    }
    const { orderId, paymentId } = req.body as { orderId?: string; paymentId?: string };
    if (!orderId || !paymentId) {
      res.status(400).json({ error: 'orderId and paymentId required' });
      return;
    }
    const order = await collections.payment_orders().findOne({ order_id: orderId });
    if (!order || Number(order.user_id) !== req.authUser!.id || order.status !== 'created') {
      res.status(403).json({ error: 'Invalid or already processed payment order' });
      return;
    }
    const signature = crypto
      .createHmac('sha256', rzp.keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    res.json({ signature });
  }));

  app.get('/api/payments/orders/:orderId/status', requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
    const orderId = String(req.params.orderId || '').trim();
    const order = await collections.payment_orders().findOne({
      order_id: orderId,
      user_id: req.authUser!.id,
    });
    if (!order) {
      res.status(404).json({ error: 'Payment order not found' });
      return;
    }
    const booking = await collections.bookings().findOne({
      razorpay_order_id: orderId,
      user_id: req.authUser!.id,
    });
    const orderStatus = String(order.status || 'created');
    const paymentStatus = booking
      ? String(booking.payment_status || 'pending')
      : orderStatus === 'paid'
      ? 'paid'
      : orderStatus === 'failed'
      ? 'failed'
      : 'pending';
    res.json({
      orderId,
      orderStatus,
      paymentId: order.razorpay_payment_id || (booking?.razorpay_payment_id ? String(booking.razorpay_payment_id) : null),
      paymentStatus,
      bookingStatus: booking ? String(booking.booking_status || 'pending') : null,
      booking: booking ? mapBooking(booking) : null,
      checkedAt: new Date().toISOString(),
    });
  }));

  app.post('/api/payments/razorpay/webhook', asyncRoute(async (req, res) => {
    const sigHeader = req.headers['x-razorpay-signature'];
    const eventIdHeader = req.headers['x-razorpay-event-id'];
    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody;

    if (!sigHeader || typeof sigHeader !== 'string' || !rawBody) {
      res.status(400).json({ error: 'Missing webhook signature or payload' });
      return;
    }

    const webhookSecret = (await getActiveRazorpayRuntime()).webhookSecret;
    if (!webhookSecret) {
      res.status(503).json({ error: 'Webhook secret is not configured on the server' });
      return;
    }
    const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    const a = Buffer.from(sigHeader);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      logSecurityEvent(req, {
        eventType: 'WEBHOOK_SIGNATURE_FAILED',
        severity: 'warning',
        status: 'rejected',
        description: 'Rejected a Razorpay webhook with an invalid signature.',
      });
      res.status(400).json({ error: 'Invalid webhook signature' });
      return;
    }

    const payload = req.body as {
      event?: string;
      payload?: {
        payment?: { entity?: { id?: string; order_id?: string; status?: string; amount?: number; currency?: string } };
        refund?: { entity?: { id?: string; payment_id?: string; amount?: number; status?: string } };
      };
    };
    const eventType = payload.event || 'unknown';
    const eventId =
      (typeof eventIdHeader === 'string' && eventIdHeader) ||
      crypto.createHash('sha256').update(rawBody).digest('hex');

    const already = await collections.webhook_events().findOne({ event_id: eventId });
    if (already?.processed_at) {
      res.json({ ok: true, duplicate: true });
      return;
    }
    if (already) {
      res.status(503).json({ error: 'Webhook event is currently being processed. Please retry.' });
      return;
    }

    const now = new Date().toISOString();
    try {
      await collections.webhook_events().insertOne({
        id: await getNextSequenceId('webhook_events'),
        provider: 'razorpay',
        event_id: eventId,
        event_type: eventType,
        payload_json: rawBody.toString('utf8'),
        processed_at: '',
      });
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        const existing = await collections.webhook_events().findOne({ event_id: eventId });
        if (existing?.processed_at) {
          res.json({ ok: true, duplicate: true });
          return;
        }
        res.status(503).json({ error: 'Webhook event is currently being processed. Please retry.' });
        return;
      }
      throw error;
    }

    try {
      const paymentEntity = payload.payload?.payment?.entity;
      if (eventType === 'payment.captured' && paymentEntity?.order_id && paymentEntity?.id) {
        const order = await collections.payment_orders().findOne({ order_id: paymentEntity.order_id });
        const amountMatches = !order || paymentEntity.amount === undefined ||
          Number(paymentEntity.amount) === Math.round(Number(order.amount) * 100);
        const currencyMatches = !order || !paymentEntity.currency || paymentEntity.currency === String(order.currency || 'INR');
        if (!amountMatches || !currencyMatches) {
          console.error('Razorpay webhook payment/order amount mismatch for order', paymentEntity.order_id);
          logAudit(null, 'WEBHOOK_AMOUNT_MISMATCH', 'payment_order', paymentEntity.order_id, {
            eventId,
            webhookAmount: paymentEntity.amount,
            orderAmount: order?.amount,
          });
        } else {
          await collections.payment_orders().updateOne(
            { order_id: paymentEntity.order_id },
            { $set: { status: 'paid', razorpay_payment_id: paymentEntity.id, updated_at: now } }
          );
          const bookings = await collections.bookings().find({ razorpay_order_id: paymentEntity.order_id }).toArray();
          await collections.bookings().updateMany(
            { razorpay_order_id: paymentEntity.order_id },
            { $set: { payment_status: 'paid', updated_at: now } }
          );
          if (bookings.length) {
            await collections.payments().updateMany(
              { booking_id: { $in: bookings.map((booking) => booking.id) } },
              { $set: { status: 'paid', verified_on_server: 1 } }
            );
          }
        }
      } else if (eventType === 'payment.failed' && paymentEntity?.order_id) {
        await collections.payment_orders().updateOne(
          { order_id: paymentEntity.order_id, status: 'created' },
          { $set: { status: 'failed', updated_at: now } }
        );
      } else if (eventType === 'refund.processed' && payload.payload?.refund?.entity?.payment_id) {
        const refund = payload.payload.refund.entity;
        const paymentId = refund.payment_id!;
        const bookings = await collections.bookings().find({ razorpay_payment_id: paymentId }).toArray();
        const refundAmount = refund.amount !== undefined ? Math.round(Number(refund.amount) / 100) : undefined;
        await collections.bookings().updateMany(
          { razorpay_payment_id: paymentId },
          {
            $set: {
              payment_status: 'refunded',
              refund_status: 'processed',
              ...(refundAmount !== undefined ? { refund_amount: refundAmount } : {}),
              updated_at: now,
            },
          }
        );
        if (bookings.length) {
          await collections.payments().updateMany(
            { booking_id: { $in: bookings.map((booking) => booking.id) } },
            {
              $set: {
                status: 'refunded',
                refund_id: refund.id || null,
                refund_status: 'processed',
                notes: `Refund processed via Razorpay${refund.id ? ` (${refund.id})` : ''}`,
              },
            }
          );
        }
        logAudit(null, 'REFUND_WEBHOOK_PROCESSED', 'payment', paymentId, { eventId, refundId: refund.id, refundAmount });
      } else if (eventType === 'refund.failed' && payload.payload?.refund?.entity?.payment_id) {
        const refund = payload.payload.refund.entity;
        const paymentId = refund.payment_id!;
        await collections.bookings().updateMany(
          { razorpay_payment_id: paymentId },
          { $set: { payment_status: 'refund_pending', refund_status: 'failed', updated_at: now } }
        );
        await collections.payments().updateMany(
          { gateway_ref: paymentId },
          { $set: { refund_id: refund.id || null, refund_status: 'failed', notes: `Razorpay refund failed${refund.id ? ` (${refund.id})` : ''}` } }
        );
        logAudit(null, 'REFUND_WEBHOOK_FAILED', 'payment', paymentId, { eventId, refundId: refund.id });
      }

      await collections.webhook_events().updateOne(
        { event_id: eventId },
        { $set: { processed_at: new Date().toISOString() } }
      );
      logAudit(null, 'RAZORPAY_WEBHOOK_PROCESSED', 'webhook', eventId, { eventType });
      res.json({ ok: true });
    } catch (err) {
      // Release the idempotency lock so Razorpay's retry can process the event.
      await collections.webhook_events().deleteOne({ event_id: eventId, processed_at: '' }).catch(() => undefined);
      throw err;
    }
  }));

  app.post('/api/bookings', rateLimit('booking-create', 30, 15 * 60 * 1000), requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
    const {
      tripId,
      seatNumbers,
      boardingPoint,
      droppingPoint,
      passengerName,
      passengerPhone,
      passengerEmail,
      passengerAge,
      passengerGender,
      paymentMethod,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      utrReference,
      paymentScreenshotUrl,
      couponCode,
      sessionId,
      idempotencyKey,
      policyConsentAccepted,
    } = req.body as {
      tripId?: number;
      seatNumbers?: string[];
      boardingPoint?: string;
      droppingPoint?: string;
      passengerName?: string;
      passengerPhone?: string;
      passengerEmail?: string;
      passengerAge?: number | null;
      passengerGender?: string;
      paymentMethod?: PaymentMethod;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
      utrReference?: string;
      paymentScreenshotUrl?: string;
      couponCode?: string;
      sessionId?: string;
      idempotencyKey?: string;
      policyConsentAccepted?: boolean;
    };

    if (
      !tripId ||
      !Array.isArray(seatNumbers) ||
      seatNumbers.length === 0 ||
      !boardingPoint ||
      !droppingPoint ||
      !passengerName ||
      !passengerPhone ||
      !paymentMethod
    ) {
      res.status(400).json({ error: 'All passenger, seat, boarding, and payment fields are required' });
      return;
    }

    if (policyConsentAccepted !== true) {
      res.status(400).json({
        error: 'Please accept the Terms & Conditions, Privacy Policy, Cancellation Policy, and Refund Policy before confirming.',
      });
      return;
    }

    const cleanPhone = String(passengerPhone || '').replace(/\D/g, '').slice(-10);
    if (passengerName.trim().length < 2 || cleanPhone.length !== 10) {
      res.status(400).json({ error: 'Passenger full name and a valid 10-digit mobile number are required' });
      return;
    }
    const cleanEmail = String(passengerEmail || '').trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid passenger email address' });
      return;
    }
    if (passengerAge !== null && passengerAge !== undefined && String(passengerAge).trim() !== '') {
      const numAge = Number(passengerAge);
      if (!Number.isFinite(numAge) || numAge < 1 || numAge > 110) {
        res.status(400).json({ error: 'Passenger age must be between 1 and 110' });
        return;
      }
    }

    const normalizedSeats = Array.from(new Set(seatNumbers.map((s) => String(s).trim().toUpperCase()).filter(Boolean)));
    if (normalizedSeats.length === 0 || normalizedSeats.length > MAX_SEATS_PER_BOOKING) {
      res.status(400).json({ error: `You can book between 1 and ${MAX_SEATS_PER_BOOKING} seats per booking.` });
      return;
    }
    const rawIdempotencyKey = String(idempotencyKey ?? req.headers['idempotency-key'] ?? '').trim();
    if (rawIdempotencyKey && !/^[A-Za-z0-9_.:-]{8,120}$/.test(rawIdempotencyKey)) {
      res.status(400).json({ error: 'Idempotency key must be 8-120 characters using letters, numbers, or . _ : -' });
      return;
    }
    const cleanIdempotencyKey = rawIdempotencyKey || null;
    if (cleanIdempotencyKey) {
      const replay = await collections.bookings().findOne({
        user_id: req.authUser!.id,
        idempotency_key: cleanIdempotencyKey,
      });
      if (replay) {
        const replaySeats = (replay.seat_numbers || []).slice().sort();
        const requestSeats = normalizedSeats.slice().sort();
        if (Number(replay.trip_id) !== Number(tripId) || JSON.stringify(replaySeats) !== JSON.stringify(requestSeats)) {
          res.status(409).json({ error: 'This idempotency key was already used for a different booking request.' });
          return;
        }
        res.json({ booking: mapBooking(replay), idempotentReplay: true });
        return;
      }
    }
    const onlineMethods: PaymentMethod[] = ['razorpay', 'upi', 'card', 'netbanking', 'wallet'];
    const validCustomerMethods: PaymentMethod[] = [...onlineMethods, 'qr_code', 'bank_transfer', 'pay_at_boarding'];
    if (!validCustomerMethods.includes(paymentMethod)) {
      res.status(400).json({ error: 'Unsupported payment method selected' });
      return;
    }
    const methodsStatus = await getPaymentMethodsStatus();
    const isOnline = onlineMethods.includes(paymentMethod);
    const isQrOrBank = paymentMethod === 'qr_code' || paymentMethod === 'bank_transfer';
    let cleanUtr = String(utrReference || '').trim();
    const rawScreenshotUrl = String(paymentScreenshotUrl || '').trim();
    const cleanScreenshot = sanitizeMediaUrl(paymentScreenshotUrl);
    if (rawScreenshotUrl && !cleanScreenshot) {
      res.status(400).json({ error: 'Payment screenshot URL must be a secure HTTPS URL or an uploaded /uploads/ file.' });
      return;
    }
    const onlineRuntime = isOnline ? await getActiveRazorpayRuntime() : null;

    if (isOnline) {
      if (!methodsStatus.razorpayEnabled || !onlineRuntime) {
        res.status(400).json({ error: 'Online Razorpay payment is currently disabled by administrator.' });
        return;
      }
      if (onlineRuntime.isLive && (!isRazorpayLiveApproved() || !onlineRuntime.webhookSecret)) {
        res.status(503).json({ error: 'Live Razorpay payments are not approved or webhook secret is missing.' });
        return;
      }
      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        res.status(400).json({ error: 'Payment verification parameters missing' });
        return;
      }
      const expectedSig = crypto
        .createHmac('sha256', onlineRuntime.keySecret)
        .update(`${razorpayOrderId}|${razorpayPaymentId}`)
        .digest('hex');
      const a = Buffer.from(razorpaySignature);
      const b = Buffer.from(expectedSig);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(400).json({ error: 'Payment signature verification failed on server' });
        return;
      }
    }

    if (paymentMethod === 'pay_at_boarding' && !methodsStatus.payAtBoardingEnabled) {
      res.status(400).json({ error: 'Pay at Boarding is currently disabled by administrator.' });
      return;
    }

    if (isQrOrBank) {
      const qrSettings = await getQrSettings();
      if (paymentMethod === 'qr_code' && (!methodsStatus.qrEnabled || !qrSettings.enabled || !qrSettings.upiId)) {
        res.status(400).json({ error: 'QR Code payment is currently disabled by administrator.' });
        return;
      }
      if (paymentMethod === 'bank_transfer' && !methodsStatus.bankTransferEnabled) {
        res.status(400).json({ error: 'Bank transfer is currently disabled.' });
        return;
      }
      const utrCheck = normalizeUtrReference(utrReference);
      if (utrCheck.error) {
        res.status(400).json({ error: utrCheck.error });
        return;
      }
      cleanUtr = utrCheck.value;
    }

    try {
      await expireOverdueQrBookings();
      const nowIso = new Date().toISOString();
      await collections.seat_locks().deleteMany({ expires_at: { $lte: nowIso } });

      if (cleanUtr) {
        const normalizedUtr = cleanUtr.toLowerCase();
        const dupBooking = await collections.bookings().findOne({
          utr_reference: { $regex: `^${normalizedUtr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
          booking_status: { $ne: 'cancelled' },
        });
        const dupQr = await collections.qr_payments().findOne({
          utr_reference: { $regex: `^${normalizedUtr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
          status: { $ne: 'rejected' },
        });
        if (dupBooking || dupQr) {
          res.status(409).json({ error: `Transaction / UTR ID "${cleanUtr}" has already been used. Duplicate UTR submissions are blocked.` });
          return;
        }
      }

      const tripRow = await collections.trips().findOne({ id: tripId });
      const tripBus = tripRow ? await collections.buses().findOne({ id: tripRow.bus_id }) : null;
      const tripRoute = tripRow ? await collections.routes().findOne({ id: tripRow.route_id }) : null;
      const todayDate = new Date().toISOString().slice(0, 10);
      if (!tripRow || !tripBus || !tripRoute || !tripBus.is_active || !tripRoute.is_active || tripRow.status !== 'scheduled' || tripRow.journey_date < todayDate) {
        res.status(400).json({ error: 'Selected trip is not available for booking' });
        return;
      }
      if (tripBus.owner_id) {
        const ownerRow = await collections.users().findOne({
          id: Number(tripBus.owner_id),
          role: 'bus_owner',
          auth_provider: { $ne: 'deleted' },
        });
        if (!ownerRow || Number(ownerRow.is_active) !== 1) {
          res.status(400).json({ error: 'Selected trip is not available for booking' });
          return;
        }
      }

      const isDemoTrip =
        Number(tripRow.is_demo) === 1 || Number(tripBus.is_demo) === 1 || Number(tripRoute.is_demo) === 1;
      if (!isDemoDataVisible() && isDemoTrip) {
        res.status(404).json({ error: 'Selected trip is not available for booking' });
        return;
      }
      if (isDemoTrip && paymentMethod !== 'pay_at_boarding') {
        res.status(400).json({
          error: 'This is a demo trip. Only Pay at Boarding is available; no real payment is collected.',
        });
        return;
      }

      const seatLayout = JSON.parse(String(tripBus.seat_layout_json || '[]')) as SeatSpec[];
      const validSeatSet = new Set(seatLayout.map((s) => s.number));
      for (const s of normalizedSeats) {
        if (!validSeatSet.has(s)) {
          res.status(400).json({ error: `Invalid seat number: ${s}` });
          return;
        }
      }

      const rawStops = tripRow.custom_stops_json && tripRow.custom_stops_json.trim().length > 2
        ? JSON.parse(tripRow.custom_stops_json) as RouteStop[]
        : JSON.parse(String(tripRoute.stops_json || '[]')) as RouteStop[];
      const routeStops = [...rawStops].sort((a, b) => a.sequence - b.sequence);
      const findStopIndex = (query: string) => {
        const q = query.trim().toLowerCase();
        return routeStops.findIndex((stop) =>
          `${stop.city} - ${stop.standName}`.trim().toLowerCase() === q ||
          stop.city.trim().toLowerCase() === q ||
          stop.standName.trim().toLowerCase() === q
        );
      };
      const boardingIndex = findStopIndex(String(boardingPoint));
      const droppingIndex = findStopIndex(String(droppingPoint));
      if (boardingIndex < 0 || droppingIndex < 0 || boardingIndex >= droppingIndex) {
        res.status(400).json({ error: 'Boarding and dropping points must be valid route stops in travel order.' });
        return;
      }
      if (routeStops[boardingIndex].boardingAllowed === false || routeStops[droppingIndex].droppingAllowed === false) {
        res.status(400).json({ error: 'Selected boarding or dropping point is not permitted for this trip.' });
        return;
      }

      let verifiedOrderCoupon = '';
      let verifiedOrderDiscount = 0;
      let verifiedOrderAmount: number | null = null;

      if (isOnline) {
        const orderRow = await collections.payment_orders().findOne({ order_id: razorpayOrderId! });
        if (!orderRow) {
          res.status(400).json({ error: 'Payment order not found on server' });
          return;
        }
        if (Number(orderRow.user_id) !== req.authUser!.id || Number(orderRow.trip_id) !== tripId) {
          res.status(403).json({ error: 'Payment order does not match this trip or user' });
          return;
        }
        if (!['created', 'paid'].includes(String(orderRow.status))) {
          res.status(409).json({ error: 'Payment order has already failed or been closed' });
          return;
        }
        if (orderRow.status === 'paid' && orderRow.razorpay_payment_id && orderRow.razorpay_payment_id !== razorpayPaymentId) {
          res.status(409).json({ error: 'Payment order was already settled with a different payment reference' });
          return;
        }
        const orderSeats = (JSON.parse(String(orderRow.seat_numbers_json || '[]')) as string[]).slice().sort();
        const reqSeatsSorted = normalizedSeats.slice().sort();
        if (JSON.stringify(orderSeats) !== JSON.stringify(reqSeatsSorted)) {
          res.status(400).json({ error: 'Seat selection does not match payment order' });
          return;
        }
        const replayBooking = await collections.bookings().findOne({ razorpay_payment_id: razorpayPaymentId! });
        if (replayBooking) {
          if (replayBooking.user_id === req.authUser!.id && cleanIdempotencyKey && replayBooking.idempotency_key === cleanIdempotencyKey) {
            res.json({ booking: mapBooking(replayBooking), idempotentReplay: true });
            return;
          }
          res.status(409).json({ error: 'Duplicate payment reference rejected' });
          return;
        }
        if (onlineRuntime?.isLive) {
          try {
            const auth = Buffer.from(`${onlineRuntime.keyId}:${onlineRuntime.keySecret}`).toString('base64');
            const payRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId!)}`, {
              headers: { Authorization: `Basic ${auth}` },
              signal: AbortSignal.timeout(8000),
            });
            if (!payRes.ok) {
              res.status(502).json({ error: 'Unable to verify the payment with Razorpay right now.' });
              return;
            }
            const paymentData = (await payRes.json()) as {
              id?: string;
              order_id?: string;
              status?: string;
              amount?: number;
              currency?: string;
            };
            if (
              paymentData.id !== razorpayPaymentId ||
              paymentData.order_id !== razorpayOrderId ||
              paymentData.status !== 'captured' ||
              Number(paymentData.amount) !== Math.round(Number(orderRow.amount) * 100) ||
              String(paymentData.currency || '') !== 'INR'
            ) {
              res.status(402).json({ error: 'Razorpay payment is not captured or does not match this order.' });
              return;
            }
          } catch (verifyErr) {
            console.error('Razorpay payment status verification failed:', verifyErr instanceof Error ? verifyErr.message : 'unknown error');
            res.status(502).json({ error: 'Unable to verify the payment with Razorpay right now.' });
            return;
          }
        }
        verifiedOrderCoupon = String(orderRow.coupon_code || '');
        verifiedOrderDiscount = Number(orderRow.discount_amount || 0);
        verifiedOrderAmount = Number(orderRow.amount);
      }

      const existingBookings = await collections.bookings().find({
        trip_id: tripId,
        booking_status: { $ne: 'cancelled' },
      }).toArray();
      const takenSeats = new Set<string>();
      for (const eb of existingBookings) {
        for (const s of eb.seat_numbers || JSON.parse(eb.seat_numbers_json || '[]') as string[]) {
          takenSeats.add(s);
        }
      }

      const otherLocks = await collections.seat_locks().find({
        trip_id: tripId,
        expires_at: { $gt: nowIso },
      }).toArray();
      for (const ol of otherLocks) {
        const isMine =
          (sessionId && ol.session_id === sessionId) ||
          (ol.user_id && Number(ol.user_id) === req.authUser!.id);
        if (!isMine) {
          takenSeats.add(ol.seat_number);
        }
      }

      for (const s of normalizedSeats) {
        if (takenSeats.has(s)) {
          res.status(409).json({ error: `Seat ${s} was just reserved by another passenger.` });
          return;
        }
      }

      const snapshot = await getMongoTripSnapshot(tripId);
      if (!snapshot) {
        res.status(404).json({ error: 'Trip snapshot unavailable' });
        return;
      }
      const subtotalFare = computeSeatsSubtotal(Number(tripRow.base_fare), seatLayout, normalizedSeats);
      let appliedCoupon = verifiedOrderCoupon;
      let discountAmount = verifiedOrderDiscount;
      if (isOnline && verifiedOrderCoupon) {
        const couponCheck = await computeCouponDiscount(verifiedOrderCoupon, subtotalFare, {
          routeId: tripRow.route_id,
          busId: tripRow.bus_id,
        });
        if (couponCheck.error) {
          res.status(409).json({ error: couponCheck.error });
          return;
        }
        discountAmount = couponCheck.discountAmount;
      } else if (!isOnline && couponCode) {
        const couponCheck = await computeCouponDiscount(couponCode, subtotalFare, { routeId: tripRow.route_id, busId: tripRow.bus_id });
        if (couponCheck.error) {
          res.status(400).json({ error: couponCheck.error });
          return;
        }
        appliedCoupon = couponCheck.code;
        discountAmount = couponCheck.discountAmount;
      }
      const totalFare = Math.max(0, subtotalFare - discountAmount);
      if (isOnline && verifiedOrderAmount !== null && verifiedOrderAmount !== totalFare) {
        res.status(409).json({ error: 'Trip fare or coupon discount changed. Please create a fresh payment order.' });
        return;
      }

      if (paymentMethod === 'qr_code') {
        const qrSettings = await getQrSettings();
        if (totalFare < qrSettings.minAmount || (qrSettings.maxAmount > 0 && totalFare > qrSettings.maxAmount)) {
          res.status(400).json({
            error: `QR Code payment is valid for fares between ₹${qrSettings.minAmount} and ₹${qrSettings.maxAmount}.`,
          });
          return;
        }
      }

      const bookingCode = createBookingCode();
      const paymentStatus = isOnline ? 'paid' : 'pending';
      const bookingStatus = isQrOrBank ? 'payment_pending' : 'confirmed';
      const qrVerificationStatus = isQrOrBank ? 'pending_review' : '';
      const qrHoldExpiresAt = isQrOrBank ? computeQrHoldExpiresAt(nowIso) : null;

      const bookingId = await getNextSequenceId('bookings');
      const paymentId = await getNextSequenceId('payments');
      const qrPaymentId = isQrOrBank ? await getNextSequenceId('qr_payments') : null;
      const booking: BookingDoc = {
        id: bookingId,
        booking_code: bookingCode,
        trip_id: tripId,
        user_id: req.authUser!.id,
        channel: 'website',
        passenger_name: passengerName.trim(),
        passenger_phone: cleanPhone,
        passenger_email: cleanEmail,
        passenger_age: passengerAge ?? null,
        passenger_gender: passengerGender || '',
        seat_numbers_json: JSON.stringify(normalizedSeats),
        seat_numbers: normalizedSeats,
        boarding_point: boardingPoint.trim(),
        dropping_point: droppingPoint.trim(),
        total_fare: totalFare,
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        booking_status: bookingStatus,
        razorpay_order_id: razorpayOrderId || null,
        razorpay_payment_id: razorpayPaymentId || null,
        razorpay_signature: razorpaySignature || null,
        trip_snapshot_json: JSON.stringify(snapshot),
        cancellation_reason: null,
        refund_amount: 0,
        created_at: nowIso,
        updated_at: nowIso,
        coupon_code: appliedCoupon,
        discount_amount: discountAmount,
        utr_reference: cleanUtr,
        payment_screenshot_url: cleanScreenshot,
        qr_verification_status: qrVerificationStatus,
        payment_hold_expires_at: qrHoldExpiresAt,
        idempotency_key: cleanIdempotencyKey,
      };

      await runInMongoTransaction(async (session) => {
        // Re-check seats and active locks inside the transaction snapshot to close race windows.
        const txBookings = await collections.bookings().find(
          { trip_id: tripId, booking_status: { $ne: 'cancelled' } },
          { session }
        ).toArray();
        const txTaken = new Set<string>();
        for (const tb of txBookings) {
          for (const s of tb.seat_numbers || []) txTaken.add(s);
        }
        const txLocks = await collections.seat_locks().find(
          { trip_id: tripId, expires_at: { $gt: nowIso } },
          { session }
        ).toArray();
        for (const lock of txLocks) {
          const mine =
            (sessionId && lock.session_id === String(sessionId)) ||
            (lock.user_id && Number(lock.user_id) === req.authUser!.id);
          if (!mine) txTaken.add(lock.seat_number);
        }
        for (const seat of normalizedSeats) {
          if (txTaken.has(seat)) {
            throw new BookingTxError(409, `Seat ${seat} was just reserved by another passenger.`);
          }
        }

        await collections.bookings().insertOne(booking, { session });

        if (appliedCoupon) {
          const couponUpdate = await collections.coupons().updateOne(
            {
              code: appliedCoupon,
              is_active: 1,
              $or: [
                { usage_limit: { $lte: 0 } },
                { usage_limit: { $exists: false } },
                { $expr: { $lt: ['$used_count', '$usage_limit'] } },
              ],
            },
            { $inc: { used_count: 1 } },
            { session }
          );
          if (couponUpdate.matchedCount === 0) {
            throw new BookingTxError(409, `Coupon "${appliedCoupon}" redemption limit was just reached.`);
          }
        }

        if (isOnline && razorpayOrderId) {
          const orderUpdate = await collections.payment_orders().updateOne(
            {
              order_id: razorpayOrderId,
              $or: [
                { status: 'created' },
                { status: 'paid', razorpay_payment_id: razorpayPaymentId || null },
              ],
            },
            { $set: { status: 'paid', razorpay_payment_id: razorpayPaymentId || null, updated_at: nowIso } },
            { session }
          );
          if (orderUpdate.matchedCount === 0) {
            throw new BookingTxError(409, 'Payment order was already processed or failed.');
          }
        }

        await collections.payments().insertOne({
          id: paymentId,
          booking_id: bookingId,
          amount: totalFare,
          currency: 'INR',
          method: paymentMethod,
          gateway_ref: razorpayPaymentId || (isQrOrBank ? cleanUtr || 'QR-PENDING' : 'PAY-AT-BOARDING'),
          status: paymentStatus,
          verified_on_server: isOnline ? 1 : 0,
          notes: isOnline
            ? 'Verified online payment'
            : isQrOrBank
            ? `Awaiting Admin UTR verification (${cleanUtr})`
            : 'Pay at boarding reservation',
          created_at: nowIso,
        }, { session });

        if (isQrOrBank && qrPaymentId !== null) {
          await collections.qr_payments().insertOne({
            id: qrPaymentId,
            booking_id: bookingId,
            booking_code: bookingCode,
            user_id: req.authUser!.id,
            passenger_name: passengerName.trim(),
            passenger_phone: passengerPhone.trim(),
            amount: totalFare,
            utr_reference: cleanUtr,
            screenshot_url: cleanScreenshot,
            status: 'pending_review',
            admin_notes: '',
            reviewed_by: '',
            submitted_at: nowIso,
            reviewed_at: '',
            expires_at: qrHoldExpiresAt || '',
          }, { session });
        }

        await collections.seat_locks().deleteMany(
          { trip_id: tripId, seat_number: { $in: normalizedSeats } },
          { session }
        );
      });

      // Best-effort post-commit side effects; booking/payment state is already atomic.
      try {
        await createNotification({
          userId: req.authUser!.id,
          bookingId,
          channel: 'sms',
          recipient: passengerPhone.trim(),
          title: isQrOrBank ? `Payment Verification Pending: ${bookingCode}` : `Booking Confirmed: ${bookingCode}`,
          message: isQrOrBank
            ? `Seats (${normalizedSeats.join(', ')}) are held on ${snapshot?.busName} for 10 minutes. Your UTR ${cleanUtr} is queued for Admin verification; the booking is NOT confirmed until an authorized admin approves it.`
            : `Your seats (${normalizedSeats.join(', ')}) on ${snapshot?.busName} (${snapshot?.journeyDate} ${snapshot?.departureTime}) are confirmed.`,
        });
        if (passengerEmail) {
          await createNotification({
            userId: req.authUser!.id,
            bookingId,
            channel: 'email',
            recipient: passengerEmail.trim(),
            title: `Digital Ticket ${bookingCode}`,
            message: `Boarding ${boardingPoint} -> Dropping ${droppingPoint}. Fare Rs ${totalFare}.`,
          });
        }
        const versions = await getPublishedPolicyVersionsMap();
        await recordPolicyAcceptance({
          userId: req.authUser!.id,
          bookingId,
          passengerPhone: passengerPhone.trim(),
          context: 'booking_checkout',
          acceptedPolicies: ['terms', 'privacy', 'cancellation', 'refund'],
          policyVersions: {
            terms: versions.terms || 1,
            privacy: versions.privacy || 1,
            cancellation: versions.cancellation || 1,
            refund: versions.refund || 1,
          },
          ipAddress: String(req.headers['x-forwarded-for'] || req.ip || req.socket.remoteAddress || ''),
          userAgent: String(req.headers['user-agent'] || ''),
        });
      } catch (postErr) {
        console.error('Booking post-confirm side effects failed:', postErr instanceof Error ? postErr.message : 'unknown error');
      }

      res.json({ booking: mapBooking(booking) });
    } catch (err) {
      if (err instanceof BookingTxError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      if (isMongoDuplicateKeyError(err)) {
        const errObj = err as { keyPattern?: Record<string, unknown> };
        const keyPattern = errObj.keyPattern || {};
        if (cleanIdempotencyKey && 'idempotency_key' in keyPattern) {
          const replay = await collections.bookings().findOne({
            user_id: req.authUser!.id,
            idempotency_key: cleanIdempotencyKey,
          });
          if (replay) {
            res.json({ booking: mapBooking(replay), idempotentReplay: true });
            return;
          }
        }
        if ('seat_numbers' in keyPattern) {
          res.status(409).json({ error: 'One or more selected seats were just reserved. Please choose different seats.' });
          return;
        }
        if ('razorpay_payment_id' in keyPattern) {
          res.status(409).json({ error: 'Duplicate Razorpay payment reference rejected.' });
          return;
        }
        if ('utr_reference' in keyPattern) {
          res.status(409).json({ error: 'This UTR / transaction reference has already been used.' });
          return;
        }
        if ('booking_code' in keyPattern) {
          res.status(409).json({ error: 'Booking reference collision. Please retry the booking.' });
          return;
        }
        res.status(409).json({ error: 'Duplicate booking request detected.' });
        return;
      }
      console.error('Booking error:', err);
      res.status(500).json({ error: 'Booking failed. Please try again.' });
    }
  }));

  app.post('/api/bookings/:id/qr-resubmit', requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    await expireOverdueQrBookings({ bookingId: id });
    const { utrReference, screenshotUrl } = req.body as { utrReference?: string; screenshotUrl?: string };
    const booking = await collections.bookings().findOne({ id });
    if (!booking) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    if (Number(booking.user_id) !== req.authUser!.id) {
      res.status(403).json({ error: 'Unauthorized' });
      return;
    }
    if (!MANUAL_PAYMENT_METHODS.some((method) => method === booking.payment_method)) {
      res.status(400).json({ error: 'Only QR / bank transfer bookings can resubmit payment verification details.' });
      return;
    }
    if (String(booking.booking_status) === 'cancelled') {
      res.status(400).json({ error: 'Cancelled or expired bookings cannot be resubmitted.' });
      return;
    }
    if (String(booking.payment_status) === 'paid' || String(booking.booking_status) === 'confirmed') {
      res.status(400).json({ error: 'This booking has already been verified and confirmed.' });
      return;
    }
    if (String(booking.booking_status) !== 'payment_pending') {
      res.status(400).json({ error: 'This booking is not awaiting QR payment verification.' });
      return;
    }
    const now = new Date().toISOString();
    const holdExpiresAt = resolveQrHoldExpiresAt(booking);
    if (isQrHoldExpired(holdExpiresAt, now)) {
      await expireOverdueQrBookings({ bookingId: id });
      res.status(400).json({
        error: 'The QR payment verification hold expired and the booking was cancelled. Please place a fresh booking.',
      });
      return;
    }
    const utrCheck = normalizeUtrReference(utrReference);
    if (utrCheck.error) {
      res.status(400).json({ error: utrCheck.error });
      return;
    }
    const cleanUtr = utrCheck.value;
    const rawScreenshotUrl = String(screenshotUrl ?? '').trim();
    const cleanProvidedScreenshot = sanitizeMediaUrl(screenshotUrl);
    if (rawScreenshotUrl && !cleanProvidedScreenshot) {
      res.status(400).json({ error: 'Payment screenshot URL must be a secure HTTPS URL or an uploaded /uploads/ file.' });
      return;
    }
    const escapedUtr = cleanUtr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const dup = await collections.bookings().findOne({
      id: { $ne: id },
      utr_reference: { $regex: `^${escapedUtr}$`, $options: 'i' },
      booking_status: { $ne: 'cancelled' },
    });
    const dupQr = await collections.qr_payments().findOne({
      booking_id: { $ne: id },
      utr_reference: { $regex: `^${escapedUtr}$`, $options: 'i' },
      status: { $ne: 'rejected' },
    });
    if (dup || dupQr) {
      res.status(409).json({ error: 'This UTR reference is already linked to another booking.' });
      return;
    }

    const nextScreenshot =
      screenshotUrl !== undefined ? cleanProvidedScreenshot : String(booking.payment_screenshot_url || '');
    const bookingUpdate = await collections.bookings().updateOne(
      { id, user_id: req.authUser!.id, booking_status: 'payment_pending' },
      {
        $set: {
          utr_reference: cleanUtr,
          payment_screenshot_url: nextScreenshot,
          qr_verification_status: 'pending_review',
          updated_at: now,
        },
      }
    );
    if (bookingUpdate.matchedCount !== 1) {
      res.status(409).json({ error: 'Booking status changed. Please refresh your bookings and retry.' });
      return;
    }
    await collections.qr_payments().updateOne(
      { booking_id: id },
      {
        $set: {
          utr_reference: cleanUtr,
          screenshot_url: nextScreenshot,
          status: 'pending_review',
          submitted_at: now,
          expires_at: holdExpiresAt,
        },
      }
    );
    const updated = await collections.bookings().findOne({ id });
    if (!updated) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    res.json({ booking: mapBooking(updated) });
  }));

  app.get('/api/bookings/mine', requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
    await expireOverdueQrBookings();
    const rows = await collections.bookings().find({ user_id: req.authUser!.id }).sort({ id: -1 }).toArray();
    res.json({ bookings: rows.map((r) => mapBooking(r)) });
  }));

  app.get('/api/bookings/:id/cancellation-preview', requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const row = await collections.bookings().findOne({ id });
    if (!row) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    const isOwner = Number(row.user_id) === req.authUser!.id;
    const userRole = req.authUser!.role;
    const userPerms = req.authUser!.permissions || [];
    const canStaffCancel =
      STAFF_ROLES.includes(userRole) &&
      (userRole === 'super_admin' ||
        userRole === 'admin' ||
        userPerms.includes('all') ||
        userPerms.includes('bookings') ||
        userPerms.includes('cancellations'));
    if (!isOwner && !canStaffCancel) {
      res.status(403).json({ error: 'Unauthorized' });
      return;
    }
    const quote = computeCancellationQuote(row, { allowPastJourney: canStaffCancel });
    res.json({
      bookingId: Number(row.id),
      bookingCode: String(row.booking_code),
      passengerName: String(row.passenger_name || ''),
      seatNumbers: JSON.parse(String(row.seat_numbers_json || '[]')) as string[],
      paymentStatus: String(row.payment_status || 'pending'),
      refundStatus: mapBooking(row).refundStatus,
      ...quote,
    });
  }));

  app.post('/api/bookings/:id/cancel', requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { reason } = req.body as { reason?: string };
    const row = await collections.bookings().findOne({ id });
    if (!row) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    const isOwner = Number(row.user_id) === req.authUser!.id;
    const userRole = req.authUser!.role;
    const userPerms = req.authUser!.permissions || [];
    const canStaffCancel =
      STAFF_ROLES.includes(userRole) &&
      (userRole === 'super_admin' ||
        userRole === 'admin' ||
        userPerms.includes('all') ||
        userPerms.includes('bookings') ||
        userPerms.includes('cancellations'));
    if (!isOwner && !canStaffCancel) {
      res.status(403).json({ error: 'Unauthorized' });
      return;
    }
    if (String(row.booking_status) === 'cancelled') {
      res.status(400).json({ error: 'Booking is already cancelled' });
      return;
    }

    const quote = computeCancellationQuote(row, { allowPastJourney: canStaffCancel });
    if (!quote.eligible) {
      res.status(400).json({ error: quote.ineligibleReason });
      return;
    }

    const now = new Date().toISOString();
    const wasPaid = String(row.payment_status) === 'paid';
    const refundAmount = quote.estimatedRefund;
    const nextPayStatus = wasPaid ? 'refund_pending' : 'failed';
    const nextRefundStatus = wasPaid ? 'pending' : 'not_applicable';
    const cancellationReference = row.cancellation_ref || `CXL-${String(row.booking_code)}`;

    let refundGatewayStatus = wasPaid ? 'manual_or_pending' : 'not_applicable';
    try {
      const qrStatus = ['pending_review', 'more_info_requested'].includes(row.qr_verification_status)
        ? 'rejected'
        : row.qr_verification_status;
      const cancelResult = await collections.bookings().updateOne(
        { id, booking_status: { $ne: 'cancelled' } },
        { $set: {
          booking_status: 'cancelled',
          payment_status: nextPayStatus,
          refund_status: nextRefundStatus,
          cancellation_ref: cancellationReference,
          qr_verification_status: qrStatus,
          cancellation_reason: reason || 'Customer requested cancellation',
          refund_amount: refundAmount,
          updated_at: now,
        } }
      );
      if (cancelResult.matchedCount === 0) {
        res.status(409).json({ error: 'Booking was already cancelled by another request.' });
        return;
      }
      await collections.payments().updateMany(
        { booking_id: id },
        {
          $set: {
            status: nextPayStatus,
            ...(wasPaid ? { refund_status: 'pending' } : {}),
            ...(nextPayStatus === 'failed' ? { verified_on_server: 0 } : {}),
          },
        }
      );
      await collections.qr_payments().updateMany(
        { booking_id: id, status: { $in: ['pending_review', 'more_info_requested'] } },
        { $set: { status: 'rejected', reviewed_at: now } }
      );
      await collections.qr_payments().updateMany(
        { booking_id: id, status: 'rejected', admin_notes: '' },
        { $set: { admin_notes: 'Cancelled prior to verification' } }
      );

      const onlineRefundable =
        wasPaid &&
        Boolean(row.razorpay_payment_id) &&
        ['razorpay', 'upi', 'card', 'netbanking', 'wallet'].includes(String(row.payment_method));
      if (onlineRefundable) {
        const rzp = await getActiveRazorpayRuntime();
        if (rzp.isLive && isRazorpayLiveApproved()) {
          try {
            const auth = Buffer.from(`${rzp.keyId}:${rzp.keySecret}`).toString('base64');
            const refundRes = await fetch(
              `https://api.razorpay.com/v1/payments/${encodeURIComponent(String(row.razorpay_payment_id))}/refund`,
              {
                method: 'POST',
                headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  amount: Math.round(refundAmount * 100),
                  speed: 'normal',
                  notes: {
                    booking_id: String(id),
                    booking_code: String(row.booking_code),
                    reason: String(reason || 'Customer cancellation').slice(0, 200),
                  },
                }),
                signal: AbortSignal.timeout(10000),
              }
            );
            const refundData = (await refundRes.json().catch(() => ({}))) as { id?: string; status?: string; error?: { description?: string } };
            if (!refundRes.ok || !refundData.id) {
              refundGatewayStatus = 'failed';
              await collections.bookings().updateOne(
                { id },
                { $set: { refund_status: 'failed', updated_at: new Date().toISOString() } }
              );
              logAudit(req.authUser, 'RAZORPAY_REFUND_FAILED', 'booking', id, {
                httpStatus: refundRes.status,
                error: refundData.error?.description || 'Refund API rejected request',
                refundAmount,
              });
            } else {
              refundGatewayStatus = refundData.status === 'processed' ? 'processed' : 'pending';
              const gatewayRefundStatus = refundData.status === 'processed' ? 'processed' : 'processing';
              await collections.payments().updateMany(
                { booking_id: id },
                {
                  $set: {
                    refund_id: refundData.id,
                    refund_status: gatewayRefundStatus,
                    notes: `Razorpay refund initiated (${refundData.id})`,
                    ...(refundData.status === 'processed' ? { status: 'refunded' } : {}),
                  },
                }
              );
              await collections.bookings().updateOne(
                { id },
                {
                  $set: {
                    refund_status: gatewayRefundStatus,
                    ...(refundData.status === 'processed' ? { payment_status: 'refunded' } : {}),
                    updated_at: new Date().toISOString(),
                  },
                }
              );
              logAudit(req.authUser, 'RAZORPAY_REFUND_INITIATED', 'booking', id, {
                refundId: refundData.id,
                refundStatus: refundData.status,
                refundAmount,
              });
            }
          } catch (refundErr) {
            refundGatewayStatus = 'failed';
            await collections.bookings().updateOne(
              { id },
              { $set: { refund_status: 'failed', updated_at: new Date().toISOString() } }
            );
            logAudit(req.authUser, 'RAZORPAY_REFUND_FAILED', 'booking', id, {
              error: refundErr instanceof Error ? refundErr.message : 'network error',
              refundAmount,
            });
          }
        } else {
          logAudit(req.authUser, 'REFUND_PENDING_MANUAL', 'booking', id, { refundAmount });
        }
      } else if (wasPaid) {
        logAudit(req.authUser, 'REFUND_PENDING_MANUAL', 'booking', id, { refundAmount, method: row.payment_method });
      }

      await createNotification({
        userId: row.user_id ? Number(row.user_id) : null,
        bookingId: id,
        channel: 'in_app',
        recipient: String(row.passenger_phone),
        title: `Booking Cancelled: ${row.booking_code}`,
        message: wasPaid
          ? refundGatewayStatus === 'processed'
            ? `Cancellation recorded. Refund of Rs ${refundAmount} has been processed by the payment gateway.`
            : `Cancellation recorded. Refund of Rs ${refundAmount} is pending processing.`
          : `Your reservation ${row.booking_code} has been cancelled.`,
      });
    } catch (err) {
      console.error('Cancel booking error:', err);
      res.status(500).json({ error: 'Unable to cancel booking right now.' });
      return;
    }

    logAudit(req.authUser, 'CANCEL_BOOKING', 'booking', id, { reason, refundAmount, refundGatewayStatus });
    const updated = await collections.bookings().findOne({ id });
    if (!updated) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    res.json({
      booking: mapBooking(updated),
      refundGatewayStatus,
      cancellationReference,
    });
  }));

  app.post('/api/bookings/:id/review', requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
    const bookingId = Number(req.params.id);
    const { rating, comment } = req.body as { rating?: number; comment?: string };
    const numericRating = Number(rating);
    if (!Number.isFinite(numericRating) || numericRating < 1 || numericRating > 5) {
      res.status(400).json({ error: 'Rating must be between 1 and 5.' });
      return;
    }

    const booking = await collections.bookings().findOne({ id: bookingId });
    if (!booking) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    if (Number(booking.user_id) !== req.authUser!.id) {
      res.status(403).json({ error: 'You can only review your own journeys.' });
      return;
    }
    if (booking.booking_status === 'cancelled') {
      res.status(400).json({ error: 'Cancelled bookings cannot be reviewed.' });
      return;
    }

    const trip = await collections.trips().findOne({ id: booking.trip_id });
    if (!trip) {
      res.status(404).json({ error: 'Associated coach not found' });
      return;
    }

    const cleanComment = String(comment || '').trim().slice(0, 500);
    const now = new Date().toISOString();
    const existingReview = await collections.bus_reviews().findOne({ booking_id: bookingId, user_id: req.authUser!.id });

    if (existingReview) {
      await collections.bus_reviews().updateOne(
        { id: existingReview.id },
        { $set: { rating: Math.round(numericRating * 10) / 10, comment: cleanComment, created_at: now } }
      );
    } else {
      await collections.bus_reviews().insertOne({
        id: await getNextSequenceId('bus_reviews'),
        bus_id: trip.bus_id,
        user_id: req.authUser!.id,
        booking_id: bookingId,
        reviewer_name: req.authUser!.name || booking.passenger_name,
        rating: Math.round(numericRating * 10) / 10,
        comment: cleanComment,
        created_at: now,
      });
    }

    const reviews = await collections.bus_reviews().find({ bus_id: trip.bus_id }).toArray();
    const avgRating = reviews.length
      ? Math.round((reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length) * 10) / 10
      : null;

    res.json({
      ok: true,
      busId: trip.bus_id,
      rating: avgRating,
      reviewCount: reviews.length,
    });
  }));

  app.get('/api/notifications/mine', requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
    const rows = await collections.notifications().find({ user_id: req.authUser!.id }).sort({ id: -1 }).limit(30).toArray();
    res.json({
      notifications: rows.map((r) => ({
        id: r.id,
        userId: r.user_id ? Number(r.user_id) : null,
        bookingId: r.booking_id ? Number(r.booking_id) : null,
        channel: r.channel,
        recipient: r.recipient,
        title: r.title,
        message: r.message,
        status: r.status,
        createdAt: r.created_at,
      })),
    });
  }));

}
