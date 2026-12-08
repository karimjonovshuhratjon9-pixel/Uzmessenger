# UzMessenger — System Architecture

## 1. High-Level Topology

```
┌──────────────────────────────────────────────────────────────────────┐
│                         Client (React 19 SPA)                        │
│  Firebase Auth (ID Token) · WebSocket Client · WebRTC PeerConnection │
│  Web Crypto E2EE Engine (ECDH P-256 / ECDSA + AES-GCM-256)           │
└──────────────┬──────────────────────────────────┬────────────────────┘
               │ HTTPS REST (/api/v1 & /api)      │ WSS (/ws?token=...)
               ▼                                  ▼
┌──────────────────────────────────────────────────────────────────────┐
│                   Express Application Server (Port 3000)             │
│  Helmet · Rate Limiters · Firebase Admin Token Verification · RBAC   │
│  REST Controllers · Signed Media Proxy · WS Presence/Signaling Hub   │
│  Background Workers (Outbox Processor · Scheduled Messages Dispat.)  │
└──────────────┬──────────────────────────────────┬────────────────────┘
               │ Drizzle ORM (pg.Pool)            │ Local / S3-Ready
               ▼                                  ▼
┌──────────────────────────────────────────────────────────────────────┐
│          Cloud SQL PostgreSQL (Normalized Relational Schema)         │
│  Users · Devices · Contacts · Chats · Folders · Messages · Receipts  │
│  Outbox Events · E2EE PreKeys · Audit Logs · System Settings         │
└──────────────────────────────────────────────────────────────────────┘
```

## 2. Core Subsystems

1. **Identity & RBAC Hierarchy**:
   - Firebase Auth issues verified ID tokens (`RS256`).
   - PostgreSQL `users` stores 5-tier roles: `super_admin` > `admin` > `moderator` > `support` > `user`.
   - `devices` tracks multi-device sessions with revocation and login alert logging.
   - Optional 2FA account passcode lock (`scrypt` salted hash stored server-side).
2. **Real-Time Messaging & Outbox Worker**:
   - Idempotent message ingestion (`client_mutation_id`).
   - Transactional insert into `messages` + `outbox_events` (`status = 'pending'`).
   - Background worker processes pending outbox events and dispatches scheduled messages (`scheduled_at <= NOW()`), retrying up to 5 times before dead-lettering (`failed`).
3. **Media & Signed Access Layer**:
   - Uploads validated by MIME allowlist, size limit from `system_settings`, and stored with UUID filenames in `uploads/` (abstracted storage adapter ready for S3-compatible buckets).
   - Served exclusively through HMAC-SHA256 signed URLs (`/api/media/:filename?sig=...&exp=...&uid=...`) with strict `path.resolve` confinement.
4. **End-to-End Encryption (Optional Secret / E2EE Mode)**:
   - Uses browser-native Web Crypto API (`ECDH P-256` key agreement + `ECDSA P-256` identity signing + `AES-GCM-256` authenticated encryption).
   - Server stores ONLY public keys (`identity_key_public`, `signed_pre_key_public`, `one_time_prekeys`) and ciphertext envelopes (`is_encrypted = true`). Plaintext private keys remain exclusively in client device IndexedDB/memory.
5. **WebRTC Audio & Video Calls**:
   - Peer-to-peer media via `RTCPeerConnection` with configurable STUN/TURN ICE servers.
   - Authorized WebSocket signaling (`call:ring`, `call:accept`, `call:decline`, `call:offer`, `call:answer`, `call:ice`, `call:hangup`) respecting block lists and call privacy rules.
