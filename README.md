# Jharkhand Tourist

The customer website and Admin Panel run in Vite, while the Express backend runs independently as an API-only service. The Admin Panel is available at `/admin`; API endpoints use `/api`.

## Requirements

- Node.js 22.5 or later
- npm 10 or later

## Run locally

```powershell
npm install
npm run dev:backend
```

In a second terminal, start the customer and admin frontend:

```powershell
npm run dev:frontend
```

Open the customer website at <http://127.0.0.1:5174/> and the Admin Panel at <http://127.0.0.1:5174/admin>. The backend API and MongoDB Atlas health check are at <http://127.0.0.1:4001/api/health>.

MongoDB Atlas is the application's only database. Copy `.env.example` to `01_BACKEND/.env` and set `MONGODB_URI` to your Atlas connection string. The database name is taken from the URI path; the example uses `jharkhand_tourist`. Startup requires a reachable MongoDB connection and fails clearly if it is missing or unavailable; there is no local database or fallback. The health endpoint reports the provider, database name, and connection status.

Automated tests that require a database must use a separate `MONGODB_TEST_URI` targeting a database whose name contains `test`; production credentials are never used as a test fallback.

New and changed passwords are stored as bcrypt hashes. Existing scrypt hashes remain valid and are upgraded to bcrypt after a successful login. No password hashes are returned by user APIs.

## Production build

```powershell
npm run build
npm run start
```

The backend serves APIs only on the fixed local development port `4001`. `npm run build` creates the separate frontend bundle in `dist/`; host that bundle independently and set `VITE_API_BASE_URL` when the frontend and backend use different origins.

## Validation

```powershell
npm run lint
npm run build
npm run verify:mongodb
```

`npm run verify:mongodb` requires a valid `MONGODB_URI` in `01_BACKEND/.env`.
