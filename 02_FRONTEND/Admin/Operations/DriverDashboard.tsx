import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../Services/api.ts';
import { useApp } from '../../Context/AppContext.tsx';
import type { BusItem, RouteStop } from '../../Services/types.ts';

interface DriverTrip {
  id: number;
  busId: number;
  routeId: number;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  durationText: string;
  baseFare: number;
  status: string;
  busName: string;
  registrationNumber: string;
  routeName: string;
  routeCode: string;
  totalSeats: number;
  driverName: string;
  stops: RouteStop[];
}

interface DriverOverview {
  driver: { id: number; name: string; phone: string; email: string };
  stats: { assignedBuses: number; upcomingTrips: number; completedTrips: number };
  buses: BusItem[];
  trips: DriverTrip[];
}

interface PassengerRow {
  id: number;
  bookingCode: string;
  passengerName: string;
  passengerPhone: string;
  passengerAge: number | null;
  passengerGender: string;
  seatNumbers: string[];
  boardingPoint: string;
  droppingPoint: string;
  paymentMethod: string;
  paymentStatus: string;
  bookingStatus: string;
}

interface PassengersResponse {
  trip: {
    id: number;
    journeyDate: string;
    departureTime: string;
    arrivalTime: string;
    status: string;
    busName: string;
    registrationNumber: string;
    routeName: string;
  };
  passengers: PassengerRow[];
}

export const DriverDashboard: React.FC<{ onExitAdmin?: () => void }> = ({ onExitAdmin }) => {
  const { user, logout } = useApp();
  const [overview, setOverview] = useState<DriverOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [passengers, setPassengers] = useState<PassengersResponse | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<DriverOverview>('/api/driver/overview');
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assigned trips');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateStatus = async (trip: DriverTrip, status: 'departed' | 'completed') => {
    setBusyId(trip.id);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/driver/trips/${trip.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setNotice(`Trip on ${trip.journeyDate} marked ${status}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update trip status');
    } finally {
      setBusyId(null);
    }
  };

  const loadPassengers = async (trip: DriverTrip) => {
    setBusyId(trip.id);
    setError('');
    try {
      const data = await apiFetch<PassengersResponse>(`/api/driver/trips/${trip.id}/passengers`);
      setPassengers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load passenger manifest');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="jt-admin-page jt-ops-page min-h-screen">
      <header className="jt-ops-header text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <h1 className="text-lg font-bold sm:text-xl">Bus Driver Portal</h1>
            <p className="text-xs text-slate-300">{user?.name} · {user?.phone || user?.email}</p>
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
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{error}</div>}
        {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{notice}</div>}
        {loading && <div className="rounded-xl bg-white p-6 text-sm text-slate-600">Loading your assigned buses and trips...</div>}

        {!loading && overview && (
          <>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-semibold uppercase text-slate-500">Assigned Buses</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{overview.stats.assignedBuses}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-semibold uppercase text-slate-500">Upcoming Trips</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{overview.stats.upcomingTrips}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-semibold uppercase text-slate-500">Completed Trips</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{overview.stats.completedTrips}</p>
              </div>
            </div>

            {overview.buses.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
                No buses are assigned to your driver account yet. Ask your bus owner to assign a bus to you.
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <h2 className="font-bold text-slate-900">Your Buses</h2>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {overview.buses.map((bus) => (
                    <div key={bus.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                      <p className="font-semibold text-slate-900">{bus.name} ({bus.registrationNumber})</p>
                      <p className="text-xs text-slate-600">{bus.busType} · {bus.totalSeats} seats · {bus.isActive ? 'Active' : 'Inactive'}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <h2 className="text-lg font-bold text-slate-900">Assigned Trips</h2>
              {overview.trips.length === 0 && <div className="rounded-xl bg-white p-6 text-sm text-slate-500">No trips assigned yet.</div>}
              {overview.trips.map((trip) => (
                <div key={trip.id} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-slate-900">{trip.journeyDate} · {trip.departureTime} → {trip.arrivalTime}</h3>
                      <p className="text-sm text-slate-700">{trip.routeName} · {trip.busName} ({trip.registrationNumber})</p>
                      <p className="mt-1 text-xs text-slate-600">
                        Status: <span className={`rounded-full px-2 py-0.5 font-semibold ${trip.status === 'scheduled' ? 'bg-blue-100 text-blue-800' : trip.status === 'departed' ? 'bg-amber-100 text-amber-800' : trip.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>{trip.status}</span>
                        {' '}· Duration: {trip.durationText}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={busyId === trip.id} onClick={() => void loadPassengers(trip)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-60">
                        View Passengers
                      </button>
                      {trip.status === 'scheduled' && (
                        <button type="button" disabled={busyId === trip.id} onClick={() => void updateStatus(trip, 'departed')} className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">
                          Start Trip
                        </button>
                      )}
                      {trip.status === 'departed' && (
                        <button type="button" disabled={busyId === trip.id} onClick={() => void updateStatus(trip, 'completed')} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">
                          Complete Trip
                        </button>
                      )}
                    </div>
                  </div>
                  {trip.stops && trip.stops.length > 0 && (
                    <p className="mt-3 text-xs text-slate-500">
                      Route stops: {trip.stops.map((s) => `${s.city} (${s.standName})`).join(' → ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </main>

      {passengers && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-4 sm:items-center" role="dialog" aria-modal="true">
          <div className="max-h-[85vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Passenger Manifest</h2>
                <p className="text-xs text-slate-600">
                  {passengers.trip.journeyDate} · {passengers.trip.departureTime} · {passengers.trip.routeName} · {passengers.trip.busName} ({passengers.trip.registrationNumber})
                </p>
              </div>
              <button type="button" onClick={() => setPassengers(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">Close</button>
            </div>
            {passengers.passengers.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">No bookings for this trip.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr><th className="py-2">Code</th><th>Passenger</th><th>Seats</th><th>Boarding / Dropping</th><th>Payment</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {passengers.passengers.map((p) => (
                      <tr key={p.id} className="border-t border-slate-100">
                        <td className="py-2 font-mono text-xs">{p.bookingCode}</td>
                        <td>{p.passengerName}<div className="text-xs text-slate-500">{p.passengerPhone}{p.passengerGender ? ` · ${p.passengerGender}` : ''}{p.passengerAge ? ` · ${p.passengerAge}` : ''}</div></td>
                        <td>{(p.seatNumbers || []).join(', ')}</td>
                        <td className="text-xs">{p.boardingPoint} → {p.droppingPoint}</td>
                        <td>{p.paymentMethod} / {p.paymentStatus}</td>
                        <td>{p.bookingStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
