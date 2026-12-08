import crypto from 'node:crypto';
import path from 'node:path';

export const ROLE_RANK: Record<string, number> = {
  user: 1,
  support: 2,
  moderator: 3,
  admin: 4,
  super_admin: 5,
};

export const VALID_ROLES = ['user', 'support', 'moderator', 'admin', 'super_admin'] as const;
export type SystemRole = (typeof VALID_ROLES)[number];

export function hasMinRole(userRole: string | undefined | null, minRole: SystemRole): boolean {
  const rank = ROLE_RANK[userRole || 'user'] ?? 0;
  return rank >= ROLE_RANK[minRole];
}

export function canAssignRole(actorRole: string, targetNewRole: string): boolean {
  if (!VALID_ROLES.includes(targetNewRole as SystemRole)) return false;
  if (actorRole === 'super_admin') return true;
  if (actorRole === 'admin') {
    return ['user', 'support', 'moderator'].includes(targetNewRole);
  }
  return false;
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasscode(passcode: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(passcode, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

const RUNTIME_MEDIA_SECRET =
  process.env.MEDIA_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

const RUNTIME_CONTROL_SECRET =
  process.env.CONTROL_JWT_SECRET || crypto.randomBytes(32).toString('hex');

const RUNTIME_USER_AUTH_SECRET =
  process.env.USER_AUTH_SECRET || crypto.randomBytes(32).toString('hex');

export interface EmailSessionClaims {
  typ: 'email_access';
  sub: number;
  uid: string;
  email: string;
  sid: string;
  iat: number;
  exp: number;
}

export function signEmailAccessToken(
  payload: Omit<EmailSessionClaims, 'typ' | 'iat' | 'exp'>,
  ttlSec = 900,
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: EmailSessionClaims = {
    typ: 'email_access',
    ...payload,
    iat: nowSec,
    exp: nowSec + ttlSec,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', RUNTIME_USER_AUTH_SECRET)
    .update(`uzm1:${encoded}`)
    .digest('base64url');
  return `uzm1.${encoded}.${sig}`;
}

export function verifyEmailAccessToken(token: string): EmailSessionClaims | null {
  if (!token || typeof token !== 'string' || !token.startsWith('uzm1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_USER_AUTH_SECRET)
    .update(`uzm1:${encoded}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (
      !parsed ||
      parsed.typ !== 'email_access' ||
      typeof parsed.sub !== 'number' ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.sid !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed as EmailSessionClaims;
  } catch {
    return null;
  }
}

export function generateNumericOtp(digits = 6): string {
  const max = 10 ** digits;
  const num = crypto.randomInt(0, max);
  return String(num).padStart(digits, '0');
}

export function hashEmailOtp(email: string, code: string): string {
  const normalized = email.trim().toLowerCase();
  const cleanCode = code.trim();
  return crypto
    .createHmac('sha256', RUNTIME_USER_AUTH_SECRET)
    .update(`otp:${normalized}:${cleanCode}`)
    .digest('hex');
}

export function verifyEmailOtpHash(email: string, code: string, storedHash: string): boolean {
  const candidate = hashEmailOtp(email, code);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(String(storedHash || ''), 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signMediaPath(filename: string, expiresInSec = 3600): string {
  const cleanName = path.basename(filename);
  const exp = Math.floor(Date.now() / 1000) + expiresInSec;
  const sig = crypto
    .createHmac('sha256', RUNTIME_MEDIA_SECRET)
    .update(`${cleanName}:${exp}`)
    .digest('hex');
  return `/api/media/${encodeURIComponent(cleanName)}?exp=${exp}&sig=${sig}`;
}

export function verifyMediaSignature(filename: string, expStr: string, sig: string): boolean {
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const cleanName = path.basename(filename);
  const expectedHex = crypto
    .createHmac('sha256', RUNTIME_MEDIA_SECRET)
    .update(`${cleanName}:${exp}`)
    .digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const sigBuf = Buffer.from(String(sig || ''), 'hex');
  if (expectedBuf.length !== sigBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, sigBuf);
}

export function resolveSafeUploadPath(uploadsDir: string, requestedName: string): string | null {
  const clean = path.basename(requestedName);
  if (!clean || clean === '.' || clean === '..') return null;
  const resolved = path.resolve(uploadsDir, clean);
  if (!resolved.startsWith(uploadsDir + path.sep)) {
    return null;
  }
  return resolved;
}

export function extractSafeLinkUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) return null;
  try {
    const u = new URL(match[0]);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

// --- Magic-byte image detection for Avatar & secure uploads ---
export function detectImageMimeFromBuffer(
  buf: Buffer,
): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (!buf || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

// --- Control Admin Signed Short-Lived Tokens (HMAC-SHA256) ---
export function signControlToken(
  payload: Record<string, unknown>,
  ttlSec = 900,
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, iat: nowSec, exp: nowSec + ttlSec };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', RUNTIME_CONTROL_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyControlToken<T = Record<string, unknown>>(token: string): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_CONTROL_SECRET)
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

export function hashSecretToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

// --- RFC 6238 TOTP (HMAC-SHA1 Base32) ---
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

export function base32Decode(str: string): Buffer {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function buildOtpAuthUri(
  email: string,
  secret: string,
  issuer = 'UzMessenger Control',
): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export function generateTotpCode(secret: string, timeMs = Date.now()): string {
  const key = base32Decode(secret);
  const counter = Math.floor(timeMs / 1000 / 30);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secret: string, code: string, window = 1): boolean {
  const clean = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  const now = Date.now();
  const cleanBuf = Buffer.from(clean);
  for (let w = -window; w <= window; w++) {
    const candidate = generateTotpCode(secret, now + w * 30_000);
    const candBuf = Buffer.from(candidate);
    if (candBuf.length === cleanBuf.length && crypto.timingSafeEqual(candBuf, cleanBuf)) {
      return true;
    }
  }
  return false;
}

export function generateRecoveryCodes(count = 6): { plain: string[]; hashes: string[] } {
  const plain: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = `${crypto.randomBytes(3).toString('hex').toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    plain.push(raw);
    hashes.push(hashSecretToken(raw));
  }
  return { plain, hashes };
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}
