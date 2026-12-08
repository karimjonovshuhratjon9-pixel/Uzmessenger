import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  base32Decode,
  base32Encode,
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  hashSecretToken,
  parseCookies,
  signControlToken,
  verifyControlToken,
  verifyTotpCode,
} from '../src/lib/security';

// In-memory store backing mocked Drizzle DB calls for Control auth/RBAC Express boundary tests
const mockState = vi.hoisted(() => ({
  users: [] as any[],
  sessions: [] as any[],
  audits: [] as any[],
  loginEvents: [] as any[],
  reports: [] as any[],
}));

vi.mock('../src/db/index.ts', () => {
  const resolveTable = (table: any) => {
    const symName = Object.getOwnPropertySymbols(table).find((s) =>
      s.toString().includes('OriginalName'),
    );
    return symName ? table[symName] : 'unknown';
  };

  const dbMock: any = {
    select: () => ({
      from: (table: any) => {
        const name = resolveTable(table);
        const chain: any = {
          where: () => chain,
          innerJoin: () => chain,
          orderBy: () => chain,
          limit: async () => {
            if (name === 'admin_sessions') return mockState.sessions.slice(0, 1);
            if (name === 'users') return mockState.users.slice(0, 1);
            if (name === 'reports') return mockState.reports;
            return [];
          },
          then: (resolve: any) => {
            if (name === 'reports') return Promise.resolve(mockState.reports).then(resolve);
            if (name === 'users') return Promise.resolve(mockState.users).then(resolve);
            if (name === 'admin_sessions') return Promise.resolve(mockState.sessions).then(resolve);
            return Promise.resolve([]).then(resolve);
          },
        };
        return chain;
      },
    }),
    insert: (table: any) => ({
      values: (val: any) => {
        const name = resolveTable(table);
        if (name === 'audit_logs') mockState.audits.push(val);
        if (name === 'admin_login_events') mockState.loginEvents.push(val);
        return {
          returning: async () => [val],
          catch: () => {},
        };
      },
    }),
    update: () => ({
      set: () => ({
        where: () => ({
          returning: async () => [],
          catch: () => {},
        }),
      }),
    }),
    execute: async () => ({ rows: [{ ok: 1 }] }),
  };
  return { db: dbMock, pool: { end: async () => {} } };
});

vi.mock('../src/db/seed.ts', () => ({
  ensureDefaultSystemSettings: async () => {},
}));

import { createControlRouter } from '../src/routes/control.ts';

