import type { NextFunction, Request, Response } from 'express';
import { eq, sql } from 'drizzle-orm';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUser;
}

const ADMIN_EMAILS = new Set(['karimjonovshuhratjon6@gmail.com']);

export async function getOrCreateDbUser(decoded: DecodedIdToken): Promise<DbUser> {
  const email = decoded.email || `${decoded.uid}@uzmessenger.local`;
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

  // Check if this is the very first real user or owner email
  const countRes = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users);
  const totalUsers = countRes[0]?.count ?? 0;
  const shouldBeAdmin = ADMIN_EMAILS.has(email.toLowerCase()) || totalUsers === 0;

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
      role: shouldBeAdmin ? 'admin' : 'user',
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
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    const dbUser = await getOrCreateDbUser(decodedToken);
    if (dbUser.isSuspended) {
      return res.status(403).json({ error: 'Hisob vaqtincha bloklangan' });
    }
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Token verification failed:', error);
    return res.status(401).json({ error: 'Yaroqsiz yoki muddati oʻtgan token' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  if (!req.dbUser || (req.dbUser.role !== 'admin' && req.dbUser.role !== 'moderator')) {
    return res.status(403).json({ error: 'Administrator huquqi talab qilinadi' });
  }
  next();
};
