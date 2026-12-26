# MongoDB Atlas-Only Persistence Design

## Intent

Make MongoDB Atlas the only database used by the existing application while preserving its API contracts, frontend behavior, and application features. The previous SQLite file has already been deleted; no local database data is available to migrate.

## Goals

- Replace all persistent SQLite/SQL reads and writes across authentication, users, bookings, payments, settings, and supporting features with MongoDB operations.
- Require a verified MongoDB connection before the backend accepts requests; never fall back to SQLite.
- Preserve existing endpoint shapes, IDs where practical, and payment-provider sandbox behavior.
- Keep uploaded files and browser storage as their existing non-database storage mechanisms.
- Keep gateway credentials exclusively in environment variables; MongoDB stores non-secret configuration and status only.

## Non-goals and anti-goals

- No frontend redesign, API-breaking changes, real payment/refund requests, or edits to uploaded content.
- No migration of deleted SQLite records and no deletion of MongoDB data.
- No SQL compatibility shim, dual-write architecture, or silent database fallback.
- Do not put raw OTPs or payment credentials in MongoDB.

## Current state and constraints

- `server.ts` initializes SQLite schema and seeds at startup. Most persistence remains in `db.ts`/`auth.ts` and direct SQL in API routes.
- Mongo collection definitions and index specifications exist, but current server Mongo operations primarily cover users.
- The SQLite database file is absent. Startup must be changed so it cannot recreate it.
- The workspace’s root and backend `.env` files were absent in the previous audit. No MongoDB URI is available here for a real connection test. The user must configure it locally without sharing the value.
- The project is not a Git repository, so there is no Git checkpoint or branch-based rollback available.
- The user selected environment variables for payment secrets. Gateway secret updates therefore require a deployment/environment change and backend restart; secrets must not be stored in MongoDB or returned to the frontend.

## Approaches considered

1. **One-shot SQL-to-Mongo rewrite:** replaces every SQL operation in one large change. It can reach the target quickly but has high regression risk across the large authentication, booking, and payment surface.
2. **Domain-by-domain Mongo repositories, followed by one final cutover (recommended):** replace persistence behind the existing APIs in testable slices, preserve response structures, then remove SQLite startup and all SQL code only after every domain uses Mongo. This reduces debugging risk without shipping a dual-database final architecture.
3. **SQL compatibility layer over MongoDB:** rejected because arbitrary SQL joins, transactions, locks, and query semantics cannot be translated safely or maintainably.

## Proposed architecture

- Use the existing Mongo client module as the sole connection owner. Load configuration deterministically, validate the Mongo URI without logging it, connect and ping, initialize indexes, then listen. Connection or index failures prevent startup.
- Use typed collection/repository operations for all application persistence. Initially map each existing SQLite entity to its own Mongo collection and preserve existing identifiers and API mappings; avoid unrelated data-model redesign.
- Move auth users, OTP-verification state (hashed codes only), login attempts/history, sessions/revocation, and security events to Mongo.
- Move routes, trips, buses, seat locks, bookings, payments, payment orders, webhook events, QR payments, refunds/status, notifications, audit logs, support, coupons, reviews, languages, settings, legal documents, and policy acceptances to Mongo.
- Enforce required unique indexes and use Mongo sessions/transactions for multi-document booking/payment transitions. Seat locks and webhook event handling must be concurrency-safe and idempotent.
- Health/readiness must ping MongoDB and report provider, connected/disconnected, and ready/not-ready accurately without exposing URI details.
- Gateway secrets are read only from environment variables. Mongo stores non-secret gateway settings and secret-presence/status metadata. Admin responses stay masked; secret updates through the UI are not persisted and must direct operators to environment configuration.
- Keep uploads and browser storage unchanged; neither is an application database.
- Remove `node:sqlite`, schema/seed execution, SQL repositories, sync code, and database-file backup code only after call-site and test verification. Do not remove unrelated files or Mongo data.

## Testing and rollout

- Preserve existing unit tests and add focused tests for repository behavior, indexes, authentication, sessions, OTPs, booking concurrency, payment state, webhook idempotency, and health readiness.
- Use a separate, explicitly configured disposable test database (for example `MONGODB_TEST_URI`); never point integration tests at an unknown production database and never drop production collections.
- Verify all existing API contracts and frontend-facing response shapes. Use only payment-provider sandbox behavior; do not initiate real payments or refunds.
- Run a final source scan for active SQLite/SQL imports, schema creation, fallback/sync paths, and file recreation, plus tests/build.
- Live Atlas verification is blocked until a valid local URI and a separate test database URI are available. No current URI will be requested in chat.
- Preserve the project and any Mongo records. Since the old SQLite file is already deleted and Git is unavailable, code rollback must be handled through a reviewed change set and retained edits rather than a database restore.

## Acceptance criteria

- Backend startup fails clearly without a working MongoDB connection and never creates a SQLite database.
- Every persistent application API operation uses MongoDB; no active SQL persistence, fallback, or dual-store sync remains.
- Health reflects an actual MongoDB ping.
- Existing frontend/API behavior and payment/booking security invariants pass applicable tests.
- No real payment/refund is initiated, no MongoDB records outside the disposable test database are modified, and no unrelated project files are deleted.
