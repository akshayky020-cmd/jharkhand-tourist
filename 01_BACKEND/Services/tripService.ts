import { collections } from '../Database/mongo.ts';
import { isDemoDataVisible } from '../Config/dataPolicy.ts';
import { expireOverdueQrBookings } from './qrPaymentService.ts';
import type {
  BusType,
  RouteStop,
  SeatSpec,
  TripSearchResult,
  TripSnapshot,
  TripStatus,
} from '../Types/domain.ts';

export async function searchMongoTrips(params: {
  tripId?: number;
  from?: string;
  to?: string;
  date?: string;
  busType?: string;
  sessionId?: string;
  userId?: number | null;
  includeInactive?: boolean;
}): Promise<TripSearchResult[]> {
  await expireOverdueQrBookings();
  const today = new Date().toISOString().slice(0, 10);
  const tripFilter: Record<string, unknown> = {};
  if (params.tripId) tripFilter.id = params.tripId;
  if (!params.includeInactive) {
    tripFilter.status = 'scheduled';
    tripFilter.journey_date = { $gte: today };
  }
  if (params.date) tripFilter.journey_date = params.date;
  const [tripRows, busRows, routeRows] = await Promise.all([
    collections.trips().find(tripFilter).sort({ journey_date: 1, departure_time: 1 }).toArray(),
    collections.buses().find({}).toArray(),
    collections.routes().find({}).toArray(),
  ]);
  const buses = new Map(busRows.map((bus) => [bus.id, bus]));
  const routes = new Map(routeRows.map((route) => [route.id, route]));
  const ownerIds = Array.from(new Set(busRows.map((bus) => bus.owner_id).filter((id): id is number => typeof id === 'number')));
  const ownerRows = ownerIds.length
    ? await collections.users().find({ id: { $in: ownerIds }, role: 'bus_owner', auth_provider: { $ne: 'deleted' } }).toArray()
    : [];
  const activeOwnerIds = new Set(ownerRows.filter((owner) => Number(owner.is_active) === 1).map((owner) => Number(owner.id)));
  const demoVisible = isDemoDataVisible();
  const rows = tripRows.flatMap((trip) => {
    const bus = buses.get(trip.bus_id);
    const route = routes.get(trip.route_id);
    if (!bus || !route || (!params.includeInactive && (!bus.is_active || !route.is_active))) return [];
    if (!params.includeInactive && bus.owner_id && !activeOwnerIds.has(Number(bus.owner_id))) return [];
    if (!params.includeInactive && !demoVisible && (Number(bus.is_demo) === 1 || Number(route.is_demo) === 1)) return [];
    if (params.busType && params.busType !== 'all' && bus.bus_type !== params.busType) return [];
    return [{ trip, bus, route }];
  });
  if (!rows.length) return [];
  const tripIds = rows.map(({ trip }) => trip.id);
  const busIds = Array.from(new Set(rows.map(({ bus }) => bus.id)));
  const nowIso = new Date().toISOString();
  const [bookings, locks, reviews] = await Promise.all([
    collections.bookings().find({ trip_id: { $in: tripIds }, booking_status: { $ne: 'cancelled' } }).toArray(),
    collections.seat_locks().find({ trip_id: { $in: tripIds }, expires_at: { $gt: nowIso } }).toArray(),
    collections.bus_reviews().find({ bus_id: { $in: busIds } }).toArray(),
  ]);
  const fromNorm = (params.from || '').trim().toLowerCase();
  const toNorm = (params.to || '').trim().toLowerCase();
  return rows.flatMap(({ trip, bus, route }) => {
    const rawStops = trip.custom_stops_json && trip.custom_stops_json.trim().length > 2
      ? JSON.parse(trip.custom_stops_json) as RouteStop[]
      : JSON.parse(route.stops_json || '[]') as RouteStop[];
    const stops = [...rawStops].sort((a, b) => a.sequence - b.sequence);
    const matchesStop = (stop: RouteStop, query: string) =>
      stop.city.toLowerCase().includes(query) ||
      stop.standName.toLowerCase().includes(query) ||
      stop.state.toLowerCase().includes(query);
    if (fromNorm && toNorm) {
      const fromIndex = stops.findIndex((stop) => matchesStop(stop, fromNorm));
      if (fromIndex < 0 || !stops.some((stop, index) => index > fromIndex && matchesStop(stop, toNorm))) return [];
    } else if (fromNorm && !stops.some((stop) => matchesStop(stop, fromNorm))) return [];
    else if (toNorm && !stops.some((stop) => matchesStop(stop, toNorm))) return [];

    const tripBookings = bookings.filter((booking) => booking.trip_id === trip.id);
    const bookedSeats = new Set<string>();
    const bookedSeatGenders: Record<string, 'Male' | 'Female' | 'Other'> = {};
    let userHasBooking = false;
    for (const booking of tripBookings) {
      if (params.userId && booking.user_id === params.userId) userHasBooking = true;
      const gender = booking.passenger_gender;
      for (const seat of booking.seat_numbers || JSON.parse(booking.seat_numbers_json || '[]') as string[]) {
        bookedSeats.add(seat);
        if (gender === 'Male' || gender === 'Female' || gender === 'Other') bookedSeatGenders[seat] = gender;
      }
    }
    const tripLocks = locks.filter((lock) => lock.trip_id === trip.id);
    const lockedSeats: string[] = [];
    const myLockedSeats: string[] = [];
    for (const lock of tripLocks) {
      const mine = (params.sessionId && lock.session_id === params.sessionId) ||
        (params.userId && lock.user_id === params.userId);
      (mine ? myLockedSeats : lockedSeats).push(lock.seat_number);
    }
    const busReviews = reviews.filter((review) => review.bus_id === bus.id);
    const totalRating = busReviews.reduce((sum, review) => sum + Number(review.rating || 0), 0);
    const driverPhone = bus.driver_phone || '';
    const hideDriver = bus.hide_driver_until_booked === 1;
    return [{
      id: trip.id,
      busId: bus.id,
      routeId: route.id,
      journeyDate: trip.journey_date,
      departureTime: trip.departure_time,
      arrivalTime: trip.arrival_time,
      durationText: trip.duration_text,
      baseFare: trip.base_fare,
      originalFare: trip.original_fare || 0,
      status: trip.status as TripStatus,
      originCity: trip.custom_origin_city || stops[0]?.city || '',
      originState: stops[0]?.state || '',
      destinationCity: trip.custom_destination_city || stops[stops.length - 1]?.city || '',
      destinationState: stops[stops.length - 1]?.state || '',
      routeName: route.name,
      routeCode: route.code,
      stops,
      busName: bus.name,
      operatorName: bus.operator_name || 'Jharkhand Tourist',
      registrationNumber: bus.registration_number,
      busType: bus.bus_type as BusType,
      seatConfig: bus.seat_config === '2+2' ? '2+2' : '2+1',
      isPrimo: bus.is_primo === 1,
      onTimeGuarantee: bus.on_time_guarantee === 1,
      rating: busReviews.length ? Math.round((totalRating / busReviews.length) * 10) / 10 : null,
      reviewCount: busReviews.length,
      totalSeats: bus.total_seats || 36,
      availableSeats: Math.max(0, (bus.total_seats || 36) - bookedSeats.size - lockedSeats.length),
      bookedSeats: [...bookedSeats],
      bookedSeatGenders,
      lockedSeats,
      myLockedSeats,
      seatLayout: JSON.parse(bus.seat_layout_json || '[]') as SeatSpec[],
      amenities: JSON.parse(bus.amenities_json || '[]') as string[],
      photos: JSON.parse(bus.photos_json || '[]') as string[],
      driverName: bus.driver_name || '',
      driverPhone: !hideDriver || userHasBooking ? driverPhone : null,
      driverPhoneMasked: driverPhone.length < 6 ? 'Hidden until booked' : `${driverPhone.slice(0, Math.max(4, driverPhone.length - 5))}•••••`,
      hideDriverUntilBooked: hideDriver,
      contactPhone: bus.contact_phone || '',
      distanceKm: route.distance_km || 0,
    }];
  });
}

