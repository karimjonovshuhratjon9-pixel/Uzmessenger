import React from 'react';
import {
  Bookmark,
  Camera,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Moon,
  PanelLeftClose,
  Phone,
  Search,
  Settings,
  Shield,
  StickyNote,
  Sun,
  UserPlus,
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
  onOpenNewChat?: () => void;
  onOpenSavedMessages?: () => void;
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
  onOpenNewChat,
  onOpenSavedMessages,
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
      icon: <MessageSquare className="w-[18px] h-[18px] shrink-0" />,
      badge: totalUnread,
    },
    {
      id: 'contacts',
      label: t.contacts,
      icon: <Users className="w-[18px] h-[18px] shrink-0" />,
    },
    {
      id: 'calls',
      label: t.calls,
      icon: <Phone className="w-[18px] h-[18px] shrink-0" />,
    },
    {
      id: 'notes',
      label: t.notes,
      icon: <StickyNote className="w-[18px] h-[18px] shrink-0" />,
    },
    {
      id: 'privacy',
      label: t.privacy,
      icon: <Shield className="w-[18px] h-[18px] shrink-0" />,
    },
    {
      id: 'settings',
      label: t.settings,
      icon: <Settings className="w-[18px] h-[18px] shrink-0" />,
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
        {/* Top Telegram Drawer Header / Mini Rail Toggle */}
        <div className="relative z-10 flex-1 flex flex-col min-h-0">
          {isMini ? (
            <div className="p-2.5 flex flex-col items-center gap-2 border-b border-[#DCE2EF] dark:border-white/[0.06]">
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Yon menyuni ochish"
                className="w-11 h-11 rounded-xl flex items-center justify-center text-[#525D78] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A] dark:hover:text-white transition-colors cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <div className="relative overflow-hidden border-b border-[#DCE2EF] dark:border-white/[0.07]">
              <RegionalBackdrop
                region={effectiveRegion}
                theme={theme}
                variant="sidebar"
                className="absolute inset-0 w-full h-full opacity-55 dark:opacity-75"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-b from-[#ECEFF7]/40 via-[#ECEFF7]/80 to-[#ECEFF7] dark:from-[#0e0e26]/35 dark:via-[#0e0e26]/80 dark:to-[#0e0e26]"
              />
              <div className="relative z-10 p-4 space-y-3">
                <div className="flex items-center justify-between">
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
                      size="md"
                      isOnline={true}
                    />
                    <span className="absolute inset-0 rounded-full bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <Camera className="w-4 h-4 text-white" />
                    </span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onToggleTheme}
                      title={theme === 'dark' ? t.lightMode : t.darkMode}
                      className="p-2 rounded-xl bg-white/75 dark:bg-white/[0.08] border border-[#DCE2EF] dark:border-white/10 text-[#20263A] dark:text-slate-200 hover:bg-white dark:hover:bg-white/15 transition-colors cursor-pointer"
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
                        aria-label="Menyuni yopish"
                        className="p-2 rounded-xl bg-white/75 dark:bg-white/[0.08] border border-[#DCE2EF] dark:border-white/10 text-[#20263A] dark:text-slate-200 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onToggleCollapse}
                        title="Panelni yigʻish"
                        className="p-2 rounded-xl bg-white/75 dark:bg-white/[0.08] border border-[#DCE2EF] dark:border-white/10 text-[#20263A] dark:text-slate-200 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
                      >
                        <PanelLeftClose className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-end justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectNav('settings');
                      if (isMobileDrawer) onCloseMobile();
                    }}
                    className="min-w-0 text-left cursor-pointer"
                  >
                    <div className="font-display font-bold text-sm text-[#20263A] dark:text-white truncate">
                      {user.displayName}
                    </div>
                    <div className="text-xs text-[#737D94] dark:text-slate-300 truncate">
                      @{user.username || user.email.split('@')[0]}
                    </div>
                  </button>

                  {onOpenRegionSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenRegionSettings();
                        if (isMobileDrawer) onCloseMobile();
                      }}
                      title="Hududiy fonni oʻzgartirish"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/80 dark:bg-white/[0.08] border border-[#DCE2EF] dark:border-white/10 text-[10px] font-medium text-[#20263A] dark:text-slate-200 hover:border-[#5578FF]/50 transition-colors cursor-pointer shrink-0"
                    >
                      <MapPin className="w-3 h-3 text-[#5578FF] shrink-0" />
                      <span className="truncate max-w-[90px]">{regionSpec.name}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Main Telegram Navigation Items */}
          <nav className={`flex-1 overflow-y-auto ${isMini ? 'p-2 space-y-1.5' : 'p-2.5 space-y-0.5'}`}>
            {/* Saved Messages & New Chat Quick Actions in Telegram Drawer */}
            {onOpenSavedMessages && (
              <button
                type="button"
                title={isMini ? 'Saqlangan xabarlar' : undefined}
                onClick={() => {
                  onOpenSavedMessages();
                  if (isMobileDrawer) onCloseMobile();
                }}
                className={`w-full flex items-center ${
                  isMini ? 'justify-center p-2.5' : 'gap-3 px-3.5 py-2.5'
                } rounded-xl text-sm font-medium text-[#525D78] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/[0.06] hover:text-[#20263A] dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap`}
              >
                <Bookmark className="w-[18px] h-[18px] text-[#5578FF] dark:text-sky-400 shrink-0" />
                {!isMini && <span>Saqlangan xabarlar</span>}
              </button>
            )}

            {onOpenNewChat && (
              <button
                type="button"
                title={isMini ? t.newChat : undefined}
                onClick={() => {
                  onOpenNewChat();
                  if (isMobileDrawer) onCloseMobile();
                }}
                className={`w-full flex items-center ${
                  isMini ? 'justify-center p-2.5' : 'gap-3 px-3.5 py-2.5'
                } rounded-xl text-sm font-medium text-[#525D78] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/[0.06] hover:text-[#20263A] dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap`}
              >
                <UserPlus className="w-[18px] h-[18px] text-[#5578FF] dark:text-indigo-400 shrink-0" />
                {!isMini && <span>{t.newChat} / Guruh</span>}
              </button>
            )}

            <div className="my-1.5 border-t border-[#DCE2EF] dark:border-white/[0.06]" />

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
                  className={`relative w-full flex items-center ${
                    isMini ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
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
                    <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#5578FF] text-white font-mono-num text-[10px] font-bold flex items-center justify-center">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Utility Actions */}
        <div className={`${isMini ? 'p-2.5 space-y-2' : 'p-3 space-y-2'} border-t border-[#DCE2EF] dark:border-white/[0.06] relative z-10`}>
          {isMini ? (
            <>
              <button
                type="button"
                onClick={onOpenGlobalSearch}
                title={t.globalSearch}
                className="w-full p-2.5 rounded-xl flex items-center justify-center text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Search className="w-[18px] h-[18px]" />
              </button>
              <button
                type="button"
                onClick={onToggleTheme}
                title={theme === 'dark' ? t.lightMode : t.darkMode}
                className="w-full p-2.5 rounded-xl flex items-center justify-center text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                {theme === 'dark' ? (
                  <Sun className="w-[18px] h-[18px] text-amber-300" />
                ) : (
                  <Moon className="w-[18px] h-[18px] text-[#5578FF]" />
                )}
              </button>
              <button
                type="button"
                title="Profil rasmini koʻrish va almashtirish"
                onClick={() => onOpenAvatarEditor?.()}
                className="w-full flex items-center justify-center py-1 cursor-pointer"
              >
                <Avatar src={user.avatarUrl} name={user.displayName} size="sm" isOnline={true} />
              </button>
              <button
                type="button"
                title={t.signOut}
                onClick={onSignOut}
                className="w-full p-2.5 rounded-xl flex items-center justify-center text-[#737D94] dark:text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 transition-colors cursor-pointer"
              >
                <LogOut className="w-[18px] h-[18px]" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onOpenGlobalSearch}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/80 dark:bg-white/[0.04] border border-[#DCE2EF] dark:border-white/[0.07] text-xs font-medium text-[#20263A] dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-[#5578FF]" />
                  <span>{t.globalSearch}</span>
                </span>
              </button>

              <div className="flex items-center justify-between px-2 py-1 text-[11px] text-[#737D94] dark:text-slate-400">
                <span>UzMessenger Web</span>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1 text-rose-500 hover:underline font-medium cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  <span>{t.signOut}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Telegram Rail / Drawer */}
      <aside
        className={`hidden md:flex flex-col shrink-0 bg-[#ECEFF7] dark:bg-[#0e0e26] border-r border-[#DCE2EF] dark:border-white/[0.07] transition-all duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[264px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Telegram Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-[#20263A]/45 dark:bg-black/65 backdrop-blur-xs"
          />
          <aside className="relative z-10 w-[276px] max-w-[84vw] h-full bg-[#ECEFF7] dark:bg-[#0e0e26] border-r border-[#DCE2EF] dark:border-white/[0.07] shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
