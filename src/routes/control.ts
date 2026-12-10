import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { and, desc, eq, gte, ilike, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminLoginEvents,
  adminPasswordResets,
  adminSessions,
  auditLogs,
  chats,
  devices,
  messages,
  outboxEvents,
  reports,
  supportTickets,
  systemSettings,
  users,
} from '../db/schema.ts';
import { ensureDefaultSystemSettings } from '../db/seed.ts';
import {
  buildOtpAuthUri,
  canAssignRole,
  generateRecoveryCodes,
  generateTotpSecret,
  hashPasscode,
  hashSecretToken,
  parseCookies,
  signControlToken,
  verifyControlToken,
  verifyPasscode,
  verifyTotpCode,
} from '../lib/security.ts';
import {
  type ControlRequest,
  isControlAdminRole,
  requireControlAuth,
  requireControlReauth,
  requireControlRole,
} from '../middleware/controlAuth.ts';
import type { DbUser } from '../middleware/auth.ts';

export interface ControlRouterContext {
  uploadsDir: string;
  getRuntimeMetrics: () => {
    activeWebSockets: number;
    onlineUsers: number;
    apiRequestsTotal: number;
    apiErrors4xx: number;
    apiErrors5xx: number;
  };
}

const SUPER_ADMIN_EMAILS = new Set(
  (process.env.SUPER_ADMIN_EMAILS || 'karimjonovshuhratjon6@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

const CONTROL_RT_COOKIE = 'uzm_control_rt';

function sanitizeControlAdmin(u: DbUser) {
  const {
    passwordHash: _pw,
    twoFactorHash: _a,
    adminPasswordHash: _b,
    adminMfaSecret: _c,
    adminRecoveryHashesJson: _d,
    ...safe
  } = u;
  return safe;
}

function setControlRefreshCookie(res: express.Response, refreshToken: string) {
  res.cookie(CONTROL_RT_COOKIE, refreshToken, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/control',
  });
}

function clearControlRefreshCookie(res: express.Response) {
  res.clearCookie(CONTROL_RT_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/api/control',
  });
}

function checkSameOriginOrCsrf(
  req: express.Request,
  expectedCsrf?: string,
): boolean {
  const csrfHeader = String(req.headers['x-control-csrf'] || '');
  if (expectedCsrf && csrfHeader) {
    const a = Buffer.from(csrfHeader);
    const b = Buffer.from(expectedCsrf);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
    return false;
  }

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
  const xrw = req.headers['x-requested-with'];
  return xrw === 'UzMessengerControl';
}

const controlAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Juda koʻp urinish. 15 daqiqadan keyin qayta urinib koʻring' },
});

interface ChallengeClaims {
  typ: 'mfa_setup' | 'mfa_challenge';
  uid: number;
  email: string;
  exp: number;
}

