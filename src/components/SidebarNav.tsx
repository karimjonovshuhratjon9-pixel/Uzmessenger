import React from 'react';
import {
  Camera,
  LogOut,
  MapPin,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Search,
  Send,
  Settings,
  Shield,
  StickyNote,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type {
  LangCode,
  NavSection,
  ThemeMode,
  UserProfile,
  UzbekistanRegionId,
} from '../types/messenger.ts';
import { useT } from '../i18n/translations.ts';
import { getRegionSpec } from '../data/regions.ts';
import { Avatar } from './Avatar.tsx';
import { RegionalBackdrop } from './RegionalBackdrop.tsx';

interface SidebarNavProps {
  user: UserProfile;
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  totalUnread: number;
  theme: ThemeMode;
  region?: UzbekistanRegionId;
  onToggleTheme: () => void;
  onOpenGlobalSearch: () => void;
  onOpenAvatarEditor?: () => void;
  onOpenRegionSettings?: () => void;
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
  region,
  onToggleTheme,
  onOpenGlobalSearch,
  onOpenAvatarEditor,
  onOpenRegionSettings,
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

  const effectiveRegion: UzbekistanRegionId =
    region && region !== 'standard'
      ? region
      : theme === 'dark'
        ? 'samarqand'
        : 'toshkent_shahar';
  const regionSpec = getRegionSpec(effectiveRegion);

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
              <div className="w-9 h-9 rounded-xl neon-gradient flex items-center justify-center shrink-0">
                <Send className="w-4 h-4 text-white -translate-x-0.5" />
              </div>
              {!isMini && (
                <div className="font-display font-bold text-base tracking-tight text-[#20263A] dark:text-white whitespace-nowrap truncate">
                  UZ Messenger
                </div>
              )}
            </div>

            <div className={`flex items-center ${isMini ? 'flex-col gap-1.5' : 'gap-1'}`}>
              <button
                type="button"
                onClick={onOpenGlobalSearch}
                title={t.globalSearch}
                className="p-2 rounded-lg text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A] dark:hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <Search className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
                title={theme === 'dark' ? t.lightMode : t.darkMode}
                className="p-2 rounded-lg text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A] dark:hover:text-white transition-colors cursor-pointer shrink-0"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-300" />
                ) : (
                  <Moon className="w-4 h-4 text-[#5578FF]" />
                )}
              </button>

              {isMobileDrawer ? (
                <button
                  type="button"
                  onClick={onCloseMobile}
                  title="Yopish"
                  className="p-2 rounded-lg text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  title={isMini ? 'Yon panelni ochish' : 'Yon panelni yigʻish'}
                  className="p-2 rounded-lg text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A] dark:hover:text-white transition-colors cursor-pointer shrink-0"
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
                      ? 'neon-gradient text-white'
                      : 'text-[#525D78] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/[0.06] hover:text-[#20263A] dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    {item.icon}
                    {!isMini && <span>{item.label}</span>}
                  </span>

                  {!isMini && item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        active ? 'bg-white text-[#5578FF]' : 'bg-[#5578FF] text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}

                  {isMini && item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#5578FF] ring-2 ring-[#ECEFF7] dark:ring-[#0e0e26]" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Heritage Artwork + User Profile Footer */}
        <div className="flex flex-col justify-end relative mt-auto">
          {!isMini && (
            <div className="relative h-32 overflow-hidden group">
              <RegionalBackdrop
                region={effectiveRegion}
                theme={theme}
                variant="sidebar"
                className="w-full h-full"
              />
              {onOpenRegionSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenRegionSettings();
                    if (isMobileDrawer) onCloseMobile();
                  }}
                  title="Hududiy fonni oʻzgartirish"
                  className="absolute bottom-2 left-3 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#131331]/80 backdrop-blur-md border border-[#DCE2EF] dark:border-white/10 text-[10px] font-semibold text-[#20263A] dark:text-slate-200 hover:border-[#5578FF]/50 transition-colors cursor-pointer"
                >
                  <MapPin className="w-3 h-3 text-[#5578FF] dark:text-indigo-400 shrink-0" />
                  <span className="truncate max-w-[165px]">{regionSpec.name}</span>
                </button>
              )}
            </div>
          )}

          <div
            className={`${
              isMini ? 'p-2.5' : 'p-4 pt-2'
            } space-y-2.5 relative z-10 bg-gradient-to-t from-[#ECEFF7] via-[#ECEFF7]/95 to-transparent dark:from-[#0e0e26] dark:via-[#0e0e26]/95`}
          >
            <div
              className={`w-full flex items-center ${
                isMini ? 'justify-center p-1.5' : 'gap-3 p-2'
              } rounded-xl hover:bg-[#E4E9F5] dark:hover:bg-white/[0.06] transition-colors`}
            >
              <button
                type="button"
                title="Profil rasmini koʻrish va almashtirish"
                onClick={() => {
                  onOpenAvatarEditor?.();
                  if (isMobileDrawer) onCloseMobile();
                }}
                className="relative group shrink-0 cursor-pointer rounded-full"
              >
                <Avatar
                  src={user.avatarUrl}
                  name={user.displayName}
                  size="sm"
                  isOnline={true}
                />
                <span className="absolute inset-0 rounded-full bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                  <Camera className="w-3.5 h-3.5 text-white" />
                </span>
              </button>
              {!isMini && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectNav('settings');
                    if (isMobileDrawer) onCloseMobile();
                  }}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="text-sm font-semibold text-[#20263A] dark:text-white truncate">
                    {user.displayName}
                  </div>
                  <div className="text-xs text-[#737D94] dark:text-slate-400 truncate">
                    @{user.username || user.email.split('@')[0]}
                  </div>
                </button>
              )}
            </div>

            <button
              type="button"
              title={isMini ? t.signOut : undefined}
              onClick={onSignOut}
              className={`w-full flex items-center justify-center gap-2 ${
                isMini ? 'p-2.5' : 'py-2 px-3'
              } rounded-xl bg-white/75 dark:bg-transparent border border-[#DCE2EF] dark:border-white/10 text-xs font-medium text-[#20263A] dark:text-slate-300 hover:bg-white dark:hover:bg-white/[0.06] hover:text-rose-600 dark:hover:text-rose-300 transition-colors cursor-pointer`}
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
        className={`hidden md:flex flex-col shrink-0 bg-[#ECEFF7] dark:bg-[#0e0e26] border-r border-[#DCE2EF] dark:border-white/[0.07] transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[244px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-[#20263A]/40 dark:bg-black/60 backdrop-blur-xs"
          />
          <aside className="relative z-10 w-[264px] max-w-[82vw] h-full bg-[#ECEFF7] dark:bg-[#0e0e26] border-r border-[#DCE2EF] dark:border-white/[0.07] shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
