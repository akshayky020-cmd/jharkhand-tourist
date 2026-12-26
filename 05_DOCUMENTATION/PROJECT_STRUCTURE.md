# Jharkhand Tourist — Project Structure Guide

This project is organized with a standalone **Backend**, a **Frontend** containing both the customer site and Admin Panel, **Shared types**, and **Documentation** in numbered top-level directories, while runtime configuration, data, uploads, and build entry files remain at the project root.

## Directory Overview

```text
PROJECT_ROOT/
├── 01_BACKEND/
│   ├── Authentication/
│   │   └── auth.ts                # HMAC-SHA256 session tokens, RBAC guards, password hashing, audit/security logging
│   ├── Config/
│   │   ├── bootstrap.ts           # Loads backend .env early
│   │   ├── constants.ts           # Port 4001 / 5174 and booking constants
│   │   ├── cors.ts                # CORS origin whitelist for 127.0.0.1:5174
│   │   ├── environment.ts         # Backend env & MongoDB URI validation
│   │   └── portManager.ts         # Strict port binding & single-instance lock
│   ├── Database/
│   │   ├── db.ts                  # Shared upload/data paths and seat-layout helpers
│   │   ├── mongo.ts               # MongoDB Atlas client, collections, indexes
│   │   ├── queries.ts             # Trip search, seat availability, seat pricing, bus/route/booking mappers
│   │   ├── legalPoliciesSeed.ts   # Default 22 Indian-compliance legal, travel, and customer policy documents
│   │   ├── translations.ts        # Multi-language dictionary across 16 Indian languages
│   │   └── verifyMongo.ts         # MongoDB Atlas verification script
│   ├── Middleware/
│   │   └── security.ts            # Security headers, CORS guard, rate limiting, error handler
│   ├── Repositories/
│   │   ├── otp.ts                 # OTP repository
│   │   └── users.ts               # Users repository
│   ├── Routes/
│   │   ├── index.ts               # API router registration
│   │   ├── publicRoutes.ts        # Public search, bootstrap, legal, coupons, support routes
│   │   ├── authRoutes.ts          # Customer & admin auth routes
│   │   ├── bookingRoutes.ts       # Booking, payment, upload, notification routes
│   │   └── adminRoutes.ts         # Admin dashboard API routes
│   ├── Services/
│   │   ├── authSecurityService.ts # Lockout, login history, notifications
│   │   ├── legalService.ts        # Legal CMS & versioning service
│   │   ├── mediaService.ts        # Upload validation & booking code helpers
│   │   ├── settingsService.ts     # Settings, gateways, QR, CMS, SEO, Razorpay config
│   │   └── tripService.ts         # Trip search & coupon discount helpers
│   ├── Server/
│   │   └── server.ts              # Express API-only server entrypoint (port 4001)
│   └── Types/
│       └── domain.ts              # Backend domain & API TypeScript interfaces
│
├── 02_FRONTEND/
│   ├── Admin/
│   │   ├── Dashboard/             # Dedicated /admin portal shell and section router
│   │   ├── Sections/              # Existing admin feature sections
│   │   ├── Types/                 # Admin navigation, permissions, and report types
│   │   └── Legacy_Unused/         # Preserved unimported legacy components
│   ├── Assets/images/             # Bus coach & hero JPEG assets (served at /src/assets/images/* in dev & prod)
│   ├── Components/                # Public UI: SeatMap, BusDetailModal, AuthModal, TicketCard, CustomerAccountView, LegalPageView, SupportChannelsModal
│   ├── Context/
│   │   └── AppContext.tsx         # Global settings, translations (t), user session, CMS, legal docs, and modal state
│   ├── Entry/
│   │   ├── main.tsx               # React root mount
│   │   └── App.tsx                # Customer storefront and lazy /admin portal
│   ├── Hooks/
│   │   ├── useApp.ts              # AppContext hook export
│   │   └── useDocumentSeo.ts      # Dynamic document title, meta tags & JSON-LD structured data hook
│   ├── Pages/
│   │   ├── AdminPage.tsx          # Lazy Admin portal page wrapper
│   │   ├── BookingsPage.tsx       # Customer bookings & account page wrapper
│   │   ├── RoutesPage.tsx         # Intercity routes directory page
│   │   └── SupportPage.tsx        # Passenger support desk page
│   ├── Services/
│   │   ├── api.ts                 # apiFetch client with Bearer token + cookie credentials & guest session ID
│   │   ├── ticketPdf.ts           # Client-side QR code generation and jsPDF digital ticket export
│   │   └── types.ts               # Frontend DTO TypeScript interfaces
│   └── Styles/
│       └── index.css              # Tailwind CSS v4 import, font tokens, tabular-nums, and .deck-scrollbar
│
├── 05_DOCUMENTATION/              # Architecture, backend, frontend, and database documentation
├── data/                          # Local runtime secrets only; no database files
├── uploads/                       # Uploaded payment proof screenshots & admin bus/banner media (/uploads/*)
├── public/                        # Static public directory served directly by Vite
├── index.html                     # Root HTML entrypoint (/02_FRONTEND/Entry/main.tsx)
├── package.json                   # Scripts: dev:backend (4001), dev:frontend (5174), build, lint
├── tsconfig.json                  # TypeScript configuration
└── vite.config.ts                 # Vite + React + Tailwind v4 + /api proxy to 127.0.0.1:4001 (port 5174)
```

## Key NPM Commands

- `npm run dev:backend` — Starts the API-only Express server on port `4001` (`http://127.0.0.1:4001`).
- `npm run dev:frontend` — Starts the customer frontend and `/admin` portal on port `5174` (`http://127.0.0.1:5174`).
- `npm run build` — Bundles frontend assets into `dist/` and copies `02_FRONTEND/Assets` to `dist/src/assets`.
- `npm run start` — Starts production Node server (`NODE_ENV=production node 01_BACKEND/Server/server.ts`).
- `npm run lint` — Runs strict TypeScript typechecking (`tsc --noEmit`).
