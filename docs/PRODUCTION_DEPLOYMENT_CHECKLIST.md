# Production Deployment Checklist — Jharkhand Tourist

**Date:** 2026-12-23  
**Current status:**
- **Staging deployment candidate:** **READY FOR APPROVED STAGING DEPLOYMENT** — code/tests/build and disposable test-DB/UI verification are complete as documented in `docs/TEST_RESULTS.md`.
- **Staging sign-off for production promotion:** **NOT YET COMPLETE** — provider-backed staging checks (official Razorpay test keys/hosted checkout/webhook/refund, SMS/OTP, optional Google OAuth), real staging domain/TLS/headers, restore drill and deployed-candidate regression must pass.
- **Production launch:** **BLOCKED**.
- **Razorpay live activation:** **BLOCKED** — `RAZORPAY_LIVE_APPROVED` must remain `false` until explicit later approval and all live gates are satisfied.

No production deployment, production database modification, DNS/hosting change, or live payment activation was performed during this audit. See also prior operational documents `docs/DEPLOYMENT_GUIDE.md`, `docs/MIGRATION_AND_ROLLBACK.md`, and `docs/ROLLBACK_AND_RECOVERY.md`.

## 1. Preconditions and approvals

- [ ] Record explicit business/owner approval for staging and (separately) production deployment; record maintenance window and rollback owner.
- [ ] Confirm architecture remains existing Express API + static React/Vite + MongoDB Atlas; no SQLite fallback, no frontend source/Vite served by production backend.
- [ ] Confirm production database remains `jharkhand_tourist`; test DB is separate test-named database (`jharkhand_tourist_test` or staging DB) and never used as production.
- [ ] Review `docs/SECURITY_AUDIT.md`, `docs/LEGAL_POLICY_AUDIT.md` and `docs/SEO_GEO_AUDIT.md` sign-offs with responsible owners.
- [ ] Confirm no real/demo inventory is misrepresented: production hides demo inventory unless `ALLOW_DEMO_DATA=true`; real verified owner/bus/route/driver/trip inventory must be supplied or demo explicitly approved for staging only.

## 2. Environment and secret configuration (never commit real values)

Configure via deployment secret manager/environment outside the repo.

### Backend
- [ ] `NODE_ENV=production` (or start with `--production`).
- [ ] `MONGODB_URI` — production/staging Atlas URI with least-privilege DB user (replica set required for transactions).
- [ ] `MONGODB_TEST_URI` — test/staging-only URI if test tooling is used; do not expose unused test URI in production runtime.
- [ ] `AUTH_SECRET` — CSPRNG-generated, at least 32 characters; rotate from any prior shared/dev value.
- [ ] `APP_URL` — public HTTPS frontend origin; optional `CORS_ORIGIN` only for additional approved origin(s).
- [ ] `ALLOW_DEMO_DATA` — unset/`false` in production (staging may set `true` only with explicit staging approval).
- [ ] `SMS_WEBHOOK_URL`, `SMS_API_KEY`, `SMS_SENDER_ID` — production OTP fails closed with 503 if webhook is absent; verify provider contract and delivery separately.
- [ ] `GOOGLE_CLIENT_ID` — only if Google sign-in is enabled and verified.
- [ ] Keep `RAZORPAY_LIVE_APPROVED` unset/`false` initially.
- [ ] Do not set `RAZORPAY_SANDBOX_SECRET` in production.

### Frontend build-time
- [ ] `VITE_PUBLIC_SITE_URL=https://<real-public-frontend-origin>` — required before build so canonical/OG/sitemap/robots use the real HTTPS origin (build fallback is local `http://127.0.0.1:5174`, not acceptable for staging/production).
- [ ] `VITE_API_BASE_URL` — HTTPS API origin, or leave empty if `/api` and `/uploads` are reverse-proxied same-origin.
- [ ] `VITE_BACKEND_PROXY_TARGET` — development/testing only; not a production setting.

## 3. Topology, TLS, DNS and headers

- [ ] Backend binds only loopback `127.0.0.1:4001` (fixed port for separation/startup guards) behind HTTPS reverse proxy/TLS termination.
- [ ] Frontend static build (`npm run build`) deployed to approved static host/CDN or reverse-proxied same origin; SPA fallback/rewrites serve `index.html` for `/?page=...`/`/admin` routes.
- [ ] DNS/TLS certificate/redirect HTTP→HTTPS configured and verified for real domain(s); HSTS only on HTTPS.
- [ ] Static host sends security headers for frontend HTML: HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, CSP including API origin and Razorpay Checkout origins (`checkout.razorpay.com`, `api.razorpay.com`, `lumberjack.razorpay.com`), Google OAuth origins only if enabled.
- [ ] Reverse proxy forwards `X-Forwarded-Proto: https`, preserves Host/X-Forwarded-Host, and passes `/api` request body **unmodified** (raw-body HMAC for Razorpay webhook).
- [ ] Upload storage strategy decided: local `uploads/` is not shared/durable across multiple instances; use persistent shared volume/object storage with access controls/backups or single-instance constraint documented.

## 4. Database deployment, backup and rollout (requires explicit approval)

Follow `docs/MIGRATION_AND_ROLLBACK.md` and `docs/ROLLBACK_AND_RECOVERY.md`.

