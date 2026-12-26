import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAllowedOrigins, isOriginAllowed } from './cors.ts';

function withCorsEnv<T>(values: { APP_URL?: string; CORS_ORIGIN?: string }, run: () => T): T {
  const previousAppUrl = process.env.APP_URL;
  const previousCorsOrigin = process.env.CORS_ORIGIN;
  if (values.APP_URL === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = values.APP_URL;
  if (values.CORS_ORIGIN === undefined) delete process.env.CORS_ORIGIN;
  else process.env.CORS_ORIGIN = values.CORS_ORIGIN;
  try {
    return run();
  } finally {
    if (previousAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousAppUrl;
    if (previousCorsOrigin === undefined) delete process.env.CORS_ORIGIN;
    else process.env.CORS_ORIGIN = previousCorsOrigin;
  }
}

test('production CORS accepts comma-separated configured frontend origins and excludes localhost', () => {
  const allowed = withCorsEnv(
    {
      APP_URL: 'https://app.example.com/',
      CORS_ORIGIN: 'https://preview.example.com, https://second.example.com/',
    },
    () => buildAllowedOrigins(true)
  );

  assert.equal(allowed.has('https://app.example.com'), true);
  assert.equal(allowed.has('https://preview.example.com'), true);
  assert.equal(allowed.has('https://second.example.com'), true);
  assert.equal([...allowed].some((origin) => origin.includes('localhost') || origin.includes('127.0.0.1')), false);
});

test('CORS ignores placeholders, wildcards, invalid protocols and URL paths', () => {
  const allowed = withCorsEnv(
    {
      APP_URL: 'MY_APP_URL',
      CORS_ORIGIN: '*, javascript:alert(1), https://valid.example.com, https://bad.example.com/path',
    },
    () => buildAllowedOrigins(true)
  );

  assert.deepEqual([...allowed], ['https://valid.example.com']);
});

test('development CORS retains local frontend origins while production does not', () => {
  const devAllowed = withCorsEnv({ APP_URL: '', CORS_ORIGIN: '' }, () => buildAllowedOrigins(false));
  const prodAllowed = withCorsEnv({ APP_URL: '', CORS_ORIGIN: '' }, () => buildAllowedOrigins(true));

  assert.equal(devAllowed.has('http://localhost:5174'), true);
  assert.equal(devAllowed.has('http://127.0.0.1:5174'), true);
  assert.equal(devAllowed.has('http://localhost:4001'), true);
  assert.equal(prodAllowed.size, 0);
});

test('origin checks normalize trailing slashes and allow active local port only in development', () => {
  const allowed = withCorsEnv(
    { APP_URL: 'https://app.example.com', CORS_ORIGIN: 'https://api.example.com' },
    () => buildAllowedOrigins(true)
  );

  assert.equal(isOriginAllowed('https://app.example.com/', allowed, true, 4001), true);
  assert.equal(isOriginAllowed('http://localhost:4001', allowed, true, 4001), false);
  assert.equal(isOriginAllowed('http://localhost:5174', allowed, false, 4001), false);
  assert.equal(isOriginAllowed('http://localhost:4001', allowed, false, 4001), true);
});
