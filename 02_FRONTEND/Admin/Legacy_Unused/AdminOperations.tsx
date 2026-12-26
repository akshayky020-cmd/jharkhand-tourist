import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Upload, ArrowUp, ArrowDown, Lock, Unlock, Check, RefreshCw, Pencil } from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '../../Services/api.ts';
import { SeatMap } from '../../Components/SeatMap.tsx';
import type {
  BusItem,
  BusType,
  LocationItem,
  RouteItem,
  RouteStop,
  TripSearchResult,
} from '../../Services/types.ts';

interface AdminOperationsProps {
  section: string;
  locations: LocationItem[];
  buses: BusItem[];
  routes: RouteItem[];
  trips: TripSearchResult[];
  onRefresh: () => Promise<void>;
}

export const AdminOperations: React.FC<AdminOperationsProps> = ({
  section,
  locations,
  buses,
  routes,
  trips,
  onRefresh,
}) => {
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Location form + edit
  const [editingLocId, setEditingLocId] = useState<number | null>(null);
  const [locCity, setLocCity] = useState('');
  const [locState, setLocState] = useState('');
  const [locStand, setLocStand] = useState('');
  const [locLandmark, setLocLandmark] = useState('');

  // Bus form + edit
  const [editingBusId, setEditingBusId] = useState<number | null>(null);
  const [busName, setBusName] = useState('');
  const [busReg, setBusReg] = useState('');
  const [busType, setBusType] = useState<BusType>('AC Sleeper');
  const [busSeats, setBusSeats] = useState(36);
  const [busDriver, setBusDriver] = useState('');
  const [busDriverPhone, setBusDriverPhone] = useState('');
  const [busContact, setBusContact] = useState('');
  const [busHideDriver, setBusHideDriver] = useState(true);

  // Photo manager
  const [photoBusId, setPhotoBusId] = useState<number>(buses[0]?.id || 0);
  const [photoUrlInput, setPhotoUrlInput] = useState('');

  // Route builder + edit
  const [editingRouteId, setEditingRouteId] = useState<number | null>(null);
  const [routeName, setRouteName] = useState('');
  const [routeCode, setRouteCode] = useState('');
  const [routeDist, setRouteDist] = useState(500);
  const [draftStops, setDraftStops] = useState<RouteStop[]>([]);
  const [pickLocationId, setPickLocationId] = useState<number>(locations[0]?.id || 0);

  // Trip form
  const [tripBusId, setTripBusId] = useState<number>(buses[0]?.id || 0);
  const [tripRouteId, setTripRouteId] = useState<number>(routes[0]?.id || 0);
  const [tripDate, setTripDate] = useState(new Date().toISOString().slice(0, 10));
  const [tripDep, setTripDep] = useState('18:00');
  const [tripArr, setTripArr] = useState('08:00 (+1d)');
  const [tripDur, setTripDur] = useState('14h 00m');
  const [tripFare, setTripFare] = useState(1450);

  // Seat manager
  const [seatTripId, setSeatTripId] = useState<number>(trips[0]?.id || 0);

  useEffect(() => {
    if (!photoBusId && buses[0]) setPhotoBusId(buses[0].id);
    if (!tripBusId && buses[0]) setTripBusId(buses[0].id);
    if (!tripRouteId && routes[0]) setTripRouteId(routes[0].id);
    if (!pickLocationId && locations[0]) setPickLocationId(locations[0].id);
    if (!seatTripId && trips[0]) setSeatTripId(trips[0].id);
  }, [buses, routes, locations, trips, photoBusId, tripBusId, tripRouteId, pickLocationId, seatTripId]);

  const notify = (msg: string) => {
    setErrorMsg('');
    setStatusMsg(msg);
  };
  const fail = (err: unknown) => {
    setStatusMsg('');
    setErrorMsg(err instanceof Error ? err.message : 'Operation failed');
  };

  // Handlers
  const handleCreateLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingLocId) {
        await apiFetch(`/api/admin/locations/${editingLocId}`, {
          method: 'PATCH',
          body: JSON.stringify({ city: locCity, state: locState, standName: locStand, landmark: locLandmark }),
        });
      } else {
        await apiFetch('/api/admin/locations', {
          method: 'POST',
          body: JSON.stringify({ city: locCity, state: locState, standName: locStand, landmark: locLandmark }),
        });
      }
      const wasEditing = editingLocId !== null;
      setEditingLocId(null);
      setLocCity('');
      setLocState('');
      setLocStand('');
      setLocLandmark('');
      await onRefresh();
      notify(wasEditing ? 'Location updated successfully.' : 'Location added successfully.');
    } catch (err) {
      fail(err);
    }
  };

  const handleToggleLocation = async (loc: LocationItem) => {
    try {
      await apiFetch(`/api/admin/locations/${loc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !loc.isActive }),
      });
      await onRefresh();
      notify(`Location ${loc.city} updated.`);
    } catch (err) {
      fail(err);
    }
  };

  const handleDeleteLocation = async (id: number) => {
    try {
      await apiFetch(`/api/admin/locations/${id}`, { method: 'DELETE' });
      await onRefresh();
      notify('Location removed.');
    } catch (err) {
      fail(err);
    }
  };

  const handleCreateBus = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        name: busName,
        registrationNumber: busReg,
        busType,
        totalSeats: Number(busSeats),
        driverName: busDriver,
        driverPhone: busDriverPhone,
        hideDriverUntilBooked: busHideDriver,
        contactPhone: busContact,
      };
      if (editingBusId) {
        await apiFetch(`/api/admin/buses/${editingBusId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/admin/buses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const wasEditing = editingBusId !== null;
      setEditingBusId(null);
      setBusName('');
      setBusReg('');
      setBusDriver('');
      setBusDriverPhone('');
      setBusContact('');
      await onRefresh();
      notify(wasEditing ? 'Bus details updated.' : 'Bus added to fleet.');
    } catch (err) {
      fail(err);
    }
  };

  const handleUploadBusPhotoFile = async (file: File, targetBusId: number) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiFetch<{ url: string }>('/api/admin/upload-photo', {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, dataUrl: String(reader.result) }),
        });
        const bus = buses.find((b) => b.id === targetBusId);
        if (bus) {
          await apiFetch(`/api/admin/buses/${bus.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ photos: [...bus.photos, res.url] }),
          });
          await onRefresh();
          notify('Photo uploaded and attached to bus.');
        }
      } catch (err) {
        fail(err);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddPhotoUrl = async (bus: BusItem) => {
    if (!photoUrlInput.trim()) return;
    try {
      await apiFetch(`/api/admin/buses/${bus.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ photos: [...bus.photos, photoUrlInput.trim()] }),
      });
      setPhotoUrlInput('');
      await onRefresh();
      notify('Photo URL added.');
    } catch (err) {
      fail(err);
    }
  };

  const handleRemovePhoto = async (bus: BusItem, idx: number) => {
    try {
      const next = bus.photos.filter((_, i) => i !== idx);
      await apiFetch(`/api/admin/buses/${bus.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ photos: next }),
      });
      await onRefresh();
      notify('Photo removed.');
    } catch (err) {
      fail(err);
    }
  };

  const handleAddStopToRoute = () => {
    const loc = locations.find((l) => l.id === Number(pickLocationId)) || locations[0];
    if (!loc) return;
    setDraftStops((prev) => [
      ...prev,
      {
        locationId: loc.id,
        city: loc.city,
        state: loc.state,
        standName: loc.standName,
        sequence: prev.length + 1,
        offsetMinutes: prev.length * 120,
        boardingAllowed: true,
        droppingAllowed: true,
      },
    ]);
  };

  const handleMoveStop = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draftStops.length) return;
    const copy = [...draftStops];
    const tmp = copy[idx];
    copy[idx] = copy[target];
    copy[target] = tmp;
    setDraftStops(copy.map((s, i) => ({ ...s, sequence: i + 1 })));
  };

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingRouteId) {
        await apiFetch(`/api/admin/routes/${editingRouteId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: routeName,
            distanceKm: Number(routeDist),
            stops: draftStops,
          }),
        });
      } else {
        await apiFetch('/api/admin/routes', {
          method: 'POST',
          body: JSON.stringify({
            name: routeName,
            code: routeCode,
            distanceKm: Number(routeDist),
            stops: draftStops,
          }),
        });
      }
      const wasEditing = editingRouteId !== null;
      setEditingRouteId(null);
      setRouteName('');
      setRouteCode('');
      setDraftStops([]);
      await onRefresh();
      notify(wasEditing ? 'Route & stop sequence updated.' : 'Route created with dynamic stops.');
    } catch (err) {
      fail(err);
    }
  };

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/trips', {
        method: 'POST',
        body: JSON.stringify({
          busId: Number(tripBusId || buses[0]?.id),
          routeId: Number(tripRouteId || routes[0]?.id),
          journeyDate: tripDate,
          departureTime: tripDep,
          arrivalTime: tripArr,
          durationText: tripDur,
          baseFare: Number(tripFare),
        }),
      });
      await onRefresh();
      notify('Trip scheduled and live for customer search.');
    } catch (err) {
      fail(err);
    }
  };

  const handleQuickUpdateTrip = async (tripId: number, patch: Record<string, unknown>) => {
    try {
      await apiFetch(`/api/admin/trips/${tripId}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...patch, notifyPassengers: true }),
      });
      await onRefresh();
      notify('Trip updated. Affected confirmed passengers have been notified automatically.');
    } catch (err) {
      fail(err);
    }
  };

  const handleDeleteTrip = async (tripId: number) => {
    try {
      await apiFetch(`/api/admin/trips/${tripId}`, { method: 'DELETE' });
      await onRefresh();
      notify('Scheduled trip deleted.');
    } catch (err) {
      fail(err);
    }
  };

  const activePhotoBus = buses.find((b) => b.id === Number(photoBusId)) || buses[0];
  const activeSeatTrip = trips.find((t) => t.id === Number(seatTripId)) || trips[0];

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      {/* MODULE 2: BUS MANAGEMENT */}
      {section === 'buses' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateBus} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-4">
            <div className="md:col-span-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingBusId ? 'Edit Bus Details' : 'Add New Bus to Fleet'}
              </h3>
              {editingBusId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBusId(null);
                    setBusName('');
                    setBusReg('');
                    setBusDriver('');
                    setBusDriverPhone('');
                    setBusContact('');
                  }}
                  className="text-xs font-semibold text-slate-600 hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>
            <input required placeholder="Bus Name (e.g. Ranchi Royal Sleeper)" value={busName} onChange={(e) => setBusName(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <input required placeholder="Reg. No (JH-01-XX-1234)" value={busReg} onChange={(e) => setBusReg(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 font-mono text-base sm:text-sm uppercase" />
            <select value={busType} onChange={(e) => setBusType(e.target.value as BusType)} className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm">
              <option value="Volvo Multi-Axle AC Sleeper">Volvo Multi-Axle AC Sleeper</option>
              <option value="AC Sleeper">AC Sleeper</option>
              <option value="AC Seater + Sleeper">AC Seater + Sleeper</option>
              <option value="AC Seater">AC Seater</option>
              <option value="Non-AC Sleeper">Non-AC Sleeper</option>
              <option value="Non-AC Seater + Sleeper">Non-AC Seater + Sleeper</option>
              <option value="Non-AC Seater">Non-AC Seater</option>
            </select>
            <input type="number" required min={12} max={60} placeholder="Total Seats" value={busSeats} onChange={(e) => setBusSeats(Number(e.target.value))} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <input placeholder="Driver Name" value={busDriver} onChange={(e) => setBusDriver(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <input placeholder="Driver Phone" value={busDriverPhone} onChange={(e) => setBusDriverPhone(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <input placeholder="Operator Contact" value={busContact} onChange={(e) => setBusContact(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <label className="flex min-h-[44px] items-center gap-2 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={busHideDriver} onChange={(e) => setBusHideDriver(e.target.checked)} className="h-4 w-4" />
              Mask driver phone until booked
            </label>
            <div className="md:col-span-4">
              <button type="submit" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900">
                <Plus className="h-4 w-4" /> {editingBusId ? 'Update Bus' : 'Save Bus'}
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Bus Name</th>
                  <th className="px-4 py-3">Registration</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Seats</th>
                  <th className="px-4 py-3">Driver</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {buses.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-900">{b.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{b.registrationNumber}</td>
                    <td className="px-4 py-3 text-slate-600">{b.busType}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{b.totalSeats}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{b.driverName} · {b.driverPhone}</td>
                    <td className="px-4 py-3 text-xs font-semibold">{b.isActive ? 'Active' : 'Inactive'}</td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBusId(b.id);
                          setBusName(b.name);
                          setBusReg(b.registrationNumber);
                          setBusType(b.busType);
                          setBusSeats(b.totalSeats);
                          setBusDriver(b.driverName);
                          setBusDriverPhone(b.driverPhone);
                          setBusContact(b.contactPhone);
                          setBusHideDriver(b.hideDriverUntilBooked);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/buses/${b.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isActive: !b.isActive }),
                          });
                          await onRefresh();
                        }}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {b.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODULE 3: BUS PHOTO MANAGEMENT */}
      {section === 'bus-photos' && activePhotoBus && (
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Bus Photo Gallery Manager</h3>
              <p className="text-xs text-slate-600">Upload multiple interior and exterior photographs per coach.</p>
            </div>
            <select
              value={activePhotoBus.id}
              onChange={(e) => setPhotoBusId(Number(e.target.value))}
              className="min-h-[44px] w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm font-semibold"
            >
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.registrationNumber})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900">
              <Upload className="h-4 w-4" />
              Upload Image File
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadBusPhotoFile(file, activePhotoBus.id);
                }}
              />
            </label>
            <input
              type="url"
              placeholder="Or paste photo URL..."
              value={photoUrlInput}
              onChange={(e) => setPhotoUrlInput(e.target.value)}
              className="min-h-[44px] flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm"
            />
            <button
              type="button"
              onClick={() => handleAddPhotoUrl(activePhotoBus)}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Add URL
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {activePhotoBus.photos.map((url, idx) => (
              <div key={`${url}-${idx}`} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                <img src={resolveMediaUrl(url)} alt={`Bus ${idx + 1}`} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="aspect-[4/3] w-full object-cover" />
                <div className="flex items-center justify-between px-3 py-2 text-xs">
                  <span className="font-mono text-slate-600">{idx === 0 ? 'Primary Cover' : `Photo #${idx + 1}`}</span>
                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(activePhotoBus, idx)}
                    className="inline-flex items-center gap-1 font-semibold text-red-700 hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODULE 4: REGISTRATION NUMBER & DRIVER PRIVACY REGISTRY */}
      {section === 'bus-registry' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="text-base font-bold text-slate-900">Registration Numbers &amp; Driver Privacy Controls</h3>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Bus</th>
                <th className="px-4 py-3">Registration Number</th>
                <th className="px-4 py-3">Driver Name</th>
                <th className="px-4 py-3">Driver Phone</th>
                <th className="px-4 py-3">Privacy Mode</th>
                <th className="px-4 py-3 text-right">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {buses.map((b) => (
                <BusRegistryRow key={b.id} bus={b} onSave={async (patch) => {
                  await apiFetch(`/api/admin/buses/${b.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
                  await onRefresh();
                  notify(`Updated registration & driver settings for ${b.name}`);
                }} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* MODULE 6 & 7: DYNAMIC LOCATIONS & BOARDING/DROPPING POINTS */}
      {(section === 'locations' || section === 'boarding-points') && (
        <div className="space-y-6">
          <form onSubmit={handleCreateLocation} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-4">
            <div className="md:col-span-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingLocId
                  ? 'Edit City / Bus Stand'
                  : section === 'boarding-points'
                  ? 'Add Boarding / Dropping Bus Stand'
                  : 'Add Any City, Town, or Bus Stand in India'}
              </h3>
              {editingLocId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingLocId(null);
                    setLocCity('');
                    setLocState('');
                    setLocStand('');
                    setLocLandmark('');
                  }}
                  className="text-xs font-semibold text-slate-600 hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>
            <input required placeholder="City / Town (e.g. Pune)" value={locCity} onChange={(e) => setLocCity(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <input required placeholder="State (e.g. Maharashtra)" value={locState} onChange={(e) => setLocState(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <input required placeholder="Bus Stand / Boarding Point" value={locStand} onChange={(e) => setLocStand(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <input placeholder="Landmark (optional)" value={locLandmark} onChange={(e) => setLocLandmark(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <div className="md:col-span-4">
              <button type="submit" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900">
                <Plus className="h-4 w-4" /> {editingLocId ? 'Update Location' : 'Add Location'}
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">City</th>
                  <th className="px-4 py-3">State</th>
                  <th className="px-4 py-3">Bus Stand / Boarding Point</th>
                  <th className="px-4 py-3">Landmark</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {locations.map((loc) => (
                  <tr key={loc.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{loc.city}</td>
                    <td className="px-4 py-2.5 text-slate-600">{loc.state}</td>
                    <td className="px-4 py-2.5 text-slate-800">{loc.standName}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{loc.landmark || '-'}</td>
                    <td className="px-4 py-2.5 text-xs font-semibold">{loc.isActive ? 'Active' : 'Disabled'}</td>
                    <td className="px-4 py-2.5 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLocId(loc.id);
                          setLocCity(loc.city);
                          setLocState(loc.state);
                          setLocStand(loc.standName);
                          setLocLandmark(loc.landmark || '');
                        }}
                        className="rounded border border-blue-200 px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleLocation(loc)}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {loc.isActive ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLocation(loc.id)}
                        className="rounded border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODULE 5: ROUTE MANAGEMENT & STOP SEQUENCE */}
      {section === 'routes' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateRoute} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingRouteId ? 'Edit Route & Stop Sequence' : 'Build Dynamic Route & Intermediate Stop Sequence'}
              </h3>
              {editingRouteId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingRouteId(null);
                    setRouteName('');
                    setRouteCode('');
                    setRouteDist(500);
                    setDraftStops([]);
                  }}
                  className="text-xs font-semibold text-slate-600 hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <input required placeholder="Route Name (e.g. Ranchi to Pune Express)" value={routeName} onChange={(e) => setRouteName(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
              <input required disabled={Boolean(editingRouteId)} placeholder="Code (e.g. JT-JH-MH-06)" value={routeCode} onChange={(e) => setRouteCode(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 font-mono text-base sm:text-sm uppercase disabled:bg-slate-100" />
              <input type="number" required placeholder="Distance (km)" value={routeDist} onChange={(e) => setRouteDist(Number(e.target.value))} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <select
                value={pickLocationId || locations[0]?.id || 0}
                onChange={(e) => setPickLocationId(Number(e.target.value))}
                className="min-h-[44px] flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm"
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.city} ({l.state}) — {l.standName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddStopToRoute}
                className="min-h-[44px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                + Append Stop
              </button>
            </div>

            {draftStops.length > 0 && (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {draftStops.map((s, idx) => (
                  <div key={`${s.locationId}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                    <span className="font-semibold text-slate-900">
                      #{idx + 1} · {s.city} — {s.standName}
                    </span>
                    <div className="flex items-center gap-2 text-xs">
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={s.boardingAllowed}
                          onChange={(e) =>
                            setDraftStops((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, boardingAllowed: e.target.checked } : item))
                            )
                          }
                        />
                        Boarding
                      </label>
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={s.droppingAllowed}
                          onChange={(e) =>
                            setDraftStops((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, droppingAllowed: e.target.checked } : item))
                            )
                          }
                        />
                        Dropping
                      </label>
                      <button type="button" onClick={() => handleMoveStop(idx, -1)} className="rounded border p-1"><ArrowUp className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => handleMoveStop(idx, 1)} className="rounded border p-1"><ArrowDown className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => setDraftStops((prev) => prev.filter((_, i) => i !== idx))} className="text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={draftStops.length < 2}
              className="rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-50"
            >
              {editingRouteId ? `Update Route (${draftStops.length} stops)` : `Save Route (${draftStops.length} stops)`}
            </button>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Route Name</th>
                  <th className="px-4 py-3">Stops Sequence</th>
                  <th className="px-4 py-3 text-right">Distance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {routes.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{r.code}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{r.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{r.stops.map((s) => s.city).join(' → ')}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{r.distanceKm} km</td>
                    <td className="px-4 py-3 text-xs font-semibold">{r.isActive ? 'Active' : 'Inactive'}</td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRouteId(r.id);
                          setRouteName(r.name);
                          setRouteCode(r.code);
                          setRouteDist(r.distanceKm);
                          setDraftStops(r.stops);
                        }}
                        className="rounded border border-blue-200 px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50"
                      >
                        Edit Stops
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/routes/${r.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isActive: !r.isActive }),
                          });
                          await onRefresh();
                        }}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold"
                      >
                        {r.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODULES 8, 9, 10: TRIP, SCHEDULE & FARE MANAGEMENT */}
      {(section === 'trips' || section === 'schedules' || section === 'fares') && (
        <div className="space-y-6">
          <form onSubmit={handleCreateTrip} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-4">
            <h3 className="md:col-span-4 text-base font-bold text-slate-900">
              Schedule Individual Journey (Date-Specific Route, Timing &amp; Fare)
            </h3>
            <select value={tripBusId || buses[0]?.id || 0} onChange={(e) => setTripBusId(Number(e.target.value))} className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm">
              {buses.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.registrationNumber})</option>
              ))}
            </select>
            <select value={tripRouteId || routes[0]?.id || 0} onChange={(e) => setTripRouteId(Number(e.target.value))} className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm">
              {routes.map((r) => (
                <option key={r.id} value={r.id}>{r.code} — {r.name}</option>
              ))}
            </select>
            <input type="date" required value={tripDate} onChange={(e) => setTripDate(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <input type="number" required placeholder="Fare INR" value={tripFare} onChange={(e) => setTripFare(Number(e.target.value))} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 font-mono text-base sm:text-sm" />
            <input required placeholder="Dep Time (e.g. 17:30)" value={tripDep} onChange={(e) => setTripDep(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 font-mono text-base sm:text-sm" />
            <input required placeholder="Arr Time (e.g. 09:00 +1d)" value={tripArr} onChange={(e) => setTripArr(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 font-mono text-base sm:text-sm" />
            <input required placeholder="Duration (e.g. 15h 30m)" value={tripDur} onChange={(e) => setTripDur(e.target.value)} className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <button type="submit" className="min-h-[44px] rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900">
              Schedule Trip
            </button>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Route</th>
                  <th className="px-4 py-3">Bus</th>
                  <th className="px-4 py-3">Dep / Arr</th>
                  <th className="px-4 py-3 text-right">Fare (₹)</th>
                  <th className="px-4 py-3 text-right">Avail</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Update &amp; Notify</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trips.slice(0, 25).map((tItem) => (
                  <TripEditorRow
                    key={tItem.id}
                    trip={tItem}
                    routes={routes}
                    onUpdate={handleQuickUpdateTrip}
                    onDelete={handleDeleteTrip}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODULE 11: SEAT MANAGEMENT */}
      {section === 'seats' && activeSeatTrip && (
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Live Seat Inventory &amp; Manual Seat Lock</h3>
              <p className="text-xs text-slate-600">Click any available seat to place or release an operator hold.</p>
            </div>
            <div className="flex w-full sm:w-auto items-center gap-2">
              <select
                value={activeSeatTrip.id}
                onChange={(e) => setSeatTripId(Number(e.target.value))}
                className="min-h-[44px] w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm"
              >
                {trips.slice(0, 30).map((tItem) => (
                  <option key={tItem.id} value={tItem.id}>
                    {tItem.journeyDate} · {tItem.originCity}→{tItem.destinationCity} · {tItem.busName}
                  </option>
                ))}
              </select>
              <button type="button" onClick={onRefresh} aria-label="Refresh seat inventory" className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-300 p-2 text-slate-600 hover:bg-slate-50">
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-[1fr_280px]">
            <SeatMap
              seatLayout={activeSeatTrip.seatLayout}
              bookedSeats={activeSeatTrip.bookedSeats}
              lockedSeats={[]}
              selectedSeats={[...activeSeatTrip.lockedSeats, ...activeSeatTrip.myLockedSeats]}
              onToggleSeat={async (seatNum) => {
                const isLocked =
                  activeSeatTrip.lockedSeats.includes(seatNum) ||
                  activeSeatTrip.myLockedSeats.includes(seatNum);
                await apiFetch(`/api/admin/trips/${activeSeatTrip.id}/seat-lock`, {
                  method: 'POST',
                  body: JSON.stringify({ seatNumber: seatNum, action: isLocked ? 'unlock' : 'lock' }),
                });
                await onRefresh();
                notify(`Seat ${seatNum} ${isLocked ? 'unlocked' : 'locked'}.`);
              }}
            />

            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="font-bold text-slate-900">Occupancy Summary</div>
              <div className="flex justify-between">
                <span>Total Capacity</span>
                <strong className="font-mono">{activeSeatTrip.totalSeats}</strong>
              </div>
              <div className="flex justify-between">
                <span>Booked Seats</span>
                <strong className="font-mono text-red-700">{activeSeatTrip.bookedSeats.length}</strong>
              </div>
              <div className="flex justify-between">
                <span>Held / Locked</span>
                <strong className="font-mono text-amber-700">
                  {activeSeatTrip.lockedSeats.length + activeSeatTrip.myLockedSeats.length}
                </strong>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2">
                <span>Available Online</span>
                <strong className="font-mono text-emerald-700">{activeSeatTrip.availableSeats}</strong>
              </div>
              <div className="pt-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" /> Locked seats are excluded from online double booking.</span>
              </div>
              <div className="text-xs text-slate-500">
                <span className="inline-flex items-center gap-1"><Unlock className="h-3 w-3" /> Click a blue held seat above to unlock it immediately.</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const BusRegistryRow: React.FC<{
  bus: BusItem;
  onSave: (patch: Record<string, unknown>) => Promise<void>;
}> = ({ bus, onSave }) => {
  const [reg, setReg] = useState(bus.registrationNumber);
  const [driverName, setDriverName] = useState(bus.driverName);
  const [driverPhone, setDriverPhone] = useState(bus.driverPhone);
  const [hideDriver, setHideDriver] = useState(bus.hideDriverUntilBooked);

  return (
    <tr>
      <td className="px-4 py-2.5 font-semibold text-slate-900">{bus.name}</td>
      <td className="px-4 py-2.5">
        <input value={reg} onChange={(e) => setReg(e.target.value)} className="w-36 rounded border border-slate-300 px-2 py-1 font-mono text-xs uppercase" />
      </td>
      <td className="px-4 py-2.5">
        <input value={driverName} onChange={(e) => setDriverName(e.target.value)} className="w-36 rounded border border-slate-300 px-2 py-1 text-xs" />
      </td>
      <td className="px-4 py-2.5">
        <input value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} className="w-36 rounded border border-slate-300 px-2 py-1 font-mono text-xs" />
      </td>
      <td className="px-4 py-2.5">
        <label className="flex items-center gap-1.5 text-xs">
          <input type="checkbox" checked={hideDriver} onChange={(e) => setHideDriver(e.target.checked)} />
          Hide until booked
        </label>
      </td>
      <td className="px-4 py-2.5 text-right">
        <button
          type="button"
          onClick={() => onSave({ registrationNumber: reg, driverName, driverPhone, hideDriverUntilBooked: hideDriver })}
          className="inline-flex items-center gap-1 rounded bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <Check className="h-3 w-3" /> Save
        </button>
      </td>
    </tr>
  );
};

const TripEditorRow: React.FC<{
  trip: TripSearchResult;
  routes: RouteItem[];
  onUpdate: (id: number, patch: Record<string, unknown>) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}> = ({ trip, routes, onUpdate, onDelete }) => {
  const [routeId, setRouteId] = useState(trip.routeId);
  const [dep, setDep] = useState(trip.departureTime);
  const [arr, setArr] = useState(trip.arrivalTime);
  const [fare, setFare] = useState(trip.baseFare);
  const [status, setStatus] = useState(trip.status);

  return (
    <tr className="hover:bg-slate-50">
      <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{trip.journeyDate}</td>
      <td className="px-4 py-2.5">
        <select value={routeId} onChange={(e) => setRouteId(Number(e.target.value))} className="w-44 rounded border border-slate-300 bg-white px-2 py-1 text-xs">
          {routes.map((r) => (
            <option key={r.id} value={r.id}>{r.originCity} → {r.destinationCity}</option>
          ))}
        </select>
      </td>
      <td className="px-4 py-2.5 text-xs font-medium text-slate-700">{trip.busName}</td>
      <td className="px-4 py-2.5">
        <div className="flex items-center gap-1">
          <input value={dep} onChange={(e) => setDep(e.target.value)} aria-label="Departure time" className="w-16 rounded border border-slate-300 px-1.5 py-1 font-mono text-xs" />
          <input value={arr} onChange={(e) => setArr(e.target.value)} aria-label="Arrival time" className="w-24 rounded border border-slate-300 px-1.5 py-1 font-mono text-xs" />
        </div>
      </td>
      <td className="px-4 py-2.5 text-right">
        <input type="number" value={fare} onChange={(e) => setFare(Number(e.target.value))} className="w-20 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs" />
      </td>
      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
        {trip.availableSeats}/{trip.totalSeats}
      </td>
      <td className="px-4 py-2.5">
        <select value={status} onChange={(e) => setStatus(e.target.value as TripSearchResult['status'])} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs">
          <option value="scheduled">Scheduled</option>
          <option value="departed">Departed</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </td>
      <td className="px-4 py-2.5 text-right space-x-1.5 whitespace-nowrap">
        <button
          type="button"
          onClick={() => onUpdate(trip.id, { routeId, departureTime: dep, arrivalTime: arr, baseFare: fare, status })}
          className="rounded bg-blue-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-900"
        >
          Apply
        </button>
        <button
          type="button"
          onClick={() => onDelete(trip.id)}
          title="Delete trip (if no bookings)"
          className="rounded border border-red-200 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
        >
          Del
        </button>
      </td>
    </tr>
  );
};
