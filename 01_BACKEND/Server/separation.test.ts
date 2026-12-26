import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const serverFile = path.resolve(projectRoot, '01_BACKEND', 'Server', 'server.ts');
const serverSource = readFileSync(serverFile, 'utf8');

function walkSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test('Express backend does not mount Vite or serve frontend build files', () => {
  assert.equal(
    /import\(['"]vite['"]\)|from ['"]vite['"]/i.test(serverSource),
    false,
    'backend server must not import Vite'
  );
  assert.equal(
    /vite\.middlewares|express\.static\(distDir\)|res\.sendFile\(path\.join\(distDir/i.test(serverSource),
    false,
    'backend server must not mount Vite middleware or frontend static files'
  );
});

test('unmatched API and non-API backend routes have JSON 404 handlers', () => {
  assert.equal(
    /app\.use\(['"]\/api['"],[\s\S]*?res\.status\(404\)\.json\(\{\s*error:\s*['"]API endpoint not found['"]\s*\}\)/.test(serverSource),
    true,
    'unknown API routes must return a JSON 404'
  );
  assert.equal(
    /app\.use\(\(_req,\s*res\)\s*=>\s*\{[\s\S]*?res\.status\(404\)\.json\(/.test(serverSource),
    true,
    'other unknown backend routes must return a JSON 404'
  );
});

test('backend startup uses loopback locally and honors platform-provided bind address', () => {
  assert.match(serverSource, /resolveBackendListenConfig\(\)/);
  assert.match(
    serverSource,
    /preferredPort:\s*listenConfig\.port,\s*dataDir,\s*host:\s*listenConfig\.host,\s*strict:\s*true/
  );
  assert.match(serverSource, /url:\s*`http:\/\/127\.0\.0\.1:\$\{activePort\}`/);
});

test('frontend and backend have zero cross-imports and Vite is excluded from runtime dependencies', () => {
  const backendFiles = walkSourceFiles(path.join(projectRoot, '01_BACKEND'));
  const frontendFiles = walkSourceFiles(path.join(projectRoot, '02_FRONTEND'));

  for (const file of backendFiles) {
    if (file.endsWith('.test.ts')) continue;
    const content = readFileSync(file, 'utf8');
    assert.equal(
      /(?:from\s+['"][^'"]*(?:02_FRONTEND|04_SHARED)|from\s+['"]vite['"]|import\s*\(\s*['"]vite['"]\s*\))/.test(content),
      false,
      `Backend file ${path.relative(projectRoot, file)} must not import frontend, shared, or Vite`
    );
  }

  for (const file of frontendFiles) {
    if (file.endsWith('.test.ts')) continue;
    const content = readFileSync(file, 'utf8');
    assert.equal(
      /(?:from\s+['"][^'"]*(?:01_BACKEND|04_SHARED)|\bMONGODB_URI\b|\bMONGODB_TEST_URI\b)/.test(content),
      false,
      `Frontend file ${path.relative(projectRoot, file)} must not import backend, shared, or MongoDB credentials`
    );
  }

  const pkg = JSON.parse(readFileSync(path.join(projectRoot, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
  };
  assert.equal('vite' in (pkg.dependencies || {}), false, 'vite must not be in runtime dependencies');
  assert.match(pkg.scripts?.['dev:frontend'] || '', /--port 5174/);
  assert.match(pkg.scripts?.['dev:backend'] || '', /01_BACKEND\/Server\/server\.ts/);
});
