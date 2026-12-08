import { afterEach, describe, expect, it } from 'vitest';
import {
  generateNumericOtp,
  hashEmailOtp,
  signEmailAccessToken,
  verifyEmailAccessToken,
  verifyEmailOtpHash,
} from '../src/lib/security.ts';
import { isEmailTransportConfigured } from '../src/lib/mailer.ts';

describe('Email OTP authentication primitives', () => {
  const envBackup = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_FROM: process.env.SMTP_FROM,
  };

  afterEach(() => {
    process.env.RESEND_API_KEY = envBackup.RESEND_API_KEY;
    process.env.SMTP_HOST = envBackup.SMTP_HOST;
    process.env.SMTP_USER = envBackup.SMTP_USER;
    process.env.SMTP_PASS = envBackup.SMTP_PASS;
    process.env.SMTP_FROM = envBackup.SMTP_FROM;
  });

  it('generates 6-digit numeric OTPs and verifies email-bound hashes timing-safely', () => {
    const code = generateNumericOtp(6);
    expect(code).toMatch(/^\d{6}$/);

    const hash = hashEmailOtp('User@Example.COM', code);
    expect(verifyEmailOtpHash('user@example.com', code, hash)).toBe(true);
    expect(verifyEmailOtpHash('other@example.com', code, hash)).toBe(false);
    expect(verifyEmailOtpHash('user@example.com', '000000', hash)).toBe(
      code === '000000',
    );
  });

  it('signs and verifies email session access tokens and rejects tampered or expired ones', () => {
    const token = signEmailAccessToken(
      {
        sub: 42,
        uid: 'email_abc123',
        email: 'test@uzmessenger.uz',
        sid: 'session-1',
      },
      600,
    );
    expect(token.startsWith('uzm1.')).toBe(true);

    const claims = verifyEmailAccessToken(token);
    expect(claims).not.toBeNull();
    expect(claims?.sub).toBe(42);
    expect(claims?.email).toBe('test@uzmessenger.uz');
    expect(claims?.sid).toBe('session-1');

    const tampered = `${token.slice(0, -2)}xx`;
    expect(verifyEmailAccessToken(tampered)).toBeNull();

    const expired = signEmailAccessToken(
      {
        sub: 42,
        uid: 'email_abc123',
        email: 'test@uzmessenger.uz',
        sid: 'session-2',
      },
      -10,
    );
    expect(verifyEmailAccessToken(expired)).toBeNull();
  });

  it('detects SMTP and Resend transport configuration accurately', () => {
    delete process.env.RESEND_API_KEY;
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.SMTP_FROM;
    expect(isEmailTransportConfigured()).toBe(false);

    process.env.SMTP_USER = 'sender@gmail.com';
    process.env.SMTP_PASS = 'app-password';
    expect(isEmailTransportConfigured()).toBe(true);

    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    process.env.RESEND_API_KEY = 're_test_key';
    expect(isEmailTransportConfigured()).toBe(true);
  });
});
