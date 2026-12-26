import { collections } from './mongo.ts';
import type { BookingDoc, BusDoc, LocationDoc, RouteDoc } from './mongo.ts';
import type {
  BookingItem,
  BusItem,
  BusType,
  LocationItem,
  RouteItem,
  RouteStop,
  SeatSpec,
  TripSearchResult,
  TripSnapshot,
  TripStatus,
} from '../Types/domain.ts';

function maskPhone(phone: string): string {
  if (!phone || phone.length < 6) return 'Hidden until booked';
  return `${phone.slice(0, Math.max(4, phone.length - 5))}•••••`;
}

export function mapLocation(row: LocationDoc): LocationItem {
  return {
    id: Number(row.id),
    city: String(row.city || ''),
    state: String(row.state || ''),
    standName: String(row.stand_name || ''),
    landmark: String(row.landmark || ''),
    type: String(row.type || 'stand') === 'city' ? 'city' : 'stand',
    isActive: Number(row.is_active) === 1,
    createdAt: String(row.created_at || ''),
  };
}

export function getSeatFare(baseFare: number, seat?: SeatSpec): number {
  return Math.max(0, Number(baseFare) + Number(seat?.fareDelta || 0));
}

export function computeSeatsSubtotal(
  baseFare: number,
  seatLayout: SeatSpec[],
  seatNumbers: string[]
): number {
  const byNumber = new Map<string, SeatSpec>();
  for (const seat of seatLayout) byNumber.set(seat.number, seat);
  return seatNumbers.reduce((sum, number) => sum + getSeatFare(baseFare, byNumber.get(number)), 0);
}

export function mapBus(row: BusDoc): BusItem {
  return {
    id: Number(row.id),
    name: String(row.name || ''),
    operatorName: String(row.operator_name || 'Jharkhand Tourist'),
    registrationNumber: String(row.registration_number || ''),
    busType: String(row.bus_type || 'AC Sleeper') as BusType,
    seatConfig: String(row.seat_config || '2+1') === '2+2' ? '2+2' : '2+1',
    totalSeats: Number(row.total_seats || 36),
    seatLayout: JSON.parse(String(row.seat_layout_json || '[]')) as SeatSpec[],
    amenities: JSON.parse(String(row.amenities_json || '[]')) as string[],
    photos: JSON.parse(String(row.photos_json || '[]')) as string[],
    driverName: String(row.driver_name || ''),
    driverPhone: String(row.driver_phone || ''),
    hideDriverUntilBooked: Number(row.hide_driver_until_booked) === 1,
    contactPhone: String(row.contact_phone || ''),
    isPrimo: Number(row.is_primo) === 1,
    onTimeGuarantee: Number(row.on_time_guarantee) === 1,
    isActive: Number(row.is_active) === 1,
    createdAt: String(row.created_at || ''),
    ownerId: row.owner_id !== null && row.owner_id !== undefined ? Number(row.owner_id) : null,
    driverUserId: row.driver_user_id !== null && row.driver_user_id !== undefined ? Number(row.driver_user_id) : null,
  };
}

export function mapRoute(row: RouteDoc): RouteItem {
  const stops = JSON.parse(String(row.stops_json || '[]')) as RouteStop[];
  const sorted = [...stops].sort((a, b) => a.sequence - b.sequence);
  return {
    id: Number(row.id),
    name: String(row.name || ''),
    code: String(row.code || ''),
    originLocationId: Number(row.origin_location_id),
    destinationLocationId: Number(row.destination_location_id),
    originCity: String(row.origin_city || sorted[0]?.city || ''),
    destinationCity: String(row.destination_city || sorted.at(-1)?.city || ''),
    stops: sorted,
    distanceKm: Number(row.distance_km || 0),
    isActive: Number(row.is_active) === 1,
    createdAt: String(row.created_at || ''),
    ownerId: row.owner_id !== null && row.owner_id !== undefined ? Number(row.owner_id) : null,
  };
}

