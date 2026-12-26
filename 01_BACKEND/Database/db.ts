import fs from 'node:fs';
import path from 'node:path';
import { collections } from './mongo.ts';
import type { SeatSpec } from '../Types/domain.ts';

export const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

export const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

/**
 * Builds the canonical seat layout consumed by SeatMap and fare calculation.
 * Sleeper coaches use lower/upper decks; seaters use a single lower deck.
 */
export function buildSeatLayout(
  busType: string,
  totalSeats: number,
  seatConfig: '2+1' | '2+2' = '2+1'
): SeatSpec[] {
  const seats = Math.max(1, Math.floor(Number(totalSeats) || 0));
  const normalizedType = String(busType || '').toLowerCase();
  const isSleeper = normalizedType.includes('volvo') || normalizedType.includes('sleeper');
  const columns = seatConfig === '2+2' ? 4 : 3;
  const layout: SeatSpec[] = [];

  if (isSleeper) {
    const seatsPerDeck = Math.ceil(seats / 2);
    const rows = Math.ceil(seatsPerDeck / columns);
    let remaining = seats;
    for (const deck of ['lower', 'upper'] as const) {
      let deckSeat = 0;
      for (let row = 1; row <= rows && remaining > 0; row += 1) {
        for (let col = 1; col <= columns && remaining > 0; col += 1) {
          deckSeat += 1;
          remaining -= 1;
          layout.push({
            number: `${deck === 'lower' ? 'L' : 'U'}${deckSeat}`,
            deck,
            row,
            col,
            kind: 'sleeper',
            berthStyle: seatConfig === '2+2' || col > 1 ? 'double' : 'single',
            fareDelta: 0,
          });
        }
      }
    }
    return layout;
  }

  const rows = Math.ceil(seats / columns);
  let seatNumber = 0;
  for (let row = 1; row <= rows; row += 1) {
    for (let col = 1; col <= columns && seatNumber < seats; col += 1) {
      seatNumber += 1;
      layout.push({
        number: String(seatNumber),
        deck: 'lower',
        row,
        col,
        kind: 'seater',
        berthStyle: 'seater',
        fareDelta: 0,
      });
    }
  }
  return layout;
}

export async function getSettings<T>(key: string, fallback: T): Promise<T> {
  const setting = await collections.settings().findOne({ key });
  if (!setting) return fallback;
  try {
    return JSON.parse(setting.value_json) as T;
  } catch {
    return fallback;
  }
}

export async function saveSettings<T>(key: string, value: T): Promise<void> {
  await collections.settings().updateOne(
    { key },
    {
      $set: {
        key,
        value_json: JSON.stringify(value),
        updated_at: new Date().toISOString(),
      },
    },
    { upsert: true }
  );
}

export async function cleanExpiredLocks(): Promise<void> {
  await collections.seat_locks().deleteMany({ expires_at: { $lte: new Date().toISOString() } });
}