export function createControlRouter(ctx: ControlRouterContext) {
  const router = express.Router();

  async function logLoginEvent(params: {
    userId?: number | null;
    emailAttempt: string;
    eventType: string;
    req: express.Request;
    details?: string;
    isSuspicious?: boolean;
  }) {
    await db
      .insert(adminLoginEvents)
      .values({
        userId: params.userId ?? null,
        emailAttempt: params.emailAttempt.slice(0, 120),
        eventType: params.eventType,
        ipAddress: params.req.ip || null,
        userAgent: String(params.req.headers['user-agent'] || '').slice(0, 300),
        details: params.details?.slice(0, 500) || null,
        isSuspicious: Boolean(params.isSuspicious),
      })
      .catch(() => {});
  }

  async function recordAudit(params: {
    actorId: number | null;
    sessionId?: string | null;
    action: string;
    targetType: string;
    targetId?: string | null;
    details?: string;
    ipAddress?: string;
    result?: 'success' | 'denied' | 'failed';
  }) {
    await db.insert(auditLogs).values({
      actorId: params.actorId,
      sessionId: params.sessionId ?? null,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId ?? null,
      details: params.details ?? null,
      ipAddress: params.ipAddress ?? null,
      result: params.result ?? 'success',
    });
  }

  async function checkNeedsBootstrap(): Promise<boolean> {
    const existingClaimed = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          sql`${users.role} IN ('support', 'moderator', 'admin', 'super_admin')`,
          sql`${users.adminPasswordHash} IS NOT NULL`,
        ),
      )
      .limit(1);
    return existingClaimed.length === 0;
  }

  // 1. Check whether initial Super Admin claim is required
  router.get('/auth/status', async (_req, res) => {
    try {
      const needsBootstrap = await checkNeedsBootstrap();
      res.json({ needsBootstrap });
    } catch (error) {
      console.error('Control auth status error:', error);
      res.status(500).json({ error: 'Holatni tekshirishda xatolik' });
    }
  });

  // 2. First-Run Super Admin Claim / Bootstrap (locks permanently once first admin sets password)
  router.post('/auth/bootstrap', controlAuthLimiter, async (req, res) => {
    try {
      const needsBootstrap = await checkNeedsBootstrap();
      if (!needsBootstrap) {
        return res.status(403).json({ error: 'Boshqaruv tizimi allaqachon faollashtirilgan' });
      }

      const email = String(req.body?.email || '').trim().toLowerCase();
      const displayName = String(req.body?.displayName || 'Super Admin').trim().slice(0, 80);
      const password = String(req.body?.password || '');

      if (!email || !email.includes('@')) {
        return res.status(400).json({ error: 'Toʻgʻri email kiriting' });
      }
      if (!SUPER_ADMIN_EMAILS.has(email)) {
        await logLoginEvent({
          emailAttempt: email,
          eventType: 'bootstrap_denied',
          req,
          details: 'SUPER_ADMIN_EMAILS roʻyxatida boʻlmagan email bilan urinish',
          isSuspicious: true,
        });
        return res.status(403).json({
          error: 'Faqat ruxsat etilgan Super Admin emaili birinchi faollashtirishni bajara oladi',
        });
      }
      if (password.length < 10 || password.length > 128) {
        return res.status(400).json({ error: 'Parol kamida 10 ta belgidan iborat boʻlishi kerak' });
      }

      const passwordHash = hashPasscode(password);
      const mfaSecret = generateTotpSecret();
      const recovery = generateRecoveryCodes(6);

      const [existing] = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .limit(1);

      let adminUser: DbUser;
      if (existing) {
        const [updated] = await db
          .update(users)
          .set({
            role: 'super_admin',
            adminPasswordHash: passwordHash,
            adminMfaSecret: mfaSecret,
            adminMfaEnabled: false,
            adminRecoveryHashesJson: JSON.stringify(recovery.hashes),
            adminFailedAttempts: 0,
            adminLockedUntil: null,
            adminAccessSuspended: false,
          })
          .where(eq(users.id, existing.id))
          .returning();
        adminUser = updated;
      } else {
        const cleanUser = email.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 18) || 'admin';
        const [created] = await db
          .insert(users)
          .values({
            uid: `ctrl_${crypto.randomUUID()}`,
            email,
            displayName: displayName || 'Super Admin',
            username: `${cleanUser}_${crypto.randomBytes(2).toString('hex')}`,
            role: 'super_admin',
            adminPasswordHash: passwordHash,
            adminMfaSecret: mfaSecret,
            adminMfaEnabled: false,
            adminRecoveryHashesJson: JSON.stringify(recovery.hashes),
          })
          .returning();
        adminUser = created;
      }

      const setupToken = signControlToken(
        { typ: 'mfa_setup', uid: adminUser.id, email: adminUser.email },
        600,
      );

      await logLoginEvent({
        userId: adminUser.id,
        emailAttempt: email,
        eventType: 'bootstrap',
        req,
        details: 'Birinchi Super Admin hisobi daʼvo qilindi, MFA ulanishi kutilmoqda',
      });

      res.status(201).json({
        mfaEnrollmentRequired: true,
        challengeToken: setupToken,
        secret: mfaSecret,
        otpauthUri: buildOtpAuthUri(adminUser.email, mfaSecret),
        recoveryCodes: recovery.plain,
      });
    } catch (error) {
      console.error('Control bootstrap error:', error);
      res.status(500).json({ error: 'Bootstrap jarayonida xatolik' });
    }
  });

  // 3. Dedicated Admin Login (Step 1: Password verification -> Mandatory MFA Challenge)
  router.post('/auth/login', controlAuthLimiter, async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (!email || !password) {
        return res.status(400).json({ error: 'Email va parolni kiriting' });
      }

      const [user] = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .limit(1);

      if (!user || !isControlAdminRole(user.role) || !user.adminPasswordHash) {
        await logLoginEvent({
          userId: user?.id ?? null,
          emailAttempt: email,
          eventType: 'login_failed',
          req,
          details: 'Ruxsatsiz yoki mavjud boʻlmagan admin hisobiga urinish',
          isSuspicious: true,
        });
        return res.status(401).json({ error: 'Login yoki parol notoʻgʻri' });
      }

      if (user.isSuspended || user.adminAccessSuspended) {
        await logLoginEvent({
          userId: user.id,
          emailAttempt: email,
          eventType: 'login_blocked',
          req,
          details: 'Toʻxtatilgan admin hisobi kirishga urindi',
          isSuspicious: true,
        });
        return res.status(403).json({ error: 'Maʼmuriy kirishingiz toʻxtatilgan' });
      }

      if (user.adminLockedUntil && user.adminLockedUntil > new Date()) {
        return res.status(423).json({
          error: 'Koʻp notoʻgʻri urinish sabab hisob vaqtincha qulflangan. Keyinroq urinib koʻring.',
        });
      }

      const passwordOk = verifyPasscode(password, user.adminPasswordHash);
      if (!passwordOk) {
        const nextAttempts = (user.adminFailedAttempts || 0) + 1;
        const shouldLock = nextAttempts >= 5;
        await db
          .update(users)
          .set({
            adminFailedAttempts: nextAttempts,
            adminLockedUntil: shouldLock ? new Date(Date.now() + 15 * 60 * 1000) : null,
          })
          .where(eq(users.id, user.id));

        await logLoginEvent({
          userId: user.id,
          emailAttempt: email,
          eventType: shouldLock ? 'lockout' : 'login_failed',
          req,
          details: `Notoʻgʻri parol (${nextAttempts}-urinish)`,
          isSuspicious: nextAttempts >= 3,
        });
        return res.status(401).json({ error: 'Login yoki parol notoʻgʻri' });
      }

      // Reset failed attempt counter
      await db
        .update(users)
        .set({ adminFailedAttempts: 0, adminLockedUntil: null })
        .where(eq(users.id, user.id));

      if (!user.adminMfaEnabled || !user.adminMfaSecret) {
        const secret = user.adminMfaSecret || generateTotpSecret();
        const recovery = generateRecoveryCodes(6);
        await db
          .update(users)
          .set({
            adminMfaSecret: secret,
            adminRecoveryHashesJson: user.adminRecoveryHashesJson || JSON.stringify(recovery.hashes),
          })
          .where(eq(users.id, user.id));

        const setupToken = signControlToken(
          { typ: 'mfa_setup', uid: user.id, email: user.email },
          600,
        );
        return res.json({
          mfaEnrollmentRequired: true,
          challengeToken: setupToken,
          secret,
          otpauthUri: buildOtpAuthUri(user.email, secret),
          recoveryCodes: user.adminRecoveryHashesJson ? undefined : recovery.plain,
        });
      }

      const challengeToken = signControlToken(
        { typ: 'mfa_challenge', uid: user.id, email: user.email },
        300,
      );
      res.json({ mfaRequired: true, challengeToken });
    } catch (error) {
      console.error('Control login error:', error);
      res.status(500).json({ error: 'Kirishda server xatosi' });
    }
  });

  // 4. Mandatory MFA Verification (Step 2: TOTP 6-digit or one-time Recovery Code)
  router.post('/auth/mfa/verify', controlAuthLimiter, async (req, res) => {
    try {
      const challengeToken = String(req.body?.challengeToken || '');
      const code = String(req.body?.code || '').trim();
      const recoveryCode = String(req.body?.recoveryCode || '').trim().toUpperCase();

      const claims = verifyControlToken<ChallengeClaims>(challengeToken);
      if (!claims || (claims.typ !== 'mfa_setup' && claims.typ !== 'mfa_challenge')) {
        return res.status(401).json({ error: 'MFA sessiyasi muddati tugagan' });
      }

      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, claims.uid))
        .limit(1);

      if (!user || !isControlAdminRole(user.role) || user.isSuspended || user.adminAccessSuspended) {
        return res.status(403).json({ error: 'Admin hisobi faol emas' });
      }

      let verified = false;
      let recoveryHashes: string[] = [];
      try {
        recoveryHashes = user.adminRecoveryHashesJson
          ? JSON.parse(user.adminRecoveryHashesJson)
          : [];
      } catch {
        recoveryHashes = [];
      }

      if (code && user.adminMfaSecret && verifyTotpCode(user.adminMfaSecret, code, 1)) {
        verified = true;
      } else if (recoveryCode && claims.typ === 'mfa_challenge') {
        const targetHash = hashSecretToken(recoveryCode);
        const idx = recoveryHashes.indexOf(targetHash);
        if (idx !== -1) {
          verified = true;
          recoveryHashes.splice(idx, 1);
          await db
            .update(users)
            .set({ adminRecoveryHashesJson: JSON.stringify(recoveryHashes) })
            .where(eq(users.id, user.id));
        }
      }

      if (!verified) {
        await logLoginEvent({
          userId: user.id,
          emailAttempt: user.email,
          eventType: 'mfa_failed',
          req,
          details: 'Notoʻgʻri TOTP yoki tiklash kodi kiritildi',
          isSuspicious: true,
        });
        return res.status(401).json({ error: 'Tasdiqlash kodi notoʻgʻri' });
      }

      if (claims.typ === 'mfa_setup' && !user.adminMfaEnabled) {
        await db
          .update(users)
          .set({ adminMfaEnabled: true })
          .where(eq(users.id, user.id));
      }

      // Check suspicious IP vs previous successful login
      const [prevLogin] = await db
        .select()
        .from(adminLoginEvents)
        .where(
          and(
            eq(adminLoginEvents.userId, user.id),
            eq(adminLoginEvents.eventType, 'login_success'),
          ),
        )
        .orderBy(desc(adminLoginEvents.createdAt))
        .limit(1);

      const currentIp = req.ip || 'unknown';
      const isNewIp = Boolean(prevLogin?.ipAddress && prevLogin.ipAddress !== currentIp);

      const sessionId = crypto.randomUUID();
      const rawRefresh = crypto.randomBytes(32).toString('base64url');
      const csrfToken = crypto.randomBytes(24).toString('hex');
      const ua = String(req.headers['user-agent'] || '').slice(0, 200);
      const deviceName = ua.includes('Mac')
        ? 'macOS Control'
        : ua.includes('Windows')
          ? 'Windows Control'
          : 'Web Control';

      await db.insert(adminSessions).values({
        userId: user.id,
        sessionId,
        refreshTokenHash: hashSecretToken(rawRefresh),
        csrfToken,
        deviceName,
        ipAddress: currentIp,
        userAgent: ua,
        mfaVerified: true,
        lastReauthAt: new Date(),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });

      const accessToken = signControlToken(
        { typ: 'control_access', uid: user.id, sid: sessionId, role: user.role },
        900,
      );

      await logLoginEvent({
        userId: user.id,
        emailAttempt: user.email,
        eventType: 'login_success',
        req,
        details: isNewIp ? `Yangi IP manzildan kirish: ${currentIp}` : 'MFA tasdiqlandi',
        isSuspicious: isNewIp,
      });

      await recordAudit({
        actorId: user.id,
        sessionId,
        action: 'CONTROL_LOGIN',
        targetType: 'admin_session',
        targetId: sessionId,
        details: `Rol: ${user.role}`,
        ipAddress: currentIp,
      });

      setControlRefreshCookie(res, `${sessionId}.${rawRefresh}`);
      const [freshUser] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);

      res.json({
        accessToken,
        csrfToken,
        sessionId,
        admin: sanitizeControlAdmin(freshUser || user),
      });
    } catch (error) {
      console.error('Control MFA verify error:', error);
      res.status(500).json({ error: 'MFA tekshiruvida xatolik' });
    }
  });

  // 5. Refresh Token Rotation + Replay Protection + CSRF Check
  router.post('/auth/refresh', async (req, res) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const rawCookie = cookies[CONTROL_RT_COOKIE] || '';
      const dotIdx = rawCookie.indexOf('.');
      if (dotIdx === -1) {
        return res.status(401).json({ error: 'Refresh sessiyasi topilmadi' });
      }
      const sessionId = rawCookie.slice(0, dotIdx);
      const rawToken = rawCookie.slice(dotIdx + 1);

      const [session] = await db
        .select()
        .from(adminSessions)
        .where(eq(adminSessions.sessionId, sessionId))
        .limit(1);

      if (!session || session.revokedAt || session.expiresAt < new Date()) {
        clearControlRefreshCookie(res);
        return res.status(401).json({ error: 'Sessiya bekor qilingan yoki muddati tugagan' });
      }

      if (!checkSameOriginOrCsrf(req, session.csrfToken)) {
        return res.status(403).json({ error: 'CSRF tekshiruvi muvaffaqiyatsiz' });
      }

      const presentedHash = hashSecretToken(rawToken);
      const expectedBuf = Buffer.from(session.refreshTokenHash, 'hex');
      const actualBuf = Buffer.from(presentedHash, 'hex');
      if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
        // Refresh token replay detected -> revoke all sessions for this admin!
        await db
          .update(adminSessions)
          .set({ revokedAt: new Date() })
          .where(and(eq(adminSessions.userId, session.userId), isNull(adminSessions.revokedAt)));
        await logLoginEvent({
          userId: session.userId,
          emailAttempt: `user:${session.userId}`,
          eventType: 'suspicious_token_replay',
          req,
          details: 'Eski refresh token qayta ishlatildi; barcha sessiyalar bekor qilindi',
          isSuspicious: true,
        });
        clearControlRefreshCookie(res);
        return res.status(401).json({ error: 'Xavfsizlik sababli sessiya bekor qilindi' });
      }

      const [adminUser] = await db
        .select()
        .from(users)
        .where(eq(users.id, session.userId))
        .limit(1);

      if (
        !adminUser ||
        !isControlAdminRole(adminUser.role) ||
        adminUser.isSuspended ||
        adminUser.adminAccessSuspended
      ) {
        clearControlRefreshCookie(res);
        return res.status(403).json({ error: 'Admin ruxsati faol emas' });
      }

      // Rotate refresh token
      const nextRawRefresh = crypto.randomBytes(32).toString('base64url');
      await db
        .update(adminSessions)
        .set({
          refreshTokenHash: hashSecretToken(nextRawRefresh),
          lastActiveAt: new Date(),
        })
        .where(eq(adminSessions.id, session.id));

      const accessToken = signControlToken(
        { typ: 'control_access', uid: adminUser.id, sid: session.sessionId, role: adminUser.role },
        900,
      );

      setControlRefreshCookie(res, `${session.sessionId}.${nextRawRefresh}`);
      res.json({
        accessToken,
        csrfToken: session.csrfToken,
        sessionId: session.sessionId,
        admin: sanitizeControlAdmin(adminUser),
      });
    } catch (error) {
      console.error('Control refresh error:', error);
      res.status(500).json({ error: 'Sessiyani yangilashda xatolik' });
    }
  });

  // 6. Control Logout (revokes session in DB and clears cookie)
  router.post('/auth/logout', async (req, res) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const rawCookie = cookies[CONTROL_RT_COOKIE] || '';
      const dotIdx = rawCookie.indexOf('.');
      const sessionId = dotIdx !== -1 ? rawCookie.slice(0, dotIdx) : null;

      if (sessionId) {
        const [sess] = await db
          .select()
          .from(adminSessions)
          .where(eq(adminSessions.sessionId, sessionId))
          .limit(1);
        if (sess && checkSameOriginOrCsrf(req, sess.csrfToken)) {
          await db
            .update(adminSessions)
            .set({ revokedAt: new Date() })
            .where(eq(adminSessions.id, sess.id));
          await logLoginEvent({
            userId: sess.userId,
            emailAttempt: `user:${sess.userId}`,
            eventType: 'logout',
            req,
            details: `Sessiya yopildi: ${sessionId}`,
          });
        }
      }
      clearControlRefreshCookie(res);
      res.json({ ok: true });
    } catch {
      clearControlRefreshCookie(res);
      res.json({ ok: true });
    }
  });

  // 7. Password Recovery via Super Admin Reset Token or MFA + Recovery Code
  router.post('/auth/recover', controlAuthLimiter, async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const resetToken = String(req.body?.resetToken || '').trim();
      const recoveryCode = String(req.body?.recoveryCode || '').trim().toUpperCase();
      const totpCode = String(req.body?.totpCode || '').trim();
      const newPassword = String(req.body?.newPassword || '');

      if (!email || newPassword.length < 10 || newPassword.length > 128) {
        return res.status(400).json({ error: 'Email va kamida 10 belgili yangi parol kiriting' });
      }

      const [user] = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .limit(1);

      if (!user || !isControlAdminRole(user.role)) {
        return res.status(400).json({ error: 'Tiklash maʼlumotlari yaroqsiz' });
      }

      let authorized = false;
      if (resetToken) {
        const tokenHash = hashSecretToken(resetToken);
        const [resetRow] = await db
          .select()
          .from(adminPasswordResets)
          .where(
            and(
              eq(adminPasswordResets.userId, user.id),
              eq(adminPasswordResets.tokenHash, tokenHash),
              isNull(adminPasswordResets.usedAt),
            ),
          )
          .limit(1);
        if (resetRow && resetRow.expiresAt > new Date()) {
          authorized = true;
          await db
            .update(adminPasswordResets)
            .set({ usedAt: new Date() })
            .where(eq(adminPasswordResets.id, resetRow.id));
        }
      } else if (recoveryCode && totpCode && user.adminMfaSecret) {
        let hashes: string[] = [];
        try {
          hashes = user.adminRecoveryHashesJson ? JSON.parse(user.adminRecoveryHashesJson) : [];
        } catch {}
        const idx = hashes.indexOf(hashSecretToken(recoveryCode));
        if (idx !== -1 && verifyTotpCode(user.adminMfaSecret, totpCode, 1)) {
          authorized = true;
          hashes.splice(idx, 1);
          await db
            .update(users)
            .set({ adminRecoveryHashesJson: JSON.stringify(hashes) })
            .where(eq(users.id, user.id));
        }
      }

      if (!authorized) {
        await logLoginEvent({
          userId: user.id,
          emailAttempt: email,
          eventType: 'recovery_failed',
          req,
          details: 'Notoʻgʻri tiklash kodi yoki tokeni',
          isSuspicious: true,
        });
        return res.status(401).json({ error: 'Tiklash kodi yoki tokeni notoʻgʻri' });
      }

      await db
        .update(users)
        .set({
          adminPasswordHash: hashPasscode(newPassword),
          adminFailedAttempts: 0,
          adminLockedUntil: null,
        })
        .where(eq(users.id, user.id));

      // Revoke all active admin sessions on password reset
      await db
        .update(adminSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(adminSessions.userId, user.id), isNull(adminSessions.revokedAt)));

      await logLoginEvent({
        userId: user.id,
        emailAttempt: email,
        eventType: 'recovery',
        req,
        details: 'Admin paroli xavfsiz tiklandi va eski sessiyalar yopildi',
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('Control recovery failed:', error);
      res.status(500).json({ error: 'Parolni tiklashda xatolik' });
    }
  });

  // 8. Re-Authentication for sensitive operations
  router.post('/auth/reauth', requireControlAuth, async (req: ControlRequest, res) => {
    try {
      const user = req.controlUser!;
      const password = String(req.body?.password || '');
      const code = String(req.body?.code || '').trim();

      if (!user.adminPasswordHash || !verifyPasscode(password, user.adminPasswordHash)) {
        return res.status(401).json({ error: 'Parol notoʻgʻri' });
      }
      if (!user.adminMfaSecret || !verifyTotpCode(user.adminMfaSecret, code, 1)) {
        return res.status(401).json({ error: 'MFA kodi notoʻgʻri' });
      }

      const now = new Date();
      await db
        .update(adminSessions)
        .set({ lastReauthAt: now })
        .where(eq(adminSessions.id, req.controlSession!.id));

      await logLoginEvent({
        userId: user.id,
        emailAttempt: user.email,
        eventType: 'reauth',
        req,
        details: 'Muhim amal uchun qayta autentifikatsiya bajarildi',
      });

      res.json({ ok: true, lastReauthAt: now.toISOString() });
    } catch (error) {
      console.error('Control reauth failed:', error);
      res.status(500).json({ error: 'Qayta tasdiqlashda xatolik' });
    }
  });

  // 9. Current Admin Profile
  router.get('/me', requireControlAuth, async (req: ControlRequest, res) => {
    res.json({
      admin: sanitizeControlAdmin(req.controlUser!),
      sessionId: req.controlSession!.sessionId,
      lastReauthAt: req.controlSession!.lastReauthAt,
    });
  });

  // 10. Dashboard (Real DB & Runtime Metrics only — zero fake numbers)
  router.get(
    '/dashboard',
    requireControlAuth,
    requireControlRole('support'),
    async (req: ControlRequest, res) => {
      try {
        await ensureDefaultSystemSettings();
        const t0 = performance.now();
        await db.execute(sql`SELECT 1`);
        const dbLatencyMs = Math.round((performance.now() - t0) * 100) / 100;

        const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const [
          userCount,
          active24hCount,
          chatCount,
          msgCount,
          msg24hCount,
          storageAgg,
          openReports,
          openTickets,
          outboxPending,
          outboxFailed,
          suspiciousAlerts,
        ] = await Promise.all([
          db.select({ count: sql<number>`count(*)::int` }).from(users),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(users)
            .where(gte(users.lastSeenAt, since24h)),
          db.select({ count: sql<number>`count(*)::int` }).from(chats),
          db.select({ count: sql<number>`count(*)::int` }).from(messages),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(messages)
            .where(gte(messages.createdAt, since24h)),
          db
            .select({
              totalBytes: sql<number>`coalesce(sum(${users.storageUsedBytes}), 0)::bigint`,
            })
            .from(users),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(reports)
            .where(eq(reports.status, 'open')),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(supportTickets)
            .where(eq(supportTickets.status, 'open')),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(outboxEvents)
            .where(eq(outboxEvents.status, 'pending')),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(outboxEvents)
            .where(eq(outboxEvents.status, 'failed')),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(adminLoginEvents)
            .where(
              and(
                eq(adminLoginEvents.isSuspicious, true),
                gte(adminLoginEvents.createdAt, since24h),
              ),
            ),
        ]);

        const runtime = ctx.getRuntimeMetrics();
        const recentEvents =
          req.controlUser!.role === 'admin' || req.controlUser!.role === 'super_admin'
            ? await db
                .select()
                .from(auditLogs)
                .orderBy(desc(auditLogs.createdAt))
                .limit(10)
            : [];

        res.json({
          metrics: {
            totalUsers: userCount[0]?.count ?? 0,
            activeUsers24h: active24hCount[0]?.count ?? 0,
            totalChats: chatCount[0]?.count ?? 0,
            totalMessages: msgCount[0]?.count ?? 0,
            messages24h: msg24hCount[0]?.count ?? 0,
            storageUsedBytes: Number(storageAgg[0]?.totalBytes ?? 0),
            openReports: openReports[0]?.count ?? 0,
            openTickets: openTickets[0]?.count ?? 0,
            outboxPending: outboxPending[0]?.count ?? 0,
            outboxFailed: outboxFailed[0]?.count ?? 0,
            suspiciousAlerts24h: suspiciousAlerts[0]?.count ?? 0,
            activeWebSockets: runtime.activeWebSockets,
            onlineUsers: runtime.onlineUsers,
            apiRequestsTotal: runtime.apiRequestsTotal,
            apiErrors4xx: runtime.apiErrors4xx,
            apiErrors5xx: runtime.apiErrors5xx,
            dbLatencyMs,
            memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
            uptimeSec: Math.round(process.uptime()),
            redisStatus: process.env.REDIS_URL ? 'configured' : 'single_instance_memory',
          },
          recentEvents,
        });
      } catch (error) {
        console.error('Control dashboard error:', error);
        res.status(500).json({ error: 'Boshqaruv paneli maʼlumotlarini yuklashda xatolik' });
      }
    },
  );

  // 11. User Management (Admin & Super Admin ONLY — NO private message bodies!)
  router.get(
    '/users',
    requireControlAuth,
    requireControlRole('admin'),
    async (req: ControlRequest, res) => {
      try {
        const q = String(req.query.q || '').trim();
        const rows = await db
          .select({
            id: users.id,
            displayName: users.displayName,
            email: users.email,
            username: users.username,
            role: users.role,
            isOnline: users.isOnline,
            lastSeenAt: users.lastSeenAt,
            isSuspended: users.isSuspended,
            adminAccessSuspended: users.adminAccessSuspended,
            adminMfaEnabled: users.adminMfaEnabled,
            storageQuotaMb: users.storageQuotaMb,
            storageUsedBytes: users.storageUsedBytes,
            loginAlertsEnabled: users.loginAlertsEnabled,
            createdAt: users.createdAt,
          })
          .from(users)
          .where(
            q
              ? or(
                  ilike(users.displayName, `%${q}%`),
                  ilike(users.username, `%${q}%`),
                  ilike(users.email, `%${q}%`),
                )
              : sql`true`,
          )
          .orderBy(desc(users.createdAt))
          .limit(120);

        res.json({ users: rows });
      } catch (error) {
        console.error('Control users error:', error);
        res.status(500).json({ error: 'Foydalanuvchilarni yuklashda xatolik' });
      }
    },
  );

  router.get(
    '/users/:id/security',
    requireControlAuth,
    requireControlRole('admin'),
    async (req: ControlRequest, res) => {
      try {
        const targetId = Number(req.params.id);
        const [userDevices, userReports] = await Promise.all([
          db
            .select({
              id: devices.id,
              deviceName: devices.deviceName,
              platform: devices.platform,
              ipAddress: devices.ipAddress,
              lastActiveAt: devices.lastActiveAt,
              isRevoked: devices.isRevoked,
            })
            .from(devices)
            .where(eq(devices.userId, targetId))
            .orderBy(desc(devices.lastActiveAt))
            .limit(15),
          db
            .select({
              id: reports.id,
              reason: reports.reason,
              status: reports.status,
              createdAt: reports.createdAt,
            })
            .from(reports)
            .where(eq(reports.targetUserId, targetId))
            .orderBy(desc(reports.createdAt))
            .limit(15),
        ]);
        res.json({ devices: userDevices, reports: userReports });
      } catch (error) {
        console.error('Control user security info failed:', error);
        res.status(500).json({ error: 'Xavfsizlik tafsilotlarini olishda xatolik' });
      }
    },
  );

  router.patch(
    '/users/:id',
    requireControlAuth,
    requireControlRole('admin'),
    async (req: ControlRequest, res) => {
      try {
        const targetId = Number(req.params.id);
        const { isSuspended, storageQuotaMb } = req.body || {};
        const actor = req.controlUser!;

        const [target] = await db
          .select()
          .from(users)
          .where(eq(users.id, targetId))
          .limit(1);

        if (!target) return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });
        if (target.role === 'super_admin' && actor.role !== 'super_admin') {
          return res.status(403).json({ error: 'Super Admin hisobiga tegish mumkin emas' });
        }

        const updates: Partial<typeof users.$inferInsert> = {};
        if (typeof isSuspended === 'boolean') updates.isSuspended = isSuspended;
        if (
          typeof storageQuotaMb === 'number' &&
          storageQuotaMb >= 50 &&
          storageQuotaMb <= 50000
        ) {
          updates.storageQuotaMb = Math.round(storageQuotaMb);
        }

        const [updated] = await db
          .update(users)
          .set(updates)
          .where(eq(users.id, targetId))
          .returning();

        await recordAudit({
          actorId: actor.id,
          sessionId: req.controlSession!.sessionId,
          action: 'CONTROL_USER_UPDATED',
          targetType: 'user',
          targetId: String(targetId),
          details: JSON.stringify(updates),
          ipAddress: req.ip,
        });

        res.json({ user: sanitizeControlAdmin(updated) });
      } catch (error) {
        console.error('Control update user failed:', error);
        res.status(500).json({ error: 'Foydalanuvchini yangilashda xatolik' });
      }
    },
  );

  // 12. Moderation (Reports & Appeals)
  router.get(
    '/moderation/reports',
    requireControlAuth,
    requireControlRole('moderator'),
    async (_req, res) => {
      try {
        const rows = await db
          .select()
          .from(reports)
          .orderBy(desc(reports.createdAt))
          .limit(80);
        res.json({ reports: rows });
      } catch (error) {
        console.error('Control reports failed:', error);
        res.status(500).json({ error: 'Shikoyatlarni yuklashda xatolik' });
      }
    },
  );

  router.patch(
    '/moderation/reports/:id',
    requireControlAuth,
    requireControlRole('moderator'),
    async (req: ControlRequest, res) => {
      try {
        const reportId = Number(req.params.id);
        const { status, appealStatus, moderationNotes } = req.body || {};
        const updates: Partial<typeof reports.$inferInsert> = {};
        if (status && ['open', 'reviewed', 'resolved', 'dismissed'].includes(status)) {
          updates.status = status;
        }
        if (appealStatus && ['pending', 'approved', 'rejected'].includes(appealStatus)) {
          updates.appealStatus = appealStatus;
        }
        if (typeof moderationNotes === 'string') {
          updates.moderationNotes = moderationNotes.trim().slice(0, 1000);
        }

        const [updated] = await db
          .update(reports)
          .set(updates)
          .where(eq(reports.id, reportId))
          .returning();
        if (!updated) return res.status(404).json({ error: 'Shikoyat topilmadi' });

        await recordAudit({
          actorId: req.controlUser!.id,
          sessionId: req.controlSession!.sessionId,
          action: 'CONTROL_REPORT_MODERATED',
          targetType: 'report',
          targetId: String(reportId),
          details: JSON.stringify(updates),
          ipAddress: req.ip,
        });

        res.json({ report: updated });
      } catch (error) {
        console.error('Control report update failed:', error);
        res.status(500).json({ error: 'Shikoyatni yangilashda xatolik' });
      }
    },
  );

  // 13. Groups & Public Channels Management
  router.get(
    '/chats',
    requireControlAuth,
    requireControlRole('moderator'),
    async (_req, res) => {
      try {
        const rows = await db
          .select({
            id: chats.id,
            type: chats.type,
            title: chats.title,
            description: chats.description,
            isPublic: chats.isPublic,
            inviteSlug: chats.inviteSlug,
            ownerId: chats.ownerId,
            slowModeSec: chats.slowModeSec,
            createdAt: chats.createdAt,
          })
          .from(chats)
          .where(ne(chats.type, 'direct'))
          .orderBy(desc(chats.createdAt))
          .limit(80);
        res.json({ chats: rows });
      } catch (error) {
        console.error('Control chats failed:', error);
        res.status(500).json({ error: 'Guruh va kanallarni yuklashda xatolik' });
      }
    },
  );

  router.patch(
    '/chats/:id',
    requireControlAuth,
    requireControlRole('moderator'),
    async (req: ControlRequest, res) => {
      try {
        const chatId = Number(req.params.id);
        const { isPublic, slowModeSec } = req.body || {};
        const updates: Partial<typeof chats.$inferInsert> = {};
        if (typeof isPublic === 'boolean') updates.isPublic = isPublic;
        if (typeof slowModeSec === 'number') {
          updates.slowModeSec = Math.max(0, Math.min(3600, Math.round(slowModeSec)));
        }

        const [updated] = await db
          .update(chats)
          .set(updates)
          .where(and(eq(chats.id, chatId), ne(chats.type, 'direct')))
          .returning();
        if (!updated) return res.status(404).json({ error: 'Guruh yoki kanal topilmadi' });

        await recordAudit({
          actorId: req.controlUser!.id,
          sessionId: req.controlSession!.sessionId,
          action: 'CONTROL_CHAT_MODERATED',
          targetType: 'chat',
          targetId: String(chatId),
          details: JSON.stringify(updates),
          ipAddress: req.ip,
        });

        res.json({ chat: updated });
      } catch (error) {
        console.error('Control chat update failed:', error);
        res.status(500).json({ error: 'Guruh/kanal holatini yangilashda xatolik' });
      }
    },
  );

  // 14. Support Desk (Support+)
  router.get(
    '/tickets',
    requireControlAuth,
    requireControlRole('support'),
    async (_req, res) => {
      try {
        const rows = await db
          .select({
            id: supportTickets.id,
            userId: supportTickets.userId,
            subject: supportTickets.subject,
            message: supportTickets.message,
            status: supportTickets.status,
            adminReply: supportTickets.adminReply,
            createdAt: supportTickets.createdAt,
            updatedAt: supportTickets.updatedAt,
            userName: users.displayName,
            userEmail: users.email,
          })
          .from(supportTickets)
          .innerJoin(users, eq(supportTickets.userId, users.id))
          .orderBy(desc(supportTickets.createdAt))
          .limit(60);
        res.json({ tickets: rows });
      } catch (error) {
        console.error('Control tickets failed:', error);
        res.status(500).json({ error: 'Murojaatlarni yuklashda xatolik' });
      }
    },
  );

  router.patch(
    '/tickets/:id',
    requireControlAuth,
    requireControlRole('support'),
    async (req: ControlRequest, res) => {
      try {
        const id = Number(req.params.id);
        const { status, adminReply } = req.body || {};
        const updates: Partial<typeof supportTickets.$inferInsert> = { updatedAt: new Date() };
        if (['open', 'answered', 'closed'].includes(status)) updates.status = status;
        if (typeof adminReply === 'string') {
          updates.adminReply = adminReply.trim().slice(0, 2000);
        }

        const [updated] = await db
          .update(supportTickets)
          .set(updates)
          .where(eq(supportTickets.id, id))
          .returning();

        await recordAudit({
          actorId: req.controlUser!.id,
          sessionId: req.controlSession!.sessionId,
          action: 'CONTROL_TICKET_UPDATED',
          targetType: 'support_ticket',
          targetId: String(id),
          details: `Holat: ${updated?.status || status}`,
          ipAddress: req.ip,
        });

        res.json({ ticket: updated });
      } catch (error) {
        console.error('Control ticket update failed:', error);
        res.status(500).json({ error: 'Murojaatga javob yozishda xatolik' });
      }
    },
  );

  // 15. Administrator Management (SUPER ADMIN + Re-authentication ONLY)
  router.get(
    '/admins',
    requireControlAuth,
    requireControlRole('super_admin'),
    async (_req, res) => {
      try {
        const admins = await db
          .select({
            id: users.id,
            displayName: users.displayName,
            email: users.email,
            username: users.username,
            role: users.role,
            adminMfaEnabled: users.adminMfaEnabled,
            adminAccessSuspended: users.adminAccessSuspended,
            adminFailedAttempts: users.adminFailedAttempts,
            adminLockedUntil: users.adminLockedUntil,
            lastSeenAt: users.lastSeenAt,
            createdAt: users.createdAt,
          })
          .from(users)
          .where(sql`${users.role} IN ('support', 'moderator', 'admin', 'super_admin')`)
          .orderBy(desc(users.createdAt));

        const activeSessions = await db
          .select({
            id: adminSessions.id,
            userId: adminSessions.userId,
            sessionId: adminSessions.sessionId,
            deviceName: adminSessions.deviceName,
            ipAddress: adminSessions.ipAddress,
            lastActiveAt: adminSessions.lastActiveAt,
            expiresAt: adminSessions.expiresAt,
            createdAt: adminSessions.createdAt,
          })
          .from(adminSessions)
          .where(isNull(adminSessions.revokedAt))
          .orderBy(desc(adminSessions.lastActiveAt));

        res.json({ admins, activeSessions });
      } catch (error) {
        console.error('Control admins list failed:', error);
        res.status(500).json({ error: 'Administratorlar roʻyxatini yuklashda xatolik' });
      }
    },
  );

  router.post(
    '/admins',
    requireControlAuth,
    requireControlRole('super_admin'),
    requireControlReauth,
    async (req: ControlRequest, res) => {
      try {
        const actor = req.controlUser!;
        const email = String(req.body?.email || '').trim().toLowerCase();
        const displayName = String(req.body?.displayName || '').trim().slice(0, 80);
        const role = String(req.body?.role || 'support');
        const initialPassword = String(req.body?.initialPassword || '');

        if (!email || !email.includes('@')) {
          return res.status(400).json({ error: 'Toʻgʻri email manzili kiriting' });
        }
        if (!['support', 'moderator', 'admin', 'super_admin'].includes(role)) {
          return res.status(400).json({ error: 'Notoʻgʻri maʼmuriy rol' });
        }
        if (!canAssignRole(actor.role, role)) {
          return res.status(403).json({ error: 'Ushbu rolni tayinlash huquqingiz yoʻq' });
        }
        if (initialPassword.length < 10 || initialPassword.length > 128) {
          return res.status(400).json({
            error: 'Boshlangʻich parol kamida 10 ta belgidan iborat boʻlishi kerak',
          });
        }

        const passwordHash = hashPasscode(initialPassword);
        const mfaSecret = generateTotpSecret();
        const recovery = generateRecoveryCodes(6);

        const [existing] = await db
          .select()
          .from(users)
          .where(sql`lower(${users.email}) = ${email}`)
          .limit(1);

        let resultAdmin: DbUser;
        if (existing) {
          const [updated] = await db
            .update(users)
            .set({
              role,
              adminPasswordHash: passwordHash,
              adminMfaSecret: mfaSecret,
              adminMfaEnabled: false,
              adminRecoveryHashesJson: JSON.stringify(recovery.hashes),
              adminAccessSuspended: false,
              adminFailedAttempts: 0,
              adminLockedUntil: null,
            })
            .where(eq(users.id, existing.id))
            .returning();
          resultAdmin = updated;
        } else {
          const base = email.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 18) || 'ctrl';
          const [created] = await db
            .insert(users)
            .values({
              uid: `ctrl_${crypto.randomUUID()}`,
              email,
              displayName: displayName || base,
              username: `${base}_${crypto.randomBytes(2).toString('hex')}`,
              role,
              adminPasswordHash: passwordHash,
              adminMfaSecret: mfaSecret,
              adminMfaEnabled: false,
              adminRecoveryHashesJson: JSON.stringify(recovery.hashes),
            })
            .returning();
          resultAdmin = created;
        }

        await recordAudit({
          actorId: actor.id,
          sessionId: req.controlSession!.sessionId,
          action: 'CONTROL_ADMIN_CREATED',
          targetType: 'admin_account',
          targetId: String(resultAdmin.id),
          details: `Email: ${email}, Rol: ${role}`,
          ipAddress: req.ip,
        });

        res.status(201).json({
          admin: sanitizeControlAdmin(resultAdmin),
          mfaSecret,
          recoveryCodes: recovery.plain,
        });
      } catch (error) {
        console.error('Create admin failed:', error);
        res.status(500).json({ error: 'Administrator yaratishda xatolik' });
      }
    },
  );

  router.patch(
    '/admins/:id',
    requireControlAuth,
    requireControlRole('super_admin'),
    requireControlReauth,
    async (req: ControlRequest, res) => {
      try {
        const actor = req.controlUser!;
        const targetId = Number(req.params.id);
        const { role, adminAccessSuspended, issuePasswordReset } = req.body || {};

        const [target] = await db
          .select()
          .from(users)
          .where(eq(users.id, targetId))
          .limit(1);
        if (!target) return res.status(404).json({ error: 'Administrator topilmadi' });

        if (target.id === actor.id && (role === 'user' || adminAccessSuspended === true)) {
          return res.status(400).json({ error: 'Oʻzingizning Super Admin huquqingizni olib tashlay olmaysiz' });
        }

        const updates: Partial<typeof users.$inferInsert> = {};
        if (role !== undefined) {
          if (!canAssignRole(actor.role, String(role))) {
            return res.status(403).json({ error: 'Ushbu rolni berish huquqingiz yoʻq' });
          }
          updates.role = String(role);
        }
        if (typeof adminAccessSuspended === 'boolean') {
          updates.adminAccessSuspended = adminAccessSuspended;
          if (adminAccessSuspended) {
            await db
              .update(adminSessions)
              .set({ revokedAt: new Date() })
              .where(and(eq(adminSessions.userId, targetId), isNull(adminSessions.revokedAt)));
          }
        }

        let updated = target;
        if (Object.keys(updates).length > 0) {
          const [row] = await db
            .update(users)
            .set(updates)
            .where(eq(users.id, targetId))
            .returning();
          updated = row;
        }

        let issuedResetToken: string | undefined;
        if (issuePasswordReset) {
          issuedResetToken = crypto.randomBytes(18).toString('base64url');
          await db.insert(adminPasswordResets).values({
            userId: targetId,
            tokenHash: hashSecretToken(issuedResetToken),
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            createdByAdminId: actor.id,
          });
        }

        await recordAudit({
          actorId: actor.id,
          sessionId: req.controlSession!.sessionId,
          action: 'CONTROL_ADMIN_UPDATED',
          targetType: 'admin_account',
          targetId: String(targetId),
          details: JSON.stringify({ ...updates, issuedReset: Boolean(issuedResetToken) }),
          ipAddress: req.ip,
        });

        res.json({
          admin: sanitizeControlAdmin(updated),
          resetToken: issuedResetToken,
        });
      } catch (error) {
        console.error('Update admin failed:', error);
        res.status(500).json({ error: 'Administratorni yangilashda xatolik' });
      }
    },
  );

  // 16. Security Center (Login History, Failed Attempts, Sessions, Immutable Audit Logs)
  router.get(
    '/security',
    requireControlAuth,
    requireControlRole('admin'),
    async (_req, res) => {
      try {
        const [loginEvents, activeSessions, logs] = await Promise.all([
          db
            .select()
            .from(adminLoginEvents)
            .orderBy(desc(adminLoginEvents.createdAt))
            .limit(80),
          db
            .select({
              id: adminSessions.id,
              userId: adminSessions.userId,
              sessionId: adminSessions.sessionId,
              deviceName: adminSessions.deviceName,
              ipAddress: adminSessions.ipAddress,
              userAgent: adminSessions.userAgent,
              lastActiveAt: adminSessions.lastActiveAt,
              expiresAt: adminSessions.expiresAt,
              createdAt: adminSessions.createdAt,
              adminEmail: users.email,
              adminRole: users.role,
            })
            .from(adminSessions)
            .innerJoin(users, eq(adminSessions.userId, users.id))
            .where(isNull(adminSessions.revokedAt))
            .orderBy(desc(adminSessions.lastActiveAt)),
          db
            .select()
            .from(auditLogs)
            .orderBy(desc(auditLogs.createdAt))
            .limit(100),
        ]);

        const configAlerts: Array<{ level: 'warn' | 'info'; message: string }> = [];
        if (!process.env.MEDIA_SIGNING_SECRET) {
          configAlerts.push({
            level: 'warn',
            message: 'MEDIA_SIGNING_SECRET oʻrnatilmagan: qayta ishga tushirishda imzolar yangilanadi.',
          });
        }
        if (!process.env.TURN_URL) {
          configAlerts.push({
            level: 'info',
            message: 'TURN_URL sozlanmagan: qoʻng‘iroqlar hozircha faqat STUN orqali ishlaydi.',
          });
        }
        if (!process.env.REDIS_URL) {
          configAlerts.push({
            level: 'info',
            message: 'REDIS_URL sozlanmagan: WebSocket va rate-limit bitta server xotirasida ishlaydi.',
          });
        }

        res.json({ loginEvents, activeSessions, auditLogs: logs, configAlerts });
      } catch (error) {
        console.error('Control security load failed:', error);
        res.status(500).json({ error: 'Xavfsizlik markazi maʼlumotlarini yuklashda xatolik' });
      }
    },
  );

  // Revoke Admin Session (own session or Super Admin + Reauth for others)
  router.delete(
    '/sessions/:sessionId',
    requireControlAuth,
    async (req: ControlRequest, res) => {
      try {
        const targetSid = String(req.params.sessionId || '');
        const actor = req.controlUser!;
        const [targetSession] = await db
          .select()
          .from(adminSessions)
          .where(eq(adminSessions.sessionId, targetSid))
          .limit(1);

        if (!targetSession) return res.status(404).json({ error: 'Sessiya topilmadi' });

        if (targetSession.userId !== actor.id) {
          if (actor.role !== 'super_admin') {
            return res.status(403).json({
              error: 'Boshqa administrator sessiyasini faqat Super Admin bekor qila oladi',
            });
          }
          const ageMs = Date.now() - new Date(req.controlSession!.lastReauthAt).getTime();
          if (ageMs > 10 * 60 * 1000) {
            return res.status(428).json({
              error: 'Qayta autentifikatsiya talab qilinadi',
              reauthRequired: true,
            });
          }
        }

        await db
          .update(adminSessions)
          .set({ revokedAt: new Date() })
          .where(eq(adminSessions.id, targetSession.id));

        await recordAudit({
          actorId: actor.id,
          sessionId: req.controlSession!.sessionId,
          action: 'CONTROL_SESSION_REVOKED',
          targetType: 'admin_session',
          targetId: targetSid,
          ipAddress: req.ip,
        });

        res.json({ ok: true });
      } catch (error) {
        console.error('Revoke control session failed:', error);
        res.status(500).json({ error: 'Sessiyani bekor qilishda xatolik' });
      }
    },
  );

  // 17. System Monitoring & Outbox Queue
  router.get(
    '/monitoring',
    requireControlAuth,
    requireControlRole('admin'),
    async (_req, res) => {
      try {
        const t0 = performance.now();
        await db.execute(sql`SELECT 1`);
        const dbLatencyMs = Math.round((performance.now() - t0) * 100) / 100;

        let uploadFileCount = 0;
        let uploadDiskBytes = 0;
        try {
          const files = fs.readdirSync(ctx.uploadsDir);
          uploadFileCount = files.length;
          for (const f of files) {
            const st = fs.statSync(path.join(ctx.uploadsDir, f));
            if (st.isFile()) uploadDiskBytes += st.size;
          }
        } catch {}

        const outboxList = await db
          .select()
          .from(outboxEvents)
          .orderBy(desc(outboxEvents.createdAt))
          .limit(50);

        const runtime = ctx.getRuntimeMetrics();
        const mem = process.memoryUsage();

        res.json({
          database: { status: 'connected', latencyMs: dbLatencyMs },
          redis: { status: process.env.REDIS_URL ? 'configured' : 'not_configured_fallback' },
          api: {
            totalRequests: runtime.apiRequestsTotal,
            errors4xx: runtime.apiErrors4xx,
            errors5xx: runtime.apiErrors5xx,
          },
          websocket: {
            activeConnections: runtime.activeWebSockets,
            onlineUsers: runtime.onlineUsers,
          },
          storage: {
            uploadFileCount,
            uploadDiskBytes,
          },
          process: {
            rssMb: Math.round(mem.rss / 1024 / 1024),
            heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
            uptimeSec: Math.round(process.uptime()),
            nodeVersion: process.version,
          },
          outbox: outboxList,
        });
      } catch (error) {
        console.error('Control monitoring failed:', error);
        res.status(500).json({ error: 'Tizim monitoringi maʼlumotlarini olishda xatolik' });
      }
    },
  );

  router.post(
    '/outbox/:id/retry',
    requireControlAuth,
    requireControlRole('admin'),
    async (req: ControlRequest, res) => {
      try {
        const id = Number(req.params.id);
        const [updated] = await db
          .update(outboxEvents)
          .set({ status: 'pending', attempts: 0, lastError: null })
          .where(eq(outboxEvents.id, id))
          .returning();

        await recordAudit({
          actorId: req.controlUser!.id,
          sessionId: req.controlSession!.sessionId,
          action: 'CONTROL_OUTBOX_RETRIED',
          targetType: 'outbox_event',
          targetId: String(id),
          ipAddress: req.ip,
        });

        res.json({ event: updated });
      } catch (error) {
        console.error('Control outbox retry failed:', error);
        res.status(500).json({ error: 'Navbat hodisasini qayta urinishda xatolik' });
      }
    },
  );

  // 18. System Settings (Admin read, Super Admin + Reauth write)
  router.get(
    '/settings',
    requireControlAuth,
    requireControlRole('admin'),
    async (_req, res) => {
      await ensureDefaultSystemSettings();
      const rows = await db.select().from(systemSettings);
      res.json({ settings: rows });
    },
  );

  router.patch(
    '/settings',
    requireControlAuth,
    requireControlRole('super_admin'),
    requireControlReauth,
    async (req: ControlRequest, res) => {
      try {
        const { key, value } = req.body || {};
        if (!key || value === undefined) {
          return res.status(400).json({ error: 'Kalit va qiymat kerak' });
        }
        const [updated] = await db
          .insert(systemSettings)
          .values({
            key: String(key),
            value: String(value),
            updatedBy: req.controlUser!.id,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: systemSettings.key,
            set: {
              value: String(value),
              updatedBy: req.controlUser!.id,
              updatedAt: new Date(),
            },
          })
          .returning();

        await recordAudit({
          actorId: req.controlUser!.id,
          sessionId: req.controlSession!.sessionId,
          action: 'CONTROL_SETTING_CHANGED',
          targetType: 'system_settings',
          targetId: String(key),
          details: `${key} = ${value}`,
          ipAddress: req.ip,
        });

        res.json({ setting: updated });
      } catch (error) {
        console.error('Control setting update failed:', error);
        res.status(500).json({ error: 'Sozlamani saqlashda xatolik' });
      }
    },
  );

  return router;
}
