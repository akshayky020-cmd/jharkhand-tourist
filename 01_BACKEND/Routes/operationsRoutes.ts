import type express from 'express';
import { buildSeatLayout } from '../Database/db.ts';
import {
  collections,
  getNextSequenceId,
  isMongoDuplicateKeyError,
  type BookingDoc,
  type BusDoc,
  type RouteDoc,
  type TripDoc,
  type UserDoc,
} from '../Database/mongo.ts';
import { mapBooking, mapBus, mapRoute } from '../Database/queries.ts';
import {
  hashPassword,
  logAudit,
  logSecurityEvent,
  requireBusOwner,
  requireDriver,
  revokeAllUserSessions,
  validateStrongPassword,
  type AuthedRequest,
} from '../Authentication/auth.ts';
import { asyncRoute, rateLimit } from '../Middleware/security.ts';
import { sanitizeMediaUrl } from '../Services/mediaService.ts';
import { getSettings } from '../Services/settingsService.ts';
import type { BusType, RouteStop, TripStatus } from '../Types/domain.ts';

const VALID_BUS_TYPES: BusType[] = [
  'Volvo Multi-Axle AC Sleeper',
  'AC Sleeper',
  'AC Seater + Sleeper',
  'AC Seater',
  'Non-AC Sleeper',
  'Non-AC Seater + Sleeper',
  'Non-AC Seater',
];
const VALID_TRIP_STATUSES: TripStatus[] = ['scheduled', 'departed', 'completed', 'cancelled'];

function cleanText(value: unknown, max = 120): string {
  return String(value ?? '').trim().slice(0, max);
}

function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));
}

function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function normalizeStops(raw: unknown): RouteStop[] | null {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 30) return null;
  const cleaned: RouteStop[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null;
    const stop = item as Partial<RouteStop>;
    const locationId = Number(stop.locationId);
    const city = cleanText(stop.city);
    const state = cleanText(stop.state);
    const standName = cleanText(stop.standName);
    const sequence = Number(stop.sequence);
    const offsetMinutes = Number(stop.offsetMinutes ?? 0);
    if (!Number.isInteger(locationId) || locationId <= 0 || !city || !state || !standName || !Number.isFinite(sequence) || !Number.isFinite(offsetMinutes) || offsetMinutes < 0) {
      return null;
    }
    cleaned.push({
      locationId,
      city,
      state,
      standName,
      sequence,
      offsetMinutes,
      boardingAllowed: stop.boardingAllowed !== false,
      droppingAllowed: stop.droppingAllowed !== false,
    });
  }
  const sorted = cleaned.sort((a, b) => a.sequence - b.sequence);
  if (new Set(sorted.map((s) => s.locationId)).size !== sorted.length) return null;
  return sorted;
}

function ownerTripView(
  trip: TripDoc,
  bus: BusDoc,
  route: RouteDoc,
  bookingRows: BookingDoc[]
) {
  const bookedSeats = new Set<string>();
  for (const booking of bookingRows) {
    if (booking.booking_status === 'cancelled') continue;
    for (const seat of booking.seat_numbers || []) bookedSeats.add(seat);
  }
  return {
    id: Number(trip.id),
    busId: Number(trip.bus_id),
    routeId: Number(trip.route_id),
    journeyDate: trip.journey_date,
    departureTime: trip.departure_time,
    arrivalTime: trip.arrival_time,
    durationText: trip.duration_text || '',
    baseFare: Number(trip.base_fare),
    originalFare: Number(trip.original_fare || 0),
    status: trip.status as TripStatus,
    customOriginCity: trip.custom_origin_city || '',
    customDestinationCity: trip.custom_destination_city || '',
    customStops: trip.custom_stops_json ? (JSON.parse(trip.custom_stops_json) as RouteStop[]) : [],
    busName: bus.name,
    registrationNumber: bus.registration_number,
    busType: bus.bus_type,
    totalSeats: Number(bus.total_seats || 0),
    routeName: route.name,
    routeCode: route.code,
    bookedSeatCount: bookedSeats.size,
    availableSeatCount: Math.max(0, Number(bus.total_seats || 0) - bookedSeats.size),
    driverUserId: bus.driver_user_id ?? null,
    driverName: bus.driver_name || '',
    isActive: Number(bus.is_active) === 1 && Number(route.is_active) === 1,
  };
}

