import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Database,
  RefreshCw,
  Server,
  ShieldAlert,
  Sliders,
  Users,
} from 'lucide-react';
import type { AdminOverview } from '../types/messenger.ts';
import { apiFetch } from '../lib/api.ts';

export const AdminPanel: React.FC = () => {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [tab, setTab] = useState<'overview' | 'users' | 'reports' | 'settings' | 'audit'>(
    'overview',
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AdminOverview>('/api/admin/overview');
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Admin maʼlumotlarini yuklashda xatolik');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const updateUser = async (id: number, patch: { role?: string; isSuspended?: boolean }) => {
    await apiFetch(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    await loadOverview();
  };

  const updateReport = async (id: number, status: string) => {
    await apiFetch(`/api/admin/reports/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadOverview();
  };

  const updateSetting = async (key: string, value: string) => {
    await apiFetch('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({ key, value }),
    });
    await loadOverview();
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[#f4f6fc] dark:bg-[#0a0a1e]">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Admin va dasturchi boshqaruv markazi
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              PostgreSQL real holati, foydalanuvchilar moderatsiyasi, tizim sozlamalari va audit jurnali
            </p>
          </div>
          <button
            type="button"
            onClick={loadOverview}
            className="px-4 py-2 rounded-xl bg-white dark:bg-[#141432] border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer self-start"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-white/[0.04] w-fit">
          {(
            [
              ['overview', 'Umumiy koʻrsatkichlar'],
              ['users', 'Foydalanuvchilar'],
              ['reports', 'Shikoyatlar'],
              ['settings', 'Konfiguratsiya'],
              ['audit', 'Audit jurnali'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-500">
            {error}
          </div>
        )}

        {data && tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07]">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Jami foydalanuvchilar</span>
                  <Users className="w-4 h-4 text-indigo-500" />
                </div>
                <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                  {data.metrics.totalUsers}
                </div>
                <div className="mt-1 text-xs text-emerald-600 dark:text-emerald-400 font-mono-num">
                  {data.metrics.onlineUsers} onlayn · {data.metrics.activeWebSockets} WS ulanish
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07]">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Chatlar va xabarlar</span>
                  <Activity className="w-4 h-4 text-violet-500" />
                </div>
                <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                  {data.metrics.totalMessages}
                </div>
                <div className="mt-1 text-xs text-slate-500 font-mono-num">
                  {data.metrics.totalChats} faol suhbat · {data.metrics.outboxEvents} outbox
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07]">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>PostgreSQL kechikishi</span>
                  <Database className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                  {data.metrics.dbLatencyMs} ms
                </div>
                <div className="mt-1 text-xs text-slate-500 font-mono-num">
                  Cloud SQL · {data.metrics.memoryMb} MB RAM
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07]">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Ochiq shikoyatlar</span>
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                </div>
                <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                  {data.metrics.openReports}
                </div>
                <div className="mt-1 text-xs text-slate-500 font-mono-num">
                  Uptime: {data.metrics.uptimeSec}s
                </div>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] space-y-3">
              <div className="flex items-center gap-2 font-display font-semibold text-sm text-slate-900 dark:text-white">
                <Server className="w-4 h-4 text-indigo-500" />
                <span>Soʻnggi xavfsizlik va tizim hodisalari</span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {data.auditLogs.slice(0, 6).map((log) => (
                  <div
                    key={log.id}
                    className="py-2.5 flex items-center justify-between gap-4 text-xs"
                  >
                    <div>
                      <span className="font-mono-num font-semibold text-indigo-600 dark:text-indigo-300">
                        {log.action}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 ml-2">
                        {log.details}
                      </span>
                    </div>
                    <span className="font-mono-num text-slate-400 shrink-0">
                      {new Date(log.createdAt).toLocaleTimeString('uz-UZ')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {data && tab === 'users' && (
          <div className="rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-white/[0.07] text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3.5 px-4">Foydalanuvchi</th>
                  <th className="py-3.5 px-4">Email</th>
                  <th className="py-3.5 px-4">Rol</th>
                  <th className="py-3.5 px-4">Holat</th>
                  <th className="py-3.5 px-4 text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {data.users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                      {u.displayName}
                      <div className="text-xs text-slate-400">@{u.username}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">
                      {u.email}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        onChange={(e) => updateUser(u.id, { role: e.target.value })}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1c1c42] text-xs text-slate-900 dark:text-white"
                      >
                        <option value="user">Foydalanuvchi</option>
                        <option value="moderator">Moderator</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {u.isSuspended ? (
                        <span className="text-rose-500 font-medium">Bloklangan</span>
                      ) : u.isOnline ? (
                        <span className="text-emerald-500 font-medium">Onlayn</span>
                      ) : (
                        <span className="text-slate-400">Faol</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => updateUser(u.id, { isSuspended: !u.isSuspended })}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                          u.isSuspended
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'bg-rose-500/15 text-rose-500'
                        }`}
                      >
                        {u.isSuspended ? 'Tiklash' : 'Bloklash'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && tab === 'reports' && (
          <div className="rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] divide-y divide-slate-100 dark:divide-white/[0.06]">
            {data.reports.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Hozircha shikoyatlar mavjud emas
              </div>
            ) : (
              data.reports.map((r) => (
                <div
                  key={r.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        Shikoyat #{r.id} · Holat: {r.status}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                        {r.reason}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateReport(r.id, 'resolved')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-medium cursor-pointer"
                    >
                      Hal qilindi
                    </button>
                    <button
                      type="button"
                      onClick={() => updateReport(r.id, 'dismissed')}
                      className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-white/10 text-xs font-medium cursor-pointer"
                    >
                      Rad etish
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {data && tab === 'settings' && (
          <div className="rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] divide-y divide-slate-100 dark:divide-white/[0.06]">
            {data.settings.map((s) => {
              const isBool = s.value === 'true' || s.value === 'false';
              return (
                <div
                  key={s.key}
                  className="p-4 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3">
                    <Sliders className="w-4 h-4 text-indigo-500" />
                    <div>
                      <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-white">
                        {s.key}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {s.description}
                      </div>
                    </div>
                  </div>
                  {isBool ? (
                    <button
                      type="button"
                      onClick={() =>
                        updateSetting(s.key, s.value === 'true' ? 'false' : 'true')
                      }
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                        s.value === 'true'
                          ? 'bg-emerald-500 text-white'
                          : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {s.value === 'true' ? 'Yoqilgan' : 'Oʻchirilgan'}
                    </button>
                  ) : (
                    <input
                      type="text"
                      defaultValue={s.value}
                      onBlur={(e) => updateSetting(s.key, e.target.value)}
                      className="w-24 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1c1c42] text-xs font-mono-num text-right text-slate-900 dark:text-white"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {data && tab === 'audit' && (
          <div className="rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] divide-y divide-slate-100 dark:divide-white/[0.06]">
            {data.auditLogs.map((log) => (
              <div
                key={log.id}
                className="p-4 flex items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-mono-num font-semibold text-indigo-600 dark:text-indigo-300">
                    {log.action} · {log.targetType} #{log.targetId}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{log.details}</div>
                </div>
                <span className="font-mono-num text-slate-400 shrink-0">
                  {new Date(log.createdAt).toLocaleString('uz-UZ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
