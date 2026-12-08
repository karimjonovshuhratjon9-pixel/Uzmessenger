# UzMessenger — Known Limitations & Scope Notes

This document records honest technical boundaries of the current single-region build without overstating external infrastructure or audits.

1. **WebRTC TURN Relay Requires External Credentials (`PARTIAL`)**:
   - `/api/rtc/config` dynamically serves `TURN_URL`, `TURN_USERNAME`, and `TURN_CREDENTIAL` alongside Google STUN servers, and `CallOverlay.tsx` supports ICE restart + quality telemetry.
   - No external coturn server is bundled in the AI Studio single-container runtime (`hasTurn: false` until `TURN_*` env vars are configured). Calls between two peers behind symmetric NATs require a configured TURN server.

2. **WebSocket Fan-Out & Rate Limiter Store Are Single-Instance (`PARTIAL`)**:
   - `wsClients` (`Map<userId, Set<WebSocket>>`) and `express-rate-limit` currently use in-memory process state.
   - `docker-compose.yml` provisions Redis (`REDIS_URL`), but cross-node Redis Pub/Sub adapter wiring is deferred until horizontal multi-container scaling is enabled.

3. **E2EE Scope (`PARTIAL`)**:
   - Secret chats and direct E2EE messages encrypt plaintext client-side using Web Crypto (`ECDH P-256` + `AES-GCM-256`) with local private key persistence in `localStorage` and safety-number verification.
   - Media binary blobs uploaded via `/api/upload` are protected by authenticated/HMAC-signed URLs (`GET /api/media/:filename`) and local disk storage quotas rather than client-side chunked file encryption.
   - Multi-device key backup/sync and formal third-party cryptographic audit have not been performed; clearing browser storage regenerates a user's local E2EE private keypair.

4. **Phone OTP / SMS Provider**:
   - Identity & authentication rely on Firebase Authentication (Email/Password and Google Sign-In) with backend 2FA passcode lock (`scrypt` + `timingSafeEqual`). SMS OTP gateway integration is not configured unless Firebase Phone Auth is enabled in the Firebase console.

5. **Media Storage Persistence**:
   - Uploads are stored in `/uploads` (or Docker named volume `uploads`). S3/GCS object storage adapter is recommended before multi-node deployment.
