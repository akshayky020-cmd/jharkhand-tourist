# Backend Architecture Guide

## Entry Point & Runtime
- **Main Server:** `01_BACKEND/Server/server.ts`
- **Dev Command:** `npm run dev:backend` (`tsx 01_BACKEND/Server/server.ts`)
- **Production Command:** `npm run start` (`NODE_ENV=production node 01_BACKEND/Server/server.ts`)
- **Port:** Binds only to `127.0.0.1:4001`. Startup fails clearly if port `4001` is occupied; it never switches ports.
- Express runs as an API-only service: it does not mount Vite middleware, serve frontend build files, or provide an SPA fallback. Unknown API and non-API routes return JSON `404` responses. Uploaded media remains available under `/uploads`.
- Run `npm run dev:frontend` separately for Vite on port `5173`; its `/api` and `/uploads` proxy target is fixed at `http://127.0.0.1:4001`.

## Authentication, Sessions & Security (`01_BACKEND/Authentication/auth.ts`)
- **Password Hashing:** `crypto.scryptSync` with random per-user 16-byte salt and `timingSafeEqual` verification.
- **Session Tokens:** HMAC-SHA256 signed payload tokens backed by the `user_sessions` MongoDB collection, sent via both HTTP-only cookies and Bearer headers (`Authorization: Bearer ...`).
- **Portal Isolation:** Separate `'customer'` (7-day TTL) and `'admin'` (12-hour TTL) session portals so customer sessions cannot elevate into `/admin`, and `/api/auth/send-otp` blocks public OTP password resets on staff/admin roles.
- **Role-Based Access Control (RBAC):** `requireAuth`, `requireAdmin(allowedRoles)`, and `requireAdminPermission(permission)` guard every privileged endpoint. Staff roles include `super_admin`, `admin`, `manager`, `booking_manager`, `payment_manager`, `support_staff`, and `operator`.
- **Audit & Security Telemetry:** `logAudit` and `logSecurityEvent` persist admin mutations, login attempts, failed auths, and session revocations.

## Core API Modules (`01_BACKEND/Server/server.ts`)
- **Public Catalog & Search:** `/api/bootstrap`, `/api/locations`, `/api/trips/search`, `/api/trips/:id`, `/api/coupons`, `/api/legal/:slug`.
- **Seat Locks & Double-Booking Prevention:** `/api/locks` validates seat existence against `seat_layout_json`, expires stale locks (`cleanExpiredLocks`), blocks already-booked or conflicting session locks with HTTP `409`, and binds temporary holds to `sessionId`.
- **Customer Account, Bookings & DPDP:** `/api/bookings`, `/api/bookings/:id/cancel`, `/api/bookings/:id/resubmit-qr`, `/api/bookings/:id/review`, `/api/account/*` (including DPDP personal data export, personal data deletion request, and permanent account deletion/anonymization).
- **Payments:** Server-side fare recalculation via `computeSeatsSubtotal`, Razorpay order creation & HMAC signature verification, plus UPI QR proof upload (`/api/uploads/payment-proof`) and manual admin verification queue (`/api/admin/qr-submissions`).
- **Admin Endpoints (`/api/admin/*`):** Protected CRUD for buses, routes, trips, seat holds, bookings, manual offline bookings, refunds, QR approvals, payment gateways, coupons, staff users, CMS/SEO, legal document versioning, and MongoDB JSONL backup export.
