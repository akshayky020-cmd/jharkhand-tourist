export const BACKEND_HOST = '127.0.0.1';
export const BACKEND_PORT = 4001;
export const FRONTEND_HOST = '127.0.0.1';
export const FRONTEND_PORT = 5174;
export const FRONTEND_ORIGIN = `http://${FRONTEND_HOST}:${FRONTEND_PORT}`;
export const MAX_SEATS_PER_BOOKING = 6;
/** Temporary seat-lock and manual-payment verification hold window (10 minutes). */
export const SEAT_LOCK_HOLD_MS = 10 * 60 * 1000;
