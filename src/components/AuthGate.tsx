import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Moon, Send, ShieldCheck, Sun, Users, Video } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import type { LangCode, ThemeMode } from '../types/messenger.ts';
import { useT } from '../i18n/translations.ts';

interface AuthGateProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  lang: LangCode;
  onChangeLang: (lang: LangCode) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  theme,
  onToggleTheme,
  lang,
  onChangeLang,
}) => {
  const t = useT(lang);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      setError(err?.message || 'Kirishda xatolik yuz berdi');
      setLoading(false);
    }
  };

  const heroArt =
    theme === 'dark'
      ? '/src/assets/images/samarkand_twilight_sidebar_1796724149242.jpg'
      : '/src/assets/images/tashkent_skyline_light_1796724149456.jpg';

  return (
    <div className="min-h-screen w-full bg-[#f4f6fc] dark:bg-[#09091a] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4 md:p-8 transition-colors">
      <div className="w-full max-w-5xl rounded-3xl overflow-hidden bg-white dark:bg-[#111129] border border-slate-200/80 dark:border-white/10 shadow-2xl grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left Visual Showcase */}
        <div className="lg:col-span-6 relative min-h-[280px] lg:min-h-[540px] overflow-hidden bg-[#141235]">
          <img
            src={heroArt}
            alt="UzMessenger meʼmoriy bezak"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#09091a]/95 via-[#0e0c29]/55 to-transparent" />
          <div className="relative z-10 h-full flex flex-col justify-between p-8 text-white">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#5B5CE6] to-[#7C3AED] flex items-center justify-center shadow-lg shadow-indigo-500/30">
                <Send className="w-5 h-5 text-white -translate-x-0.5" />
              </div>
              <span className="font-display font-bold text-xl tracking-tight">
                UZ Messenger
              </span>
            </div>

            <div className="space-y-4">
              <h1 className="font-display text-3xl md:text-4xl font-bold leading-tight text-balance">
                Oʻzbekistonning zamonaviy muloqot makoni
              </h1>
              <p className="text-sm text-indigo-100/85 leading-relaxed max-w-md">
                {t.tagline}. Real vaqtli xabarlar, HD audio/video qoʻngʻiroqlar, guruhlar va kanallar bitta ekotizimda.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-indigo-200">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  PostgreSQL &amp; Xavfsiz Sessiya
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <Video className="w-4 h-4 text-indigo-300" />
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
        <div className="lg:col-span-6 p-8 md:p-12 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200/70 dark:border-white/10">
              {(['uz', 'en', 'ru'] as LangCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeLang(code)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    lang === code
                      ? 'bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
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
              className="p-2.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <div className="my-auto py-10 space-y-6">
            <div className="space-y-2">
              <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
                Xush kelibsiz
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Ish maydoningizga kirish va barcha qurilmalarda xabarlarni sinxronlashtirish uchun hisobingizni tasdiqlang.
              </p>
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-600 dark:text-rose-300">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] hover:from-[#5253dc] hover:to-[#6d31e0] text-white font-semibold text-sm shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-3 transition-all disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              <span>{loading ? 'Ulanmoqda...' : t.signInGoogle}</span>
            </button>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            PostgreSQL Cloud SQL va WebSocket real-vaqt infratuzilmasi bilan himoyalangan.
          </p>
        </div>
      </div>
    </div>
  );
};