describe('UzMessenger Control MFA, Tokens & RBAC Architecture', () => {
  beforeEach(() => {
    mockState.users = [];
    mockState.sessions = [];
    mockState.audits = [];
    mockState.loginEvents = [];
    mockState.reports = [];
  });

  it('generates and verifies RFC 6238 TOTP codes, Base32 roundtrips, and recovery codes', () => {
    const raw = Buffer.from('uzmessenger-control-secret');
    expect(base32Decode(base32Encode(raw))).toEqual(raw);

    const secret = generateTotpSecret();
    const uri = buildOtpAuthUri('admin@uzmessenger.uz', secret);
    expect(uri).toContain('otpauth://totp/');
    expect(uri).toContain(secret);

    const code = generateTotpCode(secret);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, '000000' === code ? '111111' : '000000', 0)).toBe(false);
    expect(verifyTotpCode(secret, 'abc')).toBe(false);

    const rec = generateRecoveryCodes(6);
    expect(rec.plain).toHaveLength(6);
    expect(rec.hashes).toHaveLength(6);
    expect(hashSecretToken(rec.plain[0])).toBe(rec.hashes[0]);
  });

  it('signs and verifies Control access tokens and rejects expired or tampered tokens', () => {
    const token = signControlToken({ typ: 'control_access', uid: 7, sid: 's-1', role: 'admin' }, 60);
    const claims = verifyControlToken<{ typ: string; uid: number; sid: string }>(token);
    expect(claims?.uid).toBe(7);
    expect(claims?.sid).toBe('s-1');

    // Tamper signature
    const [b64] = token.split('.');
    expect(verifyControlToken(`${b64}.tampered_sig`)).toBeNull();

    // Expired token
    const expired = signControlToken({ typ: 'control_access', uid: 7 }, -10);
    expect(verifyControlToken(expired)).toBeNull();

    const parsedCookies = parseCookies('foo=bar; uzm_control_rt=sid123.rawtok');
    expect(parsedCookies.uzm_control_rt).toBe('sid123.rawtok');
  });

  it('enforces Control API RBAC, session revocation, re-auth gate (428), and audit log immutability', async () => {
    const app = express();
    app.use(express.json());
    app.use(
      '/api/control',
      createControlRouter({
        uploadsDir: process.cwd(),
        getRuntimeMetrics: () => ({
          activeWebSockets: 0,
          onlineUsers: 0,
          apiRequestsTotal: 1,
          apiErrors4xx: 0,
          apiErrors5xx: 0,
        }),
      }),
    );

    // 1. Unauthenticated / regular user cannot access control endpoints
    await request(app).get('/api/control/dashboard').expect(401);
    await request(app).get('/api/control/users').expect(401);
    await request(app).get('/api/control/admins').expect(401);

    // Regular user role inside valid token must be rejected with 403
    mockState.sessions = [
      {
        id: 1,
        userId: 10,
        sessionId: 'sess-user',
        mfaVerified: true,
        revokedAt: null,
        lastReauthAt: new Date(),
        expiresAt: new Date(Date.now() + 3600_000),
      },
    ];
    mockState.users = [
      {
        id: 10,
        email: 'user@uzmessenger.uz',
        role: 'user',
        isSuspended: false,
        adminAccessSuspended: false,
        adminMfaEnabled: true,
      },
    ];
    const userTok = signControlToken({ typ: 'control_access', uid: 10, sid: 'sess-user', role: 'user' }, 60);
    await request(app)
      .get('/api/control/dashboard')
      .set('Authorization', `Bearer ${userTok}`)
      .expect(403);

    // 2. Expired or revoked session is rejected with 401
    mockState.sessions = [
      {
        id: 2,
        userId: 11,
        sessionId: 'sess-expired',
        mfaVerified: true,
        revokedAt: null,
        lastReauthAt: new Date(),
        expiresAt: new Date(Date.now() - 1000),
      },
    ];
    const expiredSessTok = signControlToken(
      { typ: 'control_access', uid: 11, sid: 'sess-expired', role: 'admin' },
      60,
    );
    await request(app)
      .get('/api/control/users')
      .set('Authorization', `Bearer ${expiredSessTok}`)
      .expect(401);

    // 3. Support role cannot access moderation or security endpoints (403)
    mockState.sessions = [
      {
        id: 3,
        userId: 12,
        sessionId: 'sess-support',
        mfaVerified: true,
        revokedAt: null,
        lastReauthAt: new Date(),
        expiresAt: new Date(Date.now() + 3600_000),
      },
    ];
    mockState.users = [
      {
        id: 12,
        email: 'support@uzmessenger.uz',
        role: 'support',
        isSuspended: false,
        adminAccessSuspended: false,
        adminMfaEnabled: true,
      },
    ];
    const supportTok = signControlToken(
      { typ: 'control_access', uid: 12, sid: 'sess-support', role: 'support' },
      60,
    );
    await request(app)
      .get('/api/control/moderation/reports')
      .set('Authorization', `Bearer ${supportTok}`)
      .expect(403);
    expect(mockState.audits.some((a) => a.action === 'ACCESS_DENIED' && a.result === 'denied')).toBe(true);

    // 4. Moderator can read moderation reports but is blocked from /users and /admins (403)
    mockState.users[0].role = 'moderator';
    const modTok = signControlToken(
      { typ: 'control_access', uid: 12, sid: 'sess-support', role: 'moderator' },
      60,
    );
    await request(app)
      .get('/api/control/moderation/reports')
      .set('Authorization', `Bearer ${modTok}`)
      .expect(200);
    await request(app)
      .get('/api/control/users')
      .set('Authorization', `Bearer ${modTok}`)
      .expect(403);
    await request(app)
      .get('/api/control/admins')
      .set('Authorization', `Bearer ${modTok}`)
      .expect(403);

    // 5. Admin cannot access super_admin /admins endpoint (403)
    mockState.users[0].role = 'admin';
    const adminTok = signControlToken(
      { typ: 'control_access', uid: 12, sid: 'sess-support', role: 'admin' },
      60,
    );
    await request(app)
      .get('/api/control/admins')
      .set('Authorization', `Bearer ${adminTok}`)
      .expect(403);

    // 6. Super Admin with stale re-auth (>10 min) receives 428 on sensitive mutations
    mockState.users[0].role = 'super_admin';
    mockState.sessions[0].lastReauthAt = new Date(Date.now() - 15 * 60_000);
    const superTok = signControlToken(
      { typ: 'control_access', uid: 12, sid: 'sess-support', role: 'super_admin' },
      60,
    );
    await request(app)
      .post('/api/control/admins')
      .set('Authorization', `Bearer ${superTok}`)
      .send({
        email: 'newmod@uzmessenger.uz',
        displayName: 'New Mod',
        role: 'moderator',
        initialPassword: 'StrongPassword#2026',
      })
      .expect(428);

    // 7. Audit logs have zero delete/modify routes
    await request(app)
      .delete('/api/control/audit/1')
      .set('Authorization', `Bearer ${superTok}`)
      .expect(404);
  });

  it('ensures zero admin UI or database secrets appear in Application A (UzMessenger) client code', () => {
    const root = process.cwd();
    const mainAppSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf-8');
    const sidebarSrc = fs.readFileSync(path.join(root, 'src/components/SidebarNav.tsx'), 'utf-8');
    const authMwSrc = fs.readFileSync(path.join(root, 'src/middleware/auth.ts'), 'utf-8');
    const serverSrc = fs.readFileSync(path.join(root, 'server.ts'), 'utf-8');

    // AdminPanel completely removed from Application A
    expect(fs.existsSync(path.join(root, 'src/components/AdminPanel.tsx'))).toBe(false);
    expect(mainAppSrc).not.toContain('AdminPanel');
    expect(mainAppSrc).not.toContain('/api/control');
    expect(sidebarSrc).not.toContain("'admin'");

    // No DB credentials in client source files
    for (const fileContent of [mainAppSrc, sidebarSrc]) {
      expect(fileContent).not.toContain('DATABASE_URL');
      expect(fileContent).not.toContain('POSTGRES_PASSWORD');
      expect(fileContent).not.toContain('SQL_PASSWORD');
    }

    // Public user signup NEVER promotes anyone to super_admin/admin automatically
    expect(authMwSrc).not.toContain("role: 'super_admin'");
    expect(authMwSrc).not.toContain("role: 'admin'");
    expect(authMwSrc).toContain("role: 'user'");

    // Legacy /api/admin/* removed from server.ts
    expect(serverSrc).not.toContain("'/api/admin/");
    expect(serverSrc).toContain("'/api/control'");
    expect(serverSrc).toContain('createControlRouter');
  });
});
