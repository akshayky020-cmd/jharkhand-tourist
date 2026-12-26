/**
 * Idempotent demo-route seed for the Jharkhand Tourist project.
 *
 * Usage:
 *   npx tsx 01_BACKEND/Database/seedDemoRoutes.ts
 *   npx tsx 01_BACKEND/Database/seedDemoRoutes.ts --dry-run
 *   npx tsx 01_BACKEND/Database/seedDemoRoutes.ts --verify
 *   npx tsx 01_BACKEND/Database/seedDemoRoutes.ts --test --with-test-users
 *   npx tsx 01_BACKEND/Database/seedDemoRoutes.ts --test --days=7
 *
 * Safety:
 *   - Never updates existing non-demo records.
 *   - Never updates demo records that already exist (preserves Admin edits).
 *   - Only creates missing demo locations/routes/buses/trips.
 *   - Test users are created only when --test is used (MONGODB_TEST_URI).
 *   - Does not touch users, bookings, security_events or the 65 audit rows.
 */
import { loadBackendEnv } from '../Config/environment.ts';
import {
  closeMongo,
  collections,
  connectMongo,
  getNextSequenceId,
} from './mongo.ts';
import type { BusDoc, LocationDoc, RouteDoc, TripDoc, UserDoc } from './mongo.ts';
import { buildSeatLayout } from './db.ts';
import { hashPassword } from '../Authentication/auth.ts';
import type { RouteStop } from '../Types/domain.ts';

const DEMO_SOURCE = 'jt-demo-routes-v1';
const DEMO_PREFIX = '[DEMO]';
const DEFAULT_DAYS = 7;
const DEFAULT_PHOTO = '/src/assets/images/bus_volvo_sleeper_1795159782213.jpg';

interface DemoLocation {
  city: string;
  state: string;
  standName: string;
  landmark: string;
}

interface DemoRoute {
  from: string;
  to: string;
  code: string;
  distanceKm: number;
  durationMinutes: number;
  departureTime: string;
  arrivalTime: string;
  durationText: string;
  baseFare: number;
}

interface DemoBus {
  name: string;
  registrationNumber: string;
  busType: BusDoc['bus_type'];
  seatConfig: '2+1' | '2+2';
  totalSeats: number;
  amenities: string[];
  isPrimo: boolean;
}

const DEMO_LOCATIONS: DemoLocation[] = [
  { city: 'Deoghar', state: 'Jharkhand', standName: 'Baba Dham Bus Stand (Demo)', landmark: 'Baba Baidyanath Dham Temple' },
  { city: 'Surat', state: 'Gujarat', standName: 'Surat Central Bus Stand (Demo)', landmark: 'Surat Railway Station' },
  { city: 'Vapi', state: 'Gujarat', standName: 'Vapi GIDC Bus Stand (Demo)', landmark: 'Vapi Railway Station' },
  { city: 'Mumbai', state: 'Maharashtra', standName: 'Mumbai Central Bus Stand (Demo)', landmark: 'Mumbai Central Station' },
  { city: 'Ahmedabad', state: 'Gujarat', standName: 'Ahmedabad Paldi Bus Stand (Demo)', landmark: 'Paldi Bus Terminal' },
  { city: 'Rajkot', state: 'Gujarat', standName: 'Rajkot Central Bus Stand (Demo)', landmark: 'Rajkot Railway Station' },
  { city: 'Jamnagar', state: 'Gujarat', standName: 'Jamnagar Bus Stand (Demo)', landmark: 'Jamnagar Railway Station' },
  { city: 'Gandhidham', state: 'Gujarat', standName: 'Gandhidham Bus Stand (Demo)', landmark: 'Gandhidham Railway Station' },
  { city: 'Hyderabad', state: 'Telangana', standName: 'Hyderabad MGBS (Demo)', landmark: 'Mahatma Gandhi Bus Station' },
  { city: 'Bengaluru', state: 'Karnataka', standName: 'Bengaluru Majestic Bus Stand (Demo)', landmark: 'Kempegowda Bus Station' },
];

