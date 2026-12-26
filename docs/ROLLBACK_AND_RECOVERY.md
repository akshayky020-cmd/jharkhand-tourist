# Rollback and Recovery Plan — Jharkhand Tourist

**Date:** 2026-12-23  
**Scope:** Existing Express backend + static React/Vite frontend + MongoDB Atlas logical schema. This plan assumes change control and explicit approval; no rollback/restore was executed against production during the audit.

## 1. Rollback triggers

Activate rollback/recovery when any of the following is confirmed on the deployed candidate:

- Critical auth/RBAC bypass, session/token compromise, secret exposure, booking/payment corruption or duplicate active seat/charge.
- Backend unavailable/fails to start after deployment, index creation failure blocking writes, or sustained 5xx.
- Webhook signature/reconciliation failure causing wrong payment/refund state; refund incorrectly marked processed before provider confirmation.
- Frontend broken rendering/navigation, unusable checkout/cancellation, or CSP blocking required Razorpay Checkout after approved live activation.
- Data corruption detected or any destructive operation result unexpected.

Record incident ID, time, deploy/build identifier, affected DB, observed errors, and approvals before making changes.

## 2. Incident triage and safety

1. Stop or isolate new writes if booking/payment data integrity is at risk; do not delete collections/records or run destructive migrations.
2. Preserve logs/evidence: backend logs, webhook events, payment/order/refund IDs, security events, browser/screenshot evidence. Never print `.env`, tokens, passwords, full backup contents or live payment secrets.
3. If a secret/token may be exposed: rotate `AUTH_SECRET`, SMS/provider credentials, Razorpay keys/webhook secret in the secret manager, invalidate/monitor sessions, keep `RAZORPAY_LIVE_APPROVED=false` until review complete.
4. For production data restore, require explicit owner approval and a verified backup. Test restore on staging/test DB first.

## 3. Code rollback (preferred for application regressions)

### 3.1 Backend
1. Gracefully stop new backend process; keep database untouched.
2. Redeploy previous known-good backend build/configuration and environment (same TLS/proxy loopback `127.0.0.1:4001` topology).
3. Verify `/api/health` reports `ok:true`, expected `dbName`, `ready:true`; confirm no startup/index errors.
4. Smoke test: bootstrap, public search/inventory policy, customer login/registration, owner/driver/staff RBAC denials, booking lock/pay-at-boarding, payment status/webhook endpoint reachability, legal/SEO public endpoints.

### 3.2 Frontend
1. Repoint static host/CDN to previous known-good build artifact (atomic deployment/rollback or previous release directory).
2. Confirm real public origin, SPA rewrites, CSP/HSTS/static headers, service worker/cache invalidation if applicable.
3. Smoke test home/search, checkout popups, My Bookings/cancellation, legal pages, canonical/OG/sitemap/robots.

### 3.3 Additive index handling
- Application changes are additive optional fields/indexes. If a newly added index blocks writes and rollback requires removing it, only drop indexes added by this release **after** confirming they did not exist in pre-release backup index metadata and with explicit approval:
  - owner/driver indexes added in `01_BACKEND/Database/mongo.ts` `INDEX_SPECS` (e.g., `buses.owner_id`, `routes.owner_id`, `users.owner_id`, `buses.driver_user_id`);
  - booking/payment idempotency supporting indexes;
  - active booking unique index `uq_bookings_trip_seat_active` only if it blocks writes and was confirmed added by this release.
- **Never drop pre-existing unique indexes** (`pk_*`, booking code/UTR/Razorpay payment ID, seat lock unique indexes) or collections/documents as part of a normal code rollback.
- If duplicate production rows block the active-booking unique index, resolve with business owner/change control; do not delete records to force index creation.

## 4. Database backup and restore

### 4.1 Verified backups from prior audit turn (reference)
- Main test/read-only backup: `C:\Users\Aksha\AppData\Local\Temp\opencode\jt-backups\jharkhand_tourist_2026-12-22T06-08-46-643Z` — manifest present, 55 files (prior counts: 27 collections, 221 docs, 66 security events, 3 users, 0 bookings, 4 buses, 10 locations, 16 routes, 112 trips).
- Test DB backup: `...\jharkhand_tourist_test_2026-12-22T06-08-46-550Z` — manifest present, 55 files.
- Earlier folder `...\jharkhand_tourist_test_2026-12-22T06-07-58-790Z` **lacks a manifest and must not be used**.
- These are prior-turn references, not a substitute for a fresh production backup immediately before any deployment/restore. Backups contain sensitive data; keep them outside the repo with restricted access, never print/commit contents.