- [ ] Fresh verified read-only logical backup of target DB (`backupMongo.ts`) with SHA-256 manifest and restricted storage outside repo; inspect counts including users/security events/bookings/payments/legal docs. Do not print/commit backup contents.
- [ ] Restore backup to staging/test copy and verify manifest/counts plus application smoke before production rollout.
- [ ] Inspect target DB for duplicate records that could block additive unique index creation (active booking seat unique index); resolve with business owner, never delete production records to force an index.
- [ ] Confirm Atlas replica set and transactions enabled; least-privilege DB user.
- [ ] Deploy backend once to initialize additive indexes; check `/api/health` (`ok:true`, expected `dbName`, `ready:true`) and logs for index errors.
- [ ] Do not run destructive migrations, collection drops or record deletes without separate explicit approval and verified backup.

## 5. Razorpay test/sandbox verification (staging gate)

Use official Razorpay **test-mode** credentials in staging secret environment only; never use live keys for this step.

- [ ] Configure test `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and **dedicated** `RAZORPAY_WEBHOOK_SECRET` distinct from API secret; keep `RAZORPAY_LIVE_APPROVED=false`.
- [ ] Verify test order creation (amount/currency/receipt/idempotency), hosted Checkout success, failure, user cancellation, incomplete response.
- [ ] Verify invalid signature rejected; valid sandbox signature creates confirmed booking only after server verification; duplicate payment does not duplicate booking/charge.
- [ ] Verify webhook endpoint with real Razorpay test webhook delivery: `payment.captured`, `payment.failed`, `refund.processed`, `refund.failed`; invalid signature 400; duplicate event idempotently skipped; amount/currency mismatch handled.
- [ ] Verify Payment Failed / Payment Verification Pending popups using real test checkout failure/cancel/timeout paths; Check Payment Status reconciles; Retry Payment/Retry Booking Confirmation does not create another order/charge.
- [ ] Verify cancellation preview/confirmation/outcome and five refund states against real test refund webhook/server state; do not claim Refund Processed before provider confirmation.
- [ ] Record evidence (order/payment/refund IDs, webhook logs, screenshots, test DB state) in staging sign-off. These provider-backed checks were **NOT RUN** in this audit due absence of test credentials.

## 6. Razorpay live activation gate (must remain BLOCKED until separately approved)

- [ ] Complete all sandbox/hosted-checkout/webhook/refund verification above and obtain explicit written business owner approval for live payments.
- [ ] Configure live `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, dedicated live `RAZORPAY_WEBHOOK_SECRET` in production secret manager; configure live webhook URL `https://<api-host>/api/payments/razorpay/webhook`.
- [ ] Set `RAZORPAY_LIVE_APPROVED=true` only after approvals and controlled rollout plan; run one controlled low-value live verification per approval policy and reconcile refund.
- [ ] Confirm production build CSP allows Razorpay Checkout and proxy passes raw webhook bytes; monitor order/payment/refund reconciliation.
- **Current status:** unchecked by design; **live activation is BLOCKED**.

## 7. SMS / OAuth / notifications

- [ ] Configure and test real SMS webhook/OTP send, expiry, attempts, rate limits and receipt on staging/production; verify fail-closed 503 when misconfigured.
- [ ] Verify Google OAuth client ID/authorized origins only if Google sign-in is enabled.
- [ ] Verify in-app notification/alert records and any email/WhatsApp provider delivery; do not claim external delivery without provider logs.
- [ ] Legal policies published/approved (see `docs/LEGAL_POLICY_AUDIT.md`); new fallback policies verified in CMS/public pages and sitemap.

## 8. Deployed-candidate regression and smoke tests (staging sign-off)

- [ ] Health endpoint and logs; frontend loads with real domain; canonical/OG/JSON-LD/sitemap/robots checked on real host; no admin/bookings indexing; no fake ratings/guarantee schema.
- [ ] Customer registration/password login/OTP (when configured)/session expiry/logout; RBAC denial checks for customer→staff/owner/driver and owner/driver→staff APIs.
- [ ] Search/inventory visibility (production hides demo unless approved); seat lock; booking pay-at-boarding + online test payment; concurrent seat race one success/one 409; idempotent replay.
- [ ] Owner/driver portal login, scoping, manifests, trip transitions; Admin critical sections/endpoints regression (exhaustive Admin matrix was not completed in this audit).
- [ ] Cancellation preview/confirmation/cancel/refund states and support flow; mobile/tablet/desktop visual and keyboard/screen-reader checks; Lighthouse/axe/load test; sitewide broken-link crawl; print dialog check.
- [ ] Backup/restore drill on staging and rollback rehearsal; no production data in staging.

## 9. Monitoring and operational readiness

- [ ] Monitor `/api/health`, Atlas metrics, backend errors, security events/audit logs, webhook signature failures/idempotency, payment/refund reconciliation, OTP/SMS failures.
- [ ] Configure shared rate limiting at gateway/Redis for multi-instance deployments (in-memory single-process limiter is not sufficient at scale).
- [ ] Set alerting and on-call/incident contacts, secret rotation and backup schedule.
- [ ] Schedule regular trusted-machine backups with manifests; store encrypted/access-restricted outside repo.

## 10. Go/No-Go summary

- **Staging candidate:** **GO** for approved staging deployment on verified test data/code.
- **Staging sign-off:** pending external provider/host checks above.
- **Production launch:** **NO-GO / BLOCKED** until all gates above are checked and evidenced with explicit approval.
- **Razorpay live:** **NO-GO / BLOCKED** until separate explicit approval and live gates.