const DEMO_ROUTES: DemoRoute[] = [
  // Outbound: Deoghar (Baba Dham) -> Gujarat / Maharashtra
  { from: 'Deoghar', to: 'Surat', code: 'DEMO-DEO-SUR', distanceKm: 1850, durationMinutes: 840, departureTime: '18:30', arrivalTime: '08:30 +1d', durationText: '14h 00m', baseFare: 1800 },
  { from: 'Deoghar', to: 'Vapi', code: 'DEMO-DEO-VAP', distanceKm: 1900, durationMinutes: 870, departureTime: '18:30', arrivalTime: '09:00 +1d', durationText: '14h 30m', baseFare: 1700 },
  { from: 'Deoghar', to: 'Mumbai', code: 'DEMO-DEO-MUM', distanceKm: 1950, durationMinutes: 1140, departureTime: '17:00', arrivalTime: '12:00 +1d', durationText: '19h 00m', baseFare: 2200 },
  { from: 'Deoghar', to: 'Ahmedabad', code: 'DEMO-DEO-AHM', distanceKm: 1800, durationMinutes: 1050, departureTime: '17:30', arrivalTime: '11:00 +1d', durationText: '17h 30m', baseFare: 2000 },
  { from: 'Deoghar', to: 'Rajkot', code: 'DEMO-DEO-RAJ', distanceKm: 2000, durationMinutes: 1200, departureTime: '17:00', arrivalTime: '13:00 +1d', durationText: '20h 00m', baseFare: 2300 },
  { from: 'Deoghar', to: 'Jamnagar', code: 'DEMO-DEO-JAM', distanceKm: 2150, durationMinutes: 1290, departureTime: '16:30', arrivalTime: '14:00 +1d', durationText: '21h 30m', baseFare: 2500 },
  { from: 'Deoghar', to: 'Gandhidham', code: 'DEMO-DEO-GAN', distanceKm: 2200, durationMinutes: 1350, departureTime: '16:00', arrivalTime: '14:30 +1d', durationText: '22h 30m', baseFare: 2600 },

  // Return: Gujarat / Maharashtra / Telangana / Karnataka -> Deoghar
  { from: 'Surat', to: 'Deoghar', code: 'DEMO-SUR-DEO', distanceKm: 1850, durationMinutes: 840, departureTime: '19:00', arrivalTime: '09:00 +1d', durationText: '14h 00m', baseFare: 1800 },
  { from: 'Vapi', to: 'Deoghar', code: 'DEMO-VAP-DEO', distanceKm: 1900, durationMinutes: 870, departureTime: '19:30', arrivalTime: '10:00 +1d', durationText: '14h 30m', baseFare: 1700 },
  { from: 'Mumbai', to: 'Deoghar', code: 'DEMO-MUM-DEO', distanceKm: 1950, durationMinutes: 1140, departureTime: '16:00', arrivalTime: '11:00 +1d', durationText: '19h 00m', baseFare: 2200 },
  { from: 'Ahmedabad', to: 'Deoghar', code: 'DEMO-AHM-DEO', distanceKm: 1800, durationMinutes: 1050, departureTime: '17:00', arrivalTime: '10:30 +1d', durationText: '17h 30m', baseFare: 2000 },
  { from: 'Rajkot', to: 'Deoghar', code: 'DEMO-RAJ-DEO', distanceKm: 2000, durationMinutes: 1200, departureTime: '16:00', arrivalTime: '12:00 +1d', durationText: '20h 00m', baseFare: 2300 },
  { from: 'Jamnagar', to: 'Deoghar', code: 'DEMO-JAM-DEO', distanceKm: 2150, durationMinutes: 1290, departureTime: '15:30', arrivalTime: '13:00 +1d', durationText: '21h 30m', baseFare: 2500 },
  { from: 'Gandhidham', to: 'Deoghar', code: 'DEMO-GAN-DEO', distanceKm: 2200, durationMinutes: 1350, departureTime: '15:00', arrivalTime: '13:30 +1d', durationText: '22h 30m', baseFare: 2600 },
  { from: 'Hyderabad', to: 'Deoghar', code: 'DEMO-HYD-DEO', distanceKm: 1500, durationMinutes: 1080, departureTime: '16:00', arrivalTime: '10:00 +1d', durationText: '18h 00m', baseFare: 1600 },
  { from: 'Bengaluru', to: 'Deoghar', code: 'DEMO-BEN-DEO', distanceKm: 2000, durationMinutes: 1260, departureTime: '15:00', arrivalTime: '12:00 +1d', durationText: '21h 00m', baseFare: 2800 },
];

