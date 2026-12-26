import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword, isLegacyPasswordHash, verifyPassword } from './auth.ts';

test('new passwords are bcrypt hashed and verified', async () => {
  const password = 'StrongTest123';
  const hash = hashPassword(password);

  assert.match(hash, /^\$2[aby]\$\d\d\$/);
  assert.equal(isLegacyPasswordHash(hash), false);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword('WrongTest123', hash), false);
});

test('existing scrypt hashes remain verifiable for migration on login', async () => {
  const password = 'StrongTest123';
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;

  assert.equal(isLegacyPasswordHash(hash), true);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword('WrongTest123', hash), false);
});

test('authentication source has no SQL persistence or SQLite fallback', () => {
  const authFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'auth.ts');
  const source = readFileSync(authFile, 'utf8');

  assert.doesNotMatch(source, /node:sqlite|Database\/db\.ts|\bdb\.(prepare|exec)\b/i);
  assert.match(source, /collections\.users\(\)|collections\.user_sessions\(\)|collections\.security_events\(\)/);
});
