# Database & Storage Guide

## Database

MongoDB Atlas is the only application database. The backend connects through the MongoDB Node.js driver using `MONGODB_URI`; startup fails if the URI is absent or the connection cannot be verified. Tests that require a database must use a separate `MONGODB_TEST_URI`.

The application has no local database file, SQL engine, SQLite fallback, or database synchronization path. MongoDB collections hold users, sessions, OTPs, catalog, trips, seat locks, bookings, payments, QR submissions, notifications, admin settings, legal documents, policy acceptances, and audit/security records.

## Supporting Storage

- Runtime secret files in `data/` are not databases.
- Uploaded QR screenshots, bus photos, and logos are stored in `uploads/` and served at `/uploads/*`.
- Browser storage is used only for frontend state/preferences; it is not the application database.

## Data Access

- `01_BACKEND/Database/mongo.ts` owns the MongoDB client, collection types, indexes, counters, connection lifecycle, and health ping.
- `01_BACKEND/Database/queries.ts` contains MongoDB-backed trip/catalog reads and API mapping helpers.
- `01_BACKEND/Server/server.ts` uses MongoDB collections for API persistence, including QR payment reviews and administrative operations.
- `01_BACKEND/Database/legalPoliciesSeed.ts` and `translations.ts` provide seed content; persistent records are stored in MongoDB.

## Backup

Administrators (`super_admin` / `admin`) can download a MongoDB collection export through `GET /api/admin/backup`. The response is newline-delimited JSON (`.jsonl`) and is streamed without creating a local database file.