const DEMO_BUSES: DemoBus[] = [
  {
    name: `${DEMO_PREFIX} Volvo Multi-Axle AC Sleeper 01`,
    registrationNumber: 'DEMO-JH-01',
    busType: 'Volvo Multi-Axle AC Sleeper',
    seatConfig: '2+1',
    totalSeats: 36,
    amenities: ['AC', 'Charging Point', 'Water Bottle', 'Blanket', 'Reading Light'],
    isPrimo: true,
  },
  {
    name: `${DEMO_PREFIX} AC Sleeper 02`,
    registrationNumber: 'DEMO-JH-02',
    busType: 'AC Sleeper',
    seatConfig: '2+1',
    totalSeats: 36,
    amenities: ['AC', 'Charging Point', 'Water Bottle', 'Blanket'],
    isPrimo: false,
  },
  {
    name: `${DEMO_PREFIX} AC Seater + Sleeper 03`,
    registrationNumber: 'DEMO-JH-03',
    busType: 'AC Seater + Sleeper',
    seatConfig: '2+2',
    totalSeats: 40,
    amenities: ['AC', 'Charging Point', 'Water Bottle'],
    isPrimo: false,
  },
  {
    name: `${DEMO_PREFIX} AC Seater 04`,
    registrationNumber: 'DEMO-JH-04',
    busType: 'AC Seater',
    seatConfig: '2+2',
    totalSeats: 40,
    amenities: ['AC', 'Charging Point'],
    isPrimo: false,
  },
];

function parseArgs(argv: string[]) {
  return {
    dryRun: argv.includes('--dry-run'),
    verify: argv.includes('--verify'),
    test: argv.includes('--test'),
    withTestUsers: argv.includes('--with-test-users'),
    days: Math.max(
      1,
      Math.min(
        30,
        Number((argv.find((arg) => arg.startsWith('--days=')) || '--days=7').split('=')[1]) || DEFAULT_DAYS
      )
    ),
  };
}

function isoDateOffset(offsetDays: number): string {
  const now = new Date();
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays));
  return date.toISOString().slice(0, 10);
}

function makeTestMongoUri(baseUri: string): string {
  const normalized = baseUri.replace(/^mongodb\+srv:/i, 'https:').replace(/^mongodb:/i, 'http:');
  const parsed = new URL(normalized);
  const currentDb = decodeURIComponent(parsed.pathname.replace(/^\/+/, '').split('/')[0] || '').trim();
  const sourceDb = currentDb || 'jharkhand_tourist';
  const testDb = /(^|[_-])test($|[_-])/i.test(sourceDb) ? sourceDb : `${sourceDb}_test`;
  parsed.pathname = `/${testDb}`;
  return parsed
    .toString()
    .replace(/^https:/i, 'mongodb+srv:')
    .replace(/^http:/i, 'mongodb:');
}

function enableTestMode(): string {
  loadBackendEnv();
  const baseUri = String(process.env.MONGODB_URI || '').trim();
  if (!baseUri) throw new Error('MONGODB_URI is required in 01_BACKEND/.env to derive MONGODB_TEST_URI.');
  const testUri = makeTestMongoUri(baseUri);
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_TEST_URI = testUri;
  const normalized = testUri.replace(/^mongodb\+srv:/i, 'https:').replace(/^mongodb:/i, 'http:');
  return decodeURIComponent(new URL(normalized).pathname.replace(/^\/+/, '').split('/')[0] || '');
}

