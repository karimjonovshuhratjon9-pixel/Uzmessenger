import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import multer from 'multer';
import { WebSocket, WebSocketServer } from 'ws';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db, pool } from './src/db/index.ts';
import {
  auditLogs,
  calls,
  channelComments,
  chatFolders,
  chatMembers,
  chats,
  contacts,
  devices,
  emailAuthCodes,
  emailAuthSessions,
  encryptionMetadata,
  hiddenMessages,
  messageReactions,
  messageReceipts,
  messages,
  notes,
  oneTimePrekeys,
  outboxEvents,
  pollVotes,
  reports,
  supportTickets,
  systemSettings,
  users,
} from './src/db/schema.ts';
import {
  ensureDefaultSystemSettings,
  initializeRealUserWorkspace,
} from './src/db/seed.ts';
import {
  isEmailTransportConfigured,
  sendVerificationCodeEmail,
} from './src/lib/mailer.ts';
import {
  detectImageMimeFromBuffer,
  extractSafeLinkUrl,
  generateNumericOtp,
  hashEmailOtp,
  hashPasscode,
  hashSecretToken,
  parseCookies,
  resolveSafeUploadPath,
  signEmailAccessToken,
  signMediaPath,
  verifyEmailOtpHash,
  verifyMediaSignature,
  verifyPasscode,
} from './src/lib/security.ts';
import {
  type AuthRequest,
  type DbUser,
  getOrCreateDbUserByEmail,
  requireAuth,
  verifyUserBearerToken,
} from './src/middleware/auth.ts';
import { createControlRouter } from './src/routes/control.ts';

const PORT = Number(process.env.PORT || 3000);
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function extractLocalUploadFilename(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  if (rawUrl.startsWith('/uploads/')) {
    return path.basename(rawUrl.slice('/uploads/'.length));
  }
  if (rawUrl.startsWith('/api/media/')) {
    const clean = rawUrl.split('?')[0].slice('/api/media/'.length);
    try {
      return path.basename(decodeURIComponent(clean));
    } catch {
      return path.basename(clean);
    }
  }
  return null;
}

function sanitizeUser(u: DbUser) {
  const {
    passwordHash: _pw,
    twoFactorHash: _a,
    adminPasswordHash: _b,
    adminMfaSecret: _c,
    adminRecoveryHashesJson: _d,
    ...safe
  } = u;
  return {
    ...safe,
    avatarUrl: signStoredMediaUrl(safe.avatarUrl),
  };
}

function signStoredMediaUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  if (rawUrl.startsWith('/uploads/')) {
    return signMediaPath(rawUrl.slice('/uploads/'.length));
  }
  if (rawUrl.startsWith('/api/media/')) {
    const clean = rawUrl.split('?')[0].slice('/api/media/'.length);
    return signMediaPath(decodeURIComponent(clean));
  }
  return rawUrl;
}

const ALLOWED_MIME_PREFIXES = [
  'image/',
  'video/',
  'audio/',
  'application/pdf',
  'text/plain',
  'application/zip',
  'application/vnd.',
  'application/msword',
];

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path
      .extname(file.originalname)
      .slice(0, 12)
      .replace(/[^a-zA-Z0-9.]/g, '');
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ALLOWED_MIME_PREFIXES.some((prefix) =>
      file.mimetype.startsWith(prefix),
    );
    if (!allowed) {
      cb(new Error('Ruxsat etilmagan fayl turi'));
      return;
    }
    cb(null, true);
  },
});

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);
app.use(express.json({ limit: '4mb' }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 400,
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 50,
  standardHeaders: true,
  legacyHeaders: false,
});

let apiRequestsTotal = 0;
let apiErrors4xx = 0;
let apiErrors5xx = 0;

app.use('/api', (req, res, next) => {
  apiRequestsTotal += 1;
  res.on('finish', () => {
    if (res.statusCode >= 500) apiErrors5xx += 1;
    else if (res.statusCode >= 400) apiErrors4xx += 1;
  });
  next();
});

app.use('/api', apiLimiter);
app.use('/api/auth', authLimiter);

// WebSocket state: userId -> Set<WebSocket>
const wsClients = new Map<number, Set<WebSocket>>();

app.use(
  '/api/control',
  createControlRouter({
    uploadsDir: UPLOADS_DIR,
    getRuntimeMetrics: () => {
      let activeWebSockets = 0;
      for (const s of wsClients.values()) activeWebSockets += s.size;
      return {
        activeWebSockets,
        onlineUsers: wsClients.size,
        apiRequestsTotal,
        apiErrors4xx,
        apiErrors5xx,
      };
    },
  }),
);

function sendToUsers(userIds: number[], event: string, data: unknown) {
  const payload = JSON.stringify({ event, data });
  for (const uid of userIds) {
    const sockets = wsClients.get(uid);
    if (!sockets) continue;
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(payload);
      }
    }
  }
}

async function getChatMemberIds(chatId: number): Promise<number[]> {
  const rows = await db
    .select({ userId: chatMembers.userId })
    .from(chatMembers)
    .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.isBanned, false)));
  return rows.map((r) => r.userId);
}

async function broadcastToChat(chatId: number, event: string, data: unknown) {
  const memberIds = await getChatMemberIds(chatId);
  sendToUsers(memberIds, event, data);
}

async function isBlockedBetween(userA: number, userB: number): Promise<boolean> {
  const rows = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(
      and(
        eq(contacts.isBlocked, true),
        or(
          and(eq(contacts.ownerId, userA), eq(contacts.contactUserId, userB)),
          and(eq(contacts.ownerId, userB), eq(contacts.contactUserId, userA)),
        ),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

// 1. Health & RTC Config Endpoints
app.get('/api/health', async (_req, res) => {
  const start = performance.now();
  try {
    await db.execute(sql`SELECT 1`);
    const dbLatencyMs = Math.round((performance.now() - start) * 100) / 100;
    let totalWs = 0;
    for (const set of wsClients.values()) totalWs += set.size;

    res.json({
      status: 'ok',
      database: 'connected',
      dbLatencyMs,
      activeWebSockets: totalWs,
      onlineUsers: wsClients.size,
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Health check failed:', error);
    res.status(503).json({ status: 'degraded', error: 'Database unreachable' });
  }
});

app.get('/api/rtc/config', requireAuth, (_req, res) => {
  const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  if (process.env.TURN_URL) {
    iceServers.push({
      urls: process.env.TURN_URL,
      username: process.env.TURN_USERNAME || undefined,
      credential: process.env.TURN_CREDENTIAL || undefined,
    });
  }
  res.json({ iceServers, hasTurn: Boolean(process.env.TURN_URL) });
});

// 2. Signed Media Delivery (replaces public /uploads static directory)
app.get('/api/media/:filename', async (req, res) => {
  try {
    const filename = String(req.params.filename || '');
    const exp = String(req.query.exp || '');
    const sig = String(req.query.sig || '');
    let authorized = false;

    if (exp && sig && verifyMediaSignature(filename, exp, sig)) {
      authorized = true;
    } else if (req.headers.authorization?.startsWith('Bearer ')) {
      try {
        const token = req.headers.authorization.split('Bearer ')[1];
        const verified = await verifyUserBearerToken(token);
        authorized = Boolean(verified && !verified.dbUser.isSuspended);
      } catch {
        authorized = false;
      }
    }

    if (!authorized) {
      return res.status(403).json({ error: 'Media faylga ruxsat yoʻq' });
    }

    const safePath = resolveSafeUploadPath(UPLOADS_DIR, filename);
    if (!safePath || !fs.existsSync(safePath)) {
      return res.status(404).json({ error: 'Fayl topilmadi' });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.sendFile(safePath);
  } catch (error) {
    console.error('Serve media error:', error);
    return res.status(500).json({ error: 'Media yuklashda xatolik' });
  }
});

// 3. Session & Device Bootstrap
app.post('/api/auth/session', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const { deviceName, platform } = req.body || {};
    const validPlatform = ['web', 'windows', 'android', 'ios'].includes(platform)
      ? platform
      : 'web';

    await initializeRealUserWorkspace(user.id);

    const cleanDeviceName = String(deviceName || 'Web Brauzer').slice(0, 80);
    const existingDevice = await db
      .select()
      .from(devices)
      .where(
        and(
          eq(devices.userId, user.id),
          eq(devices.deviceName, cleanDeviceName),
          eq(devices.isRevoked, false),
        ),
      )
      .limit(1);

    let deviceRecord = existingDevice[0];
    if (!deviceRecord) {
      const [createdDevice] = await db
        .insert(devices)
        .values({
          userId: user.id,
          deviceName: cleanDeviceName,
          platform: validPlatform,
          userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
          ipAddress: req.ip || 'unknown',
        })
        .returning();
      deviceRecord = createdDevice;

      if (user.loginAlertsEnabled) {
        await db.insert(auditLogs).values({
          actorId: user.id,
          action: 'NEW_DEVICE_LOGIN',
          targetType: 'device',
          targetId: String(createdDevice.id),
          details: `Yangi kirish: ${cleanDeviceName} (${validPlatform})`,
          ipAddress: req.ip,
        });
      }
    } else {
      await db
        .update(devices)
        .set({ lastActiveAt: new Date() })
        .where(eq(devices.id, deviceRecord.id));
    }

    const [freshUser] = await db
      .update(users)
      .set({ isOnline: true, lastSeenAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();

    res.json({ user: sanitizeUser(freshUser), device: deviceRecord });
  } catch (error) {
    console.error('Session bootstrap error:', error);
    res.status(500).json({ error: 'Sessiyani ishga tushirishda xatolik' });
  }
});

// 3b. Email OTP Sign-In Endpoints
const EMAIL_RT_COOKIE = 'uzm_email_rt';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const emailSendLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Juda koʻp soʻrov yuborildi. Birozdan keyin urinib koʻring' },
});

const emailVerifyLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Juda koʻp urinish. Biroz kuting' },
});

function setEmailRefreshCookie(res: express.Response, refreshToken: string) {
  res.cookie(EMAIL_RT_COOKIE, refreshToken, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/api/auth/email',
  });
}

function clearEmailRefreshCookie(res: express.Response) {
  res.clearCookie(EMAIL_RT_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/api/auth/email',
  });
}

function checkEmailSameOriginOrCsrf(req: express.Request): boolean {
  const origin = String(req.headers.origin || '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return req.headers['x-requested-with'] === 'UzMessenger';
}

app.get('/api/auth/email/status', (_req, res) => {
  res.json({ configured: isEmailTransportConfigured() });
});

app.post('/api/auth/email/send-code', emailSendLimiter, async (req, res) => {
  try {
    const rawEmail = String(req.body?.email || '').trim().toLowerCase();
    const lang = ['uz', 'en', 'ru'].includes(String(req.body?.lang))
      ? (String(req.body.lang) as 'uz' | 'en' | 'ru')
      : 'uz';

    if (!rawEmail || rawEmail.length > 254 || !EMAIL_REGEX.test(rawEmail)) {
      return res.status(400).json({ error: 'Toʻgʻri email manzilini kiriting' });
    }

    if (!isEmailTransportConfigured()) {
      return res.status(503).json({
        error:
          'Email yuborish xizmati sozlanmagan. Server muhitida SMTP (SMTP_USER, SMTP_PASS) yoki RESEND_API_KEY ni kiriting.',
        code: 'EMAIL_NOT_CONFIGURED',
      });
    }

    const cooldownCutoff = new Date(Date.now() - 45 * 1000);
    const [recentCode] = await db
      .select({ id: emailAuthCodes.id, createdAt: emailAuthCodes.createdAt })
      .from(emailAuthCodes)
      .where(
        and(
          eq(emailAuthCodes.email, rawEmail),
          gt(emailAuthCodes.createdAt, cooldownCutoff),
        ),
      )
      .orderBy(desc(emailAuthCodes.id))
      .limit(1);

    if (recentCode) {
      const waitSec = Math.max(
        1,
        Math.ceil(45 - (Date.now() - new Date(recentCode.createdAt).getTime()) / 1000),
      );
      return res.status(429).json({
        error: `Qayta kod yuborish uchun ${waitSec} soniya kuting`,
        retryAfterSec: waitSec,
      });
    }

    const code = generateNumericOtp(6);
    const codeHash = hashEmailOtp(rawEmail, code);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await db
      .update(emailAuthCodes)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(emailAuthCodes.email, rawEmail),
          isNull(emailAuthCodes.consumedAt),
        ),
      );

    const [inserted] = await db
      .insert(emailAuthCodes)
      .values({
        email: rawEmail,
        codeHash,
        ipAddress: req.ip || 'unknown',
        expiresAt,
      })
      .returning({ id: emailAuthCodes.id });

    try {
      await sendVerificationCodeEmail({ to: rawEmail, code, lang });
    } catch (mailErr: any) {
      await db
        .update(emailAuthCodes)
        .set({ consumedAt: new Date() })
        .where(eq(emailAuthCodes.id, inserted.id));
      console.error('Email verification send error:', mailErr?.message || mailErr);
      return res.status(502).json({
        error:
          'Emailga kod yuborib boʻlmadi. Pochta manzili va SMTP/Resend sozlamalarini tekshiring.',
      });
    }

    return res.json({
      ok: true,
      email: rawEmail,
      expiresInSec: 600,
      cooldownSec: 45,
    });
  } catch (error) {
    console.error('Send email code error:', error);
    return res.status(500).json({ error: 'Kod yuborishda server xatoligi' });
  }
});

