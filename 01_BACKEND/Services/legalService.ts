import type express from 'express';
import type { AuthedRequest } from '../Authentication/auth.ts';
import { collections, getNextSequenceId, type LegalDocumentDoc } from '../Database/mongo.ts';
import { SEED_LEGAL_POLICIES, type SeedLegalPolicy } from '../Database/legalPoliciesSeed.ts';
import type { LegalDocSlug, LegalDocumentItem, LegalDocumentVersionItem } from '../Types/domain.ts';

export function mapLegalDocument(doc: LegalDocumentDoc): LegalDocumentItem {
  return {
    slug: doc.slug as LegalDocSlug,
    title: doc.title,
    category: doc.category as LegalDocumentItem['category'],
    summary: doc.summary,
    content: doc.content,
    effectiveDate: doc.effective_date,
    lastUpdated: doc.last_updated,
    versionNumber: doc.version_number,
    status: doc.status as LegalDocumentItem['status'],
    seoTitle: doc.seo_title,
    seoDescription: doc.seo_description,
    updatedByName: doc.updated_by_name,
    updatedByRole: doc.updated_by_role,
    updatedAt: doc.updated_at,
  };
}

function mapSeedPolicy(seed: SeedLegalPolicy): LegalDocumentItem {
  return {
    ...seed,
    versionNumber: 1,
    status: 'published',
    updatedByName: 'System seed',
    updatedByRole: 'system',
    updatedAt: `${seed.lastUpdated}T00:00:00.000Z`,
  };
}

/**
 * Fill only policies that are absent from the database. Existing database
 * documents (including Admin CMS edits) always take precedence and are never
 * overwritten by seed defaults.
 */
export function mergeSeedLegalDocuments(dbDocs: LegalDocumentItem[]): LegalDocumentItem[] {
  const existingSlugs = new Set(dbDocs.map((doc) => doc.slug));
  const merged = [...dbDocs];
  for (const seed of SEED_LEGAL_POLICIES) {
    if (!existingSlugs.has(seed.slug)) {
      merged.push(mapSeedPolicy(seed));
    }
  }
  return merged.sort((a, b) => a.slug.localeCompare(b.slug));
}

function seedFallbackBySlug(slug: string): LegalDocumentItem | null {
  const seed = SEED_LEGAL_POLICIES.find((item) => item.slug === slug);
  return seed ? mapSeedPolicy(seed) : null;
}

export async function getLegalDocuments(options: { includeAll: boolean }): Promise<LegalDocumentItem[]> {
  const allDocs = await collections.legal_documents().find({}).sort({ slug: 1 }).toArray();
  const dbItems = allDocs.map(mapLegalDocument);
  const merged = mergeSeedLegalDocuments(dbItems);
  if (options.includeAll) {
    return merged;
  }
  const publishedSlugs = new Set(
    allDocs.filter((doc) => doc.status === 'published').map((doc) => doc.slug)
  );
  return merged.filter((doc) => doc.status === 'published' && (publishedSlugs.has(doc.slug) || !allDocs.some((row) => row.slug === doc.slug)));
}

export async function getLegalDocumentBySlug(
  slug: string,
  options: { includeAll: boolean }
): Promise<LegalDocumentItem | null> {
  const doc = await collections.legal_documents().findOne({ slug });
  if (doc) {
    const mapped = mapLegalDocument(doc);
    if (!options.includeAll && mapped.status !== 'published') return null;
    return mapped;
  }
  const fallback = seedFallbackBySlug(slug);
  if (!fallback) return null;
  if (!options.includeAll && fallback.status !== 'published') return null;
  return fallback;
}

export async function getLegalDocumentMetaBySlug(slug: string): Promise<LegalDocumentItem | null> {
  const doc = await collections.legal_documents().findOne({ slug });
  return doc ? mapLegalDocument(doc) : seedFallbackBySlug(slug);
}

export async function getLegalDocumentVersions(slug: string): Promise<LegalDocumentVersionItem[]> {
  const versions = await collections.legal_document_versions().find({ slug }).sort({ version_number: -1 }).toArray();
  return versions.map((doc) => ({
    id: doc.id,
    slug: doc.slug as LegalDocSlug,
    versionNumber: doc.version_number,
    title: doc.title,
    summary: doc.summary,
    content: doc.content,
    effectiveDate: doc.effective_date,
    status: doc.status as LegalDocumentVersionItem['status'],
    seoTitle: doc.seo_title,
    seoDescription: doc.seo_description,
    changeNote: doc.change_note,
    editedByName: doc.edited_by_name,
    editedByRole: doc.edited_by_role,
    createdAt: doc.created_at,
  }));
}

export async function getPublishedPolicyVersionsMap(): Promise<Record<string, number>> {
  const docs = await getLegalDocuments({ includeAll: false });
  return Object.fromEntries(docs.map((doc) => [doc.slug, doc.versionNumber]));
}

