# UzMessenger — Complete Project Audit Report

**Audit Date:** 2026-12-08  
**Codebase Scope:** Full-stack Vite + React 19 + Express + WebSocket (`ws`) + Drizzle ORM + Cloud SQL PostgreSQL + Firebase Auth.

---

## 1. Existing Inventory

| Layer | Files Inspected | Current State |
| :--- | :--- | :--- |
| **Server Entry** | `/server.ts` | Express 4 + `ws` WebSocket server + `multer` uploads + `helmet` + `express-rate-limit` |
| **Auth Middleware** | `/src/middleware/auth.ts` | Firebase `verifyIdToken` + PostgreSQL user upsert (`onConflictDoUpdate`) |
| **Database Schema** | `/src/db/schema.ts`, `/src/db/index.ts`, `/src/db/drizzle.config.ts` | 15 PostgreSQL tables (`users`, `devices`, `contacts`, `chats`, `chat_members`, `messages`, `message_receipts`, `message_reactions`, `calls`, `notes`, `reports`, `audit_logs`, `outbox_events`, `encryption_metadata`, `system_settings`) |
| **Frontend Shell** | `/src/App.tsx`, `/src/index.css`, `/src/types/messenger.ts`, `/src/i18n/translations.ts` | React SPA with Tailwind v4 `@custom-variant dark`, Uzbek/English/Russian i18n, dual dark/light mode |
| **UI Components** | `/src/components/AuthGate.tsx`, `SidebarNav.tsx`, `ChatListPanel.tsx`, `ChatThreadPanel.tsx`, `WorkspacePanels.tsx`, `AdminPanel.tsx`, `CallOverlay.tsx`, `Modals.tsx` | Collapsible neon sidebar, 3-pane messenger, contacts, calls, notes, privacy, settings, admin center |

---

## 2. Detailed Findings

### Finding 1 — First-User Auto-Admin Promotion & Flat Role Model
- **File Path:** `/src/middleware/auth.ts` (lines 33–39), `/server.ts` (lines 1628–1656)
- **Existing Implementation:** `totalUsers === 0` promotes the first public user to `admin`; `requireAdmin` allows both `admin` and `moderator` into `/api/admin/users/:id` where `role` can be set to `'admin'`.
- **Problem:** Public first-user promotion is insecure, and a `moderator` can escalate their own or another account's role to `admin`.
- **Root Cause:** Missing 5-tier role hierarchy (`super_admin` > `admin` > `moderator` > `support` > `user`) and missing privilege-level validation on role mutations.
- **Severity:** **CRITICAL**
- **Required Correction:** Implement 5-tier RBAC (`super_admin`, `admin`, `moderator`, `support`, `user`). Restrict `super_admin` assignment strictly to configured `SUPER_ADMIN_EMAILS`. Require `super_admin` to grant/revoke `admin` or `super_admin` roles; block `moderator` and `support` from role mutations.
- **Verification:** Security integration test verifying `403` when a `user` or `moderator` calls `PATCH /api/admin/users/:id` with `{ role: 'admin' }`.

### Finding 2 — IDOR on Message Pin, React, and Forward Endpoints
- **File Path:** `/server.ts` (lines 1233–1350)
- **Existing Implementation:** `/api/messages/:id/pin`, `/api/messages/:id/react`, and `/api/messages/:id/forward` fetch the message by `msgId` without checking whether `req.dbUser.id` is a member of `msg.chatId` (or `targetChatId`).
- **Problem:** Any authenticated user can read/exfiltrate private messages by forwarding arbitrary message IDs, react to messages in private chats, or pin/unpin messages in chats they do not belong to.
- **Root Cause:** Missing `chat_members` authorization guard on message-level action routes.
- **Severity:** **CRITICAL**
- **Required Correction:** Enforce `requireChatMember(chatId, userId)` on `pin`, `react`, `forward` (for BOTH source and target chats), plus role checks for pinning in groups/channels and posting permissions in channels.
- **Verification:** Automated API test verifying `403` when a non-member attempts to pin, react, or forward a private chat message.

### Finding 3 — Publicly Accessible Uploaded Media Files (`/uploads`)
- **File Path:** `/server.ts` (lines 98–105)
- **Existing Implementation:** `app.use('/uploads', express.static(UPLOADS_DIR))` serves all uploaded images, voice messages, videos, and documents without authentication or ownership checks.
- **Problem:** Private attachments uploaded in 1:1 or private group chats can be accessed unauthenticated if a filename URL is shared or discovered.
- **Root Cause:** Direct static directory exposure instead of authenticated/HMAC-signed media route.
- **Severity:** **CRITICAL**
- **Required Correction:** Replace static `/uploads` exposure with authenticated signed media URLs (`/api/media/:file?token=...&exp=...`) or Bearer-authenticated downloads verifying chat/uploader authorization, strict `path.resolve` confinement, and `X-Content-Type-Options: nosniff`.
- **Verification:** Test unauthenticated `GET /api/media/...` returns `401/403` and expired signature returns `403`.