app.post('/api/auth/email/verify-code', emailVerifyLimiter, async (req, res) => {
  try {
    const rawEmail = String(req.body?.email || '').trim().toLowerCase();
    const cleanCode = String(req.body?.code || '').replace(/\s+/g, '');
    const cleanDeviceName = String(req.body?.deviceName || 'Web Brauzer').slice(0, 80);

    if (!rawEmail || !EMAIL_REGEX.test(rawEmail)) {
      return res.status(400).json({ error: 'Toʻgʻri email manzilini kiriting' });
    }
    if (!/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({ error: '6 xonali tasdiqlash kodini kiriting' });
    }

    const [latestCode] = await db
      .select()
      .from(emailAuthCodes)
      .where(
        and(
          eq(emailAuthCodes.email, rawEmail),
          isNull(emailAuthCodes.consumedAt),
          gt(emailAuthCodes.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(emailAuthCodes.id))
      .limit(1);

    if (!latestCode) {
      return res.status(400).json({
        error: 'Kod topilmadi yoki muddati tugagan. Yangi kod soʻrang',
      });
    }

    if (latestCode.attempts >= latestCode.maxAttempts) {
      await db
        .update(emailAuthCodes)
        .set({ consumedAt: new Date() })
        .where(eq(emailAuthCodes.id, latestCode.id));
      return res.status(429).json({
        error: 'Urinishlar soni tugadi. Yangi kod soʻrang',
      });
    }

    if (!verifyEmailOtpHash(rawEmail, cleanCode, latestCode.codeHash)) {
      const nextAttempts = latestCode.attempts + 1;
      await db
        .update(emailAuthCodes)
        .set({
          attempts: nextAttempts,
          ...(nextAttempts >= latestCode.maxAttempts ? { consumedAt: new Date() } : {}),
        })
        .where(eq(emailAuthCodes.id, latestCode.id));
      const remaining = Math.max(0, latestCode.maxAttempts - nextAttempts);
      return res.status(400).json({
        error:
          remaining > 0
            ? `Tasdiqlash kodi notoʻgʻri. Qolgan urinishlar: ${remaining}`
            : 'Urinishlar soni tugadi. Yangi kod soʻrang',
      });
    }

    const [consumedRow] = await db
      .update(emailAuthCodes)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(emailAuthCodes.id, latestCode.id),
          isNull(emailAuthCodes.consumedAt),
        ),
      )
      .returning({ id: emailAuthCodes.id });

    if (!consumedRow) {
      return res.status(400).json({ error: 'Kod allaqachon ishlatilgan' });
    }

    const dbUser = await getOrCreateDbUserByEmail(rawEmail);
    if (dbUser.isSuspended) {
      return res.status(403).json({ error: 'Hisob vaqtincha bloklangan' });
    }

    await initializeRealUserWorkspace(dbUser.id);

    const sessionId = crypto.randomUUID();
    const rawRefreshToken = crypto.randomBytes(32).toString('hex');
    const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await db.insert(emailAuthSessions).values({
      userId: dbUser.id,
      sessionId,
      refreshTokenHash: hashSecretToken(rawRefreshToken),
      deviceName: cleanDeviceName,
      ipAddress: req.ip || 'unknown',
      userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
      expiresAt: refreshExpiresAt,
    });

    const existingDevice = await db
      .select()
      .from(devices)
      .where(
        and(
          eq(devices.userId, dbUser.id),
          eq(devices.deviceName, cleanDeviceName),
          eq(devices.isRevoked, false),
        ),
      )
      .limit(1);

    if (existingDevice.length === 0) {
      const [createdDevice] = await db
        .insert(devices)
        .values({
          userId: dbUser.id,
          deviceName: cleanDeviceName,
          platform: 'web',
          userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
          ipAddress: req.ip || 'unknown',
        })
        .returning();

      if (dbUser.loginAlertsEnabled) {
        await db.insert(auditLogs).values({
          actorId: dbUser.id,
          action: 'EMAIL_CODE_LOGIN',
          targetType: 'device',
          targetId: String(createdDevice.id),
          details: `Email kodi orqali kirish: ${cleanDeviceName}`,
          ipAddress: req.ip,
        });
      }
    } else {
      await db
        .update(devices)
        .set({ lastActiveAt: new Date() })
        .where(eq(devices.id, existingDevice[0].id));
    }

    const [freshUser] = await db
      .update(users)
      .set({ isOnline: true, lastSeenAt: new Date() })
      .where(eq(users.id, dbUser.id))
      .returning();

    const accessToken = signEmailAccessToken(
      {
        sub: freshUser.id,
        uid: freshUser.uid,
        email: freshUser.email,
        sid: sessionId,
      },
      900,
    );

    setEmailRefreshCookie(res, rawRefreshToken);
    return res.json({
      accessToken,
      expiresInSec: 900,
      user: sanitizeUser(freshUser),
    });
  } catch (error) {
    console.error('Verify email code error:', error);
    return res.status(500).json({ error: 'Kodni tekshirishda xatolik' });
  }
});

app.post('/api/auth/email/refresh', async (req, res) => {
  try {
    if (!checkEmailSameOriginOrCsrf(req)) {
      return res.status(403).json({ error: 'Notoʻgʻri manba soʻrovi' });
    }
    const cookies = parseCookies(req.headers.cookie);
    const rt = cookies[EMAIL_RT_COOKIE];
    if (!rt) {
      return res.status(401).json({ error: 'Faol email sessiyasi topilmadi' });
    }

    const rtHash = hashSecretToken(rt);
    const [sessionRow] = await db
      .select()
      .from(emailAuthSessions)
      .where(
        and(
          eq(emailAuthSessions.refreshTokenHash, rtHash),
          isNull(emailAuthSessions.revokedAt),
          gt(emailAuthSessions.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!sessionRow) {
      clearEmailRefreshCookie(res);
      return res.status(401).json({ error: 'Sessiya muddati tugagan' });
    }

    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, sessionRow.userId))
      .limit(1);

    if (!dbUser || dbUser.isSuspended) {
      clearEmailRefreshCookie(res);
      return res.status(403).json({ error: 'Hisob mavjud emas yoki bloklangan' });
    }

    const nextRefresh = crypto.randomBytes(32).toString('hex');
    await db
      .update(emailAuthSessions)
      .set({
        refreshTokenHash: hashSecretToken(nextRefresh),
        lastActiveAt: new Date(),
      })
      .where(eq(emailAuthSessions.id, sessionRow.id));

    const accessToken = signEmailAccessToken(
      {
        sub: dbUser.id,
        uid: dbUser.uid,
        email: dbUser.email,
        sid: sessionRow.sessionId,
      },
      900,
    );

    setEmailRefreshCookie(res, nextRefresh);
    return res.json({
      accessToken,
      expiresInSec: 900,
      user: sanitizeUser(dbUser),
    });
  } catch (error) {
    console.error('Refresh email session error:', error);
    return res.status(500).json({ error: 'Sessiyani yangilashda xatolik' });
  }
});

app.post('/api/auth/email/logout', async (req, res) => {
  try {
    if (!checkEmailSameOriginOrCsrf(req)) {
      return res.status(403).json({ error: 'Notoʻgʻri manba soʻrovi' });
    }
    const cookies = parseCookies(req.headers.cookie);
    const rt = cookies[EMAIL_RT_COOKIE];
    if (rt) {
      await db
        .update(emailAuthSessions)
        .set({ revokedAt: new Date() })
        .where(eq(emailAuthSessions.refreshTokenHash, hashSecretToken(rt)));
    }
    clearEmailRefreshCookie(res);
    return res.json({ ok: true });
  } catch (error) {
    console.error('Logout email session error:', error);
    clearEmailRefreshCookie(res);
    return res.json({ ok: true });
  }
});

// 3c. Password Registration & Login (scrypt-hashed in PostgreSQL)
async function issueUserAppSession(params: {
  req: express.Request;
  res: express.Response;
  user: DbUser;
  deviceName: string;
  auditAction: string;
  auditDetails: string;
}) {
  const { req, res, user: dbUser, deviceName, auditAction, auditDetails } = params;
  await initializeRealUserWorkspace(dbUser.id);

  const sessionId = crypto.randomUUID();
  const rawRefreshToken = crypto.randomBytes(32).toString('hex');
  const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  await db.insert(emailAuthSessions).values({
    userId: dbUser.id,
    sessionId,
    refreshTokenHash: hashSecretToken(rawRefreshToken),
    deviceName,
    ipAddress: req.ip || 'unknown',
    userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
    expiresAt: refreshExpiresAt,
  });

  const existingDevice = await db
    .select()
    .from(devices)
    .where(
      and(
        eq(devices.userId, dbUser.id),
        eq(devices.deviceName, deviceName),
        eq(devices.isRevoked, false),
      ),
    )
    .limit(1);

  if (existingDevice.length === 0) {
    const [createdDevice] = await db
      .insert(devices)
      .values({
        userId: dbUser.id,
        deviceName,
        platform: 'web',
        userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
        ipAddress: req.ip || 'unknown',
      })
      .returning();

    if (dbUser.loginAlertsEnabled) {
      await db.insert(auditLogs).values({
        actorId: dbUser.id,
        action: auditAction,
        targetType: 'device',
        targetId: String(createdDevice.id),
        details: auditDetails,
        ipAddress: req.ip,
      });
    }
  } else {
    await db
      .update(devices)
      .set({ lastActiveAt: new Date() })
      .where(eq(devices.id, existingDevice[0].id));
  }

  const [freshUser] = await db
    .update(users)
    .set({ isOnline: true, lastSeenAt: new Date() })
    .where(eq(users.id, dbUser.id))
    .returning();

  const accessToken = signEmailAccessToken(
    {
      sub: freshUser.id,
      uid: freshUser.uid,
      email: freshUser.email,
      sid: sessionId,
    },
    900,
  );

  setEmailRefreshCookie(res, rawRefreshToken);
  return { accessToken, expiresInSec: 900, user: sanitizeUser(freshUser) };
}

app.post('/api/auth/password/register', emailVerifyLimiter, async (req, res) => {
  try {
    const rawEmail = String(req.body?.email || '').trim().toLowerCase();
    const displayName = String(req.body?.displayName || '').trim().slice(0, 80);
    const rawUsername = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const cleanDeviceName = String(req.body?.deviceName || 'Web Brauzer').slice(0, 80);

    if (!rawEmail || rawEmail.length > 254 || !EMAIL_REGEX.test(rawEmail)) {
      return res.status(400).json({ error: 'Toʻgʻri email manzilini kiriting' });
    }
    if (displayName.length < 2) {
      return res.status(400).json({ error: 'Ism kamida 2 ta belgidan iborat boʻlishi kerak' });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Parol kamida 8 ta belgidan iborat boʻlishi kerak' });
    }

    const existingEmail = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`LOWER(${users.email}) = ${rawEmail}`)
      .limit(1);

    if (existingEmail.length > 0) {
      return res.status(409).json({
        error: 'Ushbu email allaqachon roʻyxatdan oʻtgan. Kirish boʻlimidan foydalaning',
      });
    }

    const cleanUsername = rawUsername.replace(/[^a-z0-9_]/g, '').slice(0, 28);
    if (cleanUsername) {
      if (cleanUsername.length < 3) {
        return res.status(400).json({
          error: 'Username kamida 3 ta lotin harfi yoki raqamdan iborat boʻlishi kerak',
        });
      }
      const existingUsername = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, cleanUsername))
        .limit(1);
      if (existingUsername.length > 0) {
        return res.status(409).json({ error: 'Bu username band, boshqasini tanlang' });
      }
    }

    const digest = crypto.createHash('sha256').update(rawEmail).digest('hex');
    const finalUsername =
      cleanUsername ||
      `${(rawEmail.split('@')[0] || 'uzuser').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'uzuser'}_${digest.slice(0, 5)}`;

    const [created] = await db
      .insert(users)
      .values({
        uid: `pw_${digest.slice(0, 24)}`,
        email: rawEmail,
        displayName,
        username: finalUsername,
        passwordHash: hashPasscode(password),
        role: 'user',
        isOnline: true,
        lastSeenAt: new Date(),
      })
      .returning();

    const payload = await issueUserAppSession({
      req,
      res,
      user: created,
      deviceName: cleanDeviceName,
      auditAction: 'PASSWORD_REGISTER',
      auditDetails: `Yangi hisob roʻyxatdan oʻtkazildi: ${cleanDeviceName}`,
    });

    return res.status(201).json(payload);
  } catch (error) {
    console.error('Password register error:', error);
    return res.status(500).json({ error: 'Roʻyxatdan oʻtishda server xatoligi' });
  }
});

app.post('/api/auth/password/login', emailVerifyLimiter, async (req, res) => {
  try {
    const identifier = String(req.body?.identifier || '').trim().toLowerCase().replace(/^@/, '');
    const password = String(req.body?.password || '');
    const cleanDeviceName = String(req.body?.deviceName || 'Web Brauzer').slice(0, 80);

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Email/username va parolni kiriting' });
    }

    const [foundUser] = await db
      .select()
      .from(users)
      .where(
        or(
          sql`LOWER(${users.email}) = ${identifier}`,
          sql`LOWER(${users.username}) = ${identifier}`,
        ),
      )
      .limit(1);

    if (!foundUser || !foundUser.passwordHash || !verifyPasscode(password, foundUser.passwordHash)) {
      return res.status(401).json({ error: 'Email/username yoki parol notoʻgʻri' });
    }

    if (foundUser.isSuspended) {
      return res.status(403).json({ error: 'Hisob vaqtincha bloklangan' });
    }

    const payload = await issueUserAppSession({
      req,
      res,
      user: foundUser,
      deviceName: cleanDeviceName,
      auditAction: 'PASSWORD_LOGIN',
      auditDetails: `Parol orqali kirish: ${cleanDeviceName}`,
    });

    return res.json(payload);
  } catch (error) {
    console.error('Password login error:', error);
    return res.status(500).json({ error: 'Kirishda server xatoligi' });
  }
});

// 4. Profile, Preferences, 2FA, Storage & Account Management
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: sanitizeUser(req.dbUser!) });
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const {
      displayName,
      username,
      phone,
      bio,
      statusText,
      avatarUrl,
      privacyLastSeen,
      privacyProfilePhoto,
      privacyCalls,
      privacyPhone,
      privacyOnline,
      privacyGroupInvite,
      loginAlertsEnabled,
      notificationsJson,
      appearanceJson,
      preferredLang,
      theme,
    } = req.body || {};

    const updates: Partial<typeof users.$inferInsert> = {};
    if (typeof displayName === 'string' && displayName.trim().length >= 2) {
      updates.displayName = displayName.trim().slice(0, 80);
    }
    if (typeof username === 'string' && username.trim().length >= 3) {
      const clean = username
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '')
        .slice(0, 32);
      if (clean.length >= 3) updates.username = clean;
    }
    if (typeof phone === 'string') updates.phone = phone.trim().slice(0, 32);
    if (typeof bio === 'string') updates.bio = bio.trim().slice(0, 240);
    if (typeof statusText === 'string') updates.statusText = statusText.trim().slice(0, 60);
    if (avatarUrl === null) updates.avatarUrl = null;
    if (['everyone', 'contacts', 'nobody'].includes(privacyLastSeen)) {
      updates.privacyLastSeen = privacyLastSeen;
    }
    if (['everyone', 'contacts', 'nobody'].includes(privacyProfilePhoto)) {
      updates.privacyProfilePhoto = privacyProfilePhoto;
    }
    if (['everyone', 'contacts', 'nobody'].includes(privacyCalls)) {
      updates.privacyCalls = privacyCalls;
    }
    if (['everyone', 'contacts', 'nobody'].includes(privacyPhone)) {
      updates.privacyPhone = privacyPhone;
    }
    if (['everyone', 'contacts', 'nobody'].includes(privacyOnline)) {
      updates.privacyOnline = privacyOnline;
    }
    if (['everyone', 'contacts', 'nobody'].includes(privacyGroupInvite)) {
      updates.privacyGroupInvite = privacyGroupInvite;
    }
    if (typeof loginAlertsEnabled === 'boolean') {
      updates.loginAlertsEnabled = loginAlertsEnabled;
    }
    if (typeof notificationsJson === 'string') {
      updates.notificationsJson = notificationsJson.slice(0, 2000);
    }
    if (typeof appearanceJson === 'string') {
      updates.appearanceJson = appearanceJson.slice(0, 2000);
    }
    if (['uz', 'en', 'ru'].includes(preferredLang)) updates.preferredLang = preferredLang;
    if (['dark', 'light'].includes(theme)) updates.theme = theme;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, user.id))
      .returning();

    res.json({ user: sanitizeUser(updated) });
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'Ushbu foydalanuvchi nomi band' });
    }
    console.error('Update profile failed:', error);
    res.status(500).json({ error: 'Profilni yangilashda xatolik' });
  }
});