### 4.2 Taking a fresh backup (trusted machine, approved environment)
```powershell
npx tsx 01_BACKEND/Database/backupMongo.ts --out="C:\secure-backup-path\jharkhand_tourist_<timestamp>"
```
- For disposable test DB only, add `--test`; never point test tooling at production accidentally.
- Verify `manifest.json` SHA-256 hashes, collection document counts, and index metadata; store securely.
- Tooling: `01_BACKEND/Database/backupMongo.ts` writes canonical EJSON NDJSON per collection, index metadata, SHA-256 manifest, redacts URIs and guards DB targeting. HTTP backup export is restricted to `super_admin` and may be redacted; prefer full logical CLI backup on a trusted machine.

### 4.3 Restore procedure (only if corruption requires data restore)
1. Stop all writers/app instances to affected DB; announce incident/maintenance.
2. Use a **verified** backup with manifest; verify hashes and counts before restore.
3. Restore first to a staging/test database copy and validate application startup/indexes/smoke tests.
4. For approved production restoration, restore canonical EJSON NDJSON per collection using MongoDB Database Tools (`mongoimport --uri=<target> --collection=<name> --file=<collection>.ndjson --drop`) in dependency-safe order, then recreate indexes from index metadata via application `initMongoIndexes()`/startup.
5. For partial incident recovery, restore only affected collections if dependency-safe; avoid overwriting unrelated data/Admin edits.
6. Validate document counts, users/security events (including expected 66 main-DB security events baseline where applicable), legal docs, bookings/payments/refunds, manifests, and application smoke tests.
7. Record restored collections/timestamps/approvals in audit log; communicate resolution.

## 5. Payment/refund incident recovery

- Keep Razorpay live blocked (`RAZORPAY_LIVE_APPROVED=false`) unless incident is after separately approved live activation.
- Do not delete payment orders/payments/bookings to "fix" state. Inspect `payment_orders`, payments/ledger, bookings and webhook event IDs.
- Verify webhook raw-body forwarding/signature secret; replay only safe test/provider retries through idempotent handler; duplicate event IDs must skip.
- For pending/failed payments: reconcile via server order status/endpoint and provider dashboard; do not mark paid/refunded without backend/provider confirmation.
- Cancellation/refund states must remain one of `not_applicable/pending/processing/processed/failed`; refund `processed` only after provider confirmation/webhook. If a live refund API call outcome is unknown, keep/restore `pending`/`processing` and reconcile with provider; never duplicate refund.
- Record all manual provider actions and IDs in incident log; require finance/owner approval for manual adjustments.

## 6. Post-rollback validation checklist

- [ ] `/api/health` ready with expected DB; no startup/index errors.
- [ ] Public bootstrap/search/policy behavior matches intended environment (production hides demo inventory unless approved).
- [ ] Customer register/login/OTP configured behavior; customer bookings/tickets readable.
- [ ] Owner/driver portals and staff RBAC boundaries (403 cross-role/cross-owner, scoped manifest/transitions).
- [ ] Booking lock/booking idempotency/seat conflict; payment test endpoint/webhook signature check; cancellation preview/refund state display.
- [ ] Frontend home/search/checkout/account/legal pages, security headers, real-origin canonical/OG/sitemap/robots.
- [ ] Backup/restore evidence and incident log completed; monitor logs/Atlas/security events for recurrence.

## 7. Communication and follow-up

- Notify business owner, operations/support and (if live payments involved) payment/finance owner with incident summary, affected time window/order IDs, customer impact and next update.
- Prepare customer-support guidance for affected bookings/refunds; do not claim refund completion without provider evidence.
- Complete root-cause analysis, add regression tests, update `docs/TEST_RESULTS.md`/runbooks, and require fresh staging/full regression before re-deploying.

## 8. Current status

- **Production rollback/restore drill:** **NOT EXECUTED**; production data was not modified and production deployment remains **BLOCKED** pending approvals.
- **Staging candidate:** approved staging deployments should rehearse backup/restore and code rollback using non-production DB/artifacts before any production go-live.
