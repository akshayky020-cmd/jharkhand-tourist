import type { Filter, UpdateFilter } from 'mongodb';
import { collections, getNextSequenceId, type OtpCodeDoc } from '../Database/mongo.ts';

interface OtpCollection {
  findOne(
    filter: Filter<OtpCodeDoc>,
    options?: { sort?: Record<string, 1 | -1> }
  ): Promise<OtpCodeDoc | null>;
  insertOne(document: OtpCodeDoc): Promise<unknown>;
  updateMany(
    filter: Filter<OtpCodeDoc>,
    update: UpdateFilter<OtpCodeDoc>
  ): Promise<{ matchedCount: number }>;
  updateOne(
    filter: Filter<OtpCodeDoc>,
    update: UpdateFilter<OtpCodeDoc>
  ): Promise<{ matchedCount: number }>;
}

export function createOtpRepository(
  getOtpCodes: () => OtpCollection,
  nextId: () => Promise<number>
) {
  return {
    latestForPhone(phone: string): Promise<OtpCodeDoc | null> {
      return getOtpCodes().findOne({ phone }, { sort: { id: -1 } });
    },

    latestPendingForPhone(phone: string): Promise<OtpCodeDoc | null> {
      return getOtpCodes().findOne({ phone, verified: 0 }, { sort: { id: -1 } });
    },

    async create(input: Pick<OtpCodeDoc, 'phone' | 'code' | 'expires_at' | 'created_at'>): Promise<OtpCodeDoc> {
      const document: OtpCodeDoc = {
        ...input,
        id: await nextId(),
        verified: 0,
        attempts: 0,
      };
      await getOtpCodes().insertOne(document);
      return document;
    },

    async invalidatePendingForPhone(phone: string): Promise<number> {
      const result = await getOtpCodes().updateMany(
        { phone, verified: 0 },
        { $set: { verified: 1 } }
      );
      return result.matchedCount;
    },

    async incrementAttempts(id: number): Promise<boolean> {
      const result = await getOtpCodes().updateOne(
        { id, verified: 0, attempts: { $lt: 5 } },
        { $inc: { attempts: 1 } }
      );
      return result.matchedCount > 0;
    },

    async markVerified(id: number): Promise<boolean> {
      const result = await getOtpCodes().updateOne(
        { id, verified: 0 },
        { $set: { verified: 1 } }
      );
      return result.matchedCount > 0;
    },
  };
}

export const otpRepository = createOtpRepository(
  () => collections.otp_codes(),
  () => getNextSequenceId('otp_codes')
);