const avatarUpload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.mimetype.toLowerCase())) {
      cb(new Error('Faqat JPG, JPEG, PNG yoki WebP rasm formatlari ruxsat etiladi'));
      return;
    }
    cb(null, true);
  },
});

app.post('/api/me/avatar', requireAuth, (req: AuthRequest, res) => {
  avatarUpload.single('avatar')(req, res, async (uploadErr: any) => {
    if (uploadErr) {
      if (uploadErr.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'Profil rasmi hajmi 5 MB dan oshmasligi kerak' });
      }
      return res.status(400).json({ error: uploadErr.message || 'Rasm yuklashda xatolik' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Rasm fayli tanlanmadi' });
    }

    const user = req.dbUser!;
    try {
      const headerBuf = Buffer.alloc(16);
      const fd = fs.openSync(req.file.path, 'r');
      try {
        fs.readSync(fd, headerBuf, 0, 16, 0);
      } finally {
        fs.closeSync(fd);
      }

      const detectedMime = detectImageMimeFromBuffer(headerBuf);
      if (!detectedMime) {
        fs.unlink(req.file.path, () => {});
        return res.status(400).json({
          error: 'Yaroqsiz rasm fayli. Haqiqiy JPG, PNG yoki WebP rasm yuklang.',
        });
      }

      // Calculate old local avatar size to adjust storageUsedBytes accurately
      let oldFreedBytes = 0;
      const oldFilename = extractLocalUploadFilename(user.avatarUrl);
      if (oldFilename) {
        const oldSafePath = resolveSafeUploadPath(UPLOADS_DIR, oldFilename);
        if (oldSafePath && fs.existsSync(oldSafePath)) {
          try {
            oldFreedBytes = fs.statSync(oldSafePath).size;
            fs.unlinkSync(oldSafePath);
          } catch {}
        }
      }

      const quotaBytes = (user.storageQuotaMb || 500) * 1024 * 1024;
      const nextUsed = Math.max(0, (user.storageUsedBytes || 0) - oldFreedBytes) + req.file.size;
      if (nextUsed > quotaBytes) {
        fs.unlink(req.file.path, () => {});
        return res.status(413).json({ error: 'Foydalanuvchi xotira kvotasi toʻldi' });
      }

      const rawAvatarPath = `/uploads/${req.file.filename}`;
      const [updated] = await db
        .update(users)
        .set({
          avatarUrl: rawAvatarPath,
          storageUsedBytes: nextUsed,
        })
        .where(eq(users.id, user.id))
        .returning();

      const sanitized = sanitizeUser(updated);
      sendToUsers(Array.from(wsClients.keys()), 'user:updated', {
        userId: updated.id,
        avatarUrl: sanitized.avatarUrl,
        displayName: updated.displayName,
      });

      return res.status(200).json({
        user: sanitized,
        avatarUrl: sanitized.avatarUrl,
      });
    } catch (error) {
      fs.unlink(req.file.path, () => {});
      console.error('Avatar upload failed:', error);
      return res.status(500).json({ error: 'Profil rasmini saqlashda xatolik' });
    }
  });
});

app.delete('/api/me/avatar', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    let freedBytes = 0;
    const oldFilename = extractLocalUploadFilename(user.avatarUrl);
    if (oldFilename) {
      const oldSafePath = resolveSafeUploadPath(UPLOADS_DIR, oldFilename);
      if (oldSafePath && fs.existsSync(oldSafePath)) {
        try {
          freedBytes = fs.statSync(oldSafePath).size;
          fs.unlinkSync(oldSafePath);
        } catch {}
      }
    }

    const nextUsed = Math.max(0, (user.storageUsedBytes || 0) - freedBytes);
    const [updated] = await db
      .update(users)
      .set({ avatarUrl: null, storageUsedBytes: nextUsed })
      .where(eq(users.id, user.id))
      .returning();

    const sanitized = sanitizeUser(updated);
    sendToUsers(Array.from(wsClients.keys()), 'user:updated', {
      userId: updated.id,
      avatarUrl: null,
      displayName: updated.displayName,
    });

    res.json({ user: sanitized });
  } catch (error) {
    console.error('Delete avatar failed:', error);
    res.status(500).json({ error: 'Profil rasmini oʻchirishda xatolik' });
  }
});

app.post('/api/me/2fa/set', requireAuth, async (req: AuthRequest, res) => {
  try {
    const passcode = String(req.body?.passcode || '').trim();
    if (passcode.length < 4 || passcode.length > 64) {
      return res.status(400).json({ error: 'Parol 4 dan 64 tagacha belgidan iborat boʻlishi kerak' });
    }
    const twoFactorHash = hashPasscode(passcode);
    const [updated] = await db
      .update(users)
      .set({ twoFactorEnabled: true, twoFactorHash })
      .where(eq(users.id, req.dbUser!.id))
      .returning();

    await db.insert(auditLogs).values({
      actorId: req.dbUser!.id,
      action: 'TWO_FACTOR_ENABLED',
      targetType: 'user',
      targetId: String(req.dbUser!.id),
      details: 'Ikki bosqichli himoya paroli yoqildi',
      ipAddress: req.ip,
    });
    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    console.error('Set 2FA failed:', error);
    res.status(500).json({ error: '2FA oʻrnatishda xatolik' });
  }
});

app.post('/api/me/2fa/verify', requireAuth, async (req: AuthRequest, res) => {
  const passcode = String(req.body?.passcode || '');
  const hash = req.dbUser!.twoFactorHash;
  if (!req.dbUser!.twoFactorEnabled || !hash) {
    return res.json({ verified: true });
  }
  const ok = verifyPasscode(passcode, hash);
  if (!ok) {
    return res.status(403).json({ error: 'Notoʻgʻri ikki bosqichli parol', verified: false });
  }
  res.json({ verified: true });
});

app.post('/api/me/2fa/disable', requireAuth, async (req: AuthRequest, res) => {
  try {
    const passcode = String(req.body?.passcode || '');
    if (req.dbUser!.twoFactorEnabled && req.dbUser!.twoFactorHash) {
      if (!verifyPasscode(passcode, req.dbUser!.twoFactorHash)) {
        return res.status(403).json({ error: 'Joriy parol notoʻgʻri' });
      }
    }
    const [updated] = await db
      .update(users)
      .set({ twoFactorEnabled: false, twoFactorHash: null })
      .where(eq(users.id, req.dbUser!.id))
      .returning();
    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    console.error('Disable 2FA failed:', error);
    res.status(500).json({ error: '2FA oʻchirishda xatolik' });
  }
});

app.get('/api/me/storage', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const [stats] = await db
      .select({
        totalBytes: sql<number>`COALESCE(SUM(${messages.mediaSize}), 0)::bigint`,
        fileCount: sql<number>`COUNT(${messages.mediaUrl})::int`,
      })
      .from(messages)
      .where(and(eq(messages.senderId, me), eq(messages.isDeleted, false)));

    res.json({
      usedBytes: Number(stats?.totalBytes || req.dbUser!.storageUsedBytes || 0),
      fileCount: stats?.fileCount || 0,
      quotaMb: req.dbUser!.storageQuotaMb || 500,
    });
  } catch (error) {
    console.error('Storage stats failed:', error);
    res.status(500).json({ error: 'Xotira statistikasini yuklashda xatolik' });
  }
});

app.get('/api/me/export', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const myContacts = await db.select().from(contacts).where(eq(contacts.ownerId, me));
    const myNotes = await db.select().from(notes).where(eq(notes.userId, me));
    const myMemberships = await db.select().from(chatMembers).where(eq(chatMembers.userId, me));
    const myMessages = await db
      .select({
        id: messages.id,
        chatId: messages.chatId,
        kind: messages.kind,
        body: messages.body,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .where(eq(messages.senderId, me))
      .orderBy(desc(messages.createdAt))
      .limit(1000);

    res.json({
      exportedAt: new Date().toISOString(),
      profile: sanitizeUser(req.dbUser!),
      contacts: myContacts,
      notes: myNotes,
      memberships: myMemberships,
      sentMessages: myMessages,
    });
  } catch (error) {
    console.error('Export failed:', error);
    res.status(500).json({ error: 'Maʼlumotlarni eksport qilishda xatolik' });
  }
});

app.delete('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    await db.insert(auditLogs).values({
      actorId: me,
      action: 'ACCOUNT_DELETED',
      targetType: 'user',
      targetId: String(me),
      details: `Foydalanuvchi oʻz hisobini oʻchirdi: ${req.dbUser!.email}`,
      ipAddress: req.ip,
    });
    await db.delete(users).where(eq(users.id, me));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete account failed:', error);
    res.status(500).json({ error: 'Hisobni oʻchirishda xatolik' });
  }
});

// 5. Devices
app.get('/api/devices', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(devices)
      .where(and(eq(devices.userId, req.dbUser!.id), eq(devices.isRevoked, false)))
      .orderBy(desc(devices.lastActiveAt));
    res.json({ devices: rows });
  } catch (error) {
    console.error('Fetch devices failed:', error);
    res.status(500).json({ error: 'Qurilmalarni yuklashda xatolik' });
  }
});

app.delete('/api/devices/others', requireAuth, async (req: AuthRequest, res) => {
  try {
    const currentDeviceId = Number(req.query.currentDeviceId || 0);
    await db
      .update(devices)
      .set({ isRevoked: true })
      .where(
        and(
          eq(devices.userId, req.dbUser!.id),
          currentDeviceId ? ne(devices.id, currentDeviceId) : sql`true`,
        ),
      );
    res.json({ ok: true });
  } catch (error) {
    console.error('Revoke other devices failed:', error);
    res.status(500).json({ error: 'Boshqa qurilmalarni uzishda xatolik' });
  }
});

app.delete('/api/devices/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const deviceId = Number(req.params.id);
    await db
      .update(devices)
      .set({ isRevoked: true })
      .where(and(eq(devices.id, deviceId), eq(devices.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Revoke device failed:', error);
    res.status(500).json({ error: 'Qurilmani uzishda xatolik' });
  }
});

// 6. User Search, Global Search & Contacts
app.get('/api/users/search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const me = req.dbUser!.id;
    const rows = await db
      .select({
        id: users.id,
        displayName: users.displayName,
        username: users.username,
        avatarUrl: users.avatarUrl,
        bio: users.bio,
        isOnline: users.isOnline,
        lastSeenAt: users.lastSeenAt,
        statusText: users.statusText,
      })
      .from(users)
      .where(
        and(
          ne(users.id, me),
          eq(users.isSuspended, false),
          q
            ? or(
                ilike(users.displayName, `%${q}%`),
                ilike(users.username, `%${q}%`),
                ilike(users.email, `%${q}%`),
              )
            : sql`true`,
        ),
      )
      .limit(25);
    res.json({
      users: rows.map((u) => ({ ...u, avatarUrl: signStoredMediaUrl(u.avatarUrl) })),
    });
  } catch (error) {
    console.error('User search failed:', error);
    res.status(500).json({ error: 'Foydalanuvchilarni qidirishda xatolik' });
  }
});

app.get('/api/search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const q = String(req.query.q || '').trim();
    const type = String(req.query.type || 'all');
    if (!q || q.length < 2) {
      return res.json({ users: [], chats: [], messages: [], files: [] });
    }

    const myMemberships = await db
      .select({ chatId: chatMembers.chatId })
      .from(chatMembers)
      .where(and(eq(chatMembers.userId, me), eq(chatMembers.isBanned, false)));
    const myChatIds = myMemberships.map((m) => m.chatId);

    const [foundUsers, foundChats] = await Promise.all([
      type === 'all' || type === 'users'
        ? db
            .select({
              id: users.id,
              displayName: users.displayName,
              username: users.username,
              avatarUrl: users.avatarUrl,
              isOnline: users.isOnline,
            })
            .from(users)
            .where(
              and(
                ne(users.id, me),
                eq(users.isSuspended, false),
                or(ilike(users.displayName, `%${q}%`), ilike(users.username, `%${q}%`)),
              ),
            )
            .limit(15)
        : Promise.resolve([]),
      type === 'all' || type === 'chats'
        ? db
            .select({
              id: chats.id,
              type: chats.type,
              title: chats.title,
              description: chats.description,
              inviteSlug: chats.inviteSlug,
              isPublic: chats.isPublic,
            })
            .from(chats)
            .where(
              and(
                or(
                  eq(chats.isPublic, true),
                  myChatIds.length > 0 ? inArray(chats.id, myChatIds) : sql`false`,
                ),
                or(ilike(chats.title, `%${q}%`), ilike(chats.description, `%${q}%`)),
              ),
            )
            .limit(15)
        : Promise.resolve([]),
    ]);

    let foundMessages: any[] = [];
    let foundFiles: any[] = [];
    if (myChatIds.length > 0 && (type === 'all' || type === 'messages' || type === 'files')) {
      const hidden = await db
        .select({ messageId: hiddenMessages.messageId })
        .from(hiddenMessages)
        .where(eq(hiddenMessages.userId, me));
      const hiddenSet = new Set(hidden.map((h) => h.messageId));

      const rawMsgs = await db
        .select({
          id: messages.id,
          chatId: messages.chatId,
          kind: messages.kind,
          body: messages.body,
          mediaName: messages.mediaName,
          mediaUrl: messages.mediaUrl,
          createdAt: messages.createdAt,
          chatTitle: chats.title,
          senderName: users.displayName,
        })
        .from(messages)
        .innerJoin(chats, eq(messages.chatId, chats.id))
        .leftJoin(users, eq(messages.senderId, users.id))
        .where(
          and(
            inArray(messages.chatId, myChatIds),
            eq(messages.isDeleted, false),
            eq(messages.isScheduledPending, false),
            or(ilike(messages.body, `%${q}%`), ilike(messages.mediaName, `%${q}%`)),
          ),
        )
        .orderBy(desc(messages.createdAt))
        .limit(40);

      const visible = rawMsgs
        .filter((m) => !hiddenSet.has(m.id))
        .map((m) => ({ ...m, mediaUrl: signStoredMediaUrl(m.mediaUrl) }));
      foundMessages = visible.filter((m) => m.kind === 'text' || type === 'messages');
      foundFiles = visible.filter((m) => m.mediaUrl !== null);
    }

    res.json({
      users: foundUsers.map((u) => ({ ...u, avatarUrl: signStoredMediaUrl(u.avatarUrl) })),
      chats: foundChats,
      messages: foundMessages.slice(0, 20),
      files: foundFiles.slice(0, 20),
    });
  } catch (error) {
    console.error('Global search failed:', error);
    res.status(500).json({ error: 'Global qidiruvda xatolik' });
  }
});

