import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { KeyRound, Lock, Shield, ShieldCheck } from 'lucide-react';
import { controlFetch, setControlAuthTokens } from './api.ts';
import type { ControlAdminUser } from './types.ts';

interface ControlAuthGateProps {
  needsBootstrap: boolean;
  onAuthenticated: (payload: {
    admin: ControlAdminUser;
    sessionId: string;
  }) => void;
}

export const ControlAuthGate: React.FC<ControlAuthGateProps> = ({
  needsBootstrap,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'bootstrap' | 'login' | 'mfa' | 'recover'>(
    needsBootstrap ? 'bootstrap' : 'login',
  );
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('Super Admin');
  const [password, setPassword] = useState('');

  // MFA step state
  const [challengeToken, setChallengeToken] = useState('');
  const [isEnrollment, setIsEnrollment] = useState(false);
  const [mfaSecret, setMfaSecret] = useState('');
  const [otpauthUri, setOtpauthUri] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);

  // Recovery flow state
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMode(needsBootstrap ? 'bootstrap' : 'login');
  }, [needsBootstrap]);

  useEffect(() => {
    if (!otpauthUri) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(otpauthUri, { width: 180, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [otpauthUri]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await controlFetch<{
        mfaEnrollmentRequired: boolean;
        challengeToken: string;
        secret: string;
        otpauthUri: string;
        recoveryCodes: string[];
      }>('/api/control/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ email, displayName, password }),
      });
      setChallengeToken(res.challengeToken);
      setMfaSecret(res.secret);
      setOtpauthUri(res.otpauthUri);
      setRecoveryCodes(res.recoveryCodes);
      setIsEnrollment(true);
      setMode('mfa');
    } catch (err: any) {
      setError(err?.message || 'Faollashtirishda xatolik');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await controlFetch<{
        mfaRequired?: boolean;
        mfaEnrollmentRequired?: boolean;
        challengeToken: string;
        secret?: string;
        otpauthUri?: string;
        recoveryCodes?: string[];
      }>('/api/control/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setChallengeToken(res.challengeToken);
      setIsEnrollment(Boolean(res.mfaEnrollmentRequired));
      setMfaSecret(res.secret || '');
      setOtpauthUri(res.otpauthUri || '');
      setRecoveryCodes(res.recoveryCodes || null);
      setMode('mfa');
    } catch (err: any) {
      setError(err?.message || 'Kirishda xatolik');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await controlFetch<{
        accessToken: string;
        csrfToken: string;
        sessionId: string;
        admin: ControlAdminUser;
      }>('/api/control/auth/mfa/verify', {
        method: 'POST',
        body: JSON.stringify({
          challengeToken,
          code: useRecovery ? undefined : totpCode,
          recoveryCode: useRecovery ? recoveryInput : undefined,
        }),
      });
      setControlAuthTokens(res.accessToken, res.csrfToken);
      onAuthenticated({ admin: res.admin, sessionId: res.sessionId });
    } catch (err: any) {
      setError(err?.message || 'MFA kodini tekshirishda xatolik');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await controlFetch('/api/control/auth/recover', {
        method: 'POST',
        body: JSON.stringify({
          email,
          resetToken: resetToken.trim() || undefined,
          recoveryCode: recoveryInput.trim() || undefined,
          totpCode: totpCode.trim() || undefined,
          newPassword,
        }),
      });
      setInfoMsg('Parol muvaffaqiyatli yangilandi. Endi yangi parol bilan tizimga kiring.');
      setPassword('');
      setNewPassword('');
      setMode('login');
    } catch (err: any) {
      setError(err?.message || 'Parolni tiklashda xatolik');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-7 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#5B5CE6] flex items-center justify-center text-white shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display font-bold text-lg text-slate-900 dark:text-white tracking-tight">
              UzMessenger Control
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ajratilgan xavfsizlik va boshqaruv platformasi
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
            {error}
          </div>
        )}
        {infoMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-500">
            {infoMsg}
          </div>
        )}

        {mode === 'bootstrap' && (
          <form onSubmit={handleBootstrap} className="space-y-4">
            <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-indigo-700 dark:text-indigo-300">
              Birinchi ishga tushirish: ruxsat etilgan Super Admin emaili bilan boshqaruv parolini oʻrnating.
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Super Admin Email
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@uzmessenger.uz"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5B5CE6]/50"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Ism
              </span>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Control Paroli (kamida 10 ta belgi)
              </span>
              <input
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Kuchli parol kiriting..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-[#5B5CE6] hover:bg-[#4e4fd4] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Faollashtirilmoqda...' : 'Super Admin hisobini faollashtirish'}
            </button>
          </form>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Administrator Email
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@uzmessenger.uz"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5B5CE6]/50"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Control Paroli
              </span>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5B5CE6]/50"
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-[#5B5CE6] hover:bg-[#4e4fd4] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Lock className="w-4 h-4" />
              <span>{submitting ? 'Tekshirilmoqda...' : 'Davom etish (MFA)'}</span>
            </button>
            <div className="flex justify-between items-center pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('recover');
                }}
                className="text-slate-500 hover:text-[#5B5CE6] cursor-pointer"
              >
                Parolni tiklash
              </button>
              <a href="/" className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                UzMessenger ilovasiga qaytish
              </a>
            </div>
          </form>
        )}

        {mode === 'mfa' && (
          <form onSubmit={handleVerifyMfa} className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>
                {isEnrollment
                  ? 'Majburiy MFA (Authenticator) ulash'
                  : 'Ikki bosqichli MFA tasdiqlash'}
              </span>
            </div>

            {isEnrollment && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                <p className="text-slate-600 dark:text-slate-300">
                  Google Authenticator yoki 1Password ilovasida QR kodni skanerlang yoki maxfiy kalitni kiriting:
                </p>
                {qrDataUrl && (
                  <div className="flex justify-center bg-white p-2 rounded-lg w-fit mx-auto">
                    <img src={qrDataUrl} alt="MFA QR" className="w-36 h-36" />
                  </div>
                )}
                <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-[11px] break-all text-slate-800 dark:text-slate-200">
                  {mfaSecret}
                </div>
                {recoveryCodes && (
                  <div className="space-y-1">
                    <div className="font-semibold text-amber-600 dark:text-amber-400">
                      Bir martalik tiklash kodlari (xavfsiz joyda saqlang):
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {recoveryCodes.map((rc) => (
                        <div key={rc} className="p-1.5 rounded bg-slate-100 dark:bg-slate-800 text-center">
                          {rc}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {!useRecovery ? (
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  6 xonali Authenticator kodi
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  autoFocus
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-center text-lg tracking-widest text-slate-900 dark:text-white focus:outline-none"
                />
              </label>
            ) : (
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Bir martalik tiklash kodi
                </span>
                <input
                  type="text"
                  required
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value.toUpperCase())}
                  placeholder="A1B2C3-D4E5F6"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-sm text-slate-900 dark:text-white focus:outline-none"
                />
              </label>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-[#5B5CE6] hover:bg-[#4e4fd4] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Tasdiqlanmoqda...' : 'Control markaziga kirish'}
            </button>

            {!isEnrollment && (
              <div className="flex justify-between text-xs">
                <button
                  type="button"
                  onClick={() => setUseRecovery((v) => !v)}
                  className="text-slate-500 hover:text-[#5B5CE6] cursor-pointer"
                >
                  {useRecovery ? 'Authenticator kodidan foydalanish' : 'Tiklash kodi bilan kirish'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Orqaga
                </button>
              </div>
            )}
          </form>
        )}

        {mode === 'recover' && (
          <form onSubmit={handleRecover} className="space-y-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <KeyRound className="w-4 h-4 text-[#5B5CE6]" />
              <span>Admin parolini tiklash</span>
            </div>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Admin email"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={resetToken}
              onChange={(e) => setResetToken(e.target.value)}
              placeholder="Super Admin bergan tiklash tokeni (ixtiyoriy)"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={recoveryInput}
                onChange={(e) => setRecoveryInput(e.target.value)}
                placeholder="Tiklash kodi"
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="TOTP (6 raqam)"
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>
            <input
              type="password"
              required
              minLength={10}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Yangi parol (kamida 10 ta belgi)"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode('login')}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Orqaga
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-2 rounded-xl bg-[#5B5CE6] text-white text-xs font-semibold cursor-pointer"
              >
                Parolni yangilash
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
