# SEO & GEO Audit — Jharkhand Tourist

**Date:** 2026-12-23  
**Scope:** Frontend SEO metadata, structured data, sitemap/robots, crawlability, legal/public page indexing, mobile metadata and internal discovery. No production host/DNS changes were made.

## 1. Implementation summary

| Requirement | Implementation / file | Verification | Status |
|---|---|---|---|
| Unique titles/descriptions | `02_FRONTEND/Hooks/useDocumentSeo.ts` sets per-route title/description from static route map + settings/CMS values; `index.html` contains static fallback title/description/theme/OG locale. | Home title, description, legal page title and Data Retention title verified in browser; admin/bookings route titles checked. | **Implemented / tested for sampled routes** |
| Canonical URLs | `useDocumentSeo.ts` writes `<link rel="canonical">` and `og:url` using `VITE_PUBLIC_SITE_URL` origin; page query preserved for legal/public page routes. | Home canonical `http://127.0.0.1:5174/`; legal canonical `.../?page=data-retention`; admin canonical `.../admin` verified in browser. Production must set real domain. | **Implemented; production domain config required** |
| OG/Twitter metadata | Dynamic meta tags for `og:title`, `og:description`, `og:url`, `og:type`, `og:image`, `og:locale`, `twitter:card`, `twitter:title`, `twitter:description`, `twitter:image`. | Static and dynamic hook parity checked in browser; OG image URL/settings not validated against a live public CDN. | **Implemented; live social preview not tested** |
| Robots/indexing | `index.html` has index/follow robots and viewport; `useDocumentSeo.ts` sets `noindex, nofollow` for `/admin` and My Bookings (`bookings`) routes. | Home `index, follow`; My Bookings and `/admin` `noindex` verified in browser. | **PASS** |
| XML sitemap | Vite `seoFilesPlugin` in `vite.config.ts` generates/serves `sitemap.xml` for public pages (home/search, routes, support, legal slugs) using `VITE_PUBLIC_SITE_URL` (fallback `http://127.0.0.1:5174`). | Build output `sitemap.xml` 4.69 kB / 27 `<loc>` entries; dev server 200; includes `page=driver-responsibilities` and `page=data-retention`. | **PASS (domain must be configured for production build)** |
| `robots.txt` | Vite plugin serves/generates `robots.txt`; disallows `/admin`, `/api/`, `/uploads/`; allows public content; declares sitemap; includes AI/search crawler groups. | Build output and dev server 200 with expected disallow/sitemap lines. | **PASS** |
| ALT text | Existing image components include alt text; mobile home audit found 17 images, 0 missing `alt` attributes. | Responsive audit `audit-ui-responsive.cjs`. | **PASS for sampled pages** |
| Headings | Home and Data Retention legal page have exactly one `h1` (verified at mobile viewport). | Responsive audit. | **PASS for sampled pages** |
| Internal/broken links | Footer legal links updated for new slugs; public/legal APIs return 200 and unknown legal slug 404; UI flow exercised navigation and legal page. | No exhaustive sitewide crawler was run; footer/social links should be rechecked on deployed staging. | **Partially verified** |
| Duplicate content | Canonical tags and unique route titles/descriptions reduce duplicates; admin/bookings noindex. Legacy query parameter variations beyond modeled routes were not exhaustively audited. | Sampled routes checked. | **Partially verified** |
| Mobile/indexing | Viewport meta present; responsive smoke at 390×844 and 768×1024 showed no horizontal overflow; content renders indexable React shell. | Responsive audit 8/8 checks. | **PASS (smoke)** |
| Schema.org types | Dynamic JSON-LD `@graph` includes Organization/TravelAgency, WebSite, BreadcrumbList, WebPage and FAQPage only when FAQ items exist. Static `site-structured-data` script in `index.html` matches id for hook replacement. No `AggregateRating`, review ratings or guaranteed-service claims are emitted. | Home JSON-LD parsed: `Organization, TravelAgency, WebSite`; no `aggregateRating`/`ratingValue`; legal page: `BreadcrumbList`, `WebPage` included. | **PASS (sampled)** |
| No fake ratings/guarantees | Structured data avoids fake ratings/guarantees; visible demo/trip ratings are existing inventory content and should be replaced/verified with real business data before production. | JSON-LD check in UI flow. | **PASS for structured data; inventory data approval still needed** |

## 2. Key files

- `vite.config.ts` — `seoFilesPlugin` generates `robots.txt`/`sitemap.xml` in dev/preview/build.
- `.env.example` — documents `VITE_PUBLIC_SITE_URL`; build fallback is local only and must be overridden for the real public origin.
- `index.html` — fallback title/description, robots, theme-color, OG locale, static JSON-LD script id `site-structured-data`.
- `02_FRONTEND/Hooks/useDocumentSeo.ts` — dynamic metadata, canonical, robots, OG/Twitter, JSON-LD graph.
- `02_FRONTEND/Entry/App.tsx` — footer legal links and page routing/canonical page parameter.
- `02_FRONTEND/Components/CustomerAccountView.tsx` — noindex bookmarks route through hook.

## 3. Findings and residual gaps

1. **Production public URL required:** `VITE_PUBLIC_SITE_URL` must be set to the final HTTPS origin before building/deploying staging/production. Otherwise canonical/OG/sitemap URLs fall back to `http://127.0.0.1:5174`.
2. **Static host routing:** SPA routes/page query URLs must resolve to `index.html` on the static host/CDN; verify host rewrite/404 configuration.
3. **No live social/link validation:** OG image accessibility, Twitter/X card rendering, search console indexing, and sitewide broken-link crawl were not run against a real host. Add to staging checklist.
4. **Legal/policy pages:** New legal pages are in sitemap and return 200 in test DB API/UI; production DB may have older existing legal documents and remains untouched. Production publication needs approval/CMS verification.
5. **Ratings/claims:** JSON-LD has no fake rating/guarantee markup. Any visible rating/guarantee claims in CMS/demo content must be replaced with verified real data before production marketing.

## 4. Status

- **Staging candidate:** SEO/GEO implementation and sampled checks pass; configure real staging domain before staging crawl/social validation.
- **Production:** **BLOCKED** until final domain, hosting rewrite/TLS/CSP, production legal CMS verification and sitewide crawl are complete.