app.get('/api/contacts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: contacts.id,
        alias: contacts.alias,
        isBlocked: contacts.isBlocked,
        contactUserId: users.id,
        displayName: users.displayName,
        username: users.username,
        avatarUrl: users.avatarUrl,
        bio: users.bio,
        phone: users.phone,
        privacyPhone: users.privacyPhone,
        privacyOnline: users.privacyOnline,
        isOnline: users.isOnline,
        lastSeenAt: users.lastSeenAt,
        statusText: users.statusText,
      })
      .from(contacts)
      .innerJoin(users, eq(contacts.contactUserId, users.id))
      .where(eq(contacts.ownerId, req.dbUser!.id))
      .orderBy(asc(users.displayName));

    const safe = rows.map((c) => ({
      ...c,
      avatarUrl: signStoredMediaUrl(c.avatarUrl),
      phone: c.privacyPhone === 'nobody' ? null : c.phone,
      isOnline: c.privacyOnline === 'nobody' ? false : c.isOnline,
    }));
    res.json({ contacts: safe });
  } catch (error) {
    console.error('Fetch contacts failed:', error);
    res.status(500).json({ error: 'Kontaktlarni yuklashda xatolik' });
  }
});

app.post('/api/contacts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { contactUserId, alias } = req.body || {};
    const targetId = Number(contactUserId);
    if (!targetId || targetId === req.dbUser!.id) {
      return res.status(400).json({ error: 'Notoʻgʻri kontakt identifikatori' });
    }
    const [created] = await db
      .insert(contacts)
      .values({
        ownerId: req.dbUser!.id,
        contactUserId: targetId,
        alias: typeof alias === 'string' ? alias.slice(0, 80) : null,
      })
      .onConflictDoUpdate({
        target: [contacts.ownerId, contacts.contactUserId],
        set: { alias: typeof alias === 'string' ? alias.slice(0, 80) : null },
      })
      .returning();
    res.status(201).json({ contact: created });
  } catch (error) {
    console.error('Add contact failed:', error);
    res.status(500).json({ error: 'Kontakt qoʻshishda xatolik' });
  }
});

app.patch('/api/contacts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const alias = typeof req.body?.alias === 'string' ? req.body.alias.trim().slice(0, 80) : null;
    const [updated] = await db
      .update(contacts)
      .set({ alias })
      .where(and(eq(contacts.id, id), eq(contacts.ownerId, req.dbUser!.id)))
      .returning();
    res.json({ contact: updated });
  } catch (error) {
    console.error('Update contact failed:', error);
    res.status(500).json({ error: 'Kontaktni yangilashda xatolik' });
  }
});

app.delete('/api/contacts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db
      .delete(contacts)
      .where(and(eq(contacts.id, id), eq(contacts.ownerId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete contact failed:', error);
    res.status(500).json({ error: 'Kontaktni oʻchirishda xatolik' });
  }
});

app.get('/api/contacts/:userId/mutual', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const otherId = Number(req.params.userId);
    const result = await db.execute(sql`
      SELECT c.id, c.title, c.type
      FROM chats c
      JOIN chat_members m1 ON m1.chat_id = c.id AND m1.user_id = ${me} AND m1.is_banned = false
      JOIN chat_members m2 ON m2.chat_id = c.id AND m2.user_id = ${otherId} AND m2.is_banned = false
      WHERE c.type = 'group'
    `);
    res.json({ groups: result.rows });
  } catch (error) {
    console.error('Mutual groups failed:', error);
    res.status(500).json({ error: 'Umumiy guruhlarni olishda xatolik' });
  }
});

app.patch('/api/contacts/:contactUserId/block', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params.contactUserId);
    const blocked = Boolean(req.body?.isBlocked);
    await db
      .insert(contacts)
      .values({
        ownerId: req.dbUser!.id,
        contactUserId: targetId,
        isBlocked: blocked,
      })
      .onConflictDoUpdate({
        target: [contacts.ownerId, contacts.contactUserId],
        set: { isBlocked: blocked },
      });
    res.json({ ok: true, isBlocked: blocked });
  } catch (error) {
    console.error('Block toggle failed:', error);
    res.status(500).json({ error: 'Bloklash holatini oʻzgartirishda xatolik' });
  }
});

// 7. Media Upload (with Storage Quota & Signed URLs)
app.post('/api/upload', requireAuth, upload.single('file'), async (req: AuthRequest, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Fayl tanlanmadi' });
    }
    const user = req.dbUser!;
    const quotaBytes = (user.storageQuotaMb || 500) * 1024 * 1024;
    if ((user.storageUsedBytes || 0) + req.file.size > quotaBytes) {
      fs.unlink(req.file.path, () => {});
      return res.status(413).json({ error: 'Foydalanuvchi fayl xotira kvotasi toʻldi' });
    }

    await db
      .update(users)
      .set({ storageUsedBytes: sql`${users.storageUsedBytes} + ${req.file.size}` })
      .where(eq(users.id, user.id));

    const signedUrl = signMediaPath(req.file.filename);
    let kind: 'image' | 'video' | 'audio' | 'document' = 'document';
    if (req.file.mimetype.startsWith('image/')) kind = 'image';
    else if (req.file.mimetype.startsWith('video/')) kind = 'video';
    else if (req.file.mimetype.startsWith('audio/')) kind = 'audio';

    res.status(201).json({
      url: signedUrl,
      rawPath: `/uploads/${req.file.filename}`,
      kind,
      mime: req.file.mimetype,
      name: req.file.originalname,
      size: req.file.size,
    });
  } catch (error) {
    console.error('Upload failed:', error);
    res.status(500).json({ error: 'Fayl yuklashda xatolik' });
  }
});

// 8. Chat Folders CRUD
app.get('/api/folders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(chatFolders)
      .where(eq(chatFolders.userId, req.dbUser!.id))
      .orderBy(asc(chatFolders.id));
    res.json({ folders: rows });
  } catch (error) {
    console.error('Fetch folders failed:', error);
    res.status(500).json({ error: 'Papkalarni yuklashda xatolik' });
  }
});

app.post('/api/folders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 32);
    const includeTypes = String(req.body?.includeTypes || 'all').slice(0, 40);
    if (!name) return res.status(400).json({ error: 'Papka nomi kerak' });
    const [created] = await db
      .insert(chatFolders)
      .values({ userId: req.dbUser!.id, name, includeTypes })
      .returning();
    res.status(201).json({ folder: created });
  } catch (error) {
    console.error('Create folder failed:', error);
    res.status(500).json({ error: 'Papka yaratishda xatolik' });
  }
});

app.delete('/api/folders/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const folderId = Number(req.params.id);
    await db
      .update(chatMembers)
      .set({ folderId: null })
      .where(and(eq(chatMembers.userId, req.dbUser!.id), eq(chatMembers.folderId, folderId)));
    await db
      .delete(chatFolders)
      .where(and(eq(chatFolders.id, folderId), eq(chatFolders.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete folder failed:', error);
    res.status(500).json({ error: 'Papkani oʻchirishda xatolik' });
  }
});

// 9. Chats, Groups, Channels
app.get('/api/chats', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const memberships = await db
      .select({
        chatId: chats.id,
        type: chats.type,
        title: chats.title,
        description: chats.description,
        avatarUrl: chats.avatarUrl,
        isPublic: chats.isPublic,
        inviteSlug: chats.inviteSlug,
        ownerId: chats.ownerId,
        slowModeSec: chats.slowModeSec,
        isEncrypted: chats.isEncrypted,
        discussionChatId: chats.discussionChatId,
        permissionsJson: chats.permissionsJson,
        updatedAt: chats.updatedAt,
        memberRole: chatMembers.role,
        unreadCount: chatMembers.unreadCount,
        isPinned: chatMembers.isPinned,
        isMuted: chatMembers.isMuted,
        isArchived: chatMembers.isArchived,
        folderId: chatMembers.folderId,
        isBanned: chatMembers.isBanned,
        draftText: chatMembers.draftText,
      })
      .from(chatMembers)
      .innerJoin(chats, eq(chatMembers.chatId, chats.id))
      .where(and(eq(chatMembers.userId, me), eq(chatMembers.isBanned, false)))
      .orderBy(desc(chatMembers.isPinned), desc(chats.updatedAt));

    if (memberships.length === 0) {
      return res.json({ chats: [] });
    }

    const chatIds = memberships.map((m) => m.chatId);

    const allMembers = await db
      .select({
        chatId: chatMembers.chatId,
        userId: users.id,
        role: chatMembers.role,
        displayName: users.displayName,
        username: users.username,
        avatarUrl: users.avatarUrl,
        isOnline: users.isOnline,
        lastSeenAt: users.lastSeenAt,
        bio: users.bio,
        privacyLastSeen: users.privacyLastSeen,
        privacyOnline: users.privacyOnline,
      })
      .from(chatMembers)
      .innerJoin(users, eq(chatMembers.userId, users.id))
      .where(and(inArray(chatMembers.chatId, chatIds), eq(chatMembers.isBanned, false)));

    const recentMessages = await db
      .select({
        id: messages.id,
        chatId: messages.chatId,
        senderId: messages.senderId,
        kind: messages.kind,
        body: messages.body,
        mediaName: messages.mediaName,
        isDeleted: messages.isDeleted,
        isEncryptedPayload: messages.isEncryptedPayload,
        createdAt: messages.createdAt,
        senderName: users.displayName,
      })
      .from(messages)
      .leftJoin(users, eq(messages.senderId, users.id))
      .where(and(inArray(messages.chatId, chatIds), eq(messages.isScheduledPending, false)))
      .orderBy(desc(messages.createdAt));

    const latestByChat = new Map<number, (typeof recentMessages)[number]>();
    for (const msg of recentMessages) {
      if (!latestByChat.has(msg.chatId)) {
        latestByChat.set(msg.chatId, msg);
      }
    }

    const latestMsgIds = Array.from(latestByChat.values()).map((m) => m.id);
    const latestReceiptRows =
      latestMsgIds.length > 0
        ? await db
            .select({
              messageId: messageReceipts.messageId,
              status: messageReceipts.status,
            })
            .from(messageReceipts)
            .where(inArray(messageReceipts.messageId, latestMsgIds))
        : [];

    const latestStatusMap = new Map<number, 'sent' | 'delivered' | 'read'>();
    for (const row of latestReceiptRows) {
      const prev = latestStatusMap.get(row.messageId);
      if (row.status === 'read') latestStatusMap.set(row.messageId, 'read');
      else if (row.status === 'delivered' && prev !== 'read') {
        latestStatusMap.set(row.messageId, 'delivered');
      } else if (!prev) {
        latestStatusMap.set(row.messageId, 'sent');
      }
    }

    const membersByChat = new Map<number, (typeof allMembers)[number][]>();
    for (const mem of allMembers) {
      const list = membersByChat.get(mem.chatId) || [];
      list.push(mem);
      membersByChat.set(mem.chatId, list);
    }

    const enriched = memberships.map((chat) => {
      const mems = membersByChat.get(chat.chatId) || [];
      const isSelfChat = chat.type === 'direct' && mems.length === 1;
      const peer =
        chat.type === 'direct' && !isSelfChat
          ? mems.find((m) => m.userId !== me) || null
          : null;
      const rawLast = latestByChat.get(chat.chatId) || null;
      const lastMessage = rawLast
        ? {
            ...rawLast,
            deliveryStatus: latestStatusMap.get(rawLast.id) || 'sent',
          }
        : null;

      return {
        id: chat.chatId,
        type: chat.type,
        isSelfChat,
        title: isSelfChat
          ? 'Saqlangan xabarlar'
          : chat.type === 'direct'
            ? peer?.displayName || 'Foydalanuvchi'
            : chat.title,
        description: isSelfChat
          ? 'Oʻzingiz uchun shaxsiy xabarlar va fayllar ombori'
          : chat.type === 'direct'
            ? peer?.bio
            : chat.description,
        avatarUrl: isSelfChat
          ? null
          : chat.type === 'direct'
            ? signStoredMediaUrl(peer?.avatarUrl)
            : signStoredMediaUrl(chat.avatarUrl),
        isPublic: chat.isPublic,
        inviteSlug: chat.inviteSlug,
        ownerId: chat.ownerId,
        slowModeSec: chat.slowModeSec,
        isEncrypted: chat.isEncrypted,
        discussionChatId: chat.discussionChatId,
        permissionsJson: chat.permissionsJson,
        memberRole: chat.memberRole,
        unreadCount: chat.unreadCount,
        isPinned: chat.isPinned,
        isMuted: chat.isMuted,
        isArchived: chat.isArchived,
        folderId: chat.folderId,
        draftText: chat.draftText || '',
        memberCount: mems.length,
        peer: peer
          ? {
              id: peer.userId,
              displayName: peer.displayName,
              username: peer.username,
              avatarUrl: signStoredMediaUrl(peer.avatarUrl),
              isOnline: peer.privacyOnline === 'nobody' ? false : peer.isOnline,
              lastSeenAt: peer.privacyLastSeen === 'nobody' ? null : peer.lastSeenAt,
              bio: peer.bio,
            }
          : null,
        lastMessage,
        updatedAt: lastMessage?.createdAt || chat.updatedAt,
      };
    });

    enriched.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    res.json({ chats: enriched });
  } catch (error) {
    console.error('Fetch chats failed:', error);
    res.status(500).json({ error: 'Chatlarni yuklashda xatolik' });
  }
});

app.get('/api/chats/discover', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const publicChats = await db
      .select({
        id: chats.id,
        type: chats.type,
        title: chats.title,
        description: chats.description,
        inviteSlug: chats.inviteSlug,
        createdAt: chats.createdAt,
      })
      .from(chats)
      .where(and(eq(chats.isPublic, true), ne(chats.type, 'direct')))
      .orderBy(desc(chats.createdAt))
      .limit(40);
    res.json({ chats: publicChats });
  } catch (error) {
    console.error('Discover chats failed:', error);
    res.status(500).json({ error: 'Ochiq guruh va kanallarni yuklashda xatolik' });
  }
});

