import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type express from 'express';
import { dataDir, uploadsDir, buildSeatLayout } from '../Database/db.ts';
import {
  collections,
  getMongoClient,
  getNextSequenceId,
  isMongoDuplicateKeyError,
  pingMongo,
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
  ASSIGNABLE_USER_ROLES,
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
  type StoredGateway,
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
  QR_REVIEW_NOTES_MAX,
  evaluateQrReviewAction,
  normalizeQrSettings,
  resolveQrHoldExpiresAt,
} from '../Services/qrPaymentPolicy.ts';
import { expireOverdueQrBookings, mapQrSubmission } from '../Services/qrPaymentService.ts';
import { isProductionRuntime, isRazorpayLiveApproved } from '../Config/dataPolicy.ts';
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
  PaymentGatewayItem,
  PaymentMethod,
  RouteStop,
  SeatSpec,
  TripStatus,
  UserRole,
} from '../Types/domain.ts';

export function registerAdminRoutes(app: express.Express): void {
  // ---------------- ADMIN DASHBOARD APIS (ALL 25 MODULES) ----------------
  app.get('/api/admin/overview', requireAdmin(), asyncRoute(async (_req, res) => {
    await expireOverdueQrBookings();
    const todayStr = new Date().toISOString().slice(0, 10);
    const monthPrefix = todayStr.slice(0, 7);
    const [bookings, buses, routes, trips, users, support, auditLogs] = await Promise.all([
      collections.bookings().find({}).toArray(),
      collections.buses().find({}).toArray(),
      collections.routes().find({}).toArray(),
      collections.trips().find({}).toArray(),
      collections.users().find({ auth_provider: { $ne: 'deleted' } }).toArray(),
      collections.support_tickets().find({}).toArray(),
      collections.audit_logs().find({}).sort({ id: -1 }).limit(10).toArray(),
    ]);
    const validRevenue = bookings.filter((b) => b.payment_status === 'paid' && b.booking_status !== 'cancelled');
    const sumRevenue = (items: BookingDoc[]) => items.reduce((sum, item) => sum + Number(item.total_fare || 0), 0);
    const todayBookings = bookings.filter((b) => b.created_at.slice(0, 10) === todayStr);
    const dailyMap = new Map<string, BookingDoc[]>();
    const monthlyMap = new Map<string, BookingDoc[]>();
    const statusMap = new Map<string, number>();
    const channelMap = new Map<string, BookingDoc[]>();
    for (const booking of bookings) {
      const date = booking.created_at.slice(0, 10);
      const month = booking.created_at.slice(0, 7);
      dailyMap.set(date, [...(dailyMap.get(date) || []), booking]);
      monthlyMap.set(month, [...(monthlyMap.get(month) || []), booking]);
      statusMap.set(booking.booking_status, (statusMap.get(booking.booking_status) || 0) + 1);
      channelMap.set(booking.channel, [...(channelMap.get(booking.channel) || []), booking]);
    }
    const dailyBookings = [...dailyMap.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-14).map(([date, items]) => ({
      date, bookings: items.length,
      revenue: sumRevenue(items.filter((b) => b.payment_status === 'paid' && b.booking_status !== 'cancelled')),
    }));
    const monthlyRevenueSeries = [...monthlyMap.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-6).map(([month, items]) => ({
      month, bookings: items.length,
      revenue: sumRevenue(items.filter((b) => b.payment_status === 'paid' && b.booking_status !== 'cancelled')),
    }));
    const statusDistribution = [...statusMap.entries()].map(([status, count]) => ({ status, count }));
    const channelBreakdown = [...channelMap.entries()].map(([channel, items]) => ({
      channel, count: items.length, revenue: sumRevenue(items),
    }));
    const tripById = new Map(trips.map((trip) => [trip.id, trip]));
    const routeStats = routes.map((route) => {
      const routeTrips = trips.filter((trip) => trip.route_id === route.id);
      const routeBookings = bookings.filter((booking) => routeTrips.some((trip) => trip.id === booking.trip_id));
      return {
        routeName: route.name, routeCode: route.code, bookings: routeBookings.length,
        revenue: sumRevenue(routeBookings.filter((booking) => booking.booking_status !== 'cancelled')),
      };
    });
    const busStats = buses.map((bus) => {
      const busTrips = trips.filter((trip) => trip.bus_id === bus.id);
      const busBookings = bookings.filter((booking) => busTrips.some((trip) => trip.id === booking.trip_id));
      return {
        busName: bus.name, registrationNumber: bus.registration_number, bookings: busBookings.length,
        revenue: sumRevenue(busBookings.filter((booking) => booking.booking_status !== 'cancelled')),
      };
    });
    const popularRoutes = routeStats.sort((a, b) => b.bookings - a.bookings || b.revenue - a.revenue).slice(0, 6);
    const topBuses = busStats.sort((a, b) => b.revenue - a.revenue || b.bookings - a.bookings).slice(0, 6);
    const pendingBookings = bookings.filter((b) => ['pending', 'payment_pending'].includes(b.booking_status));
    const pendingPayments = bookings.filter((b) => b.booking_status !== 'cancelled' &&
      (b.payment_status === 'pending' || b.qr_verification_status === 'pending_review'));
    const recentBookings = [...bookings].sort((a, b) => b.id - a.id).slice(0, 8).map(mapBooking);
    const recentActivities = auditLogs.map((r) => ({
      id: r.id, actorName: r.actor_name, actorRole: r.actor_role, action: r.action,
      entityType: r.entity_type, entityId: r.entity_id, createdAt: r.created_at,
    }));

    res.json({
      kpis: {
        totalRevenue: sumRevenue(validRevenue),
        todayRevenue: sumRevenue(validRevenue.filter((b) => b.created_at.slice(0, 10) === todayStr)),
        monthlyRevenue: sumRevenue(validRevenue.filter((b) => b.created_at.slice(0, 7) === monthPrefix)),
        totalBookings: bookings.length,
        todayBookings: todayBookings.length,
        pendingBookings: pendingBookings.length,
        confirmedBookings: bookings.filter((b) => b.booking_status === 'confirmed').length,
        cancelledBookings: bookings.filter((b) => b.booking_status === 'cancelled').length,
        activeBuses: buses.filter((bus) => bus.is_active === 1).length,
        activeRoutes: routes.filter((route) => route.is_active === 1).length,
        scheduledTrips: trips.filter((trip) => trip.status === 'scheduled').length,
        totalPassengers: users.filter((user) => user.role === 'customer').length,
        pendingPayments: pendingPayments.length,
        refundRequests: bookings.filter((b) => b.payment_status === 'refund_pending').length,
        openSupportTickets: support.filter((ticket) => ticket.status !== 'resolved').length,
      },
      charts: {
        dailyBookings,
        monthlyRevenueSeries,
        statusDistribution,
        popularRoutes,
        topBuses,
      },
      channelBreakdown,
      recentBookings,
      recentActivities,
    });
  }));

  // Module 6 & 7: Locations & Boarding/Dropping Points
  app.get('/api/admin/locations', requireAdminPermission(['routes', 'fleet', 'bookings']), asyncRoute(async (_req, res) => {
    const rows = await collections.locations().find({}).sort({ city: 1, stand_name: 1 }).toArray();
    res.json({ locations: rows.map((r) => mapLocation(r)) });
  }));

  app.post('/api/admin/locations', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const { city, state, standName, landmark, type } = req.body as {
      city?: string;
      state?: string;
      standName?: string;
      landmark?: string;
      type?: 'city' | 'stand';
    };
    if (!city || !state || !standName) {
      res.status(400).json({ error: 'City, state, and bus stand name are required' });
      return;
    }
    const now = new Date().toISOString();
    const row: LocationDoc = {
      id: await getNextSequenceId('locations'),
      city: city.trim(),
      state: state.trim(),
      stand_name: standName.trim(),
      landmark: (landmark || '').trim(),
      type: type || 'stand',
      is_active: 1,
      created_at: now,
    };
    await collections.locations().insertOne(row);
    logAudit(req.authUser, 'CREATE_LOCATION', 'location', row.id, { city, state, standName });
    res.json({ location: mapLocation(row) });
  }));

  app.patch('/api/admin/locations/:id', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = await collections.locations().findOne({ id });
    if (!existing) {
      res.status(404).json({ error: 'Location not found' });
      return;
    }
    const { city, state, standName, landmark, isActive } = req.body as {
      city?: string;
      state?: string;
      standName?: string;
      landmark?: string;
      isActive?: boolean;
    };
    const updates = {
      ...(city !== undefined ? { city } : {}),
      ...(state !== undefined ? { state } : {}),
      ...(standName !== undefined ? { stand_name: standName } : {}),
      ...(landmark !== undefined ? { landmark } : {}),
      ...(isActive !== undefined ? { is_active: isActive ? 1 : 0 } : {}),
    };
    await collections.locations().updateOne({ id }, { $set: updates });
    logAudit(req.authUser, 'UPDATE_LOCATION', 'location', id, { city, standName, isActive });
    const row = { ...existing, ...updates };
    res.json({ location: mapLocation(row) });
  }));

  app.delete('/api/admin/locations/:id', requireAdmin(['super_admin', 'admin']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const route = await collections.routes().findOne({
      is_active: 1,
      $or: [{ origin_location_id: id }, { destination_location_id: id }],
    });
    if (route) {
      res.status(409).json({ error: 'Location is used in an active route. Deactivate it instead.' });
      return;
    }
    await collections.locations().deleteOne({ id });
    logAudit(req.authUser, 'DELETE_LOCATION', 'location', id);
    res.json({ ok: true });
  }));

  // Module 2, 3, 4: Buses, Photos, Registration Numbers
  app.get('/api/admin/buses', requireAdminPermission(['fleet', 'routes', 'trips', 'seats']), asyncRoute(async (_req, res) => {
    const rows = await collections.buses().find({}).sort({ id: -1 }).toArray();
    res.json({ buses: rows.map((r) => mapBus(r)) });
  }));

  app.post('/api/admin/upload-photo', requireAdmin(['super_admin', 'admin', 'manager', 'payment_manager']), (req: AuthedRequest, res) => {
    const { filename, dataUrl } = req.body as { filename?: string; dataUrl?: string };
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'Valid image data URL is required' });
      return;
    }
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Unsupported image format. Use PNG, JPG, or WEBP.' });
      return;
    }
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length > 6 * 1024 * 1024) {
      res.status(400).json({ error: 'Uploaded image must be smaller than 6 MB.' });
      return;
    }
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    if (!hasValidImageMagicBytes(buf, ext)) {
      res.status(400).json({ error: 'Uploaded file contents do not match the declared PNG/JPG/WEBP image signature.' });
      return;
    }
    const safeBase = (filename || 'media_asset').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const outName = `${safeBase}_${Date.now()}.${ext}`;
    const outPath = path.resolve(uploadsDir, outName);
    if (!outPath.startsWith(path.resolve(uploadsDir) + path.sep)) {
      res.status(400).json({ error: 'Invalid upload target path' });
      return;
    }
    fs.writeFileSync(outPath, buf);
    logAudit(req.authUser, 'UPLOAD_MEDIA_ASSET', 'media', outName);
    res.json({ url: `/uploads/${outName}` });
  });

  app.post('/api/admin/buses', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const {
      name,
      operatorName,
      registrationNumber,
      busType,
      seatConfig,
      totalSeats,
      amenities,
      photos,
      driverName,
      driverPhone,
      hideDriverUntilBooked,
      contactPhone,
      isPrimo,
      onTimeGuarantee,
    } = req.body as {
      name?: string;
      operatorName?: string;
      registrationNumber?: string;
      busType?: BusType;
      seatConfig?: '2+1' | '2+2';
      totalSeats?: number;
      amenities?: string[];
      photos?: string[];
      driverName?: string;
      driverPhone?: string;
      hideDriverUntilBooked?: boolean;
      contactPhone?: string;
      isPrimo?: boolean;
      onTimeGuarantee?: boolean;
    };
    const validBusTypes: BusType[] = [
      'Volvo Multi-Axle AC Sleeper',
      'AC Sleeper',
      'AC Seater + Sleeper',
      'AC Seater',
      'Non-AC Sleeper',
      'Non-AC Seater + Sleeper',
      'Non-AC Seater',
    ];
    const seatCount = Number(totalSeats);
    if (!name || !registrationNumber || !busType || !Number.isFinite(seatCount) || seatCount < 12 || seatCount > 60) {
      res.status(400).json({ error: 'Bus name, registration number, type, and total seats (12-60) are required' });
      return;
    }
    if (!validBusTypes.includes(busType)) {
      res.status(400).json({ error: 'Unsupported bus type specified' });
      return;
    }
    const cfg: '2+1' | '2+2' = seatConfig === '2+2' ? '2+2' : '2+1';
    try {
      const now = new Date().toISOString();
      const settings = await getSettings();
      const row: BusDoc = {
        id: await getNextSequenceId('buses'),
        name: name.trim(),
        operator_name: (operatorName || settings.companyName || 'Jharkhand Tourist').trim(),
        registration_number: registrationNumber.trim().toUpperCase(),
        bus_type: busType,
        seat_config: cfg,
        total_seats: Number(totalSeats),
        seat_layout_json: JSON.stringify(buildSeatLayout(busType, Number(totalSeats), cfg)),
        amenities_json: JSON.stringify(amenities || ['AC', 'Charging Point']),
        photos_json: JSON.stringify(Array.isArray(photos) && photos.length
          ? photos.map((photo) => sanitizeMediaUrl(photo)).filter(Boolean)
          : ['/src/assets/images/bus_volvo_sleeper_1795159782213.jpg']),
        driver_name: (driverName || '').trim(),
        driver_phone: (driverPhone || '').trim(),
        hide_driver_until_booked: hideDriverUntilBooked === false ? 0 : 1,
        contact_phone: (contactPhone || settings.supportPhone).trim(),
        is_primo: isPrimo ? 1 : 0,
        on_time_guarantee: onTimeGuarantee ? 1 : 0,
        is_active: 1,
        created_at: now,
      };
      await collections.buses().insertOne(row);
      logAudit(req.authUser, 'CREATE_BUS', 'bus', row.id, { registrationNumber });
      res.json({ bus: mapBus(row) });
    } catch (err) {
      console.error('Create bus error:', err);
      res.status(400).json({ error: 'Registration number already exists or invalid bus fields' });
    }
  }));

  app.patch('/api/admin/buses/:id', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = await collections.buses().findOne({ id });
    if (!existing) {
      res.status(404).json({ error: 'Bus not found' });
      return;
    }
    const body = req.body as Partial<{
      name: string;
      operatorName: string;
      registrationNumber: string;
      busType: BusType;
      seatConfig: '2+1' | '2+2';
      totalSeats: number;
      amenities: string[];
      photos: string[];
      driverName: string;
      driverPhone: string;
      hideDriverUntilBooked: boolean;
      contactPhone: string;
      isPrimo: boolean;
      onTimeGuarantee: boolean;
      isActive: boolean;
    }>;

    const nextType = body.busType ?? (String(existing.bus_type) as BusType);
    const nextSeats = body.totalSeats ?? Number(existing.total_seats);
    const nextCfg: '2+1' | '2+2' = body.seatConfig ?? (String(existing.seat_config || '2+1') === '2+2' ? '2+2' : '2+1');
    const shouldRebuildLayout = body.busType !== undefined || body.totalSeats !== undefined || body.seatConfig !== undefined;
    const updates: Partial<BusDoc> = {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.operatorName !== undefined ? { operator_name: body.operatorName } : {}),
      ...(body.registrationNumber !== undefined ? { registration_number: body.registrationNumber.trim().toUpperCase() } : {}),
      bus_type: nextType,
      seat_config: nextCfg,
      total_seats: nextSeats,
      ...(shouldRebuildLayout ? { seat_layout_json: JSON.stringify(buildSeatLayout(nextType, nextSeats, nextCfg)) } : {}),
      ...(body.amenities !== undefined ? { amenities_json: JSON.stringify(body.amenities) } : {}),
      ...(body.photos !== undefined ? { photos_json: JSON.stringify(body.photos.map(sanitizeMediaUrl).filter(Boolean)) } : {}),
      ...(body.driverName !== undefined ? { driver_name: body.driverName } : {}),
      ...(body.driverPhone !== undefined ? { driver_phone: body.driverPhone } : {}),
      ...(body.hideDriverUntilBooked !== undefined ? { hide_driver_until_booked: body.hideDriverUntilBooked ? 1 : 0 } : {}),
      ...(body.contactPhone !== undefined ? { contact_phone: body.contactPhone } : {}),
      ...(body.isPrimo !== undefined ? { is_primo: body.isPrimo ? 1 : 0 } : {}),
      ...(body.onTimeGuarantee !== undefined ? { on_time_guarantee: body.onTimeGuarantee ? 1 : 0 } : {}),
      ...(body.isActive !== undefined ? { is_active: body.isActive ? 1 : 0 } : {}),
    };
    await collections.buses().updateOne({ id }, { $set: updates });
    logAudit(req.authUser, 'UPDATE_BUS', 'bus', id, body as Record<string, unknown>);
    const row = { ...existing, ...updates };
    res.json({ bus: mapBus(row) });
  }));

  app.delete('/api/admin/buses/:id', requireAdmin(['super_admin', 'admin']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const trips = await collections.trips().countDocuments({ bus_id: id, status: 'scheduled' });
    const hasBooking = await collections.bookings().countDocuments({
      trip_id: { $in: (await collections.trips().find({ bus_id: id }).project({ id: 1 }).toArray()).map((trip) => trip.id) },
    });
    if (trips || hasBooking) {
      res.status(409).json({ error: 'Bus has scheduled trips or bookings. Deactivate it instead.' });
      return;
    }
    await collections.buses().deleteOne({ id });
    logAudit(req.authUser, 'DELETE_BUS', 'bus', id);
    res.json({ ok: true });
  }));

  // Module 5: Routes & Stop Sequences
  app.get('/api/admin/routes', requireAdminPermission(['routes', 'fleet', 'trips', 'coupons']), asyncRoute(async (_req, res) => {
    const [rows, locations] = await Promise.all([
      collections.routes().find({}).sort({ id: -1 }).toArray(),
      collections.locations().find({}).toArray(),
    ]);
    const locationById = new Map(locations.map((location) => [location.id, location]));
    res.json({ routes: rows.map((r) => mapRoute({
      ...r,
      origin_city: locationById.get(r.origin_location_id)?.city || '',
      destination_city: locationById.get(r.destination_location_id)?.city || '',
    })) });
  }));

  app.post('/api/admin/routes', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const { name, code, stops, distanceKm } = req.body as {
      name?: string;
      code?: string;
      stops?: RouteStop[];
      distanceKm?: number;
    };
    if (!name || !code || !Array.isArray(stops) || stops.length < 2) {
      res.status(400).json({ error: 'Route name, unique code, and at least 2 stops are required' });
      return;
    }
    const sorted = [...stops].sort((a, b) => a.sequence - b.sequence);
    const originLocationId = sorted[0].locationId;
    const destinationLocationId = sorted[sorted.length - 1].locationId;
    const now = new Date().toISOString();
    try {
      const row: RouteDoc = {
        id: await getNextSequenceId('routes'),
        name: name.trim(),
        code: code.trim().toUpperCase(),
        origin_location_id: originLocationId,
        destination_location_id: destinationLocationId,
        stops_json: JSON.stringify(sorted),
        distance_km: Number(distanceKm || 0),
        is_active: 1,
        created_at: now,
      };
      await collections.routes().insertOne(row);
      logAudit(req.authUser, 'CREATE_ROUTE', 'route', row.id, { code, stopsCount: sorted.length });
      const [origin, destination] = await Promise.all([
        collections.locations().findOne({ id: originLocationId }),
        collections.locations().findOne({ id: destinationLocationId }),
      ]);
      res.json({ route: mapRoute({ ...row, origin_city: origin?.city || '', destination_city: destination?.city || '' }) });
    } catch {
      res.status(400).json({ error: 'Route code already exists or invalid location reference' });
    }
  }));

  app.patch('/api/admin/routes/:id', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = await collections.routes().findOne({ id });
    if (!existing) {
      res.status(404).json({ error: 'Route not found' });
      return;
    }
    const { name, stops, distanceKm, isActive } = req.body as {
      name?: string;
      stops?: RouteStop[];
      distanceKm?: number;
      isActive?: boolean;
    };
    const nextStops = stops ? [...stops].sort((a, b) => a.sequence - b.sequence) : (JSON.parse(String(existing.stops_json)) as RouteStop[]);
    const originLocationId = nextStops[0]?.locationId ?? Number(existing.origin_location_id);
    const destinationLocationId = nextStops[nextStops.length - 1]?.locationId ?? Number(existing.destination_location_id);
    const originCity = nextStops[0]?.city ?? String(existing.origin_city || '');
    const destinationCity = nextStops[nextStops.length - 1]?.city ?? String(existing.destination_city || '');

    const updates: Partial<RouteDoc> = {
      ...(name !== undefined ? { name } : {}),
      origin_location_id: originLocationId,
      destination_location_id: destinationLocationId,
      origin_city: originCity,
      destination_city: destinationCity,
      stops_json: JSON.stringify(nextStops),
      ...(distanceKm !== undefined ? { distance_km: distanceKm } : {}),
      ...(isActive !== undefined ? { is_active: isActive ? 1 : 0 } : {}),
    };
    await collections.routes().updateOne({ id }, { $set: updates });
    logAudit(req.authUser, 'UPDATE_ROUTE', 'route', id, { name, isActive });
    const [origin, destination] = await Promise.all([
      collections.locations().findOne({ id: originLocationId }),
      collections.locations().findOne({ id: destinationLocationId }),
    ]);
    res.json({ route: mapRoute({
      ...existing, ...updates,
      origin_city: origin?.city || '',
      destination_city: destination?.city || '',
    }) });
  }));

  app.delete('/api/admin/routes/:id', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = await collections.routes().findOne({ id });
    if (!existing) {
      res.status(404).json({ error: 'Route not found' });
      return;
    }
    const hasTrips = await collections.trips().countDocuments({ route_id: id });
    if (hasTrips > 0) {
      res.status(409).json({ error: 'Route has scheduled trips. Deactivate it instead so schedules remain intact.' });
      return;
    }
    await collections.routes().deleteOne({ id });
    logAudit(req.authUser, 'DELETE_ROUTE', 'route', id);
    res.json({ ok: true });
  }));

  // Module 8, 9, 10, 11: Trip Management, Schedules, Fares, Seat Control & Passenger Notifications
  app.get('/api/admin/trips', requireAdminPermission(['routes', 'fleet', 'trips', 'seats', 'bookings']), asyncRoute(async (_req, res) => {
    const trips = await searchMongoTrips({ includeInactive: true });
    res.json({ trips });
  }));

  app.post('/api/admin/trips', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const {
      busId,
      routeId,
      journeyDate,
      departureTime,
      arrivalTime,
      durationText,
      baseFare,
      originalFare,
      customOriginCity,
      customDestinationCity,
      customStops,
    } = req.body as {
      busId?: number;
      routeId?: number;
      journeyDate?: string;
      departureTime?: string;
      arrivalTime?: string;
      durationText?: string;
      baseFare?: number;
      originalFare?: number;
      customOriginCity?: string;
      customDestinationCity?: string;
      customStops?: RouteStop[];
    };

    if (!busId || !routeId || !journeyDate || !departureTime || !arrivalTime || !baseFare) {
      res.status(400).json({ error: 'Bus, route, date, times, and fare are required' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(journeyDate.trim()) || Number(baseFare) <= 0) {
      res.status(400).json({ error: 'Valid journey date (YYYY-MM-DD) and positive base fare are required' });
      return;
    }
    if (!await collections.buses().findOne({ id: busId })) {
      res.status(404).json({ error: 'Selected bus does not exist' });
      return;
    }
    if (!await collections.routes().findOne({ id: routeId })) {
      res.status(404).json({ error: 'Selected route does not exist' });
      return;
    }

    const now = new Date().toISOString();
    const newId = await getNextSequenceId('trips');
    const tripDocument: TripDoc = {
      id: newId, bus_id: busId, route_id: routeId, journey_date: journeyDate,
      departure_time: departureTime, arrival_time: arrivalTime,
      duration_text: durationText || '12h 00m', base_fare: Number(baseFare),
      custom_origin_city: customOriginCity || '', custom_destination_city: customDestinationCity || '',
      custom_stops_json: customStops ? JSON.stringify(customStops) : '',
      status: 'scheduled', created_at: now, updated_at: now, original_fare: Number(originalFare || 0),
    };
    await collections.trips().insertOne(tripDocument);
    logAudit(req.authUser, 'CREATE_TRIP', 'trip', newId, { journeyDate, baseFare });
    const trip = (await searchMongoTrips({ tripId: newId, includeInactive: true }))[0];
    res.json({ trip });
  }));

  app.patch('/api/admin/trips/:id', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = await collections.trips().findOne({ id });
    if (!existing) {
      res.status(404).json({ error: 'Trip not found' });
      return;
    }

    const body = req.body as Partial<{
      busId: number;
      routeId: number;
      journeyDate: string;
      departureTime: string;
      arrivalTime: string;
      durationText: string;
      baseFare: number;
      originalFare: number;
      customOriginCity: string;
      customDestinationCity: string;
      customStops: RouteStop[];
      status: string;
      notifyPassengers: boolean;
    }>;

    if (body.status !== undefined && !['scheduled', 'departed', 'completed', 'cancelled'].includes(body.status)) {
      res.status(400).json({ error: 'Invalid trip status' });
      return;
    }
    if (body.baseFare !== undefined && Number(body.baseFare) <= 0) {
      res.status(400).json({ error: 'Base fare must be greater than zero' });
      return;
    }
    if (body.busId !== undefined && !await collections.buses().findOne({ id: body.busId })) {
      res.status(404).json({ error: 'Selected bus does not exist' });
      return;
    }
    if (body.routeId !== undefined && !await collections.routes().findOne({ id: body.routeId })) {
      res.status(404).json({ error: 'Selected route does not exist' });
      return;
    }

    const now = new Date().toISOString();
    const updates: Partial<TripDoc> = {
      ...(body.busId !== undefined ? { bus_id: body.busId } : {}),
      ...(body.routeId !== undefined ? { route_id: body.routeId } : {}),
      ...(body.journeyDate !== undefined ? { journey_date: body.journeyDate } : {}),
      ...(body.departureTime !== undefined ? { departure_time: body.departureTime } : {}),
      ...(body.arrivalTime !== undefined ? { arrival_time: body.arrivalTime } : {}),
      ...(body.durationText !== undefined ? { duration_text: body.durationText } : {}),
      ...(body.baseFare !== undefined ? { base_fare: body.baseFare } : {}),
      ...(body.originalFare !== undefined ? { original_fare: body.originalFare } : {}),
      ...(body.customOriginCity !== undefined ? { custom_origin_city: body.customOriginCity } : {}),
      ...(body.customDestinationCity !== undefined ? { custom_destination_city: body.customDestinationCity } : {}),
      ...(body.customStops !== undefined ? { custom_stops_json: JSON.stringify(body.customStops) } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      updated_at: now,
    };
    await collections.trips().updateOne({ id }, { $set: updates });

    // Automatically notify confirmed passengers if schedule/route/status changed
    const scheduleChanged =
      (body.departureTime && body.departureTime !== existing.departure_time) ||
      (body.journeyDate && body.journeyDate !== existing.journey_date) ||
      (body.routeId && body.routeId !== existing.route_id) ||
      (body.status && body.status !== existing.status) ||
      body.customStops !== undefined;

    if (scheduleChanged || body.notifyPassengers) {
      const affected = await collections.bookings().find({
        trip_id: id,
        booking_status: 'confirmed',
      }).toArray();

      for (const bk of affected) {
        await createNotification({
          userId: bk.user_id,
          bookingId: bk.id,
          channel: 'sms',
          recipient: bk.passenger_phone,
          title: `Schedule Update for Booking ${bk.booking_code}`,
          message: `Your trip schedule was updated (Date: ${body.journeyDate ?? existing.journey_date}, Dep: ${body.departureTime ?? existing.departure_time}, Status: ${body.status ?? existing.status}). Original booking details remain preserved in your ticket.`,
        });
      }
    }

    logAudit(req.authUser, 'UPDATE_TRIP', 'trip', id, body as Record<string, unknown>);
    const trip = (await searchMongoTrips({ tripId: id, includeInactive: true }))[0];
    res.json({ trip });
  }));

  app.delete('/api/admin/trips/:id', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = await collections.trips().findOne({ id });
    if (!existing) {
      res.status(404).json({ error: 'Trip not found' });
      return;
    }
    const hasBookings = await collections.bookings().countDocuments({ trip_id: id });
    if (hasBookings > 0) {
      res.status(409).json({ error: 'Trip has existing bookings. Mark its status as cancelled instead so passenger tickets remain intact.' });
      return;
    }
    await collections.trips().deleteOne({ id });
    logAudit(req.authUser, 'DELETE_TRIP', 'trip', id);
    res.json({ ok: true });
  }));

  app.post('/api/admin/trips/:id/seat-lock', requireAdminPermission(['seats', 'fleet', 'trips']), asyncRoute(async (req: AuthedRequest, res) => {
    const tripId = Number(req.params.id);
    const { seatNumber, action } = req.body as { seatNumber?: string; action?: 'lock' | 'unlock' };
    if (!seatNumber || !action) {
      res.status(400).json({ error: 'seatNumber and action (lock/unlock) required' });
      return;
    }
    if (action === 'unlock') {
      await collections.seat_locks().deleteOne({ trip_id: tripId, seat_number: seatNumber });
    } else {
      const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      const existing = await collections.seat_locks().findOne({ trip_id: tripId, seat_number: seatNumber });
      if (existing) {
        await collections.seat_locks().updateOne(
          { id: existing.id },
          { $set: { session_id: 'admin-manual-hold', user_id: req.authUser!.id, expires_at: expiresAt } }
        );
      } else {
        await collections.seat_locks().insertOne({
          id: await getNextSequenceId('seat_locks'),
          trip_id: tripId,
          seat_number: seatNumber,
          user_id: req.authUser!.id,
          session_id: 'admin-manual-hold',
          expires_at: expiresAt,
        });
      }
    }
    logAudit(req.authUser, `ADMIN_SEAT_${action.toUpperCase()}`, 'trip', tripId, { seatNumber });
    res.json({ ok: true });
  }));

  // Modules 12-15 & 18: Bookings (Website, WhatsApp, Phone, Email, Refunds)
  app.get('/api/admin/bookings', requireAdminPermission(['bookings', 'cancellations', 'refunds', 'passengers', 'qr']), asyncRoute(async (req, res) => {
    await expireOverdueQrBookings();
    const channel = typeof req.query.channel === 'string' ? req.query.channel : '';
    const rows = await collections.bookings().find(channel ? { channel } : {}).sort({ id: -1 }).toArray();
    res.json({ bookings: rows.map((r) => mapBooking(r)) });
  }));

  app.post('/api/admin/bookings', requireAdminPermission(['bookings']), asyncRoute(async (req: AuthedRequest, res) => {
    const {
      tripId,
      channel,
      passengerName,
      passengerPhone,
      passengerEmail,
      seatNumbers,
      boardingPoint,
      droppingPoint,
      paymentMethod,
      paymentStatus,
    } = req.body as {
      tripId?: number;
      channel?: BookingChannel;
      passengerName?: string;
      passengerPhone?: string;
      passengerEmail?: string;
      seatNumbers?: string[];
      boardingPoint?: string;
      droppingPoint?: string;
      paymentMethod?: PaymentMethod;
      paymentStatus?: 'pending' | 'paid';
    };

    const normalizedSeats = Array.isArray(seatNumbers)
      ? Array.from(new Set(seatNumbers.map((s) => String(s).trim().toUpperCase()).filter(Boolean)))
      : [];
    if (!tripId || !passengerName || !passengerPhone || normalizedSeats.length === 0) {
      res.status(400).json({ error: 'Trip, passenger name, phone, and valid seat numbers are required' });
      return;
    }

    try {
      const now = new Date().toISOString();
      await collections.seat_locks().deleteMany({ expires_at: { $lte: now } });
      const tripRow = await collections.trips().findOne({ id: tripId });
      const tripBus = tripRow ? await collections.buses().findOne({ id: tripRow.bus_id }) : null;
      if (!tripRow || !tripBus) {
        res.status(404).json({ error: 'Trip not found' });
        return;
      }

      const validSeats = new Set(
        (JSON.parse(String(tripBus.seat_layout_json || '[]')) as SeatSpec[]).map((s) => s.number)
      );
      for (const s of normalizedSeats) {
        if (!validSeats.has(s)) {
          res.status(400).json({ error: `Invalid seat number: ${s}` });
          return;
        }
      }

      const existing = await collections.bookings().find({
        trip_id: tripId, booking_status: { $ne: 'cancelled' },
      }).toArray();
      const taken = new Set<string>();
      for (const eb of existing) {
        for (const s of eb.seat_numbers || JSON.parse(eb.seat_numbers_json || '[]') as string[]) taken.add(s);
      }
      for (const s of normalizedSeats) {
        if (taken.has(s)) {
          res.status(409).json({ error: `Seat ${s} is already booked` });
          return;
        }
      }

      const snapshot = await getMongoTripSnapshot(tripId);
      if (!snapshot) {
        res.status(404).json({ error: 'Trip snapshot unavailable' });
        return;
      }
      const seatLayout = JSON.parse(String(tripBus.seat_layout_json || '[]')) as SeatSpec[];
      const totalFare = computeSeatsSubtotal(Number(tripRow.base_fare), seatLayout, normalizedSeats);
      const bookingCode = createBookingCode();
      const pStatus = paymentStatus || 'paid';
      const bookingId = await getNextSequenceId('bookings');
      const booking: BookingDoc = {
        id: bookingId,
        booking_code: bookingCode,
        trip_id: tripId,
        user_id: null,
        channel: channel || 'phone',
        passenger_name: passengerName.trim(),
        passenger_phone: passengerPhone.trim(),
        passenger_email: (passengerEmail || '').trim(),
        passenger_age: null,
        passenger_gender: '',
        seat_numbers_json: JSON.stringify(normalizedSeats),
        seat_numbers: normalizedSeats,
        boarding_point: boardingPoint || `${snapshot.originCity} Main Stand`,
        dropping_point: droppingPoint || `${snapshot.destinationCity} Terminal`,
        total_fare: totalFare,
        payment_method: paymentMethod || 'cash',
        payment_status: pStatus,
        booking_status: 'confirmed',
        razorpay_order_id: null,
        razorpay_payment_id: null,
        razorpay_signature: null,
        trip_snapshot_json: JSON.stringify(snapshot),
        cancellation_reason: null,
        refund_amount: 0,
        created_at: now,
        updated_at: now,
        coupon_code: '',
        discount_amount: 0,
        utr_reference: '',
        payment_screenshot_url: '',
        qr_verification_status: '',
      };
      await runInMongoTransaction(async (session) => {
        await collections.bookings().insertOne(booking, { session });
        await collections.payments().insertOne({
          id: await getNextSequenceId('payments'),
          booking_id: bookingId,
          amount: totalFare,
          currency: 'INR',
          method: paymentMethod || 'cash',
          gateway_ref: `${(channel || 'phone').toUpperCase()}-${bookingCode}`,
          status: pStatus,
          verified_on_server: 1,
          notes: `Manual ${channel || 'phone'} booking by ${req.authUser!.name}`,
          created_at: now,
        }, { session });
        await collections.seat_locks().deleteMany({ trip_id: tripId, seat_number: { $in: normalizedSeats } }, { session });
      });

      await createNotification({
        bookingId,
        channel: channel === 'whatsapp' ? 'whatsapp' : 'sms',
        recipient: passengerPhone.trim(),
        title: `Manual Booking Confirmed: ${bookingCode}`,
        message: `Seats ${normalizedSeats.join(', ')} booked via ${channel || 'phone'}. Bus: ${snapshot?.busName} on ${snapshot?.journeyDate}.`,
      });

      logAudit(req.authUser, 'ADMIN_MANUAL_BOOKING', 'booking', bookingId, { channel, bookingCode, seatNumbers: normalizedSeats });
      res.json({ booking: mapBooking(booking) });
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        res.status(409).json({ error: 'One or more selected seats were just booked by another request. Please refresh and try again.' });
        return;
      }
      console.error('Manual booking error:', err);
      res.status(500).json({ error: 'Failed to create manual booking' });
    }
  }));

  app.patch('/api/admin/bookings/:id', requireAdminPermission(['bookings', 'cancellations', 'refunds', 'payments']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = await collections.bookings().findOne({ id });
    if (!existing) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    const { paymentStatus, bookingStatus, refundAmount, cancellationReason } = req.body as {
      paymentStatus?: string;
      bookingStatus?: string;
      refundAmount?: number;
      cancellationReason?: string;
    };
    if (paymentStatus !== undefined && !['pending', 'paid', 'failed', 'refund_pending', 'refunded'].includes(paymentStatus)) {
      res.status(400).json({ error: 'Invalid payment status' });
      return;
    }
    if (bookingStatus !== undefined && !['confirmed', 'pending', 'payment_pending', 'cancelled'].includes(bookingStatus)) {
      res.status(400).json({ error: 'Invalid booking status' });
      return;
    }
    if (refundAmount !== undefined) {
      const numRefund = Number(refundAmount);
      if (!Number.isFinite(numRefund) || numRefund < 0 || numRefund > Number(existing.total_fare || 0)) {
        res.status(400).json({ error: 'Refund amount must be between ₹0 and total fare.' });
        return;
      }
    }
    const perms = req.authUser?.permissions || [];
    const canEditFinance =
      req.authUser?.role === 'super_admin' ||
      req.authUser?.role === 'admin' ||
      perms.includes('all') ||
      perms.includes('payments') ||
      perms.includes('refunds');
    if ((paymentStatus !== undefined || refundAmount !== undefined) && !canEditFinance) {
      res.status(403).json({ error: 'Payments or Refunds permission required to modify payment or refund status.' });
      return;
    }

    if (
      (String(existing.payment_method) === 'qr_code' || String(existing.payment_method) === 'bank_transfer') &&
      paymentStatus === 'paid' &&
      !String(existing.utr_reference || '').trim()
    ) {
      res.status(400).json({ error: 'Cannot mark QR/Bank Transfer booking as paid without a verified UTR reference.' });
      return;
    }

    const now = new Date().toISOString();
    const nextPayStatus = paymentStatus ?? String(existing.payment_status);
    const nextBookStatus = bookingStatus ?? String(existing.booking_status);
    const nextRefundStatus =
      nextPayStatus === 'refunded'
        ? 'processed'
        : nextPayStatus === 'refund_pending'
        ? 'pending'
        : nextBookStatus === 'cancelled'
        ? 'not_applicable'
        : existing.refund_status;
    const nextQrStatus =
      nextBookStatus === 'confirmed' && nextPayStatus === 'paid' && (String(existing.payment_method) === 'qr_code' || String(existing.payment_method) === 'bank_transfer')
        ? 'approved'
        : nextBookStatus === 'cancelled' && ['pending_review', 'more_info_requested'].includes(String(existing.qr_verification_status || ''))
        ? 'rejected'
        : String(existing.qr_verification_status || '');

    try {
      await collections.bookings().updateOne(
        { id },
        { $set: {
          payment_status: nextPayStatus,
          booking_status: nextBookStatus,
          qr_verification_status: nextQrStatus,
          refund_amount: refundAmount ?? existing.refund_amount,
          ...(nextRefundStatus ? { refund_status: nextRefundStatus } : {}),
          cancellation_reason: cancellationReason ?? existing.cancellation_reason,
          updated_at: now,
        } }
      );
      if (paymentStatus) {
        await collections.payments().updateMany(
          { booking_id: id },
          { $set: { status: paymentStatus, verified_on_server: paymentStatus === 'paid' ? 1 : 0 } }
        );
      }
      if (nextBookStatus === 'cancelled') {
        await collections.qr_payments().updateMany(
          { booking_id: id, status: { $in: ['pending_review', 'more_info_requested'] } },
          { $set: { status: 'rejected', reviewed_at: now } }
        );
        await collections.qr_payments().updateMany(
          { booking_id: id, status: 'rejected', admin_notes: '' },
          { $set: { admin_notes: 'Booking cancelled by admin' } }
        );
      }
    } catch (err) {
      console.error('Admin update booking error:', err);
      res.status(500).json({ error: 'Unable to update booking' });
      return;
    }
    logAudit(req.authUser, 'UPDATE_BOOKING', 'booking', id, { paymentStatus, bookingStatus, refundAmount });
    const row = await collections.bookings().findOne({ id });
    if (!row) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    res.json({ booking: mapBooking(row) });
  }));

  // Module 16 & 24: Customers & Admin Roles
  app.get('/api/admin/users', requireAdminPermission(['staff', 'passengers']), asyncRoute(async (_req, res) => {
    try {
      const [rows, bookingRows] = await Promise.all([
        collections.users().find({ auth_provider: { $ne: 'deleted' } }).sort({ id: -1 }).toArray(),
        collections.bookings().find({ user_id: { $ne: null } }).toArray(),
      ]);
      const statsByUser = new Map<number, { booking_count: number; total_spend: number }>();
      for (const booking of bookingRows) {
        if (booking.user_id === null) continue;
        const current = statsByUser.get(booking.user_id) || { booking_count: 0, total_spend: 0 };
        current.booking_count += 1;
        if (booking.booking_status !== 'cancelled') current.total_spend += Number(booking.total_fare || 0);
        statsByUser.set(booking.user_id, current);
      }

      res.json({
        users: rows.map((r) => {
          const role = String(r.role) as UserRole;
          let perms: string[] = [];
          try {
            perms = JSON.parse(String(r.permissions_json || '[]')) as string[];
          } catch {
            perms = [];
          }
          const stats = statsByUser.get(Number(r.id));
          return {
            id: r.id,
            name: r.name,
            phone: r.phone,
            email: r.email || '',
            authProvider: r.auth_provider,
            role,
            permissions: perms.length > 0 ? perms : DEFAULT_ROLE_PERMISSIONS[role] || [],
            preferredLang: r.preferred_lang,
            isActive: r.is_active === 1,
            bookingCount: stats?.booking_count || 0,
            totalSpend: stats?.total_spend || 0,
            lastLoginAt: r.last_login_at || '',
            createdAt: r.created_at,
          };
        }),
      });
    } catch (err) {
      console.error('Admin user list error:', err);
      res.status(503).json({ error: 'Unable to load users right now.' });
    }
  }));

  app.get(
    '/api/admin/users/:id',
    requireAdminPermission(['staff', 'passengers']),
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid user identifier' });
        return;
      }

      const user = await getUserById(id);

      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      res.json({ user });
    })
  );

  app.post('/api/admin/users', requireAdmin(['super_admin', 'admin']), asyncRoute(async (req: AuthedRequest, res) => {
    const { name, phone, email, password, role, permissions } = req.body as {
      name?: string;
      phone?: string;
      email?: string;
      password?: string;
      role?: UserRole;
      permissions?: string[];
    };
    if (!name || !phone || !password || !role) {
      res.status(400).json({ error: 'Name, phone, password, and role are required' });
      return;
    }
    if (!ASSIGNABLE_USER_ROLES.includes(role)) {
      res.status(400).json({ error: 'Invalid user role specified' });
      return;
    }
    if (role === 'super_admin' && req.authUser!.role !== 'super_admin') {
      res.status(403).json({ error: 'Only a Super Admin can create Super Admin accounts.' });
      return;
    }
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      res.status(400).json({ error: 'Valid 10-digit mobile number is required' });
      return;
    }
    const pwdCheck = validateStrongPassword(password);
    if (!pwdCheck.valid) {
      res.status(400).json({ error: pwdCheck.error || 'Password does not meet security requirements' });
      return;
    }
    const cleanEmail = (email || '').trim().toLowerCase();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address' });
      return;
    }
    const conflict = await collections.users().findOne({
      auth_provider: { $ne: 'deleted' },
      $or: [{ phone: cleanPhone }, ...(cleanEmail ? [{ email: cleanEmail }] : [])],
    });
    if (conflict) {
      res.status(409).json({ error: 'Phone number or email address already exists' });
      return;
    }
    const now = new Date().toISOString();
    const permsJson = JSON.stringify(
      Array.isArray(permissions) && permissions.length > 0 ? permissions : DEFAULT_ROLE_PERMISSIONS[role] || []
    );
    try {
      const userId = await getNextSequenceId('users');
      const user: UserDoc = {
        id: userId, name: name.trim(), phone: cleanPhone, email: cleanEmail,
        password_hash: hashPassword(password), auth_provider: 'password', role,
        permissions_json: permsJson, preferred_lang: 'en', is_active: 1,
        created_at: now, last_login_at: '',
      };
      await collections.users().insertOne(user);
      logAudit(req.authUser, 'CREATE_ADMIN_USER', 'user', userId, { role });
      logSecurityEvent(req, {
        eventType: 'STAFF_ACCOUNT_CREATED',
        severity: 'info',
        userId,
        identifier: cleanEmail || cleanPhone,
        role,
        status: 'created',
        description: `Account created with role ${role} by ${req.authUser!.name}.`,
      });
      res.json({ user: await getUserById(userId) });
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
      if (code === '11000') {
        res.status(409).json({ error: 'Phone number or email address already exists' });
        return;
      }
      console.error('Admin user creation error:', err);
      res.status(503).json({ error: 'Unable to create the account right now.' });
    }
  }));

  app.patch('/api/admin/users/:id', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid user identifier' });
      return;
    }
    const { name, email, phone, role, isActive, permissions } = req.body as {
      name?: string;
      email?: string;
      phone?: string;
      role?: UserRole;
      isActive?: boolean;
      permissions?: string[];
    };
    const existing = await collections.users().findOne({ id, auth_provider: { $ne: 'deleted' } });
    if (!existing) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (String(existing.role) === 'super_admin' && req.authUser!.role !== 'super_admin') {
      res.status(403).json({ error: 'Only a Super Admin can modify a Super Admin account.' });
      return;
    }
    if (
      req.authUser!.role === 'manager' &&
      (String(existing.role) !== 'customer' || role !== undefined || permissions !== undefined)
    ) {
      res.status(403).json({ error: 'Managers can only update customer profile details.' });
      return;
    }
    if ((role || permissions) && !['super_admin', 'admin'].includes(req.authUser!.role)) {
      res.status(403).json({ error: 'Only Super Admin or Admin can modify staff roles and permissions' });
      return;
    }
    if (role === 'super_admin' && req.authUser!.role !== 'super_admin') {
      res.status(403).json({ error: 'Only a Super Admin can assign the Super Admin role.' });
      return;
    }
    const nextRole = role ?? (String(existing.role) as UserRole);
    if (!ASSIGNABLE_USER_ROLES.includes(nextRole)) {
      res.status(400).json({ error: 'Invalid user role' });
      return;
    }
    const nextPermsJson = Array.isArray(permissions)
      ? JSON.stringify(permissions)
      : role && role !== existing.role
      ? JSON.stringify(DEFAULT_ROLE_PERMISSIONS[nextRole] || [])
      : String(existing.permissions_json || '[]');
    const nextIsActive = isActive === undefined ? Number(existing.is_active) : isActive ? 1 : 0;
    const nextName = name === undefined ? String(existing.name) : name.trim();
    const nextEmail = email === undefined ? String(existing.email || '') : email.trim().toLowerCase();
    const nextPhone = phone === undefined ? String(existing.phone) : phone.replace(/\D/g, '').slice(-10);
    if (nextName.length < 2) {
      res.status(400).json({ error: 'Name must be at least 2 characters.' });
      return;
    }
    if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (nextPhone.length !== 10) {
      res.status(400).json({ error: 'Valid 10-digit mobile number is required.' });
      return;
    }
    const contactConflict = await collections.users().findOne({
      id: { $ne: id },
      auth_provider: { $ne: 'deleted' },
      $or: [{ phone: nextPhone }, ...(nextEmail ? [{ email: nextEmail }] : [])],
    });
    if (contactConflict) {
      res.status(409).json({ error: 'Phone number or email address already exists.' });
      return;
    }

    try {
      await collections.users().updateOne(
        { id, auth_provider: { $ne: 'deleted' } },
        { $set: {
          name: nextName, email: nextEmail, phone: nextPhone, role: nextRole,
          permissions_json: nextPermsJson, is_active: nextIsActive,
        } }
      );
    } catch (err) {
      console.error('Admin user update error:', err);
      res.status(503).json({ error: 'Unable to update the account right now.' });
      return;
    }

    // Revoke active sessions immediately whenever account is disabled or role/permissions change
    if (nextIsActive === 0 || (role && role !== String(existing.role)) || permissions !== undefined) {
      await revokeAllUserSessions(id);
      logSecurityEvent(req, {
        eventType: 'SESSION_REVOKED',
        severity: 'warning',
        userId: id,
        identifier: String(existing.email || existing.phone || ''),
        role: nextRole,
        status: 'revoked',
        description: `All sessions revoked after ${nextIsActive === 0 ? 'account deactivation' : 'role/permission update'} by ${req.authUser!.name}.`,
      });
    }

    logAudit(req.authUser, 'UPDATE_USER', 'user', id, { name: nextName, email: nextEmail, phone: nextPhone, role, isActive, permissions });
    res.json({ user: await getUserById(id) });
  }));

  app.delete('/api/admin/users/:id', requireAdmin(['super_admin', 'admin']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid user identifier' });
      return;
    }
    if (id === req.authUser!.id) {
      res.status(400).json({ error: 'You cannot delete your own account.' });
      return;
    }
    const existing = await collections.users().findOne({ id, auth_provider: { $ne: 'deleted' } });
    if (!existing) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (existing.role === 'super_admin' && req.authUser!.role !== 'super_admin') {
      res.status(403).json({ error: 'Only a Super Admin can delete a Super Admin account.' });
      return;
    }

    try {
      await collections.users().updateOne(
        { id, auth_provider: { $ne: 'deleted' } },
        {
          $set: {
            name: 'Deleted User', phone: `deleted-${id}`, email: '', password_hash: '',
            auth_provider: 'deleted', role: 'customer', permissions_json: '[]', is_active: 0,
          },
          $unset: { username: '' },
        }
      );
    } catch (err) {
      console.error('Admin user deletion error:', err);
      res.status(503).json({ error: 'Unable to delete the account right now.' });
      return;
    }

    await revokeAllUserSessions(id);
    logAudit(req.authUser, 'DELETE_USER', 'user', id);
    logSecurityEvent(req, {
      eventType: 'USER_DELETED',
      severity: 'warning',
      userId: id,
      role: existing.role,
      status: 'deleted',
      description: `User account deleted by ${req.authUser!.name}; related booking records were retained.`,
    });
    res.json({ ok: true });
  }));

  // Module 17: Payments Ledger
  app.get('/api/admin/payments', requireAdminPermission(['payments', 'refunds']), asyncRoute(async (_req, res) => {
    const [rows, bookings] = await Promise.all([
      collections.payments().find({}).sort({ id: -1 }).toArray(),
      collections.bookings().find({}).toArray(),
    ]);
    const bookingById = new Map(bookings.map((booking) => [booking.id, booking]));
    const joinedRows = rows.flatMap((payment) => {
      const booking = bookingById.get(payment.booking_id);
      return booking ? [{ payment, booking }] : [];
    });
    res.json({
      payments: joinedRows.map(({ payment: p, booking: b }) => ({
        id: p.id,
        bookingId: p.booking_id,
        bookingCode: b.booking_code,
        passengerName: b.passenger_name,
        amount: p.amount,
        currency: p.currency,
        method: p.method,
        gatewayRef: p.gateway_ref || '',
        status: p.status,
        verifiedOnServer: p.verified_on_server === 1,
        notes: p.notes || '',
        createdAt: p.created_at,
      })),
    });
  }));

  // Module 19: Notifications
  app.get('/api/admin/notifications', requireAdminPermission(['notifications']), asyncRoute(async (_req, res) => {
    const rows = await collections.notifications().find({}).sort({ id: -1 }).limit(100).toArray();
    res.json({
      notifications: rows.map((r) => ({
        id: Number(r.id),
        userId: r.user_id ? Number(r.user_id) : null,
        bookingId: r.booking_id ? Number(r.booking_id) : null,
        channel: String(r.channel),
        recipient: String(r.recipient),
        title: String(r.title),
        message: String(r.message),
        status: String(r.status),
        createdAt: String(r.created_at),
      })),
    });
  }));

  app.post('/api/admin/notifications', requireAdminPermission(['notifications']), asyncRoute(async (req: AuthedRequest, res) => {
    const { channel, recipient, title, message } = req.body as {
      channel?: 'sms' | 'whatsapp' | 'email' | 'in_app';
      recipient?: string;
      title?: string;
      message?: string;
    };
    if (!recipient || !title || !message) {
      res.status(400).json({ error: 'Recipient, title, and message are required' });
      return;
    }
    await createNotification({
      channel: channel || 'sms',
      recipient: recipient.trim(),
      title: title.trim(),
      message: message.trim(),
    });
    logAudit(req.authUser, 'SEND_NOTIFICATION', 'notification', recipient, { channel, title });
    res.json({ ok: true });
  }));

  // Module 20: Language Management
  app.get('/api/admin/languages', requireAdminPermission(['settings', 'cms']), asyncRoute(async (_req, res) => {
    const rows = await collections.languages().find({}).sort({ is_default: -1, name: 1 }).toArray();
    res.json({
      languages: rows.map((r) => ({
        code: String(r.code),
        name: String(r.name),
        nativeName: String(r.native_name),
        isActive: Number(r.is_active) === 1,
        isDefault: Number(r.is_default) === 1,
        translations: JSON.parse(String(r.translations_json || '{}')) as Record<string, string>,
      })),
    });
  }));

  app.post('/api/admin/languages', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const { code, name, nativeName, translations } = req.body as {
      code?: string;
      name?: string;
      nativeName?: string;
      translations?: Record<string, string>;
    };
    if (!code || !name || !nativeName) {
      res.status(400).json({ error: 'Language code, English name, and native name are required' });
      return;
    }
    const cleanCode = code.trim().toLowerCase();
    const baseEn = await collections.languages().findOne({ code: 'en' });
    const fallback = baseEn ? (JSON.parse(String(baseEn.translations_json)) as Record<string, string>) : {};
    const merged = { ...fallback, ...(translations || {}) };
    const language: LanguageDoc = {
      code: cleanCode, name: name.trim(), native_name: nativeName.trim(), is_active: 1,
      is_default: 0, translations_json: JSON.stringify(merged),
    };
    await collections.languages().updateOne(
      { code: cleanCode },
      { $set: { name: language.name, native_name: language.native_name, translations_json: language.translations_json },
        $setOnInsert: { code: cleanCode, is_active: 1, is_default: 0 } },
      { upsert: true }
    );
    logAudit(req.authUser, 'UPSERT_LANGUAGE', 'language', cleanCode);
    res.json({ ok: true });
  }));

  app.patch('/api/admin/languages/:code', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const code = req.params.code;
    const existing = await collections.languages().findOne({ code });
    if (!existing) {
      res.status(404).json({ error: 'Language not found' });
      return;
    }
    const { isActive, translations } = req.body as {
      isActive?: boolean;
      translations?: Record<string, string>;
    };
    const nextTranslations = translations
      ? JSON.stringify(translations)
      : String(existing.translations_json);
    await collections.languages().updateOne(
      { code },
      { $set: {
        ...(isActive === undefined ? {} : { is_active: isActive ? 1 : 0 }),
        translations_json: nextTranslations,
      } }
    );
    logAudit(req.authUser, 'UPDATE_LANGUAGE', 'language', code);
    res.json({ ok: true });
  }));

  // Module 21: Customer Support Tickets
  app.get('/api/admin/support', requireAdminPermission(['support']), asyncRoute(async (_req, res) => {
    const rows = await collections.support_tickets().find({}).sort({ id: -1 }).toArray();
    res.json({
      tickets: rows.map((r) => ({
        id: Number(r.id),
        userId: r.user_id ? Number(r.user_id) : null,
        name: String(r.name),
        phone: String(r.phone),
        email: String(r.email || ''),
        channel: String(r.channel),
        subject: String(r.subject),
        message: String(r.message),
        status: String(r.status),
        adminNotes: String(r.admin_notes || ''),
        createdAt: String(r.created_at),
      })),
    });
  }));

  app.patch('/api/admin/support/:id', requireAdminPermission(['support']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { status, adminNotes } = req.body as { status?: string; adminNotes?: string };
    const existing = await collections.support_tickets().findOne({ id });
    if (!existing) {
      res.status(404).json({ error: 'Support ticket not found' });
      return;
    }
    await collections.support_tickets().updateOne(
      { id },
      { $set: {
        ...(status !== undefined ? { status } : {}),
        ...(adminNotes !== undefined ? { admin_notes: adminNotes } : {}),
      } }
    );
    logAudit(req.authUser, 'UPDATE_SUPPORT_TICKET', 'support', id, { status });
    res.json({ ok: true });
  }));

  // Modules 22 & 23: Revenue & Booking Reports (Date Filtered)
  app.get('/api/admin/reports', requireAdminPermission(['reports']), asyncRoute(async (req, res) => {
    const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : '2000-01-01';
    const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : '2099-12-31';
    const start = `${from}T00:00:00.000Z`;
    const end = `${to}T23:59:59.999Z`;
    const [routes, trips, bookings] = await Promise.all([
      collections.routes().find({}).toArray(),
      collections.trips().find({}).toArray(),
      collections.bookings().find({ created_at: { $gte: start, $lte: end } }).toArray(),
    ]);
    const byRoute = routes.map((route) => {
      const routeTripIds = new Set(trips.filter((trip) => trip.route_id === route.id).map((trip) => trip.id));
      const routeBookings = bookings.filter((booking) => routeTripIds.has(booking.trip_id));
      return {
        routeName: route.name,
        routeCode: route.code,
        totalBookings: routeBookings.length,
        totalRevenue: routeBookings.reduce(
          (sum, booking) => sum + (booking.booking_status === 'cancelled' ? 0 : booking.total_fare),
          0
        ),
      };
    }).sort((left, right) => right.totalRevenue - left.totalRevenue);
    const byChannel = Array.from(
      bookings.reduce((groups, booking) => {
        const current = groups.get(booking.channel) || { channel: booking.channel, bookings: 0, revenue: 0 };
        current.bookings += 1;
        if (booking.booking_status !== 'cancelled') current.revenue += booking.total_fare;
        groups.set(booking.channel, current);
        return groups;
      }, new Map<string, { channel: string; bookings: number; revenue: number }>()).values()
    );
    const byPaymentMethod = Array.from(
      bookings.reduce((groups, booking) => {
        if (booking.booking_status === 'cancelled') return groups;
        const current = groups.get(booking.payment_method) || { method: booking.payment_method, count: 0, amount: 0 };
        current.count += 1;
        current.amount += booking.total_fare;
        groups.set(booking.payment_method, current);
        return groups;
      }, new Map<string, { method: string; count: number; amount: number }>()).values()
    );
    const dailyGroups = new Map<string, { date: string; bookings: number; cancelledCount: number; paidRevenue: number; refunds: number }>();
    for (const booking of bookings) {
      const date = booking.created_at.slice(0, 10);
      const current = dailyGroups.get(date) || { date, bookings: 0, cancelledCount: 0, paidRevenue: 0, refunds: 0 };
      current.bookings += 1;
      if (booking.booking_status === 'cancelled') current.cancelledCount += 1;
      if (booking.payment_status === 'paid' && booking.booking_status !== 'cancelled') current.paidRevenue += booking.total_fare;
      current.refunds += booking.refund_amount || 0;
      dailyGroups.set(date, current);
    }
    const dailySummary = Array.from(dailyGroups.values()).sort((left, right) => right.date.localeCompare(left.date)).slice(0, 60);

    res.json({ byRoute, byChannel, byPaymentMethod, dailySummary });
  }));

  // Coupons CRUD
  app.get('/api/admin/coupons', requireAdminPermission(['coupons']), asyncRoute(async (_req, res) => {
    const rows = await collections.coupons().find({}).sort({ is_active: -1, code: 1 }).toArray();
    res.json({
      coupons: rows.map((r) => ({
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
        isActive: r.is_active === 1,
      })),
    });
  }));

  app.post('/api/admin/coupons', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const { code, description, discountType, discountValue, maxDiscount, minFare, startDate, expiresAt, usageLimit, routeId, busId } =
      req.body as {
        code?: string;
        description?: string;
        discountType?: 'percent' | 'flat';
        discountValue?: number;
        maxDiscount?: number;
        minFare?: number;
        startDate?: string;
        expiresAt?: string;
        usageLimit?: number;
        routeId?: number | null;
        busId?: number | null;
      };
    if (!code || !description || !discountValue) {
      res.status(400).json({ error: 'Coupon code, description, and discount value are required' });
      return;
    }
    const cleanCode = code.trim().toUpperCase();
    try {
      const coupon: CouponDoc = {
        code: cleanCode,
        description: description.trim(),
        discount_type: discountType === 'flat' ? 'flat' : 'percent',
        discount_value: Number(discountValue),
        max_discount: Number(maxDiscount || 500),
        min_fare: Number(minFare || 0),
        is_active: 1,
        start_date: startDate || '',
        expires_at: expiresAt || '',
        usage_limit: Number(usageLimit || 0),
        used_count: 0,
        route_id: routeId || null,
        bus_id: busId || null,
      };
      await collections.coupons().insertOne(coupon);
      logAudit(req.authUser, 'CREATE_COUPON', 'coupon', cleanCode);
      res.json({ ok: true, code: cleanCode });
    } catch {
      res.status(409).json({ error: `Coupon code "${cleanCode}" already exists` });
    }
  }));

  app.patch('/api/admin/coupons/:code', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const cleanCode = req.params.code.trim().toUpperCase();
    const existing = await collections.coupons().findOne({ code: cleanCode });
    if (!existing) {
      res.status(404).json({ error: 'Coupon not found' });
      return;
    }
    const b = req.body as Partial<{
      description: string;
      discountType: 'percent' | 'flat';
      discountValue: number;
      maxDiscount: number;
      minFare: number;
      startDate: string;
      expiresAt: string;
      usageLimit: number;
      routeId: number | null;
      busId: number | null;
      isActive: boolean;
    }>;
    await collections.coupons().updateOne(
      { code: cleanCode },
      { $set: {
        ...(b.description !== undefined ? { description: b.description } : {}),
        ...(b.discountType !== undefined ? { discount_type: b.discountType } : {}),
        ...(b.discountValue !== undefined ? { discount_value: b.discountValue } : {}),
        ...(b.maxDiscount !== undefined ? { max_discount: b.maxDiscount } : {}),
        ...(b.minFare !== undefined ? { min_fare: b.minFare } : {}),
        ...(b.startDate !== undefined ? { start_date: b.startDate } : {}),
        ...(b.expiresAt !== undefined ? { expires_at: b.expiresAt } : {}),
        ...(b.usageLimit !== undefined ? { usage_limit: b.usageLimit } : {}),
        ...(b.routeId !== undefined ? { route_id: b.routeId } : {}),
        ...(b.busId !== undefined ? { bus_id: b.busId } : {}),
        ...(b.isActive !== undefined ? { is_active: b.isActive ? 1 : 0 } : {}),
      } }
    );
    logAudit(req.authUser, 'UPDATE_COUPON', 'coupon', cleanCode, b as Record<string, unknown>);
    res.json({ ok: true });
  }));

  app.delete('/api/admin/coupons/:code', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const cleanCode = req.params.code.trim().toUpperCase();
    await collections.coupons().deleteOne({ code: cleanCode });
    logAudit(req.authUser, 'DELETE_COUPON', 'coupon', cleanCode);
    res.json({ ok: true });
  }));

  // Reviews & Ratings Moderation
  app.get('/api/admin/reviews', requireAdminPermission(['reviews']), asyncRoute(async (_req, res) => {
    const [rows, buses] = await Promise.all([
      collections.bus_reviews().find({}).sort({ id: -1 }).toArray(),
      collections.buses().find({}).toArray(),
    ]);
    const busById = new Map(buses.map((bus) => [bus.id, bus]));
    res.json({
      reviews: rows.flatMap((r) => {
        const bus = busById.get(r.bus_id);
        return bus ? [{
          id: r.id, busId: r.bus_id, busName: bus.name,
          registrationNumber: bus.registration_number,
          bookingId: r.booking_id, reviewerName: r.reviewer_name,
          rating: r.rating, comment: r.comment || '', createdAt: r.created_at,
        }] : [];
      }),
    });
  }));

  app.delete('/api/admin/reviews/:id', requireAdmin(['super_admin', 'admin', 'manager', 'support_staff']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    await collections.bus_reviews().deleteOne({ id });
    logAudit(req.authUser, 'DELETE_REVIEW', 'bus_review', id);
    res.json({ ok: true });
  }));

  // Payment Gateway Settings (Secrets Masked in Responses)
  app.get('/api/admin/payment-gateways', requireAdmin(['super_admin', 'admin', 'payment_manager', 'manager']), asyncRoute(async (_req, res) => {
    res.json({ gateways: await getPublicGateways() });
  }));

  app.patch('/api/admin/payment-gateways/:id', requireAdmin(['super_admin', 'admin', 'payment_manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = req.params.id as PaymentGatewayItem['id'];
    const validIds: PaymentGatewayItem['id'][] = ['razorpay', 'upi', 'qr_code', 'bank_transfer', 'custom_gateway'];
    if (!validIds.includes(id)) {
      res.status(400).json({ error: 'Unknown payment gateway identifier' });
      return;
    }
    const body = req.body as Partial<{
      name: string;
      enabled: boolean;
      mode: 'test' | 'live';
      merchantId: string;
      apiKey: string;
      apiSecret: string;
      webhookSecret: string;
      upiVpa: string;
      bankAccountName: string;
      bankAccountNumber: string;
      bankIfsc: string;
      bankName: string;
    }>;
    const currentGateway = (await getStoredGateways()).find((gateway) => gateway.id === id);
    const allowedKeys: Array<keyof StoredGateway> = [
      'name', 'enabled', 'mode', 'merchantId', 'apiKey', 'apiSecret', 'webhookSecret',
      'upiVpa', 'bankAccountName', 'bankAccountNumber', 'bankIfsc', 'bankName',
    ];
    const gatewayPatch: Partial<StoredGateway> = {};
    for (const key of allowedKeys) {
      if (body[key as keyof typeof body] !== undefined) {
        (gatewayPatch as Record<string, unknown>)[key] = body[key as keyof typeof body];
      }
    }
    if (currentGateway) {
      if (gatewayPatch.apiKey?.includes('•') || gatewayPatch.apiKey?.includes('â€¢')) delete gatewayPatch.apiKey;
      if (gatewayPatch.apiSecret?.includes('•') || gatewayPatch.apiSecret?.includes('â€¢')) delete gatewayPatch.apiSecret;
      if (gatewayPatch.webhookSecret?.includes('•') || gatewayPatch.webhookSecret?.includes('â€¢')) delete gatewayPatch.webhookSecret;
      if (gatewayPatch.bankAccountNumber?.includes('•') || gatewayPatch.bankAccountNumber?.includes('â€¢')) delete gatewayPatch.bankAccountNumber;
    }
    if (gatewayPatch.enabled === true) {
      const mergedMode = gatewayPatch.mode ?? currentGateway?.mode ?? 'test';
      const mergedKey = String(gatewayPatch.apiKey ?? currentGateway?.apiKey ?? '');
      const mergedSecret = String(gatewayPatch.apiSecret ?? currentGateway?.apiSecret ?? '');
      const mergedWebhookSecret = String(
        gatewayPatch.webhookSecret ?? currentGateway?.webhookSecret ?? process.env.RAZORPAY_WEBHOOK_SECRET ?? ''
      );
      if (id === 'razorpay') {
        const liveRequested = mergedMode === 'live' || mergedKey.startsWith('rzp_live_');
        if (liveRequested) {
          if (!isRazorpayLiveApproved()) {
            res.status(403).json({
              error: 'Live Razorpay activation is blocked until RAZORPAY_LIVE_APPROVED=true is set after sandbox and E2E sign-off.',
            });
            return;
          }
          if (!mergedKey.startsWith('rzp_live_') || !mergedSecret || !mergedWebhookSecret) {
            res.status(400).json({
              error: 'Live Razorpay mode requires a rzp_live_ key, API secret, and a dedicated webhook secret.',
            });
            return;
          }
          if (mergedWebhookSecret === mergedSecret) {
            res.status(400).json({ error: 'Razorpay webhook secret must be different from the API key secret.' });
            return;
          }
        } else if (isProductionRuntime()) {
          res.status(400).json({ error: 'Razorpay sandbox mode cannot be enabled in production.' });
          return;
        }
      }
    }
    let validatedQrSettings: Awaited<ReturnType<typeof getQrSettings>> | null = null;
    if (id === 'qr_code') {
      const currentQr = await getQrSettings();
      const qrInput: Record<string, unknown> = {};
      if (body.enabled !== undefined) qrInput.enabled = body.enabled;
      if (body.upiVpa !== undefined) qrInput.upiId = body.upiVpa;
      if (body.bankAccountName !== undefined && String(body.bankAccountName).trim() !== '') {
        qrInput.displayName = body.bankAccountName;
      }
      if (Object.keys(qrInput).length > 0 || body.enabled === true) {
        const normalized = normalizeQrSettings(currentQr, qrInput);
        if (normalized.error || !normalized.settings) {
          res.status(400).json({ error: normalized.error || 'Invalid QR payment settings.' });
          return;
        }
        validatedQrSettings = normalized.settings;
        gatewayPatch.enabled = normalized.settings.enabled;
        gatewayPatch.upiVpa = normalized.settings.upiId;
        gatewayPatch.bankAccountName = normalized.settings.displayName;
      }
    }
    await saveStoredGateway(id, gatewayPatch);
    if (id === 'razorpay') {
      await saveSettings({
        razorpayEnabled: body.enabled ?? (await getSettings()).razorpayEnabled,
        razorpayKeyId:
          body.apiKey && body.apiKey.trim() && !body.apiKey.includes('••••')
            ? body.apiKey.trim()
            : (await getSettings()).razorpayKeyId,
      });
    }
    if (id === 'qr_code' && validatedQrSettings) {
      await saveQrSettings(validatedQrSettings);
    }
    logAudit(req.authUser, 'UPDATE_PAYMENT_GATEWAY', 'payment_gateway', id, {
      enabled: body.enabled,
      mode: body.mode,
      secretUpdated: Boolean(body.apiSecret && !body.apiSecret.includes('••••')),
    });
    res.json({ gateways: await getPublicGateways() });
  }));

  app.post('/api/admin/payment-gateways/test', requireAdmin(['super_admin', 'admin', 'payment_manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const { id } = req.body as { id?: PaymentGatewayItem['id'] };
    const gw = (await getStoredGateways()).find((g) => g.id === id);
    if (!gw) {
      res.status(404).json({ error: 'Gateway not found' });
      return;
    }
    const now = new Date().toISOString();
    let status: PaymentGatewayItem['connectionStatus'] = 'error';
    let message = 'Missing required credentials';

    if (gw.id === 'razorpay') {
      if (gw.mode === 'live') {
        if (!gw.apiKey.startsWith('rzp_live_') || !gw.apiSecret) {
          status = 'error';
          message = 'Live mode requires a valid rzp_live_ API Key and API Secret.';
        } else {
          try {
            const auth = Buffer.from(`${gw.apiKey}:${gw.apiSecret}`).toString('base64');
            const rzpRes = await fetch('https://api.razorpay.com/v1/payments?count=1', {
              headers: { Authorization: `Basic ${auth}` },
            });
            if (rzpRes.ok) {
              status = 'connected';
              message = 'Razorpay Live API credentials verified via HTTP authentication.';
            } else {
              status = 'error';
              message = `Razorpay API returned HTTP ${rzpRes.status}. Verify key and secret.`;
            }
          } catch {
            status = 'error';
            message = 'Unable to reach Razorpay API from this server.';
          }
        }
      } else {
        if (gw.apiKey.startsWith('rzp_')) {
          status = 'sandbox';
          message = 'Sandbox test key validated. Server-side HMAC signature verification is active.';
        } else {
          status = 'error';
          message = 'Razorpay Key ID must start with rzp_test_ or rzp_live_.';
        }
      }
    } else if (gw.id === 'upi' || gw.id === 'qr_code') {
      if (gw.upiVpa.includes('@')) {
        status = gw.mode === 'live' ? 'connected' : 'sandbox';
        message = `Merchant VPA (${gw.upiVpa}) format verified and ready.`;
      } else {
        status = 'error';
        message = 'Enter a valid Merchant UPI ID containing @.';
      }
    } else if (gw.id === 'bank_transfer') {
      if (gw.bankAccountNumber.length >= 8 && /^[A-Z]{4}0[A-Z0-9]{6}$/i.test(gw.bankIfsc)) {
        status = 'connected';
        message = `NEFT/IMPS account ${gw.bankName || 'Bank'} & IFSC ${gw.bankIfsc.toUpperCase()} verified.`;
      } else {
        status = 'error';
        message = 'Valid account number (8+ digits) and 11-character IFSC code required.';
      }
    } else {
      if (gw.apiKey && gw.apiSecret) {
        status = gw.mode === 'live' ? 'connected' : 'sandbox';
        message = `Custom adapter credentials stored in ${gw.mode} mode.`;
      }
    }

    await saveStoredGateway(gw.id, {
      connectionStatus: status,
      lastTestedAt: now,
      lastTestMessage: message,
    });
    logAudit(req.authUser, 'TEST_PAYMENT_GATEWAY', 'payment_gateway', gw.id, { status, message });
    res.json({ ok: status !== 'error', status, message, gateways: await getPublicGateways() });
  }));

  // Manual QR Payment Settings & Live UTR Verification Queue
  app.get('/api/admin/qr-settings', requireAdminPermission(['qr', 'payments']), asyncRoute(async (_req, res) => {
    res.json({ qrSettings: await getQrSettings() });
  }));

  app.patch('/api/admin/qr-settings', requireAdmin(['super_admin', 'admin', 'payment_manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const normalized = normalizeQrSettings(await getQrSettings(), req.body);
    if (normalized.error || !normalized.settings) {
      res.status(400).json({ error: normalized.error || 'Invalid QR payment settings.' });
      return;
    }
    const updated = await saveQrSettings(normalized.settings);
    // Keep the legacy qr_code gateway entry in sync so the single Manual QR enable/disable toggle
    // controls customer checkout and public bootstrap flags without any code changes.
    await saveStoredGateway('qr_code', {
      enabled: updated.enabled,
      upiVpa: updated.upiId,
      bankAccountName: updated.displayName,
    });
    logAudit(req.authUser, 'UPDATE_QR_SETTINGS', 'settings', 'qr_payment_settings', {
      enabled: updated.enabled,
      hasUpiId: Boolean(updated.upiId),
      hasQrImage: Boolean(updated.qrImageUrl),
      minAmount: updated.minAmount,
      maxAmount: updated.maxAmount,
    });
    res.json({ qrSettings: updated });
  }));

  app.get('/api/admin/qr-payments', requireAdminPermission(['qr', 'payments']), asyncRoute(async (_req, res) => {
    await expireOverdueQrBookings();
    const rows = await collections.qr_payments().find({}).sort({ id: -1 }).limit(150).toArray();
    res.json({ qrPayments: rows.map(mapQrSubmission) });
  }));

  app.patch('/api/admin/qr-payments/:id', requireAdmin(['super_admin', 'admin', 'payment_manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: 'QR payment submission not found' });
      return;
    }
    const { action, adminNotes } = req.body as {
      action?: 'approve' | 'reject' | 'request_info';
      adminNotes?: unknown;
    };
    if (!action || !['approve', 'reject', 'request_info'].includes(action)) {
      res.status(400).json({ error: 'Valid action (approve, reject, request_info) is required.' });
      return;
    }
    const rawNotes = adminNotes === undefined || adminNotes === null ? '' : String(adminNotes).trim();
    if (rawNotes.length > QR_REVIEW_NOTES_MAX) {
      res.status(400).json({ error: `Admin notes must not exceed ${QR_REVIEW_NOTES_MAX} characters.` });
      return;
    }
    await expireOverdueQrBookings();
    const now = new Date().toISOString();
    const nextQrStatus =
      action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'more_info_requested';
    const session = getMongoClient().startSession();
    const reviewState: {
      outcome:
        | 'updated'
        | 'missing'
        | 'booking_missing'
        | 'already_rejected'
        | 'cancelled'
        | 'approved_lock'
        | 'idempotent_approved'
        | 'expired'
        | 'invalid_state'
        | 'amount_mismatch'
        | 'missing_utr'
        | 'conflict';
      submission: QrPaymentDoc | null;
      notification: Parameters<typeof createNotification>[0] | null;
    } = {
      outcome: 'missing',
      submission: null,
      notification: null,
    };

    try {
      await session.withTransaction(async () => {
        reviewState.submission = await collections.qr_payments().findOne({ id }, { session });
        if (!reviewState.submission) {
          reviewState.outcome = 'missing';
          return;
        }
        const booking = await collections.bookings().findOne({ id: reviewState.submission.booking_id }, { session });
        if (!booking) {
          reviewState.outcome = 'booking_missing';
          return;
        }
        const decision = evaluateQrReviewAction({
          action,
          submissionStatus: String(reviewState.submission.status || ''),
          bookingStatus: String(booking.booking_status || ''),
          submissionAmount: Number(reviewState.submission.amount || 0),
          bookingTotalFare: Number(booking.total_fare || 0),
          utrReference: String(reviewState.submission.utr_reference || ''),
          holdExpiresAt: resolveQrHoldExpiresAt(booking),
          nowIso: now,
        });
        if (decision !== 'allow') {
          reviewState.outcome = decision;
          return;
        }

        const qrUpdate = await collections.qr_payments().updateOne(
          { id, status: reviewState.submission.status },
          {
            $set: {
              status: nextQrStatus,
              admin_notes: rawNotes,
              reviewed_by: req.authUser!.name,
              reviewed_at: now,
            },
          },
          { session }
        );
        if (qrUpdate.matchedCount !== 1) {
          reviewState.outcome = 'conflict';
          return;
        }

        const bookingUpdate = action === 'approve'
          ? await collections.bookings().updateOne(
              { id: booking.id, booking_status: 'payment_pending', payment_status: 'pending' },
              { $set: { payment_status: 'paid', booking_status: 'confirmed', qr_verification_status: 'approved', updated_at: now } },
              { session }
            )
          : action === 'reject'
            ? await collections.bookings().updateOne(
                { id: booking.id, booking_status: 'payment_pending' },
                {
                  $set: {
                    payment_status: 'failed',
                    booking_status: 'cancelled',
                    qr_verification_status: 'rejected',
                    cancellation_reason: rawNotes || 'QR payment UTR could not be verified.',
                    updated_at: now,
                  },
                },
                { session }
              )
            : await collections.bookings().updateOne(
                { id: booking.id, booking_status: 'payment_pending' },
                { $set: { qr_verification_status: 'more_info_requested', updated_at: now } },
                { session }
              );
        if (bookingUpdate.matchedCount !== 1) throw new Error('QR_REVIEW_TRANSACTION_ABORT');

        if (action === 'approve' || action === 'reject') {
          await collections.payments().updateMany(
            { booking_id: booking.id },
            {
              $set: {
                status: action === 'approve' ? 'paid' : 'failed',
                verified_on_server: action === 'approve' ? 1 : 0,
                notes: action === 'approve'
                  ? `Verified QR UTR ${reviewState.submission.utr_reference} by ${req.authUser!.name}`
                  : `Rejected UTR ${reviewState.submission.utr_reference}: ${rawNotes || 'Verification failed'}`,
              },
            },
            { session }
          );
        }
        reviewState.notification = action === 'approve'
          ? {
              userId: reviewState.submission.user_id, bookingId: booking.id, channel: 'sms', recipient: reviewState.submission.passenger_phone,
              title: `QR Payment Approved & Ticket Confirmed: ${reviewState.submission.booking_code}`,
              message: `Your UTR (${reviewState.submission.utr_reference}) has been verified. Your e-ticket ${reviewState.submission.booking_code} is now confirmed!`,
            }
          : action === 'reject'
            ? {
                userId: reviewState.submission.user_id, bookingId: booking.id, channel: 'in_app', recipient: reviewState.submission.passenger_phone,
                title: `QR Payment Rejected: ${reviewState.submission.booking_code}`,
                message: `Transaction UTR ${reviewState.submission.utr_reference} could not be verified (${rawNotes || 'Invalid or unreceived transfer'}). Seats have been released.`,
              }
            : {
                userId: reviewState.submission.user_id, bookingId: booking.id, channel: 'in_app', recipient: reviewState.submission.passenger_phone,
                title: `Action Needed for QR Payment: ${reviewState.submission.booking_code}`,
                message: `Admin requested clearer proof or corrected UTR for booking ${reviewState.submission.booking_code}: ${rawNotes || 'Please upload clear payment screenshot or verify 12-digit UTR.'}`,
              };
        reviewState.outcome = 'updated';
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'QR_REVIEW_TRANSACTION_ABORT') {
        reviewState.outcome = 'conflict';
      } else {
        console.error('QR verify error:', err);
        res.status(500).json({ error: 'Unable to update QR payment verification' });
        return;
      }
    } finally {
      await session.endSession();
    }

    if (reviewState.outcome === 'missing') {
      res.status(404).json({ error: 'QR payment submission not found' });
      return;
    }
    if (reviewState.outcome === 'booking_missing') {
      res.status(404).json({ error: 'Associated booking not found' });
      return;
    }
    if (reviewState.outcome === 'expired') {
      await expireOverdueQrBookings();
      res.status(409).json({
        error: 'The QR payment verification hold expired. The booking was cancelled and seats were released automatically.',
      });
      return;
    }
    if (reviewState.outcome === 'already_rejected' || reviewState.outcome === 'cancelled') {
      res.status(409).json({
        error: 'This QR payment was already rejected/expired or its booking was cancelled. Ask the passenger to place a fresh booking.',
      });
      return;
    }
    if (reviewState.outcome === 'approved_lock') {
      res.status(409).json({ error: 'Approved QR payments cannot be reverted here. Cancel or refund the booking instead.' });
      return;
    }
    if (reviewState.outcome === 'idempotent_approved') {
      res.json({ ok: true, status: 'approved', idempotent: true });
      return;
    }
    if (reviewState.outcome === 'amount_mismatch') {
      res.status(409).json({ error: 'Submitted QR payment amount does not match the booking total fare.' });
      return;
    }
    if (reviewState.outcome === 'missing_utr') {
      res.status(409).json({ error: 'This QR submission does not contain a UTR / Transaction Reference ID.' });
      return;
    }
    if (reviewState.outcome === 'invalid_state') {
      res.status(409).json({ error: 'This booking is not awaiting QR payment verification.' });
      return;
    }
    if (reviewState.outcome === 'conflict') {
      res.status(409).json({ error: 'QR payment review changed concurrently. Refresh and retry.' });
      return;
    }
    if (!reviewState.submission || !reviewState.notification) {
      res.status(500).json({ error: 'QR payment review completed without a submission record' });
      return;
    }
    try {
      await createNotification(reviewState.notification);
    } catch (notifyErr) {
      console.error('QR review notification failed:', notifyErr instanceof Error ? notifyErr.message : 'unknown error');
    }

    logAudit(req.authUser, `QR_PAYMENT_${action.toUpperCase()}`, 'qr_payment', id, {
      bookingCode: reviewState.submission.booking_code,
      utrReference: reviewState.submission.utr_reference,
      adminNotes: rawNotes,
    });
    res.json({ ok: true, status: nextQrStatus });
  }));

  // Website CMS & SEO Management
  app.get('/api/admin/website-cms', requireAdminPermission(['cms']), asyncRoute(async (_req, res) => {
    res.json({ websiteCms: await getWebsiteCms() });
  }));

  app.patch('/api/admin/website-cms', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const updated = await saveWebsiteCms(req.body);
    logAudit(req.authUser, 'UPDATE_WEBSITE_CMS', 'settings', 'website_cms_settings');
    res.json({ websiteCms: updated });
  }));

  app.get('/api/admin/seo', requireAdminPermission(['seo']), asyncRoute(async (_req, res) => {
    res.json({ seo: await getSeoSettings() });
  }));

  app.patch('/api/admin/seo', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    const updated = await saveSeoSettings(req.body);
    logAudit(req.authUser, 'UPDATE_SEO_SETTINGS', 'settings', 'seo_settings');
    res.json({ seo: updated });
  }));

  // Legal Policies CMS (22 Versioned Compliance Pages) & Policy Consent Audit Log

  app.get('/api/admin/legal-docs', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    if (!hasLegalCmsAccess(req, res)) return;
    res.json({ legalDocs: await getLegalDocuments({ includeAll: true }) });
  }));

  app.get('/api/admin/legal-docs/:slug/versions', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    if (!hasLegalCmsAccess(req, res)) return;
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const doc = await getLegalDocumentBySlug(slug, { includeAll: true });
    if (!doc) {
      res.status(404).json({ error: 'Legal document not found' });
      return;
    }
    res.json({ versions: await getLegalDocumentVersions(slug) });
  }));

  app.patch('/api/admin/legal-docs/:slug', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    if (!hasLegalCmsAccess(req, res)) return;
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const body = req.body as Partial<{
      title: string;
      summary: string;
      content: string;
      effectiveDate: string;
      status: 'draft' | 'published' | 'unpublished';
      seoTitle: string;
      seoDescription: string;
      changeNote: string;
    }>;
    if (body.content !== undefined && body.content.trim().length < 20) {
      res.status(400).json({ error: 'Policy content must be at least 20 characters.' });
      return;
    }
    const updated = await updateLegalDocument(slug, body, {
      name: req.authUser!.name,
      role: req.authUser!.role,
    });
    if (!updated) {
      res.status(404).json({ error: 'Legal document not found' });
      return;
    }
    logAudit(req.authUser, 'UPDATE_LEGAL_DOCUMENT', 'legal_document', slug, {
      versionNumber: updated.versionNumber,
      status: updated.status,
      changeNote: body.changeNote || '',
    });
    res.json({ doc: updated, versions: await getLegalDocumentVersions(slug) });
  }));

  app.post('/api/admin/legal-docs/:slug/restore/:versionId', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    if (!hasLegalCmsAccess(req, res)) return;
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const versionId = Number(req.params.versionId);
    const restored = await restoreLegalDocumentVersion(slug, versionId, {
      name: req.authUser!.name,
      role: req.authUser!.role,
    });
    if (!restored) {
      res.status(404).json({ error: 'Version or legal document not found' });
      return;
    }
    logAudit(req.authUser, 'RESTORE_LEGAL_DOCUMENT_VERSION', 'legal_document', slug, {
      restoredVersionId: versionId,
      newVersionNumber: restored.versionNumber,
    });
    res.json({ doc: restored, versions: await getLegalDocumentVersions(slug) });
  }));

  app.get('/api/admin/policy-acceptances', requireAdmin(['super_admin', 'admin', 'manager']), asyncRoute(async (req: AuthedRequest, res) => {
    if (!hasLegalCmsAccess(req, res)) return;
    res.json({ acceptances: await getPolicyAcceptances(200) });
  }));

  // Module 25: Branding Settings, Login History, Audit Logs & MongoDB Atlas Backup
  app.get('/api/admin/settings', requireAdminPermission(['settings']), asyncRoute(async (_req, res) => {
    res.json({ settings: await getSettings() });
  }));

  app.patch('/api/admin/settings', requireAdmin(['super_admin', 'admin']), asyncRoute(async (req: AuthedRequest, res) => {
    const updated = await saveSettings(req.body);
    logAudit(req.authUser, 'UPDATE_BRANDING_SETTINGS', 'settings', 'site_settings', req.body as Record<string, unknown>);
    res.json({ settings: updated });
  }));

  app.get('/api/admin/login-history', requireAdminPermission(['security']), asyncRoute(async (_req, res) => {
    const rows = await collections.login_history().find({}).sort({ id: -1 }).limit(120).toArray();
    res.json({
      history: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        identifier: r.identifier,
        role: r.role,
        status: r.status as 'success' | 'failed',
        ipAddress: r.ip_address || '',
        userAgent: r.user_agent || '',
        createdAt: r.created_at,
      })),
    });
  }));

  app.get('/api/admin/audit-logs', requireAdminPermission(['security']), asyncRoute(async (_req, res) => {
    const rows = await collections.audit_logs().find({}).sort({ id: -1 }).limit(150).toArray();
    res.json({
      logs: rows.map((r) => ({
        id: r.id,
        actorId: r.actor_id,
        actorName: r.actor_name,
        actorRole: r.actor_role,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        details: JSON.parse(String(r.details_json || '{}')) as Record<string, unknown>,
        createdAt: r.created_at,
      })),
    });
  }));

  // Super Admin ONLY: Security Activity Monitoring & Active Session Management
  app.get('/api/admin/security-events', requireAdmin(['super_admin']), asyncRoute(async (req, res) => {
    const severity = typeof req.query.severity === 'string' ? req.query.severity.trim().toLowerCase() : 'all';
    const limitRaw = Number(req.query.limit || 150);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 && limitRaw <= 300 ? Math.floor(limitRaw) : 150;

    const filter = severity === 'warning' || severity === 'critical' || severity === 'info'
      ? { severity }
      : {};
    const rows = await collections.security_events().find(filter).sort({ id: -1 }).limit(limit).toArray();

    res.json({
      events: rows.map((r) => ({
        id: r.id,
        eventType: r.event_type,
        severity: (r.severity || 'info') as 'info' | 'warning' | 'critical',
        userId: r.user_id,
        identifier: r.identifier || '',
        role: r.role || '',
        status: r.status || '',
        ipAddress: r.ip_address || '',
        userAgent: r.user_agent || '',
        description: r.description || '',
        createdAt: r.created_at,
      })),
    });
  }));

  app.get('/api/admin/sessions', requireAdmin(['super_admin']), asyncRoute(async (_req, res) => {
    const nowIso = new Date().toISOString();
    const sessions = await collections.user_sessions()
      .find({ revoked_at: '', expires_at: { $gt: nowIso } })
      .sort({ created_at: -1 })
      .limit(100)
      .toArray();
    const users = await collections.users()
      .find({ id: { $in: sessions.map((session) => session.user_id) } })
      .toArray();
    const usersById = new Map(users.map((user) => [user.id, user]));

    res.json({
      sessions: sessions.map((session) => ({
        sessionId: session.session_id,
        userId: session.user_id,
        userName: usersById.get(session.user_id)?.name || '',
        userPhone: usersById.get(session.user_id)?.phone || '',
        role: String(session.role || 'customer') as UserRole,
        portal: String(session.portal || 'customer') as 'customer' | 'admin',
        ipAddress: session.ip_address || '',
        userAgent: session.user_agent || '',
        createdAt: session.created_at,
        expiresAt: session.expires_at,
      })),
    });
  }));

  app.post('/api/admin/sessions/:sessionId/revoke', requireAdmin(['super_admin']), asyncRoute(async (req: AuthedRequest, res) => {
    const sessionId = String(req.params.sessionId || '').trim();
    if (!/^[a-f0-9]{16,96}$/i.test(sessionId)) {
      res.status(400).json({ error: 'Invalid session identifier' });
      return;
    }
    const existing = await collections.user_sessions().findOne({ session_id: sessionId, revoked_at: '' });
    if (!existing) {
      res.status(404).json({ error: 'Active session not found' });
      return;
    }
    await revokeSessionById(sessionId);
    logSecurityEvent(req, {
      eventType: 'SESSION_REVOKED',
      severity: 'warning',
      userId: existing.user_id,
      role: existing.role,
      status: 'revoked',
      description: `Active ${existing.portal} session revoked manually by Super Admin ${req.authUser!.name}.`,
    });
    logAudit(req.authUser, 'REVOKE_USER_SESSION', 'session', sessionId.slice(0, 12), {
      targetUserId: existing.user_id,
      portal: existing.portal,
    });
    res.json({ ok: true });
  }));

  app.get('/api/admin/backup', requireAdmin(['super_admin']), async (req: AuthedRequest, res) => {
    try {
      logAudit(req.authUser, 'DOWNLOAD_DB_BACKUP', 'system', 'database');
      const collectionNames = [
        'settings', 'users', 'otp_codes', 'locations', 'buses', 'routes', 'trips', 'seat_locks',
        'bookings', 'payments', 'languages', 'notifications', 'support_tickets', 'audit_logs',
        'payment_orders', 'webhook_events', 'coupons', 'bus_reviews', 'qr_payments',
        'login_history', 'legal_documents', 'legal_document_versions', 'policy_acceptances',
        'user_sessions', 'login_attempts', 'security_events',
      ] as const;
      const redact = (document: Record<string, unknown>): Record<string, unknown> => {
        const clone = { ...document };
        for (const key of ['password_hash', 'token', 'token_hash', 'code', 'otp_hash']) {
          if (key in clone) clone[key] = '[REDACTED]';
        }
        return clone;
      };
      res.setHeader('Content-Type', 'application/x-ndjson');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="jharkhand_tourist_redacted_export_${new Date().toISOString().slice(0, 10)}.jsonl"`
      );
      res.write(JSON.stringify({
        type: 'mongo-atlas-export',
        version: 1,
        exportedAt: new Date().toISOString(),
        note: 'Credentials and OTP values are redacted. For full rollback backups use 01_BACKEND/Database/backupMongo.ts on a trusted machine.',
      }) + '\n');
      for (const name of collectionNames) {
        const docs = await collections[name as keyof typeof collections]().find({}).toArray();
        for (const document of docs) {
          res.write(JSON.stringify({ collection: name, document: redact(document as Record<string, unknown>) }) + '\n');
        }
      }
      res.end();
    } catch (err) {
      console.error('Backup error:', err);
      res.status(500).json({ error: 'Database backup failed' });
    }
  });
}
