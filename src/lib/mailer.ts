import nodemailer from 'nodemailer';

export type MailLang = 'uz' | 'en' | 'ru';

export interface EmailSendResult {
  provider: 'resend' | 'smtp';
}

export function isEmailTransportConfigured(): boolean {
  if (process.env.RESEND_API_KEY?.trim()) {
    return true;
  }
  const hasSmtpAuth = Boolean(
    process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim(),
  );
  const hasCustomRelay = Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_FROM?.trim());
  return hasSmtpAuth || hasCustomRelay;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildVerificationEmailContent(code: string, lang: MailLang) {
  const safeCode = escapeHtml(code);
  if (lang === 'en') {
    return {
      subject: `${code} — UzMessenger verification code`,
      text: `Your UzMessenger verification code is: ${code}\n\nThis code expires in 10 minutes. If you did not request this sign-in, ignore this email.`,
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#F5F6FA;border-radius:16px;color:#20263A;">
          <div style="background:#FFFFFF;border:1px solid #DCE2EF;border-radius:14px;padding:28px;">
            <h2 style="margin:0 0 8px;font-size:20px;color:#20263A;">UzMessenger Sign-In Code</h2>
            <p style="margin:0 0 20px;font-size:14px;color:#737D94;line-height:1.5;">Use the verification code below to finish signing in to your account. It remains valid for 10 minutes.</p>
            <div style="text-align:center;padding:16px;border-radius:12px;background:#ECEFF7;border:1px solid #DCE2EF;font-size:30px;font-weight:700;letter-spacing:8px;color:#5578FF;font-family:monospace;">${safeCode}</div>
            <p style="margin:20px 0 0;font-size:12px;color:#737D94;">If you didn't request this code, you can safely ignore this message.</p>
          </div>
        </div>`,
    };
  }

  if (lang === 'ru') {
    return {
      subject: `${code} — Код входа в UzMessenger`,
      text: `Ваш код подтверждения UzMessenger: ${code}\n\nКод действителен 10 минут. Если вы не запрашивали вход, просто проигнорируйте это письмо.`,
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#F5F6FA;border-radius:16px;color:#20263A;">
          <div style="background:#FFFFFF;border:1px solid #DCE2EF;border-radius:14px;padding:28px;">
            <h2 style="margin:0 0 8px;font-size:20px;color:#20263A;">Код подтверждения UzMessenger</h2>
            <p style="margin:0 0 20px;font-size:14px;color:#737D94;line-height:1.5;">Введите этот код для входа в ваш аккаунт. Срок действия кода — 10 минут.</p>
            <div style="text-align:center;padding:16px;border-radius:12px;background:#ECEFF7;border:1px solid #DCE2EF;font-size:30px;font-weight:700;letter-spacing:8px;color:#5578FF;font-family:monospace;">${safeCode}</div>
            <p style="margin:20px 0 0;font-size:12px;color:#737D94;">Если вы не запрашивали вход, просто проигнорируйте это письмо.</p>
          </div>
        </div>`,
    };
  }

  return {
    subject: `${code} — UzMessenger tasdiqlash kodi`,
    text: `UzMessenger hisobingizga kirish uchun tasdiqlash kodi: ${code}\n\nKod 10 daqiqa davomida amal qiladi. Agar bu soʻrovni siz yubormagan boʻlsangiz, ushbu xabarni eʼtiborsiz qoldiring.`,
    html: `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#F5F6FA;border-radius:16px;color:#20263A;">
        <div style="background:#FFFFFF;border:1px solid #DCE2EF;border-radius:14px;padding:28px;">
          <h2 style="margin:0 0 8px;font-size:20px;color:#20263A;">UzMessenger kirish kodi</h2>
          <p style="margin:0 0 20px;font-size:14px;color:#737D94;line-height:1.5;">Hisobingizga kirishni tasdiqlash uchun quyidagi 6 xonali kodni kiriting. Kod 10 daqiqa davomida amal qiladi.</p>
          <div style="text-align:center;padding:16px;border-radius:12px;background:#ECEFF7;border:1px solid #DCE2EF;font-size:30px;font-weight:700;letter-spacing:8px;color:#5578FF;font-family:monospace;">${safeCode}</div>
          <p style="margin:20px 0 0;font-size:12px;color:#737D94;">Agar siz kirishni soʻramagan boʻlsangiz, ushbu xatni eʼtiborsiz qoldiring.</p>
        </div>
      </div>`,
  };
}

export async function sendVerificationCodeEmail(params: {
  to: string;
  code: string;
  lang?: MailLang;
}): Promise<EmailSendResult> {
  const { to, code, lang = 'uz' } = params;
  const content = buildVerificationEmailContent(code, lang);

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    const from =
      process.env.SMTP_FROM?.trim() || 'UzMessenger <onboarding@resend.dev>';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: content.subject,
        text: content.text,
        html: content.html,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Resend API error (${res.status}): ${errBody.slice(0, 200)}`);
    }
    return { provider: 'resend' };
  }

  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpHost =
    process.env.SMTP_HOST?.trim() || (smtpUser && smtpPass ? 'smtp.gmail.com' : '');

  if (!smtpHost || (!smtpUser && !process.env.SMTP_FROM?.trim())) {
    throw new Error('EMAIL_NOT_CONFIGURED');
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    process.env.SMTP_SECURE === 'true' || port === 465;

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port,
    secure,
    auth: smtpUser && smtpPass ? { user: smtpUser, pass: smtpPass } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  const from =
    process.env.SMTP_FROM?.trim() ||
    (smtpUser ? `UzMessenger <${smtpUser}>` : 'UzMessenger <no-reply@uzmessenger.uz>');

  await transporter.sendMail({
    from,
    to,
    subject: content.subject,
    text: content.text,
    html: content.html,
  });

  return { provider: 'smtp' };
}
