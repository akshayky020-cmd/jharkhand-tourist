import { BACKEND_PORT, FRONTEND_PORT } from './constants.ts';

export function buildAllowedOrigins(isProd: boolean): Set<string> {
  const envAppUrl = (process.env.APP_URL || '').trim();
  const normalizedEnvAppUrl = envAppUrl && envAppUrl !== 'MY_APP_URL' ? envAppUrl : '';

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
      normalizedEnvAppUrl,
      process.env.CORS_ORIGIN || '',
    ]
      .map((o) => o.trim().replace(/\/+$/, ''))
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
  if (allowedOrigins.has(origin)) return true;
  if (!isProd) {
    return (
      origin === `http://localhost:${activePort}` ||
      origin === `http://127.0.0.1:${activePort}`
    );
  }
  return false;
}
