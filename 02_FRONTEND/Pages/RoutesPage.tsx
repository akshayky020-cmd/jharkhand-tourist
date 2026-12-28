import React from 'react';
import { ArrowRight, MapPin, Route as RouteIcon } from 'lucide-react';
import type { RouteItem } from '../Services/types.ts';

interface RoutesPageProps {
  routes: RouteItem[];
  onSelectRoute: (route: RouteItem) => void;
}

export const RoutesPage: React.FC<RoutesPageProps> = ({ routes, onSelectRoute }) => {
  return (
    <section className="jt-container jt-routes-page py-6 sm:py-8">
      <div className="jt-page-hero">
        <span className="jt-kicker !text-[#FFC400]">
          <RouteIcon className="h-3.5 w-3.5" /> Intercity Network
        </span>
        <h1 className="mt-2">Active Intercity Routes Across India</h1>
        <p>Click any corridor to filter available coaches and live seat availability.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="jt-badge jt-badge-yellow">{routes.length} Active {routes.length === 1 ? 'Route' : 'Routes'}</span>
          <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold text-blue-50">
            Live seat availability
          </span>
        </div>
      </div>

      {routes.length === 0 ? (
        <div className="jt-card px-6 py-12 text-center">
          <span className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full bg-[#eaf2ff] text-[#0756C9]">
            <RouteIcon className="h-8 w-8" />
          </span>
          <p className="mt-4 font-display text-lg font-extrabold text-[#041D42]">
            No routes are currently available.
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Our route network is being updated. Please check back soon or contact support for assistance.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {routes.map((r) => (
            <div key={r.id} className="jt-route-directory-card">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="jt-badge jt-badge-blue font-mono">
                    <MapPin className="h-3 w-3" /> {r.code}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">{r.distanceKm} km</span>
                </div>
                <h2 className="mt-3 font-display text-lg font-extrabold text-[#041D42]">{r.name}</h2>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-bold text-[#062B63]">
                  <span>{r.originCity}</span>
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#eaf2ff] text-[#0756C9]">
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                  <span>{r.destinationCity}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
                  Stops: {r.stops.map((s) => s.city).join(' → ')}
                </p>
              </div>
              <div className="mt-4 border-t border-slate-100 pt-3.5">
                <button
                  type="button"
                  onClick={() => onSelectRoute(r)}
                  className="jt-btn jt-btn-yellow w-full sm:w-auto"
                >
                  Check Buses on This Route
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
