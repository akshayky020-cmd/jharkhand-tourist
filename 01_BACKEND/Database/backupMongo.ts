import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { BSON, MongoClient } from 'mongodb';
import { loadBackendEnv } from '../Config/environment.ts';
import { sanitizeMongoError } from './mongo.ts';

/**
 * Logical MongoDB Atlas backup using Extended JSON.
 *
 * Usage:
 *   npx tsx 01_BACKEND/Database/backupMongo.ts --out=<directory> [--test]
 *
 * The connection URI is never printed. The test target is derived in-memory
 * from MONGODB_URI (or MONGODB_TEST_URI when present) and must contain "test"
 * in its database name.
 */
function parseArgs(argv: string[]): { outDir: string; test: boolean } {
  let outDir = '';
  let test = false;
  for (const arg of argv) {
    if (arg === '--test') test = true;
    else if (arg.startsWith('--out=')) outDir = arg.slice('--out='.length).trim();
  }
  if (!outDir) {
    throw new Error('--out=<directory> is required. Backups contain sensitive data; write them to a restricted location.');
  }
  return { outDir: path.resolve(outDir), test };
}

function databaseNameFromUri(uri: string): string {
  const normalized = uri.replace(/^mongodb\+srv:/i, 'https:').replace(/^mongodb:/i, 'http:');
  const parsed = new URL(normalized);
  const name = decodeURIComponent(parsed.pathname.replace(/^\/+/, '').split('/')[0] || '').trim();
  // Matches the application's database resolution fallback when the URI has no path.
  return name || 'jharkhand_tourist';
}

function deriveTestUri(mainUri: string): string {
  const mainDb = databaseNameFromUri(mainUri);
  const testDb = /(^|[_-])test($|[_-])/i.test(mainDb) ? mainDb : `${mainDb}_test`;
  const scheme = /^mongodb\+srv:/i.test(mainUri) ? 'mongodb+srv://' : 'mongodb://';
  const rest = mainUri.slice(scheme.length);
  const queryIndex = rest.indexOf('?');
  const base = queryIndex >= 0 ? rest.slice(0, queryIndex) : rest;
  const query = queryIndex >= 0 ? rest.slice(queryIndex) : '';
  const authority = base.split('/')[0];
  return `${scheme}${authority}/${encodeURIComponent(testDb)}${query}`;
}

function applyDnsFallback(): void {
  const configured = String(process.env.MONGODB_DNS_SERVERS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  dns.setServers(configured.length > 0 ? configured : ['8.8.8.8', '1.1.1.1']);
}

async function connectBackupClient(uri: string): Promise<MongoClient> {
  const options = { serverSelectionTimeoutMS: 15000, connectTimeoutMS: 15000 };
  let client = new MongoClient(uri, options);
  try {
    await client.connect();
    return client;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err ?? '');
    if (/^mongodb\+srv:/i.test(uri) && /querySrv\s+(ECONNREFUSED|ETIMEOUT|EREFUSED|ESERVFAIL)/i.test(message)) {
      await client.close().catch(() => undefined);
      applyDnsFallback();
      client = new MongoClient(uri, options);
      try {
        await client.connect();
        return client;
      } catch (retryErr) {
        await client.close().catch(() => undefined);
        throw retryErr;
      }
    }
    await client.close().catch(() => undefined);
    throw err;
  }
}

function resolveTargetUri(test: boolean): string {
  loadBackendEnv();
  const mainUri = String(process.env.MONGODB_URI || '').trim();
  if (!mainUri) throw new Error('MONGODB_URI is not configured in 01_BACKEND/.env.');
  if (!test) return mainUri;
  const explicitTestUri = String(process.env.MONGODB_TEST_URI || '').trim();
  return explicitTestUri || deriveTestUri(mainUri);
}

async function main(): Promise<void> {
  const { outDir, test } = parseArgs(process.argv.slice(2));
  const uri = resolveTargetUri(test);
  const dbName = databaseNameFromUri(uri);
  if (test && !/(^|[_-])test($|[_-])/i.test(dbName)) {
    throw new Error('Refusing test backup: target database name does not contain "test".');
  }
  if (!test && /(^|[_-])test($|[_-])/i.test(dbName)) {
    throw new Error('Refusing production backup: target database appears to be a test database.');
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const targetDir = path.join(outDir, `${dbName}_${stamp}`);
  fs.mkdirSync(targetDir, { recursive: true });

  const client = await connectBackupClient(uri);
  try {
    const db = client.db(dbName);
    const collectionInfos = await db.listCollections().toArray();
    collectionInfos.sort((a, b) => a.name.localeCompare(b.name));

    const manifest: {
      format: 'ejson-canonical-ndjson';
      dbName: string;
      createdAt: string;
      collections: Array<{ name: string; count: number; indexes: number; file: string; sha256: string }>;
    } = { format: 'ejson-canonical-ndjson', dbName, createdAt: new Date().toISOString(), collections: [] };

    for (const info of collectionInfos) {
      const name = info.name;
      if (!/^[A-Za-z0-9_.-]+$/.test(name)) throw new Error(`Unsafe collection name: ${name}`);
      const docs = await db.collection(name).find({}).toArray();
      const lines = docs.map((doc) => BSON.EJSON.stringify(doc, undefined, 0, { relaxed: false }));
      const body = lines.length ? `${lines.join('\n')}\n` : '';
      const file = `${name}.jsonl`;
      fs.writeFileSync(path.join(targetDir, file), body, { encoding: 'utf8', mode: 0o600 });
      const indexes = await db.collection(name).indexes();
      fs.writeFileSync(
        path.join(targetDir, `${name}.indexes.json`),
        JSON.stringify(indexes, null, 2),
        { encoding: 'utf8', mode: 0o600 }
      );
      manifest.collections.push({
        name,
        count: docs.length,
        indexes: indexes.length,
        file,
        sha256: crypto.createHash('sha256').update(body).digest('hex'),
      });
    }

    fs.writeFileSync(path.join(targetDir, 'manifest.json'), JSON.stringify(manifest, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });

    const totalDocs = manifest.collections.reduce((sum, c) => sum + c.count, 0);
    console.log(
      JSON.stringify({
        ok: true,
        target: test ? 'test' : 'production',
        dbName,
        backupDir: targetDir,
        collections: manifest.collections.length,
        documents: totalDocs,
      })
    );
  } finally {
    await client.close().catch(() => undefined);
  }
}

void main().catch((err) => {
  console.error('Backup failed:', sanitizeMongoError(err));
  process.exitCode = 1;
});