export async function getMongoTripSnapshot(tripId: number): Promise<TripSnapshot | null> {
  const trip = await collections.trips().findOne({ id: tripId });
  if (!trip) return null;
  const [bus, route] = await Promise.all([
    collections.buses().findOne({ id: trip.bus_id }),
    collections.routes().findOne({ id: trip.route_id }),
  ]);
  if (!bus || !route) return null;
  const rawStops = trip.custom_stops_json && trip.custom_stops_json.trim().length > 2
    ? JSON.parse(trip.custom_stops_json) as RouteStop[]
    : JSON.parse(route.stops_json || '[]') as RouteStop[];
  const stops = [...rawStops].sort((a, b) => a.sequence - b.sequence);
  const photos = JSON.parse(bus.photos_json || '[]') as string[];
  return {
    busName: bus.name,
    operatorName: bus.operator_name || 'Jharkhand Tourist',
    registrationNumber: bus.registration_number,
    busType: bus.bus_type,
    busPhoto: photos[0] || '',
    originCity: trip.custom_origin_city || stops[0]?.city || '',
    destinationCity: trip.custom_destination_city || stops[stops.length - 1]?.city || '',
    journeyDate: trip.journey_date,
    departureTime: trip.departure_time,
    arrivalTime: trip.arrival_time,
    durationText: trip.duration_text,
    routeName: route.name,
    driverName: bus.driver_name || '',
    contactPhone: bus.contact_phone || '',
  };
}

