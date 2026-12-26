# Atlas Tourist Booking System — Production Readiness Audit

Date: 2026-12-22
Scope: Existing Express + MongoDB Atlas + React/Vite application in this repository. No new project was created, SQLite was not reintroduced, and production data was not altered.

## 1. Executive status

**Code readiness: substantially hardened and verified on the test database.**
**Launch status: NOT APPROVED FOR PRODUCTION LAUNCH YET.** Required external credentials, real inventory, production deployment/index rollout, hosted Razorpay verification and explicit owner approvals are still outstanding. The main backend process on port 4001 was intentionally left on its previous running build against `jharkhand_tourist`; production data was not migrated or modified.

## 2. Roles and permissions

Implemented distinct `bus_owner` and `driver` roles outside staff roles.

| Capability | Super Admin / Staff | Bus Owner | Driver | Customer |
|---|---|---|---|---|
| Staff Admin APIs (`/api/admin/*`) | Allowed by staff role/permission | 403 | 403 | 403 |
| Owner APIs (`/api/owner/*`) | 403 unless account role is `bus_owner` | Own buses/routes/trips/bookings/drivers only | 403 | 403 |
| Driver APIs (`/api/driver/*`) | 403 unless account role is `driver` | 403 | Assigned buses/trips and allowed status transitions only | 403 |
| Operations portal login | Staff roles | Allowed, portal `admin` | Allowed, portal `admin` | Only customer portal |
| Cross-owner reads/writes | N/A | 404/400 isolation verified | N/A | N/A |

Verified on test DB: owner creation by Admin, operations login, staff API denial, owner scoping, second-owner bus/driver/trip isolation, driver assigned bus/trip visibility, driver inability to cancel trips, valid `scheduled → departed → completed` transitions, invalid transition rejection (409), passenger manifest access limited to assigned trips.

## 3. API and functional test evidence

- TypeScript/lint (`npm run lint`): **PASS**
- Unit/integration tests (`npm test`): **32/32 PASS** (pre-existing OTP repository failure fixed by adding the missing `attempts < 5` filter)
- Production Vite build (temp outDir): **PASS** (1914 modules)
- Test-DB API E2E: **62/62 PASS**, covering auth/session portals, RBAC, owner/driver CRUD and scoping, public search, locks, booking validation, pay-at-boarding booking, idempotent replay, concurrent booking conflict, admin manual booking transaction + duplicate 409, sandbox payment order/signing, webhook signature verification/idempotency, cancellation/refund reconciliation.
- Production-runtime guard suite (test DB + `--production` behavior): **17/17 PASS**, covering demo hiding from bootstrap/search/detail/locks, fail-closed OTP 503 without SMS webhook, blocked sandbox checkout signing, blocked live Razorpay activation without `RAZORPAY_LIVE_APPROVED`, sandbox payment disabled in production, redacted backup export restricted to `super_admin`.
- UI checks on new frontend against test backend: Admin/Operations login, Bus Owner portal (Overview, Buses, Routes, Trips, Bookings, Drivers), route display fix, Owner create/edit forms rendered, Driver portal overview, manifest modal, Start Trip and Complete Trip controls. Prior task also verified Admin UI trip/route/bus/seat editing and Pay-at-Boarding booking flow on test DB.
- Not re-run in this turn: exhaustive 97-endpoint matrix, every legacy Admin section, full mobile/desktop visual regression, hosted Razorpay Checkout UI E2E. Treat these as **not fully verified** rather than passed.

## 4. Booking, seats and correctness

Implemented/verified:
- Idempotency key on customer booking creation; identical retry returns the original booking (`idempotentReplay: true`).
- Mongo transaction wraps booking, coupon, payment order/payment, QR, lock cleanup writes; duplicate-key mapped to 409.
- Partial unique multikey index on active bookings `(trip_id, seat_numbers)` prevents overlapping seats. Concurrent same-seat racing requests produced exactly **one 200 and one 409**.
- Cross-session seat lock conflict returns 409 and preserves the original holder lock; booking removes locks atomically.
- Public trip detail/search/lock checks verify active bus, route, owner and demo policy; invalid boarding/dropping points rejected.
- Admin manual booking writes now run in a Mongo transaction and map duplicate-seat conflicts to 409 (verified: first booking 200, duplicate seat 409).
- OTP verification now checks expiry/consumption atomically and avoids replay; OTP attempts bounded.

## 5. Payments (Razorpay)

