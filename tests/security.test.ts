import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  canAssignRole,
  extractSafeLinkUrl,
  hashPasscode,
  hasMinRole,
  resolveSafeUploadPath,
  signMediaPath,
  verifyMediaSignature,
  verifyPasscode,
} from '../src/lib/security';

describe('Security & RBAC primitives', () => {
  it('enforces 5-tier role hierarchy accurately', () => {
    expect(hasMinRole('super_admin', 'admin')).toBe(true);
    expect(hasMinRole('admin', 'moderator')).toBe(true);
    expect(hasMinRole('moderator', 'support')).toBe(true);
    expect(hasMinRole('support', 'user')).toBe(true);
    expect(hasMinRole('user', 'support')).toBe(false);
    expect(hasMinRole('admin', 'super_admin')).toBe(false);
    expect(hasMinRole(undefined, 'support')).toBe(false);
  });

  it('prevents privilege escalation via role assignment rules', () => {
    expect(canAssignRole('super_admin', 'admin')).toBe(true);
    expect(canAssignRole('super_admin', 'super_admin')).toBe(true);
    expect(canAssignRole('admin', 'moderator')).toBe(true);
    expect(canAssignRole('admin', 'support')).toBe(true);
    expect(canAssignRole('admin', 'admin')).toBe(false);
    expect(canAssignRole('admin', 'super_admin')).toBe(false);
    expect(canAssignRole('moderator', 'support')).toBe(false);
    expect(canAssignRole('user', 'admin')).toBe(false);
    expect(canAssignRole('super_admin', 'root_hacker')).toBe(false);
  });

  it('hashes and verifies 2FA passcodes using scrypt + timingSafeEqual', () => {
    const hash = hashPasscode('2580');
    expect(hash).toContain(':');
    expect(hash).not.toContain('2580');
    expect(verifyPasscode('2580', hash)).toBe(true);
    expect(verifyPasscode('2581', hash)).toBe(false);
    expect(verifyPasscode('2580', 'invalid-hash')).toBe(false);
  });

  it('signs media paths and rejects tampered or expired signatures', () => {
    const signedUrl = signMediaPath('sample-photo.png', 120);
    const parsed = new URL(signedUrl, 'http://localhost');
    const exp = parsed.searchParams.get('exp') || '';
    const sig = parsed.searchParams.get('sig') || '';

    expect(verifyMediaSignature('sample-photo.png', exp, sig)).toBe(true);
    expect(verifyMediaSignature('other-photo.png', exp, sig)).toBe(false);
    expect(verifyMediaSignature('sample-photo.png', '100', sig)).toBe(false);
    expect(verifyMediaSignature('sample-photo.png', exp, '00'.repeat(32))).toBe(false);
  });

  it('blocks path traversal attempts in upload directory resolution', () => {
    const uploadsDir = path.resolve('/tmp/uzmessenger-uploads');
    const safe = resolveSafeUploadPath(uploadsDir, 'avatar_1.png');
    expect(safe).toBe(path.join(uploadsDir, 'avatar_1.png'));

    const traversal = resolveSafeUploadPath(uploadsDir, '../../etc/passwd');
    expect(traversal).toBe(path.join(uploadsDir, 'passwd'));
    expect(traversal?.startsWith(uploadsDir + path.sep)).toBe(true);
  });

  it('sanitizes link previews to http/https only', () => {
    expect(extractSafeLinkUrl('Check https://uzmessenger.uz/docs now')).toBe(
      'https://uzmessenger.uz/docs',
    );
    expect(extractSafeLinkUrl('javascript:alert(1)')).toBeNull();
    expect(extractSafeLinkUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(extractSafeLinkUrl('Plain message without url')).toBeNull();
  });
});
