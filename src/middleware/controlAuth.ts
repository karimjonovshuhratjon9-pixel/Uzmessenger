import type { NextFunction, Request, Response } from 'express';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { adminSessions, auditLogs, users } from '../db/schema.ts';
import { hasMinRole, type SystemRole, verifyControlToken } from '../lib/security.ts';
import type { DbUser } from './auth.ts';

export interface ControlAccessClaims {
  typ: 'control_access';
  uid: number;
  sid: string;
  role: SystemRole;
  exp: number;
}

export type AdminSessionRow = typeof adminSessions.$inferSelect;

export interface ControlRequest extends Request {
  controlUser?: DbUser;
  controlSession?: AdminSessionRow;
}

export const ADMIN_ROLES: SystemRole[] = ['support', 'moderator', 'admin', 'super_admin'];

export function isControlAdminRole(role: string | undefined | null): role is SystemRole {
  return ADMIN_ROLES.includes((role || '') as SystemRole);
}

export const requireControlAuth = async (
  req: ControlRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Control sessiyasi talab qilinadi' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const claims = verifyControlToken<ControlAccessClaims>(token);
  if (!claims || claims.typ !== 'control_access' || !claims.sid || !claims.uid) {
    return res.status(401).json({ error: 'Yaroqsiz yoki muddati tugagan Control tokeni' });
  }

  try {
    const [session] = await db
      .select()
      .from(adminSessions)
      .where(
        and(
          eq(adminSessions.sessionId, claims.sid),
          eq(adminSessions.userId, claims.uid),
          isNull(adminSessions.revokedAt),
        ),
      )
      .limit(1);

    if (!session || !session.mfaVerified || session.expiresAt < new Date()) {
      return res.status(401).json({ error: 'Control sessiyasi bekor qilingan yoki muddati oʻtgan' });
    }

    const [adminUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, claims.uid))
      .limit(1);

    if (
      !adminUser ||
      !isControlAdminRole(adminUser.role) ||
      adminUser.isSuspended ||
      adminUser.adminAccessSuspended ||
      !adminUser.adminMfaEnabled
    ) {
      return res.status(403).json({ error: 'Maʼmuriy ruxsat faol emas' });
    }

    // Update activity timestamp best-effort
    db.update(adminSessions)
      .set({ lastActiveAt: new Date() })
      .where(eq(adminSessions.id, session.id))
      .catch(() => {});

    req.controlUser = adminUser;
    req.controlSession = session;
    next();
  } catch (error) {
    console.error('Control auth verification failed:', error);
    return res.status(500).json({ error: 'Control autentifikatsiya xatosi' });
  }
};

export const requireControlRole = (minRole: SystemRole) => {
  return async (req: ControlRequest, res: Response, next: NextFunction) => {
    if (!req.controlUser || !hasMinRole(req.controlUser.role, minRole)) {
      if (req.controlUser) {
        await db
          .insert(auditLogs)
          .values({
            actorId: req.controlUser.id,
            action: 'ACCESS_DENIED',
            targetType: 'control_endpoint',
            targetId: req.originalUrl,
            details: `Talab: ${minRole}, Mavjud: ${req.controlUser.role}`,
            ipAddress: req.ip,
            sessionId: req.controlSession?.sessionId || null,
            result: 'denied',
          })
          .catch(() => {});
      }
      return res.status(403).json({ error: 'Ushbu maʼmuriy amal uchun huquqingiz yetarli emas' });
    }
    next();
  };
};

// Require password/MFA re-authentication within the last 10 minutes for critical mutations
export const requireControlReauth = async (
  req: ControlRequest,
  res: Response,
  next: NextFunction,
) => {
  const sess = req.controlSession;
  if (!sess) {
    return res.status(401).json({ error: 'Control sessiyasi topilmadi' });
  }
  const ageMs = Date.now() - new Date(sess.lastReauthAt).getTime();
  if (ageMs > 10 * 60 * 1000) {
    return res.status(428).json({
      error: 'Ushbu muhim amal uchun parol/MFA qayta tasdiqlanishi talab qilinadi',
      reauthRequired: true,
    });
  }
  next();
};
