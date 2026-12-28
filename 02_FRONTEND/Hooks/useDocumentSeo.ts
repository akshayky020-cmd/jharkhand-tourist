import { useEffect } from 'react';
import { resolveMediaUrl } from '../Services/api.ts';
import type { LegalDocSlug, LegalDocumentItem, SeoSettings, SiteSettings, WebsiteCmsSettings } from '../Services/types.ts';

function getPublicSiteBaseUrl(): string {
  const configured = (import.meta.env.VITE_PUBLIC_SITE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (typeof window !== 'undefined') return window.location.origin.replace(/\/+$/, '');
  return '';
}

function absoluteUrl(value: string | undefined, base: string): string {
  const raw = (value || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (!base) return raw;
  try {
    return new URL(raw, `${base}/`).toString();
  } catch {
    return raw;
  }
}

function upsertMeta(attribute: 'name' | 'property', key: string, content: string): void {
  if (!content) return;
  let el = document.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attribute, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel: string, href: string): void {
  if (!href) return;
  let el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function useDocumentSeo(params: {
  isAdminRoute: boolean;
  view: string;
  isLegalView: boolean;
  legalDocs: LegalDocumentItem[];
  seo: SeoSettings;
  settings: SiteSettings;
  websiteCms: WebsiteCmsSettings;
}): void {
  const { isAdminRoute, view, isLegalView, legalDocs, seo, settings, websiteCms } = params;

  useEffect(() => {
    const brand = settings.companyName || 'Jharkhand Tourist';
    const baseUrl = getPublicSiteBaseUrl();
    let title = seo.metaTitle || `${brand} – All India Bus Booking & Travel Portal`;
    let description =
      seo.metaDescription ||
      'Search and book intercity AC Sleeper, Seater, and Luxury buses across India with Jharkhand Tourist.';
    let ogTitle = seo.ogTitle || title;
    let ogDescription = seo.ogDescription || description;
    let canonicalPath = '/';
    let robots = 'index, follow';
    const matchedLegal = isLegalView ? legalDocs.find((d) => d.slug === (view as LegalDocSlug)) : undefined;

    if (isAdminRoute) {
      title = `Admin Portal | ${brand}`;
      description = `Secure staff administration portal for ${brand}.`;
      ogTitle = title;
      ogDescription = description;
      canonicalPath = '/admin';
      robots = 'noindex, nofollow';
    } else if (isLegalView) {
      const docTitle = matchedLegal?.title || view.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      title = matchedLegal?.seoTitle || `${docTitle} | ${brand}`;
      description = matchedLegal?.seoDescription || matchedLegal?.summary || description;
      ogTitle = title;
      ogDescription = description;
      canonicalPath = `/?page=${encodeURIComponent(view)}`;
    } else if (view === 'routes') {
      title = `All India Intercity Bus Routes | ${brand}`;
      description = `Explore intercity sleeper and executive seater bus routes across India with ${brand}.`;
      ogTitle = title;
      ogDescription = description;
      canonicalPath = '/?page=routes';
    } else if (view === 'bookings') {
      title = `My Bookings & Digital Tickets | ${brand}`;
      description = `View upcoming journeys, download digital tickets, and track refund status with ${brand}.`;
      ogTitle = title;
      ogDescription = description;
      canonicalPath = '/?page=bookings';
      robots = 'noindex, follow';
    } else if (view === 'support') {
      title = `Passenger Support Desk | ${brand}`;
      description = `Reach ${brand} support via phone (${settings.supportPhone}), WhatsApp, or email (${settings.supportEmail}).`;
      ogTitle = title;
      ogDescription = description;
      canonicalPath = '/?page=support';
    }

    const canonicalUrl = baseUrl ? `${baseUrl}${canonicalPath}` : canonicalPath;
    const ogImage = absoluteUrl(resolveMediaUrl(seo.ogImageUrl), baseUrl);

    document.title = title;
    upsertMeta('name', 'description', description);
    if (seo.metaKeywords) upsertMeta('name', 'keywords', seo.metaKeywords);
    upsertMeta('name', 'robots', robots);
    upsertMeta('property', 'og:title', ogTitle);
    upsertMeta('property', 'og:description', ogDescription);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:type', 'website');
    upsertMeta('property', 'og:site_name', brand);
    upsertMeta('property', 'og:locale', 'en_IN');
    if (ogImage) upsertMeta('property', 'og:image', ogImage);
    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', ogTitle);
    upsertMeta('name', 'twitter:description', ogDescription);
    if (ogImage) upsertMeta('name', 'twitter:image', ogImage);
    upsertLink('canonical', canonicalUrl);

    let ldScript = document.getElementById('site-structured-data') as HTMLScriptElement | null;
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = 'site-structured-data';
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }

    const fallbackBaseUrl = 'https://jharkhand-tourist-02frontend.vercel.app';
    const organizationId = `${baseUrl || fallbackBaseUrl}/#organization`;
    const websiteId = `${baseUrl || fallbackBaseUrl}/#website`;
    const orgNode: Record<string, unknown> = {
      '@type': ['Organization', 'TravelAgency'],
      '@id': organizationId,
      name: brand,
      ...(settings.legalEntityName ? { legalName: settings.legalEntityName } : {}),
      description:
        'All India intercity bus booking platform connecting Jharkhand, Gujarat, Karnataka, Rajasthan, Maharashtra, and major Indian corridors.',
      ...(baseUrl ? { url: `${baseUrl}/` } : {}),
      areaServed: 'IN',
      serviceType: 'Intercity Bus Transportation & Ticket Booking',
      ...(settings.supportPhone ? { telephone: settings.supportPhone } : {}),
      ...(settings.supportEmail ? { email: settings.supportEmail } : {}),
      ...(settings.officeAddress
        ? {
            address: {
              '@type': 'PostalAddress',
              streetAddress: settings.officeAddress,
              addressCountry: 'IN',
            },
          }
        : {}),
    };
    const graph: Array<Record<string, unknown>> = [
      orgNode,
      {
        '@type': 'WebSite',
        '@id': websiteId,
        name: brand,
        ...(baseUrl ? { url: `${baseUrl}/` } : {}),
        inLanguage: 'en-IN',
        publisher: { '@id': organizationId },
      },
    ];

    if (!isAdminRoute && view !== 'home') {
      const currentName = isLegalView
        ? matchedLegal?.title || view.replace(/-/g, ' ')
        : view.charAt(0).toUpperCase() + view.slice(1);
      graph.push({
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: baseUrl ? `${baseUrl}/` : '/',
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: currentName,
            item: canonicalUrl,
          },
        ],
      });
    }

    if (isLegalView) {
      graph.push({
        '@type': 'WebPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: title,
        description,
        isPartOf: { '@id': websiteId },
        about: { '@id': organizationId },
        inLanguage: 'en-IN',
        ...(matchedLegal?.lastUpdated ? { dateModified: matchedLegal.lastUpdated } : {}),
      });
    } else if (!isAdminRoute && view !== 'home') {
      graph.push({
        '@type': 'WebPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: title,
        description,
        isPartOf: { '@id': websiteId },
        inLanguage: 'en-IN',
      });
    }

    if (!isAdminRoute && view === 'faq' && websiteCms.faqItems.length > 0) {
      graph.push({
        '@type': 'FAQPage',
        '@id': `${canonicalUrl}#faq`,
        mainEntity: websiteCms.faqItems.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.answer,
          },
        })),
      });
    }

    ldScript.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': graph,
    });
  }, [isAdminRoute, view, isLegalView, legalDocs, seo, settings, websiteCms.faqItems]);
}
