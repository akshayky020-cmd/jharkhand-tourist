# Production Deployment and Launch Checklist

## 1. Required topology
- Node.js backend API listens on loopback `127.0.0.1:4001` locally by default. On managed hosts such as Render it binds to `0.0.0.0` and the platform-provided `PORT` automatically (override with `HOST`/`PORT` if needed).
- Static React/Vite frontend built with `npm run build` and hosted on the approved static host/CDN (or same HTTPS origin reverse-proxied).
- MongoDB Atlas database (replica set required for transactions). Test DB must remain separate.
- No frontend source or Vite server is served by the backend in production.

## 2. Environment variables (never commit real values)
Backend (`NODE_ENV=production`; can also start with `--production`):
- `MONGODB_URI` — production Atlas URI with least-privilege DB user.
- `MONGODB_TEST_URI` — test DB URI, test-named database only (keep out of production runtime if unused).
- `AUTH_SECRET` — required, at least 32 characters, generated from a CSPRNG.
- `APP_URL` — public HTTPS frontend origin.
- `CORS_ORIGIN` — optional extra allowed frontend origin.
- `ALLOW_DEMO_DATA` — leave unset or `false`; demo inventory is hidden from public APIs in production.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` — live mode requires live key ID/secret and a **dedicated webhook secret distinct from the API secret**.
- `RAZORPAY_LIVE_APPROVED` — keep `false` until full sandbox/webhook/hosted checkout verification and explicit go-live approval; set `true` only then.
- `SMS_WEBHOOK_URL`, `SMS_API_KEY`, `SMS_SENDER_ID` — required for production OTP. The backend POSTs JSON `{ phone, otp, message, senderId }` with optional `Authorization: Bearer <SMS_API_KEY>`; production OTP returns 503 when the webhook is not configured.
- `GOOGLE_CLIENT_ID` — required only if Google sign-in is enabled.
- Do not set `RAZORPAY_SANDBOX_SECRET` in production.

Frontend build-time variable:
- `VITE_API_BASE_URL=https://api.example.com` (or leave empty if reverse-proxying `/api` and `/uploads` on the same origin).
- `VITE_BACKEND_PROXY_TARGET` is development-only for the local Vite proxy.

## 3. Static frontend headers (required)
Configure the host/CDN for the frontend HTML with at minimum:
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restrictions.
- `Content-Security-Policy` allowing your API origin and Razorpay Checkout resources, for example:
  - `script-src 'self' https://checkout.razorpay.com`
  - `frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com`
  - `connect-src 'self' https://<api-host> https://api.razorpay.com https://lumberjack.razorpay.com https://oauth2.googleapis.com`
  - `img-src 'self' data: blob: https:`, `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`, `font-src 'self' https://fonts.gstatic.com data:`
  - Add `https://accounts.google.com` script/frame/connect origins only if Google sign-in is enabled.
- Ensure `/api` reverse proxy passes request body through unmodified (Razorpay webhook HMAC uses raw bytes; backend captures rawBody in `express.json` verify). Do not use middleware that re-serializes JSON before the backend.
- Forward `X-Forwarded-Proto: https` and preserve `Host`/`X-Forwarded-Host` so HSTS/CORS/origin checks work.

## 4. Razorpay configuration
1. Keep `RAZORPAY_LIVE_APPROVED=false` initially.
2. Complete Razorpay sandbox/test-key verification of hosted Checkout, order creation, signature verification, payment failure/pending/success, webhook signature and idempotency, refund and reconciliation.
3. Configure webhook URL `https://<api-host>/api/payments/razorpay/webhook` for `payment.captured`, `payment.failed`, `refund.processed`, `refund.failed`.
4. Use a dedicated webhook secret recorded in `RAZORPAY_WEBHOOK_SECRET`; do not reuse the API key secret.
5. Only after explicit approval from the system owner set live keys and `RAZORPAY_LIVE_APPROVED=true`, then run one controlled low-value live verification per approval. Never commit `.env` or load live keys into test/dev.

## 5. Notifications and OTP
- Configure real SMS provider webhook and test OTP send/expiry/attempt/rate-limit behavior.
- Verify Google OAuth client IDs/authorized origins if enabled.
- Database notification records are queued by booking flows; external SMS/WhatsApp/email delivery is only as configured through your provider integrations. Confirm delivery logs before launch.
- Uploads are stored locally under `uploads/`; mount persistent storage or migrate to object storage if running multiple instances.

## 6. Database rollout, backups and monitoring
- Follow `docs/MIGRATION_AND_ROLLBACK.md` before production changes.
- Schedule regular trusted-machine backups with `npx tsx 01_BACKEND/Database/backupMongo.ts --out=<restricted-dir>`, verify manifests, and test restore on staging.
- Monitor `/api/health`, Atlas metrics, error logs, security events/audit logs, webhook failures, and payment order/refund reconciliation.
- Keep rate limiting/gateway protection in front of the API for multi-instance deployments.

## 7. Go-live gates (all required)
- [ ] Explicit approval for production deployment and additive index rollout.
- [ ] Fresh verified production backup and staging restore test.
- [ ] Real verified inventory/owner/driver data (no demo inventory presented as real).
- [ ] Production secrets/hosting/DNS/TLS configured outside repo.
- [ ] Real SMS/Google/OAuth provider verification.
- [ ] Hosted Razorpay sandbox checkout + webhook + refund verification evidence.
- [ ] Explicit approval for live payments and controlled live transaction; `RAZORPAY_LIVE_APPROVED=true`.
- [ ] Full deployed-candidate regression (all Admin sections/pages, APIs, roles, booking concurrency, payments, mobile/desktop).

## 8. Render deployment notes

**Backend Web Service**
- Build Command: `npm ci --include=dev` (use `npm install --include=dev` if no lockfile install is desired).
- Start Command: `npm start` (runs `tsx 01_BACKEND/Server/server.ts --production`).
- Health Check Path: `/api/health`.
- Set `MONGODB_URI` and `AUTH_SECRET` (at least 32 characters) in the Render Environment tab. Also set `APP_URL` (and optionally `CORS_ORIGIN`) to the frontend HTTPS origin. Do not upload `01_BACKEND/.env`; it is local-only and gitignored.
- The service binds to `0.0.0.0:$PORT` automatically on Render. The API root `/` intentionally returns JSON 404; it does not serve the frontend.

**Frontend Static Site**
- Build Command: `npm ci --include=dev && npm run build`.
- Publish Directory: `dist`.
- Set `VITE_API_BASE_URL=https://<your-api-service>.onrender.com` and `VITE_PUBLIC_SITE_URL=https://<your-frontend-site>` as build-time environment variables.
- If using one Web Service behind an external reverse proxy instead, configure that proxy separately; Render Web Services route directly to the backend port.

**Current status:** none of the gated production actions above were executed. The workspace contains no live credentials or hosting configuration.