export function registerOperationsRoutes(app: express.Express): void {
  const ownerOnly = requireBusOwner();
  const driverOnly = requireDriver();

  // =========================================================================
  // BUS OWNER PORTAL APIs (strictly scoped to owner_id on every query)
  // =========================================================================

  app.get('/api/owner/overview', ownerOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const ownerId = req.authUser!.id;
    const buses = await collections.buses().find({ owner_id: ownerId }).sort({ id: -1 }).toArray();
    const busIds = buses.map((b) => b.id);
    const [routes, trips] = await Promise.all([
      collections.routes().find({ owner_id: ownerId }).toArray(),
      busIds.length ? collections.trips().find({ bus_id: { $in: busIds } }).sort({ journey_date: 1, departure_time: 1 }).toArray() : Promise.resolve([]),
    ]);
    const tripRouteIds = [...new Set(trips.map((t) => t.route_id))];
    const referencedRoutes = tripRouteIds.length
      ? await collections.routes().find({ id: { $in: tripRouteIds } }).toArray()
      : [];
    const routeById = new Map(referencedRoutes.map((r) => [r.id, r]));
    const tripIds = trips.map((t) => t.id);
    const bookings = tripIds.length
      ? await collections.bookings().find({ trip_id: { $in: tripIds } }).sort({ id: -1 }).toArray()
      : [];
    const today = new Date().toISOString().slice(0, 10);
    const activeBookings = bookings.filter((b) => b.booking_status !== 'cancelled');
    const upcomingTrips = trips.filter((t) => t.status === 'scheduled' && t.journey_date >= today);
    const paidEarnings = bookings
      .filter((b) => b.payment_status === 'paid')
      .reduce((sum, b) => sum + Number(b.total_fare || 0), 0);
    const confirmedBookingValue = activeBookings.reduce((sum, b) => sum + Number(b.total_fare || 0), 0);
    res.json({
      stats: {
        buses: buses.length,
        activeBuses: buses.filter((b) => b.is_active === 1).length,
        routes: routes.length,
        upcomingTrips: upcomingTrips.length,
        totalBookings: activeBookings.length,
        pendingPayments: activeBookings.filter((b) => b.payment_status === 'pending').length,
        paidEarnings,
        confirmedBookingValue,
      },
      buses: buses.map((b) => mapBus(b)),
      upcomingTrips: upcomingTrips.slice(0, 10).map((t) => {
        const bus = buses.find((b) => b.id === t.bus_id);
        const route = routeById.get(t.route_id);
        return bus && route ? ownerTripView(t, bus, route, bookings.filter((b) => b.trip_id === t.id)) : null;
      }).filter(Boolean),
      recentBookings: bookings.slice(0, 8).map((b) => mapBooking(b)),
    });
  }));

  app.get('/api/owner/buses', ownerOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const rows = await collections.buses().find({ owner_id: req.authUser!.id }).sort({ id: -1 }).toArray();
    res.json({ buses: rows.map((r) => mapBus(r)) });
  }));

  app.post('/api/owner/buses', ownerOnly, rateLimit('owner-bus-create', 20, 60 * 60 * 1000), asyncRoute(async (req: AuthedRequest, res) => {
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
    }>;
    const name = cleanText(body.name);
    const registrationNumber = cleanText(body.registrationNumber, 30).toUpperCase();
    const busType = body.busType;
    const totalSeats = Number(body.totalSeats);
    if (!name || !registrationNumber || !busType || !VALID_BUS_TYPES.includes(busType) || !Number.isFinite(totalSeats) || totalSeats < 12 || totalSeats > 60) {
      res.status(400).json({ error: 'Bus name, registration number, valid bus type, and total seats (12-60) are required.' });
      return;
    }
    const cfg: '2+1' | '2+2' = body.seatConfig === '2+2' ? '2+2' : '2+1';
    const settings = await getSettings();
    try {
      const row: BusDoc = {
        id: await getNextSequenceId('buses'),
        name,
        operator_name: cleanText(body.operatorName) || req.authUser!.name || settings.companyName || 'Jharkhand Tourist',
        registration_number: registrationNumber,
        bus_type: busType,
        seat_config: cfg,
        total_seats: totalSeats,
        seat_layout_json: JSON.stringify(buildSeatLayout(busType, totalSeats, cfg)),
        amenities_json: JSON.stringify(Array.isArray(body.amenities) ? body.amenities.map((a) => cleanText(a, 60)).filter(Boolean).slice(0, 20) : ['AC', 'Charging Point']),
        photos_json: JSON.stringify(Array.isArray(body.photos) ? body.photos.map((p) => sanitizeMediaUrl(p)).filter(Boolean).slice(0, 10) : []),
        driver_name: cleanText(body.driverName),
        driver_phone: cleanText(body.driverPhone, 20),
        hide_driver_until_booked: body.hideDriverUntilBooked === false ? 0 : 1,
        contact_phone: cleanText(body.contactPhone, 20) || settings.supportPhone || req.authUser!.phone || '',
        is_primo: body.isPrimo ? 1 : 0,
        on_time_guarantee: body.onTimeGuarantee ? 1 : 0,
        is_active: 1,
        created_at: new Date().toISOString(),
        owner_id: req.authUser!.id,
        driver_user_id: null,
      };
      await collections.buses().insertOne(row);
      logAudit(req.authUser, 'OWNER_CREATE_BUS', 'bus', row.id, { registrationNumber });
      res.json({ bus: mapBus(row) });
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        res.status(409).json({ error: 'A bus with this registration number already exists.' });
        return;
      }
      console.error('Owner create bus error:', err);
      res.status(500).json({ error: 'Unable to create bus right now.' });
    }
  }));

  app.patch('/api/owner/buses/:id', ownerOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const ownerId = req.authUser!.id;
    const existing = Number.isInteger(id) ? await collections.buses().findOne({ id, owner_id: ownerId }) : null;
    if (!existing) {
      res.status(404).json({ error: 'Bus not found in your fleet.' });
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
      driverUserId: number | null;
    }>;
    const nextType = body.busType ?? (String(existing.bus_type) as BusType);
    const nextSeats = body.totalSeats !== undefined ? Number(body.totalSeats) : Number(existing.total_seats);
    const nextCfg: '2+1' | '2+2' = body.seatConfig ?? (String(existing.seat_config || '2+1') === '2+2' ? '2+2' : '2+1');
    if (!VALID_BUS_TYPES.includes(nextType) || !Number.isFinite(nextSeats) || nextSeats < 12 || nextSeats > 60) {
      res.status(400).json({ error: 'Valid bus type and total seats (12-60) are required.' });
      return;
    }
    const layoutChanged = body.busType !== undefined || body.totalSeats !== undefined || body.seatConfig !== undefined;
    const updates: Partial<BusDoc> = {
      ...(body.name !== undefined ? { name: cleanText(body.name) } : {}),
      ...(body.operatorName !== undefined ? { operator_name: cleanText(body.operatorName) } : {}),
      ...(body.registrationNumber !== undefined ? { registration_number: cleanText(body.registrationNumber, 30).toUpperCase() } : {}),
      ...(body.busType !== undefined ? { bus_type: nextType } : {}),
      ...(body.seatConfig !== undefined ? { seat_config: nextCfg } : {}),
      ...(body.totalSeats !== undefined ? { total_seats: nextSeats } : {}),
      ...(layoutChanged ? { seat_layout_json: JSON.stringify(buildSeatLayout(nextType, nextSeats, nextCfg)) } : {}),
      ...(Array.isArray(body.amenities) ? { amenities_json: JSON.stringify(body.amenities.map((a) => cleanText(a, 60)).filter(Boolean).slice(0, 20)) } : {}),
      ...(Array.isArray(body.photos) ? { photos_json: JSON.stringify(body.photos.map((p) => sanitizeMediaUrl(p)).filter(Boolean).slice(0, 10)) } : {}),
      ...(body.driverName !== undefined ? { driver_name: cleanText(body.driverName) } : {}),
      ...(body.driverPhone !== undefined ? { driver_phone: cleanText(body.driverPhone, 20) } : {}),
      ...(body.hideDriverUntilBooked !== undefined ? { hide_driver_until_booked: body.hideDriverUntilBooked ? 1 : 0 } : {}),
      ...(body.contactPhone !== undefined ? { contact_phone: cleanText(body.contactPhone, 20) } : {}),
      ...(body.isPrimo !== undefined ? { is_primo: body.isPrimo ? 1 : 0 } : {}),
      ...(body.onTimeGuarantee !== undefined ? { on_time_guarantee: body.onTimeGuarantee ? 1 : 0 } : {}),
      ...(body.isActive !== undefined ? { is_active: body.isActive ? 1 : 0 } : {}),
    };
    if (body.driverUserId !== undefined) {
      if (body.driverUserId === null || Number(body.driverUserId) === 0) {
        updates.driver_user_id = null;
      } else {
        const driverId = Number(body.driverUserId);
        const driver = Number.isInteger(driverId)
          ? await collections.users().findOne({ id: driverId, role: 'driver', is_active: 1, auth_provider: { $ne: 'deleted' } })
          : null;
        if (!driver || (driver.owner_id !== null && driver.owner_id !== undefined && Number(driver.owner_id) !== ownerId)) {
          res.status(400).json({ error: 'Selected driver account is not available to your fleet.' });
          return;
        }
        updates.driver_user_id = driverId;
        if (body.driverName === undefined) updates.driver_name = String(driver.name || '');
        if (body.driverPhone === undefined) updates.driver_phone = String(driver.phone || '');
        if (driver.owner_id === null || driver.owner_id === undefined) {
          await collections.users().updateOne({ id: driverId, role: 'driver' }, { $set: { owner_id: ownerId } });
        }
      }
    }
    if (updates.name !== undefined && !updates.name) {
      res.status(400).json({ error: 'Bus name cannot be empty.' });
      return;
    }
    try {
      await collections.buses().updateOne({ id, owner_id: ownerId }, { $set: updates });
      logAudit(req.authUser, 'OWNER_UPDATE_BUS', 'bus', id, { ...updates, driver_user_id: updates.driver_user_id });
      res.json({ bus: mapBus({ ...existing, ...updates }) });
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        res.status(409).json({ error: 'A bus with this registration number already exists.' });
        return;
      }
      console.error('Owner update bus error:', err);
      res.status(500).json({ error: 'Unable to update bus right now.' });
    }
  }));

  app.get('/api/owner/routes', ownerOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const ownerId = req.authUser!.id;
    const rows = await collections.routes().find({
      is_active: 1,
      $or: [{ owner_id: ownerId }, { owner_id: null }, { owner_id: { $exists: false } }],
    }).sort({ id: 1 }).toArray();
    const locationRows = await collections.locations().find({}).toArray();
    const locationById = new Map(locationRows.map((loc) => [loc.id, loc]));
    res.json({
      routes: rows.map((route) => ({
        ...mapRoute({
          ...route,
          origin_city: locationById.get(route.origin_location_id)?.city || '',
          destination_city: locationById.get(route.destination_location_id)?.city || '',
        }),
        isOwn: Number(route.owner_id) === ownerId,
        editable: Number(route.owner_id) === ownerId,
      })),
    });
  }));

  app.post('/api/owner/routes', ownerOnly, rateLimit('owner-route-create', 30, 60 * 60 * 1000), asyncRoute(async (req: AuthedRequest, res) => {
    const { name, code, stops, distanceKm } = req.body as {
      name?: string;
      code?: string;
      stops?: unknown;
      distanceKm?: number;
    };
    const cleanName = cleanText(name);
    const cleanCode = cleanText(code, 30).toUpperCase();
    const sortedStops = normalizeStops(stops);
    if (!cleanName || !/^[A-Z0-9_-]{3,30}$/.test(cleanCode) || !sortedStops) {
      res.status(400).json({ error: 'Route name, unique code (3-30 letters/numbers), and 2-30 valid unique stops are required.' });
      return;
    }
    const locationIds = sortedStops.map((s) => s.locationId);
    const foundLocations = await collections.locations().countDocuments({ id: { $in: locationIds }, is_active: 1 });
    if (foundLocations !== locationIds.length) {
      res.status(400).json({ error: 'All route stops must reference active locations.' });
      return;
    }
    try {
      const row: RouteDoc = {
        id: await getNextSequenceId('routes'),
        name: cleanName,
        code: cleanCode,
        origin_location_id: sortedStops[0].locationId,
        destination_location_id: sortedStops[sortedStops.length - 1].locationId,
        origin_city: sortedStops[0].city,
        destination_city: sortedStops[sortedStops.length - 1].city,
        stops_json: JSON.stringify(sortedStops),
        distance_km: Number.isFinite(Number(distanceKm)) && Number(distanceKm) >= 0 ? Number(distanceKm) : 0,
        is_active: 1,
        created_at: new Date().toISOString(),
        owner_id: req.authUser!.id,
      };
      await collections.routes().insertOne(row);
      logAudit(req.authUser, 'OWNER_CREATE_ROUTE', 'route', row.id, { code: cleanCode, stops: sortedStops.length });
      res.json({ route: { ...mapRoute(row), isOwn: true, editable: true } });
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        res.status(409).json({ error: 'Route code already exists. Choose a different code.' });
        return;
      }
      console.error('Owner create route error:', err);
      res.status(500).json({ error: 'Unable to create route right now.' });
    }
  }));

  app.patch('/api/owner/routes/:id', ownerOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const ownerId = req.authUser!.id;
    const existing = Number.isInteger(id)
      ? await collections.routes().findOne({ id, owner_id: ownerId })
      : null;
    if (!existing) {
      res.status(404).json({ error: 'Route not found or is a platform route you cannot edit.' });
      return;
    }
    const body = req.body as { name?: string; stops?: unknown; distanceKm?: number; isActive?: boolean };
    const nextStops = body.stops !== undefined ? normalizeStops(body.stops) : (JSON.parse(String(existing.stops_json || '[]')) as RouteStop[]);
    if (!nextStops) {
      res.status(400).json({ error: 'Route must contain 2-30 valid unique stops.' });
      return;
    }
    if (body.stops !== undefined) {
      const ids = nextStops.map((s) => s.locationId);
      const count = await collections.locations().countDocuments({ id: { $in: ids }, is_active: 1 });
      if (count !== ids.length) {
        res.status(400).json({ error: 'All route stops must reference active locations.' });
        return;
      }
    }
    if (body.distanceKm !== undefined && (!Number.isFinite(Number(body.distanceKm)) || Number(body.distanceKm) < 0)) {
      res.status(400).json({ error: 'Distance must be a non-negative number.' });
      return;
    }
    const updates: Partial<RouteDoc> = {
      ...(body.name !== undefined ? { name: cleanText(body.name) } : {}),
      origin_location_id: nextStops[0].locationId,
      destination_location_id: nextStops[nextStops.length - 1].locationId,
      origin_city: nextStops[0].city,
      destination_city: nextStops[nextStops.length - 1].city,
      stops_json: JSON.stringify(nextStops),
      ...(body.distanceKm !== undefined ? { distance_km: Number(body.distanceKm) } : {}),
      ...(body.isActive !== undefined ? { is_active: body.isActive ? 1 : 0 } : {}),
    };
    if (updates.name !== undefined && !updates.name) {
      res.status(400).json({ error: 'Route name cannot be empty.' });
      return;
    }
    await collections.routes().updateOne({ id, owner_id: ownerId }, { $set: updates });
    logAudit(req.authUser, 'OWNER_UPDATE_ROUTE', 'route', id, { name: updates.name, isActive: body.isActive });
    res.json({ route: { ...mapRoute({ ...existing, ...updates }), isOwn: true, editable: true } });
  }));

  app.delete('/api/owner/routes/:id', ownerOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const ownerId = req.authUser!.id;
    const existing = Number.isInteger(id) ? await collections.routes().findOne({ id, owner_id: ownerId }) : null;
    if (!existing) {
      res.status(404).json({ error: 'Route not found or cannot be deleted.' });
      return;
    }
    const hasTrips = await collections.trips().countDocuments({ route_id: id });
    if (hasTrips > 0) {
      res.status(409).json({ error: 'Route has trips. Deactivate it instead so schedules remain intact.' });
      return;
    }
    await collections.routes().deleteOne({ id, owner_id: ownerId });
    logAudit(req.authUser, 'OWNER_DELETE_ROUTE', 'route', id);
    res.json({ ok: true });
  }));

  app.get('/api/owner/trips', ownerOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const ownerId = req.authUser!.id;
    const [buses, routes] = await Promise.all([
      collections.buses().find({ owner_id: ownerId }).toArray(),
      collections.routes().find({}).toArray(),
    ]);
    const busIds = buses.map((b) => b.id);
    const trips = busIds.length
      ? await collections.trips().find({ bus_id: { $in: busIds } }).sort({ journey_date: 1, departure_time: 1 }).toArray()
      : [];
    const bookings = trips.length
      ? await collections.bookings().find({ trip_id: { $in: trips.map((t) => t.id) } }).toArray()
      : [];
    const busById = new Map(buses.map((b) => [b.id, b]));
    const routeById = new Map(routes.map((r) => [r.id, r]));
    const tripsOut = trips.map((trip) => {
      const bus = busById.get(trip.bus_id)!;
      const route = routeById.get(trip.route_id) || ({ id: trip.route_id, name: '', code: '' } as RouteDoc);
      return ownerTripView(trip, bus, route, bookings.filter((b) => b.trip_id === trip.id));
    });
    res.json({ trips: tripsOut });
  }));

  app.post('/api/owner/trips', ownerOnly, rateLimit('owner-trip-create', 60, 60 * 60 * 1000), asyncRoute(async (req: AuthedRequest, res) => {
    const ownerId = req.authUser!.id;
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
      customStops: unknown;
    }>;
    const busId = Number(body.busId);
    const routeId = Number(body.routeId);
    const journeyDate = cleanText(body.journeyDate, 10);
    const departureTime = cleanText(body.departureTime, 5);
    const arrivalTime = cleanText(body.arrivalTime, 5);
    const baseFare = Number(body.baseFare);
    const originalFare = Number(body.originalFare || 0);
    const bus = Number.isInteger(busId) ? await collections.buses().findOne({ id: busId, owner_id: ownerId }) : null;
    const route = Number.isInteger(routeId)
      ? await collections.routes().findOne({
          id: routeId,
          is_active: 1,
          $or: [{ owner_id: ownerId }, { owner_id: null }, { owner_id: { $exists: false } }],
        })
      : null;
    if (!bus || !route) {
      res.status(404).json({ error: 'Select one of your buses and an accessible active route.' });
      return;
    }
    if (!isValidDate(journeyDate) || !isValidTime(departureTime) || !isValidTime(arrivalTime) || !Number.isFinite(baseFare) || baseFare <= 0 || (body.originalFare !== undefined && (!Number.isFinite(originalFare) || originalFare < 0))) {
      res.status(400).json({ error: 'Valid journey date (YYYY-MM-DD), HH:MM times, and positive fare are required.' });
      return;
    }
    const customStops = body.customStops !== undefined ? normalizeStops(body.customStops) : null;
    if (body.customStops !== undefined && !customStops) {
      res.status(400).json({ error: 'Custom stops must contain valid stops.' });
      return;
    }
    const now = new Date().toISOString();
    const newId = await getNextSequenceId('trips');
    const trip: TripDoc = {
      id: newId,
      bus_id: busId,
      route_id: routeId,
      journey_date: journeyDate,
      departure_time: departureTime,
      arrival_time: arrivalTime,
      duration_text: cleanText(body.durationText, 40) || '12h 00m',
      base_fare: baseFare,
      original_fare: originalFare,
      custom_origin_city: cleanText(body.customOriginCity),
      custom_destination_city: cleanText(body.customDestinationCity),
      custom_stops_json: customStops ? JSON.stringify(customStops) : '',
      status: 'scheduled',
      created_at: now,
      updated_at: now,
    };
    await collections.trips().insertOne(trip);
    logAudit(req.authUser, 'OWNER_CREATE_TRIP', 'trip', newId, { busId, routeId, journeyDate, baseFare });
    res.json({ trip: ownerTripView(trip, bus, route, []) });
  }));

  app.patch('/api/owner/trips/:id', ownerOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const ownerId = req.authUser!.id;
    const existing = Number.isInteger(id) ? await collections.trips().findOne({ id }) : null;
    const existingBus = existing ? await collections.buses().findOne({ id: existing.bus_id, owner_id: ownerId }) : null;
    if (!existing || !existingBus) {
      res.status(404).json({ error: 'Trip not found in your fleet.' });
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
      customStops: unknown;
      status: TripStatus;
    }>;
    const updates: Partial<TripDoc> = { updated_at: new Date().toISOString() };
    if (body.busId !== undefined) {
      const nextBus = Number.isInteger(Number(body.busId))
        ? await collections.buses().findOne({ id: Number(body.busId), owner_id: ownerId })
        : null;
      if (!nextBus) {
        res.status(400).json({ error: 'Selected bus does not belong to your fleet.' });
        return;
      }
      updates.bus_id = nextBus.id;
    }
    if (body.routeId !== undefined) {
      const nextRoute = Number.isInteger(Number(body.routeId))
        ? await collections.routes().findOne({
            id: Number(body.routeId),
            is_active: 1,
            $or: [{ owner_id: ownerId }, { owner_id: null }, { owner_id: { $exists: false } }],
          })
        : null;
      if (!nextRoute) {
        res.status(400).json({ error: 'Selected route is not accessible.' });
        return;
      }
      updates.route_id = nextRoute.id;
    }
    if (body.journeyDate !== undefined) {
      const date = cleanText(body.journeyDate, 10);
      if (!isValidDate(date)) {
        res.status(400).json({ error: 'Journey date must be YYYY-MM-DD.' });
        return;
      }
      updates.journey_date = date;
    }
    if (body.departureTime !== undefined) {
      const time = cleanText(body.departureTime, 5);
      if (!isValidTime(time)) {
        res.status(400).json({ error: 'Departure time must be HH:MM.' });
        return;
      }
      updates.departure_time = time;
    }
    if (body.arrivalTime !== undefined) {
      const time = cleanText(body.arrivalTime, 5);
      if (!isValidTime(time)) {
        res.status(400).json({ error: 'Arrival time must be HH:MM.' });
        return;
      }
      updates.arrival_time = time;
    }
    if (body.durationText !== undefined) updates.duration_text = cleanText(body.durationText, 40) || '12h 00m';
    if (body.baseFare !== undefined) {
      const fare = Number(body.baseFare);
      if (!Number.isFinite(fare) || fare <= 0) {
        res.status(400).json({ error: 'Base fare must be positive.' });
        return;
      }
      updates.base_fare = fare;
    }
    if (body.originalFare !== undefined) {
      const fare = Number(body.originalFare);
      if (!Number.isFinite(fare) || fare < 0) {
        res.status(400).json({ error: 'Original fare must be a non-negative number.' });
        return;
      }
      updates.original_fare = fare;
    }
    if (body.customOriginCity !== undefined) updates.custom_origin_city = cleanText(body.customOriginCity);
    if (body.customDestinationCity !== undefined) updates.custom_destination_city = cleanText(body.customDestinationCity);
    if (body.customStops !== undefined) {
      const stops = body.customStops === null || (Array.isArray(body.customStops) && body.customStops.length === 0)
        ? null
        : normalizeStops(body.customStops);
      if (body.customStops !== null && !(Array.isArray(body.customStops) && body.customStops.length === 0) && !stops) {
        res.status(400).json({ error: 'Custom stops are invalid.' });
        return;
      }
      updates.custom_stops_json = stops ? JSON.stringify(stops) : '';
    }
    if (body.status !== undefined) {
      if (!VALID_TRIP_STATUSES.includes(body.status)) {
        res.status(400).json({ error: 'Invalid trip status.' });
        return;
      }
      updates.status = body.status;
    }
    await collections.trips().updateOne({ id }, { $set: updates });
    logAudit(req.authUser, 'OWNER_UPDATE_TRIP', 'trip', id, { ...updates });
    const updatedTrip = { ...existing, ...updates } as TripDoc;
    const updatedBus = await collections.buses().findOne({ id: updatedTrip.bus_id, owner_id: ownerId });
    const updatedRoute = await collections.routes().findOne({ id: updatedTrip.route_id });
    const bookings = await collections.bookings().find({ trip_id: id }).toArray();
    res.json({
      trip: ownerTripView(
        updatedTrip,
        updatedBus || existingBus,
        updatedRoute || ({ id: updatedTrip.route_id, name: '', code: '' } as RouteDoc),
        bookings
      ),
    });
  }));

  app.delete('/api/owner/trips/:id', ownerOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const ownerId = req.authUser!.id;
    const trip = Number.isInteger(id) ? await collections.trips().findOne({ id }) : null;
    const bus = trip ? await collections.buses().findOne({ id: trip.bus_id, owner_id: ownerId }) : null;
    if (!trip || !bus) {
      res.status(404).json({ error: 'Trip not found in your fleet.' });
      return;
    }
    const activeBookings = await collections.bookings().countDocuments({ trip_id: id, booking_status: { $ne: 'cancelled' } });
    if (activeBookings > 0) {
      res.status(409).json({ error: 'Trip has active bookings. Cancel the trip instead of deleting it.' });
      return;
    }
    await collections.seat_locks().deleteMany({ trip_id: id });
    await collections.trips().deleteOne({ id });
    logAudit(req.authUser, 'OWNER_DELETE_TRIP', 'trip', id);
    res.json({ ok: true });
  }));

  app.get('/api/owner/bookings', ownerOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const ownerId = req.authUser!.id;
    const buses = await collections.buses().find({ owner_id: ownerId }).toArray();
    const busIds = buses.map((b) => b.id);
    if (!busIds.length) {
      res.json({ bookings: [] });
      return;
    }
    const trips = await collections.trips().find({ bus_id: { $in: busIds } }).toArray();
    const tripIds = trips.map((t) => t.id);
    if (!tripIds.length) {
      res.json({ bookings: [] });
      return;
    }
    const rows = await collections.bookings().find({ trip_id: { $in: tripIds } }).sort({ id: -1 }).limit(500).toArray();
    const tripById = new Map(trips.map((t) => [t.id, t]));
    const busById = new Map(buses.map((b) => [b.id, b]));
    res.json({
      bookings: rows.map((booking) => {
        const trip = tripById.get(booking.trip_id);
        const bus = trip ? busById.get(trip.bus_id) : null;
        return {
          ...mapBooking(booking),
          trip: trip
            ? {
                journeyDate: trip.journey_date,
                departureTime: trip.departure_time,
                busName: bus?.name || '',
                registrationNumber: bus?.registration_number || '',
                status: trip.status,
              }
            : null,
        };
      }),
    });
  }));

  app.get('/api/owner/drivers', ownerOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const ownerId = req.authUser!.id;
    const [drivers, buses] = await Promise.all([
      collections.users().find({ role: 'driver', owner_id: ownerId, auth_provider: { $ne: 'deleted' } }).sort({ id: -1 }).toArray(),
      collections.buses().find({ owner_id: ownerId }).toArray(),
    ]);
    res.json({
      drivers: drivers.map((driver) => ({
        id: Number(driver.id),
        name: driver.name,
        phone: driver.phone,
        email: driver.email || '',
        isActive: Number(driver.is_active) === 1,
        ownerId: Number(driver.owner_id),
        assignedBuses: buses
          .filter((bus) => Number(bus.driver_user_id) === Number(driver.id))
          .map((bus) => ({ id: bus.id, name: bus.name, registrationNumber: bus.registration_number })),
      })),
    });
  }));

  app.post('/api/owner/drivers', ownerOnly, rateLimit('owner-driver-create', 20, 60 * 60 * 1000), asyncRoute(async (req: AuthedRequest, res) => {
    const ownerId = req.authUser!.id;
    const body = req.body as { name?: string; phone?: string; email?: string; password?: string };
    const name = cleanText(body.name);
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    const email = cleanText(body.email, 160).toLowerCase();
    const password = String(body.password || '');
    if (!name || name.length < 2 || phone.length !== 10 || !password) {
      res.status(400).json({ error: 'Driver name, valid 10-digit phone, and password are required.' });
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const pwdCheck = validateStrongPassword(password);
    if (!pwdCheck.valid) {
      res.status(400).json({ error: pwdCheck.error || 'Weak password' });
      return;
    }
    const conflict = await collections.users().findOne({
      auth_provider: { $ne: 'deleted' },
      $or: [{ phone }, ...(email ? [{ email }] : [])],
    });
    if (conflict) {
      res.status(409).json({ error: 'Phone number or email address is already registered.' });
      return;
    }
    try {
      const userId = await getNextSequenceId('users');
      const now = new Date().toISOString();
      const user: UserDoc = {
        id: userId,
        name,
        phone,
        email,
        password_hash: hashPassword(password),
        auth_provider: 'password',
        role: 'driver',
        preferred_lang: 'en',
        is_active: 1,
        created_at: now,
        permissions_json: '[]',
        last_login_at: '',
        owner_id: ownerId,
      };
      await collections.users().insertOne(user);
      logAudit(req.authUser, 'OWNER_CREATE_DRIVER', 'user', userId, { phone });
      logSecurityEvent(req, {
        eventType: 'DRIVER_ACCOUNT_CREATED',
        severity: 'info',
        userId,
        identifier: email || phone,
        role: 'driver',
        status: 'created',
        description: `Driver account created by bus owner ${req.authUser!.name}.`,
      });
      res.json({
        driver: { id: userId, name, phone, email, isActive: true, ownerId, assignedBuses: [] },
      });
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        res.status(409).json({ error: 'Phone number or email address is already registered.' });
        return;
      }
      console.error('Owner create driver error:', err);
      res.status(500).json({ error: 'Unable to create driver account right now.' });
    }
  }));

  app.patch('/api/owner/drivers/:id', ownerOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const ownerId = req.authUser!.id;
    const existing = Number.isInteger(id)
      ? await collections.users().findOne({ id, role: 'driver', owner_id: ownerId, auth_provider: { $ne: 'deleted' } })
      : null;
    if (!existing) {
      res.status(404).json({ error: 'Driver not found in your account.' });
      return;
    }
    const body = req.body as { name?: string; phone?: string; email?: string; isActive?: boolean };
    const nextName = body.name !== undefined ? cleanText(body.name) : String(existing.name || '');
    const nextPhone = body.phone !== undefined ? String(body.phone).replace(/\D/g, '').slice(-10) : String(existing.phone || '');
    const nextEmail = body.email !== undefined ? cleanText(body.email, 160).toLowerCase() : String(existing.email || '');
    const nextActive = body.isActive === undefined ? Number(existing.is_active) : body.isActive ? 1 : 0;
    if (nextName.length < 2) {
      res.status(400).json({ error: 'Driver name must be at least 2 characters.' });
      return;
    }
    if (nextPhone.length !== 10) {
      res.status(400).json({ error: 'Valid 10-digit phone number is required.' });
      return;
    }
    if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const conflict = await collections.users().findOne({
      id: { $ne: id },
      auth_provider: { $ne: 'deleted' },
      $or: [{ phone: nextPhone }, ...(nextEmail ? [{ email: nextEmail }] : [])],
    });
    if (conflict) {
      res.status(409).json({ error: 'Phone number or email address is already registered.' });
      return;
    }
    try {
      await collections.users().updateOne(
        { id, role: 'driver', owner_id: ownerId },
        { $set: { name: nextName, phone: nextPhone, email: nextEmail, is_active: nextActive } }
      );
      if (nextActive === 0) await revokeAllUserSessions(id);
      logAudit(req.authUser, 'OWNER_UPDATE_DRIVER', 'user', id, { isActive: nextActive === 1 });
      const buses = await collections.buses().find({ owner_id: ownerId, driver_user_id: id }).toArray();
      res.json({
        driver: {
          id,
          name: nextName,
          phone: nextPhone,
          email: nextEmail,
          isActive: nextActive === 1,
          ownerId,
          assignedBuses: buses.map((bus) => ({ id: bus.id, name: bus.name, registrationNumber: bus.registration_number })),
        },
      });
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        res.status(409).json({ error: 'Phone number or email address is already registered.' });
        return;
      }
      console.error('Owner update driver error:', err);
      res.status(500).json({ error: 'Unable to update driver right now.' });
    }
  }));

  // =========================================================================
  // BUS DRIVER APIs (strictly scoped to buses where driver_user_id = driver)
  // =========================================================================

  async function assignedTripsForDriver(driverId: number) {
    const buses = await collections.buses().find({ driver_user_id: driverId }).toArray();
    const busIds = buses.map((b) => b.id);
    const trips = busIds.length
      ? await collections.trips().find({ bus_id: { $in: busIds } }).sort({ journey_date: 1, departure_time: 1 }).toArray()
      : [];
    const routes = trips.length
      ? await collections.routes().find({ id: { $in: Array.from(new Set(trips.map((t) => t.route_id))) } }).toArray()
      : [];
    const routeById = new Map(routes.map((r) => [r.id, r]));
    const busById = new Map(buses.map((b) => [b.id, b]));
    return {
      buses,
      trips: trips.map((trip) => {
        const bus = busById.get(trip.bus_id)!;
        const route = routeById.get(trip.route_id);
        return {
          ...ownerTripView(trip, bus, route || ({ id: trip.route_id, name: '', code: '' } as RouteDoc), []),
          stops: route ? (JSON.parse(String(route.stops_json || '[]')) as RouteStop[]) : [],
        };
      }),
    };
  }

  app.get('/api/driver/overview', driverOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const { buses, trips } = await assignedTripsForDriver(req.authUser!.id);
    const today = new Date().toISOString().slice(0, 10);
    res.json({
      driver: {
        id: req.authUser!.id,
        name: req.authUser!.name,
        phone: req.authUser!.phone,
        email: req.authUser!.email,
      },
      stats: {
        assignedBuses: buses.length,
        upcomingTrips: trips.filter((t) => t.status === 'scheduled' && t.journeyDate >= today).length,
        completedTrips: trips.filter((t) => t.status === 'completed').length,
      },
      buses: buses.map((b) => mapBus(b)),
      trips,
    });
  }));

  app.get('/api/driver/trips', driverOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const { trips } = await assignedTripsForDriver(req.authUser!.id);
    res.json({ trips });
  }));

  app.get('/api/driver/trips/:id/passengers', driverOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const tripId = Number(req.params.id);
    const trip = Number.isInteger(tripId) ? await collections.trips().findOne({ id: tripId }) : null;
    const bus = trip ? await collections.buses().findOne({ id: trip.bus_id, driver_user_id: req.authUser!.id }) : null;
    if (!trip || !bus) {
      res.status(404).json({ error: 'Trip not found or not assigned to you.' });
      return;
    }
    const route = await collections.routes().findOne({ id: trip.route_id });
    const rows = await collections.bookings().find({ trip_id: tripId }).sort({ id: 1 }).limit(300).toArray();
    res.json({
      trip: {
        id: trip.id,
        journeyDate: trip.journey_date,
        departureTime: trip.departure_time,
        arrivalTime: trip.arrival_time,
        status: trip.status,
        busName: bus.name,
        registrationNumber: bus.registration_number,
        routeName: route?.name || '',
      },
      passengers: rows.map((booking) => ({
        id: booking.id,
        bookingCode: booking.booking_code,
        passengerName: booking.passenger_name,
        passengerPhone: booking.passenger_phone,
        passengerAge: booking.passenger_age,
        passengerGender: booking.passenger_gender,
        seatNumbers: booking.seat_numbers || JSON.parse(String(booking.seat_numbers_json || '[]')) as string[],
        boardingPoint: booking.boarding_point,
        droppingPoint: booking.dropping_point,
        paymentMethod: booking.payment_method,
        paymentStatus: booking.payment_status,
        bookingStatus: booking.booking_status,
      })),
    });
  }));

  app.patch('/api/driver/trips/:id/status', driverOnly, asyncRoute(async (req: AuthedRequest, res) => {
    const tripId = Number(req.params.id);
    const requestedStatus = String((req.body as { status?: string }).status || '') as TripStatus;
    if (!['departed', 'completed'].includes(requestedStatus)) {
      res.status(403).json({ error: 'Drivers may only mark an assigned trip as departed or completed.' });
      return;
    }
    const trip = Number.isInteger(tripId) ? await collections.trips().findOne({ id: tripId }) : null;
    const bus = trip ? await collections.buses().findOne({ id: trip.bus_id, driver_user_id: req.authUser!.id }) : null;
    if (!trip || !bus) {
      res.status(404).json({ error: 'Trip not found or not assigned to you.' });
      return;
    }
    const validTransition =
      (trip.status === 'scheduled' && requestedStatus === 'departed') ||
      (trip.status === 'departed' && requestedStatus === 'completed');
    if (!validTransition) {
      res.status(409).json({
        error: `Cannot change trip status from ${trip.status} to ${requestedStatus}. Allowed flow: scheduled -> departed -> completed.`,
      });
      return;
    }
    const now = new Date().toISOString();
    const result = await collections.trips().updateOne(
      { id: tripId, status: trip.status },
      { $set: { status: requestedStatus, updated_at: now } }
    );
    if (result.matchedCount === 0) {
      res.status(409).json({ error: 'Trip status was updated by another request. Refresh and try again.' });
      return;
    }
    logAudit(req.authUser, 'DRIVER_UPDATE_TRIP_STATUS', 'trip', tripId, {
      from: trip.status,
      to: requestedStatus,
    });
    res.json({ ok: true, trip: { id: tripId, status: requestedStatus, updatedAt: now } });
  }));
}