- Live activation is env-gated: requires `RAZORPAY_LIVE_APPROVED=true`, live API key/secret, a **dedicated** webhook secret distinct from API secret, and production runtime.
- Sandbox checkout signing blocked in production or when live keys are configured. Sandbox online payments disabled in production.
- Backend live order creation and live payment status/amount/currency verification implemented; order creation failure returns 502; webhook signatures checked with timing-safe HMAC, event IDs idempotent; `payment.captured`, `payment.failed`, `refund.processed`, `refund.failed` processed.
- Cancellation computes 90% refund, records `refund_pending`, initiates live Razorpay refund when live, and reconciles on refund webhook; duplicate cancellation rejected.
- Frontend replaced the fake Razorpay payment-id generator with hosted Razorpay Checkout script integration when live credentials are configured; sandbox simulation remains dev-only with explicit warning; retry confirmation is preserved for uncertain payment responses.
- Production API CSP now permits only Razorpay checkout/API/lumberjack origins in addition to self/Google OAuth.

**Payment status: server-side sandbox lifecycle verified on test DB (test gateway). Real Razorpay sandbox keys, hosted checkout, live webhooks, live refunds and real transactions were NOT executed or activated.**

## 6. Security audit summary

Fixed/strengthened:
- Role-enforced backend guards and portal separation; customer Google/password login restrictions for staff.
- Production fail-closed OTP/SMS webhook support; OTP expiry/replay/attempt handling.
- Atomic booking/lock operations, ownership validation, idempotency, rate limits on seat locks/booking/register/OTP.
- Production demo inventory hidden unless explicit `ALLOW_DEMO_DATA=true`.
- Live payment guards, dedicated webhook secret, webhook signature/event idempotency, refund reconciliation.
- Production `AUTH_SECRET` minimum length validation (including `--production`).
- HTTP backup export restricted to `super_admin`, credentials/OTP token fields redacted, `Cache-Control: no-store`; full logical backups remain a CLI trusted-machine operation.
- Image magic-byte validation for uploads; security headers/CSP tightened; HTTPS HSTS when proxied over HTTPS.
- Frontend default payment/QR flags no longer present fake UPI/merchant data or enable payments before bootstrap.

Residual risks / required operational controls:
- Rate limiting is in-memory per process; multi-instance deployments need shared rate limiting at gateway/Redis.
- Browser static host must send its own CSP/HSTS headers (backend CSP does not protect a separately hosted frontend HTML).
- Local `uploads/` storage is not shared/durable across multiple instances; use object storage or persistent volume with backup.
- Real SMS provider contract/delivery, Google OAuth credentials, real Razorpay live account/webhook configuration and notification delivery were not verified.
- Test DB now contains additional disposable test accounts/buses/routes/trips/bookings from verification; main DB remains untouched.
- No real verified bus owner, fleet, route, driver or schedule data was supplied. Demo records remain labelled demo and are hidden in production by default; do not present them as real inventory.

## 7. Backups and data status

- Main DB (`jharkhand_tourist`) was not modified in this task. Health remained `ok=true dbName=jharkhand_tourist ready=true`.
- Verified successful logical backups in restricted temp path:
  - Main: `C:\Users\Aksha\AppData\Local\Temp\opencode\jt-backups\jharkhand_tourist_2026-12-22T06-08-46-643Z` (manifest present, 55 files; prior counts: 27 collections, 221 docs, 66 security events, 3 users, 0 bookings, 4 buses, 10 locations, 16 routes, 112 trips)
  - Test: `C:\Users\Aksha\AppData\Local\Temp\opencode\jt-backups\jharkhand_tourist_test_2026-12-22T06-08-46-550Z` (manifest present, 55 files)
- Backup tool: `01_BACKEND/Database/backupMongo.ts` (read-only canonical EJSON NDJSON, SHA-256 manifest, index metadata, URI redaction, test guard). Backups contain sensitive data; never commit or print contents.

## 8. Remaining blockers before production launch

1. Explicit approval for production deployment and additive index rollout (see `docs/MIGRATION_AND_ROLLBACK.md`).
2. Real production environment variables/secrets and hosting/DNS/TLS setup (see `docs/DEPLOYMENT_GUIDE.md`). No live secrets are present in this workspace.
3. Real Razorpay live credentials + dedicated webhook secret + sandbox/hosted checkout validation with actual Razorpay test keys and webhook endpoint; then explicit `RAZORPAY_LIVE_APPROVED=true` approval.
4. SMS provider webhook URL/credentials and delivery test; Google OAuth client if used; notification/email/WhatsApp delivery confirmation.
5. Real verified owner/bus/route/driver/trip inventory (or approved staging demo with `ALLOW_DEMO_DATA=true`).
6. Complete regression of every Admin section, all remaining endpoints, and mobile/desktop visual testing on the deployed candidate build before customer traffic.
7. Configure static frontend security headers/CSP and reverse proxy webhook raw-body forwarding; verify production CSP with hosted checkout.

**Assessment:** Not production-launch ready yet; ready for an approved staging/deployment candidate rollout after the blockers above are closed and verified.
