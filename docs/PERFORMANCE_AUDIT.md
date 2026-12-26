# Performance, UI/UX & Accessibility Audit — Jharkhand Tourist

**Date:** 2026-12-23  
**Environment:** Local test backend (`http://127.0.0.1:4020`, disposable test DB) + Vite dev server (`http://127.0.0.1:5174`) + production-mode Vite build in temp outDir. These are local/Atlas test measurements, not production load benchmarks.

## 1. Frontend build and bundle

**Command:** `npx vite build --outDir C:\Users\Aksha\AppData\Local\Temp\opencode\jt-audit-build-final --emptyOutDir`  
**Result:** PASS — 1,915 modules transformed, built in 6.00 s, exit 0.

| Output | Size | Gzip | Notes |
|---|---:|---:|---|
| `assets/index-BY0V1-_w.js` (entry/core) | 315.08 kB | 92.64 kB | Core React/app shell. |
| `assets/index-cXTAma_k.css` | 64.10 kB | 11.67 kB | Tailwind/CSS. |
| `assets/AdminDashboard-0WNU-DiH.js` | 262.06 kB | 46.24 kB | Lazy admin/portal chunk. |
| `assets/jspdf.es.min-DtFTvLOi.js` | 399.68 kB | 129.90 kB | PDF generation library, separate chunk. |
| `assets/html2canvas-Bw0OShmD.js` | 199.40 kB | 46.74 kB | PDF/image rendering dependency, separate chunk. |
| `assets/index.es-DJ1AoMMZ.js` | 151.41 kB | 48.91 kB | Supporting library chunk. |
| `assets/BusDetailModal-D0Ll6W2F.js` | 60.14 kB | 13.45 kB | Booking modal chunk. |
| `assets/CustomerAccountView-BMckCHb8.js` | 24.75 kB | 5.98 kB | Account/cancellation chunk. |
| `assets/TicketCard-9KdPkFsw.js` | 9.24 kB | 2.61 kB | Ticket card chunk. |
| `assets/SeatMap-q0iXQe7V.js` | 15.11 kB | 4.31 kB | Seat map chunk. |
| `assets/AuthModal-D3Xr2DfI.js` | 17.25 kB | 3.65 kB | Auth modal chunk. |
| `index.html` | 2.87 kB | 1.10 kB | Static metadata/JSON-LD shell. |
| `robots.txt` / `sitemap.xml` | 0.29 / 4.69 kB | 0.16 / 0.44 kB | Generated SEO files. |

**Observations:**
- Route/component code splitting is active: Admin, booking modal, customer account, seat map, auth modal, ticket card and PDF libraries are emitted as separate chunks rather than one monolithic entry. This supports lazy loading; PDF (`jspdf` + `html2canvas`) remains the heaviest on-demand payload.
- Initial core JS+CSS gzip is roughly 104 kB (entry + CSS) before route-specific lazy chunks; confirm actual network transfer/CDN compression on staging.
- No Lighthouse/WebPageTest/bundle-budget gate was run; establish a staging budget (e.g., LCP/CLS/INP and core gzip thresholds) before production.

## 2. API timings (local test backend, test DB)

Method: 7 requests per endpoint, first warm-up discarded, 6 samples sorted; values include local fetch/Atlas test DB latency.

| Endpoint | Status | Median | Min | Max | Response size |
|---|---|---:|---:|---:|---:|
| `/api/health` | 200 | 106.7 ms | 79.8 ms | 430.8 ms | 70 B |
| `/api/bootstrap` | 200 | 240.0 ms | 191.0 ms | 288.9 ms | 86,666 B (~86.7 KB) |
| `/api/trips/search?from=Ahmedabad&to=Bengaluru&date=2026-12-27` | 200 | 599.0 ms | 530.3 ms | 668.9 ms | 2,525 B |
| `/api/trips/122` | 200 | 584.4 ms | 397.9 ms | 767.2 ms | 2,522 B |
| `/api/legal/data-retention` | 200 | 247.4 ms | 195.5 ms | 700.3 ms | 4,134 B |
| `/api/legal/driver-responsibilities` | 200 | 197.5 ms | 168.5 ms | 1,192.9 ms | 3,132 B |
| `robots.txt` (Vite) | 200 | 1.9 ms | 1.1 ms | 2.8 ms | 299 B |
| `sitemap.xml` (Vite) | 200 | 1.3 ms | 1.0 ms | 2.8 ms | 4,693 B |

**Observations / residual risks:**
- Search/trip-detail medians around 0.6 s on disposable test data/Atlas; production must be measured with realistic inventory/network. Review database indexes and query plans for search/trip detail if latency exceeds target.
- `/api/bootstrap` is ~86.7 KB and loads settings/legal/public bootstrap data; it is a candidate for payload trimming/caching/CDN ETag in production if it grows.
- No load/concurrency benchmark was run for search/bookings under many simultaneous users. Booking correctness under race was verified (one 200/one 409), not throughput.

## 3. Query/database efficiency

- Additive indexes in `01_BACKEND/Database/mongo.ts` cover owner/driver lookups, idempotency fields, active booking seat uniqueness, existing booking code/UTR/Razorpay/seat-lock uniqueness.
- Booking/cancellation writes use MongoDB transactions and atomic lock cleanup; n+1 query behavior in every legacy admin listing was not profiled.
- Test DB data is small/disposable; production query plans/index usage should be reviewed on staging restore copy. No destructive production migration/index rollout was performed.

## 4. UI/UX, responsiveness and accessibility

**Verified in browser:**
- Desktop 1440×900: booking success popup, ticket section, My Bookings, cancellation confirmation/outcome, legal page, admin noindex, SEO metadata; 33/33 checks, no uncaught exceptions/5xx.
- Payment failure/pending recovery: 13/13 checks using controlled network fault injection; all required actions rendered and retry/status reconciliation worked without duplicate order.
- Mobile 390×844: no horizontal overflow on home/search/legal; seat modal and auth modal fit viewport; `aria-modal="true"` on dialogs; no visible unlabeled buttons; 17/17 images had `alt`; one `h1` on home.
- Tablet 768×1024: no horizontal overflow on home.
- Loading/empty/error states: checkout/payment/cancellation flows show loading/submission locks and error/pending/success feedback; search "0 buses" empty state exists.
- Buttons: all required popup/cancel actions present and wired; PDF download file created, navigation actions exercised.

**Not fully verified / improvement opportunities:**
1. Full keyboard-only navigation/focus-trap/Escape behavior across every modal and legacy page was not automated.
2. Screen-reader audit (NVDA/VoiceOver) and axe/WCAG automated scan were not run; contrast/touch targets need systematic check.
3. Visual regression across all pages/browsers/devices (Safari/iOS, Android Chrome) was not performed; only targeted responsive smoke.
4. Print Ticket uses browser print dialog; print CSS/preview layout not verified headlessly.
5. Legacy Admin pages may have older design inconsistencies; perform staging UX pass.
6. Long legal policy text/mobile reading layout and form error guidance should be reviewed with real users.
7. Image optimization/CDN/lazy-loading attributes for all content images were not audited sitewide; only alt/presence and responsive smoke checked.

## 5. Status

- **Performance/UI candidate:** acceptable for staging with targeted tests passed; run Lighthouse/axe/staging load and real-device checks before production.
- **Production:** **BLOCKED** pending staging performance/accessibility sign-off, CDN/caching/compression verification and load test evidence.
