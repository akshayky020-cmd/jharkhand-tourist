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
  DEFAULT_ROLE_PERMISSIONS,
  type AuthedRequest,
} from '../Authentication/auth.ts';
import { mapLocation, mapBus, mapRoute, mapBooking, computeSeatsSubtotal } from '../Database/queries.ts';
import { asyncRoute, rateLimit } from '../Middleware/security.ts';
import { MAX_SEATS_PER_BOOKING, SEAT_LOCK_HOLD_MS } from '../Config/constants.ts';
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
import { publicQrSettings } from '../Services/qrPaymentPolicy.ts';
import { expireOverdueQrBookings } from '../Services/qrPaymentService.ts';
import { isDemoDataVisible } from '../Config/dataPolicy.ts';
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

export function registerPublicRoutes(app: express.Express): void {
  // ---------------- BOOTSTRAP (PUBLIC) ----------------

  app.get('/api/bootstrap', asyncRoute(async (_req, res) => {
    try {
      const [settings, langRows, locationRows, routeRows, allLocations, integrations, qrPayment,
        paymentMethodsStatus, websiteCms, seo, legalDocs] = await Promise.all([
        getSettings(),
        collections.languages().find({ is_active: 1 }).sort({ is_default: -1, name: 1 }).toArray(),
        collections.locations().find({ is_active: 1 }).sort({ city: 1, stand_name: 1 }).toArray(),
        collections.routes().find({ is_active: 1 }).sort({ id: 1 }).toArray(),
        collections.locations().find({}).toArray(),
        getIntegrationStatus(),
        getQrSettings(),
        getPaymentMethodsStatus(),
        getWebsiteCms(),
        getSeoSettings(),
        getLegalDocuments({ includeAll: false }),
      ]);
      const languages = langRows.map((r) => ({
        code: r.code,
        name: r.name,
        nativeName: r.native_name,
        isActive: r.is_active === 1,
        isDefault: r.is_default === 1,
        translations: JSON.parse(r.translations_json || '{}') as Record<string, string>,
      }));
      const demoVisible = isDemoDataVisible();
      const visibleLocations = demoVisible ? locationRows : locationRows.filter((row) => Number(row.is_demo) !== 1);
      const visibleRoutes = demoVisible ? routeRows : routeRows.filter((row) => Number(row.is_demo) !== 1);
      const locationById = new Map(allLocations.map((location) => [location.id, location]));
      const locations = visibleLocations.map(mapLocation);
      const routes = visibleRoutes.map((route) => mapRoute({
        ...route,
        origin_city: locationById.get(route.origin_location_id)?.city || '',
        destination_city: locationById.get(route.destination_location_id)?.city || '',
      }));

      res.json({
        settings,
        languages,
        locations,
        routes,
        integrations,
        qrPayment: publicQrSettings(qrPayment, paymentMethodsStatus.qrEnabled),
        paymentMethodsStatus,
        websiteCms,
        seo,
        legalDocs,
      });
    } catch (err) {
      console.error('Bootstrap error:', err);
      res.status(500).json({ error: 'Failed to load portal data' });
    }
  }));

  // ---------------- PUBLIC LEGAL & COMPLIANCE PAGES ----------------
  app.get('/api/legal', asyncRoute(async (_req, res) => {
    res.json({ legalDocs: await getLegalDocuments({ includeAll: false }) });
  }));

  app.get('/api/legal/:slug', asyncRoute(async (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const meta = await getLegalDocumentMetaBySlug(slug);
    if (!meta) {
      res.status(404).json({ error: 'Legal document not found' });
      return;
    }
    if (meta.status !== 'published') {
      res.json({ unpublished: true, meta });
      return;
    }
    const doc = await getLegalDocumentBySlug(slug, { includeAll: false });
    res.json({ unpublished: false, doc });
  }));

  // ---------------- PUBLIC TRIP SEARCH & SEAT LOCKS (GUESTS ALLOWED) ----------------
  app.get('/api/trips/search', optionalAuth, asyncRoute(async (req: AuthedRequest, res) => {
    try {
      const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
      const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';
      const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
      const busType = typeof req.query.busType === 'string' ? req.query.busType : 'all';
      const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : '';

      if (from && to && from.toLowerCase() === to.toLowerCase()) {
        res.status(400).json({ error: 'Starting location and destination cannot be the same' });
        return;
      }

      const trips = await searchMongoTrips({
        from,
        to,
        date,
        busType,
        sessionId,
        userId: req.authUser?.id ?? null,
      });
      res.json({ trips });
    } catch (err) {
      console.error('Search error:', err);
      res.status(500).json({ error: 'Unable to search buses right now' });
    }
  }));

  app.get('/api/trips/:id', optionalAuth, asyncRoute(async (req: AuthedRequest, res) => {
    try {
      const id = Number(req.params.id);
      const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : '';
      const matches = await searchMongoTrips({
        tripId: id,
        sessionId,
        userId: req.authUser?.id ?? null,
      });
      const trip = matches[0];
      if (!trip) {
        res.status(404).json({ error: 'Trip not found' });
        return;
      }
      res.json({ trip });
    } catch (err) {
      console.error('Trip detail error:', err);
      res.status(500).json({ error: 'Failed to load trip details' });
    }
  }));

  app.post('/api/locks', rateLimit('seat-lock', 90, 10 * 60 * 1000), optionalAuth, asyncRoute(async (req: AuthedRequest, res) => {
    const { tripId, seatNumbers, sessionId } = req.body as {
      tripId?: number;
      seatNumbers?: string[];
      sessionId?: string;
    };
    const cleanSessionId = String(sessionId || '').trim();
    if (!Number.isInteger(tripId) || !cleanSessionId || cleanSessionId.length < 6 || cleanSessionId.length > 100 || !Array.isArray(seatNumbers)) {
      res.status(400).json({ error: 'Valid tripId, sessionId, and seatNumbers are required' });
      return;
    }
    const uniqueSeats = Array.from(new Set(seatNumbers.map((s) => String(s).trim().toUpperCase()).filter(Boolean)));
    if (uniqueSeats.length === 0 || uniqueSeats.length > MAX_SEATS_PER_BOOKING) {
      res.status(400).json({ error: `You can select between 1 and ${MAX_SEATS_PER_BOOKING} seats.` });
      return;
    }

    try {
      const nowIso = new Date().toISOString();
      await collections.seat_locks().deleteMany({ expires_at: { $lte: nowIso } });
      await expireOverdueQrBookings();

      const trip = await collections.trips().findOne({ id: tripId });
      const tripBus = trip ? await collections.buses().findOne({ id: trip.bus_id }) : null;
      const tripRoute = trip ? await collections.routes().findOne({ id: trip.route_id }) : null;
      const today = new Date().toISOString().slice(0, 10);
      if (!trip || !tripBus || !tripRoute || !tripBus.is_active || !tripRoute.is_active || trip.status !== 'scheduled' || trip.journey_date < today) {
        res.status(404).json({ error: 'Trip is not available for seat selection' });
        return;
      }
      if (!isDemoDataVisible() && (Number(trip.is_demo) === 1 || Number(tripBus.is_demo) === 1 || Number(tripRoute.is_demo) === 1)) {
        res.status(404).json({ error: 'Trip is not available for seat selection' });
        return;
      }
      const validSeatSet = new Set(
        (JSON.parse(String(tripBus.seat_layout_json || '[]')) as SeatSpec[]).map((s) => s.number)
      );
      for (const seat of uniqueSeats) {
        if (!validSeatSet.has(seat)) {
          res.status(400).json({ error: `Invalid seat number: ${seat}` });
          return;
        }
      }

      const bookedRows = await collections.bookings().find({
        trip_id: tripId,
        booking_status: { $ne: 'cancelled' },
      }).toArray();
      const bookedSet = new Set<string>();
      for (const br of bookedRows) {
        for (const s of br.seat_numbers || JSON.parse(br.seat_numbers_json || '[]') as string[]) {
          bookedSet.add(s);
        }
      }

      const activeLocks = await collections.seat_locks().find({
        trip_id: tripId,
        expires_at: { $gt: nowIso },
      }).toArray();
      const lockedByOther = new Set(
        activeLocks.filter((l) => l.session_id !== cleanSessionId).map((l) => l.seat_number)
      );

      // Validate before releasing the session's previous locks.
      for (const seat of uniqueSeats) {
        if (bookedSet.has(seat) || lockedByOther.has(seat)) {
          res.status(409).json({ error: `Seat ${seat} is no longer available. Please choose another seat.` });
          return;
        }
      }

      // Release previous locks for this session on this trip only after validation passes.
      await collections.seat_locks().deleteMany({ trip_id: tripId, session_id: cleanSessionId });

      const expiresAt = new Date(Date.now() + SEAT_LOCK_HOLD_MS).toISOString();
      for (const seat of uniqueSeats) {
        const available = await collections.seat_locks().findOne({
          trip_id: tripId,
          seat_number: seat,
          $or: [{ expires_at: { $lte: nowIso } }, { session_id: cleanSessionId }],
        });
        if (available) {
          const updated = await collections.seat_locks().updateOne(
            {
              id: available.id,
              $or: [{ expires_at: { $lte: nowIso } }, { session_id: cleanSessionId }],
            },
            { $set: { user_id: req.authUser?.id ?? null, session_id: cleanSessionId, expires_at: expiresAt } }
          );
          if (updated.matchedCount === 0) {
            await collections.seat_locks().deleteMany({ trip_id: tripId, session_id: cleanSessionId });
            res.status(409).json({ error: `Seat ${seat} was just reserved by another passenger.` });
            return;
          }
        } else {
          try {
            await collections.seat_locks().insertOne({
              id: await getNextSequenceId('seat_locks'),
              trip_id: Number(tripId),
              seat_number: seat,
              user_id: req.authUser?.id ?? null,
              session_id: cleanSessionId,
              expires_at: expiresAt,
            });
          } catch (error) {
            await collections.seat_locks().deleteMany({ trip_id: tripId, session_id: cleanSessionId });
            if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
              res.status(409).json({ error: `Seat ${seat} is no longer available. Please choose another seat.` });
              return;
            }
            throw error;
          }
        }
      }

      res.json({ ok: true, locked: uniqueSeats });
    } catch (err) {
      console.error('Lock error:', err);
      res.status(500).json({ error: 'Unable to lock seats' });
    }
  }));

  // ---------------- PUBLIC SUPPORT & BOOKING INQUIRY ----------------
  app.post('/api/support', rateLimit('support', 20, 15 * 60 * 1000), optionalAuth, asyncRoute(async (req: AuthedRequest, res) => {
    const { name, phone, email, channel, subject, message } = req.body as {
      name?: string;
      phone?: string;
      email?: string;
      channel?: BookingChannel;
      subject?: string;
      message?: string;
    };
    if (!name || !phone || !subject || !message) {
      res.status(400).json({ error: 'Name, phone, subject, and message are required' });
      return;
    }
    const now = new Date().toISOString();
    const ticketId = await getNextSequenceId('support_tickets');
    await collections.support_tickets().insertOne({
      id: ticketId,
      user_id: req.authUser?.id ?? null,
      name: name.trim(),
      phone: phone.trim(),
      email: (email || '').trim(),
      channel: channel || 'website',
      subject: subject.trim(),
      message: message.trim(),
      status: 'open',
      admin_notes: '',
      created_at: now,
    });
    res.json({ ok: true, ticketId });
  }));


  app.get('/api/coupons', asyncRoute(async (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=30');
    const today = new Date().toISOString().slice(0, 10);
    const rows = await collections.coupons().find({ is_active: 1 }).sort({ min_fare: 1 }).toArray();
    res.json({
      coupons: rows.filter((coupon) =>
        (!coupon.start_date || coupon.start_date <= today) &&
        (!coupon.expires_at || coupon.expires_at >= today) &&
        (!coupon.usage_limit || coupon.used_count < coupon.usage_limit)
      ).map((r) => ({
        code: r.code,
        description: r.description,
        discountType: r.discount_type as 'percent' | 'flat',
        discountValue: r.discount_value,
        maxDiscount: r.max_discount,
        minFare: r.min_fare,
        startDate: r.start_date || '',
        expiresAt: r.expires_at || '',
        usageLimit: r.usage_limit || 0,
        usedCount: r.used_count || 0,
        routeId: r.route_id ? Number(r.route_id) : null,
        busId: r.bus_id ? Number(r.bus_id) : null,
      })),
    });
  }));

  app.post('/api/coupons/validate', optionalAuth, asyncRoute(async (req, res) => {
    const { code, tripId, seatNumbers } = req.body as {
      code?: string;
      tripId?: number;
      seatNumbers?: string[];
    };
    if (!code || !tripId || !Array.isArray(seatNumbers) || seatNumbers.length === 0) {
      res.status(400).json({ error: 'Coupon code, tripId, and seat selection are required' });
      return;
    }
    const trip = await collections.trips().findOne({ id: tripId });
    const bus = trip ? await collections.buses().findOne({ id: trip.bus_id }) : null;
    if (!trip || !bus || trip.status !== 'scheduled') {
      res.status(404).json({ error: 'Trip not found or unavailable' });
      return;
    }
    const uniqueSeats = Array.from(new Set(seatNumbers.map((s) => String(s).trim()).filter(Boolean)));
    if (uniqueSeats.length === 0 || uniqueSeats.length > MAX_SEATS_PER_BOOKING) {
      res.status(400).json({ error: `Please select 1 to ${MAX_SEATS_PER_BOOKING} seats.` });
      return;
    }
    const seatLayout = JSON.parse(String(bus.seat_layout_json || '[]')) as SeatSpec[];
    const subtotal = computeSeatsSubtotal(Number(trip.base_fare), seatLayout, uniqueSeats);
    const result = await computeCouponDiscount(code, subtotal, { routeId: trip.route_id, busId: trip.bus_id });
    if (result.error) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      valid: true,
      code: result.code,
      description: result.description,
      subtotal,
      discountAmount: result.discountAmount,
      finalFare: subtotal - result.discountAmount,
    });
  }));
}
