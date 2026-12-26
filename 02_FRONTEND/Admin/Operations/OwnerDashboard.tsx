import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../Services/api.ts';
import { useApp } from '../../Context/AppContext.tsx';
import type { BusItem, BusType, RouteItem } from '../../Services/types.ts';

type TabId = 'overview' | 'buses' | 'routes' | 'trips' | 'bookings' | 'drivers';

interface OwnerStats {
  buses: number;
  activeBuses: number;
  routes: number;
  upcomingTrips: number;
  totalBookings: number;
  pendingPayments: number;
  paidEarnings: number;
  confirmedBookingValue: number;
}

interface OwnerTrip {
  id: number;
  busId: number;
  routeId: number;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  durationText: string;
  baseFare: number;
  originalFare: number;
  status: string;
  busName: string;
  registrationNumber: string;
  routeName: string;
  routeCode: string;
  totalSeats: number;
  bookedSeatCount: number;
  availableSeatCount: number;
  driverUserId: number | null;
  driverName: string;
  customOriginCity: string;
  customDestinationCity: string;
  customStops: Array<Record<string, unknown>>;
  isActive: boolean;
}

interface OwnerBooking {
  id: number;
  bookingCode: string;
  passengerName: string;
  passengerPhone: string;
  seatNumbers: string[];
  boardingPoint: string;
  droppingPoint: string;
  totalFare: number;
  paymentMethod: string;
  paymentStatus: string;
  bookingStatus: string;
  createdAt: string;
  trip: {
    journeyDate: string;
    departureTime: string;
    busName: string;
    registrationNumber: string;
    status: string;
  } | null;
}

interface OwnerDriver {
  id: number;
  name: string;
  phone: string;
  email: string;
  isActive: boolean;
  ownerId: number;
  assignedBuses: Array<{ id: number; name: string; registrationNumber: string }>;
}

interface OverviewResponse {
  stats: OwnerStats;
  buses: BusItem[];
  upcomingTrips: OwnerTrip[];
  recentBookings: OwnerBooking[];
}

const BUS_TYPES: BusType[] = [
  'Volvo Multi-Axle AC Sleeper',
  'AC Sleeper',
  'AC Seater + Sleeper',
  'AC Seater',
  'Non-AC Sleeper',
  'Non-AC Seater + Sleeper',
  'Non-AC Seater',
];

const defaultBusForm = {
  name: '',
  operatorName: '',
  registrationNumber: '',
  busType: 'AC Sleeper' as BusType,
  seatConfig: '2+1' as '2+1' | '2+2',
  totalSeats: 36,
  contactPhone: '',
  driverName: '',
  driverPhone: '',
  driverUserId: '' as string,
  isActive: true,
};

const defaultRouteStops = () => [
  { locationId: '', offsetMinutes: 0, boardingAllowed: true, droppingAllowed: true },
  { locationId: '', offsetMinutes: 360, boardingAllowed: true, droppingAllowed: true },
];

const defaultTripForm = {
  busId: '',
  routeId: '',
  journeyDate: '',
  departureTime: '18:00',
  arrivalTime: '06:00',
  durationText: '12h 00m',
  baseFare: 1200,
  originalFare: 1500,
  status: 'scheduled',
};

const defaultDriverForm = { name: '', phone: '', email: '', password: '' };

