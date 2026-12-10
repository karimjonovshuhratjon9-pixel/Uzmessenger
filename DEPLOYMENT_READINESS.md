# UzMessenger deployment readiness (important)

## What was changed in this package
- Google sign-in now uses Firebase `signInWithRedirect` instead of `signInWithPopup`. This avoids the popup lifecycle that produced `auth/popup-closed-by-user` in the hosted preview.
- Added clearer Firebase unauthorized-domain / unsupported-environment messages.
- Added Firebase OAuth callback and authorized-domain deployment checklist to `DEPLOYMENT.md`.

## Required before public production launch
This ZIP is **deployment-prepared source, not a verified production deployment**. The build and automated tests could not be run in this environment because package installation did not complete. Do not assume the app is fully production-ready until the checks below pass.

1. Install dependencies using the lockfile-compatible package manager (`bun install` if Bun is available, otherwise `npm install`).
2. Run `npm run lint`, `npm test`, `npm run build`, and `npm run build:control` (or equivalent Bun commands). Fix any reported failures.
3. Provision PostgreSQL and set the server environment variables from `.env.example`, especially `DATABASE_URL`, a strong unique `MEDIA_SIGNING_SECRET`, and the appropriate mail/Gemini credentials. Never commit `.env`.
4. Apply the Drizzle schema to the production database (`npx drizzle-kit push` only after reviewing the target database and taking a backup).
5. Configure Firebase Google provider, exact deployed hostname under Authorized domains, and the Firebase OAuth handler URI described in `DEPLOYMENT.md`.
6. Test Google sign-in, email code, password login, chat messaging, file uploads, WebSocket reconnect, and Control app separately in a staging environment.

## Hosting note
The project is not a static-only website. It includes an Express API and persistent WebSocket gateway. Deploy the backend on a long-running Node/Docker host (or a platform that explicitly supports persistent WebSockets and the required runtime), with PostgreSQL and persistent media storage. A standard Vercel serverless deployment is not a drop-in host for this complete server/WebSocket architecture. The Docker Compose configuration is the documented deployment path.

## Security note
The repository's existing `PROJECT_AUDIT.md` and `KNOWN_LIMITATIONS.md` document remaining security and scaling work. Those findings have not all been remediated in this authentication-focused patch. Complete a security review before opening registration to the public.
