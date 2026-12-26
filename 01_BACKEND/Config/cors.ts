import { BACKEND_PORT, FRONTEND_PORT } from './constants.ts';

function normalizeConfiguredOrigin(raw: string | undefined): string {
  const value = (raw || '').trim();
  if (!value || value === 'MY_APP_URL' || value === '*') return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    if (parsed.username || parsed.password) return '';
    if (parsed.pathname !== '/' && parsed.pathname !== '') return '';
    if (parsed.search || parsed.hash) return '';
    return parsed.origin.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function parseConfiguredOrigins(raw: string | undefined): string[] {
  return String(raw || '')
    .split(/[\s,]+/)
    .map((entry) => normalizeConfiguredOrigin(entry))
    .filter(Boolean);
}

export function buildAllowedOrigins(isProd: boolean): Set<string> {
  return new Set(
    [
      ...(isProd
        ? []
        : [
            `http://localhost:${BACKEND_PORT}`,
            `http://127.0.0.1:${BACKEND_PORT}`,
            `http://localhost:${FRONTEND_PORT}`,
            `http://127.0.0.1:${FRONTEND_PORT}`,
            'http://localhost:4173',
            'http://127.0.0.1:4173',
          ]),
      ...parseConfiguredOrigins(process.env.APP_URL),
      ...parseConfiguredOrigins(process.env.CORS_ORIGIN),
    ]
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );
}

export function isOriginAllowed(
  origin: string,
  allowedOrigins: Set<string>,
  isProd: boolean,
  activePort: number
): boolean {
  if (!origin) return false;
  const normalizedOrigin = normalizeConfiguredOrigin(origin);
  if (!normalizedOrigin) return false;
  if (allowedOrigins.has(normalizedOrigin)) return true;
  if (!isProd) {
    return (
      normalizedOrigin === `http://localhost:${activePort}` ||
      normalizedOrigin === `http://127.0.0.1:${activePort}`
    );
  }
  return false;
}