export const OwnerDashboard: React.FC<{ onExitAdmin?: () => void }> = ({ onExitAdmin }) => {
  const { user, logout, locations } = useApp();
  const [tab, setTab] = useState<TabId>('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [buses, setBuses] = useState<BusItem[]>([]);
  const [routes, setRoutes] = useState<Array<RouteItem & { isOwn?: boolean; editable?: boolean }>>([]);
  const [trips, setTrips] = useState<OwnerTrip[]>([]);
  const [bookings, setBookings] = useState<OwnerBooking[]>([]);
  const [drivers, setDrivers] = useState<OwnerDriver[]>([]);

  const [busForm, setBusForm] = useState({ ...defaultBusForm });
  const [editingBusId, setEditingBusId] = useState<number | null>(null);
  const [routeForm, setRouteForm] = useState({
    name: '',
    code: '',
    distanceKm: 0,
    stops: defaultRouteStops(),
  });
  const [editingRouteId, setEditingRouteId] = useState<number | null>(null);
  const [tripForm, setTripForm] = useState({ ...defaultTripForm });
  const [editingTripId, setEditingTripId] = useState<number | null>(null);
  const [driverForm, setDriverForm] = useState({ ...defaultDriverForm });

  const ownedBuses = useMemo(() => buses, [buses]);
  const selectableRoutes = useMemo(() => routes.filter((r) => r.isActive), [routes]);
  const locationById = useMemo(() => new Map(locations.map((loc) => [loc.id, loc])), [locations]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, b, r, t, bk, dr] = await Promise.all([
        apiFetch<OverviewResponse>('/api/owner/overview'),
        apiFetch<{ buses: BusItem[] }>('/api/owner/buses'),
        apiFetch<{ routes: Array<RouteItem & { isOwn?: boolean; editable?: boolean }> }>('/api/owner/routes'),
        apiFetch<{ trips: OwnerTrip[] }>('/api/owner/trips'),
        apiFetch<{ bookings: OwnerBooking[] }>('/api/owner/bookings'),
        apiFetch<{ drivers: OwnerDriver[] }>('/api/owner/drivers'),
      ]);
      setOverview(ov);
      setBuses(b.buses);
      setRoutes(r.routes);
      setTrips(t.trips);
      setBookings(bk.bookings);
      setDrivers(dr.drivers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load owner dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const flash = (message: string) => {
    setNotice(message);
    setError('');
  };

  const resetBusForm = () => {
    setBusForm({ ...defaultBusForm });
    setEditingBusId(null);
  };

  const submitBus = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        name: busForm.name,
        operatorName: busForm.operatorName,
        registrationNumber: busForm.registrationNumber,
        busType: busForm.busType,
        seatConfig: busForm.seatConfig,
        totalSeats: Number(busForm.totalSeats),
        contactPhone: busForm.contactPhone,
        driverName: busForm.driverName,
        driverPhone: busForm.driverPhone,
        isActive: busForm.isActive,
      };
      if (editingBusId) {
        payload.driverUserId = busForm.driverUserId ? Number(busForm.driverUserId) : null;
        await apiFetch(`/api/owner/buses/${editingBusId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        flash('Bus updated.');
      } else {
        await apiFetch('/api/owner/buses', { method: 'POST', body: JSON.stringify(payload) });
        flash('Bus added to your fleet.');
      }
      resetBusForm();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save bus');
    } finally {
      setBusy(false);
    }
  };

  const editBus = (bus: BusItem) => {
    setEditingBusId(bus.id);
    setBusForm({
      name: bus.name,
      operatorName: bus.operatorName,
      registrationNumber: bus.registrationNumber,
      busType: bus.busType,
      seatConfig: bus.seatConfig,
      totalSeats: bus.totalSeats,
      contactPhone: bus.contactPhone,
      driverName: bus.driverName,
      driverPhone: bus.driverPhone,
      driverUserId: bus.driverUserId ? String(bus.driverUserId) : '',
      isActive: bus.isActive,
    });
    setTab('buses');
  };

  const toggleBusActive = async (bus: BusItem) => {
    setBusy(true);
    try {
      await apiFetch(`/api/owner/buses/${bus.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !bus.isActive }),
      });
      await loadAll();
      flash(`Bus ${bus.name} ${bus.isActive ? 'deactivated' : 'activated'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update bus');
    } finally {
      setBusy(false);
    }
  };

  const resetRouteForm = () => {
    setRouteForm({ name: '', code: '', distanceKm: 0, stops: defaultRouteStops() });
    setEditingRouteId(null);
  };

  const submitRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const stops = routeForm.stops.map((stop, index) => {
        const loc = locationById.get(Number(stop.locationId));
        return {
          locationId: Number(stop.locationId),
          city: loc?.city || '',
          state: loc?.state || '',
          standName: loc?.standName || '',
          sequence: index + 1,
          offsetMinutes: Number(stop.offsetMinutes || 0),
          boardingAllowed: stop.boardingAllowed,
          droppingAllowed: stop.droppingAllowed,
        };
      });
      const payload = {
        name: routeForm.name,
        code: routeForm.code,
        distanceKm: Number(routeForm.distanceKm || 0),
        stops,
      };
      if (editingRouteId) {
        await apiFetch(`/api/owner/routes/${editingRouteId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        flash('Route updated.');
      } else {
        await apiFetch('/api/owner/routes', { method: 'POST', body: JSON.stringify(payload) });
        flash('Route created.');
      }
      resetRouteForm();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save route');
    } finally {
      setBusy(false);
    }
  };

  const editRoute = (route: RouteItem & { editable?: boolean }) => {
    if (!route.editable) {
      setError('Platform routes are read-only for bus owners.');
      return;
    }
    setEditingRouteId(route.id);
    const stops = route.stops && route.stops.length >= 2
      ? route.stops.map((stop) => ({
          locationId: String(stop.locationId),
          offsetMinutes: stop.offsetMinutes,
          boardingAllowed: stop.boardingAllowed,
          droppingAllowed: stop.droppingAllowed,
        }))
      : defaultRouteStops();
    setRouteForm({ name: route.name, code: route.code, distanceKm: route.distanceKm, stops });
    setTab('routes');
  };

  const toggleRouteActive = async (route: RouteItem & { editable?: boolean }) => {
    if (!route.editable) return;
    setBusy(true);
    try {
      await apiFetch(`/api/owner/routes/${route.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !route.isActive }),
      });
      await loadAll();
      flash(`Route ${route.name} ${route.isActive ? 'deactivated' : 'activated'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update route');
    } finally {
      setBusy(false);
    }
  };

  const deleteRoute = async (route: RouteItem & { editable?: boolean }) => {
    if (!route.editable || !window.confirm(`Delete route ${route.name}?`)) return;
    setBusy(true);
    try {
      await apiFetch(`/api/owner/routes/${route.id}`, { method: 'DELETE' });
      await loadAll();
      flash('Route deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete route');
    } finally {
      setBusy(false);
    }
  };

  const resetTripForm = () => {
    setTripForm({ ...defaultTripForm });
    setEditingTripId(null);
  };

  const submitTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        busId: Number(tripForm.busId),
        routeId: Number(tripForm.routeId),
        journeyDate: tripForm.journeyDate,
        departureTime: tripForm.departureTime,
        arrivalTime: tripForm.arrivalTime,
        durationText: tripForm.durationText,
        baseFare: Number(tripForm.baseFare),
        originalFare: Number(tripForm.originalFare),
      };
      if (editingTripId) {
        payload.status = tripForm.status;
        await apiFetch(`/api/owner/trips/${editingTripId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        flash('Trip updated.');
      } else {
        await apiFetch('/api/owner/trips', { method: 'POST', body: JSON.stringify(payload) });
        flash('Trip scheduled.');
      }
      resetTripForm();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save trip');
    } finally {
      setBusy(false);
    }
  };

  const editTrip = (trip: OwnerTrip) => {
    setEditingTripId(trip.id);
    setTripForm({
      busId: String(trip.busId),
      routeId: String(trip.routeId),
      journeyDate: trip.journeyDate,
      departureTime: trip.departureTime,
      arrivalTime: trip.arrivalTime,
      durationText: trip.durationText,
      baseFare: trip.baseFare,
      originalFare: trip.originalFare,
      status: trip.status,
    });
    setTab('trips');
  };

  const deleteTrip = async (trip: OwnerTrip) => {
    if (!window.confirm(`Delete trip on ${trip.journeyDate}?`)) return;
    setBusy(true);
    try {
      await apiFetch(`/api/owner/trips/${trip.id}`, { method: 'DELETE' });
      await loadAll();
      flash('Trip deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete trip');
    } finally {
      setBusy(false);
    }
  };

  const submitDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await apiFetch('/api/owner/drivers', { method: 'POST', body: JSON.stringify(driverForm) });
      setDriverForm({ ...defaultDriverForm });
      await loadAll();
      flash('Driver account created. Assign the driver to a bus from the Buses tab.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create driver');
    } finally {
      setBusy(false);
    }
  };

  const toggleDriverActive = async (driver: OwnerDriver) => {
    setBusy(true);
    try {
      await apiFetch(`/api/owner/drivers/${driver.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !driver.isActive }),
      });
      await loadAll();
      flash(`Driver ${driver.name} ${driver.isActive ? 'deactivated' : 'reactivated'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update driver');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'buses', label: `Buses (${buses.length})` },
    { id: 'routes', label: 'Routes' },
    { id: 'trips', label: `Trips (${trips.length})` },
    { id: 'bookings', label: `Bookings (${bookings.length})` },
    { id: 'drivers', label: `Drivers (${drivers.length})` },
  ];

  return (
    <div className="jt-admin-page jt-ops-page min-h-screen">
      <header className="jt-ops-header text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <h1 className="text-lg font-bold sm:text-xl">Bus Owner Portal</h1>
            <p className="text-xs text-slate-300">{user?.name} · {user?.email || user?.phone}</p>
          </div>
          <div className="flex items-center gap-2">
            {onExitAdmin && (
              <button type="button" onClick={onExitAdmin} className="rounded-lg border border-slate-600 px-3 py-2 text-xs font-semibold hover:bg-slate-800">
                Public Website
              </button>
            )}
            <button type="button" onClick={logout} className="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-200">
              Sign Out
            </button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-7xl flex-wrap gap-1 px-4 pb-3">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold sm:text-sm ${tab === item.id ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 px-4 py-6">
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{error}</div>}
        {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{notice}</div>}
        {loading && <div className="rounded-xl bg-white p-6 text-sm text-slate-600">Loading your fleet data...</div>}

        {!loading && tab === 'overview' && overview && (
          <section className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Buses', value: `${overview.stats.activeBuses}/${overview.stats.buses} active` },
                { label: 'Upcoming Trips', value: overview.stats.upcomingTrips },
                { label: 'Active Bookings', value: overview.stats.totalBookings },
                { label: 'Paid Earnings', value: `Rs ${overview.stats.paidEarnings.toLocaleString('en-IN')}` },
              ].map((card) => (
                <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{card.label}</p>
                  <p className="mt-1 text-lg font-bold text-slate-900 sm:text-xl">{card.value}</p>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="font-bold text-slate-900">Upcoming Trips</h2>
              {overview.upcomingTrips.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">No upcoming trips. Add a bus, route, and trip to begin selling.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="text-xs uppercase text-slate-500">
                      <tr><th className="py-2">Date</th><th>Bus</th><th>Route</th><th>Departure</th><th>Seats</th><th>Fare</th></tr>
                    </thead>
                    <tbody>
                      {overview.upcomingTrips.map((trip) => (
                        <tr key={trip.id} className="border-t border-slate-100">
                          <td className="py-2">{trip.journeyDate}</td>
                          <td>{trip.busName}</td>
                          <td>{trip.routeName}</td>
                          <td>{trip.departureTime}</td>
                          <td>{trip.bookedSeatCount}/{trip.totalSeats} booked</td>
                          <td>Rs {trip.baseFare}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="font-bold text-slate-900">Recent Bookings</h2>
              {overview.recentBookings.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">No bookings on your trips yet.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="text-xs uppercase text-slate-500">
                      <tr><th className="py-2">Code</th><th>Passenger</th><th>Seats</th><th>Fare</th><th>Payment</th><th>Booking</th></tr>
                    </thead>
                    <tbody>
                      {overview.recentBookings.map((b) => (
                        <tr key={b.id} className="border-t border-slate-100">
                          <td className="py-2 font-mono text-xs">{b.bookingCode}</td>
                          <td>{b.passengerName}</td>
                          <td>{(b.seatNumbers || []).join(', ')}</td>
                          <td>Rs {b.totalFare}</td>
                          <td>{b.paymentStatus}</td>
                          <td>{b.bookingStatus}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {!loading && tab === 'buses' && (
          <section className="grid gap-4 lg:grid-cols-3">
            <form onSubmit={submitBus} className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-1">
              <h2 className="font-bold text-slate-900">{editingBusId ? 'Edit Bus & Seat Layout' : 'Add Bus'}</h2>
              <div className="mt-3 space-y-3 text-sm">
                <input required placeholder="Bus name" value={busForm.name} onChange={(e) => setBusForm({ ...busForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <input required placeholder="Registration number" value={busForm.registrationNumber} onChange={(e) => setBusForm({ ...busForm, registrationNumber: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <input placeholder="Operator name" value={busForm.operatorName} onChange={(e) => setBusForm({ ...busForm, operatorName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <select value={busForm.busType} onChange={(e) => setBusForm({ ...busForm, busType: e.target.value as BusType })} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                  {BUS_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select value={busForm.seatConfig} onChange={(e) => setBusForm({ ...busForm, seatConfig: e.target.value as '2+1' | '2+2' })} className="rounded-lg border border-slate-300 px-3 py-2">
                    <option value="2+1">2+1</option>
                    <option value="2+2">2+2</option>
                  </select>
                  <input required type="number" min={12} max={60} value={busForm.totalSeats} onChange={(e) => setBusForm({ ...busForm, totalSeats: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
                </div>
                <input placeholder="Contact phone" value={busForm.contactPhone} onChange={(e) => setBusForm({ ...busForm, contactPhone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <input placeholder="Driver display name" value={busForm.driverName} onChange={(e) => setBusForm({ ...busForm, driverName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <input placeholder="Driver display phone" value={busForm.driverPhone} onChange={(e) => setBusForm({ ...busForm, driverPhone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                {editingBusId && (
                  <>
                    <select value={busForm.driverUserId} onChange={(e) => setBusForm({ ...busForm, driverUserId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                      <option value="">No driver account assigned</option>
                      {drivers.filter((d) => d.isActive).map((d) => <option key={d.id} value={d.id}>{d.name} ({d.phone})</option>)}
                    </select>
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input type="checkbox" checked={busForm.isActive} onChange={(e) => setBusForm({ ...busForm, isActive: e.target.checked })} /> Active for sale
                    </label>
                  </>
                )}
                <div className="flex gap-2">
                  <button disabled={busy} type="submit" className="flex-1 rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60">{editingBusId ? 'Save Bus' : 'Add Bus'}</button>
                  {editingBusId && <button type="button" onClick={resetBusForm} className="rounded-lg border border-slate-300 px-3 py-2">Cancel</button>}
                </div>
              </div>
            </form>
            <div className="space-y-3 lg:col-span-2">
              {ownedBuses.length === 0 && <div className="rounded-xl bg-white p-6 text-sm text-slate-500">No buses yet. Add your first bus to create trips.</div>}
              {ownedBuses.map((bus) => (
                <div key={bus.id} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-slate-900">{bus.name} <span className="text-xs font-normal text-slate-500">({bus.registrationNumber})</span></h3>
                      <p className="text-xs text-slate-600">{bus.busType} · {bus.seatConfig} · {bus.totalSeats} seats · {bus.isActive ? 'Active' : 'Inactive'}</p>
                      <p className="mt-1 text-xs text-slate-600">Driver: {bus.driverName || 'Not set'} {bus.driverPhone ? `· ${bus.driverPhone}` : ''} {bus.driverUserId ? '(portal account linked)' : ''}</p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => editBus(bus)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">Edit</button>
                      <button type="button" disabled={busy} onClick={() => void toggleBusActive(bus)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">{bus.isActive ? 'Deactivate' : 'Activate'}</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {!loading && tab === 'routes' && (
          <section className="grid gap-4 lg:grid-cols-3">
            <form onSubmit={submitRoute} className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="font-bold text-slate-900">{editingRouteId ? 'Edit Route' : 'Create Route'}</h2>
              <div className="mt-3 space-y-3 text-sm">
                <input required placeholder="Route name" value={routeForm.name} onChange={(e) => setRouteForm({ ...routeForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <input required placeholder="Route code (e.g. RNC-ADI-01)" value={routeForm.code} onChange={(e) => setRouteForm({ ...routeForm, code: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <input type="number" min={0} placeholder="Distance km" value={routeForm.distanceKm} onChange={(e) => setRouteForm({ ...routeForm, distanceKm: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700">Stops (in travel order)</p>
                  {routeForm.stops.map((stop, index) => (
                    <div key={index} className="rounded-lg border border-slate-200 p-2">
                      <select required value={stop.locationId} onChange={(e) => {
                        const next = [...routeForm.stops];
                        next[index] = { ...next[index], locationId: e.target.value };
                        setRouteForm({ ...routeForm, stops: next });
                      }} className="w-full rounded border border-slate-300 px-2 py-1.5">
                        <option value="">Select stop city/stand</option>
                        {locations.filter((l) => l.isActive).map((loc) => <option key={loc.id} value={loc.id}>{loc.city} - {loc.standName}</option>)}
                      </select>
                      <div className="mt-2 flex items-center gap-2 text-xs">
                        <label>Offset min <input type="number" min={0} value={stop.offsetMinutes} onChange={(e) => {
                          const next = [...routeForm.stops];
                          next[index] = { ...next[index], offsetMinutes: Number(e.target.value) };
                          setRouteForm({ ...routeForm, stops: next });
                        }} className="ml-1 w-20 rounded border border-slate-300 px-2 py-1" /></label>
                        <label><input type="checkbox" checked={stop.boardingAllowed} onChange={(e) => {
                          const next = [...routeForm.stops];
                          next[index] = { ...next[index], boardingAllowed: e.target.checked };
                          setRouteForm({ ...routeForm, stops: next });
                        }} /> Board</label>
                        <label><input type="checkbox" checked={stop.droppingAllowed} onChange={(e) => {
                          const next = [...routeForm.stops];
                          next[index] = { ...next[index], droppingAllowed: e.target.checked };
                          setRouteForm({ ...routeForm, stops: next });
                        }} /> Drop</label>
                        {routeForm.stops.length > 2 && (
                          <button type="button" onClick={() => setRouteForm({ ...routeForm, stops: routeForm.stops.filter((_, i) => i !== index) })} className="ml-auto text-red-600">Remove</button>
                        )}
                      </div>
                    </div>
                  ))}
                  <button type="button" onClick={() => setRouteForm({ ...routeForm, stops: [...routeForm.stops, { locationId: '', offsetMinutes: 0, boardingAllowed: true, droppingAllowed: true }] })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">+ Add stop</button>
                </div>
                <div className="flex gap-2">
                  <button disabled={busy} type="submit" className="flex-1 rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60">{editingRouteId ? 'Save Route' : 'Create Route'}</button>
                  {editingRouteId && <button type="button" onClick={resetRouteForm} className="rounded-lg border border-slate-300 px-3 py-2">Cancel</button>}
                </div>
              </div>
            </form>
            <div className="space-y-3 lg:col-span-2">
              {routes.map((route) => (
                <div key={route.id} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-slate-900">{route.name} <span className="text-xs font-normal text-slate-500">({route.code})</span></h3>
                      <p className="text-xs text-slate-600">{route.originCity} → {route.destinationCity} · {route.stops?.length || 0} stops · {route.isActive ? 'Active' : 'Inactive'} · {route.isOwn ? 'Your route' : 'Platform route (read-only)'}</p>
                    </div>
                    {route.editable && (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => editRoute(route)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">Edit</button>
                        <button type="button" disabled={busy} onClick={() => void toggleRouteActive(route)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">{route.isActive ? 'Deactivate' : 'Activate'}</button>
                        <button type="button" disabled={busy} onClick={() => void deleteRoute(route)} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700">Delete</button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {!loading && tab === 'trips' && (
          <section className="grid gap-4 lg:grid-cols-3">
            <form onSubmit={submitTrip} className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="font-bold text-slate-900">{editingTripId ? 'Edit Trip / Fare' : 'Schedule Trip'}</h2>
              <div className="mt-3 space-y-3 text-sm">
                <select required value={tripForm.busId} onChange={(e) => setTripForm({ ...tripForm, busId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                  <option value="">Select your bus</option>
                  {ownedBuses.filter((b) => b.isActive).map((bus) => <option key={bus.id} value={bus.id}>{bus.name} ({bus.registrationNumber})</option>)}
                </select>
                <select required value={tripForm.routeId} onChange={(e) => setTripForm({ ...tripForm, routeId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                  <option value="">Select route</option>
                  {selectableRoutes.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}
                </select>
                <input required type="date" value={tripForm.journeyDate} onChange={(e) => setTripForm({ ...tripForm, journeyDate: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs">Departure <input required type="time" value={tripForm.departureTime} onChange={(e) => setTripForm({ ...tripForm, departureTime: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2" /></label>
                  <label className="text-xs">Arrival <input required type="time" value={tripForm.arrivalTime} onChange={(e) => setTripForm({ ...tripForm, arrivalTime: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2" /></label>
                </div>
                <input required placeholder="Duration text" value={tripForm.durationText} onChange={(e) => setTripForm({ ...tripForm, durationText: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs">Base fare <input required type="number" min={1} value={tripForm.baseFare} onChange={(e) => setTripForm({ ...tripForm, baseFare: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2" /></label>
                  <label className="text-xs">Original fare <input type="number" min={0} value={tripForm.originalFare} onChange={(e) => setTripForm({ ...tripForm, originalFare: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2" /></label>
                </div>
                {editingTripId && (
                  <select value={tripForm.status} onChange={(e) => setTripForm({ ...tripForm, status: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                    <option value="scheduled">Scheduled</option>
                    <option value="departed">Departed</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                )}
                <div className="flex gap-2">
                  <button disabled={busy} type="submit" className="flex-1 rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60">{editingTripId ? 'Save Trip' : 'Schedule Trip'}</button>
                  {editingTripId && <button type="button" onClick={resetTripForm} className="rounded-lg border border-slate-300 px-3 py-2">Cancel</button>}
                </div>
              </div>
            </form>
            <div className="space-y-3 lg:col-span-2">
              {trips.length === 0 && <div className="rounded-xl bg-white p-6 text-sm text-slate-500">No trips scheduled yet.</div>}
              {trips.map((trip) => (
                <div key={trip.id} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-slate-900">{trip.journeyDate} · {trip.departureTime} → {trip.arrivalTime}</h3>
                      <p className="text-xs text-slate-600">{trip.busName} ({trip.registrationNumber}) · {trip.routeName} · Rs {trip.baseFare}</p>
                      <p className="mt-1 text-xs text-slate-600">Status: {trip.status} · Seats: {trip.bookedSeatCount}/{trip.totalSeats} booked · Driver: {trip.driverName || 'Not set'}</p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => editTrip(trip)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">Edit</button>
                      <button type="button" disabled={busy} onClick={() => void deleteTrip(trip)} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700">Delete</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {!loading && tab === 'bookings' && (
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="font-bold text-slate-900">Bookings on Your Fleet</h2>
            {bookings.length === 0 ? <p className="mt-2 text-sm text-slate-500">No bookings yet.</p> : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr><th className="py-2">Code</th><th>Passenger</th><th>Seats</th><th>Trip</th><th>Boarding / Dropping</th><th>Fare</th><th>Payment</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {bookings.map((b) => (
                      <tr key={b.id} className="border-t border-slate-100">
                        <td className="py-2 font-mono text-xs">{b.bookingCode}</td>
                        <td>{b.passengerName}<div className="text-xs text-slate-500">{b.passengerPhone}</div></td>
                        <td>{(b.seatNumbers || []).join(', ')}</td>
                        <td>{b.trip ? `${b.trip.journeyDate} ${b.trip.departureTime} · ${b.trip.busName}` : '-'}</td>
                        <td className="text-xs">{b.boardingPoint} → {b.droppingPoint}</td>
                        <td>Rs {b.totalFare}</td>
                        <td>{b.paymentMethod} / {b.paymentStatus}</td>
                        <td>{b.bookingStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {!loading && tab === 'drivers' && (
          <section className="grid gap-4 lg:grid-cols-3">
            <form onSubmit={submitDriver} className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="font-bold text-slate-900">Create Driver Account</h2>
              <p className="mt-1 text-xs text-slate-500">Drivers sign in through the Operations Login and only see buses assigned to them.</p>
              <div className="mt-3 space-y-3 text-sm">
                <input required placeholder="Driver full name" value={driverForm.name} onChange={(e) => setDriverForm({ ...driverForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <input required placeholder="10-digit mobile" value={driverForm.phone} onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <input type="email" placeholder="Email (optional)" value={driverForm.email} onChange={(e) => setDriverForm({ ...driverForm, email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <input required type="password" placeholder="Temporary strong password" value={driverForm.password} onChange={(e) => setDriverForm({ ...driverForm, password: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <button disabled={busy} type="submit" className="w-full rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60">Create Driver</button>
              </div>
            </form>
            <div className="space-y-3 lg:col-span-2">
              {drivers.length === 0 && <div className="rounded-xl bg-white p-6 text-sm text-slate-500">No driver accounts yet.</div>}
              {drivers.map((driver) => (
                <div key={driver.id} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-slate-900">{driver.name} <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${driver.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>{driver.isActive ? 'Active' : 'Disabled'}</span></h3>
                      <p className="text-xs text-slate-600">{driver.phone}{driver.email ? ` · ${driver.email}` : ''}</p>
                      <p className="mt-1 text-xs text-slate-600">Assigned buses: {driver.assignedBuses.length ? driver.assignedBuses.map((b) => `${b.name} (${b.registrationNumber})`).join(', ') : 'None yet'}</p>
                    </div>
                    <button type="button" disabled={busy} onClick={() => void toggleDriverActive(driver)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">{driver.isActive ? 'Disable' : 'Reactivate'}</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
