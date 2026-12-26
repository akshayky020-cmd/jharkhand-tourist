import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createUserRepository } from './users.ts';
import type { UserDoc } from '../Database/mongo.ts';

const userInput: Omit<UserDoc, 'id'> = {
  name: 'Rider',
  phone: '9876543210',
  email: 'rider@example.com',
  password_hash: '',
  auth_provider: 'otp',
  role: 'customer',
  preferred_lang: 'en',
  is_active: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  permissions_json: '[]',
  last_login_at: '',
};

test('user lookup normalizes email and excludes deleted accounts', async () => {
  const filters: unknown[] = [];
  const repository = createUserRepository(() => ({
    findOne: async (filter) => {
      filters.push(filter);
      return null;
    },
    insertOne: async () => ({ acknowledged: true }),
    updateOne: async () => ({ matchedCount: 0 }),
  }), async () => 1);

  assert.equal(await repository.findByIdentifier('  Rider@Example.Com  '), null);
  assert.deepEqual(filters, [
    {
      $or: [{ email: 'rider@example.com' }, { username: 'rider@example.com' }],
      auth_provider: { $ne: 'deleted' },
    },
  ]);
});

test('user lookup matches phone numbers, admin usernames, and empty identifiers', async () => {
  const filters: unknown[] = [];
  const repository = createUserRepository(() => ({
    findOne: async (filter) => {
      filters.push(filter);
      return null;
    },
    insertOne: async () => ({ acknowledged: true }),
    updateOne: async () => ({ matchedCount: 0 }),
  }), async () => 1);

  await repository.findByIdentifier('+91 98765 43210');
  assert.deepEqual(filters[0], {
    $or: [{ phone: '9876543210' }, { username: '+91 98765 43210' }],
    auth_provider: { $ne: 'deleted' },
  });

  filters.length = 0;
  assert.equal(await repository.findByIdentifier('  Admin  '), null);
  assert.deepEqual(filters[0], {
    $or: [{ username: 'admin' }],
    auth_provider: { $ne: 'deleted' },
  });

  filters.length = 0;
  assert.equal(await repository.findByIdentifier('   '), null);
  assert.deepEqual(filters, []);
});

test('user creation allocates a numeric ID and persists the complete document', async () => {
  const inserted: UserDoc[] = [];
  const repository = createUserRepository(
    () => ({
      findOne: async () => null,
      insertOne: async (doc) => {
        inserted.push(doc);
        return { acknowledged: true };
      },
      updateOne: async () => ({ matchedCount: 0 }),
    }),
    async () => 42
  );

  const created = await repository.create(userInput);
  assert.equal(created.id, 42);
  assert.deepEqual(inserted, [{ ...userInput, id: 42 }]);
});

test('user updates do not match deleted accounts or overwrite their numeric ID', async () => {
  const operations: unknown[] = [];
  const repository = createUserRepository(
    () => ({
      findOne: async () => null,
      insertOne: async () => ({ acknowledged: true }),
      updateOne: async (filter, update) => {
        operations.push({ filter, update });
        return { matchedCount: 1 };
      },
    }),
    async () => 42
  );

  assert.equal(await repository.updateById(42, { name: 'Updated Rider' }), true);
  assert.deepEqual(operations, [
    {
      filter: { id: 42, auth_provider: { $ne: 'deleted' } },
      update: { $set: { name: 'Updated Rider' } },
    },
  ]);
});