export async function computeCouponDiscount(
  rawCode: string | undefined,
  subtotal: number,
  tripMeta?: { routeId?: number; busId?: number }
): Promise<{ code: string; description: string; discountAmount: number; error?: string }> {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return { code: '', description: '', discountAmount: 0 };

  const row = await collections.coupons().findOne({ code, is_active: 1 });

  if (!row) {
    return { code, description: '', discountAmount: 0, error: `Coupon "${code}" is invalid or inactive.` };
  }
  const today = new Date().toISOString().slice(0, 10);
  if (row.start_date && row.start_date > today) {
    return { code, description: '', discountAmount: 0, error: `Coupon "${code}" is valid starting ${row.start_date}.` };
  }
  if (row.expires_at && row.expires_at < today) {
    return { code, description: '', discountAmount: 0, error: `Coupon "${code}" has expired.` };
  }
  if (Number(row.usage_limit || 0) > 0 && Number(row.used_count || 0) >= Number(row.usage_limit)) {
    return { code, description: '', discountAmount: 0, error: `Coupon "${code}" redemption limit reached.` };
  }
  if (row.route_id && tripMeta?.routeId && Number(row.route_id) !== Number(tripMeta.routeId)) {
    return { code, description: '', discountAmount: 0, error: `Coupon "${code}" is restricted to a different route.` };
  }
  if (row.bus_id && tripMeta?.busId && Number(row.bus_id) !== Number(tripMeta.busId)) {
    return { code, description: '', discountAmount: 0, error: `Coupon "${code}" is restricted to a specific coach.` };
  }
  if (subtotal < Number(row.min_fare || 0)) {
    return {
      code,
      description: String(row.description),
      discountAmount: 0,
      error: `Minimum booking fare of ₹${Number(row.min_fare).toLocaleString('en-IN')} required for ${code}.`,
    };
  }

  let discount = 0;
  if (row.discount_type === 'flat') {
    discount = Number(row.discount_value || 0);
  } else {
    discount = Math.round((subtotal * Number(row.discount_value || 0)) / 100);
    if (Number(row.max_discount || 0) > 0) {
      discount = Math.min(discount, Number(row.max_discount));
    }
  }
  discount = Math.max(0, Math.min(discount, Math.max(0, subtotal - 1)));
  return { code, description: String(row.description), discountAmount: discount };
}