export function deriveBookingRefundStatus(row: Pick<BookingDoc, 'booking_status' | 'payment_status' | 'refund_amount' | 'refund_status'>): BookingItem['refundStatus'] {
  const stored = String(row.refund_status || '');
  if (['not_applicable', 'pending', 'processing', 'processed', 'failed'].includes(stored)) {
    return stored as BookingItem['refundStatus'];
  }
  const paymentStatus = String(row.payment_status || 'pending');
  const bookingStatus = String(row.booking_status || 'confirmed');
  const refundAmount = Number(row.refund_amount || 0);
  if (paymentStatus === 'refunded') return 'processed';
  if (bookingStatus === 'cancelled' && refundAmount > 0) return 'pending';
  if (bookingStatus === 'cancelled' || paymentStatus === 'refund_pending') return 'not_applicable';
  return undefined;
}

export function mapBooking(row: BookingDoc): BookingItem {
  const bookingStatus = String(row.booking_status || 'confirmed') as BookingItem['bookingStatus'];
  const paymentStatus = String(row.payment_status || 'pending') as BookingItem['paymentStatus'];
  return {
    id: Number(row.id),
    bookingCode: String(row.booking_code),
    tripId: Number(row.trip_id),
    userId: row.user_id !== null && row.user_id !== undefined ? Number(row.user_id) : null,
    channel: String(row.channel || 'website') as BookingItem['channel'],
    passengerName: String(row.passenger_name || ''),
    passengerPhone: String(row.passenger_phone || ''),
    passengerEmail: String(row.passenger_email || ''),
    passengerAge: row.passenger_age !== null && row.passenger_age !== undefined ? Number(row.passenger_age) : null,
    passengerGender: String(row.passenger_gender || ''),
    seatNumbers: JSON.parse(String(row.seat_numbers_json || '[]')) as string[],
    boardingPoint: String(row.boarding_point || ''),
    droppingPoint: String(row.dropping_point || ''),
    totalFare: Number(row.total_fare || 0),
    paymentMethod: String(row.payment_method || 'upi') as BookingItem['paymentMethod'],
    paymentStatus,
    bookingStatus,
    razorpayOrderId: row.razorpay_order_id ? String(row.razorpay_order_id) : null,
    razorpayPaymentId: row.razorpay_payment_id ? String(row.razorpay_payment_id) : null,
    utrReference: row.utr_reference ? String(row.utr_reference) : undefined,
    paymentScreenshotUrl: row.payment_screenshot_url ? String(row.payment_screenshot_url) : undefined,
    qrVerificationStatus: (row.qr_verification_status ? String(row.qr_verification_status) : '') as BookingItem['qrVerificationStatus'],
    qrHoldExpiresAt: row.payment_hold_expires_at ? String(row.payment_hold_expires_at) : undefined,
    tripSnapshot: JSON.parse(String(row.trip_snapshot_json || '{}')) as TripSnapshot,
    cancellationReason: row.cancellation_reason ? String(row.cancellation_reason) : null,
    cancellationReference: row.cancellation_ref
      ? String(row.cancellation_ref)
      : bookingStatus === 'cancelled'
      ? `CXL-${String(row.booking_code)}`
      : undefined,
    refundAmount: Number(row.refund_amount || 0),
    refundStatus: deriveBookingRefundStatus(row),
    couponCode: row.coupon_code ? String(row.coupon_code) : undefined,
    discountAmount: row.discount_amount ? Number(row.discount_amount) : 0,
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

export async function searchTrips(params: {
  tripId?: number;
  from?: string;
  to?: string;
  date?: string;
  busType?: string;
  sessionId?: string;
  userId?: number | null;
  includeInactive?: boolean;
}): Promise<TripSearchResult[]> {
  const nowIso = new Date().toISOString();
  await collections.seat_locks().deleteMany({ expires_at: { $lte: nowIso } });

  const tripFilter: Record<string, unknown> = {};
  if (params.tripId) tripFilter.id = params.tripId;
  if (!params.includeInactive) {
    tripFilter.status = 'scheduled';
    tripFilter.journey_date = { $gte: nowIso.slice(0, 10) };
  }
  if (params.date) tripFilter.journey_date = params.date;

  const tripRows = await collections.trips().find(tripFilter).sort({ journey_date: 1, departure_time: 1 }).toArray();
  const busIds = [...new Set(tripRows.map((row) => row.bus_id))];
  const routeIds = [...new Set(tripRows.map((row) => row.route_id))];
  const tripIds = tripRows.map((row) => row.id);

  const buses = await collections.buses().find({ id: { $in: busIds }, ...(!params.includeInactive ? { is_active: 1 } : {}) }).toArray();
  const routes = await collections.routes().find({ id: { $in: routeIds }, ...(!params.includeInactive ? { is_active: 1 } : {}) }).toArray();
  const busById = new Map(buses.map((bus) => [bus.id, bus]));
  const routeById = new Map(routes.map((route) => [route.id, route]));

  const activeBookings = await collections.bookings().find({
    trip_id: { $in: tripIds },
    booking_status: { $ne: 'cancelled' },
  }).toArray();
  const locks = await collections.seat_locks().find({
    trip_id: { $in: tripIds },
    expires_at: { $gt: nowIso },
  }).toArray();
  const reviews = await collections.bus_reviews().find({ bus_id: { $in: busIds } }).toArray();

  const reviewStats = new Map<number, { rating: number | null; count: number }>();
  for (const busId of busIds) {
    const items = reviews.filter((review) => review.bus_id === busId);
    if (items.length === 0) {
      reviewStats.set(busId, { rating: null, count: 0 });
    } else {
      const average = items.reduce((sum, review) => sum + Number(review.rating || 0), 0) / items.length;
      reviewStats.set(busId, { rating: Math.round(average * 10) / 10, count: items.length });
    }
  }

  const results: TripSearchResult[] = [];
  const fromNorm = (params.from || '').trim().toLowerCase();
  const toNorm = (params.to || '').trim().toLowerCase();

  for (const trip of tripRows) {
    const bus = busById.get(trip.bus_id);
    const route = routeById.get(trip.route_id);
    if (!bus || !route) continue;
    if (params.busType && params.busType !== 'all' && bus.bus_type !== params.busType) continue;

    const customStops = trip.custom_stops_json && String(trip.custom_stops_json).trim().length > 2
      ? JSON.parse(String(trip.custom_stops_json)) as RouteStop[]
      : JSON.parse(route.stops_json || '[]') as RouteStop[];
    const stops = [...customStops].sort((a, b) => a.sequence - b.sequence);
    const matchesStop = (stop: RouteStop, query: string) =>
      stop.city.toLowerCase().includes(query) ||
      stop.standName.toLowerCase().includes(query) ||
      stop.state.toLowerCase().includes(query);
    if (fromNorm && !stops.some((stop) => matchesStop(stop, fromNorm))) continue;
    if (toNorm && !stops.some((stop) => matchesStop(stop, toNorm))) continue;
    if (fromNorm && toNorm) {
      const fromIndex = stops.findIndex((stop) => matchesStop(stop, fromNorm));
      const toIndex = stops.findIndex((stop, index) => index > fromIndex && matchesStop(stop, toNorm));
      if (fromIndex === -1 || toIndex === -1) continue;
    }

    const tripBookings = activeBookings.filter((booking) => booking.trip_id === trip.id);
    const bookedSeats = new Set<string>();
    const bookedSeatGenders: Record<string, 'Male' | 'Female' | 'Other'> = {};
    let userHasBooking = false;
    for (const booking of tripBookings) {
      if (params.userId && booking.user_id === params.userId) userHasBooking = true;
      const gender = booking.passenger_gender === 'Male' || booking.passenger_gender === 'Female' || booking.passenger_gender === 'Other'
        ? booking.passenger_gender
        : null;
      for (const seat of JSON.parse(booking.seat_numbers_json || '[]') as string[]) {
        bookedSeats.add(seat);
        if (gender) bookedSeatGenders[seat] = gender;
      }
    }

    const tripLocks = locks.filter((lock) => lock.trip_id === trip.id);
    const lockedSeats: string[] = [];
    const myLockedSeats: string[] = [];
    for (const lock of tripLocks) {
      const isMine =
        (params.sessionId && lock.session_id === params.sessionId) ||
        (params.userId && lock.user_id === params.userId);
      if (isMine) myLockedSeats.push(lock.seat_number);
      else lockedSeats.push(lock.seat_number);
    }

    const seatLayout = JSON.parse(bus.seat_layout_json || '[]') as SeatSpec[];
    const amenities = JSON.parse(bus.amenities_json || '[]') as string[];
    const photos = JSON.parse(bus.photos_json || '[]') as string[];
    const review = reviewStats.get(bus.id) || { rating: null, count: 0 };
    const hideDriver = bus.hide_driver_until_booked === 1;
    const origin = trip.custom_origin_city || stops[0]?.city || '';
    const destination = trip.custom_destination_city || stops.at(-1)?.city || '';

    results.push({
      id: trip.id,
      busId: bus.id,
      routeId: route.id,
      journeyDate: trip.journey_date,
      departureTime: trip.departure_time,
      arrivalTime: trip.arrival_time,
      durationText: trip.duration_text,
      baseFare: trip.base_fare,
      originalFare: trip.original_fare,
      status: trip.status as TripStatus,
      originCity: origin,
      originState: stops[0]?.state || '',
      destinationCity: destination,
      destinationState: stops.at(-1)?.state || '',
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
      rating: review.rating,
      reviewCount: review.count,
      totalSeats: bus.total_seats,
      availableSeats: Math.max(0, bus.total_seats - bookedSeats.size - lockedSeats.length),
      bookedSeats: Array.from(bookedSeats),
      bookedSeatGenders,
      lockedSeats,
      myLockedSeats,
      seatLayout,
      amenities,
      photos,
      driverName: String(bus.driver_name || ''),
      driverPhone: !hideDriver || userHasBooking ? String(bus.driver_phone || '') : null,
      driverPhoneMasked: maskPhone(String(bus.driver_phone || '')),
      hideDriverUntilBooked: hideDriver,
      contactPhone: String(bus.contact_phone || ''),
      distanceKm: route.distance_km,
    });
  }
  return results;
}

export async function getTripSnapshot(tripId: number): Promise<TripSnapshot | null> {
  const trip = await collections.trips().findOne({ id: tripId });
  if (!trip) return null;
  const bus = await collections.buses().findOne({ id: trip.bus_id });
  const route = await collections.routes().findOne({ id: trip.route_id });
  if (!bus || !route) return null;

  const stops = trip.custom_stops_json && String(trip.custom_stops_json).trim().length > 2
    ? JSON.parse(String(trip.custom_stops_json)) as RouteStop[]
    : JSON.parse(route.stops_json || '[]') as RouteStop[];
  const sorted = [...stops].sort((a, b) => a.sequence - b.sequence);
  const photos = JSON.parse(bus.photos_json || '[]') as string[];
  return {
    busName: bus.name,
    operatorName: bus.operator_name || 'Jharkhand Tourist',
    registrationNumber: bus.registration_number,
    busType: bus.bus_type,
    busPhoto: photos[0] || '',
    originCity: trip.custom_origin_city || sorted[0]?.city || '',
    destinationCity: trip.custom_destination_city || sorted.at(-1)?.city || '',
    journeyDate: trip.journey_date,
    departureTime: trip.departure_time,
    arrivalTime: trip.arrival_time,
    durationText: trip.duration_text,
    routeName: route.name,
    driverName: bus.driver_name,
    contactPhone: bus.contact_phone,
  };
}
