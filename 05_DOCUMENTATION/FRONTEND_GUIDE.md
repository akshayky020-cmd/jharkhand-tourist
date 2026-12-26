# Frontend & Admin Panel Guide

## Frontend Structure (`02_FRONTEND/`)
- **Entry (`02_FRONTEND/Entry/`):**
  - `main.tsx` mounts React 19 into `#root` from `index.html` and imports Tailwind CSS v4 styles (`../Styles/index.css`).
  - `App.tsx` renders the public storefront (search bar with From/To swap, terminal hubs, trip listing, filters/sorting, promo banners, trust sections, legal pages, footer) and lazily loads `/admin` when the browser URL path starts with `/admin`.
- **Global State (`02_FRONTEND/Context/AppContext.tsx`):**
  - Fetches `/api/bootstrap` for site settings, CMS banners, SEO meta, 16-language translations (`t()`), legal documents, payment flags, and current authenticated user.
  - Manages language switching, customer login modal trigger, and post-login action callbacks.
- **Services (`02_FRONTEND/Services/`):**
  - `api.ts`: Centralized `apiFetch()` wrapper handling `VITE_API_BASE_URL`, in-memory auth token, HTTP credentials, and persistent `sessionStorage` guest session ID for seat locks.
  - `ticketPdf.ts`: Generates dynamic UPI QR codes, booking QR codes, and printable A4 PDF e-tickets using `qrcode` and `jspdf`.
- **Public Components (`02_FRONTEND/Components/`):**
  - `SeatMap.tsx`: Dual-deck seat selection UI featuring a mixed Sleeper (left) + 2-column Normal Passenger Seats (right) Lower Deck and untouched Sleeper Upper Deck with independent vertical scrolling, live availability badges, and red Emergency Exit footers.
  - `BusDetailModal.tsx`: Coach gallery, boarding/dropping selection, live seat-lock synchronization, coupon validation, passenger details, DPDP/legal policy consent drawer, Razorpay/QR/Pay-at-Boarding checkout, and ticket confirmation.
  - `TicketCard.tsx`, `CustomerAccountView.tsx`, `AuthModal.tsx`, `LegalPageView.tsx`, `SupportChannelsModal.tsx`.

## Admin Panel (`02_FRONTEND/AdminPanel/`)
- **Dedicated Portal Route:** Opened only via `/admin` (separated from public customer header/navigation).
- **Dashboard (`02_FRONTEND/AdminPanel/Dashboard/AdminDashboard.tsx`):** Enforces staff/admin authentication, fetches scoped admin datasets, and renders role-filtered navigation groups (`ADMIN_MENU_GROUPS`).
- **Modular Sections (`02_FRONTEND/AdminPanel/Sections/`):**
  - `AdminOverviewSection.tsx` — Revenue, bookings, occupancy charts, and quick actions.
  - `AdminBookingsSection.tsx` — Booking ledger, offline manual ticketing, refunds, and cancellations.
  - `AdminFleetSection.tsx` — Bus fleet builder, photo uploads, route builder, trip scheduler, and admin seat block/unblock controls.
  - `AdminFinanceSection.tsx` — Gateway credentials, UPI QR settings & review queue, coupons, and financial reports.
  - `AdminWebsiteStaffSection.tsx` — CMS, FAQ, SEO, legal policy versioning, 16-language translations, staff RBAC permissions, and security audit logs.
- **Preserved Legacy Files (`02_FRONTEND/AdminPanel/Legacy_Unused/`):** `AdminBookingsAndCms.tsx` and `AdminOperations.tsx` are retained for reference without deletion.

The customer frontend and Admin Panel run at `http://localhost:5173` and `http://localhost:5173/admin`. They access the API-only backend through the Vite `/api` and `/uploads` proxy; the default backend URL is `http://localhost:4001`.

## Asset Resolution Note
Database records reference coach/hero images using root-relative URLs (`/src/assets/images/...`). `vite.config.ts` resolves those URLs from `02_FRONTEND/Assets` during development (`configureServer` middleware) and copies `02_FRONTEND/Assets` to `dist/src/assets` during production builds so all seeded and uploaded media render consistently without altering database paths.
