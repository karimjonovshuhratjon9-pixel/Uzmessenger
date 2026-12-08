import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { emailAuthSessions, users } from '../db/schema.ts';
import {
  hasMinRole,
  type SystemRole,
  verifyEmailAccessToken,
} from '../lib/security.ts';

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  user?: DecodedIdToken | { uid: string; email: string; authProvider: 'email' };
  dbUser?: DbUser;
  authSessionId?: string;
}

const SUPER_ADMIN_EMAILS = new Set(
  (process.env.SUPER_ADMIN_EMAILS || 'karimjonovshuhratjon6@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

export function isSuperAdminEmail(email: string): boolean {
  return SUPER_ADMIN_EMAILS.has(email.trim().toLowerCase());
}

export async function getOrCreateDbUser(decoded: DecodedIdToken): Promise<DbUser> {
  const email = (decoded.email || `${decoded.uid}@uzmessenger.local`).trim().toLowerCase();
  const displayName =
    decoded.name || email.split('@')[0] || 'UzMessenger Foydalanuvchisi';
  const avatarUrl = decoded.picture || null;

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.uid, decoded.uid))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  // If the same verified email already exists (e.g. signed in with Email OTP first), reuse it
  if (decoded.email && decoded.email_verified !== false) {
    const byEmail = await db
      .select()
      .from(users)
      .where(sql`LOWER(${users.email}) = ${email}`)
      .limit(1);
    if (byEmail.length > 0) {
      return byEmail[0];
    }
  }

  const baseUsername = (email.split('@')[0] || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 18);
  const uniqueSuffix = decoded.uid.slice(0, 5).toLowerCase();
  const username = `${baseUsername || 'uzuser'}_${uniqueSuffix}`;

  const [created] = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      displayName,
      avatarUrl,
      username,
      role: 'user',
      isOnline: true,
      lastSeenAt: new Date(),
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        lastSeenAt: new Date(),
      },
    })
    .returning();

  return created;
}

export async function getOrCreateDbUserByEmail(rawEmail: string): Promise<DbUser> {
  const email = rawEmail.trim().toLowerCase();

  const existing = await db
    .select()
    .from(users)
    .where(sql`LOWER(${users.email}) = ${email}`)
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  const digest = crypto.createHash('sha256').update(email).digest('hex');
  const uid = `email_${digest.slice(0, 24)}`;
  const localPart = email.split('@')[0] || 'Foydalanuvchi';
  const displayName = localPart
    .replace(/[._-]+/g, ' ')
    .trim()
    .slice(0, 60) || 'UzMessenger Foydalanuvchisi';

  const baseUsername = localPart
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 18);
  const uniqueSuffix = digest.slice(0, 5);
  const username = `${baseUsername || 'uzuser'}_${uniqueSuffix}`;

  const [created] = await db
    .insert(users)
    .values({
      uid,
      email,
      displayName,
      avatarUrl: null,
      username,
      role: 'user',
      isOnline: true,
      lastSeenAt: new Date(),
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        lastSeenAt: new Date(),
      },
    })
    .returning();

  return created;
}

export async function verifyUserBearerToken(token: string): Promise<{
  dbUser: DbUser;
  authUser: AuthRequest['user'];
  sessionId?: string;
} | null> {
  if (!token) return null;

  if (token.startsWith('uzm1.')) {
    const claims = verifyEmailAccessToken(token);
    if (!claims) return null;

    const [activeSession] = await db
      .select()
      .from(emailAuthSessions)
      .where(
        and(
          eq(emailAuthSessions.sessionId, claims.sid),
          eq(emailAuthSessions.userId, claims.sub),
          isNull(emailAuthSessions.revokedAt),
          gt(emailAuthSessions.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!activeSession) return null;

    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, claims.sub))
      .limit(1);

    if (!dbUser) return null;

    return {
      dbUser,
      authUser: { uid: dbUser.uid, email: dbUser.email, authProvider: 'email' },
      sessionId: claims.sid,
    };
  }

  const decodedToken = await adminAuth.verifyIdToken(token);
  const dbUser = await getOrCreateDbUser(decodedToken);
  return {
    dbUser,
    authUser: decodedToken,
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const verified = await verifyUserBearerToken(token);
    if (!verified) {
      return res.status(401).json({ error: 'Yaroqsiz yoki muddati oʻtgan token' });
    }
    if (verified.dbUser.isSuspended) {
      return res.status(403).json({ error: 'Hisob vaqtincha bloklangan' });
    }
    req.user = verified.authUser;
    req.dbUser = verified.dbUser;
    req.authSessionId = verified.sessionId;
    next();
  } catch (error) {
    console.error('Token verification failed:', error);
    return res.status(401).json({ error: 'Yaroqsiz yoki muddati oʻtgan token' });
  }
};

export const requireRole = (minRole: SystemRole) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser || !hasMinRole(req.dbUser.role, minRole)) {
      return res.status(403).json({ error: 'Ushbu amal uchun ruxsat yetarli emas' });
    }
    next();
  };
};

export const requireAdmin = requireRole('support');