app.post('/api/chats', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const {
      type,
      peerUserId,
      title,
      description,
      isPublic,
      memberIds,
      isEncrypted = false,
    } = req.body || {};

    if (type === 'self') {
      const existingSelf = await db.execute(sql`
        SELECT c.id
        FROM chats c
        JOIN chat_members m1 ON m1.chat_id = c.id AND m1.user_id = ${me}
        WHERE c.type = 'direct'
          AND (SELECT COUNT(*) FROM chat_members mx WHERE mx.chat_id = c.id) = 1
        LIMIT 1
      `);
      if (existingSelf.rows.length > 0) {
        return res.json({ chatId: Number((existingSelf.rows[0] as any).id), existing: true });
      }
      const [selfChat] = await db
        .insert(chats)
        .values({ type: 'direct', ownerId: me, title: 'Saqlangan xabarlar' })
        .returning();
      await db.insert(chatMembers).values({ chatId: selfChat.id, userId: me, role: 'owner' });
      return res.status(201).json({ chatId: selfChat.id });
    }

    if (type === 'direct') {
      const targetId = Number(peerUserId);
      if (!targetId || targetId === me) {
        return res.status(400).json({ error: 'Suhbatdosh tanlanmadi' });
      }
      if (await isBlockedBetween(me, targetId)) {
        return res.status(403).json({ error: 'Ushbu foydalanuvchi bilan aloqa bloklangan' });
      }

      if (!isEncrypted) {
        const existing = await db.execute(sql`
          SELECT c.id
          FROM chats c
          JOIN chat_members m1 ON m1.chat_id = c.id AND m1.user_id = ${me}
          JOIN chat_members m2 ON m2.chat_id = c.id AND m2.user_id = ${targetId}
          WHERE c.type = 'direct' AND c.is_encrypted = false
          LIMIT 1
        `);
        if (existing.rows.length > 0) {
          return res.json({ chatId: Number((existing.rows[0] as any).id), existing: true });
        }
      }

      const [chat] = await db
        .insert(chats)
        .values({ type: 'direct', ownerId: me, isEncrypted: Boolean(isEncrypted) })
        .returning();

      await db.insert(chatMembers).values([
        { chatId: chat.id, userId: me, role: 'member' },
        { chatId: chat.id, userId: targetId, role: 'member' },
      ]);

      sendToUsers([me, targetId], 'chat:created', { chatId: chat.id });
      return res.status(201).json({ chatId: chat.id });
    }

    if (type === 'group' || type === 'channel') {
      if (!title || String(title).trim().length < 2) {
        return res.status(400).json({ error: 'Nom kamida 2 ta belgidan iborat boʻlishi kerak' });
      }
      const slugBase = String(title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 24);
      const inviteSlug = `${slugBase || type}-${crypto.randomBytes(3).toString('hex')}`;

      const [chat] = await db
        .insert(chats)
        .values({
          type,
          title: String(title).trim().slice(0, 80),
          description: typeof description === 'string' ? description.trim().slice(0, 300) : '',
          isPublic: Boolean(isPublic),
          inviteSlug,
          ownerId: me,
        })
        .returning();

      const uniqueMembers = Array.from(
        new Set<number>(
          Array.isArray(memberIds)
            ? memberIds.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n !== me)
            : [],
        ),
      );

      await db.insert(chatMembers).values([
        { chatId: chat.id, userId: me, role: 'owner' },
        ...uniqueMembers.map((uid) => ({
          chatId: chat.id,
          userId: uid,
          role: 'member',
        })),
      ]);

      await db.insert(messages).values({
        chatId: chat.id,
        senderId: me,
        kind: 'system',
        body:
          type === 'channel'
            ? `«${chat.title}» kanali yaratildi`
            : `«${chat.title}» guruhi yaratildi`,
      });

      sendToUsers([me, ...uniqueMembers], 'chat:created', { chatId: chat.id });
      return res.status(201).json({ chatId: chat.id, inviteSlug });
    }

    return res.status(400).json({ error: 'Notoʻgʻri chat turi' });
  } catch (error) {
    console.error('Create chat failed:', error);
    res.status(500).json({ error: 'Chat yaratishda xatolik' });
  }
});

app.patch('/api/chats/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    const me = req.dbUser!.id;
    const [myMem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)))
      .limit(1);

    if (!myMem || !['owner', 'admin'].includes(myMem.role)) {
      return res.status(403).json({ error: 'Faqat guruh/kanal egasi yoki admini sozlamalarni oʻzgartira oladi' });
    }

    const { title, description, isPublic, slowModeSec, permissionsJson, avatarUrl, discussionChatId } =
      req.body || {};
    const updates: Partial<typeof chats.$inferInsert> = { updatedAt: new Date() };
    if (typeof title === 'string' && title.trim().length >= 2) {
      updates.title = title.trim().slice(0, 80);
    }
    if (typeof description === 'string') {
      updates.description = description.trim().slice(0, 300);
    }
    if (typeof isPublic === 'boolean') updates.isPublic = isPublic;
    if (typeof slowModeSec === 'number' && slowModeSec >= 0 && slowModeSec <= 3600) {
      updates.slowModeSec = Math.round(slowModeSec);
    }
    if (typeof permissionsJson === 'string') {
      updates.permissionsJson = permissionsJson.slice(0, 1000);
    }
    if (typeof avatarUrl === 'string' || avatarUrl === null) {
      updates.avatarUrl = avatarUrl;
    }
    if (discussionChatId === null || Number.isInteger(Number(discussionChatId))) {
      updates.discussionChatId = discussionChatId ? Number(discussionChatId) : null;
    }

    const [updated] = await db
      .update(chats)
      .set(updates)
      .where(eq(chats.id, chatId))
      .returning();

    await broadcastToChat(chatId, 'chat:updated', { chatId });
    res.json({ chat: updated });
  } catch (error) {
    console.error('Update chat failed:', error);
    res.status(500).json({ error: 'Chat sozlamalarini yangilashda xatolik' });
  }
});

app.post('/api/chats/join/:slug', requireAuth, async (req: AuthRequest, res) => {
  try {
    const slug = String(req.params.slug || '').trim();
    const [chat] = await db
      .select()
      .from(chats)
      .where(eq(chats.inviteSlug, slug))
      .limit(1);
    if (!chat) {
      return res.status(404).json({ error: 'Taklif havolasi topilmadi' });
    }

    const [existing] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chat.id), eq(chatMembers.userId, req.dbUser!.id)))
      .limit(1);

    if (existing?.isBanned) {
      return res.status(403).json({ error: 'Siz ushbu guruhdan chetlatilgansiz' });
    }

    await db
      .insert(chatMembers)
      .values({ chatId: chat.id, userId: req.dbUser!.id, role: 'member' })
      .onConflictDoNothing();

    res.json({ chatId: chat.id });
  } catch (error) {
    console.error('Join chat failed:', error);
    res.status(500).json({ error: 'Chatga qoʻshilishda xatolik' });
  }
});

app.post('/api/chats/:id/views', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    const me = req.dbUser!.id;
    const [mem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)))
      .limit(1);
    if (!mem) return res.status(403).json({ error: 'Ruxsat yoʻq' });

    const messageIds = Array.isArray(req.body?.messageIds)
      ? req.body.messageIds.map(Number).filter(Number.isInteger).slice(0, 50)
      : [];
    if (messageIds.length > 0) {
      await db
        .update(messages)
        .set({ viewsCount: sql`${messages.viewsCount} + 1` })
        .where(and(eq(messages.chatId, chatId), inArray(messages.id, messageIds)));
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Increment views failed:', error);
    res.status(500).json({ error: 'Koʻrishlar sonini yangilashda xatolik' });
  }
});

app.patch('/api/chats/:id/member', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    const me = req.dbUser!.id;
    const { isPinned, isMuted, isArchived, folderId, draftText, markRead } = req.body || {};

    const updates: Partial<typeof chatMembers.$inferInsert> = {};
    if (typeof isPinned === 'boolean') updates.isPinned = isPinned;
    if (typeof isMuted === 'boolean') updates.isMuted = isMuted;
    if (typeof isArchived === 'boolean') updates.isArchived = isArchived;
    if (folderId === null || Number.isInteger(Number(folderId))) {
      updates.folderId = folderId === null ? null : Number(folderId);
    }
    if (typeof draftText === 'string') updates.draftText = draftText.slice(0, 2000);
    if (markRead === true) updates.unreadCount = 0;

    if (Object.keys(updates).length > 0) {
      await db
        .update(chatMembers)
        .set(updates)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)));
    }

    if (markRead === true) {
      const unreadMsgs = await db
        .select({ id: messages.id })
        .from(messages)
        .where(and(eq(messages.chatId, chatId), ne(messages.senderId, me)))
        .orderBy(desc(messages.createdAt))
        .limit(50);

      for (const m of unreadMsgs) {
        await db
          .insert(messageReceipts)
          .values({ messageId: m.id, userId: me, status: 'read', updatedAt: new Date() })
          .onConflictDoUpdate({
            target: [messageReceipts.messageId, messageReceipts.userId],
            set: { status: 'read', updatedAt: new Date() },
          });
      }
      await broadcastToChat(chatId, 'receipt:update', { chatId, readerId: me, status: 'read' });
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Update chat member state failed:', error);
    res.status(500).json({ error: 'Chat holatini yangilashda xatolik' });
  }
});

app.post('/api/chats/:id/leave', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    if (!Number.isInteger(chatId) || chatId <= 0) {
      return res.status(400).json({ error: 'Notoʻgʻri chat ID' });
    }
    const me = req.dbUser!.id;
    const [chat] = await db.select().from(chats).where(eq(chats.id, chatId)).limit(1);
    if (!chat) return res.status(404).json({ error: 'Chat topilmadi' });
    if (chat.type === 'direct') {
      return res.status(400).json({ error: 'Shaxsiy chatdan chiqib boʻlmaydi, uni arxivlashingiz mumkin' });
    }
    const [mem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)))
      .limit(1);
    if (!mem) return res.status(403).json({ error: 'Siz ushbu chat aʼzosi emassiz' });
    if (mem.role === 'owner') {
      return res.status(400).json({ error: 'Chat egasi avval boshqaruvni topshirishi yoki chatni yopishi kerak' });
    }
    await db
      .delete(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)));
    await broadcastToChat(chatId, 'chat:updated', { chatId });
    return res.json({ ok: true });
  } catch (error) {
    console.error('Leave chat failed:', error);
    return res.status(500).json({ error: 'Chatdan chiqishda xatolik' });
  }
});

app.post('/api/chats/:id/clear', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    if (!Number.isInteger(chatId) || chatId <= 0) {
      return res.status(400).json({ error: 'Notoʻgʻri chat ID' });
    }
    const me = req.dbUser!.id;
    const [mem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)))
      .limit(1);
    if (!mem || mem.isBanned) return res.status(403).json({ error: 'Ruxsat yoʻq' });

    const chatMsgs = await db
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.chatId, chatId));

    if (chatMsgs.length > 0) {
      await db
        .insert(hiddenMessages)
        .values(chatMsgs.map((m) => ({ messageId: m.id, userId: me })))
        .onConflictDoNothing();
    }
    await db
      .update(chatMembers)
      .set({ unreadCount: 0 })
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)));
    return res.json({ ok: true, cleared: chatMsgs.length });
  } catch (error) {
    console.error('Clear chat history failed:', error);
    return res.status(500).json({ error: 'Chat tarixini tozalashda xatolik' });
  }
});

app.get('/api/chats/:id/members', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    const me = req.dbUser!.id;
    const [membership] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)))
      .limit(1);
    if (!membership || membership.isBanned) {
      return res.status(403).json({ error: 'Ushbu chatga ruxsat yoʻq' });
    }

    const rows = await db
      .select({
        userId: users.id,
        role: chatMembers.role,
        isBanned: chatMembers.isBanned,
        restrictedUntil: chatMembers.restrictedUntil,
        displayName: users.displayName,
        username: users.username,
        avatarUrl: users.avatarUrl,
        isOnline: users.isOnline,
      })
      .from(chatMembers)
      .innerJoin(users, eq(chatMembers.userId, users.id))
      .where(eq(chatMembers.chatId, chatId));

    res.json({
      members: rows.map((m) => ({ ...m, avatarUrl: signStoredMediaUrl(m.avatarUrl) })),
    });
  } catch (error) {
    console.error('Get chat members failed:', error);
    res.status(500).json({ error: 'Aʼzolarni yuklashda xatolik' });
  }
});

app.post('/api/chats/:id/members', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    const me = req.dbUser!.id;
    const { action, userId, role, restrictedMinutes } = req.body || {};

    const [myMembership] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)))
      .limit(1);

    if (!myMembership || !['owner', 'admin', 'moderator'].includes(myMembership.role)) {
      return res.status(403).json({ error: 'Faqat administratorlar aʼzolarni boshqara oladi' });
    }

    const targetId = Number(userId);
    if (!targetId) return res.status(400).json({ error: 'Foydalanuvchi ID si kerak' });

    const [targetMembership] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, targetId)))
      .limit(1);

    if (targetMembership?.role === 'owner' && action !== 'add') {
      return res.status(403).json({ error: 'Guruh/kanal egasining huquqlarini oʻzgartirib boʻlmaydi' });
    }

    if (action === 'add') {
      await db
        .insert(chatMembers)
        .values({ chatId, userId: targetId, role: 'member', isBanned: false })
        .onConflictDoUpdate({
          target: [chatMembers.chatId, chatMembers.userId],
          set: { isBanned: false },
        });
    } else if (action === 'role' && ['admin', 'moderator', 'member'].includes(role)) {
      if (role === 'admin' && !['owner', 'admin'].includes(myMembership.role)) {
        return res.status(403).json({ error: 'Moderator admin tayinlay olmaydi' });
      }
      await db
        .update(chatMembers)
        .set({ role })
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, targetId)));
    } else if (action === 'ban') {
      await db
        .update(chatMembers)
        .set({ isBanned: true })
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, targetId)));
    } else if (action === 'unban') {
      await db
        .update(chatMembers)
        .set({ isBanned: false, restrictedUntil: null })
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, targetId)));
    } else if (action === 'restrict') {
      const mins = Math.max(1, Math.min(43200, Number(restrictedMinutes) || 60));
      const until = new Date(Date.now() + mins * 60_000);
      await db
        .update(chatMembers)
        .set({ restrictedUntil: until })
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, targetId)));
    } else if (action === 'remove') {
      await db
        .delete(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, targetId)));
    }

    await broadcastToChat(chatId, 'chat:updated', { chatId });
    res.json({ ok: true });
  } catch (error) {
    console.error('Manage chat member failed:', error);
    res.status(500).json({ error: 'Aʼzoni boshqarishda xatolik' });
  }
});

function buildPollSummary(
  rawBody: string,
  votes: Array<{ userId: number; optionIndex: number }>,
  viewerId: number,
) {
  try {
    const parsed = JSON.parse(rawBody);
    const optionsList: string[] = Array.isArray(parsed?.options)
      ? parsed.options.map((o: any) => String(o)).slice(0, 10)
      : [];
    if (!parsed?.question || optionsList.length < 2) return null;

    const uniqueVoters = new Set(votes.map((v) => v.userId));
    const totalVotes = uniqueVoters.size;
    const myVotes = votes.filter((v) => v.userId === viewerId).map((v) => v.optionIndex);

    const options = optionsList.map((text, idx) => {
      const count = votes.filter((v) => v.optionIndex === idx).length;
      const percentage = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
      return { text, count, percentage };
    });

    return {
      question: String(parsed.question),
      options,
      allowsMultiple: Boolean(parsed.allowsMultiple),
      isAnonymous: parsed.isAnonymous !== false,
      isQuiz: Boolean(parsed.isQuiz),
      correctOptionIndex:
        typeof parsed.correctOptionIndex === 'number' ? parsed.correctOptionIndex : null,
      totalVotes,
      myVotes,
    };
  } catch {
    return null;
  }
}

