# UzMessenger — Performance & Benchmark Report

## 1. Benchmark Environment
- **Runtime**: Node.js + Express + `tsx` + Drizzle ORM + PostgreSQL (`asia-southeast1` Cloud SQL instance)
- **Harness**: `/scripts/benchmark.mjs` (`BENCH_CONCURRENCY=20`, `BENCH_REQUESTS=200`)
- **Endpoint Tested**: `GET /api/health` (executes live `SELECT 1` DB round-trip, connection pool check, and active WebSocket count aggregation)

## 2. Measured Results (`node scripts/benchmark.mjs`)
| Metric | Measured Value |
| :--- | :--- |
| Concurrency | 20 parallel workers |
| Total Requests | 200 |
| Successful (`200 OK`) | 200 (100%) |
| Errors | 0 |
| Total Elapsed Time | 668.43 ms |
| Sustained Throughput | **299.21 req/s** |
| Latency `min` | 14.61 ms |
| Latency `p50` | 47.94 ms |
| Latency `p95` | 98.65 ms |
| Latency `p99` | 163.69 ms |
| Latency `max` | 172.84 ms |

## 3. Architectural Optimizations Implemented
- **Cursor-Based Message Pagination**: `GET /api/chats/:id/messages?before=<id>&limit=60` prevents unbounded full-history payload transfers as chats grow.
- **Database Indexing & Connection Pooling**: `pg.Pool` reuses connections across API requests; `chatMembers`, `messages`, `messageReceipts`, `hiddenMessages`, `channelComments`, and `outboxEvents` are scoped by primary/foreign keys.
- **Progress-Aware Media Uploads + Storage Quotas**: Client `XMLHttpRequest` progress reporting (`src/lib/api.ts`) paired with 25 MB Multer limit and per-user `storageQuotaMb` tracking (`GET /api/me/storage`) prevents disk exhaustion.
- **In-Process Background Worker**: 5-second interval (`server.ts`) dispatches due scheduled messages and retries failed `outbox_events` up to 5 attempts without blocking HTTP request threads.
- **Signed Private Media Caching**: `GET /api/media/:filename` sets `Cache-Control: private, max-age=300` and `X-Content-Type-Options: nosniff`.
