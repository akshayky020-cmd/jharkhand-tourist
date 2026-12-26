# Migration, Backup and Rollback Plan

This plan is written for the existing MongoDB Atlas logical schema. It is additive: no production records are deleted or rewritten by application migration code.

## 1. Pre-change safety (required before production work)

1. **Do not run destructive commands** and do not point the app at production until approval is recorded.
2. Keep test and production databases separate (`MONGODB_TEST_URI` must contain a test database name).
3. Create a fresh read-only logical backup of production before deployment:

   ```powershell
   npx tsx 01_BACKEND/Database/backupMongo.ts --out="C:\secure-backup-path\jharkhand_tourist_<timestamp>"
   ```

   For the test DB only, add `--test`. The tool writes canonical EJSON NDJSON per collection, index metadata and a SHA-256 manifest; it never prints connection URIs.
4. Verify the manifest (`manifest.json`) hashes and confirm collection/document counts. Store the backup outside the repo with restricted access.
5. Confirm the Atlas cluster is a replica set (transactions require MongoDB transactions; Atlas supports them). Confirm the application user has least privilege for its database (readWrite on that DB, plus index creation during rollout; no cluster-admin in the app runtime after setup).
6. Record current backend build/commit and frontend build artifact. Confirm the backup path is included in the deployment checklist.

## 2. Additive schema/index changes

Application startup calls `initMongoIndexes()` on the target database. Changes in this task are additive optional fields and indexes:
- `buses.owner_id`, `routes.owner_id`, `users.owner_id`, `trips`/bus `driver_user_id`, `users.role` values `bus_owner` / `driver`.
- Indexes for owner/driver lookups (e.g. `buses.owner_id`, `routes.owner_id`, `users.owner_id`, `buses.driver_user_id`).
- Booking/payment idempotency fields and supporting indexes; active booking unique index `uq_bookings_trip_seat_active` on `(trip_id, seat_numbers)` with partial filter on active booking statuses.
- Existing unique indexes on booking code, Razorpay payment ID, UTR and seat locks are preserved.

Potential issue: creating a unique index fails if existing production rows violate it. Inspect/duplicate-check any conflicting records in a staging copy first. Do not delete production records to force an index; resolve with the business owner.

## 3. Rollout steps (after explicit approval)

1. Announce maintenance window and ensure no destructive actions are running.
2. Take and verify a fresh production backup (section 1).
3. Build frontend (`npm run build`) with the production `VITE_API_BASE_URL`; deploy static output to the approved host with security headers configured.
4. Deploy backend artifacts. Set production env per `docs/DEPLOYMENT_GUIDE.md`; keep `RAZORPAY_LIVE_APPROVED=false`, `ALLOW_DEMO_DATA=false` for the initial non-live cutover.
5. Start backend once to initialize additive indexes, then confirm `/api/health` returns `ok: true` with the expected production `dbName` and inspect logs for index failures.
6. Smoke test: bootstrap, public search (expect real inventory only), customer login/OTP behavior, owner/driver login/authorization denial checks, one controlled low-risk booking in a non-live mode, cancellation path, admin audit logs.
7. Only after payment sandbox/hosted checkout + webhook verification and explicit approval, set live Razorpay env/approval flags and test a small real transaction per approval policy.

## 4. Rollback

### A. Code rollback (preferred for web/app issues)
1. Stop new backend gracefully; keep the database (no destructive changes were made).
2. Redeploy previous backend build/configuration and previous static frontend artifact.
3. If a newly added index must be removed because it blocks writes, drop **only** indexes added by this release after confirming they did not exist before (check backup index metadata):
   - owner/driver indexes added in this release (names in `01_BACKEND/Database/mongo.ts` `INDEX_SPECS`)
   - idempotency indexes added in this release
   - Keep pre-existing unique indexes (`pk_*`, booking code/UTR/Razorpay indexes, seat lock unique indexes).
   Index drops are non-destructive to documents but require approval and a verified backup.
4. Do not drop collections or delete bookings/users as part of a code rollback.

### B. Data restore (only if data corruption is detected)
1. Stop all writers to the affected database.
2. Use a **verified** EJSON NDJSON backup and test the restore on a staging/test database first.
3. For controlled collection restoration, import canonical EJSON NDJSON per collection with the MongoDB Database Tools (`mongoimport --uri=<target> --collection=<name> --file=<collection>.ndjson --drop`) in dependency-safe order, then recreate indexes from index metadata via the application startup/`initMongoIndexes()`.
4. Validate document counts, users/security/audit counts, bookings, payments, and manifest hashes. Never print or commit connection URIs or backup contents.
5. Record all restored collections and timestamps in the audit log. Production data restore requires explicit user approval.

## 5. Test environment cleanup
The disposable test database contains verification users/bookings/trips. It is not production. Do not copy test users, credentials or data into production.