async function ensureLocation(location: DemoLocation): Promise<{ doc: LocationDoc; created: boolean }> {
  const existing = await collections.locations().findOne(
    { city: location.city, state: location.state },
    { sort: { id: 1 } }
  );
  if (existing) {
    return { doc: existing, created: false };
  }
  const now = new Date().toISOString();
  const doc: LocationDoc = {
    id: await getNextSequenceId('locations'),
    city: location.city,
    state: location.state,
    stand_name: location.standName,
    landmark: location.landmark,
    type: 'stand',
    is_active: 1,
    created_at: now,
    is_demo: 1,
    seed_source: DEMO_SOURCE,
  };
  await collections.locations().insertOne(doc);
  return { doc, created: true };
}

async function ensureRoute(
  route: DemoRoute,
  origin: LocationDoc,
  destination: LocationDoc
): Promise<{ doc: RouteDoc; created: boolean }> {
  const existing = await collections.routes().findOne({ code: route.code });
  if (existing) {
    if (existing.seed_source !== DEMO_SOURCE) {
      throw new Error(
        `Route code ${route.code} already belongs to a non-demo route (id ${existing.id}). Refusing to overwrite it.`
      );
    }
    return { doc: existing, created: false };
  }
  const stops: RouteStop[] = [
    {
      locationId: origin.id,
      city: origin.city,
      state: origin.state,
      standName: origin.stand_name,
      sequence: 1,
      offsetMinutes: 0,
      boardingAllowed: true,
      droppingAllowed: true,
    },
    {
      locationId: destination.id,
      city: destination.city,
      state: destination.state,
      standName: destination.stand_name,
      sequence: 2,
      offsetMinutes: route.durationMinutes,
      boardingAllowed: true,
      droppingAllowed: true,
    },
  ];
  const now = new Date().toISOString();
  const doc: RouteDoc = {
    id: await getNextSequenceId('routes'),
    name: `${route.from} → ${route.to} (Demo)`,
    code: route.code,
    origin_location_id: origin.id,
    destination_location_id: destination.id,
    origin_city: origin.city,
    destination_city: destination.city,
    stops_json: JSON.stringify(stops),
    distance_km: route.distanceKm,
    is_active: 1,
    created_at: now,
    is_demo: 1,
    seed_source: DEMO_SOURCE,
  };
  await collections.routes().insertOne(doc);
  return { doc, created: true };
}

async function ensureBus(bus: DemoBus): Promise<{ doc: BusDoc; created: boolean }> {
  const existing = await collections.buses().findOne({ registration_number: bus.registrationNumber });
  if (existing) {
    if (existing.seed_source !== DEMO_SOURCE) {
      throw new Error(
        `Bus registration ${bus.registrationNumber} already belongs to a non-demo bus (id ${existing.id}). Refusing to overwrite it.`
      );
    }
    return { doc: existing, created: false };
  }
  const now = new Date().toISOString();
  const doc: BusDoc = {
    id: await getNextSequenceId('buses'),
    name: bus.name,
    registration_number: bus.registrationNumber,
    bus_type: bus.busType,
    total_seats: bus.totalSeats,
    seat_layout_json: JSON.stringify(buildSeatLayout(bus.busType, bus.totalSeats, bus.seatConfig)),
    amenities_json: JSON.stringify(bus.amenities),
    photos_json: JSON.stringify([DEFAULT_PHOTO]),
    driver_name: `Demo Driver ${bus.registrationNumber.slice(-2)}`,
    driver_phone: `00000000${bus.registrationNumber.slice(-2)}`,
    hide_driver_until_booked: 1,
    contact_phone: '0000000000',
    is_active: 1,
    created_at: now,
    is_primo: bus.isPrimo ? 1 : 0,
    on_time_guarantee: 0,
    operator_name: 'Jharkhand Tourist Demo Fleet',
    seat_config: bus.seatConfig,
    is_demo: 1,
    seed_source: DEMO_SOURCE,
  };
  await collections.buses().insertOne(doc);
  return { doc, created: true };
}

