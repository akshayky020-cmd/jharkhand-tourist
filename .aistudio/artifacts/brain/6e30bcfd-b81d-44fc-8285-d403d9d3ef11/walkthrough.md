# Security Summary

During the **Complete Security Hardening, Login Protection & Full Application Testing** pass on the **Jharkhand Tourist** All India Bus Booking & Travel Platform, all existing public features, bookings, payment/QR configurations, and SQLite database records were preserved while targeted authentication, authorization, HTTP header, upload, mass-assignment, and Super Admin security monitoring protections were implemented.

## Key Hardening & Fixes Applied

1. **Stateful Server Sessions, Portal Isolation & Instant Revocation (`server/db.ts`, `server/auth.ts`, `server.ts`, `AdminWebsiteStaffSection.tsx`)**
   - Added SQLite `user_sessions` tracking (`session_id`, `user_id`, `role`, `portal`, `ip_address`, `user_agent`, `expires_at`, `revoked_at`).
   - Enforced strict **portal separation**: customer sign-ins issue `portal: 'customer'` tokens (7-day TTL), while `/api/admin/auth/login` issues `portal: 'admin'` tokens (12-hour TTL). `requireAdmin` and `requireAdminPermission` reject customer-portal tokens on `/api/admin/*` with HTTP `403` and log critical `UNAUTHORIZED_ADMIN_ACCESS` events.
   - Sign-out (`/api/auth/logout`, `/api/admin/auth/logout`), password changes (`/api/auth/change-password`), customer OTP password resets (`/api/auth/password/reset`), staff deactivation or role/permission updates (`PATCH /api/admin/users/:id`), and manual Super Admin revocations (`POST /api/admin/sessions/:sessionId/revoke`) revoke sessions immediately in SQLite and clear the `HttpOnly` `jt_session` cookie.
   - Updated `AdminWebsiteStaffSection.tsx` so changing an admin password stores the freshly rotated session token in client memory without dropping the active session.

2. **Brute-Force Lockouts, Progressive Delays & Password Hardening (`server.ts`, `server/auth.ts`, `AuthModal.tsx`, `AdminWebsiteStaffSection.tsx`)**
   - Added persistent SQLite `login_attempts` tracking with progressive response delays and temporary account lockouts after 5 consecutive failed logins (10 minutes for customers; 15 minutes for admin/staff) returning HTTP `429` with `Retry-After`.
   - Enforced strong password rules (`validateStrongPassword`: 8–128 characters requiring uppercase, lowercase, and numeric characters while blocking common weak passwords) across registration, staff creation, password change, and OTP password reset, matching frontend validation in `AuthModal.tsx` and `AdminWebsiteStaffSection.tsx`.
   - Added a 30-second per-phone resend cooldown on `/api/auth/otp/send` and invalidated previous unused OTP codes for the same phone whenever a new OTP is issued.
   - Added **Customer Password Reset via OTP** (`POST /api/auth/password/reset` and "Forgot Password? Reset via OTP" flow in `AuthModal.tsx`) while strictly blocking (`403`) public OTP resets against any staff or admin account.

