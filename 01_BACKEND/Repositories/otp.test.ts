import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOtpRepository } from './otp.ts';
import type { OtpCodeDoc } from '../Database/mongo.ts';

test('latest pending OTP lookup filters unverified records and sorts by numeric ID', async () => {
  let query: unknown;
  let options: unknown;
  const repository = createOtpRepository(
    () => ({
      findOne: async (filter, findOptions) => {
        query = filter;
        options = findOptions;
        return null;
      },
      insertOne: async () => ({ acknowledged: true }),
      updateMany: async () => ({ matchedCount: 0 }),
      updateOne: async () => ({ matchedCount: 0 }),
    }),
    async () => 1
  );

  await repository.latestPendingForPhone('9876543210');
  assert.deepEqual(query, { phone: '9876543210', verified: 0 });
  assert.deepEqual(options, { sort: { id: -1 } });
});

test('OTP creation initializes verification and attempt state with an allocated ID', async () => {
  const inserted: OtpCodeDoc[] = [];
  const repository = createOtpRepository(
    () => ({
      findOne: async () => null,
      insertOne: async (document) => {
        inserted.push(document);
        return { acknowledged: true };
      },
      updateMany: async () => ({ matchedCount: 0 }),
      updateOne: async () => ({ matchedCount: 0 }),
    }),
    async () => 17
  );

  const result = await repository.create({
    phone: '9876543210',
    code: '123456',
    expires_at: '2026-01-01T00:10:00.000Z',
    created_at: '2026-01-01T00:00:00.000Z',
  });
  assert.deepEqual(result, {
    id: 17,
    phone: '9876543210',
    code: '123456',
    expires_at: '2026-01-01T00:10:00.000Z',
    verified: 0,
    attempts: 0,
    created_at: '2026-01-01T00:00:00.000Z',
  });
  assert.deepEqual(inserted, [result]);
});

test('OTP verification and attempt increments only affect unverified codes', async () => {
  const operations: unknown[] = [];
  const repository = createOtpRepository(
    () => ({
      findOne: async () => null,
      insertOne: async () => ({ acknowledged: true }),
      updateMany: async () => ({ matchedCount: 0 }),
      updateOne: async (filter, update) => {
        operations.push({ filter, update });
        return { matchedCount: 1 };
      },
    }),
    async () => 1
  );

  assert.equal(await repository.incrementAttempts(17), true);
  assert.equal(await repository.markVerified(17), true);
  assert.deepEqual(operations, [
    { filter: { id: 17, verified: 0, attempts: { $lt: 5 } }, update: { $inc: { attempts: 1 } } },
    { filter: { id: 17, verified: 0 }, update: { $set: { verified: 1 } } },
  ]);
});