async function ensureTrip(
  route: RouteDoc,
  bus: BusDoc,
  journeyDate: string,
  routeMeta: DemoRoute
): Promise<{ created: boolean }> {
  const existing = await collections.trips().findOne({
    route_id: route.id,
    journey_date: journeyDate,
    seed_source: DEMO_SOURCE,
  });
  if (existing) return { created: false };
  const now = new Date().toISOString();
  const doc: TripDoc = {
    id: await getNextSequenceId('trips'),
    bus_id: bus.id,
    route_id: route.id,
    journey_date: journeyDate,
    departure_time: routeMeta.departureTime,
    arrival_time: routeMeta.arrivalTime,
    duration_text: routeMeta.durationText,
    base_fare: routeMeta.baseFare,
    custom_origin_city: '',
    custom_destination_city: '',
    custom_stops_json: '',
    status: 'scheduled',
    created_at: now,
    updated_at: now,
    original_fare: routeMeta.baseFare + 200,
    is_demo: 1,
    seed_source: DEMO_SOURCE,
  };
  await collections.trips().insertOne(doc);
  return { created: true };
}

async function ensureTestUsers(): Promise<void> {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('--with-test-users is allowed only with --test (MONGODB_TEST_URI).');
  }
  const password = 'DemoTest@1234';
  const now = new Date().toISOString();
  const testUsers: Array<{
    name: string;
    phone: string;
    email: string;
    role: string;
    permissionsJson: string;
  }> = [
    {
      name: 'Demo Test Admin',
      phone: '9000000001',
      email: 'admin.test@jharkhandtourist.local',
      role: 'super_admin',
      permissionsJson: '["all"]',
    },
    {
      name: 'Demo Test Customer',
      phone: '9000000002',
      email: 'customer.test@jharkhandtourist.local',
      role: 'customer',
      permissionsJson: '[]',
    },
  ];

  for (const testUser of testUsers) {
    const existing = await collections.users().findOne({
      $or: [{ phone: testUser.phone }, { email: testUser.email }],
    });
    if (existing) {
      await collections.users().updateOne(
        { id: existing.id },
        {
          $set: {
            name: testUser.name,
            password_hash: hashPassword(password),
            auth_provider: 'password',
            role: testUser.role,
            is_active: 1,
            permissions_json: testUser.permissionsJson,
            last_login_at: '',
          },
        }
      );
    } else {
      const user: UserDoc = {
        id: await getNextSequenceId('users'),
        name: testUser.name,
        phone: testUser.phone,
        email: testUser.email,
        password_hash: hashPassword(password),
        auth_provider: 'password',
        role: testUser.role,
        preferred_lang: 'en',
        is_active: 1,
        created_at: now,
        permissions_json: testUser.permissionsJson,
        last_login_at: '',
      };
      await collections.users().insertOne(user);
    }
  }
  console.log('Test users ready: admin.test@jharkhandtourist.local / customer.test@jharkhandtourist.local');
  console.log('Test password: DemoTest@1234 (test database only)');
}

async function verifySeed(): Promise<void> {
  const demoLocations = await collections.locations().countDocuments({ seed_source: DEMO_SOURCE });
  const demoRoutes = await collections.routes().find({ seed_source: DEMO_SOURCE }).sort({ code: 1 }).toArray();
  const demoBuses = await collections.buses().countDocuments({ seed_source: DEMO_SOURCE });
  const demoTrips = await collections.trips().countDocuments({ seed_source: DEMO_SOURCE });
  const totalUsers = await collections.users().countDocuments();
  const totalSecurityEvents = await collections.security_events().countDocuments();
  const totalBookings = await collections.bookings().countDocuments();
  console.log('Seed verification:');
  console.log(`  demo locations: ${demoLocations}`);
  console.log(`  demo routes: ${demoRoutes.length}`);
  console.log(`  demo buses: ${demoBuses}`);
  console.log(`  demo trips: ${demoTrips}`);
  console.log(`  total users (unchanged by seed): ${totalUsers}`);
  console.log(`  total security_events (unchanged by seed): ${totalSecurityEvents}`);
  console.log(`  total bookings (not modified by seed): ${totalBookings}`);
  for (const route of demoRoutes) {
    const tripCount = await collections.trips().countDocuments({
      route_id: route.id,
      seed_source: DEMO_SOURCE,
    });
    console.log(`  ${route.code}: ${route.name} — ${tripCount} demo trips`);
  }
}