3. **HTTP Security Headers, Strict Origin & Upload Hardening (`server.ts`, `server/db.ts`)**
   - Disabled `X-Powered-By`, configured `trust proxy`, added `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, HTTPS-conditional `Strict-Transport-Security`, and `Content-Security-Policy` (supporting `script-src 'self'` in production builds and AI Studio framing).
   - Tightened CORS origin handling and added a cross-origin mutation check blocking state-changing `/api/*` requests with mismatched `Origin` headers (HTTP `403`, excluding server-to-server payment webhooks).
   - Added binary magic-byte verification (`PNG`, `JPEG`, `WEBP`) to `/api/admin/upload-photo` to block disguised script/text uploads, and added explicit allowed-field whitelists to `saveSettings`, `saveWebsiteCms`, and `saveSeoSettings` to prevent mass-assignment.
   - Preserved all existing payment gateway, Razorpay, QR payment, and UPI routes and components untouched per strict freeze constraints.

4. **Super-Admin-Only Security Activity Monitoring (`server.ts`, `adminTypes.ts`, `AdminDashboard.tsx`, `AdminWebsiteStaffSection.tsx`)**
   - Added SQLite `security_events` table logging structured non-sensitive events (failed logins, account lockouts, unusual admin IP logins, high-rate IP activity, blocked admin/staff reset attempts, privilege updates, and session revocations) without storing passwords, hashes, OTPs, or tokens.
   - Exposed `/api/admin/security-events`, `/api/admin/sessions`, and `/api/admin/sessions/:sessionId/revoke` strictly under `requireAdmin(['super_admin'])`, and gated the **Security Activity** console in `AdminDashboard.tsx` exclusively to `super_admin` users.

5. **Dependency Security Audit**
   - `npm audit --json` reported **0 vulnerabilities** (`info: 0, low: 0, moderate: 0, high: 0, critical: 0`).

---

## PoC Verification

All checks below ran live against `http://localhost:3000` after `npm run build`, `npm run lint`, and dev server restart, with all existing database rows preserved (`users: 5, bookings: 2, trips: 40, buses: 4, routes: 5`) and temporary test records cleaned up afterward:

- **Build & Type Check**: `compile_applet` (`vite build`) and `lint_applet` (`tsc --noEmit`) passed with 0 errors; `dist/index.html` contains zero inline executable scripts.
- **Database Integrity**: `PRAGMA integrity_check` returned `ok` and `PRAGMA foreign_key_check` returned `0` violations.
- **Security Headers & Origin Protection**: Verified `X-Content-Type-Options: nosniff`, `Content-Security-Policy`, `Referrer-Policy`, `Permissions-Policy`, removal of `X-Powered-By`, HTTP `401` on cookie mutations missing `X-Requested-With`, and HTTP `403` on cross-origin state-changing requests with a foreign `Origin`.
- **Authentication, Lockout & Password Reset**:
  - Weak registration password rejected (`400`); strong registration issued `HttpOnly; Secure; SameSite=None` cookie (`200`).
  - Logout invalidated the session immediately (`GET /api/auth/me` returned `401`).
  - Five failed customer logins triggered temporary lockout (`429`) blocking even valid credentials until unlocked via verified OTP password reset (`200`), which invalidated prior sessions; duplicate OTP requests within 30 seconds returned `429`.
  - Password change (`POST /api/auth/change-password`) returned a rotated token (`200`) and invalidated the prior token (`401`).
- **Admin Separation, Privilege Boundaries & Session Revocation**:
  - Customer accounts were rejected at `/api/admin/auth/login` (`403`).
  - Public-portal staff tokens were blocked at `/api/admin/overview` (`403`).
  - Customer OTP password reset was blocked (`403`) when targeting a staff phone number.
  - Non-`super_admin` operator accounts were blocked (`403`) at `/api/admin/security-events` and `/api/admin/sessions`, and locked for 15 minutes (`429`) after 5 failed admin login attempts.
  - Super Admin manual revocation (`POST /api/admin/sessions/:sessionId/revoke`) immediately invalidated the target operator token (`401`).
- **Input, Magic-Byte Upload & Mass-Assignment Safety**: SQL injection test on `/api/trips/search` returned safe empty JSON (`200`), non-numeric `/api/admin/users/abc` returned `400`, spoofed PNG text payload on `/api/admin/upload-photo` failed magic-byte inspection (`400`), and extra keys submitted to `PATCH /api/admin/settings` were stripped prior to storage.
- **Functional Regression**: `/api/health`, `/api/bootstrap`, `/api/legal` (22 documents), `/admin`, `/api/admin/overview`, `/api/admin/bookings`, `/api/admin/buses`, and `/api/admin/routes` all returned HTTP `200`, with zero credentials, OTPs, hashes, or tokens present in `/api/admin/security-events`.
