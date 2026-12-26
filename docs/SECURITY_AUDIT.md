# Security Audit — Jharkhand Tourist

**Date:** 2026-12-23  
**Mode:** Source review + automated tests + test-DB API/UI verification. No production database changes, no live payment activation, no secret disclosure.  
**Overall status:** **Hardened for staging candidate; production launch BLOCKED pending external controls and approvals.** No critical unresolved code defect was reproduced in the tested paths; several operational controls remain external/blocking.

## 1. Scope and assets

- Authentication/session: `01_BACKEND/Authentication/auth.ts`, `01_BACKEND/Routes/authRoutes.ts`, `02_FRONTEND/Services/api.ts`
- Authorization/RBAC: `auth.ts` (`requireAuth`, `requireAdmin`, `requireRole`/`requireBusOwner`/`requireDriver`, permission checks), `Routes/adminRoutes.ts`, `Routes/operationsRoutes.ts`
- Payments/webhooks: `Routes/bookingRoutes.ts`, `Services/` Razorpay runtime helpers
- Input/uploads/media: `Services/mediaService.ts`, route validators, `express.json({ limit: '12mb' })`
- Headers/CORS/rate limits: `Middleware/security.ts`, `Config/cors.ts`, `Config/environment.ts`, `Config/dataPolicy.ts`
- Backup/export: `Database/backupMongo.ts`, HTTP backup route in `adminRoutes.ts`
- Secrets/config: `.env.example` and environment validation; actual `.env` values were not printed.

## 2. Checklist results