// 10. Messages Engine (Cursor Pagination, Hidden-for-me, Scheduled, Reactions, Comments)
async function hydrateMessages(
  chatId: number,
  viewerId: number,
  opts?: { q?: string; mediaOnly?: boolean; beforeId?: number; limit?: number },
) {
  const limit = Math.min(100, Math.max(1, opts?.limit || 60));

  const hidden = await db
    .select({ messageId: hiddenMessages.messageId })
    .from(hiddenMessages)
    .where(eq(hiddenMessages.userId, viewerId));
  const hiddenIds = new Set(hidden.map((h) => h.messageId));

  const rawRows = await db
    .select({
      id: messages.id,
      chatId: messages.chatId,
      senderId: messages.senderId,
      clientMutationId: messages.clientMutationId,
      replyToId: messages.replyToId,
      forwardedFromChatId: messages.forwardedFromChatId,
      topic: messages.topic,
      kind: messages.kind,
      body: messages.body,
      mediaUrl: messages.mediaUrl,
      mediaMime: messages.mediaMime,
      mediaName: messages.mediaName,
      mediaSize: messages.mediaSize,
      mediaDurationSec: messages.mediaDurationSec,
      linkPreviewJson: messages.linkPreviewJson,
      isPinned: messages.isPinned,
      isEdited: messages.isEdited,
      isDeleted: messages.isDeleted,
      isSilent: messages.isSilent,
      isEncryptedPayload: messages.isEncryptedPayload,
      scheduledAt: messages.scheduledAt,
      isScheduledPending: messages.isScheduledPending,
      viewsCount: messages.viewsCount,
      createdAt: messages.createdAt,
      updatedAt: messages.updatedAt,
      senderName: users.displayName,
      senderAvatar: users.avatarUrl,
    })
    .from(messages)
    .leftJoin(users, eq(messages.senderId, users.id))
    .where(
      and(
        eq(messages.chatId, chatId),
        opts?.beforeId ? lt(messages.id, opts.beforeId) : sql`true`,
        opts?.q ? ilike(messages.body, `%${opts.q}%`) : sql`true`,
        opts?.mediaOnly ? ne(messages.kind, 'text') : sql`true`,
        or(
          eq(messages.isScheduledPending, false),
          eq(messages.senderId, viewerId),
        ),
      ),
    )
    .orderBy(desc(messages.id))
    .limit(limit + 1);

  const hasMore = rawRows.length > limit;
  const rows = rawRows
    .slice(0, limit)
    .reverse()
    .filter((r) => !hiddenIds.has(r.id));

  if (rows.length === 0) {
    return { items: [], hasMore: false };
  }

  const msgIds = rows.map((r) => r.id);
  const pollMsgIds = rows.filter((r) => r.kind === 'poll').map((r) => r.id);

  const [reactionsRows, receiptRows, commentCounts, pollVoteRows] = await Promise.all([
    db
      .select({
        messageId: messageReactions.messageId,
        userId: messageReactions.userId,
        emoji: messageReactions.emoji,
      })
      .from(messageReactions)
      .where(inArray(messageReactions.messageId, msgIds)),
    db
      .select({
        messageId: messageReceipts.messageId,
        userId: messageReceipts.userId,
        status: messageReceipts.status,
      })
      .from(messageReceipts)
      .where(inArray(messageReceipts.messageId, msgIds)),
    db
      .select({
        messageId: channelComments.messageId,
        count: sql<number>`count(*)::int`,
      })
      .from(channelComments)
      .where(inArray(channelComments.messageId, msgIds))
      .groupBy(channelComments.messageId),
    pollMsgIds.length > 0
      ? db
          .select({
            messageId: pollVotes.messageId,
            userId: pollVotes.userId,
            optionIndex: pollVotes.optionIndex,
          })
          .from(pollVotes)
          .where(inArray(pollVotes.messageId, pollMsgIds))
      : Promise.resolve([] as Array<{ messageId: number; userId: number; optionIndex: number }>),
  ]);

  const byId = new Map(rows.map((r) => [r.id, r]));
  const commentMap = new Map(commentCounts.map((c) => [c.messageId, c.count]));

  const items = rows.map((m) => {
    const reactionsMap = new Map<string, number[]>();
    for (const r of reactionsRows) {
      if (r.messageId !== m.id) continue;
      const list = reactionsMap.get(r.emoji) || [];
      list.push(r.userId);
      reactionsMap.set(r.emoji, list);
    }
    const reactions = Array.from(reactionsMap.entries()).map(([emoji, userIds]) => ({
      emoji,
      count: userIds.length,
      userIds,
    }));

    const receipts = receiptRows.filter((rc) => rc.messageId === m.id);
    const deliveryStatus = receipts.some((rc) => rc.status === 'read')
      ? 'read'
      : receipts.some((rc) => rc.status === 'delivered')
        ? 'delivered'
        : 'sent';

    const replyTarget = m.replyToId ? byId.get(m.replyToId) : null;
    const poll =
      m.kind === 'poll' && !m.isDeleted
        ? buildPollSummary(
            m.body,
            pollVoteRows.filter((v) => v.messageId === m.id),
            viewerId,
          )
        : null;

    return {
      ...m,
      body: m.isDeleted ? 'Xabar oʻchirildi' : m.body,
      mediaUrl: m.isDeleted ? null : signStoredMediaUrl(m.mediaUrl),
      senderAvatar: signStoredMediaUrl(m.senderAvatar),
      reactions,
      poll,
      deliveryStatus,
      commentsCount: commentMap.get(m.id) || 0,
      replyTo: replyTarget
        ? {
            id: replyTarget.id,
            senderName: replyTarget.senderName || 'Foydalanuvchi',
            body: replyTarget.isDeleted ? 'Xabar oʻchirildi' : replyTarget.body,
            kind: replyTarget.kind,
          }
        : null,
    };
  });

  return { items, hasMore };
}

app.get('/api/chats/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    const me = req.dbUser!.id;
    const [membership] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)))
      .limit(1);

    if (!membership || membership.isBanned) {
      return res.status(403).json({ error: 'Ushbu chat xabarlariga ruxsat yoʻq' });
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const mediaOnly = req.query.mediaOnly === 'true';
    const beforeId = req.query.before ? Number(req.query.before) : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 60;

    const { items, hasMore } = await hydrateMessages(chatId, me, {
      q,
      mediaOnly,
      beforeId,
      limit,
    });
    res.json({ messages: items, hasMore });
  } catch (error) {
    console.error('Fetch messages failed:', error);
    res.status(500).json({ error: 'Xabarlarni yuklashda xatolik' });
  }
});

app.post('/api/chats/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    const me = req.dbUser!.id;
    const {
      clientMutationId,
      kind = 'text',
      body = '',
      replyToId,
      mediaUrl,
      mediaMime,
      mediaName,
      mediaSize,
      mediaDurationSec,
      topic,
      isSilent = false,
      isEncryptedPayload = false,
      scheduledAt,
    } = req.body || {};

    const [membership] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)))
      .limit(1);

    if (!membership || membership.isBanned) {
      return res.status(403).json({ error: 'Siz ushbu chat aʼzosi emassiz yoki chetlatilgansiz' });
    }

    if (membership.restrictedUntil && new Date(membership.restrictedUntil) > new Date()) {
      return res.status(403).json({
        error: `Xabar yuborish vaqtincha cheklangan (${new Date(membership.restrictedUntil).toLocaleTimeString('uz-UZ')} gacha)`,
      });
    }

    const [chat] = await db
      .select()
      .from(chats)
      .where(eq(chats.id, chatId))
      .limit(1);

    if (!chat) return res.status(404).json({ error: 'Chat topilmadi' });

    if (
      chat.type === 'channel' &&
      !['owner', 'admin', 'moderator'].includes(membership.role)
    ) {
      return res
        .status(403)
        .json({ error: 'Kanalga faqat adminlar xabar yubora oladi' });
    }

    // Slow mode check for regular members
    if (
      chat.slowModeSec > 0 &&
      membership.role === 'member' &&
      membership.lastMessageAt
    ) {
      const elapsedSec = (Date.now() - new Date(membership.lastMessageAt).getTime()) / 1000;
      if (elapsedSec < chat.slowModeSec) {
        const wait = Math.ceil(chat.slowModeSec - elapsedSec);
        return res.status(429).json({
          error: `Sekin rejim faol: ${wait} soniyadan keyin yozishingiz mumkin`,
        });
      }
    }

    // Block check in direct chat
    if (chat.type === 'direct') {
      const memberIds = await getChatMemberIds(chatId);
      const peerId = memberIds.find((id) => id !== me);
      if (peerId && (await isBlockedBetween(me, peerId))) {
        return res.status(403).json({ error: 'Ushbu suhbatdosh bilan yozishma bloklangan' });
      }
    }

    // Idempotency check
    if (clientMutationId) {
      const existing = await db
        .select()
        .from(messages)
        .where(eq(messages.clientMutationId, String(clientMutationId)))
        .limit(1);
      if (existing.length > 0) {
        return res.json({ message: existing[0], deduplicated: true });
      }
    }

    let cleanBody = String(body || '').trim();
    if (!cleanBody && !mediaUrl) {
      return res.status(400).json({ error: 'Boʻsh xabar yuborib boʻlmaydi' });
    }

    const validKinds = [
      'text',
      'image',
      'video',
      'audio',
      'voice',
      'document',
      'contact',
      'poll',
      'sticker',
    ];
    const safeKind = validKinds.includes(kind) ? kind : 'text';

    if (safeKind === 'poll') {
      let parsedPoll: any;
      try {
        parsedPoll = JSON.parse(cleanBody);
      } catch {
        return res.status(400).json({ error: 'Soʻrovnoma maʼlumotlari notoʻgʻri' });
      }
      const question = String(parsedPoll?.question || '').trim().slice(0, 255);
      const options = Array.isArray(parsedPoll?.options)
        ? parsedPoll.options
            .map((o: any) => String(o || '').trim().slice(0, 100))
            .filter(Boolean)
            .slice(0, 10)
        : [];
      if (!question || options.length < 2) {
        return res
          .status(400)
          .json({ error: 'Soʻrovnoma savoli va kamida 2 ta variant boʻlishi kerak' });
      }
      const isQuiz = Boolean(parsedPoll?.isQuiz);
      const correctOptionIndex =
        isQuiz &&
        typeof parsedPoll?.correctOptionIndex === 'number' &&
        parsedPoll.correctOptionIndex >= 0 &&
        parsedPoll.correctOptionIndex < options.length
          ? parsedPoll.correctOptionIndex
          : null;
      cleanBody = JSON.stringify({
        question,
        options,
        allowsMultiple: isQuiz ? false : Boolean(parsedPoll?.allowsMultiple),
        isAnonymous: parsedPoll?.isAnonymous !== false,
        isQuiz,
        correctOptionIndex,
      });
    }

    // Strip query signing when storing raw URL if signed media URL was submitted
    let storedMediaUrl = typeof mediaUrl === 'string' ? mediaUrl : null;
    if (storedMediaUrl?.startsWith('/api/media/')) {
      const cleanName = storedMediaUrl.split('?')[0].slice('/api/media/'.length);
      storedMediaUrl = `/uploads/${decodeURIComponent(cleanName)}`;
    }

    let linkPreviewJson: string | null = null;
    if (!isEncryptedPayload && cleanBody) {
      const safeLink = extractSafeLinkUrl(cleanBody);
      if (safeLink) {
        const u = new URL(safeLink);
        linkPreviewJson = JSON.stringify({ url: safeLink, host: u.hostname });
      }
    }

    let parsedSchedule: Date | null = null;
    let isScheduledPending = false;
    if (scheduledAt) {
      const d = new Date(scheduledAt);
      if (!Number.isNaN(d.getTime()) && d.getTime() > Date.now() + 5000) {
        parsedSchedule = d;
        isScheduledPending = true;
      }
    }

    const [created] = await db
      .insert(messages)
      .values({
        chatId,
        senderId: me,
        clientMutationId: clientMutationId ? String(clientMutationId) : null,
        replyToId: replyToId ? Number(replyToId) : null,
        topic: typeof topic === 'string' && topic.trim() ? topic.trim().slice(0, 40) : null,
        kind: safeKind,
        body: cleanBody,
        mediaUrl: storedMediaUrl,
        mediaMime: mediaMime || null,
        mediaName: mediaName || null,
        mediaSize: mediaSize ? Number(mediaSize) : null,
        mediaDurationSec: mediaDurationSec ? Number(mediaDurationSec) : null,
        linkPreviewJson,
        isSilent: Boolean(isSilent),
        isEncryptedPayload: Boolean(isEncryptedPayload),
        scheduledAt: parsedSchedule,
        isScheduledPending,
      })
      .returning();

    await db
      .update(chatMembers)
      .set({ draftText: '', lastMessageAt: new Date() })
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)));

    if (!isScheduledPending) {
      await db
        .update(chats)
        .set({ updatedAt: new Date() })
        .where(eq(chats.id, chatId));

      await db
        .update(chatMembers)
        .set({ unreadCount: sql`${chatMembers.unreadCount} + 1` })
        .where(and(eq(chatMembers.chatId, chatId), ne(chatMembers.userId, me)));

      // Insert pending outbox event for real background worker
      await db.insert(outboxEvents).values({
        eventType: 'MESSAGE_CREATED',
        aggregateId: String(created.id),
        payload: JSON.stringify({ chatId, senderId: me, messageId: created.id }),
        status: 'pending',
      });

      const memberIds = await getChatMemberIds(chatId);
      for (const mid of memberIds) {
        if (mid === me) continue;
        const isConnected = (wsClients.get(mid)?.size ?? 0) > 0;
        await db
          .insert(messageReceipts)
          .values({
            messageId: created.id,
            userId: mid,
            status: isConnected ? 'delivered' : 'sent',
          })
          .onConflictDoNothing();
      }
    }

    const { items } = await hydrateMessages(chatId, me, { limit: 20 });
    const fullMessage = items.find((m) => m.id === created.id) || {
      ...created,
      mediaUrl: signStoredMediaUrl(created.mediaUrl),
      senderName: req.dbUser!.displayName,
      senderAvatar: signStoredMediaUrl(req.dbUser!.avatarUrl),
      reactions: [],
      deliveryStatus: 'sent',
      commentsCount: 0,
      replyTo: null,
    };

    if (!isScheduledPending) {
      await broadcastToChat(chatId, 'message:new', fullMessage);
    }
    res.status(201).json({ message: fullMessage });
  } catch (error) {
    console.error('Send message failed:', error);
    res.status(500).json({ error: 'Xabar yuborishda xatolik' });
  }
});

app.patch('/api/messages/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    const me = req.dbUser!.id;
    const body = String(req.body?.body || '').trim();
    if (!body) return res.status(400).json({ error: 'Xabar matni boʻsh boʻlmasligi kerak' });

    const [existing] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Xabar topilmadi' });
    if (existing.senderId !== me) {
      return res.status(403).json({ error: 'Faqat oʻz xabaringizni tahrirlashingiz mumkin' });
    }

    const [updated] = await db
      .update(messages)
      .set({ body, isEdited: true, updatedAt: new Date() })
      .where(eq(messages.id, msgId))
      .returning();

    await broadcastToChat(existing.chatId, 'message:updated', updated);
    res.json({ message: updated });
  } catch (error) {
    console.error('Edit message failed:', error);
    res.status(500).json({ error: 'Xabarni tahrirlashda xatolik' });
  }
});

