import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('backend without MongoDB fails before listening or creating a SQLite file', () => {
  const workingDirectory = mkdtempSync(path.join(os.tmpdir(), 'jharkhand-mongo-startup-'));
  const tsxCli = path.join(projectRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const serverFile = path.join(projectRoot, '01_BACKEND', 'Server', 'server.ts');

  try {
    const result = spawnSync(process.execPath, [tsxCli, serverFile], {
      cwd: workingDirectory,
      encoding: 'utf8',
      timeout: 8000,
      env: {
        ...process.env,
        MONGODB_URI: '',
        MONGODB_TEST_URI: '',
        NODE_ENV: 'test',
        PORT: '0',
      },
    });

    test('active server source contains no SQLite runtime or SQLite health fallback', () => {
      const serverFile = path.join(projectRoot, '01_BACKEND', 'Server', 'server.ts');
      const dbFile = path.join(projectRoot, '01_BACKEND', 'Database', 'db.ts');
      const source = readFileSync(serverFile, 'utf8');
      const dbSource = readFileSync(dbFile, 'utf8');

      assert.doesNotMatch(source, /node:sqlite/i);
      assert.doesNotMatch(dbSource, /node:sqlite/i);
      assert.doesNotMatch(source, /\bsqliteBackup\b/i);
      assert.doesNotMatch(source, /\bsyncMongoUsersWithSqlite\b/i);
      assert.match(source, /pingMongo\(/);
      assert.match(source, /database:\s*['"]mongodb['"]/);
    });

    test('active backend server contains no SQL query execution or SQLite database path', () => {
      const serverFile = path.join(projectRoot, '01_BACKEND', 'Server', 'server.ts');
      const source = readFileSync(serverFile, 'utf8');

      assert.doesNotMatch(source, /\bdb\.(?:prepare|exec)\s*\(/i);
      assert.doesNotMatch(source, /SELECT\s+\*?\s*FROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM/i);
    });
    const output = `${result.stdout || ''}\n${result.stderr || ''}`;
    const timedOut = Boolean(result.error && 'code' in result.error && result.error.code === 'ETIMEDOUT');

    assert.deepEqual(
      {
        timedOut,
        listened: /server listening on/i.test(output),
        sqliteCreated: existsSync(path.join(workingDirectory, 'data', 'jharkhand_tourist.db')),
      },
      { timedOut: false, listened: false, sqliteCreated: false },
      'missing MongoDB configuration must stop startup without SQLite fallback'
    );
    assert.notEqual(result.status, 0, 'startup without MongoDB must fail');
  } finally {
    rmSync(workingDirectory, { recursive: true, force: true });
  }
});
