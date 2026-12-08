# UzMessenger — Security Audit & Threat Model

## 1. Trust Boundaries

1. **Browser Client -> Express REST / WebSocket**: All client inputs, query parameters, `chatId`, `messageId`, and WS payloads are untrusted and validated server-side.
2. **Express -> Firebase Admin**: Verifies Firebase ID tokens before binding `req.dbUser`.
3. **Express -> PostgreSQL (Cloud SQL)**: Parameterized Drizzle ORM queries only; zero raw string SQL interpolation.
4. **Express -> Filesystem (`uploads/`)**: Strict `path.resolve` + `path.sep` confinement and HMAC-signed media URLs.

## 2. Remediated & Enforced Controls

| Control Area | Vulnerability / Risk | Mitigation Implemented |
| :--- | :--- | :--- |
| **Role Hierarchy** | Public first-user auto-admin & moderator privilege escalation | 5-tier RBAC (`super_admin`, `admin`, `moderator`, `support`, `user`); only `SUPER_ADMIN_EMAILS` receives `super_admin`; only `super_admin` grants/revokes `admin` |
| **IDOR Protection** | Unchecked message `pin`, `react`, `forward`, `edit`, `delete`, `call` routes | Mandatory `requireChatMember` check on every chat/message route (both source and destination on forward) |
| **Media Access Control** | Public `/uploads` static directory exposure | Replaced with HMAC-SHA256 signed URL verification (`/api/media/:file?uid=...&exp=...&sig=...`) + `X-Content-Type-Options: nosniff` |
| **Group/Channel RBAC** | Moderators removing owners or promoting admins | Hierarchical member checks: `owner` immutable; only `owner`/`admin` can manage roles; slow mode, mute, and ban enforcement on message send & join |
| **Two-Step Verification** | No secondary account passcode protection | Server-side `scrypt` hashed 2FA passcode with timing-safe verification (`crypto.timingSafeEqual`) |
| **Rate Limiting & Headers** | Brute force & clickjacking/MIME sniffing | `helmet`, `express-rate-limit` on `/api`, `/api/auth`, `/api/upload`, and 2FA verification endpoints |
| **E2EE Key Boundaries** | Private keys exposed or unverified claims | Web Crypto `ECDH P-256` + `AES-GCM-256` keys generated locally; server stores public keys only; encrypted chats explicitly badged |
| **Privacy & Admin Scope** | Unrestricted admin read of private chat messages | Admin Control Center exposes metadata, counts, reports, moderation, and audit logs — NOT private message bodies |
