import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Headphones,
  Mail,
  MessageCircle,
  Phone,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../Context/AppContext.tsx';
import { apiFetch } from '../Services/api.ts';
import type { LegalDocCategory, LegalDocSlug, LegalDocumentItem, SiteSettings } from '../Services/types.ts';

export const LEGAL_PAGE_SLUGS: LegalDocSlug[] = [
  'terms',
  'privacy',
  'cancellation',
  'refund',
  'payment',
  'booking',
  'rescheduling',
  'cookies',
  'disclaimer',
  'passenger-policy',
  'driver-responsibilities',
  'data-retention',
  'child-travel',
  'boarding-dropping',
  'luggage',
  'no-show',
  'women-safety',
  'bus-operator',
  'coupon-offers',
  'customer-support',
  'grievance-redressal',
  'about',
  'contact',
  'faq',
];

export const CATEGORY_LABELS: Record<LegalDocCategory, string> = {
  legal: 'Legal & Website Policy',
  travel: 'Bus Travel Policy',
  customer: 'Customer & Offers Policy',
  info: 'Platform Information',
};

const RELATED_POLICY_MAP: Partial<Record<LegalDocSlug, LegalDocSlug[]>> = {
  terms: ['privacy', 'cancellation', 'refund', 'grievance-redressal'],
  privacy: ['cookies', 'terms', 'grievance-redressal', 'data-retention', 'customer-support'],
  cancellation: ['refund', 'rescheduling', 'no-show', 'coupon-offers'],
  refund: ['cancellation', 'payment', 'grievance-redressal', 'customer-support'],
  payment: ['refund', 'booking', 'coupon-offers', 'terms'],
  booking: ['boarding-dropping', 'passenger-policy', 'women-safety', 'cancellation'],
  rescheduling: ['cancellation', 'refund', 'booking', 'customer-support'],
  cookies: ['privacy', 'terms', 'disclaimer'],
  disclaimer: ['terms', 'bus-operator', 'no-show', 'grievance-redressal'],
  'passenger-policy': ['boarding-dropping', 'child-travel', 'luggage', 'women-safety'],
  'driver-responsibilities': ['bus-operator', 'passenger-policy', 'women-safety', 'grievance-redressal'],
  'data-retention': ['privacy', 'cookies', 'terms', 'grievance-redressal'],
  'child-travel': ['passenger-policy', 'women-safety', 'booking'],
  'boarding-dropping': ['no-show', 'passenger-policy', 'luggage', 'contact'],
  luggage: ['passenger-policy', 'boarding-dropping', 'customer-support'],
  'no-show': ['boarding-dropping', 'cancellation', 'refund'],
  'women-safety': ['passenger-policy', 'grievance-redressal', 'customer-support'],
  'bus-operator': ['disclaimer', 'women-safety', 'refund'],
  'coupon-offers': ['payment', 'cancellation', 'refund', 'terms'],
  'customer-support': ['contact', 'grievance-redressal', 'refund', 'faq'],
  'grievance-redressal': ['customer-support', 'privacy', 'refund', 'contact'],
  about: ['contact', 'faq', 'terms', 'women-safety'],
  contact: ['customer-support', 'grievance-redressal', 'about', 'faq'],
  faq: ['booking', 'payment', 'cancellation', 'refund'],
};

