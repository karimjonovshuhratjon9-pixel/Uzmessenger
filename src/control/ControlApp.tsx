import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  LogOut,
  Menu,
  MessageSquareWarning,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Server,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import {
  ControlReauthRequiredError,
  controlFetch,
  refreshControlSession,
  setControlAuthTokens,
} from './api.ts';
import { ControlAuthGate } from './ControlAuthGate.tsx';
import type {
  ControlAdminUser,
  ControlAuditRow,
  ControlChatRow,
  ControlDashboardMetrics,
  ControlLoginEventRow,
  ControlMonitoringData,
  ControlReportRow,
  ControlRole,
  ControlSessionRow,
  ControlTicketRow,
  ControlUserRow,
} from './types.ts';

type ControlSection =
  | 'dashboard'
  | 'users'
  | 'moderation'
  | 'chats'
  | 'admins'
  | 'security'
  | 'monitoring'
  | 'tickets';

const ROLE_WEIGHT: Record<ControlRole, number> = {
  support: 1,
  moderator: 2,
  admin: 3,
  super_admin: 4,
};

function hasControlMinRole(role: ControlRole, min: ControlRole): boolean {
  return (ROLE_WEIGHT[role] ?? 0) >= (ROLE_WEIGHT[min] ?? 99);
}

const ROLE_LABELS: Record<ControlRole, string> = {
  support: 'Support',
  moderator: 'Moderator',
  admin: 'Admin',
  super_admin: 'Super Admin',
};

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('uz-UZ', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}s ${m}d`;
  return `${m} daq`;
}

export default function ControlApp() {
  const [booting, setBooting] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [admin, setAdmin] = useState<ControlAdminUser | null>(null);
  const [sessionId, setSessionId] = useState<string>('');
  const [section, setSection] = useState<ControlSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('uzm_control_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  // Global feedback
  const [loadingData, setLoadingData] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Dashboard
  const [metrics, setMetrics] = useState<ControlDashboardMetrics | null>(null);
  const [recentAudit, setRecentAudit] = useState<ControlAuditRow[]>([]);

  // Users
  const [usersQuery, setUsersQuery] = useState('');
  const [usersList, setUsersList] = useState<ControlUserRow[]>([]);
  const [quotaDrafts, setQuotaDrafts] = useState<Record<number, string>>({});
  const [selectedUserSecurity, setSelectedUserSecurity] = useState<{
    user: ControlUserRow;
    devices: Array<{
      id: number;
      deviceName: string;
      platform: string;
      ipAddress: string | null;
      lastActiveAt: string;
      isRevoked: boolean;
    }>;
    reports: Array<{ id: number; reason: string; status: string; createdAt: string }>;
  } | null>(null);

  // Moderation
  const [reportsList, setReportsList] = useState<ControlReportRow[]>([]);
  const [notesDrafts, setNotesDrafts] = useState<Record<number, string>>({});

  // Groups & Channels
  const [chatsList, setChatsList] = useState<ControlChatRow[]>([]);

  // Admins (Super Admin only)
  const [adminsList, setAdminsList] = useState<
    Array<
      ControlUserRow & {
        adminFailedAttempts?: number;
        adminLockedUntil?: string | null;
      }
    >
  >([]);
  const [adminSessionsList, setAdminSessionsList] = useState<ControlSessionRow[]>([]);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<ControlRole>('support');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [oneTimeProvisionBanner, setOneTimeProvisionBanner] = useState<{
    title: string;
    secretOrToken: string;
    recoveryCodes?: string[];
  } | null>(null);

  // Security Center
  const [loginEvents, setLoginEvents] = useState<ControlLoginEventRow[]>([]);
  const [securitySessions, setSecuritySessions] = useState<ControlSessionRow[]>([]);
  const [auditList, setAuditList] = useState<ControlAuditRow[]>([]);
  const [configAlerts, setConfigAlerts] = useState<
    Array<{ level: 'warn' | 'info'; message: string }>
  >([]);

  // System Monitoring & Settings
  const [monitoring, setMonitoring] = useState<ControlMonitoringData | null>(null);
  const [sysSettings, setSysSettings] = useState<
    Array<{ key: string; value: string; updatedAt: string }>
  >([]);

  // Support Tickets
  const [ticketsList, setTicketsList] = useState<ControlTicketRow[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});

  // Re-Auth Modal (triggered on HTTP 428)
  const [reauthPendingAction, setReauthPendingAction] = useState<(() => Promise<void>) | null>(null);
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthCode, setReauthCode] = useState('');
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [reauthBusy, setReauthBusy] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('uzm_control_theme', theme);
    } catch {}
  }, [theme]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 4000);
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [statusRes, refreshed] = await Promise.all([
          controlFetch<{ needsBootstrap: boolean }>('/api/control/auth/status', {}, false),
          refreshControlSession().catch(() => null),
        ]);
        if (!active) return;
        setNeedsBootstrap(Boolean(statusRes.needsBootstrap));
        if (refreshed?.admin) {
          setAdmin(refreshed.admin);
          setSessionId(refreshed.sessionId);
        }
      } catch {
        // Unauthenticated
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const navItems = useMemo(() => {
    if (!admin) return [];
    const items: Array<{
      id: ControlSection;
      label: string;
      icon: React.FC<{ className?: string }>;
      minRole: ControlRole;
    }> = [
      { id: 'dashboard', label: 'Umumiy holat', icon: LayoutDashboard, minRole: 'support' },
      { id: 'users', label: 'Foydalanuvchilar', icon: Users, minRole: 'admin' },
      { id: 'moderation', label: 'Moderatsiya va shikoyatlar', icon: MessageSquareWarning, minRole: 'moderator' },
      { id: 'chats', label: 'Guruh va kanallar', icon: Shield, minRole: 'moderator' },
      { id: 'admins', label: 'Administratorlar', icon: UserCog, minRole: 'super_admin' },
      { id: 'security', label: 'Xavfsizlik markazi', icon: ShieldAlert, minRole: 'admin' },
      { id: 'monitoring', label: 'Tizim monitoringi', icon: Activity, minRole: 'admin' },
      { id: 'tickets', label: 'Yordam markazi', icon: LifeBuoy, minRole: 'support' },
    ];
    return items.filter((item) => hasControlMinRole(admin.role, item.minRole));
  }, [admin]);

  const loadSectionData = useCallback(
    async (target: ControlSection) => {
      if (!admin) return;
      setLoadingData(true);
      setErrorBanner(null);
      try {
        if (target === 'dashboard') {
          const data = await controlFetch<{
            metrics: ControlDashboardMetrics;
            recentEvents: ControlAuditRow[];
          }>('/api/control/dashboard');
          setMetrics(data.metrics);
          setRecentAudit(data.recentEvents || []);
        } else if (target === 'users') {
          const qs = usersQuery.trim() ? `?q=${encodeURIComponent(usersQuery.trim())}` : '';
          const data = await controlFetch<{ users: ControlUserRow[] }>(`/api/control/users${qs}`);
          setUsersList(data.users || []);
        } else if (target === 'moderation') {
          const data = await controlFetch<{ reports: ControlReportRow[] }>(
            '/api/control/moderation/reports',
          );
          setReportsList(data.reports || []);
        } else if (target === 'chats') {
          const data = await controlFetch<{ chats: ControlChatRow[] }>('/api/control/chats');
          setChatsList(data.chats || []);
        } else if (target === 'admins') {
          const data = await controlFetch<{
            admins: ControlUserRow[];
            activeSessions: ControlSessionRow[];
          }>('/api/control/admins');
          setAdminsList(data.admins || []);
          setAdminSessionsList(data.activeSessions || []);
        } else if (target === 'security') {
          const data = await controlFetch<{
            loginEvents: ControlLoginEventRow[];
            activeSessions: ControlSessionRow[];
            auditLogs: ControlAuditRow[];
            configAlerts: Array<{ level: 'warn' | 'info'; message: string }>;
          }>('/api/control/security');
          setLoginEvents(data.loginEvents || []);
          setSecuritySessions(data.activeSessions || []);
          setAuditList(data.auditLogs || []);
          setConfigAlerts(data.configAlerts || []);
        } else if (target === 'monitoring') {
          const [monData, setData] = await Promise.all([
            controlFetch<ControlMonitoringData>('/api/control/monitoring'),
            controlFetch<{ settings: Array<{ key: string; value: string; updatedAt: string }> }>(
              '/api/control/settings',
            ),
          ]);
          setMonitoring(monData);
          setSysSettings(setData.settings || []);
        } else if (target === 'tickets') {
          const data = await controlFetch<{ tickets: ControlTicketRow[] }>('/api/control/tickets');
          setTicketsList(data.tickets || []);
        }
      } catch (err: any) {
        setErrorBanner(err?.message || 'Maʼlumotlarni yuklashda xatolik');
      } finally {
        setLoadingData(false);
      }
    },
    [admin, usersQuery],
  );

  useEffect(() => {
    if (admin) {
      loadSectionData(section);
    }
  }, [admin, section, loadSectionData]);

  const runWithReauth = async (action: () => Promise<void>) => {
    try {
      setErrorBanner(null);
      await action();
    } catch (err: any) {
      if (err instanceof ControlReauthRequiredError) {
        setReauthPassword('');
        setReauthCode('');
        setReauthError(null);
        setReauthPendingAction(() => action);
      } else {
        setErrorBanner(err?.message || 'Amalni bajarishda xatolik');
      }
    }
  };

  const handleConfirmReauth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reauthPendingAction) return;
    setReauthBusy(true);
    setReauthError(null);
    try {
      await controlFetch('/api/control/auth/reauth', {
        method: 'POST',
        body: JSON.stringify({ password: reauthPassword, code: reauthCode }),
      });
      const pending = reauthPendingAction;
      setReauthPendingAction(null);
      await pending();
    } catch (err: any) {
      setReauthError(err?.message || 'Qayta tasdiqlash muvaffaqiyatsiz');
    } finally {
      setReauthBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await controlFetch('/api/control/auth/logout', { method: 'POST' }, false);
    } catch {}
    setControlAuthTokens(null, null);
    setAdmin(null);
    setSessionId('');
  };

  // --- Mutations ---
  const handleInspectUserSecurity = async (u: ControlUserRow) => {
    try {
      const data = await controlFetch<{
        devices: Array<{
          id: number;
          deviceName: string;
          platform: string;
          ipAddress: string | null;
          lastActiveAt: string;
          isRevoked: boolean;
        }>;
        reports: Array<{ id: number; reason: string; status: string; createdAt: string }>;
      }>(`/api/control/users/${u.id}/security`);
      setSelectedUserSecurity({ user: u, devices: data.devices, reports: data.reports });
    } catch (err: any) {
      setErrorBanner(err?.message || 'Foydalanuvchi xavfsizlik tafsilotlarini olishda xatolik');
    }
  };

  const handleToggleUserSuspend = async (u: ControlUserRow) => {
    try {
      await controlFetch(`/api/control/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isSuspended: !u.isSuspended }),
      });
      showToast(u.isSuspended ? 'Foydalanuvchi tiklandi' : 'Foydalanuvchi vaqtincha toʻxtatildi');
      await loadSectionData('users');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Holatni oʻzgartirishda xatolik');
    }
  };

  const handleSaveUserQuota = async (u: ControlUserRow) => {
    const val = Number(quotaDrafts[u.id] ?? u.storageQuotaMb);
    if (!Number.isFinite(val) || val < 50 || val > 50000) {
      setErrorBanner('Kvota 50 MB dan 50000 MB gacha boʻlishi kerak');
      return;
    }
    try {
      await controlFetch(`/api/control/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ storageQuotaMb: val }),
      });
      showToast(`${u.displayName} xotira kvotasi ${val} MB ga yangilandi`);
      await loadSectionData('users');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Kvotani yangilashda xatolik');
    }
  };

  const handleModerateReport = async (
    reportId: number,
    patch: { status?: string; appealStatus?: string; moderationNotes?: string },
  ) => {
    try {
      await controlFetch(`/api/control/moderation/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showToast('Shikoyat holati yangilandi');
      await loadSectionData('moderation');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Shikoyatni yangilashda xatolik');
    }
  };

  const handleUpdateChatControl = async (
    chatId: number,
    patch: { isPublic?: boolean; slowModeSec?: number },
  ) => {
    try {
      await controlFetch(`/api/control/chats/${chatId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showToast('Guruh/kanal sozlamasi saqlandi');
      await loadSectionData('chats');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Guruh/kanalni yangilashda xatolik');
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    await runWithReauth(async () => {
      const res = await controlFetch<{
        admin: ControlUserRow;
        mfaSecret: string;
        recoveryCodes: string[];
      }>('/api/control/admins', {
        method: 'POST',
        body: JSON.stringify({
          email: newAdminEmail,
          displayName: newAdminName,
          role: newAdminRole,
          initialPassword: newAdminPassword,
        }),
      });
      setOneTimeProvisionBanner({
        title: `Yangi ${ROLE_LABELS[newAdminRole]} (${res.admin.email}) yaratildi — TOTP kaliti va tiklash kodlari (faqat bir marta koʻrsatiladi)`,
        secretOrToken: `TOTP Secret: ${res.mfaSecret}`,
        recoveryCodes: res.recoveryCodes,
      });
      setNewAdminEmail('');
      setNewAdminName('');
      setNewAdminPassword('');
      await loadSectionData('admins');
    });
  };

  const handleUpdateAdminRoleOrStatus = async (
    targetId: number,
    patch: { role?: string; adminAccessSuspended?: boolean; issuePasswordReset?: boolean },
  ) => {
    await runWithReauth(async () => {
      const res = await controlFetch<{ admin: ControlUserRow; resetToken?: string }>(
        `/api/control/admins/${targetId}`,
        {
          method: 'PATCH',
          body: JSON.stringify(patch),
        },
      );
      if (res.resetToken) {
        setOneTimeProvisionBanner({
          title: `${res.admin.email} uchun bir martalik parol tiklash tokeni (1 soat amal qiladi)`,
          secretOrToken: res.resetToken,
        });
      } else {
        showToast('Administrator maʼlumoti yangilandi');
      }
      await loadSectionData('admins');
    });
  };

  const handleRevokeSession = async (targetSid: string) => {
    await runWithReauth(async () => {
      await controlFetch(`/api/control/sessions/${encodeURIComponent(targetSid)}`, {
        method: 'DELETE',
      });
      showToast('Sessiya bekor qilindi');
      if (section === 'admins') await loadSectionData('admins');
      if (section === 'security') await loadSectionData('security');
    });
  };

  const handleRetryOutbox = async (id: number) => {
    try {
      await controlFetch(`/api/control/outbox/${id}/retry`, { method: 'POST' });
      showToast('Navbat hodisasi qayta ishga tushirildi');
      await loadSectionData('monitoring');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Qayta urinishda xatolik');
    }
  };

  const handleToggleMaintenance = async (key: string, nextVal: string) => {
    await runWithReauth(async () => {
      await controlFetch('/api/control/settings', {
        method: 'PATCH',
        body: JSON.stringify({ key, value: nextVal }),
      });
      showToast(`${key} yangilandi`);
      await loadSectionData('monitoring');
    });
  };

  const handleUpdateTicket = async (ticketId: number, status: string) => {
    try {
      await controlFetch(`/api/control/tickets/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          adminReply: replyDrafts[ticketId],
        }),
      });
      showToast('Murojaatga javob saqlandi');
      await loadSectionData('tickets');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Murojaatni yangilashda xatolik');
    }
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
          <RefreshCw className="w-4 h-4 animate-spin text-[#5B5CE6]" />
          <span>UzMessenger Control tekshirilmoqda...</span>
        </div>
      </div>
    );
  }

  if (!admin) {
    return (
      <ControlAuthGate
        needsBootstrap={needsBootstrap}
        onAuthenticated={({ admin: authAdmin, sessionId: authSid }) => {
          setNeedsBootstrap(false);
          setAdmin(authAdmin);
          setSessionId(authSid);
        }}
      />
    );
  }

  const currentNav = navItems.find((n) => n.id === section);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
        />
      )}

      {/* Fixed Left Security Navigation (240px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-white dark:bg-[#0f172a] border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#5B5CE6] flex items-center justify-center text-white shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm truncate">UzMessenger Control</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                {ROLE_LABELS[admin.role]}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#5B5CE6]/10 text-[#5B5CE6] dark:bg-[#5B5CE6]/20 dark:text-indigo-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs font-semibold truncate">{admin.displayName}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {admin.email}
            </div>
            <div className="mt-1 flex items-center gap-1 text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="w-3 h-3" />
              <span>MFA Faol • {sessionId.slice(0, 8)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Chiqish</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Crisp 3-zone Top Header */}
        <header className="h-16 px-4 sm:px-6 bg-white dark:bg-[#0f172a] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-base sm:text-lg truncate">
                {currentNav?.label || 'Boshqaruv'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Ajratilgan boshqaruv muhiti — barcha harakatlar audit jurnalida qayd etiladi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadSectionData(section)}
              disabled={loadingData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Yangilash</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              title="Mavzuni almashtirish"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-5">
          {errorBanner && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400 flex items-center justify-between gap-3">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="text-rose-400 hover:text-rose-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {toastMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toastMsg}</span>
            </div>
          )}

          {oneTimeProvisionBanner && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-amber-700 dark:text-amber-300">
                  {oneTimeProvisionBanner.title}
                </div>
                <button
                  type="button"
                  onClick={() => setOneTimeProvisionBanner(null)}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-900 text-emerald-300 font-mono break-all select-all">
                {oneTimeProvisionBanner.secretOrToken}
              </div>
              {oneTimeProvisionBanner.recoveryCodes && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 font-mono">
                  {oneTimeProvisionBanner.recoveryCodes.map((c) => (
                    <div
                      key={c}
                      className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center select-all"
                    >
                      {c}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 1. DASHBOARD */}
          {section === 'dashboard' && metrics && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard label="Roʻyxatdan oʻtganlar" value={String(metrics.totalUsers)} sub={`24s faol: ${metrics.activeUsers24h}`} />
                <KpiCard label="Faol WebSocket" value={String(metrics.activeWebSockets)} sub={`Onlayn hisoblar: ${metrics.onlineUsers}`} />
                <KpiCard label="24s xabarlar oqimi" value={String(metrics.messages24h)} sub={`Jami xabarlar: ${metrics.totalMessages}`} />
                <KpiCard label="Media xotira hajmi" value={formatBytes(metrics.storageUsedBytes)} sub={`Chatlar: ${metrics.totalChats}`} />
                <KpiCard label="Ochiq shikoyatlar" value={String(metrics.openReports)} sub={`Yordam murojaatlari: ${metrics.openTickets}`} />
                <KpiCard label="Outbox navbat" value={`${metrics.outboxPending} / ${metrics.outboxFailed}`} sub="Kutilayotgan / Xato" />
                <KpiCard label="API xatolar (4xx / 5xx)" value={`${metrics.apiErrors4xx} / ${metrics.apiErrors5xx}`} sub={`Jami soʻrov: ${metrics.apiRequestsTotal}`} />
                <KpiCard label="PostgreSQL kechikish" value={`${metrics.dbLatencyMs} ms`} sub={`RSS: ${metrics.memoryMb} MB • ${formatUptime(metrics.uptimeSec)}`} />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="text-sm font-semibold flex items-center gap-2">
                    <Server className="w-4 h-4 text-[#5B5CE6]" />
                    <span>Tizim holati va xavfsizlik</span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500">Maʼlumotlar bazasi</span>
                      <span className="font-mono text-emerald-500">PostgreSQL ({metrics.dbLatencyMs} ms)</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500">Redis muvofiqlashtirish</span>
                      <span className="font-mono">{metrics.redisStatus === 'configured' ? 'Ulangan' : 'Bitta tugun xotira'}</span>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <span className="text-slate-500">24s shubhali ogohlantirish</span>
                      <span className={`font-mono font-semibold ${metrics.suspiciousAlerts24h > 0 ? 'text-amber-500' : 'text-emerald-500'}`}>
                        {metrics.suspiciousAlerts24h}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-2 rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="text-sm font-semibold">Soʻnggi audit hodisalari</div>
                  {recentAudit.length === 0 ? (
                    <div className="text-xs text-slate-500 py-4">
                      Audit yozuvlari topilmadi yoki koʻrish huquqi cheklangan.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="py-2 pr-3 font-medium">Amal</th>
                            <th className="py-2 pr-3 font-medium">Obyekt</th>
                            <th className="py-2 pr-3 font-medium">Natija</th>
                            <th className="py-2 font-medium">Vaqt</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                          {recentAudit.map((ev) => (
                            <tr key={ev.id}>
                              <td className="py-2 pr-3 font-mono text-[11px]">{ev.action}</td>
                              <td className="py-2 pr-3 text-slate-500">
                                {ev.targetType}#{ev.targetId || '-'}
                              </td>
                              <td className="py-2 pr-3">
                                <span
                                  className={`font-mono text-[11px] ${
                                    ev.result === 'denied' ? 'text-rose-500' : 'text-emerald-500'
                                  }`}
                                >
                                  {ev.result}
                                </span>
                              </td>
                              <td className="py-2 text-slate-500 font-mono text-[11px]">
                                {formatDateTime(ev.createdAt)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. USERS MANAGEMENT (NO PRIVATE MESSAGES) */}
          {section === 'users' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadSectionData('users');
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={usersQuery}
                    onChange={(e) => setUsersQuery(e.target.value)}
                    placeholder="Ism, @username yoki email boʻyicha qidirish..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-[#5B5CE6]/40"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#5B5CE6] text-white text-xs font-semibold cursor-pointer"
                >
                  Qidirish
                </button>
              </form>

              <div className="rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-3 font-medium">Foydalanuvchi</th>
                      <th className="p-3 font-medium">Holat</th>
                      <th className="p-3 font-medium">Xotira sarfi</th>
                      <th className="p-3 font-medium">Kvota (MB)</th>
                      <th className="p-3 font-medium text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {usersList.map((u) => (
                      <tr key={u.id}>
                        <td className="p-3">
                          <div className="font-semibold">{u.displayName}</div>
                          <div className="text-slate-500 text-[11px]">
                            @{u.username || '-'} • {u.email}
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-mono text-[11px]">
                            {u.isSuspended ? (
                              <span className="text-rose-500">Toʻxtatilgan</span>
                            ) : u.isOnline ? (
                              <span className="text-emerald-500">Onlayn</span>
                            ) : (
                              <span className="text-slate-500">Faol</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">Rol: {u.role}</div>
                        </td>
                        <td className="p-3 font-mono tabular-nums text-[11px]">
                          {formatBytes(u.storageUsedBytes)}
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={50}
                              max={50000}
                              value={quotaDrafts[u.id] ?? String(u.storageQuotaMb)}
                              onChange={(e) =>
                                setQuotaDrafts((prev) => ({ ...prev, [u.id]: e.target.value }))
                              }
                              className="w-20 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveUserQuota(u)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              Saqlash
                            </button>
                          </div>
                        </td>
                        <td className="p-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleInspectUserSecurity(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Xavfsizlik</span>
                          </button>
                          {u.role !== 'super_admin' && (
                            <button
                              type="button"
                              onClick={() => handleToggleUserSuspend(u)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer ${
                                u.isSuspended
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>{u.isSuspended ? 'Tiklash' : 'Bloklash'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. MODERATION & APPEALS */}
          {section === 'moderation' && (
            <div className="space-y-3">
              {reportsList.length === 0 ? (
                <div className="p-8 rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                  Hozircha shikoyatlar mavjud emas.
                </div>
              ) : (
                reportsList.map((r) => (
                  <div
                    key={r.id}
                    className="p-4 rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold">
                          Shikoyat #{r.id} • Sabab: {r.reason}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          Holat: {r.status} • Obyekt: User#{r.targetUserId || '-'} / Chat#{r.targetChatId || '-'} • {formatDateTime(r.createdAt)}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(['open', 'reviewed', 'resolved', 'dismissed'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() =>
                              handleModerateReport(r.id, {
                                status: st,
                                moderationNotes: notesDrafts[r.id] ?? r.moderationNotes ?? '',
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                              r.status === st
                                ? 'bg-[#5B5CE6] text-white border-[#5B5CE6]'
                                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>

                    {r.appealReason && (
                      <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold">Apellyatsiya:</span> {r.appealReason} ({r.appealStatus || 'pending'})
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleModerateReport(r.id, { appealStatus: 'approved' })}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] cursor-pointer"
                          >
                            Qanoatlantirish
                          </button>
                          <button
                            type="button"
                            onClick={() => handleModerateReport(r.id, { appealStatus: 'rejected' })}
                            className="px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] cursor-pointer"
                          >
                            Rad etish
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={notesDrafts[r.id] ?? r.moderationNotes ?? ''}
                        onChange={(e) =>
                          setNotesDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                        }
                        placeholder="Moderator izohi..."
                        className="flex-1 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleModerateReport(r.id, {
                            moderationNotes: notesDrafts[r.id] ?? r.moderationNotes ?? '',
                          })
                        }
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                      >
                        Izohni saqlash
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 4. GROUPS & CHANNELS */}
          {section === 'chats' && (
            <div className="rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3 font-medium">Nomi</th>
                    <th className="p-3 font-medium">Turi</th>
                    <th className="p-3 font-medium">Ommaviylik</th>
                    <th className="p-3 font-medium">Slow-mode</th>
                    <th className="p-3 font-medium text-right">Boshqaruv</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {chatsList.map((c) => (
                    <tr key={c.id}>
                      <td className="p-3">
                        <div className="font-semibold">{c.title || `Chat #${c.id}`}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-xs">
                          {c.description || c.inviteSlug || '—'}
                        </div>
                      </td>
                      <td className="p-3 font-mono text-[11px]">{c.type}</td>
                      <td className="p-3">
                        <span
                          className={`font-mono text-[11px] ${
                            c.isPublic ? 'text-emerald-500' : 'text-slate-500'
                          }`}
                        >
                          {c.isPublic ? 'Ommaviy' : 'Yopiq'}
                        </span>
                      </td>
                      <td className="p-3">
                        <select
                          value={c.slowModeSec}
                          onChange={(e) =>
                            handleUpdateChatControl(c.id, { slowModeSec: Number(e.target.value) })
                          }
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px]"
                        >
                          <option value={0}>Oʻchirilgan</option>
                          <option value={10}>10 soniya</option>
                          <option value={30}>30 soniya</option>
                          <option value={60}>1 daqiqa</option>
                          <option value={300}>5 daqiqa</option>
                        </select>
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleUpdateChatControl(c.id, { isPublic: !c.isPublic })}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {c.isPublic ? 'Yopiq qilish' : 'Ommaviy qilish'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 5. ADMINISTRATOR MANAGEMENT (SUPER ADMIN ONLY) */}
          {section === 'admins' && admin.role === 'super_admin' && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateAdmin}
                className="p-4 rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="text-sm font-semibold flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[#5B5CE6]" />
                  <span>Yangi vakolatli administrator yaratish (TOTP majburiy)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  <input
                    type="email"
                    required
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="Email manzili"
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    placeholder="Ism familiya"
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                  <select
                    value={newAdminRole}
                    onChange={(e) => setNewAdminRole(e.target.value as ControlRole)}
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <option value="support">Support</option>
                    <option value="moderator">Moderator</option>
                    <option value="admin">Admin</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={newAdminPassword}
                    onChange={(e) => setNewAdminPassword(e.target.value)}
                    placeholder="Boshlangʻich parol (10+)"
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#5B5CE6] text-white text-xs font-semibold cursor-pointer"
                  >
                    Qoʻshish
                  </button>
                </div>
              </form>

              <div className="rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-3 font-medium">Administrator</th>
                      <th className="p-3 font-medium">Rol</th>
                      <th className="p-3 font-medium">MFA / Blok</th>
                      <th className="p-3 font-medium text-right">Boshqaruv</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {adminsList.map((a) => (
                      <tr key={a.id}>
                        <td className="p-3">
                          <div className="font-semibold">{a.displayName}</div>
                          <div className="text-[11px] text-slate-500">{a.email}</div>
                        </td>
                        <td className="p-3">
                          <select
                            value={a.role}
                            disabled={a.id === admin.id}
                            onChange={(e) =>
                              handleUpdateAdminRoleOrStatus(a.id, { role: e.target.value })
                            }
                            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px]"
                          >
                            <option value="user">user (Huquqni olib tashlash)</option>
                            <option value="support">support</option>
                            <option value="moderator">moderator</option>
                            <option value="admin">admin</option>
                            <option value="super_admin">super_admin</option>
                          </select>
                        </td>
                        <td className="p-3 font-mono text-[11px]">
                          <div>{a.adminMfaEnabled ? 'MFA: Faol' : 'MFA: Kutilmoqda'}</div>
                          {a.adminAccessSuspended && (
                            <div className="text-rose-500">Kirish toʻxtatilgan</div>
                          )}
                        </td>
                        <td className="p-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateAdminRoleOrStatus(a.id, { issuePasswordReset: true })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Reset token</span>
                          </button>
                          {a.id !== admin.id && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateAdminRoleOrStatus(a.id, {
                                  adminAccessSuspended: !a.adminAccessSuspended,
                                })
                              }
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer ${
                                a.adminAccessSuspended
                                  ? 'bg-emerald-500/15 text-emerald-500'
                                  : 'bg-rose-500/15 text-rose-500'
                              }`}
                            >
                              {a.adminAccessSuspended ? 'Kirishni ochish' : 'Toʻxtatish'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="text-sm font-semibold">Faol Control sessiyalari</div>
                <div className="space-y-2">
                  {adminSessionsList.map((s) => {
                    const owner = adminsList.find((x) => x.id === s.userId);
                    return (
                      <div
                        key={s.sessionId}
                        className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                      >
                        <div>
                          <div className="font-semibold">
                            {owner?.email || `Admin #${s.userId}`} • {s.deviceName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            IP: {s.ipAddress || '-'} • Soʻnggi faollik: {formatDateTime(s.lastActiveAt)}
                            {s.sessionId === sessionId ? ' (Joriy sessiya)' : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeSession(s.sessionId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/30 text-rose-500 text-[11px] hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Bekor qilish</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 6. SECURITY CENTER */}
          {section === 'security' && (
            <div className="space-y-5">
              {configAlerts.length > 0 && (
                <div className="space-y-2">
                  {configAlerts.map((a, idx) => (
                    <div
                      key={idx}
                      className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                        a.level === 'warn'
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-300'
                          : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{a.message}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="text-sm font-semibold">Faol Control sessiyalari</div>
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {securitySessions.map((s) => (
                      <div
                        key={s.sessionId}
                        className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">
                            {s.adminEmail || `Admin #${s.userId}`} ({s.adminRole})
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono truncate">
                            {s.ipAddress} • {s.deviceName} • {formatDateTime(s.lastActiveAt)}
                          </div>
                        </div>
                        {(s.userId === admin.id || admin.role === 'super_admin') && (
                          <button
                            type="button"
                            onClick={() => handleRevokeSession(s.sessionId)}
                            className="px-2.5 py-1 rounded border border-rose-500/30 text-rose-500 text-[11px] cursor-pointer shrink-0"
                          >
                            Yopish
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="text-sm font-semibold">Admin kirish tarixi va shubhali hodisalar</div>
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {loginEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className={`p-2.5 rounded-lg border text-xs ${
                          ev.isSuspicious
                            ? 'bg-rose-500/10 border-rose-500/30'
                            : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex justify-between gap-2">
                          <span className="font-mono font-semibold">{ev.eventType}</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {formatDateTime(ev.createdAt)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {ev.emailAttempt} • IP: {ev.ipAddress || '-'} • {ev.details}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold">Oʻzgarmas Audit Jurnali (Append-Only)</div>
                  <span className="text-[11px] font-mono text-slate-500">Tahrirlash/oʻchirish oʻchirilgan</span>
                </div>
                <div className="overflow-x-auto max-h-96 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-2.5 font-medium">Amal</th>
                        <th className="p-2.5 font-medium">Actor / Sessiya</th>
                        <th className="p-2.5 font-medium">Obyekt / Tafsilot</th>
                        <th className="p-2.5 font-medium">IP</th>
                        <th className="p-2.5 font-medium">Natija</th>
                        <th className="p-2.5 font-medium">Vaqt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {auditList.map((a) => (
                        <tr key={a.id}>
                          <td className="p-2.5 font-mono text-[11px]">{a.action}</td>
                          <td className="p-2.5 font-mono text-[11px]">
                            #{a.actorId || '-'} {a.sessionId ? `(${a.sessionId.slice(0, 6)})` : ''}
                          </td>
                          <td className="p-2.5 text-[11px]">
                            {a.targetType}#{a.targetId || '-'} {a.details ? `— ${a.details}` : ''}
                          </td>
                          <td className="p-2.5 font-mono text-[11px]">{a.ipAddress || '-'}</td>
                          <td className="p-2.5 font-mono text-[11px]">
                            <span className={a.result === 'denied' ? 'text-rose-500' : 'text-emerald-500'}>
                              {a.result}
                            </span>
                          </td>
                          <td className="p-2.5 font-mono text-[11px] text-slate-500">
                            {formatDateTime(a.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 7. SYSTEM MONITORING & PLATFORM SETTINGS */}
          {section === 'monitoring' && monitoring && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard label="PostgreSQL" value={`${monitoring.database.latencyMs} ms`} sub={monitoring.database.status} />
                <KpiCard label="Redis holati" value={monitoring.redis.status === 'configured' ? 'Ulangan' : 'Lokal xotira'} sub="WebSocket & Limiter" />
                <KpiCard label="Yuklangan fayllar" value={String(monitoring.storage.uploadFileCount)} sub={formatBytes(monitoring.storage.uploadDiskBytes)} />
                <KpiCard label="Node.js jarayon" value={`${monitoring.process.rssMb} MB RSS`} sub={`Heap: ${monitoring.process.heapUsedMb} MB • ${monitoring.process.nodeVersion}`} />
              </div>

              {admin.role === 'super_admin' && (
                <div className="rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="text-sm font-semibold flex items-center gap-2">
                    <Settings2 className="w-4 h-4 text-[#5B5CE6]" />
                    <span>Platforma tizim sozlamalari (Super Admin + Qayta tasdiqlash)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {sysSettings.map((st) => (
                      <div
                        key={st.key}
                        className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-mono font-semibold">{st.key}</div>
                          <div className="text-slate-500">Qiymat: {st.value}</div>
                        </div>
                        {(st.value === 'true' || st.value === 'false') && (
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleMaintenance(st.key, st.value === 'true' ? 'false' : 'true')
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#5B5CE6] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            {st.value === 'true' ? 'Oʻchirish' : 'Yoqish'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="text-sm font-semibold">Outbox hodisalar navbati</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-2 font-medium">ID</th>
                        <th className="p-2 font-medium">Turi</th>
                        <th className="p-2 font-medium">Holat</th>
                        <th className="p-2 font-medium">Urinishlar</th>
                        <th className="p-2 font-medium text-right">Amal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {monitoring.outbox.map((ev) => (
                        <tr key={ev.id}>
                          <td className="p-2 font-mono text-[11px]">#{ev.id}</td>
                          <td className="p-2 font-mono text-[11px]">{ev.eventType}</td>
                          <td className="p-2 font-mono text-[11px]">{ev.status}</td>
                          <td className="p-2 font-mono text-[11px]">{ev.attempts}</td>
                          <td className="p-2 text-right">
                            {ev.status === 'failed' && (
                              <button
                                type="button"
                                onClick={() => handleRetryOutbox(ev.id)}
                                className="px-2.5 py-1 rounded bg-[#5B5CE6] text-white text-[11px] cursor-pointer"
                              >
                                Qayta urinish
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 8. SUPPORT DESK */}
          {section === 'tickets' && (
            <div className="space-y-3">
              {ticketsList.length === 0 ? (
                <div className="p-8 rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                  Murojaatlar mavjud emas.
                </div>
              ) : (
                ticketsList.map((t) => (
                  <div
                    key={t.id}
                    className="p-4 rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex flex-wrap justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold">{t.subject}</div>
                        <div className="text-[11px] text-slate-500">
                          {t.userName} ({t.userEmail}) • {formatDateTime(t.createdAt)}
                        </div>
                      </div>
                      <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                        {t.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{t.message}</p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={replyDrafts[t.id] ?? t.adminReply ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        placeholder="Operator javobini yozing..."
                        className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdateTicket(t.id, 'answered')}
                        className="px-3 py-1.5 rounded-lg bg-[#5B5CE6] text-white text-xs font-medium cursor-pointer"
                      >
                        Javob yuborish
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateTicket(t.id, 'closed')}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                      >
                        Yopish
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </main>
      </div>

      {/* User Security Drawer / Modal (Zero Private Messages) */}
      {selectedUserSecurity && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-5 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base">
                  {selectedUserSecurity.user.displayName} — Xavfsizlik tafsilotlari
                </h3>
                <p className="text-xs text-slate-500">
                  Maxfiylik siyosati: shaxsiy xabarlar bu yerda koʻrsatilmaydi
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserSecurity(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold">Qurilmalar va sessiyalar</div>
              {selectedUserSecurity.devices.length === 0 ? (
                <div className="text-xs text-slate-500">Qurilmalar topilmadi</div>
              ) : (
                selectedUserSecurity.devices.map((d) => (
                  <div
                    key={d.id}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs flex justify-between"
                  >
                    <span>
                      {d.deviceName} ({d.platform})
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {d.ipAddress || '-'} • {d.isRevoked ? 'Bekor qilingan' : 'Faol'}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold">Shikoyatlar tarixi</div>
              {selectedUserSecurity.reports.length === 0 ? (
                <div className="text-xs text-slate-500">Shikoyatlar yoʻq</div>
              ) : (
                selectedUserSecurity.reports.map((r) => (
                  <div
                    key={r.id}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    {r.reason} — <span className="font-mono">{r.status}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Re-Authentication Modal (428 Critical Operations) */}
      {reauthPendingAction && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmReauth}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#5B5CE6]/15 text-[#5B5CE6] flex items-center justify-center">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display font-bold text-sm">Qayta tasdiqlash talab qilinadi</h3>
                <p className="text-[11px] text-slate-500">
                  Muhim maʼmuriy amal uchun parol va MFA kodini kiriting
                </p>
              </div>
            </div>

            {reauthError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
                {reauthError}
              </div>
            )}

            <input
              type="password"
              required
              value={reauthPassword}
              onChange={(e) => setReauthPassword(e.target.value)}
              placeholder="Control paroli"
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              value={reauthCode}
              onChange={(e) => setReauthCode(e.target.value.replace(/\D/g, ''))}
              placeholder="6 xonali Authenticator kodi"
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-center tracking-widest text-sm"
            />

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReauthPendingAction(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={reauthBusy}
                className="flex-1 py-2 rounded-lg bg-[#5B5CE6] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {reauthBusy ? 'Tekshirilmoqda...' : 'Tasdiqlash va davom etish'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

const KpiCard: React.FC<{ label: string; value: string; sub: string }> = ({ label, value, sub }) => (
  <div className="rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-4 space-y-1">
    <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
    <div className="text-2xl font-display font-bold font-mono-num tracking-tight">{value}</div>
    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{sub}</div>
  </div>
);
