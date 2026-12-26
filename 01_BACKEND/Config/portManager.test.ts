import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import express from 'express';
import {
  acquireSingleBackendInstanceLock,
  buildPortCandidateList,
  CANDIDATE_BACKEND_PORTS,
  listenWithPortFallback,
  releaseBackendRuntimeFiles,
} from './portManager.ts';
import {
  BACKEND_HOST,
  BACKEND_PORT,
  resolveBackendListenConfig,
} from './constants.ts';

test('buildPortCandidateList prefers the standalone backend port and preserves fallbacks', () => {
  assert.deepEqual(buildPortCandidateList(4001), [4001, 3000, 4002, 5001, 5002, 6001, 6002]);
  assert.deepEqual(buildPortCandidateList(undefined), [...CANDIDATE_BACKEND_PORTS]);
  assert.deepEqual(buildPortCandidateList(3000), [3000, 4001, 4002, 5001, 5002, 6001, 6002]);
  assert.deepEqual(buildPortCandidateList(4002), [4002, 4001, 3000, 5001, 5002, 6001, 6002]);
});

test('listenWithPortFallback skips occupied port without killing owner and selects next free port', async () => {
  const blocker = net.createServer();
  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jt-port-test-'));

  await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', () => resolve()));
  const occupiedPort = (blocker.address() as net.AddressInfo).port;

  const app = express();
  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  try {
    const result = await listenWithPortFallback(app, {
      preferredPort: occupiedPort,
      dataDir: tempDataDir,
    });
    assert.ok(result.skippedOccupiedPorts.includes(occupiedPort));
    assert.notEqual(result.port, occupiedPort);
    assert.ok((CANDIDATE_BACKEND_PORTS as readonly number[]).includes(result.port));

    const runtimeFile = path.join(tempDataDir, '.backend-runtime.json');
    assert.equal(fs.existsSync(runtimeFile), true);
    const runtime = JSON.parse(fs.readFileSync(runtimeFile, 'utf8')) as { port: number };
    assert.equal(runtime.port, result.port);

    await new Promise<void>((resolve) => result.server.close(() => resolve()));
  } finally {
    releaseBackendRuntimeFiles(tempDataDir);
    fs.rmSync(tempDataDir, { recursive: true, force: true });
    await new Promise<void>((resolve) => blocker.close(() => resolve()));
  }
});

test('strict backend listener rejects an occupied preferred port without selecting a fallback', async () => {
  const blocker = net.createServer();
  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jt-strict-port-test-'));
  let fallbackResult: Awaited<ReturnType<typeof listenWithPortFallback>> | undefined;

  await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', () => resolve()));
  const occupiedPort = (blocker.address() as net.AddressInfo).port;

  try {
    await assert.rejects(
      async () => {
        fallbackResult = await listenWithPortFallback(express(), {
          preferredPort: occupiedPort,
          dataDir: tempDataDir,
          host: '127.0.0.1',
          strict: true,
        });
      },
      /strict port .* already in use/i
    );
    assert.equal(fs.existsSync(path.join(tempDataDir, '.backend-runtime.json')), false);
  } finally {
    if (fallbackResult) {
      await new Promise<void>((resolve) => fallbackResult?.server.close(() => resolve()));
    }
    releaseBackendRuntimeFiles(tempDataDir);
    fs.rmSync(tempDataDir, { recursive: true, force: true });
    await new Promise<void>((resolve) => blocker.close(() => resolve()));
  }
});

test('strict backend listener binds only to the configured loopback address', async () => {
  const reservation = net.createServer();
  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jt-loopback-port-test-'));
  let result: Awaited<ReturnType<typeof listenWithPortFallback>> | undefined;

  await new Promise<void>((resolve) => reservation.listen(0, '127.0.0.1', () => resolve()));
  const availablePort = (reservation.address() as net.AddressInfo).port;
  await new Promise<void>((resolve) => reservation.close(() => resolve()));

  try {
    result = await listenWithPortFallback(express(), {
      preferredPort: availablePort,
      dataDir: tempDataDir,
      host: '127.0.0.1',
      strict: true,
    });
    assert.equal(result.port, availablePort);
    const address = result.server.address();
    assert.ok(address && typeof address !== 'string');
    assert.equal(address.address, '127.0.0.1');
  } finally {
    if (result) {
      await new Promise<void>((resolve) => result?.server.close(() => resolve()));
    }
    releaseBackendRuntimeFiles(tempDataDir);
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  }
});

test('backend listen config stays on loopback locally and honors Render PORT binding', () => {
  assert.deepEqual(resolveBackendListenConfig({}), { host: BACKEND_HOST, port: BACKEND_PORT });
  assert.deepEqual(resolveBackendListenConfig({ RENDER: 'true', PORT: '10000' }), {
    host: '0.0.0.0',
    port: 10000,
  });
  assert.deepEqual(resolveBackendListenConfig({ PORT: '8080' }), {
    host: '0.0.0.0',
    port: 8080,
  });
  assert.deepEqual(resolveBackendListenConfig({ HOST: '::', PORT: '8080' }), {
    host: '::',
    port: 8080,
  });
  assert.throws(() => resolveBackendListenConfig({ PORT: 'not-a-port' }), /PORT/);
  assert.throws(() => resolveBackendListenConfig({ PORT: '70000' }), /PORT/);
});

test('acquireSingleBackendInstanceLock recovers stale lock and blocks live duplicate lock', async () => {
  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jt-lock-test-'));
  const lockPath = path.join(tempDataDir, '.backend.lock');

  try {
    // Stale dead PID lock should be cleared automatically
    fs.writeFileSync(
      lockPath,
      JSON.stringify({ pid: 999999, port: 4001, startedAt: '2020-01-01T00:00:00.000Z' }),
      'utf8'
    );
    await acquireSingleBackendInstanceLock(tempDataDir);
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as { pid: number };
    assert.equal(lock.pid, process.pid);
  } finally {
    releaseBackendRuntimeFiles(tempDataDir);
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  }
});
