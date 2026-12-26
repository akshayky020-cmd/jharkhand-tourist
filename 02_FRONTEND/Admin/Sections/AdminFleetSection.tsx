import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Upload,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Check,
  Building2,
  Image as ImageIcon,
} from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '../../Services/api.ts';
import { SeatMap } from '../../Components/SeatMap.tsx';
import type {
  BusItem,
  BusType,
  LocationItem,
  RouteItem,
  RouteStop,
  TripSearchResult,
  TripStatus,
} from '../../Services/types.ts';

interface AdminFleetSectionProps {
  section: 'buses' | 'routes' | 'seats' | 'operators' | 'locations';
  locations: LocationItem[];
  buses: BusItem[];
  routes: RouteItem[];
  trips: TripSearchResult[];
  onRefresh: () => Promise<void>;
}

const STANDARD_AMENITIES = [
  'AC',
  'WiFi',
  'Charging Point',
  'Water Bottle',
  'Blanket',
  'Pillow',
  'Reading Light',
  'GPS Tracking',
  'Emergency Exit',
];

export const AdminFleetSection: React.FC<AdminFleetSectionProps> = ({
  section,
  locations,
  buses,
  routes,
  trips,
  onRefresh,
}) => {
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Bus Management State
  const [editingBusId, setEditingBusId] = useState<number | null>(null);
  const [busName, setBusName] = useState('');
  const [busOperator, setBusOperator] = useState('Jharkhand Tourist');
  const [busReg, setBusReg] = useState('');
  const [busType, setBusType] = useState<BusType>('AC Sleeper');
  const [seatConfig, setSeatConfig] = useState<'2+1' | '2+2'>('2+1');
  const [busSeats, setBusSeats] = useState(36);
  const [busDriver, setBusDriver] = useState('');
  const [busDriverPhone, setBusDriverPhone] = useState('');
  const [busContact, setBusContact] = useState('');
  const [busHideDriver, setBusHideDriver] = useState(true);
  const [busIsPrimo, setBusIsPrimo] = useState(false);
  const [busOnTime, setBusOnTime] = useState(true);
  const [busAmenities, setBusAmenities] = useState<string[]>(['AC', 'Charging Point', 'GPS Tracking']);
  const [photoBusId, setPhotoBusId] = useState<number>(buses[0]?.id || 0);
  const [photoUrlInput, setPhotoUrlInput] = useState('');

  // Route Builder + Trips State
  const [editingRouteId, setEditingRouteId] = useState<number | null>(null);
  const [routeName, setRouteName] = useState('');
  const [routeCode, setRouteCode] = useState('');
  const [routeDist, setRouteDist] = useState(500);
  const [draftStops, setDraftStops] = useState<RouteStop[]>([]);
  const [pickLocationId, setPickLocationId] = useState<number>(locations[0]?.id || 0);

  const [tripBusId, setTripBusId] = useState<number>(buses[0]?.id || 0);
  const [tripRouteId, setTripRouteId] = useState<number>(routes[0]?.id || 0);
  const [tripDate, setTripDate] = useState(new Date().toISOString().slice(0, 10));
  const [tripDep, setTripDep] = useState('18:30');
  const [tripArr, setTripArr] = useState('08:30 (+1d)');
  const [tripDur, setTripDur] = useState('14h 00m');
  const [tripFare, setTripFare] = useState(1450);
  const [tripOrigFare, setTripOrigFare] = useState(1650);

  // Seat Manager State
  const [seatTripId, setSeatTripId] = useState<number>(trips[0]?.id || 0);

  // Locations State
  const [editingLocId, setEditingLocId] = useState<number | null>(null);
  const [locCity, setLocCity] = useState('');
  const [locState, setLocState] = useState('');
  const [locStand, setLocStand] = useState('');
  const [locLandmark, setLocLandmark] = useState('');

  // Operators Rename State
  const [renamingOp, setRenamingOp] = useState<string | null>(null);
  const [newOpName, setNewOpName] = useState('');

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

  // Buses CRUD
  const handleSaveBus = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        name: busName,
        operatorName: busOperator,
        registrationNumber: busReg,
        busType,
        seatConfig,
        totalSeats: Number(busSeats),
        amenities: busAmenities,
        driverName: busDriver,
        driverPhone: busDriverPhone,
        hideDriverUntilBooked: busHideDriver,
        contactPhone: busContact,
        isPrimo: busIsPrimo,
        onTimeGuarantee: busOnTime,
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
      const wasEdit = editingBusId !== null;
      setEditingBusId(null);
      setBusName('');
      setBusReg('');
      setBusDriver('');
      setBusDriverPhone('');
      setBusContact('');
      await onRefresh();
      notify(wasEdit ? 'Coach details & seat layout updated.' : 'Coach added to fleet.');
    } catch (err) {
      fail(err);
    }
  };

  const handleUploadBusPhoto = (file: File, targetBusId: number) => {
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
          notify('Coach photo uploaded.');
        }
      } catch (err) {
        fail(err);
      }
    };
    reader.readAsDataURL(file);
  };

  // Route & Trip CRUD
  const handleAddStop = () => {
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

  const handleSaveRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingRouteId) {
        await apiFetch(`/api/admin/routes/${editingRouteId}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: routeName, distanceKm: Number(routeDist), stops: draftStops }),
        });
      } else {
        await apiFetch('/api/admin/routes', {
          method: 'POST',
          body: JSON.stringify({ name: routeName, code: routeCode, distanceKm: Number(routeDist), stops: draftStops }),
        });
      }
      const wasEdit = editingRouteId !== null;
      setEditingRouteId(null);
      setRouteName('');
      setRouteCode('');
      setDraftStops([]);
      await onRefresh();
      notify(wasEdit ? 'Route updated.' : 'Route created.');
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
          originalFare: Number(tripOrigFare || 0),
        }),
      });
      await onRefresh();
      notify('Trip scheduled and live for passenger search.');
    } catch (err) {
      fail(err);
    }
  };

  // Locations CRUD
  const handleSaveLocation = async (e: React.FormEvent) => {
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
      setEditingLocId(null);
      setLocCity('');
      setLocState('');
      setLocStand('');
      setLocLandmark('');
      await onRefresh();
      notify('Pickup/Drop stand saved.');
    } catch (err) {
      fail(err);
    }
  };

  // Operators directory aggregated dynamically from fleet
  const operatorGroups = useMemo(() => {
    const map = new Map<string, { name: string; buses: BusItem[]; activeCount: number; tripCount: number }>();
    for (const b of buses) {
      const op = b.operatorName || 'Jharkhand Tourist';
      const entry = map.get(op) || { name: op, buses: [], activeCount: 0, tripCount: 0 };
      entry.buses.push(b);
      if (b.isActive) entry.activeCount += 1;
      entry.tripCount += trips.filter((t) => t.busId === b.id).length;
      map.set(op, entry);
    }
    return Array.from(map.values());
  }, [buses, trips]);

  const activePhotoBus = buses.find((b) => b.id === Number(photoBusId)) || buses[0];
  const activeSeatTrip = trips.find((t) => t.id === Number(seatTripId)) || trips[0];

  return (
    <div className="space-y-4">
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

      {/* PAGE: BUS MANAGEMENT */}
      {section === 'buses' && (
        <div className="space-y-4">
          <form onSubmit={handleSaveBus} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 md:grid-cols-4">
            <div className="md:col-span-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">
                {editingBusId ? 'Edit Coach Details & Seat Layout' : 'Add New Bus to Fleet'}
              </h3>
              {editingBusId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBusId(null);
                    setBusName('');
                    setBusReg('');
                  }}
                  className="text-xs font-semibold text-slate-600 hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Bus Name</label>
              <input required placeholder="e.g. Ranchi Royal Sleeper" value={busName} onChange={(e) => setBusName(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Operator Name</label>
              <input required placeholder="Jharkhand Tourist" value={busOperator} onChange={(e) => setBusOperator(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Registration No.</label>
              <input required placeholder="JH-01-XX-1234" value={busReg} onChange={(e) => setBusReg(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm uppercase" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Bus Category</label>
              <select value={busType} onChange={(e) => setBusType(e.target.value as BusType)} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="Volvo Multi-Axle AC Sleeper">Volvo Multi-Axle AC Sleeper</option>
                <option value="AC Sleeper">AC Sleeper</option>
                <option value="AC Seater + Sleeper">AC Seater + Sleeper</option>
                <option value="AC Seater">AC Seater</option>
                <option value="Non-AC Sleeper">Non-AC Sleeper</option>
                <option value="Non-AC Seater + Sleeper">Non-AC Seater + Sleeper</option>
                <option value="Non-AC Seater">Non-AC Seater</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Seat Config</label>
              <select value={seatConfig} onChange={(e) => setSeatConfig(e.target.value as '2+1' | '2+2')} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="2+1">2+1 Layout (Sleeper / Executive)</option>
                <option value="2+2">2+2 Layout (Standard Seater)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Total Seats / Berths</label>
              <input type="number" required min={12} max={60} value={busSeats} onChange={(e) => setBusSeats(Number(e.target.value))} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Driver Name</label>
              <input placeholder="Driver Name" value={busDriver} onChange={(e) => setBusDriver(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Driver Phone</label>
              <input placeholder="Driver Phone" value={busDriverPhone} onChange={(e) => setBusDriverPhone(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Dispatch Helpline</label>
              <input placeholder="Operator Contact" value={busContact} onChange={(e) => setBusContact(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div className="md:col-span-3 flex flex-wrap items-center gap-4 pt-1 md:pt-3 text-xs font-medium text-slate-700">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={busHideDriver} onChange={(e) => setBusHideDriver(e.target.checked)} className="h-4 w-4" />
                Mask driver phone publicly
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={busIsPrimo} onChange={(e) => setBusIsPrimo(e.target.checked)} className="h-4 w-4" />
                Primo Coach
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={busOnTime} onChange={(e) => setBusOnTime(e.target.checked)} className="h-4 w-4" />
                On-Time Guarantee
              </label>
            </div>

            <div className="md:col-span-4 border-t border-slate-100 pt-3">
              <div className="mb-2 text-[11px] font-semibold text-slate-600">Amenities</div>
              <div className="flex flex-wrap gap-2">
                {STANDARD_AMENITIES.map((am) => {
                  const checked = busAmenities.includes(am);
                  return (
                    <button
                      key={am}
                      type="button"
                      onClick={() =>
                        setBusAmenities((prev) => (checked ? prev.filter((x) => x !== am) : [...prev, am]))
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        checked
                          ? 'border-blue-700 bg-blue-50 text-blue-900'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                      {am}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-4">
              <button type="submit" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-800 px-5 py-2 text-xs font-bold text-white hover:bg-blue-900">
                <Plus className="h-4 w-4" /> {editingBusId ? 'Update Bus & Layout' : 'Add Bus to Fleet'}
              </button>
            </div>
          </form>

          {/* Fleet Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Coach &amp; Operator</th>
                  <th className="px-4 py-3">Registration</th>
                  <th className="px-4 py-3">Type &amp; Layout</th>
                  <th className="px-4 py-3 text-right">Seats</th>
                  <th className="px-4 py-3">Driver</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {buses.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{b.name}</div>
                      <div className="text-[11px] text-slate-500">{b.operatorName || 'Jharkhand Tourist'}</div>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-800">{b.registrationNumber}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {b.busType} · <span className="font-mono">{b.seatConfig || '2+1'}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">{b.totalSeats}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {b.driverName || '-'} · <span className="font-mono">{b.driverPhone || '-'}</span>
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      <span className={b.isActive ? 'text-emerald-700' : 'text-slate-400'}>
                        {b.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBusId(b.id);
                          setBusName(b.name);
                          setBusOperator(b.operatorName || 'Jharkhand Tourist');
                          setBusReg(b.registrationNumber);
                          setBusType(b.busType);
                          setSeatConfig(b.seatConfig || '2+1');
                          setBusSeats(b.totalSeats);
                          setBusAmenities(b.amenities);
                          setBusDriver(b.driverName);
                          setBusDriverPhone(b.driverPhone);
                          setBusContact(b.contactPhone);
                          setBusHideDriver(b.hideDriverUntilBooked);
                          setBusIsPrimo(Boolean(b.isPrimo));
                          setBusOnTime(b.onTimeGuarantee !== false);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-blue-200 px-2 py-1 font-semibold text-blue-800 hover:bg-blue-50"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/buses/${b.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ isActive: !b.isActive }),
                            });
                            await onRefresh();
                          } catch (err) {
                            fail(err);
                          }
                        }}
                        className="rounded border border-slate-300 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {b.isActive ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/buses/${b.id}`, { method: 'DELETE' });
                            await onRefresh();
                            notify(`Deleted ${b.name}.`);
                          } catch (err) {
                            fail(err);
                          }
                        }}
                        className="rounded border border-red-200 px-2 py-1 font-semibold text-red-700 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Photo Gallery Manager */}
          {activePhotoBus && (
            <div className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 shrink-0 text-blue-700" />
                  <h3 className="text-sm font-bold text-slate-900">Coach Photo Gallery</h3>
                </div>
                <select
                  value={activePhotoBus.id}
                  onChange={(e) => setPhotoBusId(Number(e.target.value))}
                  className="min-h-[40px] w-full sm:w-auto max-w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
                >
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.registrationNumber})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800">
                  <Upload className="h-3.5 w-3.5" /> Upload Image
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadBusPhoto(f, activePhotoBus.id);
                    }}
                  />
                </label>
                <input
                  type="url"
                  value={photoUrlInput}
                  onChange={(e) => setPhotoUrlInput(e.target.value)}
                  placeholder="Or paste photo URL..."
                  className="min-h-[40px] w-full sm:w-auto sm:flex-1 min-w-0 rounded-lg border border-slate-300 px-3 text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!photoUrlInput.trim()) return;
                    try {
                      await apiFetch(`/api/admin/buses/${activePhotoBus.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ photos: [...activePhotoBus.photos, photoUrlInput.trim()] }),
                      });
                      setPhotoUrlInput('');
                      await onRefresh();
                      notify('Coach photo URL attached.');
                    } catch (err) {
                      fail(err);
                    }
                  }}
                  className="min-h-[40px] rounded-lg border border-slate-300 px-3.5 text-xs font-semibold hover:bg-slate-50"
                >
                  Add URL
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {activePhotoBus.photos.map((url, idx) => (
                  <div key={`${url}-${idx}`} className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                    <img src={resolveMediaUrl(url)} alt={`Coach ${idx + 1}`} className="aspect-[4/3] w-full object-cover" />
                    <div className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className="font-mono text-slate-600">{idx === 0 ? 'Primary Cover' : `Photo #${idx + 1}`}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/buses/${activePhotoBus.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ photos: activePhotoBus.photos.filter((_, i) => i !== idx) }),
                            });
                            await onRefresh();
                          } catch (err) {
                            fail(err);
                          }
                        }}
                        className="font-semibold text-red-700 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PAGE: ROUTE & SCHEDULE MANAGEMENT */}
      {section === 'routes' && (
        <div className="space-y-4">
          {/* Route Builder */}
          <form onSubmit={handleSaveRoute} className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                {editingRouteId ? 'Edit Route & Stop Sequence' : 'Create Route & Stop Sequence'}
              </h3>
              {editingRouteId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingRouteId(null);
                    setRouteName('');
                    setRouteCode('');
                    setDraftStops([]);
                  }}
                  className="text-xs font-semibold text-slate-600 hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <input required placeholder="Route Name (e.g. Ranchi to Surat)" value={routeName} onChange={(e) => setRouteName(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
              <input required disabled={Boolean(editingRouteId)} placeholder="Code (e.g. JT-JH-GJ-09)" value={routeCode} onChange={(e) => setRouteCode(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 font-mono text-sm uppercase disabled:bg-slate-100" />
              <input type="number" required placeholder="Distance (km)" value={routeDist} onChange={(e) => setRouteDist(Number(e.target.value))} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <select
                value={pickLocationId}
                onChange={(e) => setPickLocationId(Number(e.target.value))}
                className="min-h-[40px] w-full sm:w-auto sm:flex-1 max-w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.city} ({l.state}) — {l.standName}
                  </option>
                ))}
              </select>
              <button type="button" onClick={handleAddStop} className="min-h-[40px] rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white">
                + Append Stop
              </button>
            </div>
            {draftStops.length > 0 && (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {draftStops.map((s, idx) => (
                  <div key={`${s.locationId}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      #{idx + 1} · {s.city} — {s.standName}
                    </span>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => handleMoveStop(idx, -1)} className="rounded border p-1"><ArrowUp className="h-3 w-3" /></button>
                      <button type="button" onClick={() => handleMoveStop(idx, 1)} className="rounded border p-1"><ArrowDown className="h-3 w-3" /></button>
                      <button type="button" onClick={() => setDraftStops((p) => p.filter((_, i) => i !== idx))} className="text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <button type="submit" disabled={draftStops.length < 2} className="min-h-[40px] rounded-lg bg-blue-800 px-5 text-xs font-bold text-white disabled:opacity-50">
              {editingRouteId ? 'Update Route' : `Save Route (${draftStops.length} stops)`}
            </button>
          </form>

          {/* Routes Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Route</th>
                  <th className="px-4 py-3">Stops</th>
                  <th className="px-4 py-3 text-right">Distance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {routes.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono font-bold">{r.code}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{r.name}</td>
                    <td className="px-4 py-3 text-slate-600">{r.stops.map((s) => s.city).join(' → ')}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{r.distanceKm} km</td>
                    <td className="px-4 py-3 font-semibold">{r.isActive ? 'Active' : 'Inactive'}</td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRouteId(r.id);
                          setRouteName(r.name);
                          setRouteCode(r.code);
                          setRouteDist(r.distanceKm);
                          setDraftStops(r.stops);
                        }}
                        className="rounded border border-blue-200 px-2 py-1 font-semibold text-blue-800 hover:bg-blue-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/routes/${r.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ isActive: !r.isActive }),
                            });
                            await onRefresh();
                          } catch (err) {
                            fail(err);
                          }
                        }}
                        className="rounded border border-slate-300 px-2 py-1 font-semibold"
                      >
                        {r.isActive ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/routes/${r.id}`, { method: 'DELETE' });
                            await onRefresh();
                            notify(`Deleted route ${r.code}.`);
                          } catch (err) {
                            fail(err);
                          }
                        }}
                        className="rounded border border-red-200 px-2 py-1 font-semibold text-red-700 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Schedule New Trip + Active Trips Fares/Timings */}
          <form onSubmit={handleCreateTrip} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 md:grid-cols-4">
            <h3 className="md:col-span-4 text-sm font-bold text-slate-900">Schedule Journey Departure &amp; Ticket Fare</h3>
            <select value={tripBusId} onChange={(e) => setTripBusId(Number(e.target.value))} className="min-h-[40px] w-full max-w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold">
              {buses.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.registrationNumber})</option>
              ))}
            </select>
            <select value={tripRouteId} onChange={(e) => setTripRouteId(Number(e.target.value))} className="min-h-[40px] w-full max-w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold">
              {routes.map((r) => (
                <option key={r.id} value={r.id}>{r.code} — {r.name}</option>
              ))}
            </select>
            <input type="date" required value={tripDate} onChange={(e) => setTripDate(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 font-mono text-xs" />
            <input type="number" required placeholder="Selling Fare ₹" value={tripFare} onChange={(e) => setTripFare(Number(e.target.value))} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 font-mono text-xs" />
            <input required placeholder="Dep (18:30)" value={tripDep} onChange={(e) => setTripDep(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 font-mono text-xs" />
            <input required placeholder="Arr (08:30 +1d)" value={tripArr} onChange={(e) => setTripArr(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 font-mono text-xs" />
            <input required placeholder="Duration (14h 00m)" value={tripDur} onChange={(e) => setTripDur(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 text-xs" />
            <div className="flex min-w-0 gap-2">
              <input type="number" placeholder="Orig Fare ₹" value={tripOrigFare} onChange={(e) => setTripOrigFare(Number(e.target.value))} className="min-h-[40px] w-24 sm:w-28 shrink-0 rounded-lg border border-slate-300 px-2 font-mono text-xs" />
              <button type="submit" className="min-h-[40px] min-w-0 flex-1 rounded-lg bg-slate-900 px-3 text-xs font-bold text-white">
                Schedule Trip
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Route</th>
                  <th className="px-4 py-3">Bus</th>
                  <th className="px-4 py-3">Dep / Arr</th>
                  <th className="px-4 py-3 text-right">Fare (₹)</th>
                  <th className="px-4 py-3 text-right">Avail</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trips.slice(0, 200).map((t) => (
                  <TripRowInline
                    key={t.id}
                    trip={t}
                    buses={buses}
                    onSave={async (patch) => {
                      try {
                        await apiFetch(`/api/admin/trips/${t.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ ...patch, notifyPassengers: true }),
                        });
                        await onRefresh();
                        notify('Trip schedule/fare updated & passengers notified.');
                      } catch (err) {
                        fail(err);
                      }
                    }}
                    onDelete={async () => {
                      try {
                        await apiFetch(`/api/admin/trips/${t.id}`, { method: 'DELETE' });
                        await onRefresh();
                        notify('Scheduled trip deleted.');
                      } catch (err) {
                        fail(err);
                      }
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PAGE: SEAT MANAGEMENT */}
      {section === 'seats' && activeSeatTrip && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900">Seat Map Inventory &amp; Block / Unblock Control</h3>
              <p className="text-xs text-slate-600">
                Inspect Lower/Upper deck sleeper &amp; seater occupancy. Click any unbooked seat to place or release an admin hold.
              </p>
            </div>
            <div className="flex w-full sm:w-auto min-w-0 items-center gap-2">
              <select
                value={activeSeatTrip.id}
                onChange={(e) => setSeatTripId(Number(e.target.value))}
                className="min-h-[40px] min-w-0 flex-1 sm:flex-initial max-w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
              >
                {trips.slice(0, 200).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.journeyDate} · {t.originCity}→{t.destinationCity} · {t.busName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onRefresh}
                className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_270px]">
            <SeatMap
              seatLayout={activeSeatTrip.seatLayout}
              bookedSeats={activeSeatTrip.bookedSeats}
              bookedSeatGenders={activeSeatTrip.bookedSeatGenders}
              lockedSeats={[]}
              selectedSeats={[...activeSeatTrip.lockedSeats, ...activeSeatTrip.myLockedSeats]}
              onToggleSeat={async (seatNum) => {
                try {
                  const isHeld =
                    activeSeatTrip.lockedSeats.includes(seatNum) || activeSeatTrip.myLockedSeats.includes(seatNum);
                  await apiFetch(`/api/admin/trips/${activeSeatTrip.id}/seat-lock`, {
                    method: 'POST',
                    body: JSON.stringify({ seatNumber: seatNum, action: isHeld ? 'unlock' : 'lock' }),
                  });
                  await onRefresh();
                  notify(`Seat ${seatNum} ${isHeld ? 'unblocked' : 'blocked by admin hold'}.`);
                } catch (err) {
                  fail(err);
                }
              }}
            />
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs h-fit">
              <div className="text-sm font-bold text-slate-900">Deck &amp; Occupancy Summary</div>
              <div className="flex justify-between">
                <span>Coach Config</span>
                <strong className="font-mono">{activeSeatTrip.seatConfig || '2+1'} · {activeSeatTrip.busType}</strong>
              </div>
              <div className="flex justify-between">
                <span>Total Seats / Berths</span>
                <strong className="font-mono">{activeSeatTrip.totalSeats}</strong>
              </div>
              <div className="flex justify-between">
                <span>Confirmed Booked</span>
                <strong className="font-mono text-red-700">{activeSeatTrip.bookedSeats.length}</strong>
              </div>
              <div className="flex justify-between">
                <span>Blocked / Locked Holds</span>
                <strong className="font-mono text-amber-700">
                  {activeSeatTrip.lockedSeats.length + activeSeatTrip.myLockedSeats.length}
                </strong>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2">
                <span>Available Now</span>
                <strong className="font-mono text-emerald-700">{activeSeatTrip.availableSeats}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PAGE: BUS OPERATORS */}
      {section === 'operators' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {operatorGroups.map((op) => (
            <div key={op.name} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 space-y-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-blue-700" />
                  <h3 className="text-base font-bold text-slate-900">{op.name}</h3>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center font-mono text-xs">
                  <div className="rounded-lg bg-slate-50 p-2">
                    <div className="text-base font-bold text-slate-900">{op.buses.length}</div>
                    <div className="text-[10px] text-slate-500">Buses</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <div className="text-base font-bold text-emerald-700">{op.activeCount}</div>
                    <div className="text-[10px] text-slate-500">Active</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <div className="text-base font-bold text-blue-800">{op.tripCount}</div>
                    <div className="text-[10px] text-slate-500">Trips</div>
                  </div>
                </div>
                <ul className="mt-3 space-y-1 text-xs text-slate-600">
                  {op.buses.map((b) => (
                    <li key={b.id} className="flex justify-between">
                      <span className="truncate">{b.name}</span>
                      <span className="font-mono text-[11px]">{b.registrationNumber}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {renamingOp === op.name ? (
                <div className="flex gap-2 border-t border-slate-100 pt-3">
                  <input
                    value={newOpName}
                    onChange={(e) => setNewOpName(e.target.value)}
                    placeholder="New operator name"
                    className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newOpName.trim()) return;
                      try {
                        await Promise.all(
                          op.buses.map((b) =>
                            apiFetch(`/api/admin/buses/${b.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ operatorName: newOpName.trim() }),
                            })
                          )
                        );
                        setRenamingOp(null);
                        setNewOpName('');
                        await onRefresh();
                        notify('Operator name updated across assigned fleet.');
                      } catch (err) {
                        fail(err);
                      }
                    }}
                    className="rounded bg-blue-800 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setRenamingOp(op.name);
                    setNewOpName(op.name);
                  }}
                  className="rounded-lg border border-slate-300 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Rename Operator Group
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* PAGE: PICKUP & DROP POINTS */}
      {section === 'locations' && (
        <div className="space-y-4">
          <form onSubmit={handleSaveLocation} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 md:grid-cols-4">
            <div className="md:col-span-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingLocId ? 'Edit Pickup / Dropping Stand' : 'Add City, Town, or Boarding / Dropping Point'}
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
            <input required placeholder="City (e.g. Pune)" value={locCity} onChange={(e) => setLocCity(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
            <input required placeholder="State (e.g. Maharashtra)" value={locState} onChange={(e) => setLocState(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
            <input required placeholder="Stand / Boarding Point" value={locStand} onChange={(e) => setLocStand(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
            <input placeholder="Landmark (optional)" value={locLandmark} onChange={(e) => setLocLandmark(e.target.value)} className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-300 px-3 text-sm" />
            <div className="md:col-span-4">
              <button type="submit" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-800 px-4 text-xs font-bold text-white">
                <Plus className="h-4 w-4" /> {editingLocId ? 'Update Stand' : 'Add Stand'}
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">City</th>
                  <th className="px-4 py-3">State</th>
                  <th className="px-4 py-3">Stand / Terminal</th>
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
                    <td className="px-4 py-2.5 text-slate-500">{loc.landmark || '-'}</td>
                    <td className="px-4 py-2.5 font-semibold">{loc.isActive ? 'Active' : 'Disabled'}</td>
                    <td className="px-4 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLocId(loc.id);
                          setLocCity(loc.city);
                          setLocState(loc.state);
                          setLocStand(loc.standName);
                          setLocLandmark(loc.landmark || '');
                        }}
                        className="rounded border border-blue-200 px-2 py-1 font-semibold text-blue-800 hover:bg-blue-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/locations/${loc.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ isActive: !loc.isActive }),
                            });
                            await onRefresh();
                          } catch (err) {
                            fail(err);
                          }
                        }}
                        className="rounded border border-slate-300 px-2 py-1 font-semibold"
                      >
                        {loc.isActive ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/locations/${loc.id}`, { method: 'DELETE' });
                            await onRefresh();
                            notify('Stand deleted.');
                          } catch (err) {
                            fail(err);
                          }
                        }}
                        className="rounded border border-red-200 px-2 py-1 font-semibold text-red-700 hover:bg-red-50"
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
    </div>
  );
};

const TripRowInline: React.FC<{
  trip: TripSearchResult;
  buses: BusItem[];
  onSave: (patch: Record<string, unknown>) => Promise<void>;
  onDelete: () => Promise<void>;
}> = ({ trip, buses, onSave, onDelete }) => {
  const [date, setDate] = useState(trip.journeyDate);
  const [dep, setDep] = useState(trip.departureTime);
  const [arr, setArr] = useState(trip.arrivalTime);
  const [busId, setBusId] = useState(trip.busId);
  const [fare, setFare] = useState(trip.baseFare);
  const [status, setStatus] = useState<TripStatus>(trip.status);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDate(trip.journeyDate);
    setDep(trip.departureTime);
    setArr(trip.arrivalTime);
    setBusId(trip.busId);
    setFare(trip.baseFare);
    setStatus(trip.status);
  }, [trip.id, trip.journeyDate, trip.departureTime, trip.arrivalTime, trip.busId, trip.baseFare, trip.status]);

  return (
    <tr>
      <td className="px-4 py-2.5">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-32 rounded border border-slate-300 px-2 py-1 font-mono text-xs" />
      </td>
      <td className="px-4 py-2.5 text-slate-700">{trip.originCity} → {trip.destinationCity}</td>
      <td className="px-4 py-2.5">
        <select value={busId} onChange={(e) => setBusId(Number(e.target.value))} className="w-44 rounded border border-slate-300 bg-white px-2 py-1 text-xs">
          {buses.map((bus) => (
            <option key={bus.id} value={bus.id}>{bus.name} ({bus.registrationNumber})</option>
          ))}
        </select>
      </td>
      <td className="px-4 py-2.5">
        <div className="flex flex-col gap-1">
          <input value={dep} onChange={(e) => setDep(e.target.value)} title="Departure time" className="w-24 rounded border border-slate-300 px-2 py-1 font-mono text-xs" />
          <input value={arr} onChange={(e) => setArr(e.target.value)} title="Arrival time" className="w-24 rounded border border-slate-300 px-2 py-1 font-mono text-xs" />
        </div>
      </td>
      <td className="px-4 py-2.5 text-right">
        <input type="number" value={fare} onChange={(e) => setFare(Number(e.target.value))} className="w-20 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs" />
      </td>
      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
        {trip.availableSeats}/{trip.totalSeats}
      </td>
      <td className="px-4 py-2.5">
        <select value={status} onChange={(e) => setStatus(e.target.value as TripStatus)} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs">
          <option value="scheduled">Scheduled</option>
          <option value="departed">Departed</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </td>
      <td className="px-4 py-2.5 text-right space-x-1.5 whitespace-nowrap">
        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await onSave({ journeyDate: date, departureTime: dep, arrivalTime: arr, busId, baseFare: fare, status });
            } finally {
              setSaving(false);
            }
          }}
          className="rounded bg-blue-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-900"
        >
          {saving ? '...' : 'Save'}
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="rounded border border-red-200 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
        >
          Delete
        </button>
      </td>
    </tr>
  );
};
