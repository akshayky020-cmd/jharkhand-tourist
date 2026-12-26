import React, { useState } from 'react';
import { ArrowDown, Lock, X } from 'lucide-react';
import { useApp } from '../Context/AppContext.tsx';
import type { SeatSpec } from '../Services/types.ts';

interface SeatMapProps {
  seatLayout: SeatSpec[];
  bookedSeats: string[];
  lockedSeats: string[];
  selectedSeats: string[];
  onToggleSeat: (seatNumber: string) => void;
  disabled?: boolean;
  baseFare?: number;
  bookedSeatGenders?: Record<string, 'Male' | 'Female' | 'Other'>;
}

const SteeringWheelHeaderIcon: React.FC<{ className?: string }> = ({ className = 'h-5 w-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="2.2" />
    <path d="M12 14.2V21" />
    <path d="M3.6 9.6 9.9 11.4" />
    <path d="M20.4 9.6 14.1 11.4" />
  </svg>
);

const BedHeaderIcon: React.FC<{ className?: string }> = ({ className = 'h-5 w-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M3 7v11" />
    <path d="M21 11v7" />
    <path d="M3 14h18" />
    <path d="M3 11h7a2 2 0 0 1 2 2v1H3v-3Z" />
    <circle cx="6.5" cy="8.8" r="1.4" fill="currentColor" stroke="none" />
    <path d="M12 11h6.5a2.5 2.5 0 0 1 2.5 2.5V14H12v-3Z" />
  </svg>
);

const PassengerSilhouetteIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <circle cx="12" cy="6.2" r="3.1" />
    <path d="M7.2 17.8c0-3 2.15-5.2 4.8-5.2s4.8 2.2 4.8 5.2v1.6a1.1 1.1 0 0 1-1.1 1.1H8.3a1.1 1.1 0 0 1-1.1-1.1v-1.6Z" />
  </svg>
);

const SeaterChairGraphic: React.FC<{
  state: 'available' | 'selected';
  className?: string;
}> = ({ state, className = 'h-[40px] w-[42px]' }) => {
  const strokeColor = state === 'selected' ? '#0a5bd3' : '#15803d';
  const fillColor = state === 'selected' ? '#eef5ff' : '#ffffff';

  return (
    <svg viewBox="0 0 44 42" fill="none" className={className} aria-hidden="true">
      {/* Main pushback backrest + U-shaped armrests matching reference icon */}
      <path
        d="M8.5 9.5C8.5 6.462 10.962 4 14 4h16c3.038 0 5.5 2.462 5.5 5.5v16.5c0 4.418-3.582 8-8 8H16.5c-4.418 0-8-3.582-8-8V9.5Z"
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth="2.4"
      />
      {/* Left & right inner armrest cutouts */}
      <path
        d="M5.5 17.5C5.5 16.119 6.619 15 8 15h1.5v13.5c0 2.485 2.015 4.5 4.5 4.5h16c2.485 0 4.5-2.015 4.5-4.5V15H36c1.381 0 2.5 1.119 2.5 2.5v10.2c0 5.136-4.164 9.3-9.3 9.3H14.8c-5.136 0-9.3-4.164-9.3-9.3V17.5Z"
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      {/* Passenger silhouette inside selected blue chair */}
      {state === 'selected' && (
        <g fill="#0a5bd3">
          <circle cx="22" cy="14.2" r="3" />
          <path d="M17.2 24.4c0-2.6 2.15-4.4 4.8-4.4s4.8 1.8 4.8 4.4v1.7c0 .55-.45 1-1 1h-7.6c-.55 0-1-.45-1-1v-1.7Z" />
        </g>
      )}
    </svg>
  );
};

export const SeatMap: React.FC<SeatMapProps> = ({
  seatLayout,
  bookedSeats,
  lockedSeats,
  selectedSeats,
  onToggleSeat,
  disabled = false,
  baseFare,
  bookedSeatGenders = {},
}) => {
  const { t } = useApp();
  const [mobileDeckFilter, setMobileDeckFilter] = useState<'all' | 'lower' | 'upper'>('all');
  const bookedSet = new Set(bookedSeats);
  const lockedSet = new Set(lockedSeats);
  const selectedSet = new Set(selectedSeats);

  const lowerDeck = seatLayout.filter((s) => s.deck === 'lower');
  const upperDeck = seatLayout.filter((s) => s.deck === 'upper');

  const countAvailable = (seats: SeatSpec[]) =>
    seats.filter((s) => !bookedSet.has(s.number) && !lockedSet.has(s.number)).length;

  const getSeatPrice = (seat: SeatSpec) =>
    baseFare !== undefined ? Math.max(0, baseFare + Number(seat.fareDelta || 0)) : null;

  const lowerDeckLabel = t('lowerDeck', 'Lower deck');
  const upperDeckLabel = t('upperDeck', 'Upper deck');
  const displayLowerTitle = lowerDeckLabel === 'Lower Deck' ? 'Lower deck' : lowerDeckLabel;
  const displayUpperTitle = upperDeckLabel === 'Upper Deck' ? 'Upper deck' : upperDeckLabel;

  const renderSeatTile = (
    seat: SeatSpec,
    maxDeckRow: number,
    kindOverride?: 'sleeper' | 'seater'
  ) => {
    const isBooked = bookedSet.has(seat.number);
    const isLocked = lockedSet.has(seat.number);
    const isSelected = selectedSet.has(seat.number);
    const isUnavailable = isBooked || isLocked;
    const bookedGender = isBooked ? bookedSeatGenders[seat.number] : undefined;
    const seatPrice = getSeatPrice(seat);
    const effectiveKind = kindOverride ?? seat.kind;
    const isSleeper = effectiveKind === 'sleeper';

    const inferredBerthStyle =
      !isSleeper
        ? 'seater'
        : seat.berthStyle && seat.berthStyle !== 'seater'
        ? seat.berthStyle
        : seat.col === 1 && seat.row === maxDeckRow && maxDeckRow >= 4
        ? 'long'
        : seat.col === 1
        ? 'single'
        : 'double';
    const isLongBerth = isSleeper && inferredBerthStyle === 'long';

    const berthTypeLabel = !isSleeper
      ? 'Seater'
      : isLongBerth
      ? 'Long Berth'
      : inferredBerthStyle === 'single'
      ? 'Single Berth'
      : 'Double Berth';

    const statusTitle = isBooked
      ? bookedGender === 'Female' || bookedGender === 'Male'
        ? `Seat ${seat.number} (${berthTypeLabel}) - Sold (${bookedGender})`
        : `Seat ${seat.number} (${berthTypeLabel}) - Sold`
      : isLocked
      ? `Seat ${seat.number} (${berthTypeLabel}) - Blocked`
      : `Seat ${seat.number} (${berthTypeLabel}) - ${isSelected ? 'Selected' : 'Available'}${
          seatPrice !== null ? ` (₹${seatPrice.toLocaleString('en-IN')})` : ''
        }`;

    if (isSleeper) {
      let sleeperFrame =
        'border-[1.5px] border-[#96b8d8] bg-[#f4f9fd] text-slate-700 hover:border-[#0a5bd3] hover:bg-[#edf5ff]';
      if (isBooked) {
        sleeperFrame = 'border border-[#c3daf7] bg-[#dce9fb] text-[#5c8dd4] cursor-not-allowed';
      } else if (isLocked) {
        sleeperFrame = 'border border-amber-300 bg-amber-50 text-amber-700 cursor-not-allowed';
      } else if (isSelected) {
        sleeperFrame = 'border-2 border-[#0a5bd3] bg-[#eaf2ff] text-[#0a5bd3] shadow-xs';
      }

      return (
        <div key={seat.number} className="flex flex-col items-center gap-1">
          <button
            type="button"
            disabled={disabled || isUnavailable}
            onClick={() => onToggleSeat(seat.number)}
            title={statusTitle}
            aria-label={statusTitle}
            aria-pressed={isSelected}
            className={`relative flex w-full max-w-[54px] sm:max-w-[58px] flex-col items-center justify-between rounded-[7px] px-1.5 py-1.5 transition-all active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a5bd3] ${
              isLongBerth ? 'h-[90px] sm:h-[98px]' : 'h-[78px] sm:h-[86px]'
            } ${sleeperFrame}`}
          >
            {/* Top seat / berth number */}
            <span
              className={`text-[9px] font-semibold leading-none tabular-nums ${
                isBooked
                  ? 'text-[#6e9ad6]'
                  : isLocked
                  ? 'text-amber-700'
                  : isSelected
                  ? 'text-[#0a5bd3]'
                  : 'text-slate-400'
              }`}
            >
              {seat.number}
            </span>

            {/* Center visual indicator */}
            <div className="flex flex-1 items-center justify-center">
              {isBooked ? (
                <X className="h-4 w-4 stroke-[2.25] text-[#5c8dd4]" aria-hidden="true" />
              ) : isLocked ? (
                <Lock className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
              ) : isSelected ? (
                <PassengerSilhouetteIcon className="h-5 w-5 text-[#0a5bd3]" />
              ) : null}
            </div>

            {/* Bottom sleeper pillow bar */}
            <span
              aria-hidden="true"
              className={`h-2 w-[78%] rounded-full ${
                isBooked
                  ? 'bg-[#c4dbf8]'
                  : isLocked
                  ? 'bg-amber-200'
                  : isSelected
                  ? 'bg-[#98c1fb]'
                  : 'bg-[#b5e4c2]'
              }`}
            />
          </button>

          <span
            className={`max-w-full truncate text-[11px] sm:text-xs leading-none tabular-nums ${
              isBooked
                ? 'font-medium text-slate-600'
                : isLocked
                ? 'font-medium text-amber-700'
                : isSelected
                ? 'font-extrabold text-[#0a5bd3]'
                : 'font-bold text-slate-700'
            }`}
          >
            {isBooked
              ? 'Sold'
              : isLocked
              ? 'Blocked'
              : seatPrice !== null
              ? `₹${seatPrice.toLocaleString('en-IN')}`
              : 'Avail'}
          </span>
        </div>
      );
    }

    // Normal Passenger Seat (contoured sitting chair outline + seat number + status/price)
    return (
      <div key={seat.number} className="flex flex-col items-center gap-0.5">
        <span
          className={`text-[10px] font-bold leading-none tabular-nums ${
            isBooked
              ? 'text-[#5c8dd4]'
              : isLocked
              ? 'text-amber-700'
              : isSelected
              ? 'text-[#0a5bd3]'
              : 'text-slate-500'
          }`}
        >
          {seat.number}
        </span>

        <button
          type="button"
          disabled={disabled || isUnavailable}
          onClick={() => onToggleSeat(seat.number)}
          title={statusTitle}
          aria-label={statusTitle}
          aria-pressed={isSelected}
          className={`group relative flex min-h-[44px] w-full max-w-[50px] items-center justify-center rounded-lg transition-transform active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a5bd3] ${
            isUnavailable ? 'cursor-not-allowed' : 'cursor-pointer hover:scale-[1.03]'
          }`}
        >
          {isBooked ? (
            <span className="flex h-[38px] w-[40px] sm:h-[40px] sm:w-[42px] items-center justify-center rounded-lg border border-[#c7daf7] bg-[#dce9fb]">
              <X className="h-4 w-4 stroke-[2.25] text-[#6494d8]" aria-hidden="true" />
            </span>
          ) : isLocked ? (
            <span className="flex h-[38px] w-[40px] sm:h-[40px] sm:w-[42px] items-center justify-center rounded-lg border border-amber-300 bg-amber-50">
              <Lock className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
            </span>
          ) : (
            <SeaterChairGraphic
              state={isSelected ? 'selected' : 'available'}
              className="h-[38px] w-[40px] sm:h-[40px] sm:w-[42px]"
            />
          )}
        </button>

        <span
          className={`max-w-full truncate text-[11px] sm:text-xs leading-none tabular-nums ${
            isBooked
              ? 'font-medium text-slate-600'
              : isLocked
              ? 'font-medium text-amber-700'
              : isSelected
              ? 'font-extrabold text-[#0a5bd3]'
              : 'font-bold text-slate-700'
          }`}
        >
          {isBooked
            ? 'Sold'
            : isLocked
            ? 'Blocked'
            : seatPrice !== null
            ? `₹${seatPrice.toLocaleString('en-IN')}`
            : 'Avail'}
        </span>
      </div>
    );
  };

  const renderDeck = (
    title: string,
    seats: SeatSpec[],
    isLowerDeck: boolean,
    extraClass = ''
  ) => {
    if (seats.length === 0) return null;
    const maxRow = Math.max(...seats.map((s) => s.row), 1);
    const availCount = countAvailable(seats);

    // Lower Deck on dual-deck buses always uses mixed layout:
    // Left side (col 1) = vertical Sleeper Berths, Central Aisle, Right side (col 2+) = 2-column Normal Passenger Seats.
    // Upper Deck remains completely untouched.
    const useMixedLowerDeck =
      isLowerDeck &&
      (upperDeck.length > 0 ||
        (seats.some((s) => s.col === 1 && s.kind === 'sleeper') &&
          seats.some((s) => s.col >= 2 && s.kind === 'seater')));

    const scrollHeightClass =
      upperDeck.length === 0
        ? 'h-[360px] sm:h-[410px]'
        : mobileDeckFilter !== 'all'
        ? 'h-[360px] min-[520px]:h-[390px] lg:h-[430px]'
        : 'h-[300px] min-[520px]:h-[390px] lg:h-[430px]';

    return (
      <section
        aria-label={title}
        className={`jt-deck-section flex min-w-0 flex-col overflow-hidden ${extraClass}`}
      >
        {/* Sticky Blue Deck Header */}
        <div className="jt-deck-head shrink-0">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {isLowerDeck ? (
              <SteeringWheelHeaderIcon className="h-5 w-5 shrink-0 text-white" />
            ) : (
              <BedHeaderIcon className="h-5 w-5 shrink-0 text-white" />
            )}
            <h4
              className={`truncate text-[15px] font-bold tracking-tight text-white ${
                isLowerDeck ? 'flex-1 text-center pr-5' : ''
              }`}
            >
              {title}
            </h4>
          </div>

          {!isLowerDeck && (
            <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-[#0a5bd3] tabular-nums">
              {availCount} {availCount === 1 ? 'Seat' : 'Seats'}
            </span>
          )}
        </div>

        {/* Independent Scrollable Seat Grid */}
        <div className={`deck-scrollbar overflow-y-auto overscroll-contain bg-white px-2.5 py-3 sm:px-3.5 ${scrollHeightClass}`}>
          {useMixedLowerDeck ? (
            <div className="mx-auto grid w-full max-w-[276px] grid-cols-[minmax(0,1fr)_18px_minmax(0,2.1fr)] items-start gap-x-1">
              {/* Left side: Vertical Sleeper Berths */}
              <div className="flex flex-col gap-3">
                {seats
                  .filter((s) => s.col === 1)
                  .sort((a, b) => a.row - b.row)
                  .map((seat) => renderSeatTile(seat, maxRow, 'sleeper'))}
              </div>
              {/* Central aisle */}
              <div aria-hidden="true" className="h-full" />
              {/* Right side: 2-column Normal Passenger Seats */}
              <div className="grid grid-cols-2 gap-x-2 gap-y-2.5">
                {seats
                  .filter((s) => s.col >= 2)
                  .sort((a, b) => (a.row !== b.row ? a.row - b.row : a.col - b.col))
                  .map((seat) => renderSeatTile(seat, maxRow, 'seater'))}
              </div>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-[280px] space-y-2.5">
              {Array.from({ length: maxRow }, (_, idx) => idx + 1).map((rowNum) => {
                const rowSeats = seats.filter((s) => s.row === rowNum);
                const rowHasSleeper = rowSeats.some((s) => s.kind === 'sleeper');

                if (rowHasSleeper) {
                  const c1 = rowSeats.find((s) => s.col === 1);
                  const c2 = rowSeats.find((s) => s.col === 2);
                  const c3 = rowSeats.find((s) => s.col === 3);
                  const c4 = rowSeats.find((s) => s.col === 4);

                  if (c4 || rowSeats.some((s) => s.col >= 4)) {
                    return (
                      <div
                        key={rowNum}
                        className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_14px_minmax(0,1fr)_minmax(0,1fr)] items-start gap-x-1"
                      >
                        {c1 ? renderSeatTile(c1, maxRow) : <div />}
                        {c2 ? renderSeatTile(c2, maxRow) : <div />}
                        <div aria-hidden="true" className="h-full" />
                        {c3 ? renderSeatTile(c3, maxRow) : <div />}
                        {c4 ? renderSeatTile(c4, maxRow) : <div />}
                      </div>
                    );
                  }

                  // 1 + Aisle + 2 Sleeper Layout (matching Upper Deck and Sleeper Lower Deck)
                  return (
                    <div
                      key={rowNum}
                      className="grid grid-cols-[minmax(0,1fr)_22px_minmax(0,1fr)_minmax(0,1fr)] items-start gap-x-1.5"
                    >
                      {c1 ? renderSeatTile(c1, maxRow) : <div />}
                      <div aria-hidden="true" className="h-full" />
                      {c2 ? renderSeatTile(c2, maxRow) : <div />}
                      {c3 ? renderSeatTile(c3, maxRow) : <div />}
                    </div>
                  );
                }

                // Seater layout: support 2+1 or 2+2 cleanly
                const maxColInDeck = Math.max(...seats.map((s) => s.col), 3);
                if (maxColInDeck <= 3) {
                  const c1 = rowSeats.find((s) => s.col === 1);
                  const c2 = rowSeats.find((s) => s.col === 2);
                  const c3 = rowSeats.find((s) => s.col === 3);
                  return (
                    <div
                      key={rowNum}
                      className="grid grid-cols-[minmax(0,1fr)_22px_minmax(0,1fr)_minmax(0,1fr)] items-start gap-x-1.5"
                    >
                      {c1 ? renderSeatTile(c1, maxRow) : <div />}
                      <div aria-hidden="true" className="h-full" />
                      {c2 ? renderSeatTile(c2, maxRow) : <div />}
                      {c3 ? renderSeatTile(c3, maxRow) : <div />}
                    </div>
                  );
                }

                const cols = [1, 2, 3, 4];
                return (
                  <div
                    key={rowNum}
                    className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_16px_minmax(0,1fr)_minmax(0,1fr)] items-start gap-x-1"
                  >
                    {cols.map((colNum, cIdx) => {
                      const seat = rowSeats.find((s) => s.col === colNum);
                      return (
                        <React.Fragment key={`${rowNum}-${colNum}`}>
                          {cIdx === 2 && <div aria-hidden="true" className="h-full" />}
                          {seat ? renderSeatTile(seat, maxRow) : <div />}
                        </React.Fragment>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pinned Emergency Exit Footer */}
        <div className="jt-deck-exit shrink-0">
          <ArrowDown className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
          <span className="text-[11px] sm:text-xs font-extrabold tracking-tight">
            Emergency Exit
          </span>
          <ArrowDown className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-2.5 sm:space-y-3">
      {/* Compact Legend Matching Reference States */}
      <div className="jt-seat-legend text-xs text-slate-700">
        <div className="flex items-center gap-1.5">
          <span className="inline-flex h-5 w-3.5 shrink-0 flex-col items-center justify-end rounded border-[1.5px] border-[#96b8d8] bg-[#f4f9fd] pb-0.5">
            <span className="h-1 w-2 rounded-full bg-[#b5e4c2]" />
          </span>
          <span className="font-medium">{t('seatAvailable', 'Available')}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-flex h-5 w-3.5 shrink-0 items-center justify-center rounded border-2 border-[#0a5bd3] bg-[#eaf2ff] text-[#0a5bd3]">
            <PassengerSilhouetteIcon className="h-3 w-3" />
          </span>
          <span className="font-medium">{t('seatSelected', 'Selected')}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-flex h-5 w-3.5 shrink-0 items-center justify-center rounded border border-[#c3daf7] bg-[#dce9fb] text-[#5c8dd4]">
            <X className="h-2.5 w-2.5 stroke-[2.5]" />
          </span>
          <span className="font-medium">{t('seatBooked', 'Sold')}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-flex h-5 w-3.5 shrink-0 items-center justify-center rounded border border-amber-300 bg-amber-50 text-amber-700">
            <Lock className="h-2.5 w-2.5" />
          </span>
          <span className="font-medium">{t('seatLocked', 'Blocked')}</span>
        </div>
      </div>

      {/* Mobile Deck Filter (<520px) — ensures comfortable tap size & zero cut-off seats on narrow phones */}
      {upperDeck.length > 0 && (
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 min-[520px]:hidden">
          <button
            type="button"
            onClick={() => setMobileDeckFilter('all')}
            className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
              mobileDeckFilter === 'all' ? 'bg-white text-[#0a5bd3] shadow-xs' : 'text-slate-600'
            }`}
          >
            Both Decks
          </button>
          <button
            type="button"
            onClick={() => setMobileDeckFilter('lower')}
            className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
              mobileDeckFilter === 'lower' ? 'bg-white text-[#0a5bd3] shadow-xs' : 'text-slate-600'
            }`}
          >
            Lower ({countAvailable(lowerDeck)})
          </button>
          <button
            type="button"
            onClick={() => setMobileDeckFilter('upper')}
            className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
              mobileDeckFilter === 'upper' ? 'bg-white text-[#0a5bd3] shadow-xs' : 'text-slate-600'
            }`}
          >
            Upper ({countAvailable(upperDeck)})
          </button>
        </div>
      )}

      {/* Side-by-side Lower Deck (Left) & Upper Deck (Right) */}
      <div
        dir="ltr"
        className={`grid gap-3 sm:gap-4 ${
          upperDeck.length > 0
            ? 'grid-cols-1 min-[520px]:grid-cols-2'
            : 'mx-auto w-full max-w-[340px] grid-cols-1'
        }`}
      >
        {renderDeck(
          displayLowerTitle,
          lowerDeck,
          true,
          upperDeck.length > 0 && mobileDeckFilter === 'upper' ? 'hidden min-[520px]:flex' : ''
        )}
        {renderDeck(
          displayUpperTitle,
          upperDeck,
          false,
          upperDeck.length > 0 && mobileDeckFilter === 'lower' ? 'hidden min-[520px]:flex' : ''
        )}
      </div>
    </div>
  );
};