app.delete('/api/messages/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    const me = req.dbUser!.id;
    const scope = req.query.scope === 'me' ? 'me' : 'everyone';

    const [existing] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Xabar topilmadi' });

    const [mem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, existing.chatId), eq(chatMembers.userId, me)))
      .limit(1);

    if (!mem || mem.isBanned) {
      return res.status(403).json({ error: 'Chatga ruxsat yoʻq' });
    }

    if (scope === 'me') {
      await db
        .insert(hiddenMessages)
        .values({ messageId: msgId, userId: me })
        .onConflictDoNothing();
      return res.json({ ok: true, scope: 'me', id: msgId });
    }

    const canDeleteEveryone =
      existing.senderId === me ||
      ['owner', 'admin', 'moderator'].includes(mem.role);

    if (!canDeleteEveryone) {
      return res.status(403).json({ error: 'Hamma uchun oʻchirishga ruxsat yoʻq' });
    }

    const [updated] = await db
      .update(messages)
      .set({ isDeleted: true, body: '', mediaUrl: null, updatedAt: new Date() })
      .where(eq(messages.id, msgId))
      .returning();

    await broadcastToChat(existing.chatId, 'message:deleted', {
      id: msgId,
      chatId: existing.chatId,
    });
    res.json({ message: updated });
  } catch (error) {
    console.error('Delete message failed:', error);
    res.status(500).json({ error: 'Xabarni oʻchirishda xatolik' });
  }
});

// IDOR FIXED: verify chat membership on pin, react, forward
app.post('/api/messages/:id/pin', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    const me = req.dbUser!.id;
    const [existing] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Xabar topilmadi' });

    const [mem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, existing.chatId), eq(chatMembers.userId, me)))
      .limit(1);
    if (!mem || mem.isBanned) {
      return res.status(403).json({ error: 'Ushbu chatda xabar mahkamlashga ruxsat yoʻq' });
    }

    const [chat] = await db
      .select()
      .from(chats)
      .where(eq(chats.id, existing.chatId))
      .limit(1);
    if (
      chat &&
      chat.type !== 'direct' &&
      !['owner', 'admin', 'moderator'].includes(mem.role)
    ) {
      return res.status(403).json({ error: 'Faqat adminlar xabarni mahkamlay oladi' });
    }

    const [updated] = await db
      .update(messages)
      .set({ isPinned: !existing.isPinned })
      .where(eq(messages.id, msgId))
      .returning();

    await broadcastToChat(existing.chatId, 'message:pinned', {
      id: msgId,
      chatId: existing.chatId,
      isPinned: updated.isPinned,
    });
    res.json({ message: updated });
  } catch (error) {
    console.error('Pin message failed:', error);
    res.status(500).json({ error: 'Xabarni mahkamlashda xatolik' });
  }
});

app.post('/api/messages/:id/react', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    const me = req.dbUser!.id;
    const emoji = String(req.body?.emoji || '').slice(0, 12);
    if (!emoji) return res.status(400).json({ error: 'Emoji kerak' });

    const [msg] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!msg) return res.status(404).json({ error: 'Xabar topilmadi' });

    const [mem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, msg.chatId), eq(chatMembers.userId, me)))
      .limit(1);
    if (!mem || mem.isBanned) {
      return res.status(403).json({ error: 'Reaksiya bildirishga ruxsat yoʻq' });
    }

    const existing = await db
      .select()
      .from(messageReactions)
      .where(
        and(
          eq(messageReactions.messageId, msgId),
          eq(messageReactions.userId, me),
          eq(messageReactions.emoji, emoji),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      await db
        .delete(messageReactions)
        .where(eq(messageReactions.id, existing[0].id));
    } else {
      await db.insert(messageReactions).values({ messageId: msgId, userId: me, emoji });
    }

    const { items } = await hydrateMessages(msg.chatId, me, { limit: 60 });
    const updatedMsg = items.find((m) => m.id === msgId);
    await broadcastToChat(msg.chatId, 'message:reaction', {
      messageId: msgId,
      chatId: msg.chatId,
      reactions: updatedMsg?.reactions || [],
    });
    res.json({ reactions: updatedMsg?.reactions || [] });
  } catch (error) {
    console.error('React failed:', error);
    res.status(500).json({ error: 'Reaksiya bildirishda xatolik' });
  }
});

app.post('/api/messages/:id/vote', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    if (!Number.isInteger(msgId) || msgId <= 0) {
      return res.status(400).json({ error: 'Notoʻgʻri xabar ID' });
    }
    const me = req.dbUser!.id;
    const optionIndex = Number(req.body?.optionIndex);

    const [msg] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!msg || msg.isDeleted || msg.kind !== 'poll') {
      return res.status(404).json({ error: 'Soʻrovnoma topilmadi' });
    }

    const [mem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, msg.chatId), eq(chatMembers.userId, me)))
      .limit(1);
    if (!mem || mem.isBanned) {
      return res.status(403).json({ error: 'Ovoz berishga ruxsat yoʻq' });
    }

    const initialPoll = buildPollSummary(msg.body, [], me);
    if (!initialPoll || !Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= initialPoll.options.length) {
      return res.status(400).json({ error: 'Notoʻgʻri variant tanlandi' });
    }

    const existingVotes = await db
      .select()
      .from(pollVotes)
      .where(and(eq(pollVotes.messageId, msgId), eq(pollVotes.userId, me)));

    if (initialPoll.allowsMultiple) {
      const alreadySame = existingVotes.find((v) => v.optionIndex === optionIndex);
      if (alreadySame) {
        await db.delete(pollVotes).where(eq(pollVotes.id, alreadySame.id));
      } else {
        await db
          .insert(pollVotes)
          .values({ messageId: msgId, userId: me, optionIndex })
          .onConflictDoNothing();
      }
    } else {
      const alreadySame = existingVotes.find((v) => v.optionIndex === optionIndex);
      if (alreadySame) {
        if (!initialPoll.isQuiz) {
          await db
            .delete(pollVotes)
            .where(and(eq(pollVotes.messageId, msgId), eq(pollVotes.userId, me)));
        }
      } else {
        if (initialPoll.isQuiz && existingVotes.length > 0) {
          return res.status(400).json({ error: 'Viktorina javobini oʻzgartirib boʻlmaydi' });
        }
        await db
          .delete(pollVotes)
          .where(and(eq(pollVotes.messageId, msgId), eq(pollVotes.userId, me)));
        await db.insert(pollVotes).values({ messageId: msgId, userId: me, optionIndex });
      }
    }

    const allVotes = await db
      .select({ userId: pollVotes.userId, optionIndex: pollVotes.optionIndex })
      .from(pollVotes)
      .where(eq(pollVotes.messageId, msgId));

    const summary = buildPollSummary(msg.body, allVotes, me);
    if (summary) {
      await broadcastToChat(msg.chatId, 'message:poll', {
        messageId: msgId,
        chatId: msg.chatId,
        options: summary.options,
        totalVotes: summary.totalVotes,
      });
    }
    return res.json({ poll: summary });
  } catch (error) {
    console.error('Poll vote failed:', error);
    return res.status(500).json({ error: 'Ovoz berishda xatolik' });
  }
});

app.post('/api/messages/:id/publish-now', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    if (!Number.isInteger(msgId) || msgId <= 0) {
      return res.status(400).json({ error: 'Notoʻgʻri xabar ID' });
    }
    const me = req.dbUser!.id;
    const [existing] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Xabar topilmadi' });
    if (existing.senderId !== me) {
      return res.status(403).json({ error: 'Faqat oʻz xabaringizni darhol yuborishingiz mumkin' });
    }
    if (!existing.isScheduledPending) {
      return res.status(400).json({ error: 'Bu xabar allaqachon yuborilgan' });
    }

    const now = new Date();
    await db
      .update(messages)
      .set({ isScheduledPending: false, scheduledAt: null, createdAt: now, updatedAt: now })
      .where(eq(messages.id, msgId));

    await db.update(chats).set({ updatedAt: now }).where(eq(chats.id, existing.chatId));
    await db
      .update(chatMembers)
      .set({ unreadCount: sql`${chatMembers.unreadCount} + 1` })
      .where(and(eq(chatMembers.chatId, existing.chatId), ne(chatMembers.userId, me)));

    const { items } = await hydrateMessages(existing.chatId, me, { limit: 20 });
    const hydrated = items.find((m) => m.id === msgId);
    if (hydrated) {
      await broadcastToChat(existing.chatId, 'message:new', hydrated);
    }
    return res.json({ message: hydrated });
  } catch (error) {
    console.error('Publish scheduled failed:', error);
    return res.status(500).json({ error: 'Rejalashtirilgan xabarni yuborishda xatolik' });
  }
});

app.post('/api/messages/:id/forward', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    const targetChatId = Number(req.body?.targetChatId);
    const me = req.dbUser!.id;

    const [orig] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!orig || orig.isDeleted) {
      return res.status(404).json({ error: 'Asl xabar topilmadi' });
    }

    const [srcMem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, orig.chatId), eq(chatMembers.userId, me)))
      .limit(1);
    const [dstMem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, targetChatId), eq(chatMembers.userId, me)))
      .limit(1);
    const [dstChat] = await db
      .select()
      .from(chats)
      .where(eq(chats.id, targetChatId))
      .limit(1);

    if (!srcMem || srcMem.isBanned || !dstMem || dstMem.isBanned || !dstChat) {
      return res.status(403).json({ error: 'Yoʻnaltirish uchun chat aʼzoligi talab qilinadi' });
    }

    if (
      dstChat.type === 'channel' &&
      !['owner', 'admin', 'moderator'].includes(dstMem.role)
    ) {
      return res.status(403).json({ error: 'Kanalga faqat adminlar xabar yoʻnaltira oladi' });
    }

    const [created] = await db
      .insert(messages)
      .values({
        chatId: targetChatId,
        senderId: me,
        forwardedFromChatId: orig.chatId,
        kind: orig.kind,
        body: orig.body,
        mediaUrl: orig.mediaUrl,
        mediaMime: orig.mediaMime,
        mediaName: orig.mediaName,
        mediaSize: orig.mediaSize,
        mediaDurationSec: orig.mediaDurationSec,
      })
      .returning();

    await db
      .update(chats)
      .set({ updatedAt: new Date() })
      .where(eq(chats.id, targetChatId));

    const { items } = await hydrateMessages(targetChatId, me, { limit: 20 });
    const fullMessage = items.find((m) => m.id === created.id);
    if (fullMessage) {
      await broadcastToChat(targetChatId, 'message:new', fullMessage);
    }
    res.status(201).json({ message: fullMessage || created });
  } catch (error) {
    console.error('Forward failed:', error);
    res.status(500).json({ error: 'Xabarni yoʻnaltirishda xatolik' });
  }
});

// Channel Post Comments
app.get('/api/messages/:id/comments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    const [msg] = await db.select().from(messages).where(eq(messages.id, msgId)).limit(1);
    if (!msg) return res.status(404).json({ error: 'Post topilmadi' });

    const [mem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, msg.chatId), eq(chatMembers.userId, req.dbUser!.id)))
      .limit(1);
    if (!mem || mem.isBanned) return res.status(403).json({ error: 'Ruxsat yoʻq' });

    const rows = await db
      .select({
        id: channelComments.id,
        messageId: channelComments.messageId,
        userId: channelComments.userId,
        body: channelComments.body,
        createdAt: channelComments.createdAt,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(channelComments)
      .innerJoin(users, eq(channelComments.userId, users.id))
      .where(eq(channelComments.messageId, msgId))
      .orderBy(asc(channelComments.createdAt));
    res.json({
      comments: rows.map((c) => ({ ...c, avatarUrl: signStoredMediaUrl(c.avatarUrl) })),
    });
  } catch (error) {
    console.error('Fetch comments failed:', error);
    res.status(500).json({ error: 'Izohlarni yuklashda xatolik' });
  }
});

app.post('/api/messages/:id/comments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    const body = String(req.body?.body || '').trim().slice(0, 1000);
    if (!body) return res.status(400).json({ error: 'Izoh matni kerak' });

    const [msg] = await db.select().from(messages).where(eq(messages.id, msgId)).limit(1);
    if (!msg) return res.status(404).json({ error: 'Post topilmadi' });

    const [mem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, msg.chatId), eq(chatMembers.userId, req.dbUser!.id)))
      .limit(1);
    if (!mem || mem.isBanned) return res.status(403).json({ error: 'Ruxsat yoʻq' });

    const [created] = await db
      .insert(channelComments)
      .values({ messageId: msgId, userId: req.dbUser!.id, body })
      .returning();

    const item = {
      ...created,
      displayName: req.dbUser!.displayName,
      avatarUrl: signStoredMediaUrl(req.dbUser!.avatarUrl),
    };
    await broadcastToChat(msg.chatId, 'comment:new', { messageId: msgId, comment: item });
    res.status(201).json({ comment: item });
  } catch (error) {
    console.error('Create comment failed:', error);
    res.status(500).json({ error: 'Izoh qoldirishda xatolik' });
  }
});

// 11. Personal Notes Workspace
app.get('/api/notes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notes)
      .where(eq(notes.userId, req.dbUser!.id))
      .orderBy(desc(notes.isPinned), desc(notes.updatedAt));
    res.json({ notes: rows });
  } catch (error) {
    console.error('Fetch notes failed:', error);
    res.status(500).json({ error: 'Eslatmalarni yuklashda xatolik' });
  }
});

app.post('/api/notes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { title, content, colorTag, isPinned } = req.body || {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Sarlavha kiritilishi shart' });
    }
    const [created] = await db
      .insert(notes)
      .values({
        userId: req.dbUser!.id,
        title: String(title).trim().slice(0, 120),
        content: String(content || '').slice(0, 5000),
        colorTag: ['indigo', 'emerald', 'amber', 'rose'].includes(colorTag)
          ? colorTag
          : 'indigo',
        isPinned: Boolean(isPinned),
      })
      .returning();
    res.status(201).json({ note: created });
  } catch (error) {
    console.error('Create note failed:', error);
    res.status(500).json({ error: 'Eslatma yaratishda xatolik' });
  }
});

app.patch('/api/notes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const noteId = Number(req.params.id);
    const { title, content, isPinned, colorTag } = req.body || {};
    const updates: Partial<typeof notes.$inferInsert> = { updatedAt: new Date() };
    if (typeof title === 'string') updates.title = title.trim().slice(0, 120);
    if (typeof content === 'string') updates.content = content.slice(0, 5000);
    if (typeof isPinned === 'boolean') updates.isPinned = isPinned;
    if (['indigo', 'emerald', 'amber', 'rose'].includes(colorTag)) updates.colorTag = colorTag;

    const [updated] = await db
      .update(notes)
      .set(updates)
      .where(and(eq(notes.id, noteId), eq(notes.userId, req.dbUser!.id)))
      .returning();
    res.json({ note: updated });
  } catch (error) {
    console.error('Update note failed:', error);
    res.status(500).json({ error: 'Eslatmani yangilashda xatolik' });
  }
});

