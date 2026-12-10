# UzMessenger & UzMessenger Control — Production Deployment Guide

## 1. Split Architecture Overview
The platform consists of two independently buildable and deployable frontend applications backed by a unified API/PostgreSQL service:
- **Application A — UzMessenger (`app.uzmessenger.uz`)**: Main user messaging SPA + `/ws` real-time gateway + `/api/*` messaging/media routes. Contains **zero** administrative UI. Built via `npm run build` (`Dockerfile.app`, `nginx.app.conf`).
- **Application B — UzMessenger Control (`control.uzmessenger.uz`)**: Dedicated security-hardened administration SPA (`control.html`, `src/control/*`) using separate password + mandatory TOTP MFA authentication, HttpOnly/Secure/SameSite=None refresh cookie rotation, memory-only short-lived access tokens, CSRF header checks, and `/api/control/*` endpoints. Built standalone via `npm run build:control` (`vite.control.config.ts`, `Dockerfile.control`, `nginx.control.conf`).

## 2. Required Environment Variables
See `.env.example` for all supported variables:
- `DATABASE_URL`: PostgreSQL connection string (`sslmode=require` in production cloud deployments). Frontend containers NEVER receive database credentials.
- `SUPER_ADMIN_EMAILS`: Comma-separated list of owner emails eligible for first-run `super_admin` claim (`POST /api/control/auth/bootstrap`, default: `karimjonovshuhratjon6@gmail.com`).
- `MEDIA_SIGNING_SECRET`: 64-character random hex secret for HMAC-SHA256 signed media & avatar delivery (`/api/media/:filename?exp=...&sig=...`) and Control JWT/TOTP tokens. **Must be set in production**.
- `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`: Optional coturn/managed TURN credentials returned by `/api/rtc/config`.
- `REDIS_URL`: Optional Redis instance for distributed WebSocket pub/sub and rate limiting.
- `APP_URL`: Public HTTPS origin of the main UzMessenger application.

## 3. Cloud SQL & Schema Sync
1. Ensure `src/db/schema.ts` and `src/db/drizzle.config.ts` match the target database.
2. Apply schema updates via `npx drizzle-kit push` or the `cloudsql-update-schema` workflow.

## 4. Independent Docker Deployment
```bash
cp .env.example .env

# Build & run Postgres, Redis, Application A (app), and Application B (control on port 8081)
docker compose up -d --build

# Push schema into PostgreSQL
docker compose exec app npx drizzle-kit push

# Verify health
curl -fsS http://127.0.0.1/api/health
```
- Serve `app` behind TLS on `https://app.uzmessenger.uz` (`nginx.app.conf` explicitly blocks `/control`).
- Serve `control` behind TLS + optional VPN/IP allowlist on `https://control.uzmessenger.uz` (`nginx.control.conf` sets `X-Frame-Options: DENY`, `X-Robots-Tag: noindex, nofollow`, and proxies only `/api/control/*`).

## 5. Verification Checklist
- Run `npm test` (Vitest security, RBAC, MFA/TOTP, Control API isolation & Avatar validation suites).
- Run `npm run lint` (`tsc --noEmit`).
- Run `npm run build` and `npm run build:control` to verify both isolated frontends compile cleanly.

## 6. Firebase Google Sign-In (Web)
The main app uses Firebase Authentication with Google sign-in via redirect (rather than popup), which is more reliable in hosted/embedded previews.

Before deploying, verify all of the following:
1. Firebase Console → Authentication → Sign-in method → Google is enabled.
2. Firebase Console → Authentication → Settings → Authorized domains contains the exact production app hostname (for example, `app.uzmessenger.uz`; do not include `https://` or a path).
3. Google Cloud Console → APIs & Services → Credentials → the OAuth 2.0 Web client used by Firebase has this **Authorized redirect URI**: `https://<firebase-auth-domain>/__/auth/handler` (for this project: `https://giga-module-0mn89.firebaseapp.com/__/auth/handler`).
4. Keep the Firebase web config in `firebase-applet-config.json`; it is public client configuration. Never commit service-account private keys, OAuth client secrets, database passwords, or other server secrets.
5. After deployment, test Google sign-in in a normal browser tab (not only inside an editor preview/iframe).

The Firebase auth-state listener in `src/App.tsx` completes the application session bootstrap after the redirect returns. The server still requires its own environment variables and PostgreSQL schema; a successful frontend build alone does not provision those services.
