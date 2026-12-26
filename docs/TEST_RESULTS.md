# Test Results — Jharkhand Tourist

**Date:** 2026-12-23  

> **Post-audit auth addendum (2026-12-23):** Admin username login fix verified after the main audit. `npm run lint` exit 0; `npm test` 36/36 PASS (0 fail, 18,276 ms); headless Chrome UI login on `http://127.0.0.1:5174/admin` with username `admin` reached the Admin Dashboard, opened the profile/security password form, and signed out (`no uncaught exceptions`; only expected pre-login `/api/auth/me` 401 and existing `/favicon.ico` 404). Backend API login returned `portal:'admin'`, `/api/admin/overview` returned 200, and logout revoked the session (subsequent `/api/auth/me` 401). The only database change was additive `username: "admin"` on existing super-admin `id=1` in the configured `jharkhand_tourist` database; the bcrypt cost-12 hash and other accounts were preserved. No fallback temporary password was written. The earlier audit phase used the disposable test DB; this login fix was applied at the user's request to the locally configured database.  
**Test environment:** Disposable test database (`jharkhand_tourist_test`) and temporary test/staging harnesses; Vite dev server `127.0.0.1:5174` proxying test backend on `127.0.0.1:4020`; production guard harness on `4021` with `--production` flag/test DB; headless Chrome via CDP. Production database `jharkhand_tourist` was not modified. No live payments were made.

**Authoritative rule:** Only checks actually executed are reported as PASS. Provider-dependent/live items are listed as NOT RUN/BLOCKED.

## 1. Summary matrix

| Suite | Command / artifact | Passed | Failed | Notes |
|---|---|---:|---:|---|
| TypeScript/lint | `npm run lint` (`tsc --noEmit`) | 1 command | 0 | exit `0` |
| Unit/integration tests | `npm test` | **36** | **0** | duration 23,098 ms; includes new `bookingPolicy.test.ts` (4 tests) |
| Frontend production build | `npx vite build --outDir <temp>` | **1 build** | 0 | 1,915 modules, 6.00 s, exit `0`; robots/sitemap generated |
| Existing API E2E | `api-e2e.mjs` on test DB | **62** | **0** | full log `api-run-new.log` |
| New API checks | `audit-new-api.mjs` on test DB | **23** | **0** | exit `0`; log `audit-new-api-final.log` |
| Production runtime guard | `prod-guard-e2e.mjs` (test backend `4021`, `--production`) | **17** | **0** | exit `0`; log `prod-guard-e2e-final.log` |
| Browser UI main flow | `audit-ui-flow.cjs` (1440×900) | **33** | **0** | result JSON `audit-ui-flow-result.json`; no uncaught exceptions/5xx |
| Browser UI payment recovery | `audit-ui-payment-recovery.cjs` | **13** | **0** | controlled 503 fault injection for sign-checkout and booking finalize, then retry |
| Responsive/accessibility smoke | `audit-ui-responsive.cjs` (390×844 / 768×1024) | **8** | **0** | final exit `0`; result JSON `audit-ui-responsive-result.json` |
| Hosted Razorpay Checkout with official test keys | — | **NOT RUN** | — | **BLOCKED:** no real test credentials/webhook secret in workspace |
| Real Razorpay webhook/refund/live transaction | — | **NOT RUN** | — | Server-side sandbox/test-harness signature/idempotency only |
| Real SMS/OTP delivery, Google OAuth, external notifications | — | **NOT RUN** | — | Provider credentials/delivery not configured |
| Production DB migration/deploy/restore drill | — | **NOT RUN** | — | Requires explicit approval; production untouched |
| Load/soak/Lighthouse/axe/full visual regression | — | **NOT RUN** | — | Targeted local timing/responsive smoke only |

## 2. Commands and observed results

### 2.1 Lint and tests

- `npm run lint` → `> tsc --noEmit` → exit code `0`.
- `npm test` → final lines:
  - `tests 36`
  - `pass 36`
  - `fail 0`
  - `cancelled 0`, `skipped 0`, `todo 0`
  - `duration_ms 23098.3904`
- Includes auth, environment, port manager, Mongo helpers/indexes, OTP repository, users repository, `bookingPolicy.test.ts` (cancellation quotes, five refund-state derivations, required new legal slugs/CMS preservation), startup, and frontend/backend separation tests.

### 2.2 Production build

`npx vite build --outDir C:\Users\Aksha\AppData\Local\Temp\opencode\jt-audit-build-final --emptyOutDir` → 1,915 modules transformed, built in 6.00 s, exit `0`. Generated `robots.txt` (0.29 kB) and `sitemap.xml` (4.69 kB, 27 URLs). Full chunk sizes are in `docs/PERFORMANCE_AUDIT.md`.

### 2.3 API E2E (test DB)