| Security control | Finding / implementation | Status | Residual risk / requirement |
|---|---|---|---|
| JWT/session signing & expiry | Custom HMAC-SHA-256 token signing/verification with timing-safe signature compare; payload includes user, role, session id `sid` and expiry. Session cookie `jt_session` is `HttpOnly`, `SameSite=Lax` on HTTP, `Secure; SameSite=None; Partitioned` on HTTPS; token also accepted via `Authorization: Bearer` from memory/session storage. Server-side session records allow revocation/session tracking. Production requires strong `AUTH_SECRET` (≥32 chars) via environment validation. | **PASS (code/tests)** | No refresh-token rotation was introduced; operators must rotate secret/sessions after suspected compromise. Frontend token is stored in `sessionStorage` as well as cookie for cross-origin headers; XSS impact remains a concern—see CSP/XSS. |
| Cookie/CSRF protection | Cookie-based state-changing requests require same-origin or `X-Requested-With` via `extractRequestToken`; CORS rejects disallowed origins on `/api/` state changes (webhook exempt for provider signature). Bearer tokens are not sent automatically by browsers. | **PASS (source + E2E)** | Same-site `SameSite=None` is used when HTTPS cross-site cookie mode is needed; the same-origin/XHR guard is therefore important and must be retained. |
| Password hashing | New passwords use bcrypt cost 12 (`auth.ts`); legacy scrypt hashes are accepted and upgraded. Password plaintext is never returned by APIs (tested via registration/login responses). | **PASS** | Password policy/breach checks depend on existing validation; no external breach-list integration. |
| OTP expiry, replay, brute force | OTP send/verify has rate limits (`otp-send` 10/10 min, `otp-verify` 15/10 min). Verification checks expiry, unconsumed status, and `attempts < 5` atomically; consumption/attempt increments are atomic; latest pending lookup filters verified records. Production OTP fails closed with 503 when `SMS_WEBHOOK_URL` is absent. | **PASS (tests + prod guard)** | Real SMS provider delivery/abuse monitoring not verified. OTP previews must remain non-production only. |
| Login brute-force / rate limiting | Login lockout helpers (`checkLoginLockout`, `recordFailedLoginAttempt`, `clearLoginAttempts`) and rate limits are applied on auth/payment/booking/seat-lock routes. Security events log failed webhook signatures and new-IP admin sign-ins. | **PARTIAL / operational** | In-memory per-process rate limiter is not shared across multiple instances. Multi-instance production needs gateway/Redis rate limiting and centralized lockout storage if scaled. |
| CORS | `buildAllowedOrigins`/`isOriginAllowed` in `Config/cors.ts`; production origins explicitly allowlisted; same-host origin supported; disallowed cross-origin state-changing requests blocked with 403. | **PASS (source + prod UI)** | Production `APP_URL`/`CORS_ORIGIN` must be set to real HTTPS origins; wildcard origins are not part of the intended config. |
| CSP & security headers | `security.ts` sets `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, CSP, and HSTS when HTTPS/proxied HTTPS. Production CSP allows self, Razorpay Checkout/API/lumberjack, limited Google OAuth origins, and `frame-ancestors` self/Google AI Studio/Google. | **PASS (backend)** | Backend CSP does not protect separately hosted static frontend HTML. Static host/CDN must send equivalent CSP/HSTS headers (see `DEPLOYMENT_GUIDE.md`). Hosted Razorpay checkout with real CSP was not browser-verified. |
| XSS / output handling | React escapes rendered values by default; legal/help content rendering paths use existing sanitization/structured handling; media URLs pass `sanitizeMediaUrl`; `dangerouslySetInnerHTML` usage requires continued review if CMS content is extended. | **PASS with caveat** | No dedicated DOM-XSS fuzzer/stored-XSS suite was run across every Admin CMS field. Admin-authored HTML/rich text must be treated as trusted-admin input and sanitized before any future raw HTML rendering. |
| CSRF | See cookie/CSRF row. Razorpay webhook is signature-verified, not CSRF-protected by origin. | **PASS** | Keep state-changing APIs on same-origin or Bearer tokens; do not relax origin/XHR guards. |
| Injection | MongoDB driver parameterized queries; no SQL/SQLite runtime; test confirms auth/query helpers contain no SQL persistence/SQLite fallback. Mongo errors sanitized (`sanitizeMongoError`). Validation rejects invalid boarding/dropping, seats, amounts, and status transitions. | **PASS (tests/source)** | NoSQL operator injection is mitigated by typed extraction/validation rather than passing raw objects; any new route accepting raw filter objects must be reviewed. |
| Input validation & uploads | Booking validates trip/seat/boarding/dropping/passenger/payment fields; admin/owner/driver routes validate ownership, allowed transitions and fields. Upload handling validates base64 image magic bytes and extension (`hasValidImageMagicBytes`), sanitizes media URL, and restricts admin permissions. | **PASS with caveat** | Upload storage is local `uploads/` (not shared durable storage). No AV scanning/image re-encoding; consider object storage + malware scan for production scale. |
| RBAC | Distinct roles and guards: staff/admin APIs require staff role/permissions; owner APIs require `bus_owner` and scope to own buses/routes/trips/bookings/drivers; driver APIs require `driver` and scope to assigned trips/buses; customers denied staff routes. Operations login accepts staff + owner/driver with `portal:'admin'`; `/api/auth/me` returns portal. | **PASS (API E2E 62/62 incl. RBAC)** | Periodic access review and least-privilege DB user still required operationally. |
| Ownership / IDOR checks | Owner cross-tenant bus/driver/trip access tested as denied; driver manifest only assigned trips; payment order status endpoint requires auth and scopes customer to own order; cancellation preview denies other customer (403). | **PASS (E2E + new 23 checks)** | Continue ownership checks on any new admin/owner endpoints; test suite is not an exhaustive proof of every legacy route. |
| Privilege escalation | Admin user creation only allows assignable roles (`ASSIGNABLE_USER_ROLES`); owner/driver denied staff admin APIs (403); driver cannot cancel trip via status API; admin user role changes mapped to refund/payment states carefully. | **PASS (tests)** | Only `super_admin` may access redacted HTTP backup export; CLI backup remains trusted-machine only. Review role-grant UI permissions in production staging. |
| API exposure / debug / secrets | Backend separates API and frontend build; no Vite runtime in Express; 404 JSON handlers; production demo inventory hidden unless explicit `ALLOW_DEMO_DATA=true`; live Razorpay requires `RAZORPAY_LIVE_APPROVED=true`, live keys + dedicated webhook secret; sandbox signing blocked in production; CORS/headers applied. `.env.example` contains placeholders only; no secrets printed in audit. | **PASS (prod guard 17/17)** | Real production secrets/host/TLS/DNS are not configured in this workspace and must be supplied via secure deployment environment. Do not set `RAZORPAY_LIVE_APPROVED=true` until approvals are recorded. |
| Backup/export security | HTTP backup export restricted to `super_admin`, credentials/OTP/session token fields redacted, `Cache-Control: no-store`; `backupMongo.ts` writes canonical EJSON NDJSON + SHA-256 manifest, redacts URIs, and guards against accidental test/prod mixing. | **PASS (17/17 guard)** | Backup files contain sensitive data; store outside repo in restricted path, encrypt at rest, restrict access, never commit/print contents. |
| Webhook security | Razorpay webhook verifies HMAC signature with timing-safe comparison; missing/invalid signature rejected 400 and security event logged; event ID idempotency/lock; duplicate events skipped; amount/currency mismatch rejected/handled; `payment.captured`, `payment.failed`, `refund.processed`, `refund.failed` processed. | **PASS (server sandbox/test harness)** | Real Razorpay webhook delivery and raw-body reverse-proxy passthrough NOT yet verified with official test credentials. Dedicated `RAZORPAY_WEBHOOK_SECRET` required. |

## 3. Security findings fixed in this pass / prior hardening

- Added role-specific owner/driver authorization and portal separation (`auth.ts`, `operationsRoutes.ts`, `adminRoutes.ts`, frontend portal routing).
- Enforced production environment checks: strong `AUTH_SECRET`, no test-URI fallback in production, strict backend port/loopback binding, no SQLite fallback.
- Added production demo-data gating (`Config/dataPolicy.ts`, public routes), production OTP fail-closed behavior, and production Razorpay live-approval/dedicated-webhook-secret guards.
- Removed fake payment/QR defaults from frontend until bootstrap; replaced fake Razorpay payment-id generation with hosted checkout when live configured and server-side verification; sandbox simulation disabled in production.
- Added atomic locking/booking transactions, idempotency keys, unique active seat index, duplicate-key 409 mapping.
- Added media URL sanitization and image magic-byte validation.
- Added redacted HTTP backup export and CLI backup tooling.
- Added `/api/payments/orders/:orderId/status` auth/ownership-scoped reconciliation endpoint; no payment secrets returned.

## 4. Residual security risks and required actions

1. **Rate limiting is not distributed:** in-memory per process. For multi-instance staging/production, enforce shared rate limiting at reverse proxy/API gateway or Redis; verify login lockout across instances.
2. **Static frontend security headers:** configure CSP/HSTS/nosniff/referrer/permissions on the static host; do not rely on backend headers for frontend HTML.
3. **Webhook raw body:** reverse proxy must pass body unmodified for HMAC; verify hosted Razorpay webhooks with official test keys before live approval.
4. **Secrets management:** use deployment secret manager; never commit `.env`; rotate secrets after any exposure; keep `RAZORPAY_LIVE_APPROVED=false` until explicit approval.
5. **Uploads:** local `uploads/` is not shared; use persistent shared storage/object store, access control, backup and malware scanning. Current magic-byte validation is not full image sanitization.
6. **Real provider verification:** SMS webhook/OTP delivery, Google OAuth, notification delivery, real Razorpay checkout/webhooks/refunds not verified.
7. **Exhaustive route review:** automated tests cover critical flows but not every legacy Admin endpoint or CMS content injection path; include threat-model/pen-test review on deployed staging before production.

## 5. Status

- **Staging security readiness:** **acceptable as a staging deployment candidate** provided staging uses non-production data/secrets and the residual operational controls are configured before test traffic.
- **Production:** **BLOCKED** pending external security/operations prerequisites and explicit approvals.
- **Razorpay live:** **BLOCKED**; no live credentials or approval in this workspace.
