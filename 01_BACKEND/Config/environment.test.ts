import assert from 'node:assert/strict';
import { test } from 'node:test';

const modulePath = './environment.ts';
const environmentModule = await import(modulePath).catch(() => null);
const validateBackendEnvironment = Reflect.get(environmentModule || {}, 'validateBackendEnvironment');
const resolveMongoUri = Reflect.get(environmentModule || {}, 'resolveMongoUri');

test('backend environment validation requires a MongoDB URI', () => {
  assert.equal(typeof validateBackendEnvironment, 'function');
  if (typeof validateBackendEnvironment !== 'function') return;

  assert.throws(() => validateBackendEnvironment({}), /MONGODB_URI/);
});

test('backend environment validation rejects non-MongoDB URIs without echoing credentials', () => {
  assert.equal(typeof validateBackendEnvironment, 'function');
  if (typeof validateBackendEnvironment !== 'function') return;

  assert.throws(
    () => validateBackendEnvironment({ MONGODB_URI: 'https://user:private-value@db.example/app' }),
    (error: unknown) =>
      error instanceof Error &&
      /mongodb/i.test(error.message) &&
      !error.message.includes('private-value')
  );
});

test('production backend environment requires a strong session secret', () => {
  assert.equal(typeof validateBackendEnvironment, 'function');
  if (typeof validateBackendEnvironment !== 'function') return;

  assert.throws(
    () =>
      validateBackendEnvironment({
        MONGODB_URI: 'mongodb+srv://user:password@cluster.example/jharkhand_tourist',
        NODE_ENV: 'production',
        AUTH_SECRET: 'too-short',
      }),
    /AUTH_SECRET/
  );
});

test('production backend environment accepts an adequately configured server', () => {
  assert.equal(typeof validateBackendEnvironment, 'function');
  if (typeof validateBackendEnvironment !== 'function') return;

  assert.doesNotThrow(() =>
    validateBackendEnvironment({
      MONGODB_URI: 'mongodb+srv://user:password@cluster.example/jharkhand_tourist',
      NODE_ENV: 'production',
      AUTH_SECRET: 'a'.repeat(32),
    })
  );
});

test('test mode never falls back to the configured production MongoDB URI', () => {
  assert.equal(typeof resolveMongoUri, 'function');
  if (typeof resolveMongoUri !== 'function') return;

  assert.throws(
    () =>
      resolveMongoUri({
        NODE_ENV: 'test',
        MONGODB_URI: 'mongodb+srv://user:password@cluster.example/production',
      }),
    /MONGODB_TEST_URI/
  );
});

test('test mode uses only a dedicated database whose name identifies it as test', () => {
  assert.equal(typeof resolveMongoUri, 'function');
  if (typeof resolveMongoUri !== 'function') return;

  const testUri = 'mongodb+srv://user:password@cluster.example/jharkhand_tourist_test';
  assert.equal(
    resolveMongoUri({
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb+srv://user:password@cluster.example/production',
      MONGODB_TEST_URI: testUri,
    }),
    testUri
  );
  assert.throws(
    () =>
      resolveMongoUri({
        NODE_ENV: 'test',
        MONGODB_TEST_URI: 'mongodb+srv://user:password@cluster.example/jharkhand_tourist',
      }),
    /test database/i
  );
});
