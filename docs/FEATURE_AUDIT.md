# Feature Audit — Jharkhand Tourist

**Date:** 2026-12-23  
**Method:** Existing source review, prior hardening evidence, plus fresh test-DB API/UI verification documented in `docs/TEST_RESULTS.md`. Status meanings: **PASS** = exercised in current audit/test harness; **PARTIAL** = implemented/preserved but not exhaustively re-tested; **NOT VERIFIED/BLOCKED** = external/provider-dependent or not supplied.

## 1. Customer-facing features

| Feature | Implementation / files | Status | Evidence / gaps |
|---|---|---|---|
| Home, search buses, routes, support pages | `02_FRONTEND/Entry/App.tsx`, public routes/services | **PASS (sampled)** | Search Ahmedabad→Bengaluru on test trip rendered result; home headings/meta/responsive checks passed. Legacy route/support page content not exhaustively re-tested. |
| Bus results, seat availability/locking | `BusDetailModal.tsx`, `SeatMap`, backend lock routes | **PASS** | Seat selection and lock flow exercised in browser; API E2E verified lock, conflict 409, cross-session preservation, booked-seat lock rejection. |
| Authentication (password login, registration, OTP, Google if configured) | `AuthModal`, `authRoutes.ts`, `auth.ts` | **PASS for password/registration; OTP flow unit/prod-guard tested** | Password login/registration exercised in UI; OTP expiry/replay/attempt tests pass; production OTP fails closed without SMS webhook. Real SMS/Google OAuth delivery **not verified**. |
| Customer account / My Bookings | `CustomerAccountView.tsx`, `TicketCard.tsx` | **PASS** | UI flow opened My Bookings, booking card, cancellation flow, and refund state display; noindex meta verified. |
| Booking checkout — pay at boarding | `BusDetailModal.tsx`, `bookingRoutes.ts` | **PASS (API E2E + prior UI)** | Pay-at-boarding booking succeeds atomically, idempotent retry returns same booking; cancellation shows Refund Not Applicable. |
| Booking checkout — online sandbox payment | `BusDetailModal.tsx`, `bookingRoutes.ts` | **PASS (sandbox lifecycle + simulated UI)** | Create-order/sign-checkout/verified booking/status reconciliation verified on test backend; sandbox UI simulation produced confirmed popup. Real hosted Razorpay Checkout with official test keys **NOT VERIFIED/BLOCKED**. |
| Booking confirmation popup | `BusDetailModal.tsx` (`booking-success-title`) | **PASS** | 33/33 UI checks: popup appears only after backend confirmed booking; shows confirmed status, booking ID/PNR, passenger, bus/name/registration, travel date/time, boarding/dropping, seats, payment amount/status; actions View My Ticket, Download Ticket PDF, Print Ticket, Go to My Bookings, Return to Home present and key actions exercised. |
| Payment Failed popup | `BusDetailModal.tsx` (`payment-issue-title`) | **PASS (fault-injected)** | Controlled sandbox sign-checkout 503 produced Payment Failed popup with reason, order reference, payment status, seat state, all five required actions. |
| Payment Verification Pending popup + reconciliation | `BusDetailModal.tsx`, `GET /api/payments/orders/:orderId/status` | **PASS (fault-injected + API)** | Controlled finalize failure produced pending popup with reason/references/seat state; Check Payment Status reconciled backend; Retry Booking Confirmation reused same payment reference/order and produced one confirmed booking. |
| Retry without duplicate bookings/charges | `BusDetailModal.tsx`, backend idempotency | **PASS (tested)** | Failed sign-checkout retry: 1 create-order, 1 booking POST. Pending confirmation retry: same payment ref, no additional order, only final booking created. API E2E verified idempotency and concurrent booking conflict. |
| Ticket PDF download / print / view | `ticketPdf.ts`, `TicketCard.tsx`, `BusDetailModal.tsx` | **PASS for view/PDF; Print invoked via existing action** | Clicking Download Ticket PDF produced `Ticket_JT-2026-416008.pdf`; View My Ticket closed popup and revealed ticket section; Print Ticket button exists/wired (headless browser native print dialog not visually verified). |
| Cancellation preview/confirmation | `CustomerAccountView.tsx`, `GET /api/bookings/:id/cancellation-preview` | **PASS** | Dialog shows confirmation warning, Booking ID, passenger, travel date, seats, cancellation charge (₹50 on ₹500), estimated refund (₹450), eligibility; Confirm Cancellation / Keep My Booking tested; Keep preserves booking, Confirm cancels. |
| Cancellation outcome & refund states | `CustomerAccountView.tsx`, `TicketCard.tsx`, `Services/bookingStatus.ts`, backend `refund_status` | **PASS** | Five refund states (`Refund Not Applicable`, `Refund Pending`, `Refund Processing`, `Refund Processed`, `Refund Failed`) derived/displayed; paid cancellation returned `CXL-<bookingCode>` and `pending` (not falsely processed); unpaid cancellation returned `not_applicable`/zero refund. |
| Booking/payment/cancellation feedback & disabled/loading states | Components above | **PASS for audited flows** | Submission locks/loading states, error/pending banners, modal actions verified in code and exercised UI. Other legacy forms not exhaustively audited. |
| Legal policy pages | `App.tsx`, legal API, `legalService.ts` | **PASS (test DB)** | 12 required topics covered; new Driver Responsibilities and Data Retention & Deletion render and return 200; mobile page no overflow; placeholders require legal review. |
| Notifications / alerts | Notification records/alerts in backend/frontend | **PARTIAL** | In-app alerts/support channels exist; external SMS/WhatsApp/email delivery provider integrations are not verified/configured. Production must not claim delivery until provider tested. |

