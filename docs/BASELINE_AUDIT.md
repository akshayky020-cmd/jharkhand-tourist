# Baseline Audit — 2026-12-23 (before this audit pass)

Scope: existing React/Vite + Express + MongoDB Atlas codebase in this repository. No production database changes, deployment, DNS changes, or live payment activation were performed.

## Repository and architecture (observed)

- Backend: `01_BACKEND/Server/server.ts` with route modules in `01_BACKEND/Routes/` (`publicRoutes`, `authRoutes`, `bookingRoutes`, `operationsRoutes`, `adminRoutes`), MongoDB collections via `01_BACKEND/Database/mongo.ts`, settings/CMS/legal services, auth/RBAC helpers, security middleware.
- Frontend: React 19 + Vite 8 in `02_FRONTEND/`; customer views in `02_FRONTEND/Entry/App.tsx`; Admin at `/admin`; owner and driver portals in `02_FRONTEND/Admin/Operations/`; checkout in `Components/BusDetailModal.tsx`; account/cancellation in `Components/CustomerAccountView.tsx`; ticket card in `Components/TicketCard.tsx`.
- Database: MongoDB Atlas only. Existing main database remains `jharkhand_tourist`; test database is disposable.
- Docs previously present: `PRODUCTION_AUDIT_REPORT.md`, `MIGRATION_AND_ROLLBACK.md`, `DEPLOYMENT_GUIDE.md`.

## Baseline findings reconciled in this pass

1. **Booking confirmation feedback**: `BusDetailModal` showed an inline `Booking Confirmed!` banner and ticket card after backend verification, but did not present a dedicated success popup with booking summary and all required actions (View My Ticket, Download PDF, Print, My Bookings, Home).
2. **Online payment failure / pending feedback**: `payment.failed` and verification errors were shown as generic inline errors; there was no structured Payment Failed or Payment Verification Pending dialog, no backend order-status polling endpoint, and no retry/check-status action set.
3. **Cancellation confirmation**: `CustomerAccountView` had a confirmation modal, but it did not display structured passenger/date/fare/refund eligibility/charge fields, lacked a submission lock, and did not return a cancellation reference or success feedback.
4. **Refund states**: Backend stored `payment_status` (`refund_pending`/`refunded`) and ledger `refund_status`, but booking APIs/UI did not expose a consistent five-state refund status (`not_applicable`, `pending`, `processing`, `processed`, `failed`).
5. **SEO / GEO**: `index.html` and `useDocumentSeo.ts` set titles/descriptions and basic TravelAgency/FAQ JSON-LD, but there was no canonical URL, `og:url`, `og:image`, robots meta for private pages, XML sitemap, or `robots.txt`; structured data lacked Organization/WebSite/BreadcrumbList/WebPage graph data.
6. **Legal policies**: 22 policy slugs existed in code/UI, but explicit **Driver Responsibilities** and **Data Retention & Deletion** documents were absent. Existing seeded policy texts contain owner-confirmation placeholders and require qualified Indian legal review; production database policies were not edited.
7. **Testing**: prior pass verified lint, 32 unit/integration tests, Vite build, 62 test-DB API E2E checks and 17 production-guard checks. Hosted Razorpay checkout, real SMS/Google OAuth, exhaustive Admin sections, and full responsive visual regression remain unverified.

## Safety constraints carried forward

- Do not modify production data or run migrations without explicit approval.
- Keep Razorpay live approval false; no live credentials in this workspace.
- Do not publish legal text as a substitute for qualified legal advice; flag owner-confirmation items.
- Never print `.env` contents or expose credentials.
