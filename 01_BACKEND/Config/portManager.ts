import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import type { Express } from 'express';

export const CANDIDATE_BACKEND_PORTS = [4001, 3000, 4002, 5001, 5002, 6001, 6002] as const;

export const BACKEND_LOCK_FILENAME = '.backend.lock';
export const BACKEND_RUNTIME_FILENAME = '.backend-runtime.json';

export interface BackendLockRecord {
  pid: number;
  port?: number;
  startedAt: string;
}

export interface BackendRuntimeRecord {
  pid: number;
  port: number;
  url: string;
  updatedAt: string;
}

/**
 * Returns the ordered, deduplicated list of backend ports to attempt.
 * Always prioritizes `preferredPort` when valid, followed by the configured fallback ports.
 */
export function buildPortCandidateList(preferredPort?: number): number[] {
  const ordered: number[] = [];
  if (typeof preferredPort === 'number' && Number.isInteger(preferredPort) && preferredPort > 0 && preferredPort <= 65535) {
    ordered.push(preferredPort);
  }
  for (const port of CANDIDATE_BACKEND_PORTS) {
    if (!ordered.includes(port)) {
      ordered.push(port);
    }
  }
  return ordered;
}

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
    return code === 'EPERM';
  }
}

function readJsonRecord<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

async function isPortAcceptingConnections(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (connected: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(connected);
    };
    socket.setTimeout(300);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function isHealthEndpointOurs(port: number): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: controller.signal });
      if (!res.ok) return false;
      const body = (await res.json()) as { service?: string };
      return body.service === 'jharkhand-tourist-api';
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

/**
 * Checks whether a port is already occupied either by a listening loopback socket
 * or by binding a temporary test server on 0.0.0.0.
 */
export async function isPortInUse(port: number): Promise<boolean> {
  if (await isPortAcceptingConnections(port, '127.0.0.1')) return true;
  if (await isPortAcceptingConnections(port, '::1')) return true;

  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.unref();
    probe.once('error', () => resolve(true));
    probe.once('listening', () => {
      probe.close(() => resolve(false));
    });
    probe.listen(port, '0.0.0.0');
  });
}

/**
 * Prevents starting a second Jharkhand Tourist backend instance accidentally.
 * Automatically clears stale lock files left behind by crashed processes.
 */
export async function acquireSingleBackendInstanceLock(dataDir: string): Promise<void> {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const lockPath = path.join(dataDir, BACKEND_LOCK_FILENAME);
  const runtimePath = path.join(dataDir, BACKEND_RUNTIME_FILENAME);

  const existingLock = readJsonRecord<BackendLockRecord>(lockPath);
  const existingRuntime = readJsonRecord<BackendRuntimeRecord>(runtimePath);

  if (existingLock && existingLock.pid && existingLock.pid !== process.pid && isPidAlive(existingLock.pid)) {
    const knownPort = existingLock.port || (existingRuntime?.pid === existingLock.pid ? existingRuntime.port : undefined);
    const lockAgeMs = Date.now() - Date.parse(existingLock.startedAt || '');
    const isFreshStartup = Number.isFinite(lockAgeMs) && lockAgeMs >= 0 && lockAgeMs < 30_000;
    const confirmedOurs = knownPort ? await isHealthEndpointOurs(knownPort) : false;

    if (confirmedOurs || isFreshStartup || !knownPort) {
      const urlHint = knownPort ? ` at http://localhost:${knownPort}` : '';
      throw new Error(
        `Another Jharkhand Tourist backend instance is already running (PID ${existingLock.pid}${urlHint}). Stop the existing process before starting another instance.`
      );
    }
  }

  if (fs.existsSync(lockPath)) {
    fs.rmSync(lockPath, { force: true });
  }

  const record: BackendLockRecord = {
    pid: process.pid,
    startedAt: new Date().toISOString(),
  };

  try {
    fs.writeFileSync(lockPath, JSON.stringify(record, null, 2), { flag: 'wx', mode: 0o600 });
  } catch (err) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
    if (code === 'EEXIST') {
      throw new Error('Another Jharkhand Tourist backend instance is starting concurrently. Aborting duplicate startup.');
    }
    throw err;
  }
}