## 2. Admin, owner and driver portals

| Feature | Files | Status | Evidence / gaps |
|---|---|---|---|
| Admin/operations login + portal separation | `auth.ts`, `adminRoutes.ts`, `AdminDashboard` | **PASS** | Staff plus owner/driver operations login returns `portal:'admin'`; `/api/auth/me` returns portal; staff APIs deny owner/driver (403). |
| Staff RBAC/admin permissions | `auth.ts`, `adminRoutes.ts` | **PASS (key roles/endpoints)** | Admin user creation, super_admin backup export restriction, staff role checks tested. Every legacy Admin screen/endpoint not exhaustively re-tested. |
| Admin management sections (users, fleet, routes, trips, bookings, payments, CMS/legal, settings, audit/security) | `02_FRONTEND/Admin/`, `adminRoutes.ts` | **PARTIAL** | Prior pass verified Admin UI trip/route/bus/seat editing and Admin manual booking transaction/409. Full section-by-section regression remains a staging checklist item. Legal CMS fallback behavior protected by unit test/API checks. |
| Bus Owner portal | `Admin/Operations/`, `operationsRoutes.ts` | **PASS (prior UI + API E2E)** | Overview, Buses, Routes, Trips, Bookings, Drivers; owner scoping/cross-owner isolation verified; create/edit forms previously rendered/verified. |
| Driver portal | `Admin/Operations/`, `operationsRoutes.ts` | **PASS (prior UI + API E2E)** | Assigned trip visibility, manifest access only assigned trips, Start Trip/Complete Trip valid transitions, invalid transition 409, driver cannot cancel trip. |
| Owner/driver cross-tenant isolation | `operationsRoutes.ts` | **PASS** | API E2E verified second-owner isolation and driver unassigned manifest denial. |

## 3. Backend/platform features

| Feature | Status | Evidence / gaps |
|---|---|---|
| MongoDB-only persistence & transactions | **PASS** | Unit tests confirm no SQL/SQLite fallback; booking/cancellation transaction behavior E2E tested; test DB disposable. Production DB untouched. |
| Booking idempotency, seat uniqueness, concurrency | **PASS** | Idempotent replay, concurrent one-success/one-409, unique active seat index test coverage. |
| Refund webhook reconciliation | **PASS (server sandbox/test harness)** | Invalid signature 400, `payment.captured` accepted, duplicate event skipped, refund statuses updated; real provider webhook not verified. |
| Backup/restore tooling | **PASS (prior backup evidence)** | Verified main/test backups with manifests (55 files each) under restricted temp path; restore not executed on production; staging restore test required. |
| Production runtime guards | **PASS (17/17)** | Demo hiding, OTP fail-closed, sandbox checkout blocked, live approval blocked, sandbox disabled, redacted backup export restricted. |
| SEO/GEO files & metadata | **PASS (sampled)** | `robots.txt`, 27-URL sitemap, canonical/OG/JSON-LD/noindex checks; real domain configuration required. |
| External integrations (Razorpay hosted checkout/live, SMS, Google OAuth, email/WhatsApp) | **NOT VERIFIED / BLOCKED** | Credentials/approvals absent. Keep live Razorpay blocked. |

## 4. Feature audit conclusion

- Core customer booking, payment-feedback/recovery, cancellation/refund display, legal fallback, SEO, owner/driver/staff RBAC, production guards and backup export are implemented and verified on disposable test data/UI where stated.
- Do **not** describe legacy Admin sections, real provider integrations, production deployment or live payments as fully verified; they remain **PARTIAL/NOT VERIFIED/BLOCKED** as listed above.
