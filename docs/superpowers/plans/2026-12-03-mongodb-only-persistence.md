# MongoDB Atlas-Only Persistence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Replace every active SQLite/SQL persistence path with MongoDB Atlas while keeping existing API routes and frontend workflows working.

**Architecture:** Keep `mongo.ts` as the single MongoDB connection and typed-collection layer. Add domain repositories, convert existing API and authentication code to asynchronous Mongo operations, then remove SQLite startup and all SQL call sites in a final cutover. MongoDB connection failure is fatal; there is no fallback.

**Tech Stack:** Node.js 22.5+, TypeScript, Express 4, MongoDB Node driver 7, `node:test`/`tsx`, Vite.

**Spec:** `docs/superpowers/specs/2026-12-03-mongodb-only-database-design.md`

## Global Constraints

- Preserve existing endpoint paths, response structures, authentication behavior, and application features.
- MongoDB Atlas is the only application database; MongoDB connection and indexes must be ready before the server listens.
- Never store raw OTPs or gateway credentials in MongoDB. OTP values are hashed; gateway credentials come from environment variables.
- Do not modify real MongoDB data during tests. Integration tests require a separate `MONGODB_TEST_URI` whose database name ends in `_test`; clean up only test records by exact IDs.
- Never initiate real payments or refunds. Payment integration checks use sandbox mode only.
- Do not edit actual `.env` files or print credentials. Preserve valid process environment values over dotenv values.
- Keep uploaded files and browser storage unchanged.
- The prior SQLite database file is gone; there is no SQLite dataset to migrate or restore.
- This workspace is not a Git repository; do not claim a Git checkpoint or create commits.

## Review Focus

- Missing, malformed, or conflicting Mongo URI must fail startup without logging credentials or creating a SQLite file. Test through startup in an isolated temporary working directory.
- Duplicate normalized user email/phone must be rejected by Mongo unique indexes and API validation. Test repository and registration paths.
- Two concurrent requests for the same trip seat must not both create confirmed bookings; expired locks must not block later requests. Test concurrent reservations and expiry.
- Replayed payment webhook event IDs must not apply payment/refund transitions twice, including when a replay has a conflicting payload. Test duplicate and conflicting delivery.
- Gateway secrets must be absent from Mongo documents and all admin/frontend responses. Test saved settings, environment-only resolution, and API responses.

---

## File Structure

- Modify `01_BACKEND/Database/mongo.ts` for required connection, typed collections, indexes, counters, and ping.
- Create `01_BACKEND/Database/Repositories/authRepository.ts`, `catalogRepository.ts`, `bookingRepository.ts`, `paymentRepository.ts`, and `adminRepository.ts` for asynchronous persistent operations by domain.
- Create `01_BACKEND/Database/seedMongo.ts` for idempotent Mongo defaults that replace SQLite seed execution without overwriting existing documents.
- Keep pure mapping/validation helpers in `01_BACKEND/Database/queries.ts` or move them to `01_BACKEND/Database/domainHelpers.ts`; no persistence belongs in these helpers.
- Modify `01_BACKEND/Authentication/auth.ts` and `01_BACKEND/Server/server.ts` to consume repositories and make route/middleware operations asynchronous.
- Modify `03_ADMIN_PANEL/Sections/AdminFinanceSection.tsx` for environment-managed gateway secrets and `03_ADMIN_PANEL/Sections/AdminWebsiteStaffSection.tsx` for Mongo export downloads.
- Modify `01_BACKEND/Database/db.ts` only as needed during migration; remove it only after its remaining pure helpers and all call sites are accounted for.
- Delete `01_BACKEND/Types/node-sqlite.d.ts` only after no active `node:sqlite` type or runtime import remains.
- Add repository and API tests under `01_BACKEND/Database/` and `01_BACKEND/Server/`; extend `01_BACKEND/Authentication/auth.test.ts` only for behavior it owns.
- Modify `package.json` test scripts and `.env.example` files only as required. Never edit actual `.env` files.
- Leave `03_ADMIN_PANEL/Legacy_Unused/AdminBookingsAndCms.tsx` untouched; it is not an active route/component.

## Task 1: Require MongoDB at startup and make health accurate

**Files:**
- Modify: `01_BACKEND/Database/mongo.ts`
- Modify: `01_BACKEND/Server/server.ts`
- Modify: `01_BACKEND/Database/verifyMongo.ts`
- Modify: `package.json`
- Test: `01_BACKEND/Database/mongo.test.ts`
- Test: `01_BACKEND/Server/startup.test.ts`

**Interfaces:**
- Use existing `connectMongo(): Promise<Db>`, `pingMongo(): Promise<{ ok: boolean; dbName: string; latencyMs: number }>`, `initMongoIndexes()`, and `closeMongo()`.
- Add an explicit URI override for tests: `connectMongo(uriOverride?: string): Promise<Db>`. Production startup calls it with no argument; integration tests pass only `MONGODB_TEST_URI`.
- Export the Express app without starting it on import; `start()` connects, pings, initializes indexes, and only then listens.
- Health response includes `database: "mongodb"`, provider, connection state, and readiness; it performs a live ping and never returns ready when ping fails.