- Existing `api-e2e.mjs`: **62 pass / 0 fail**, including auth/session portals, staff/owner/driver RBAC, cross-owner isolation, owner/driver CRUD/scoping, driver status transitions and manifest, public search, seat locks/conflict, booking validation/auth/atomicity/idempotent retry/concurrent race, admin manual booking + duplicate 409, sandbox order/sign, webhook invalid signature/valid captured/duplicate skipped, online booking with verified sandbox signature, cancellation/refund pending/second-cancel rejection, etc.
- New `audit-new-api.mjs`: **23 pass / 0 fail**, including:
  - new customer registration; bootstrap includes `driver-responsibilities` and `data-retention`;
  - public legal APIs return published policies; unknown legal slug 404;
  - unauthenticated order status 401;
  - sandbox create order → pending status (`booking:null`, `paymentStatus:'pending'`);
  - sandbox sign-checkout → verified online booking confirmed/paid;
  - order status reconciles to confirmed booking;
  - cancellation preview returns 10% charge/90% refund, eligibility, passenger/date/seats;
  - cancel returns `CXL-<bookingCode>`, `refundStatus:'pending'`; cancelled preview ineligible; second cancel rejected;
  - pay-at-boarding unpaid preview zero/refund-ineligible; cancel `refundStatus:'not_applicable'`/zero refund;
  - other customer denied cancellation preview (403).

### 2.4 Production runtime guard suite

`prod-guard-e2e.mjs` against `run-prod-guard.mjs` on test DB with production-mode harness: **17 pass / 0 fail**, including demo trips hidden in production bootstrap/search/detail/locks, sandbox Razorpay disabled without live approval, live Razorpay enable rejected without `RAZORPAY_LIVE_APPROVED`, sandbox checkout signing 403, OTP send 503 without SMS webhook, customer registration still works, and redacted HTTP backup export restricted to `super_admin` while normal test runtime still shows demo data when allowed.

### 2.5 Browser UI — main booking/cancellation/SEO flow

`audit-ui-flow.cjs` result: **33/33 checks PASS**, no uncaught exceptions, no 5xx responses. Key checks:

- Home title/meta/canonical/OG/robots present; JSON-LD graph has Organization, TravelAgency, WebSite and no fake aggregate rating/ratingValue.
- Search finds test trip; Select Seats opens seat dialog; available seat selectable; customer registration already created via API, password login in UI, checkout form filled and policy consent checked.
- Proceed to Secure Payment → sandbox simulate payment → **Booking Confirmed Successfully** popup appears only with backend-confirmed booking.
- Popup includes all required actions and fields: Booking ID/PNR, passenger details, bus name & number, travel date & time, boarding/dropping points, seat numbers, payment amount/status; paid status shown.
- Download Ticket PDF created `Ticket_JT-2026-416008.pdf` in download directory; View My Ticket closed popup and showed ticket section.
- My Bookings loaded with noindex metadata; Cancel Ticket opened backend-preview confirmation dialog showing Booking ID/passenger/travel date/seats/cancellation charge/estimated refund/refund eligibility and Confirm Cancellation + Keep My Booking.
- Keep My Booking closed dialog without cancelling; reopening + Confirm Cancellation produced **Booking Cancelled Successfully** outcome with cancellation reference `CXL-...` and accurate `Refund Pending` (not falsely processed); after closing/switching to Previous & Cancelled, booking card showed refund state.
- Data Retention legal page rendered from fallback seed; canonical and BreadcrumbList/WebPage JSON-LD verified; admin route `noindex,nofollow` with admin canonical; `robots.txt` 200 with admin/api disallow + sitemap; `sitemap.xml` 200 valid XML, 27 `<loc>` including new policies.
- Booking popup navigation actions Go to My Bookings and Return to Home were also exercised in the recovery script (see below).

### 2.6 Browser UI — payment failure and pending recovery

`audit-ui-payment-recovery.cjs`: **13/13 checks PASS** using CDP `Fetch` interception to return controlled 503 responses, then disabling faults for retry:

1. **Failed sandbox sign-checkout** → `Payment Failed` popup (not ticket), reason, booking/order reference, payment reference/status, seat status “Not booked…”, and buttons Retry Payment / Check Payment Status / Return to Booking / Go to My Bookings / Contact Support.
2. Check Payment Status → backend order status reconciled; message “Latest server status checked… No confirmed booking exists yet. Do not pay again…”. Retry Payment after fault removal → verified success popup; only **1 create-order** and **1 booking POST**.
3. Go to My Bookings from success popup → customer bookings page with booking ticket/cancel action.
4. **Failed booking finalization** (503 after sandbox sign) → `Payment Verification Pending` popup with reason, order/payment references (`order_...`, `pay_sandbox_...`), pending status, seat state, and buttons Retry Booking Confirmation / Check Payment Status / Return to Booking / Go to My Bookings / Contact Support.
5. Check Payment Status → backend pending order reconciled, warns no confirmed booking and not to pay again.
6. Retry Booking Confirmation after fault removal → confirmed success popup using the **same `pay_sandbox_...` payment reference**, no new order; observed across both flows: 2 create-order calls (one per separate booking), 3 browser booking POST attempts (1 success in flow A + 1 intercepted failure + 1 retry success in flow B), and no duplicate confirmed booking. The intercepted failure was returned by the browser fault harness before reaching the server; the server created exactly two bookings total.
7. Return to Home from success popup closed flow and returned to search home with no dialog remaining; no uncaught exceptions.