async function dryRun(days: number): Promise<void> {
  let locationCreates = 0;
  let locationReuses = 0;
  for (const location of DEMO_LOCATIONS) {
    const existing = await collections.locations().findOne({ city: location.city, state: location.state });
    if (existing) locationReuses += 1;
    else locationCreates += 1;
  }
  let routeCreates = 0;
  let routeReuses = 0;
  for (const route of DEMO_ROUTES) {
    const existing = await collections.routes().findOne({ code: route.code });
    if (existing) routeReuses += 1;
    else routeCreates += 1;
  }
  let busCreates = 0;
  let busReuses = 0;
  for (const bus of DEMO_BUSES) {
    const existing = await collections.buses().findOne({ registration_number: bus.registrationNumber });
    if (existing) busReuses += 1;
    else busCreates += 1;
  }
  console.log('DRY RUN — no writes performed.');
  console.log(`  locations: create=${locationCreates} reuse=${locationReuses}`);
  console.log(`  routes: create=${routeCreates} reuse=${routeReuses}`);
  console.log(`  buses: create=${busCreates} reuse=${busReuses}`);
  console.log(`  trips: at most ${DEMO_ROUTES.length * days} new dated trips (existing demo trips are skipped)`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.test) {
    const testDbName = enableTestMode();
    console.log(`Test mode: ${testDbName}`);
  }

  const db = await connectMongo();
  console.log(`Connected database: ${db.databaseName}`);

  if (args.verify) {
    await verifySeed();
    return;
  }

  if (args.dryRun) {
    await dryRun(args.days);
    return;
  }

  if (args.withTestUsers) {
    await ensureTestUsers();
  }

  const locationByCity = new Map<string, LocationDoc>();
  let locationsCreated = 0;
  for (const location of DEMO_LOCATIONS) {
    const result = await ensureLocation(location);
    locationByCity.set(location.city, result.doc);
    if (result.created) locationsCreated += 1;
  }
  console.log(`Locations: created=${locationsCreated}, reused=${DEMO_LOCATIONS.length - locationsCreated}`);

  const demoRoutes: Array<{ doc: RouteDoc; meta: DemoRoute }> = [];
  let routesCreated = 0;
  for (const route of DEMO_ROUTES) {
    const origin = locationByCity.get(route.from);
    const destination = locationByCity.get(route.to);
    if (!origin || !destination) throw new Error(`Missing location for route ${route.code}`);
    const result = await ensureRoute(route, origin, destination);
    demoRoutes.push({ doc: result.doc, meta: route });
    if (result.created) routesCreated += 1;
  }
  console.log(`Routes: created=${routesCreated}, reused=${DEMO_ROUTES.length - routesCreated}`);

  const demoBuses: BusDoc[] = [];
  let busesCreated = 0;
  for (const bus of DEMO_BUSES) {
    const result = await ensureBus(bus);
    demoBuses.push(result.doc);
    if (result.created) busesCreated += 1;
  }
  console.log(`Buses: created=${busesCreated}, reused=${DEMO_BUSES.length - busesCreated}`);

  let tripsCreated = 0;
  let tripsSkipped = 0;
  for (let dayOffset = 0; dayOffset < args.days; dayOffset += 1) {
    const journeyDate = isoDateOffset(dayOffset);
    for (let routeIndex = 0; routeIndex < demoRoutes.length; routeIndex += 1) {
      const { doc: route, meta } = demoRoutes[routeIndex];
      if (route.seed_source !== DEMO_SOURCE) {
        tripsSkipped += 1;
        continue;
      }
      if (demoBuses.length === 0) throw new Error('No demo buses available for trip assignment.');
      const bus = demoBuses[(routeIndex + dayOffset) % demoBuses.length];
      const result = await ensureTrip(route, bus, journeyDate, meta);
      if (result.created) tripsCreated += 1;
      else tripsSkipped += 1;
    }
  }
  console.log(`Trips: created=${tripsCreated}, skipped(existing)=${tripsSkipped}`);
  console.log(`Seed source: ${DEMO_SOURCE}`);
  console.log('Demo records are labelled [DEMO] / (Demo). Real payments stay disabled; demo bookings are Pay at Boarding only.');
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeMongo();
  });