- [ ] Add failing tests for absent/malformed URI, startup failure before listen, preservation of a pre-set valid environment URI, and no SQLite file creation in a temporary working directory.
- [ ] Run `npm test`; confirm the new targeted tests fail for the current fallback/SQLite startup behavior.
- [ ] Implement deterministic dotenv precedence, sanitized connection errors, mandatory connect/index initialization, and live Mongo health/readiness. Remove startup’s user-sync call.
- [ ] Run `npm test` and `npm run lint`; confirm URI failures are explicit and no credential appears in captured output.
- [ ] Run `npm run test:mongodb` only when `MONGODB_TEST_URI` is configured and guarded as a separate `_test` database; verify actual ping and index access.

## Task 2: Move users, authentication, sessions, and security records to MongoDB

**Files:**
- Create: `01_BACKEND/Database/Repositories/authRepository.ts`
- Modify: `01_BACKEND/Authentication/auth.ts`
- Modify: `01_BACKEND/Server/server.ts` authentication, profile, and admin-user routes
- Test: `01_BACKEND/Database/authRepository.test.ts`
- Test: `01_BACKEND/Authentication/auth.test.ts`

**Interfaces:**
- Add `findUserById(id: number): Promise<UserDoc | null>`, `findUserByIdentifier(identifier: string): Promise<UserDoc | null>`, `insertUser(user: UserDoc): Promise<void>`, and `updateUser(id: number, patch: Partial<UserDoc>): Promise<boolean>`.
- Add repository operations for OTP issue/verify, login attempts/history, session create/revoke/list, and security events; all return promises and use existing document types from `mongo.ts`.
- Change `getUserById`, `createSessionForUser`, `revokeSessionById`, `revokeAllUserSessions`, and authentication middleware to asynchronous Mongo-backed operations while preserving token/cookie response behavior.

- [ ] Add failing tests for customer registration/login, admin login, profile/password updates, existing bcrypt and legacy scrypt hashes, expired/attempt-limited hashed OTPs, session revocation, and duplicate normalized email/phone.
- [ ] Run `npm test`; confirm repository-dependent cases fail before the Mongo implementation.
- [ ] Implement the auth repository and update all customer/admin auth routes and middleware to use it; store only OTP hashes with expiry and attempt limits.
- [ ] Run `npm test` and the auth integration tests against the isolated Mongo test database; verify session and login/security records are in Mongo.

## Task 3: Move catalogs, trip search, seat locks, and bookings to MongoDB

**Files:**
- Create: `01_BACKEND/Database/Repositories/catalogRepository.ts`
- Create: `01_BACKEND/Database/Repositories/bookingRepository.ts`
- Modify: `01_BACKEND/Database/queries.ts`
- Modify: `01_BACKEND/Server/server.ts` catalog, trip, booking, and cancellation routes
- Test: `01_BACKEND/Database/catalogRepository.test.ts`
- Test: `01_BACKEND/Database/bookingRepository.test.ts`

**Interfaces:**
- Add async catalog functions for location/bus/route/trip reads and trip search, preserving existing route filters and mapped response shapes.
- Add `reserveSeats(input, session?): Promise<BookingDoc>` and `releaseSeatLocks(input): Promise<void>`; use unique trip/seat indexes and Mongo transactions for the booking state change.
- Replace `cleanExpiredLocks()` with query-time expiry checks and a Mongo TTL index; correctness must not depend on the asynchronous TTL monitor.
- Keep `mapLocation`, `mapBus`, `mapRoute`, `mapBooking`, fare calculations, and trip snapshot shapes compatible with current API responses.

- [ ] Add failing tests for trip search filters, fare/snapshot mapping, unavailable seats, seat-lock expiry, competing reservations, and cancellation state.
- [ ] Run the targeted database tests and confirm they fail before implementation.
- [ ] Implement Mongo reads/writes and transaction-safe booking/seat-lock operations; keep existing route inputs and outputs.
- [ ] Run `npm test`, `npm run lint`, and booking/catalog integration tests against the isolated Mongo database; assert that only one concurrent seat reservation succeeds.

## Task 4: Move payment persistence, gateway settings, and backup download to MongoDB

**Files:**
- Create: `01_BACKEND/Database/Repositories/paymentRepository.ts`
- Modify: `01_BACKEND/Database/mongo.ts` payment and webhook indexes as needed
- Modify: `01_BACKEND/Server/server.ts` payment, order, webhook, QR, refund-status, and backup routes
- Modify: `03_ADMIN_PANEL/Sections/AdminFinanceSection.tsx`
- Modify: `03_ADMIN_PANEL/Sections/AdminWebsiteStaffSection.tsx`
- Modify: `.env.example` and `01_BACKEND/.env.example` only for documented variable names
- Test: `01_BACKEND/Database/paymentRepository.test.ts`
- Test: `01_BACKEND/Server/paymentRoutes.test.ts`