export function interpolatePolicyText(raw: string, settings: SiteSettings): string {
  const map: Record<string, string> = {
    companyName: settings.companyName || 'Jharkhand Tourist',
    legalEntityName: settings.legalEntityName || 'Pending Owner Confirmation',
    cinOrRegNo: settings.cinOrRegNo || 'Pending Owner Confirmation',
    gstin: settings.gstin || 'Pending Owner Confirmation',
    officeAddress: settings.officeAddress || 'Pending Owner Confirmation',
    supportPhone: settings.supportPhone || 'Pending Owner Confirmation',
    whatsappNumber: settings.whatsappNumber || '919876543210',
    supportEmail: settings.supportEmail || 'Pending Owner Confirmation',
    supportHours: settings.supportHours || '06:00 AM – 11:30 PM IST (Pending Owner Confirmation)',
    jurisdictionCity: settings.jurisdictionCity || 'Ranchi, Jharkhand (Pending Owner Confirmation)',
    grievanceOfficerName: settings.grievanceOfficerName || 'Pending Owner Confirmation',
    grievanceOfficerDesignation:
      settings.grievanceOfficerDesignation || 'Designated Grievance Officer (Pending Owner Confirmation)',
    grievanceOfficerEmail:
      settings.grievanceOfficerEmail || 'grievance@jharkhandtourist.in (Pending Owner Confirmation)',
    grievanceOfficerPhone:
      settings.grievanceOfficerPhone || settings.supportPhone || 'Pending Owner Confirmation',
    grievanceOfficerHours:
      settings.grievanceOfficerHours || 'Mon–Sat, 10:00 AM – 06:00 PM IST (Pending Owner Confirmation)',
  };

  return raw.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => map[key] ?? 'Pending Owner Confirmation');
}

function renderInlineFormatted(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[12px] border border-slate-200"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return (
        <em key={idx} className="italic text-slate-600">
          {tok.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{tok}</React.Fragment>;
  });
}

interface ParsedSection {
  id: string;
  heading: string;
  blocks: Array<
    | { type: 'paragraph'; text: string }
    | { type: 'ul'; items: string[] }
    | { type: 'ol'; items: string[] }
  >;
}

export function parsePolicySections(content: string): ParsedSection[] {
  const lines = content.split(/\r?\n/);
  const sections: ParsedSection[] = [];
  let current: ParsedSection = { id: 'overview', heading: 'Overview', blocks: [] };
  let ulBuffer: string[] = [];
  let olBuffer: string[] = [];

  const flushLists = () => {
    if (ulBuffer.length > 0) {
      current.blocks.push({ type: 'ul', items: ulBuffer });
      ulBuffer = [];
    }
    if (olBuffer.length > 0) {
      current.blocks.push({ type: 'ol', items: olBuffer });
      olBuffer = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushLists();
      continue;
    }
    if (line.startsWith('## ')) {
      flushLists();
      if (current.blocks.length > 0 || sections.length > 0) {
        sections.push(current);
      }
      const heading = line.slice(3).trim();
      const id = heading
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || `sec-${sections.length + 1}`;
      current = { id, heading, blocks: [] };
      continue;
    }
    if (line.startsWith('- ') || line.startsWith('• ')) {
      if (olBuffer.length > 0) {
        current.blocks.push({ type: 'ol', items: olBuffer });
        olBuffer = [];
      }
      ulBuffer.push(line.slice(2).trim());
      continue;
    }
    const olMatch = /^\d+\.\s+(.+)$/.exec(line);
    if (olMatch) {
      if (ulBuffer.length > 0) {
        current.blocks.push({ type: 'ul', items: ulBuffer });
        ulBuffer = [];
      }
      olBuffer.push(olMatch[1].trim());
      continue;
    }
    flushLists();
    current.blocks.push({ type: 'paragraph', text: line });
  }
  flushLists();
  if (current.blocks.length > 0 || sections.length === 0) {
    sections.push(current);
  }
  return sections.filter((s) => s.blocks.length > 0 || s.heading !== 'Overview');
}

