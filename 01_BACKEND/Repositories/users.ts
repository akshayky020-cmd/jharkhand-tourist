import type { Filter, UpdateFilter } from 'mongodb';
import { collections, getNextSequenceId, type UserDoc } from '../Database/mongo.ts';

interface UserRepositoryCollection {
  findOne(filter: Filter<UserDoc>): Promise<UserDoc | null>;
  insertOne(document: UserDoc): Promise<unknown>;
  updateOne(
    filter: Filter<UserDoc>,
    update: UpdateFilter<UserDoc>
  ): Promise<{ matchedCount: number }>;
}

export function createUserRepository(
  getUsers: () => UserRepositoryCollection,
  nextId: () => Promise<number>
) {
  return {
    findById(id: number): Promise<UserDoc | null> {
      return getUsers().findOne({ id, auth_provider: { $ne: 'deleted' } });
    },

    findByIdentifier(identifier: string): Promise<UserDoc | null> {
      const cleanId = identifier.trim().toLowerCase();
      if (!cleanId) return Promise.resolve(null);
      const cleanPhone = identifier.replace(/\D/g, '').slice(-10);
      const filters: Filter<UserDoc>[] = [];
      if (cleanId.includes('@')) filters.push({ email: cleanId });
      if (cleanPhone.length === 10) filters.push({ phone: cleanPhone });
      filters.push({ username: cleanId });
      return getUsers().findOne({
        $or: filters,
        auth_provider: { $ne: 'deleted' },
      });
    },

    async create(input: Omit<UserDoc, 'id'>): Promise<UserDoc> {
      const document: UserDoc = { ...input, id: await nextId() };
      await getUsers().insertOne(document);
      return document;
    },

    async updateById(id: number, updates: Partial<Omit<UserDoc, 'id'>>): Promise<boolean> {
      const result = await getUsers().updateOne(
        { id, auth_provider: { $ne: 'deleted' } },
        { $set: updates }
      );
      return result.matchedCount > 0;
    },
  };
}

export const usersRepository = createUserRepository(
  () => collections.users(),
  () => getNextSequenceId('users')
);
