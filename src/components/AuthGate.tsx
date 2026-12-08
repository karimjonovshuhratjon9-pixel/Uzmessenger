import React, { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  ArrowLeft,
  KeyRound,
  Mail,
  Moon,
  Send,
  ShieldCheck,
  Sun,
  Users,
  Video,
} from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import type {
  LangCode,
  ThemeMode,
  UserProfile,
  UzbekistanRegionId,
} from '../types/messenger.ts';
import { useT } from '../i18n/translations.ts';
import { getRegionSpec } from '../data/regions.ts';
import { RegionalBackdrop } from './RegionalBackdrop.tsx';

interface AuthGateProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  lang: LangCode;
  onChangeLang: (lang: LangCode) => void;
  region?: UzbekistanRegionId;
  onEmailAuthenticated: (
    accessToken: string,
    expiresInSec: number,
    user: UserProfile,
  ) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  theme,
  onToggleTheme,
  lang,
  onChangeLang,
  region,
  onEmailAuthenticated,
}) => {
  const t = useT(lang);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [emailStep, setEmailStep] = useState<'email' | 'code'>('email');
  const [emailInput, setEmailInput] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [emailLoading, setEmailLoading] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setError(null);
    setInfoMsg(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      setError(err?.message || 'Kirishda xatolik yuz berdi');
      setGoogleLoading(false);
    }
  };

  const requestEmailCode = async () => {
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setError('Toʻgʻri email manzilini kiriting');
      return;
    }

    setEmailLoading(true);
    setError(null);
    setInfoMsg(null);
    try {
      const res = await fetch('/api/auth/email/send-code', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'UzMessenger',
        },
        body: JSON.stringify({ email: cleanEmail, lang }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (typeof data?.retryAfterSec === 'number') {
          setCooldownSec(data.retryAfterSec);
        }
        throw new Error(data?.error || 'Kod yuborishda xatolik');
      }
      setEmailInput(cleanEmail);
      setEmailStep('code');
      setCodeInput('');
      setCooldownSec(data?.cooldownSec || 45);
      setInfoMsg(`${t.codeSentHint} ${cleanEmail}`);
    } catch (err: any) {
      setError(err?.message || 'Emailga kod yuborib boʻlmadi');
    } finally {
      setEmailLoading(false);
    }
  };

  const handleSendCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await requestEmailCode();
  };

  const handleVerifyCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = codeInput.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('6 xonali tasdiqlash kodini kiriting');
      return;
    }

    setEmailLoading(true);
    setError(null);
    try {
      const deviceName = navigator.userAgent.includes('Mac')
        ? 'macOS Brauzer'
        : navigator.userAgent.includes('Windows')
          ? 'Windows Brauzer'
          : 'Web Brauzer';

      const res = await fetch('/api/auth/email/verify-code', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'UzMessenger',
        },
        body: JSON.stringify({
          email: emailInput.trim().toLowerCase(),
          code: cleanCode,
          deviceName,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Kodni tasdiqlashda xatolik');
      }
      onEmailAuthenticated(data.accessToken, data.expiresInSec || 900, data.user);
    } catch (err: any) {
      setError(err?.message || 'Tasdiqlashda xatolik yuz berdi');
      setEmailLoading(false);
    }
  };

  const activeRegion: UzbekistanRegionId =
    region && region !== 'standard'
      ? region
      : theme === 'dark'
        ? 'samarqand'
        : 'toshkent_shahar';
  const regionSpec = getRegionSpec(activeRegion);

  return (
    <div className="min-h-screen w-full bg-[#F5F6FA] dark:bg-[#09091a] text-[#20263A] dark:text-slate-100 flex items-center justify-center p-4 md:p-8 transition-colors relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-70 dark:opacity-35"
        style={{
          background:
            'radial-gradient(circle at 12% 18%, rgba(85, 120, 255, 0.14), transparent 42%), radial-gradient(circle at 88% 82%, rgba(155, 121, 247, 0.14), transparent 45%)',
        }}
      />

      <div className="relative z-10 w-full max-w-5xl rounded-3xl overflow-hidden bg-white dark:bg-[#111129] border border-[#DCE2EF] dark:border-white/10 shadow-[0_28px_70px_-24px_rgba(32,38,58,0.18)] dark:shadow-2xl grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left Visual Showcase */}
        <div className="lg:col-span-6 relative min-h-[280px] lg:min-h-[580px] overflow-hidden bg-[#141235]">
          <RegionalBackdrop
            region={activeRegion}
            theme={theme}
            variant="hero"
            className="absolute inset-0 w-full h-full"
          />

          <div className="relative z-10 h-full flex flex-col justify-between p-8 text-white">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl neon-gradient flex items-center justify-center shadow-lg">
                  <Send className="w-5 h-5 text-white -translate-x-0.5" />
                </div>
                <span className="font-display font-bold text-xl tracking-tight">
                  UZ Messenger
                </span>
              </div>
              <span className="px-3 py-1 rounded-xl bg-white/15 backdrop-blur-md border border-white/20 text-[11px] font-medium text-white/95">
                {regionSpec.name}
              </span>
            </div>

            <div className="space-y-4">
              <h1 className="font-display text-3xl md:text-4xl font-bold leading-tight text-balance">
                Oʻzbekistonning zamonaviy muloqot makoni
              </h1>
              <p className="text-sm text-indigo-100/90 leading-relaxed max-w-md">
                {t.tagline}. Real vaqtli xabarlar, HD audio/video qoʻngʻiroqlar, guruhlar va kanallar bitta ekotizimda.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-indigo-100/90">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-300" />
                  PostgreSQL &amp; Xavfsiz Sessiya
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <Video className="w-4 h-4 text-sky-300" />
                  WebRTC Qoʻngʻiroqlar
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-violet-300" />
                  Guruh va Kanallar
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Sign-in Panel */}
        <div className="lg:col-span-6 p-7 md:p-11 flex flex-col justify-between bg-white dark:bg-[#111129]">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#E9EDF6] dark:bg-white/5 border border-[#DCE2EF] dark:border-white/10">
              {(['uz', 'en', 'ru'] as LangCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeLang(code)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                    lang === code
                      ? 'neon-gradient text-white shadow-sm'
                      : 'text-[#737D94] dark:text-slate-300 hover:text-[#20263A] dark:hover:text-white'
                  }`}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Mavzuni almashtirish"
              className="p-2.5 rounded-xl bg-[#E9EDF6] dark:bg-white/5 border border-[#DCE2EF] dark:border-white/10 text-[#20263A] dark:text-slate-200 hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-300" />
              ) : (
                <Moon className="w-4 h-4 text-[#5578FF]" />
              )}
            </button>
          </div>

          <div className="my-auto py-7 space-y-5">
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[#20263A] dark:text-white">
                Xush kelibsiz
              </h2>
              <p className="text-sm text-[#737D94] dark:text-slate-400 leading-relaxed">
                Ish maydoningizga kirish va barcha qurilmalarda xabarlarni sinxronlashtirish uchun hisobingizni tasdiqlang.
              </p>
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-600 dark:text-rose-300">
                {error}
              </div>
            )}

            {infoMsg && !error && (
              <div className="p-3.5 rounded-xl bg-[#5578FF]/10 border border-[#5578FF]/30 text-xs sm:text-sm text-[#20263A] dark:text-indigo-200">
                {infoMsg}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={googleLoading || emailLoading}
              className="w-full py-3.5 px-6 rounded-xl neon-gradient hover:brightness-105 text-white font-semibold text-sm flex items-center justify-center gap-3 transition-all disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              <span>{googleLoading ? 'Ulanmoqda...' : t.signInGoogle}</span>
            </button>

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[#DCE2EF] dark:bg-white/10" />
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#737D94] dark:text-slate-400">
                {t.orDivider}
              </span>
              <div className="h-px flex-1 bg-[#DCE2EF] dark:bg-white/10" />
            </div>

            {emailStep === 'email' ? (
              <form
                onSubmit={handleSendCodeSubmit}
                className="p-4 rounded-2xl bg-[#F5F6FA] dark:bg-white/[0.03] border border-[#DCE2EF] dark:border-white/10 space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-[#20263A] dark:text-slate-200">
                  <Mail className="w-4 h-4 text-[#5578FF]" />
                  <span>{t.signInEmailTitle}</span>
                </div>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder={t.emailPlaceholder}
                  autoComplete="email"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#19193c] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
                />
                <button
                  type="submit"
                  disabled={emailLoading || googleLoading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#E9EDF6] dark:bg-white/10 hover:bg-[#E4E9F5] dark:hover:bg-white/15 border border-[#DCE2EF] dark:border-white/10 text-[#20263A] dark:text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <Mail className="w-4 h-4 text-[#5578FF]" />
                  <span>{emailLoading ? t.sendingCode : t.sendCode}</span>
                </button>
              </form>
            ) : (
              <form
                onSubmit={handleVerifyCodeSubmit}
                className="p-4 rounded-2xl bg-[#F5F6FA] dark:bg-white/[0.03] border border-[#5578FF]/35 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#20263A] dark:text-slate-200">
                    <KeyRound className="w-4 h-4 text-[#5578FF]" />
                    <span className="truncate">{emailInput}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailStep('email');
                      setError(null);
                      setInfoMsg(null);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#5578FF] hover:underline cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{t.changeEmail}</span>
                  </button>
                </div>

                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={t.codePlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#19193c] border border-[#DCE2EF] dark:border-white/10 text-center font-mono-num text-lg tracking-[0.4em] text-[#20263A] dark:text-white placeholder:tracking-normal placeholder:text-sm placeholder:font-sans placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/40"
                />

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={emailLoading || codeInput.length !== 6}
                    className="flex-1 py-2.5 px-4 rounded-xl neon-gradient text-white font-semibold text-sm transition-all disabled:opacity-55 cursor-pointer"
                  >
                    {emailLoading ? t.verifyingCode : t.verifyCode}
                  </button>
                  <button
                    type="button"
                    disabled={emailLoading || cooldownSec > 0}
                    onClick={requestEmailCode}
                    className="px-3.5 py-2.5 rounded-xl bg-[#E9EDF6] dark:bg-white/10 border border-[#DCE2EF] dark:border-white/10 text-xs font-medium text-[#20263A] dark:text-slate-200 hover:bg-[#E4E9F5] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {cooldownSec > 0 ? `${t.resendIn} ${cooldownSec}s` : t.resendCode}
                  </button>
                </div>
              </form>
            )}
          </div>

          <div className="px-4 py-3 rounded-xl bg-[#F5F6FA] dark:bg-white/[0.03] border border-[#DCE2EF] dark:border-white/[0.06] text-xs text-[#737D94] dark:text-slate-400">
            PostgreSQL Cloud SQL va WebSocket real-vaqt infratuzilmasi bilan himoyalangan.
          </div>
        </div>
      </div>
    </div>
  );
};