export const PolicyRichContent: React.FC<{ content: string }> = ({ content }) => {
  const sections = useMemo(() => parsePolicySections(content), [content]);
  return (
    <div className="space-y-4 sm:space-y-5">
      {sections.map((sec) => (
        <section key={sec.id} id={sec.id} className="scroll-mt-24">
          {sec.heading !== 'Overview' && (
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-2 pb-1.5 border-b border-slate-100">
              {sec.heading}
            </h2>
          )}
          <div className="space-y-2.5 text-sm sm:text-[15px] leading-relaxed text-slate-700">
            {sec.blocks.map((block, bIdx) => {
              if (block.type === 'paragraph') {
                return <p key={bIdx}>{renderInlineFormatted(block.text)}</p>;
              }
              if (block.type === 'ul') {
                return (
                  <ul key={bIdx} className="space-y-1.5 pl-4 sm:pl-5 list-disc marker:text-blue-600">
                    {block.items.map((item, iIdx) => (
                      <li key={iIdx}>{renderInlineFormatted(item)}</li>
                    ))}
                  </ul>
                );
              }
              return (
                <ol key={bIdx} className="space-y-1.5 pl-4 sm:pl-5 list-decimal marker:font-semibold marker:text-blue-700">
                  {block.items.map((item, iIdx) => (
                    <li key={iIdx}>{renderInlineFormatted(item)}</li>
                  ))}
                </ol>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
};

interface LegalPageViewProps {
  slug: LegalDocSlug;
  onNavigate: (slug: LegalDocSlug) => void;
  onBackHome: () => void;
  onOpenSupport: () => void;
}

export const LegalPageView: React.FC<LegalPageViewProps> = ({
  slug,
  onNavigate,
  onBackHome,
  onOpenSupport,
}) => {
  const { legalDocs, settings, websiteCms } = useApp();
  const cachedDoc = useMemo(() => legalDocs.find((d) => d.slug === slug) || null, [legalDocs, slug]);

  const [fetchedDoc, setFetchedDoc] = useState<LegalDocumentItem | null>(cachedDoc);
  const [unpublishedMeta, setUnpublishedMeta] = useState<{ title: string; category: LegalDocCategory } | null>(null);
  const [loading, setLoading] = useState(!cachedDoc);
  const [tocOpenMobile, setTocOpenMobile] = useState(false);

  useEffect(() => {
    let active = true;
    setUnpublishedMeta(null);
    if (cachedDoc) {
      setFetchedDoc(cachedDoc);
      setLoading(false);
    } else {
      setLoading(true);
    }
    apiFetch<{ unpublished?: boolean; meta?: { title: string; category: LegalDocCategory }; doc?: LegalDocumentItem }>(
      `/api/legal/${slug}`
    )
      .then((res) => {
        if (!active) return;
        if (res.unpublished && res.meta) {
          setUnpublishedMeta(res.meta);
          setFetchedDoc(null);
        } else if (res.doc) {
          setFetchedDoc(res.doc);
          setUnpublishedMeta(null);
        }
      })
      .catch(() => {
        if (!active) return;
        if (cachedDoc) setFetchedDoc(cachedDoc);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, cachedDoc]);

  const resolvedContent = useMemo(
    () => (fetchedDoc ? interpolatePolicyText(fetchedDoc.content, settings) : ''),
    [fetchedDoc, settings]
  );

  const sections = useMemo(() => parsePolicySections(resolvedContent), [resolvedContent]);
  const hasOwnerPending = useMemo(() => {
    if (!fetchedDoc) return false;
    const combined = `${fetchedDoc.effectiveDate} ${resolvedContent}`;
    return combined.includes('Pending Owner Confirmation') || combined.includes('Owner Confirmation Required');
  }, [fetchedDoc, resolvedContent]);

  const relatedDocs = useMemo(() => {
    const slugs = RELATED_POLICY_MAP[slug] || ['terms', 'privacy', 'cancellation', 'grievance-redressal'];
    return slugs
      .map((s) => legalDocs.find((d) => d.slug === s))
      .filter((d): d is LegalDocumentItem => Boolean(d));
  }, [slug, legalDocs]);

  if (loading && !fetchedDoc) {
    return (
      <section className="jt-container max-w-5xl py-10">
        <div className="jt-card animate-pulse space-y-4 p-8">
          <div className="h-6 w-40 bg-slate-200 rounded" />
          <div className="h-9 w-2/3 bg-slate-200 rounded" />
          <div className="h-4 w-full bg-slate-100 rounded" />
          <div className="h-4 w-5/6 bg-slate-100 rounded" />
        </div>
      </section>
    );
  }

  if (unpublishedMeta || !fetchedDoc) {
    return (
      <section className="jt-container max-w-3xl py-10">
        <div className="jt-card space-y-4 p-6 text-center sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700">
            <Scale className="h-6 w-6" />
          </div>
          <h1 className="font-display text-xl font-extrabold text-[#041D42] sm:text-2xl">
            {unpublishedMeta?.title || 'Document Temporarily Unavailable'}
          </h1>
          <p className="text-sm text-slate-600 max-w-lg mx-auto">
            This policy or information page is currently under compliance revision by {settings.companyName}. Please
            contact our Support Desk if you need immediate clarification before booking.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onBackHome}
              className="jt-btn jt-btn-yellow"
            >
              Back to Bus Search
            </button>
            <button
              type="button"
              onClick={onOpenSupport}
              className="jt-btn jt-btn-outline"
            >
              Contact Support
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="jt-container jt-legal-page max-w-6xl space-y-4 py-5 sm:py-7">
      {/* Top Breadcrumb & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-sm font-bold text-[#0756C9] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Bus Search
        </button>
        <div className="text-xs text-slate-500 flex items-center gap-2">
          <FileText className="w-3.5 h-3.5" />
          <span>{CATEGORY_LABELS[fetchedDoc.category]}</span>
        </div>
      </div>

      {/* Main Header Card */}
      <div className="jt-legal-hero p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold mb-3">
          <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
            {CATEGORY_LABELS[fetchedDoc.category]}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
            Version v{fetchedDoc.versionNumber}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
            <CalendarClock className="w-3.5 h-3.5" />
            Effective: {fetchedDoc.effectiveDate}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-slate-50 text-slate-600 border border-slate-200">
            Last Updated: {fetchedDoc.lastUpdated}
          </span>
        </div>

        <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          {fetchedDoc.title}
        </h1>
        {fetchedDoc.summary && (
          <p className="mt-2.5 max-w-4xl text-sm leading-relaxed text-blue-100 sm:text-base">
            {fetchedDoc.summary}
          </p>
        )}

        {hasOwnerPending && (
          <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs sm:text-sm text-amber-900 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <strong>Compliance Verification Note:</strong> Fields labeled{' '}
              <span className="font-semibold">Pending Owner Confirmation</span> or{' '}
              <span className="font-semibold">[Owner Confirmation Required]</span> indicate business-specific details
              (such as legal entity/CIN/GSTIN, operating model, exact cut-off hours, or named Grievance Officer) awaiting
              final confirmation in Admin Settings before full commercial launch.
            </div>
          </div>
        )}
      </div>

      {/* Contact / Grievance Quick Channels Card */}
      {(slug === 'contact' || slug === 'grievance-redressal' || slug === 'customer-support') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <a
            href={`tel:${settings.supportPhone.replace(/\s+/g, '')}`}
            className="bg-white rounded-2xl border border-slate-200 p-4 hover:border-blue-300 transition flex items-start gap-3"
          >
            <div className="p-2 rounded-xl bg-blue-50 text-blue-700 shrink-0">
              <Phone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase text-slate-400">Customer Care</div>
              <div className="text-sm font-bold text-slate-900 truncate">{settings.supportPhone}</div>
              <div className="text-xs text-slate-500 mt-0.5 line-clamp-1">{settings.supportHours}</div>
            </div>
          </a>

          <a
            href={`https://wa.me/${settings.whatsappNumber.replace(/\D/g, '')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="bg-white rounded-2xl border border-slate-200 p-4 hover:border-emerald-300 transition flex items-start gap-3"
          >
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 shrink-0">
              <MessageCircle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase text-slate-400">WhatsApp Desk</div>
              <div className="text-sm font-bold text-slate-900 truncate">+{settings.whatsappNumber}</div>
              <div className="text-xs text-slate-500 mt-0.5">Assisted bookings & help</div>
            </div>
          </a>

          <a
            href={`mailto:${settings.supportEmail}`}
            className="bg-white rounded-2xl border border-slate-200 p-4 hover:border-indigo-300 transition flex items-start gap-3"
          >
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700 shrink-0">
              <Mail className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase text-slate-400">Official Email</div>
              <div className="text-sm font-bold text-slate-900 truncate">{settings.supportEmail}</div>
              <div className="text-xs text-slate-500 mt-0.5">48h statutory ack</div>
            </div>
          </a>

          <button
            type="button"
            onClick={onOpenSupport}
            className="text-left bg-blue-700 text-white rounded-2xl p-4 hover:bg-blue-800 transition flex items-start gap-3 shadow-sm"
          >
            <div className="p-2 rounded-xl bg-white/15 shrink-0">
              <Headphones className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase text-blue-100">Tracked Ticket</div>
              <div className="text-sm font-bold">Open Support Form</div>
              <div className="text-xs text-blue-100 mt-0.5">Log booking / refund query</div>
            </div>
          </button>
        </div>
      )}

      {/* FAQ Accordion Block from Website CMS when viewing FAQ */}
      {slug === 'faq' && websiteCms.faqItems && websiteCms.faqItems.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Quick Answers
          </div>
          <div className="space-y-2.5">
            {websiteCms.faqItems.map((item, idx) => (
              <details
                key={idx}
                open={idx === 0}
                className="group rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <summary className="cursor-pointer list-none font-semibold text-sm text-slate-900 flex items-center justify-between gap-2">
                  <span>{item.question}</span>
                  <ChevronDown className="w-4 h-4 text-slate-500 transition group-open:rotate-180 shrink-0" />
                </summary>
                <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      )}

      {/* Main Content + Desktop Sticky TOC Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
        {/* Mobile Collapsible TOC */}
        {sections.length > 1 && (
          <div className="lg:hidden bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setTocOpenMobile((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-sm font-bold text-slate-900"
            >
              <span className="inline-flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-blue-700" />
                On This Page ({sections.length} Sections)
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 transition-transform ${tocOpenMobile ? 'rotate-180' : ''}`}
              />
            </button>
            {tocOpenMobile && (
              <nav className="px-4 pb-3 border-t border-slate-100 divide-y divide-slate-100">
                {sections.map((s) => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    onClick={() => setTocOpenMobile(false)}
                    className="block py-2 text-xs font-medium text-slate-700 hover:text-blue-700"
                  >
                    {s.heading}
                  </a>
                ))}
              </nav>
            )}
          </div>
        )}

        {/* Desktop Sticky TOC */}
        {sections.length > 1 && (
          <aside className="jt-legal-toc hidden lg:sticky lg:top-24 lg:col-span-4 lg:block">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              <BookOpen className="w-4 h-4 text-blue-700" />
              Table of Contents
            </div>
            <nav className="space-y-1.5">
              {sections.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-800 transition"
                >
                  <span className="truncate">{s.heading}</span>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                </a>
              ))}
            </nav>

            <div className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-500 space-y-1.5">
              <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Statutory Grievance SLA
              </div>
              <p>Acknowledged within 48 hours; resolved within 1 month under Indian E-Commerce Rules.</p>
              <button
                type="button"
                onClick={() => onNavigate('grievance-redressal')}
                className="text-blue-700 font-semibold hover:underline"
              >
                View Grievance Officer Details →
              </button>
            </div>
          </aside>
        )}

        {/* Policy Body */}
        <article
          className={`jt-legal-article ${
            sections.length > 1 ? 'lg:col-span-8' : 'lg:col-span-12'
          } p-4 sm:p-7`}
        >
          <PolicyRichContent content={resolvedContent} />
        </article>
      </div>

      {/* Related Policies Navigation */}
      {relatedDocs.length > 0 && (
        <div className="jt-card p-4 sm:p-5">
          <h3 className="mb-3 font-display text-base font-extrabold text-[#041D42]">Related Policies &amp; Information</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {relatedDocs.map((rel) => (
              <button
                key={rel.slug}
                type="button"
                onClick={() => onNavigate(rel.slug)}
                className="text-left p-3.5 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition"
              >
                <div className="text-[11px] font-semibold text-blue-700">{CATEGORY_LABELS[rel.category]}</div>
                <div className="text-sm font-bold text-slate-900 mt-0.5">{rel.title}</div>
                <div className="text-xs text-slate-500 mt-1 line-clamp-2">{rel.summary}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