### Finding 4 — Group/Channel Member Management Privilege Escalation
- **File Path:** `/server.ts` (lines 856–894)
- **Existing Implementation:** `POST /api/chats/:id/members` allows `moderator` to promote members to `admin` or remove the chat `owner`.
- **Problem:** A chat moderator can demote/remove the owner or escalate themselves to `admin`.
- **Root Cause:** Lack of target-role & actor-role hierarchy check inside `POST /api/chats/:id/members`.
- **Severity:** **HIGH**
- **Required Correction:** Only `owner` can assign `admin` or remove an `admin`; `owner` cannot be removed or demoted; enforce slow mode, ban list (`is_banned`), and granular permissions (`can_send_messages`, `can_send_media`, `can_pin_messages`).
- **Verification:** Automated RBAC test confirming `moderator` cannot promote to `admin` or remove `owner`.

### Finding 5 — WebSocket & Call Signaling Authorization Gaps
- **File Path:** `/server.ts` (lines 1454–1477, 1780–1812)
- **Existing Implementation:** WebSocket `call:ring` / `call:offer` forwards signals to `targetUserId` without verifying shared chat membership, block status, or `privacyCalls` setting.
- **Problem:** Blocked users or non-contacts can send WebRTC ring/offer frames to arbitrary user IDs.
- **Root Cause:** Missing server-side block/privacy/membership validation in WS signaling & `/api/calls`.
- **Severity:** **HIGH**
- **Required Correction:** Validate chat membership, block list (`contacts.isBlocked`), and `privacyCalls` before relaying call signaling or creating call records.
- **Verification:** Test blocked user receives rejection on call initiation.

### Finding 6 — Unbounded Message Loading & Premature Outbox Status
- **File Path:** `/server.ts` (lines 931, 1118–1123)
- **Existing Implementation:** `hydrateMessages` uses a fixed `.limit(200)` without cursor pagination (`beforeId`), and `outboxEvents` are inserted directly with `status: 'processed'` before worker execution.
- **Problem:** Older messages beyond 200 cannot be paged via cursor; outbox pattern does not provide true pending-to-processed reliability with retries.
- **Root Cause:** Initial rapid implementation omitted cursor pagination and background outbox worker loop.
- **Severity:** **HIGH**
- **Required Correction:** Add cursor-based pagination (`before`, `limit`), insert outbox events as `'pending'` inside DB transactions, and run a background outbox & scheduled-message worker with retry count and dead-letter (`failed`) status.
- **Verification:** Unit/integration test verifying cursor pagination and outbox pending -> processed transition.

### Finding 7 — Missing Telegram-Level Features & Settings Persistence
- **File Path:** `/server.ts`, `/src/db/schema.ts`, `/src/components/*`
- **Existing Implementation:** Missing archived chats, chat folders, delete-for-me vs delete-for-everyone, scheduled messages, silent messages, slow mode, group bans/permissions, channel view counts & post comments, 2FA/passcode lock, notification preferences, appearance customization (neon accent, font size, density, wallpaper), storage usage/cache clear, and real Web Crypto E2EE key exchange / encrypted chat mode.
- **Problem:** Users expect Telegram-level completeness and real persisted settings.
- **Root Cause:** Initial MVP scope covered basic messaging only.
- **Severity:** **MEDIUM**
- **Required Correction:** Execute Phases 1–10 incrementally, extending PostgreSQL schema via Drizzle, building real endpoints, real Web Crypto E2EE session ciphering, and polished neon UI controls.
- **Verification:** End-to-end verification, build, typecheck, and automated Vitest API & security tests.

### Finding 8 — Emoji Used in Chat List Preview & Minor UI Polish
- **File Path:** `/src/components/ChatListPanel.tsx` (lines 72–76), `/src/components/ChatThreadPanel.tsx`
- **Existing Implementation:** Uses `'📷 Rasm'`, `'🎙️ Ovozli xabar'`, `'🎬 Video'`, `'📎'` inline emojis in list preview text.
- **Problem:** Violates professional iconography consistency rule (use Lucide SVG icons instead of raw emojis as interface icons).
- **Root Cause:** Quick text formatting in initial list preview.
- **Severity:** **LOW**
- **Required Correction:** Replace preview indicator emojis with crisp Lucide icons (`Image`, `Mic`, `Video`, `Paperclip`).
- **Verification:** Visual & DOM check.