export async function recordPolicyAcceptance(input: {
  userId?: number | null;
  bookingId?: number | null;
  passengerPhone: string;
  context: string;
  acceptedPolicies: string[];
  policyVersions: Record<string, number>;
  ipAddress: string;
  userAgent: string;
}): Promise<void> {
  await collections.policy_acceptances().insertOne({
    id: await getNextSequenceId('policy_acceptances'),
    user_id: input.userId ?? null,
    booking_id: input.bookingId ?? null,
    passenger_phone: input.passengerPhone,
    context: input.context,
    accepted_policies_json: JSON.stringify(input.acceptedPolicies),
    policy_versions_json: JSON.stringify(input.policyVersions),
    ip_address: input.ipAddress,
    user_agent: input.userAgent,
    accepted_at: new Date().toISOString(),
  });
}

export async function getPolicyAcceptances(limit: number): Promise<Array<Record<string, unknown>>> {
  const docs = await collections.policy_acceptances().find({}).sort({ id: -1 }).limit(limit).toArray();
  return docs.map((doc) => ({
    id: doc.id,
    userId: doc.user_id,
    bookingId: doc.booking_id,
    passengerPhone: doc.passenger_phone,
    context: doc.context,
    acceptedPolicies: JSON.parse(doc.accepted_policies_json || '[]') as string[],
    policyVersions: JSON.parse(doc.policy_versions_json || '{}') as Record<string, number>,
    acceptedAt: doc.accepted_at,
  }));
}

export async function updateLegalDocument(
  slug: string,
  patch: Record<string, unknown>,
  editor: { name: string; role: string }
): Promise<LegalDocumentItem | null> {
  let current = await collections.legal_documents().findOne({ slug });
  if (!current) {
    const seed = SEED_LEGAL_POLICIES.find((item) => item.slug === slug);
    if (!seed) return null;
    const nowIso = new Date().toISOString();
    await collections.legal_documents().insertOne({
      slug: seed.slug,
      title: seed.title,
      category: seed.category,
      summary: seed.summary,
      content: seed.content,
      effective_date: seed.effectiveDate,
      last_updated: seed.lastUpdated,
      version_number: 1,
      status: 'published',
      seo_title: seed.seoTitle,
      seo_description: seed.seoDescription,
      updated_by_name: 'System seed',
      updated_by_role: 'system',
      updated_at: nowIso,
    });
    current = await collections.legal_documents().findOne({ slug });
    if (!current) return null;
  }
  const version = current.version_number + 1;
  const now = new Date().toISOString();
  const mapped: Record<string, unknown> = {
    title: patch.title ?? current.title,
    category: patch.category ?? current.category,
    summary: patch.summary ?? current.summary,
    content: patch.content ?? current.content,
    effective_date: patch.effectiveDate ?? current.effective_date,
    status: patch.status ?? current.status,
    seo_title: patch.seoTitle ?? current.seo_title,
    seo_description: patch.seoDescription ?? current.seo_description,
    version_number: version,
    last_updated: now.slice(0, 10),
    updated_by_name: editor.name,
    updated_by_role: editor.role,
    updated_at: now,
  };
  await collections.legal_document_versions().insertOne({
    id: await getNextSequenceId('legal_document_versions'),
    slug,
    version_number: version,
    title: String(mapped.title),
    summary: String(mapped.summary),
    content: String(mapped.content),
    effective_date: String(mapped.effective_date),
    status: String(mapped.status),
    seo_title: String(mapped.seo_title),
    seo_description: String(mapped.seo_description),
    change_note: String(patch.changeNote || ''),
    edited_by_name: editor.name,
    edited_by_role: editor.role,
    created_at: now,
  });
  await collections.legal_documents().updateOne({ slug }, { $set: mapped });
  const updated = await collections.legal_documents().findOne({ slug });
  return updated ? mapLegalDocument(updated) : null;
}

export async function restoreLegalDocumentVersion(
  slug: string,
  versionId: number,
  editor: { name: string; role: string }
): Promise<LegalDocumentItem | null> {
  const version = await collections.legal_document_versions().findOne({ slug, id: versionId });
  if (!version) return null;
  return updateLegalDocument(slug, {
    title: version.title,
    summary: version.summary,
    content: version.content,
    effectiveDate: version.effective_date,
    status: version.status,
    seoTitle: version.seo_title,
    seoDescription: version.seo_description,
    changeNote: `Restored version ${version.version_number}`,
  }, editor);
}

export function hasLegalCmsAccess(req: AuthedRequest, res: express.Response): boolean {
  const perms = req.authUser?.permissions || [];
  if (
    req.authUser?.role === 'super_admin' ||
    req.authUser?.role === 'admin' ||
    perms.includes('all') ||
    perms.includes('cms')
  ) {
    return true;
  }
  res.status(403).json({ error: 'Legal CMS permission required.' });
  return false;
}
