import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const backendPort = 4001;
const frontendPort = 5174;
const backendBaseUrl = `http://127.0.0.1:${backendPort}`;
const backendHealthUrl = `${backendBaseUrl}/api/health`;
const frontendUrl = `http://127.0.0.1:${frontendPort}/`;
const tsxCli = path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const viteCli = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');

let backendChild = null;
let frontendChild = null;
let backendReused = false;
let stopping = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function killChild(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  try {
    if (isWindows) {
      const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
      killer.on('error', () => {
        try { child.kill(); } catch {}
      });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    try { child.kill(); } catch {}
  }
}

function shutdown(exitCode = 0) {
  if (stopping) return;
  stopping = true;

  killChild(frontendChild);
  frontendChild = null;

  if (!backendReused) {
    killChild(backendChild);
    backendChild = null;
  }

  const exitTimer = setTimeout(() => process.exit(exitCode), isWindows ? 1200 : 500);
  exitTimer.unref?.();
}

async function probeBackend() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch(backendHealthUrl, { signal: controller.signal });
    let body = null;
    try { body = await res.json(); } catch {}
    const ours = Boolean(body && body.service === 'jharkhand-tourist-api');
    const ready = Boolean(res.ok && ours && body?.ok === true && body?.ready === true);
    return { ours, ready, status: res.status, body };
  } catch {
    return { ours: false, ready: false, status: 0, body: null };
  } finally {
    clearTimeout(timer);
  }
}

async function startBackend() {
  console.log('[dev] Checking backend on port 4001...');
  const existing = await probeBackend();
  if (existing.ours) {
    if (!existing.ready) {
      throw new Error(
        'A Jharkhand Tourist backend is already running on port 4001 but is not ready. ' +
        'Stop the stale backend process and run "npm run dev" again.'
      );
    }
    backendReused = true;
    console.log('[dev] Reusing the already-running backend on port 4001.');
    return;
  }

  console.log('[dev] Starting backend API...');
  backendChild = spawn(process.execPath, [tsxCli, path.join(rootDir, '01_BACKEND', 'Server', 'server.ts')], {
    cwd: rootDir,
    stdio: 'inherit',
    env: process.env,
  });

  backendChild.once('exit', (code, signal) => {
    const exitedChild = backendChild;
    if (backendChild === exitedChild) backendChild = null;
    if (!stopping) {
      console.error(`[dev] Backend exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'none'}).`);
      shutdown(code && code !== 0 ? code : 1);
    }
  });

  const startedAt = Date.now();
  while (Date.now() - startedAt < 60_000) {
    if (stopping) return;
    if (!backendChild) {
      throw new Error('Backend exited before becoming ready. Check the backend output above.');
    }
    const health = await probeBackend();
    if (health.ready) {
      const dbName = health.body?.dbName ? ` (database: ${health.body.dbName})` : '';
      console.log(`[dev] Backend ready at ${backendBaseUrl}; MongoDB Atlas connected${dbName}.`);
      return;
    }
    await sleep(700);
  }

  throw new Error('Backend did not become ready within 60 seconds. Check MongoDB Atlas connectivity and backend logs.');
}

async function startFrontend() {
  console.log('[dev] Starting frontend (customer site + admin panel)...');
  frontendChild = spawn(process.execPath, [viteCli, '--host', '127.0.0.1', '--port', String(frontendPort), '--strictPort'], {
    cwd: rootDir,
    stdio: 'inherit',
    env: process.env,
  });

  frontendChild.once('exit', (code, signal) => {
    const exitedChild = frontendChild;
    if (frontendChild === exitedChild) frontendChild = null;
    if (!stopping) {
      console.error(`[dev] Frontend exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'none'}).`);
      shutdown(code && code !== 0 ? code : 1);
    }
  });

  const startedAt = Date.now();
  while (Date.now() - startedAt < 30_000) {
    if (stopping) return;
    if (!frontendChild) {
      throw new Error('Frontend exited before becoming ready. The port 5174 may already be in use.');
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      try {
        const res = await fetch(frontendUrl, { signal: controller.signal });
        if (res.ok) {
          console.log('[dev] Frontend ready.');
          return;
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Vite is still starting.
    }
    await sleep(400);
  }

  throw new Error('Frontend did not become ready within 30 seconds.');
}

process.once('SIGINT', () => shutdown(0));
process.once('SIGTERM', () => shutdown(0));

async function main() {
  await startBackend();
  await startFrontend();

  console.log('');
  console.log('Jharkhand Tourist local development is ready');
  console.log(`  Customer Frontend : ${frontendUrl}`);
  console.log(`  Admin Panel       : ${frontendUrl}admin`);
  console.log(`  Backend API       : ${backendBaseUrl}`);
  console.log(`  Backend Health    : ${backendHealthUrl}`);
  console.log('');
  console.log('Admin Panel is a route inside the frontend app (only two local services are required).');
  console.log('Press Ctrl+C to stop the frontend and backend.');
}

main().catch((error) => {
  console.error(`[dev] Startup failed: ${error instanceof Error ? error.message : String(error)}`);
  shutdown(1);
});