export function writeBackendRuntimeState(dataDir: string, port: number, host = 'localhost'): BackendRuntimeRecord {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const lockPath = path.join(dataDir, BACKEND_LOCK_FILENAME);
  const runtimePath = path.join(dataDir, BACKEND_RUNTIME_FILENAME);

  const existingLock = readJsonRecord<BackendLockRecord>(lockPath);
  const nextLock: BackendLockRecord = {
    pid: process.pid,
    port,
    startedAt: existingLock?.pid === process.pid ? existingLock.startedAt : new Date().toISOString(),
  };
  fs.writeFileSync(lockPath, JSON.stringify(nextLock, null, 2), { mode: 0o600 });

  const runtime: BackendRuntimeRecord = {
    pid: process.pid,
    port,
    url: `http://${host}:${port}`,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(runtimePath, JSON.stringify(runtime, null, 2), { mode: 0o600 });
  return runtime;
}

export function releaseBackendRuntimeFiles(dataDir: string): void {
  const lockPath = path.join(dataDir, BACKEND_LOCK_FILENAME);
  const runtimePath = path.join(dataDir, BACKEND_RUNTIME_FILENAME);

  const lock = readJsonRecord<BackendLockRecord>(lockPath);
  if (!lock || lock.pid === process.pid) {
    fs.rmSync(lockPath, { force: true });
  }
  const runtime = readJsonRecord<BackendRuntimeRecord>(runtimePath);
  if (!runtime || runtime.pid === process.pid) {
    fs.rmSync(runtimePath, { force: true });
  }
}

function tryBindExpressOnPort(app: Express, port: number, host = '0.0.0.0'): Promise<http.Server> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    const onError = (err: NodeJS.ErrnoException) => {
      server.removeListener('listening', onListening);
      server.close();
      reject(err);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve(server);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

export interface ListenResult {
  server: http.Server;
  port: number;
  url: string;
  skippedOccupiedPorts: number[];
}

/**
 * Attempts to bind the Express application on the preferred port (default 4001)
 * and automatically falls back through the configured alternative ports without
 * killing external processes.
 */
export async function listenWithPortFallback(
  app: Express,
  options: { preferredPort?: number; dataDir: string; host?: string; strict?: boolean }
): Promise<ListenResult> {
  const candidates = options.strict && options.preferredPort
    ? [options.preferredPort]
    : buildPortCandidateList(options.preferredPort);
  const skippedOccupiedPorts: number[] = [];

  for (const port of candidates) {
    const busy = await isPortInUse(port);
    if (busy) {
      if (options.strict) {
        throw new Error(`Strict port ${port} is already in use. Stop its owner or free the port before starting the backend.`);
      }
      skippedOccupiedPorts.push(port);
      console.warn(`Port conflict detected: port ${port} is already occupied by another process. Trying next available port...`);
      continue;
    }

    try {
      const server = await tryBindExpressOnPort(app, port, options.host);
      const runtime = writeBackendRuntimeState(options.dataDir, port, options.host);
      return {
        server,
        port,
        url: runtime.url,
        skippedOccupiedPorts,
      };
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
      if (code === 'EADDRINUSE' || code === 'EACCES') {
        if (options.strict) {
          throw new Error(`Strict port ${port} could not be bound (${code}). Stop its owner or free the port before starting the backend.`);
        }
        skippedOccupiedPorts.push(port);
        console.warn(`Port ${port} could not be bound (${code}). Trying next available port...`);
        continue;
      }
      throw err;
    }
  }

  throw new Error(
    `All configured backend ports (${candidates.join(', ')}) are occupied or unavailable. Free one of these ports or configure a free PORT in 01_BACKEND/.env.`
  );
}
