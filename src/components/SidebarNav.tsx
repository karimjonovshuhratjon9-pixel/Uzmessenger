import React from 'react';
import {
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Send,
  Settings,
  Shield,
  StickyNote,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type { LangCode, NavSection, ThemeMode, UserProfile } from '../types/messenger.ts';
import { useT } from '../i18n/translations.ts';
import { Avatar } from './Avatar.tsx';

interface SidebarNavProps {
  user: UserProfile;
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  totalUnread: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSignOut: () => void;
  lang: LangCode;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  user,
  activeNav,
  onSelectNav,
  totalUnread,
  theme,
  onToggleTheme,
  onSignOut,
  lang,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const t = useT(lang);

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'chats',
      label: t.chats,
      icon: <MessageSquare className="w-4 h-4 shrink-0" />,
      badge: totalUnread,
    },
    {
      id: 'contacts',
      label: t.contacts,
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'calls',
      label: t.calls,
      icon: <Phone className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'notes',
      label: t.notes,
      icon: <StickyNote className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'privacy',
      label: t.privacy,
      icon: <Shield className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'settings',
      label: t.settings,
      icon: <Settings className="w-4 h-4 shrink-0" />,
    },
  ];

  if (user.role === 'admin' || user.role === 'moderator') {
    navItems.push({
      id: 'admin',
      label: t.admin,
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
    });
  }

  const heritageBg =
    theme === 'dark'
      ? '/src/assets/images/samarkand_twilight_sidebar_1796724149242.jpg'
      : '/src/assets/images/tashkent_skyline_light_1796724149456.jpg';

  const sidebarContent = (isMobileDrawer: boolean) => {
    const isMini = collapsed && !isMobileDrawer;

    return (
      <div className="h-full flex flex-col justify-between relative overflow-hidden">
        {/* Top Brand + Collapse/Theme Controls */}
        <div className={`${isMini ? 'p-3' : 'p-4'} space-y-4 relative z-10`}>
          <div
            className={`flex items-center ${
              isMini ? 'flex-col gap-2' : 'justify-between gap-2'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#5B5CE6] to-[#7C3AED] flex items-center justify-center shadow-md shadow-indigo-500/25 shrink-0">
                <Send className="w-4 h-4 text-white -translate-x-0.5" />
              </div>
              {!isMini && (
                <div className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                  UZ Messenger
                </div>
              )}
            </div>

            <div className={`flex items-center ${isMini ? 'flex-col gap-1.5' : 'gap-1'}`}>
              <button
                type="button"
                onClick={onToggleTheme}
                title={theme === 'dark' ? t.lightMode : t.darkMode}
                className="p-2 rounded-lg text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-300" />
                ) : (
                  <Moon className="w-4 h-4 text-indigo-600" />
                )}
              </button>

              {isMobileDrawer ? (
                <button
                  type="button"
                  onClick={onCloseMobile}
                  title="Yopish"
                  className="p-2 rounded-lg text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  title={isMini ? 'Yon panelni ochish' : 'Yon panelni yigʻish'}
                  className="p-2 rounded-lg text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  {isMini ? (
                    <PanelLeftOpen className="w-4 h-4" />
                  ) : (
                    <PanelLeftClose className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="flex flex-col gap-1">
            {navItems.map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={isMini ? item.label : undefined}
                  onClick={() => {
                    onSelectNav(item.id);
                    if (isMobileDrawer) onCloseMobile();
                  }}
                  className={`relative flex items-center ${
                    isMini ? 'justify-center px-2 py-2.5' : 'justify-between px-3.5 py-2.5'
                  } gap-3 rounded-xl text-sm font-medium transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] text-white shadow-md shadow-indigo-500/25'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    {item.icon}
                    {!isMini && <span>{item.label}</span>}
                  </span>

                  {!isMini && item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        active ? 'bg-white text-indigo-700' : 'bg-indigo-600 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}

                  {isMini && item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-indigo-400 ring-2 ring-white dark:ring-[#0e0e26]" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Heritage Artwork + User Profile Footer */}
        <div className="flex flex-col justify-end relative mt-auto">
          {!isMini && (
            <div className="relative h-32 overflow-hidden pointer-events-none select-none opacity-85 dark:opacity-75">
              <img
                src={heritageBg}
                alt="Oʻzbekiston meʼmoriy bezagi"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-white via-white/35 to-white/95 dark:from-[#0e0e26] dark:via-[#0e0e26]/30 dark:to-[#0e0e26]" />
            </div>
          )}

          <div
            className={`${
              isMini ? 'p-2.5' : 'p-4 pt-2'
            } space-y-2.5 relative z-10 bg-gradient-to-t from-white via-white/95 to-transparent dark:from-[#0e0e26] dark:via-[#0e0e26]/95`}
          >
            <button
              type="button"
              title={isMini ? user.displayName : undefined}
              onClick={() => {
                onSelectNav('settings');
                if (isMobileDrawer) onCloseMobile();
              }}
              className={`w-full flex items-center ${
                isMini ? 'justify-center p-1.5' : 'gap-3 p-2 text-left'
              } rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer`}
            >
              <Avatar
                src={user.avatarUrl}
                name={user.displayName}
                size="sm"
                isOnline={true}
              />
              {!isMini && (
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {user.displayName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    @{user.username || user.email.split('@')[0]}
                  </div>
                </div>
              )}
            </button>

            <button
              type="button"
              title={isMini ? t.signOut : undefined}
              onClick={onSignOut}
              className={`w-full flex items-center justify-center gap-2 ${
                isMini ? 'p-2.5' : 'py-2 px-3'
              } rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-rose-600 dark:hover:text-rose-300 transition-colors cursor-pointer`}
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              {!isMini && <span>{t.signOut}</span>}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Collapsible Rail */}
      <aside
        className={`hidden md:flex flex-col shrink-0 bg-white dark:bg-[#0e0e26] border-r border-slate-200 dark:border-white/[0.07] transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[240px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
          />
          <aside className="relative z-10 w-[260px] max-w-[82vw] h-full bg-white dark:bg-[#0e0e26] border-r border-slate-200 dark:border-white/[0.07] shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