### 2.7 Responsive / accessibility smoke

`audit-ui-responsive.cjs` final run exit `0`, **8/8 checks PASS**:

- Mobile 390×844 home: `scrollWidth == innerWidth == 390`; one `h1`; 17 images, 0 missing `alt`.
- Mobile search result visible, no horizontal overflow.
- Mobile seat modal fits viewport (0..390 width, 844 height), `aria-modal="true"`, 0 unlabeled visible buttons, no document overflow.
- Mobile auth modal fits viewport, usable inputs visible, 0 unlabeled buttons, no overflow.
- Mobile Data Retention legal page no horizontal overflow, one `h1`, 38 visible buttons/links.
- Tablet 768×1024 home no horizontal overflow.
- No uncaught page exceptions.

## 3. Requirement-to-evidence mapping

| Requirement | Evidence |
|---|---|
| Success popup only after backend verification, full details, all five actions | UI flow checks; screenshot `shots/audit-success-popup.png` |
| Payment failed popup with reason/ref/status/seat/actions | Recovery flow A checks; screenshot `shots/audit-payment-failed-popup.png` |
| Pending/unknown payment popup + backend reconcile + safe retry | Recovery flow B checks; screenshot `shots/audit-payment-pending-popup.png`, `shots/audit-pending-retry-success.png` |
| Cancellation confirmation details, Confirm/Keep, cancellation ref, accurate refund states | UI flow cancellation checks; screenshot `shots/audit-cancel-confirmation.png`, `shots/audit-cancel-outcome.png`; unit + API checks |
| Five refund states | `bookingPolicy.test.ts` derivation test + API/UI checks |
| Razorpay test order/sign/checkout success/failure/cancel/signature/webhook/duplicate/retry/pending | Server sandbox E2E; UI fault-injected failure/pending/recovery; real hosted checkout and live provider **NOT RUN** |
| Security/RBAC/ownership/rate limits/headers/CORS/prod guards | API E2E + prod guard 17/17 + source review in `SECURITY_AUDIT.md` |
| SEO/GEO metadata/sitemap/robots/JSON-LD/alt/headings | UI flow + responsive checks + build output |
| Legal 12 topics | Seed/slug/API/UI checks + legal review flags |
| Responsive UI/feedback/loading/empty states | Responsive smoke + UI flows; full visual regression/screen reader **NOT RUN** |

## 4. Evidence artifacts (disposable temp location)

Artifacts are under `C:\Users\Aksha\AppData\Local\Temp\opencode\jt-audit\` (not production data; not committed to the repository):

- `audit-ui-flow-result.json`, `audit-ui-payment-recovery-result.json`, `audit-ui-responsive-result.json`
- `api-run-new.log`, `audit-new-api-final.log`, `prod-guard-e2e-final.log`, `final-test.log`, `final-build.log`
- Screenshots in `shots/` such as `audit-success-popup.png`, `audit-ticket-section.png`, `audit-my-bookings.png`, `audit-cancel-confirmation.png`, `audit-cancel-outcome.png`, `audit-payment-failed-popup.png`, `audit-payment-pending-popup.png`, `audit-pending-retry-success.png`, `audit-legal-data-retention.png`, `audit-mobile-home.png`, `audit-mobile-search.png`, `audit-mobile-seat-modal.png`, `audit-mobile-auth-modal.png`, `audit-mobile-legal.png`, `audit-tablet-home.png`.

## 5. Explicitly not executed / limitations

- Official Razorpay test keys hosted Checkout success/failure/user-cancellation browser flow; real Razorpay webhook calls with raw-body reverse proxy; live refunds/provider settlement sync; live transaction.
- Production deployment, production DB migration/index rollout, production restore drill.
- Real SMS delivery/OTP receipt, Google OAuth sign-in, WhatsApp/email notification delivery.
- Exhaustive legacy Admin section/endpoint matrix; sitewide broken-link crawl; Lighthouse/axe/screen-reader/full browser/device visual regression; load/soak tests.
- Browser native print dialog layout for Print Ticket.

**Conclusion:** Code candidate is verified for staging deployment on disposable/test data; production launch and Razorpay live activation remain **BLOCKED** pending explicit approvals and external operational/provider verification.