app.delete('/api/notes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const noteId = Number(req.params.id);
    await db
      .delete(notes)
      .where(and(eq(notes.id, noteId), eq(notes.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete note failed:', error);
    res.status(500).json({ error: 'Eslatmani oʻchirishda xatolik' });
  }
});

// 12. Calls History (with membership & block validation)
app.get('/api/calls', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const rows = await db
      .select({
        id: calls.id,
        chatId: calls.chatId,
        callerId: calls.callerId,
        calleeId: calls.calleeId,
        callType: calls.callType,
        status: calls.status,
        startedAt: calls.startedAt,
        endedAt: calls.endedAt,
        durationSec: calls.durationSec,
      })
      .from(calls)
      .where(or(eq(calls.callerId, me), eq(calls.calleeId, me)))
      .orderBy(desc(calls.startedAt))
      .limit(50);
    res.json({ calls: rows });
  } catch (error) {
    console.error('Fetch calls failed:', error);
    res.status(500).json({ error: 'Qoʻngʻiroqlar tarixini yuklashda xatolik' });
  }
});

app.post('/api/calls', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const { chatId, calleeId, callType = 'audio', status = 'ended', durationSec = 0 } =
      req.body || {};
    const targetChatId = Number(chatId);
    const [mem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, targetChatId), eq(chatMembers.userId, me)))
      .limit(1);
    if (!mem || mem.isBanned) {
      return res.status(403).json({ error: 'Chatga ruxsat yoʻq' });
    }
    if (calleeId && (await isBlockedBetween(me, Number(calleeId)))) {
      return res.status(403).json({ error: 'Bloklangan foydalanuvchiga qoʻngʻiroq qilib boʻlmaydi' });
    }

    const [created] = await db
      .insert(calls)
      .values({
        chatId: targetChatId,
        callerId: me,
        calleeId: calleeId ? Number(calleeId) : null,
        callType: ['audio', 'video', 'group'].includes(callType) ? callType : 'audio',
        status: ['ringing', 'active', 'ended', 'missed', 'declined'].includes(status)
          ? status
          : 'ended',
        durationSec: Number(durationSec) || 0,
        endedAt: status === 'ended' ? new Date() : null,
      })
      .returning();
    res.status(201).json({ call: created });
  } catch (error) {
    console.error('Log call failed:', error);
    res.status(500).json({ error: 'Qoʻngʻiroqni saqlashda xatolik' });
  }
});

// 13. Support Tickets & Reports
app.get('/api/support', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.userId, req.dbUser!.id))
      .orderBy(desc(supportTickets.createdAt));
    res.json({ tickets: rows });
  } catch (error) {
    console.error('Fetch support failed:', error);
    res.status(500).json({ error: 'Murojaatlarni yuklashda xatolik' });
  }
});

app.post('/api/support', requireAuth, async (req: AuthRequest, res) => {
  try {
    const subject = String(req.body?.subject || '').trim().slice(0, 120);
    const message = String(req.body?.message || '').trim().slice(0, 2000);
    if (!subject || !message) {
      return res.status(400).json({ error: 'Mavzu va murojaat matni kiritilishi shart' });
    }
    const [created] = await db
      .insert(supportTickets)
      .values({ userId: req.dbUser!.id, subject, message })
      .returning();
    res.status(201).json({ ticket: created });
  } catch (error) {
    console.error('Create support ticket failed:', error);
    res.status(500).json({ error: 'Murojaat yuborishda xatolik' });
  }
});

app.post('/api/reports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { targetUserId, targetChatId, targetMessageId, reason } = req.body || {};
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ error: 'Shikoyat sababi kiritilishi shart' });
    }
    const [created] = await db
      .insert(reports)
      .values({
        reporterId: req.dbUser!.id,
        targetUserId: targetUserId ? Number(targetUserId) : null,
        targetChatId: targetChatId ? Number(targetChatId) : null,
        targetMessageId: targetMessageId ? Number(targetMessageId) : null,
        reason: String(reason).trim().slice(0, 500),
      })
      .returning();

    await db.insert(auditLogs).values({
      actorId: req.dbUser!.id,
      action: 'REPORT_SUBMITTED',
      targetType: 'report',
      targetId: String(created.id),
      details: created.reason,
    });
    res.status(201).json({ report: created });
  } catch (error) {
    console.error('Submit report failed:', error);
    res.status(500).json({ error: 'Shikoyat yuborishda xatolik' });
  }
});

// 14. E2EE Public Key Bundles & One-Time Prekeys
app.get('/api/encryption/keys', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(encryptionMetadata)
      .where(eq(encryptionMetadata.userId, req.dbUser!.id))
      .orderBy(desc(encryptionMetadata.updatedAt));
    res.json({ keys: rows });
  } catch (error) {
    console.error('Fetch encryption keys failed:', error);
    res.status(500).json({ error: 'Kalit maʼlumotlarini yuklashda xatolik' });
  }
});

app.post('/api/encryption/bundle', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const {
      identityKeyPublic,
      signedPreKeyPublic,
      fingerprint,
      keyAlgorithm = 'ECDH-P256-AES-GCM-256',
      oneTimeKeys = [],
    } = req.body || {};

    if (!identityKeyPublic || !signedPreKeyPublic) {
      return res.status(400).json({ error: 'Ochiq kalit toʻplami kerak' });
    }

    const [created] = await db
      .insert(encryptionMetadata)
      .values({
        userId: me,
        identityKeyPublic: String(identityKeyPublic).slice(0, 2000),
        signedPreKeyPublic: String(signedPreKeyPublic).slice(0, 2000),
        fingerprint: fingerprint ? String(fingerprint).slice(0, 128) : null,
        keyAlgorithm: String(keyAlgorithm).slice(0, 80),
        verified: true,
      })
      .returning();

    if (Array.isArray(oneTimeKeys) && oneTimeKeys.length > 0) {
      await db.insert(oneTimePrekeys).values(
        oneTimeKeys.slice(0, 20).map((k: any) => ({
          userId: me,
          keyId: String(k.keyId || crypto.randomUUID()).slice(0, 64),
          publicKey: String(k.publicKey || '').slice(0, 2000),
        })),
      );
    }

    await db.insert(auditLogs).values({
      actorId: me,
      action: 'CRYPTO_BUNDLE_PUBLISHED',
      targetType: 'encryption_metadata',
      targetId: String(created.id),
      details: `WebCrypto E2EE ochiq kalit eʼlon qilindi (${fingerprint || 'no-fp'})`,
    });

    res.status(201).json({ key: created });
  } catch (error) {
    console.error('Publish bundle failed:', error);
    res.status(500).json({ error: 'Kalit toʻplamini saqlashda xatolik' });
  }
});

app.get('/api/encryption/bundle/:userId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetUserId = Number(req.params.userId);
    const [latest] = await db
      .select()
      .from(encryptionMetadata)
      .where(eq(encryptionMetadata.userId, targetUserId))
      .orderBy(desc(encryptionMetadata.updatedAt))
      .limit(1);

    if (!latest) {
      return res.json({ bundle: null });
    }

    const [otpk] = await db
      .select()
      .from(oneTimePrekeys)
      .where(and(eq(oneTimePrekeys.userId, targetUserId), eq(oneTimePrekeys.used, false)))
      .limit(1);

    if (otpk) {
      await db
        .update(oneTimePrekeys)
        .set({ used: true })
        .where(eq(oneTimePrekeys.id, otpk.id));
    }

    res.json({
      bundle: {
        userId: targetUserId,
        identityKeyPublic: latest.identityKeyPublic,
        signedPreKeyPublic: latest.signedPreKeyPublic,
        fingerprint: latest.fingerprint,
        keyAlgorithm: latest.keyAlgorithm,
        oneTimePreKey: otpk ? { keyId: otpk.keyId, publicKey: otpk.publicKey } : null,
      },
    });
  } catch (error) {
    console.error('Fetch peer bundle failed:', error);
    res.status(500).json({ error: 'Suhbatdosh ochiq kalitini olishda xatolik' });
  }
});

// Legacy /api/admin/* removed — all admin operations are strictly served via /api/control/* with dedicated Control Auth & MFA.

// 16. Background Outbox & Scheduled Messages Worker
let workerRunning = false;
async function runBackgroundWorkers() {
  if (workerRunning) return;
  workerRunning = true;
  try {
    // A. Publish scheduled messages due now
    const now = new Date();
    const dueMessages = await db
      .select()
      .from(messages)
      .where(
        and(eq(messages.isScheduledPending, true), lte(messages.scheduledAt, now)),
      )
      .limit(25);

    for (const msg of dueMessages) {
      await db
        .update(messages)
        .set({ isScheduledPending: false, createdAt: now, updatedAt: now })
        .where(eq(messages.id, msg.id));

      await db
        .update(chats)
        .set({ updatedAt: now })
        .where(eq(chats.id, msg.chatId));

      if (msg.senderId) {
        const { items } = await hydrateMessages(msg.chatId, msg.senderId, { limit: 15 });
        const hydrated = items.find((i) => i.id === msg.id);
        if (hydrated) {
          await broadcastToChat(msg.chatId, 'message:new', hydrated);
        }
      }
    }

    // B. Process pending outbox events with retry + dead-letter handling
    const pendingEvents = await db
      .select()
      .from(outboxEvents)
      .where(eq(outboxEvents.status, 'pending'))
      .orderBy(asc(outboxEvents.id))
      .limit(40);

    for (const ev of pendingEvents) {
      try {
        // Validate payload JSON
        JSON.parse(ev.payload);
        await db
          .update(outboxEvents)
          .set({
            status: 'processed',
            attempts: ev.attempts + 1,
            processedAt: new Date(),
          })
          .where(eq(outboxEvents.id, ev.id));
      } catch (err: any) {
        const nextAttempts = ev.attempts + 1;
        await db
          .update(outboxEvents)
          .set({
            attempts: nextAttempts,
            status: nextAttempts >= 5 ? 'failed' : 'pending',
            lastError: String(err?.message || 'Processing error').slice(0, 300),
          })
          .where(eq(outboxEvents.id, ev.id));
      }
    }
  } catch (err) {
    console.error('Background worker tick error:', err);
  } finally {
    workerRunning = false;
  }
}

const workerTimer = setInterval(runBackgroundWorkers, 5000);

// 17. HTTP Server + Authorized WebSocket Server
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', async (ws, req) => {
  let currentUserId: number | null = null;
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const token = url.searchParams.get('token');
    if (!token) {
      ws.close(4001, 'Missing auth token');
      return;
    }
    const verified = await verifyUserBearerToken(token);
    if (!verified || verified.dbUser.isSuspended) {
      ws.close(4003, 'Account suspended or unauthorized');
      return;
    }
    const dbUser = verified.dbUser;
    currentUserId = dbUser.id;

    let set = wsClients.get(currentUserId);
    if (!set) {
      set = new Set();
      wsClients.set(currentUserId, set);
    }
    set.add(ws);

    await db
      .update(users)
      .set({ isOnline: true, lastSeenAt: new Date() })
      .where(eq(users.id, currentUserId));

    sendToUsers(Array.from(wsClients.keys()), 'presence:update', {
      userId: currentUserId,
      isOnline: dbUser.privacyOnline === 'nobody' ? false : true,
      lastSeenAt: new Date().toISOString(),
    });

    ws.send(JSON.stringify({ event: 'ws:ready', data: { userId: currentUserId } }));

    ws.on('message', async (raw) => {
      if (!currentUserId) return;
      try {
        const parsed = JSON.parse(raw.toString());
        const { event, data } = parsed || {};

        if (event === 'typing:start' || event === 'typing:stop') {
          const chatId = Number(data?.chatId);
          if (!chatId) return;
          const memberIds = await getChatMemberIds(chatId);
          if (!memberIds.includes(currentUserId)) return;
          sendToUsers(
            memberIds.filter((id) => id !== currentUserId),
            event,
            { chatId, userId: currentUserId, displayName: dbUser.displayName },
          );
        } else if (
          [
            'call:ring',
            'call:accept',
            'call:decline',
            'call:hangup',
            'call:offer',
            'call:answer',
            'call:ice',
          ].includes(event)
        ) {
          const chatId = Number(data?.chatId);
          if (!chatId) return;
          const memberIds = await getChatMemberIds(chatId);
          if (!memberIds.includes(currentUserId)) return;

          const targetUserId = Number(data?.targetUserId);
          if (targetUserId) {
            if (!memberIds.includes(targetUserId)) return;
            if (await isBlockedBetween(currentUserId, targetUserId)) return;

            if (event === 'call:ring') {
              const [target] = await db
                .select({ privacyCalls: users.privacyCalls })
                .from(users)
                .where(eq(users.id, targetUserId))
                .limit(1);
              if (target?.privacyCalls === 'nobody') return;
              if (target?.privacyCalls === 'contacts') {
                const [isContact] = await db
                  .select({ id: contacts.id })
                  .from(contacts)
                  .where(
                    and(
                      eq(contacts.ownerId, targetUserId),
                      eq(contacts.contactUserId, currentUserId),
                      eq(contacts.isBlocked, false),
                    ),
                  )
                  .limit(1);
                if (!isContact) return;
              }
            }

            sendToUsers([targetUserId], event, {
              ...data,
              fromUserId: currentUserId,
              fromName: dbUser.displayName,
              fromAvatar: dbUser.avatarUrl,
            });
          } else {
            sendToUsers(
              memberIds.filter((id) => id !== currentUserId),
              event,
              {
                ...data,
                fromUserId: currentUserId,
                fromName: dbUser.displayName,
                fromAvatar: dbUser.avatarUrl,
              },
            );
          }
        }
      } catch (err) {
        console.error('WS message error:', err);
      }
    });

    ws.on('close', async () => {
      if (!currentUserId) return;
      const userSockets = wsClients.get(currentUserId);
      if (userSockets) {
        userSockets.delete(ws);
        if (userSockets.size === 0) {
          wsClients.delete(currentUserId);
          const now = new Date();
          await db
            .update(users)
            .set({ isOnline: false, lastSeenAt: now })
            .where(eq(users.id, currentUserId));

          sendToUsers(Array.from(wsClients.keys()), 'presence:update', {
            userId: currentUserId,
            isOnline: false,
            lastSeenAt: now.toISOString(),
          });
        }
      }
    });
  } catch (error) {
    console.error('WS connection auth error:', error);
    ws.close(4003, 'Unauthorized');
  }
});

async function startServer() {
  const isControlRoute = (req: express.Request) =>
    req.hostname.startsWith('control.') ||
    req.path === '/control' ||
    req.path.startsWith('/control/');

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.use(async (req, res, next) => {
      if (
        req.method === 'GET' &&
        !req.path.startsWith('/api') &&
        !req.path.startsWith('/ws') &&
        !req.path.includes('.') &&
        isControlRoute(req)
      ) {
        try {
          const controlHtmlPath = path.resolve(process.cwd(), 'control.html');
          const rawHtml = fs.readFileSync(controlHtmlPath, 'utf-8');
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
          return;
        } catch (err) {
          next(err);
          return;
        }
      }
      next();
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (isControlRoute(req) && fs.existsSync(path.join(distDir, 'control.html'))) {
        res.sendFile(path.join(distDir, 'control.html'));
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`UzMessenger server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

const shutdown = async () => {
  clearInterval(workerTimer);
  server.close();
  await pool.end();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
