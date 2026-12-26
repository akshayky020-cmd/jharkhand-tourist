import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import * as mongo from './mongo.ts';

test('transaction capability requires a replica set or mongos and logical sessions', () => {
  const supportsMongoTransactions = Reflect.get(mongo, 'supportsMongoTransactions');
  assert.equal(typeof supportsMongoTransactions, 'function');

  assert.equal(
    supportsMongoTransactions({ setName: 'rs0', logicalSessionTimeoutMinutes: 30 }),
    true
  );
  assert.equal(
    supportsMongoTransactions({ msg: 'isdbgrid', logicalSessionTimeoutMinutes: 30 }),
    true
  );
  assert.equal(
    supportsMongoTransactions({ logicalSessionTimeoutMinutes: 30 }),
    false
  );
  assert.equal(supportsMongoTransactions({ setName: 'rs0' }), false);
});

test('duplicate-key detection recognizes Mongo conflicts without classifying unrelated errors', () => {
  const isMongoDuplicateKeyError = Reflect.get(mongo, 'isMongoDuplicateKeyError');
  assert.equal(typeof isMongoDuplicateKeyError, 'function');

  assert.equal(isMongoDuplicateKeyError({ code: 11000 }), true);
  assert.equal(isMongoDuplicateKeyError(new Error('ordinary failure')), false);
  assert.equal(isMongoDuplicateKeyError({ code: 'SQLITE_CONSTRAINT_UNIQUE' }), false);
});

test('active bookings have a unique Mongo index for each trip and seat', () => {
  const indexSpecs = Reflect.get(mongo, 'MONGO_INDEX_SPECS') as Array<{
    collection: string;
    key: Record<string, unknown>;
    options: {
      name?: string;
      unique?: boolean;
      partialFilterExpression?: Record<string, unknown>;
    };
  }>;
  const spec = indexSpecs.find((entry) => entry.options.name === 'uq_bookings_trip_seat_active');

  assert.deepEqual(
    spec && {
      collection: spec.collection,
      key: spec.key,
      unique: spec.options.unique,
      partialFilterExpression: spec.options.partialFilterExpression,
    },
    {
      collection: 'bookings',
      key: { trip_id: 1, seat_numbers: 1 },
      unique: true,
      partialFilterExpression: { booking_status: { $in: ['pending', 'payment_pending', 'confirmed'] } },
    }
  );
});

test('query helpers contain no SQL database dependency', () => {
  const queriesFile = path.join(process.cwd(), '01_BACKEND', 'Database', 'queries.ts');
  const source = fs.readFileSync(queriesFile, 'utf8');
  assert.doesNotMatch(source, /Database\/db\.ts|node:sqlite|\bdb\.(prepare|exec)\b/i);
  assert.match(source, /collections\./);
});
