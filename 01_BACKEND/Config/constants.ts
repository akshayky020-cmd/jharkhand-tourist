export const BACKEND_HOST = '127.0.0.1';
export const BACKEND_PORT = 4001;
export const FRONTEND_HOST = '127.0.0.1';
export const FRONTEND_PORT = 5174;
export const FRONTEND_ORIGIN = `http://${FRONTEND_HOST}:${FRONTEND_PORT}`;
export const MAX_SEATS_PER_BOOKING = 6;
/** Temporary seat-lock and manual-payment verification hold window (10 minutes). */
export const SEAT_LOCK_HOLD_MS = 10 * 60 * 1000;

export interface BackendListenConfig {
  host: string;
  port: number;
}

/**
 * Local development stays on loopback:4001. Managed hosts such as Render inject
 * PORT (and RENDER=true) and require the process to bind to all interfaces.
 */
export function resolveBackendListenConfig(env: NodeJS.ProcessEnv = process.env): BackendListenConfig {
  const renderFlag = String(env.RENDER ?? '').trim().toLowerCase();
  const isManagedHost =
    (renderFlag !== '' && renderFlag !== 'false' && renderFlag !== '0') ||
    Boolean(env.RENDER_SERVICE_ID || env.RENDER_EXTERNAL_URL || env.RENDER_EXTERNAL_HOSTNAME);

  const rawPort = String(env.PORT ?? '').trim();
  let port = BACKEND_PORT;
  if (rawPort) {
    const parsed = Number(rawPort);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
      throw new Error('PORT must be an integer between 1 and 65535.');
    }
    port = parsed;
  }

  const configuredHost = String(env.HOST ?? '').trim();
  const host = configuredHost || (rawPort || isManagedHost ? '0.0.0.0' : BACKEND_HOST);
  return { host, port };
}