**Interfaces:**
- Add repository methods for creating/finding payment orders, recording payment state, storing webhook event IDs, updating QR/refund status, and listing transaction history.
- Payment state transitions accept an optional Mongo `ClientSession`; webhook event IDs have a unique index and duplicate delivery is idempotent.
- Resolve Razorpay credentials from existing `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` variables. Resolve custom-gateway values from `CUSTOM_GATEWAY_API_KEY`, `CUSTOM_GATEWAY_API_SECRET`, and `CUSTOM_GATEWAY_WEBHOOK_SECRET`; no secret is persisted or returned.
- Keep `GET /api/admin/backup` and its button, but stream `application/x-ndjson`: a versioned metadata line followed by `{ collection, document }` lines. Update the active admin filename and success message to `.jsonl`. Do not create a temporary database file.

- [ ] Add failing tests for order creation records, signature verification, duplicate/malformed/conflicting webhooks, payment/refund status transitions, QR updates, gateway-secret absence from Mongo and admin responses, and JSONL export authorization/content.
- [ ] Run targeted payment tests and confirm duplicate events are not yet idempotent and the backup endpoint remains SQLite-backed.
- [ ] Implement Mongo transaction/idempotency paths, environment-only secret resolution, masked admin status, and streaming JSONL export; retain sandbox-only provider calls in tests.
- [ ] Update the active admin finance UI so secret fields are clearly deployment-managed and never submitted or displayed as raw values.
- [ ] Run payment/backup route tests and verify no real payment or refund request is made.

## Task 5: Move remaining admin, settings, and policy persistence and seed Mongo safely

**Files:**
- Create: `01_BACKEND/Database/Repositories/adminRepository.ts`
- Create: `01_BACKEND/Database/seedMongo.ts`
- Modify: `01_BACKEND/Server/server.ts` admin/CMS/support/notification/legal/policy/settings routes
- Modify: `01_BACKEND/Database/db.ts`
- Test: `01_BACKEND/Database/adminRepository.test.ts`
- Test: `01_BACKEND/Database/seedMongo.test.ts`

**Interfaces:**
- Add async repository methods for settings, CMS/SEO, coupons, notifications, support tickets, audit logs, reviews, languages, legal documents/versions, and policy acceptances.
- Add `seedMongoDefaults(): Promise<void>`; use `$setOnInsert` and existing IDs so startup never overwrites existing Mongo documents.
- Reuse existing `CollectionTypeMap`, collection accessors, and index definitions in `mongo.ts`.

- [ ] Add failing tests for each repository’s CRUD/list filters and idempotent seeding that leaves pre-existing Mongo records unchanged.
- [ ] Run the targeted tests and confirm SQL-backed code still fails the new repository assertions.
- [ ] Implement the admin repositories and safe seed path; update corresponding server routes without changing response shapes.
- [ ] Run the admin/policy integration tests against the test database and verify no existing document is overwritten.

## Task 6: Remove SQLite execution paths and run final regression checks

**Files:**
- Modify: `01_BACKEND/Server/server.ts`
- Modify or delete after call-site audit: `01_BACKEND/Database/db.ts`
- Modify: `01_BACKEND/Database/queries.ts`
- Modify: `01_BACKEND/Authentication/auth.ts`
- Delete only when unused: `01_BACKEND/Types/node-sqlite.d.ts`
- Modify: `package.json`
- Test: all new repository/route/startup tests

**Interfaces:**
- All route handlers and middleware use the async repository methods from Tasks 2–5.
- Startup performs `connectMongo()`, `pingMongo()`, `initMongoIndexes()`, and `seedMongoDefaults()` before listening; no SQLite module is imported.

- [ ] Run a source inventory for `node:sqlite`, `DatabaseSync`, SQL execution, `initSchema`, `seedInitialData`, `syncMongoUsersWithSqlite`, and SQLite backup code; record every remaining occurrence and determine whether it is active or legacy-unused.
- [ ] Remove active SQLite imports, schema/seed execution, SQL calls, fallback/sync paths, and `.db` backup generation. Preserve unrelated file, upload, and browser-storage operations.
- [ ] Delete the SQLite type shim only after type checking confirms it is unused; do not remove unrelated packages or files.
- [ ] Run `npm test`, `npm run lint`, and `npm run build`.
- [ ] Run the no-URI startup test in a disposable working directory; verify it exits nonzero, does not listen, and does not create `data\jharkhand_tourist.db`.
- [ ] Run the final `npm run test:mongodb` suite only against the separate `_test` database; verify health, auth, booking, payment, admin, and export behavior.
- [ ] Repeat the source/file scan and confirm no active SQL persistence, fallback, dual sync, or SQLite file recreation remains.

## Handoff notes

This plan is sequential because `server.ts`, `auth.ts`, and shared persistence helpers are used across multiple domains. Prefer native execution in one workspace to avoid conflicting edits. Do not start implementation until the user approves this plan. Live Atlas and integration verification remain blocked until the user configures `MONGODB_URI` and a separate `MONGODB_TEST_URI` locally.
