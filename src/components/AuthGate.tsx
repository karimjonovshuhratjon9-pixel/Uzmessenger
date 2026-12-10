import React, { useEffect, useRef, useState } from 'react';
import { signInWithRedirect } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  UserPlus,
  Zap,
} from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import type {
  LangCode,
  ThemeMode,
  UserProfile,
  UzbekistanRegionId,
} from '../types/messenger.ts';
import { useT } from '../i18n/translations.ts';
import { UZBEKISTAN_REGIONS } from '../data/regions.ts';
import { RegionalBackdrop } from './RegionalBackdrop.tsx';

interface AuthGateProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  lang: LangCode;
  onChangeLang: (lang: LangCode) => void;
  region?: UzbekistanRegionId;
  onChangeRegion?: (region: UzbekistanRegionId) => void;
  onEmailAuthenticated: (
    accessToken: string,
    expiresInSec: number,
    user: UserProfile,
  ) => void;
}

type AuthMethodMode = 'email_otp' | 'password' | 'register';

export const AuthGate: React.FC<AuthGateProps> = ({
  theme,
  onToggleTheme,
  lang,
  onChangeLang,
  region,
  onChangeRegion,
  onEmailAuthenticated,
}) => {
  const t = useT(lang);
  const [mode, setMode] = useState<AuthMethodMode>('email_otp');
  const [googleLoading, setGoogleLoading] = useState(false);

  // Email OTP state
  const [emailStep, setEmailStep] = useState<'email' | 'code'>('email');
  const [emailInput, setEmailInput] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [cooldownSec, setCooldownSec] = useState(0);

  // Password login & register state
  const [identifierInput, setIdentifierInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const emailFieldRef = useRef<HTMLInputElement | null>(null);
  const passwordIdentifierRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const getDeviceName = () => {
    if (navigator.userAgent.includes('Mac')) return 'macOS Brauzer';
    if (navigator.userAgent.includes('Windows')) return 'Windows Brauzer';
    return 'Web Brauzer';
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setError(null);
    setInfoMsg(null);
    try {
      // Redirect is more reliable than popups in hosted/embedded browser previews
      // and avoids popup-closed-by-user failures caused by popup restrictions.
      await signInWithRedirect(auth, googleAuthProvider);
    } catch (err: any) {
      const code = typeof err?.code === 'string' ? err.code : '';
      const message = code === 'auth/unauthorized-domain'
        ? 'Bu domen Firebase’da ruxsat etilmagan. Authentication → Settings → Authorized domains bo‘limini tekshiring.'
        : code === 'auth/operation-not-supported-in-this-environment'
          ? 'Bu brauzer muhiti Google orqali kirishni qo‘llab-quvvatlamaydi. Saytni yangi brauzer oynasida ochib ko‘ring.'
          : err?.message || 'Google orqali kirishda xatolik yuz berdi';
      setError(message);
      setGoogleLoading(false);
    }
  };

  const requestEmailCode = async () => {
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setError('Toʻgʻri email manzilini kiriting');
      return;
    }

    setSubmitting(true);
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
      setSubmitting(false);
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

    setSubmitting(true);
    setError(null);
    try {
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
          deviceName: getDeviceName(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Kodni tasdiqlashda xatolik');
      }
      onEmailAuthenticated(data.accessToken, data.expiresInSec || 900, data.user);
    } catch (err: any) {
      setError(err?.message || 'Tasdiqlashda xatolik yuz berdi');
      setSubmitting(false);
    }
  };

  const handlePasswordLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifierInput.trim() || !passwordInput) {
      setError('Email/username va parolni kiriting');
      return;
    }

    setSubmitting(true);
    setError(null);
    setInfoMsg(null);
    try {
      const res = await fetch('/api/auth/password/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'UzMessenger',
        },
        body: JSON.stringify({
          identifier: identifierInput.trim(),
          password: passwordInput,
          deviceName: getDeviceName(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Kirishda xatolik yuz berdi');
      }
      onEmailAuthenticated(data.accessToken, data.expiresInSec || 900, data.user);
    } catch (err: any) {
      setError(err?.message || 'Email/username yoki parol notoʻgʻri');
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (regName.trim().length < 2) {
      setError('Ism kamida 2 ta belgidan iborat boʻlishi kerak');
      return;
    }
    if (regPassword.length < 8) {
      setError('Parol kamida 8 ta belgidan iborat boʻlishi kerak');
      return;
    }

    setSubmitting(true);
    setError(null);
    setInfoMsg(null);
    try {
      const res = await fetch('/api/auth/password/register', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'UzMessenger',
        },
        body: JSON.stringify({
          displayName: regName.trim(),
          email: regEmail.trim().toLowerCase(),
          username: regUsername.trim(),
          password: regPassword,
          deviceName: getDeviceName(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Roʻyxatdan oʻtishda xatolik');
      }
      onEmailAuthenticated(data.accessToken, data.expiresInSec || 900, data.user);
    } catch (err: any) {
      setError(err?.message || 'Roʻyxatdan oʻtishda xatolik');
      setSubmitting(false);
    }
  };

  const switchMode = (next: AuthMethodMode) => {
    setMode(next);
    setError(null);
    setInfoMsg(null);
    if (next === 'email_otp') {
      window.setTimeout(() => emailFieldRef.current?.focus(), 60);
    } else if (next === 'password') {
      window.setTimeout(() => passwordIdentifierRef.current?.focus(), 60);
    }
  };

  const activeRegion: UzbekistanRegionId =
    region && region !== 'standard' ? region : 'samarqand';

  return (
    <div className="min-h-screen w-full bg-[#F5F6FA] dark:bg-[#050711] text-[#20263A] dark:text-slate-100 flex items-center justify-center p-3 sm:p-5 md:p-8 transition-colors relative overflow-hidden">
      {/* Ambient Neon Glow Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-75 dark:opacity-50"
        style={{
          background:
            'radial-gradient(circle at 18% 22%, rgba(56, 189, 248, 0.16), transparent 44%), radial-gradient(circle at 82% 76%, rgba(124, 58, 237, 0.16), transparent 46%)',
        }}
      />

      <div className="relative z-10 w-full max-w-[1040px] rounded-[28px] overflow-hidden bg-white dark:bg-[#090d1b] border border-[#DCE2EF] dark:border-white/[0.08] shadow-[0_28px_72px_-24px_rgba(32,38,58,0.20)] dark:shadow-[0_32px_90px_-24px_rgba(0,0,0,0.85)]">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left Hero Showcase */}
          <div className="lg:col-span-5 relative min-h-[340px] lg:min-h-[630px] overflow-hidden bg-[#070b18] flex flex-col justify-between">
            <RegionalBackdrop
              region={activeRegion}
              theme="dark"
              variant="hero"
              className="absolute inset-0 w-full h-full"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#060916]/85 via-[#070b1a]/40 to-[#050814]/92"
            />

            {/* Top Logo + Welcome Headline */}
            <div className="relative z-10 pt-8 sm:pt-10 px-6 sm:px-8 flex flex-col items-center text-center">
              <div className="mb-3 flex flex-col items-center gap-2.5">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#38bdf8]/20 to-[#5578FF]/25 border border-sky-400/50 shadow-[0_0_24px_rgba(56,189,248,0.4)] flex items-center justify-center">
                  <svg
                    viewBox="0 0 36 36"
                    className="w-7 h-7 text-sky-400"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M7 10.5C7 8.01472 9.01472 6 11.5 6H24.5C26.9853 6 29 8.01472 29 10.5V21.5C29 23.9853 26.9853 26 24.5 26H16.2L10.5 30.2V26H11.5C9.01472 26 7 23.9853 7 21.5V10.5Z"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M14 12.2V17.4C14 19.3882 15.6118 21 17.6 21H18.4C20.3882 21 22 19.3882 22 17.4V12.2"
                      stroke="#ffffff"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                <div className="font-display font-bold text-2xl tracking-tight">
                  <span className="text-sky-400">Uz</span>
                  <span className="text-white">Messenger</span>
                </div>
              </div>

              <h1 className="font-display text-2xl sm:text-[28px] font-bold text-white tracking-tight text-balance">
                {t.welcomeHeroTitle}
              </h1>
              <p className="mt-2.5 text-xs sm:text-sm text-slate-300/90 leading-relaxed max-w-[280px]">
                {t.welcomeHeroBody}
              </p>
            </div>

            {/* Bottom Controls inside Left Showcase */}
            <div className="relative z-10 p-5 sm:p-6 space-y-2.5">
              {/* Interactive Regional Visual Selector */}
              <div className="relative flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#0d142a]/85 backdrop-blur-md border border-white/15 hover:border-sky-400/45 transition-colors">
                {/* Uzbekistan Flag SVG */}
                <svg
                  viewBox="0 0 24 16"
                  className="w-5 h-3.5 rounded-[3px] shrink-0 overflow-hidden"
                  aria-hidden="true"
                >
                  <rect width="24" height="5.3" fill="#0099B5" />
                  <rect y="5.3" width="24" height="0.6" fill="#CE1126" />
                  <rect y="5.9" width="24" height="4.2" fill="#FFFFFF" />
                  <rect y="10.1" width="24" height="0.6" fill="#CE1126" />
                  <rect y="10.7" width="24" height="5.3" fill="#1EB53A" />
                </svg>
                <select
                  aria-label="Hududiy fonni tanlash"
                  value={activeRegion}
                  onChange={(e) => onChangeRegion?.(e.target.value as UzbekistanRegionId)}
                  className="w-full appearance-none bg-transparent text-xs font-medium text-white pr-6 focus:outline-none cursor-pointer"
                >
                  {UZBEKISTAN_REGIONS.filter((r) => r.id !== 'standard').map((reg) => (
                    <option key={reg.id} value={reg.id} className="bg-[#0e1326] text-white">
                      {reg.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-300 pointer-events-none shrink-0" />
              </div>

              <div className="flex items-center gap-2.5">
                <div className="relative flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-[#0d142a]/85 backdrop-blur-md border border-white/15 hover:border-sky-400/45 transition-colors">
                  <Globe className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                  <select
                    aria-label={t.language}
                    value={lang}
                    onChange={(e) => onChangeLang(e.target.value as LangCode)}
                    className="w-full appearance-none bg-transparent text-xs font-medium text-white pr-5 focus:outline-none cursor-pointer"
                  >
                    <option value="uz" className="bg-[#0e1326] text-white">
                      Oʻzbekcha
                    </option>
                    <option value="en" className="bg-[#0e1326] text-white">
                      English
                    </option>
                    <option value="ru" className="bg-[#0e1326] text-white">
                      Русский
                    </option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-300 pointer-events-none shrink-0" />
                </div>

                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label="Mavzuni almashtirish"
                  className="p-2.5 rounded-xl bg-[#0d142a]/85 backdrop-blur-md border border-white/15 hover:border-sky-400/45 text-sky-300 transition-colors cursor-pointer shrink-0"
                >
                  {theme === 'dark' ? (
                    <Moon className="w-4 h-4" />
                  ) : (
                    <Sun className="w-4 h-4 text-amber-300" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Right Auth Panel */}
          <div className="lg:col-span-7 p-4 sm:p-6 md:p-7 bg-[#ECEFF7]/65 dark:bg-[#090d1b] flex items-center">
            <div className="w-full rounded-2xl bg-[#F5F6FA] dark:bg-[#0e1326] border border-[#DCE2EF] dark:border-white/[0.08] p-5 sm:p-6 md:p-7 space-y-5">
              {/* Top Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#20263A] dark:text-white tracking-tight">
                    {mode === 'register' ? t.signUpTitle : t.signInTitle}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#737D94] dark:text-slate-400 mt-1">
                    {mode === 'register' ? t.signUpSubtitle : t.signInSubtitle}
                  </p>
                </div>

                <div className="relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#141a33] border border-[#DCE2EF] dark:border-white/10 shrink-0">
                  <Globe className="w-3.5 h-3.5 text-[#5578FF] dark:text-slate-300" />
                  <select
                    aria-label={t.language}
                    value={lang}
                    onChange={(e) => onChangeLang(e.target.value as LangCode)}
                    className="appearance-none bg-transparent text-xs font-medium text-[#20263A] dark:text-slate-200 pr-4 focus:outline-none cursor-pointer"
                  >
                    <option value="uz" className="bg-white dark:bg-[#141a33]">
                      Oʻzbekcha
                    </option>
                    <option value="en" className="bg-white dark:bg-[#141a33]">
                      English
                    </option>
                    <option value="ru" className="bg-white dark:bg-[#141a33]">
                      Русский
                    </option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-[#737D94] pointer-events-none -ml-3" />
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
                  {error}
                </div>
              )}

              {infoMsg && !error && (
                <div className="p-3 rounded-xl bg-[#5578FF]/10 border border-[#5578FF]/30 text-xs text-[#20263A] dark:text-indigo-200">
                  {infoMsg}
                </div>
              )}

              {/* Primary Active Auth Card */}
              <div className="rounded-2xl bg-white dark:bg-[#131932] border border-[#DCE2EF] dark:border-white/[0.08] p-4 sm:p-5 space-y-4 shadow-xs">
                {mode === 'email_otp' && (
                  <>
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#5578FF]/12 dark:bg-[#5578FF]/20 text-[#5578FF] dark:text-sky-400 flex items-center justify-center shrink-0">
                        <Mail className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#20263A] dark:text-white">
                          {t.signInEmailTitle}
                        </div>
                        <div className="text-xs text-[#737D94] dark:text-slate-400">
                          {t.signInEmailSub}
                        </div>
                      </div>
                    </div>

                    {emailStep === 'email' ? (
                      <form onSubmit={handleSendCodeSubmit} className="space-y-3">
                        <div className="relative">
                          <Mail className="w-4 h-4 text-[#737D94] absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            ref={emailFieldRef}
                            type="email"
                            required
                            value={emailInput}
                            onChange={(e) => setEmailInput(e.target.value)}
                            placeholder={t.emailPlaceholder}
                            autoComplete="email"
                            className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#0d1224] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/40"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={submitting || googleLoading}
                          className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-[#0ea5e9] via-[#5578FF] to-[#7c3aed] hover:brightness-110 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_10px_26px_-6px_rgba(85,120,255,0.5)] transition-all disabled:opacity-60 cursor-pointer"
                        >
                          <span>{submitting ? t.sendingCode : t.continueBtn}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleVerifyCodeSubmit} className="space-y-3">
                        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F5F6FA] dark:bg-[#0d1224] border border-[#DCE2EF] dark:border-white/10">
                          <div className="flex items-center gap-2 text-xs font-medium text-[#20263A] dark:text-slate-200 truncate">
                            <KeyRound className="w-3.5 h-3.5 text-[#5578FF] shrink-0" />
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
                          onChange={(e) =>
                            setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder={t.codePlaceholder}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#0d1224] border border-[#DCE2EF] dark:border-white/10 text-center font-mono-num text-lg tracking-[0.4em] text-[#20263A] dark:text-white placeholder:tracking-normal placeholder:text-sm placeholder:font-sans placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/40"
                        />

                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={submitting || codeInput.length !== 6}
                            className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#0ea5e9] via-[#5578FF] to-[#7c3aed] text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-55 cursor-pointer"
                          >
                            <span>{submitting ? t.verifyingCode : t.verifyCode}</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={submitting || cooldownSec > 0}
                            onClick={requestEmailCode}
                            className="px-3 py-2.5 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.07] border border-[#DCE2EF] dark:border-white/10 text-xs font-medium text-[#20263A] dark:text-slate-200 hover:bg-[#E4E9F5] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            {cooldownSec > 0
                              ? `${t.resendIn} ${cooldownSec}s`
                              : t.resendCode}
                          </button>
                        </div>
                      </form>
                    )}
                  </>
                )}

                {mode === 'password' && (
                  <>
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#5578FF]/12 dark:bg-indigo-500/20 text-[#5578FF] dark:text-indigo-300 flex items-center justify-center shrink-0">
                        <Lock className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#20263A] dark:text-white">
                          {t.signInPasswordTitle}
                        </div>
                        <div className="text-xs text-[#737D94] dark:text-slate-400">
                          {t.signInPasswordSub}
                        </div>
                      </div>
                    </div>

                    <form onSubmit={handlePasswordLoginSubmit} className="space-y-3">
                      <input
                        ref={passwordIdentifierRef}
                        type="text"
                        required
                        value={identifierInput}
                        onChange={(e) => setIdentifierInput(e.target.value)}
                        placeholder="Email yoki @username"
                        autoComplete="username"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#0d1224] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/40"
                      />
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          placeholder="Parolingiz..."
                          autoComplete="current-password"
                          className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#0d1224] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/40"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#737D94] hover:text-[#20263A] dark:hover:text-white cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={submitting || googleLoading}
                        className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-[#0ea5e9] via-[#5578FF] to-[#7c3aed] hover:brightness-110 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_10px_26px_-6px_rgba(85,120,255,0.5)] transition-all disabled:opacity-60 cursor-pointer"
                      >
                        <span>{submitting ? 'Kirilmoqda...' : t.continueBtn}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </form>
                  </>
                )}

                {mode === 'register' && (
                  <>
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#9B79F7]/15 dark:bg-violet-500/20 text-[#9B79F7] dark:text-violet-300 flex items-center justify-center shrink-0">
                        <UserPlus className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#20263A] dark:text-white">
                          {t.signUpTitle}
                        </div>
                        <div className="text-xs text-[#737D94] dark:text-slate-400">
                          {t.signUpSubtitle}
                        </div>
                      </div>
                    </div>

                    <form onSubmit={handleRegisterSubmit} className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          required
                          value={regName}
                          onChange={(e) => setRegName(e.target.value)}
                          placeholder="Ismingiz"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#0d1224] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/40"
                        />
                        <input
                          type="text"
                          value={regUsername}
                          onChange={(e) => setRegUsername(e.target.value)}
                          placeholder="@username (ixtiyoriy)"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#0d1224] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/40"
                        />
                      </div>
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder={t.emailPlaceholder}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#0d1224] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/40"
                      />
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="Parol (kamida 8 ta belgi)"
                          className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#0d1224] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/40"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#737D94] hover:text-[#20263A] dark:hover:text-white cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={submitting || googleLoading}
                        className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-[#0ea5e9] via-[#5578FF] to-[#7c3aed] hover:brightness-110 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_10px_26px_-6px_rgba(85,120,255,0.5)] transition-all disabled:opacity-60 cursor-pointer"
                      >
                        <span>{submitting ? 'Yaratilmoqda...' : t.continueBtn}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </form>
                  </>
                )}
              </div>

              {/* Divider */}
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-[#DCE2EF] dark:bg-white/[0.08]" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#737D94] dark:text-slate-400">
                  {t.orDivider}
                </span>
                <div className="h-px flex-1 bg-[#DCE2EF] dark:bg-white/[0.08]" />
              </div>

              {/* Alternative Sign-in Method List */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={googleLoading || submitting}
                  className="w-full flex items-center justify-between gap-3 p-3 rounded-2xl bg-white dark:bg-[#131932] border border-[#DCE2EF] dark:border-white/[0.08] hover:border-[#5578FF]/50 hover:bg-[#E4E9F5]/65 dark:hover:bg-[#192040] transition-all text-left cursor-pointer disabled:opacity-60"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-500 dark:text-sky-400 flex items-center justify-center shrink-0">
                      <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="currentColor"
                          d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                        />
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#20263A] dark:text-white truncate">
                        {googleLoading ? 'Ulanmoqda...' : t.signInGoogle}
                      </div>
                      <div className="text-xs text-[#737D94] dark:text-slate-400 truncate">
                        {t.signInGoogleSub}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#737D94] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => switchMode('email_otp')}
                  className={`w-full flex items-center justify-between gap-3 p-3 rounded-2xl border transition-all text-left cursor-pointer ${
                    mode === 'email_otp'
                      ? 'bg-[#ECEFF7] dark:bg-[#192040] border-[#5578FF]/55'
                      : 'bg-white dark:bg-[#131932] border-[#DCE2EF] dark:border-white/[0.08] hover:border-[#5578FF]/50 hover:bg-[#E4E9F5]/65 dark:hover:bg-[#192040]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#5578FF]/15 text-[#5578FF] dark:text-indigo-300 flex items-center justify-center shrink-0">
                      <Mail className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#20263A] dark:text-white truncate">
                        {t.signInEmailTitle}
                      </div>
                      <div className="text-xs text-[#737D94] dark:text-slate-400 truncate">
                        {t.signInEmailSub}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#737D94] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => switchMode('password')}
                  className={`w-full flex items-center justify-between gap-3 p-3 rounded-2xl border transition-all text-left cursor-pointer ${
                    mode === 'password'
                      ? 'bg-[#ECEFF7] dark:bg-[#192040] border-[#5578FF]/55'
                      : 'bg-white dark:bg-[#131932] border-[#DCE2EF] dark:border-white/[0.08] hover:border-[#5578FF]/50 hover:bg-[#E4E9F5]/65 dark:hover:bg-[#192040]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#9B79F7]/15 text-[#9B79F7] dark:text-violet-300 flex items-center justify-center shrink-0">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#20263A] dark:text-white truncate">
                        {t.signInPasswordTitle}
                      </div>
                      <div className="text-xs text-[#737D94] dark:text-slate-400 truncate">
                        {t.signInPasswordSub}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#737D94] shrink-0" />
                </button>
              </div>

              {/* Register / Login Toggle Link */}
              <div className="pt-1 text-center text-xs text-[#737D94] dark:text-slate-400">
                {mode === 'register' ? (
                  <>
                    {t.hasAccountPrompt}{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('password')}
                      className="font-semibold text-[#5578FF] dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      {t.loginLink}
                    </button>
                  </>
                ) : (
                  <>
                    {t.noAccountPrompt}{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="font-semibold text-[#5578FF] dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      {t.registerLink}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Full-Width Trust Footer Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 px-6 py-4 bg-[#ECEFF7] dark:bg-[#0a0f20] border-t border-[#DCE2EF] dark:border-white/[0.07]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white dark:bg-white/[0.04] border border-[#DCE2EF] dark:border-white/[0.08] flex items-center justify-center text-[#5578FF] dark:text-slate-300 shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#20263A] dark:text-white">
                Xavfsiz va ishonchli
              </div>
              <div className="text-[11px] text-[#737D94] dark:text-slate-400 truncate">
                Maʼlumotlaringiz himoyalangan
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white dark:bg-white/[0.04] border border-[#DCE2EF] dark:border-white/[0.08] flex items-center justify-center text-[#5578FF] dark:text-slate-300 shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#20263A] dark:text-white">
                Maxfiylik kafolatlangan
              </div>
              <div className="text-[11px] text-[#737D94] dark:text-slate-400 truncate">
                Suhbatlaringiz faqat sizniki
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white dark:bg-white/[0.04] border border-[#DCE2EF] dark:border-white/[0.08] flex items-center justify-center text-[#5578FF] dark:text-slate-300 shrink-0">
              <Zap className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#20263A] dark:text-white">
                Tez va qulay
              </div>
              <div className="text-[11px] text-[#737D94] dark:text-slate-400 truncate">
                Har doim, har joyda
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
