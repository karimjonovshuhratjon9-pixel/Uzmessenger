import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Compass,
  Menu,
  Pin,
  Plus,
  Search,
  Share2,
  VolumeX,
} from 'lucide-react';
import type { ChatSummary, LangCode } from '../types/messenger.ts';
import { useT } from '../i18n/translations.ts';
import { Avatar } from './Avatar.tsx';

interface ChatListPanelProps {
  chats: ChatSummary[];
  selectedChatId: number | null;
  onSelectChat: (chatId: number) => void;
  onOpenNewChat: () => void;
  onOpenDiscover: () => void;
  onOpenSavedMessages: () => void;
  onOpenMobileMenu: () => void;
  lang: LangCode;
  loading: boolean;
}

export const ChatListPanel: React.FC<ChatListPanelProps> = ({
  chats,
  selectedChatId,
  onSelectChat,
  onOpenNewChat,
  onOpenDiscover,
  onOpenSavedMessages,
  onOpenMobileMenu,
  lang,
  loading,
}) => {
  const t = useT(lang);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'direct' | 'group' | 'channel'>('all');
  const [copiedLink, setCopiedLink] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chats.filter((c) => {
      if (filter !== 'all' && c.type !== filter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        (c.lastMessage?.body || '').toLowerCase().includes(q)
      );
    });
  }, [chats, filter, search]);

  const formatTime = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    if (isToday) {
      return d.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString('uz-UZ', { day: '2-digit', month: 'short' });
  };

  const renderPreview = (chat: ChatSummary) => {
    if (chat.draftText) {
      return (
        <span className="text-rose-500 dark:text-rose-400 truncate">
          Qoralama: {chat.draftText}
        </span>
      );
    }
    if (!chat.lastMessage) {
      return <span className="text-slate-400">Hozircha xabar yoʻq</span>;
    }
    if (chat.lastMessage.isDeleted) {
      return <span className="italic opacity-70">Xabar oʻchirildi</span>;
    }
    const prefix =
      chat.type === 'group' && chat.lastMessage.senderName
        ? `${chat.lastMessage.senderName.split(' ')[0]}: `
        : '';
    if (chat.lastMessage.kind === 'image') return `${prefix}📷 Rasm`;
    if (chat.lastMessage.kind === 'voice') return `${prefix}🎙️ Ovozli xabar`;
    if (chat.lastMessage.kind === 'video') return `${prefix}🎬 Video`;
    if (chat.lastMessage.kind === 'document')
      return `${prefix}📎 ${chat.lastMessage.mediaName || 'Fayl'}`;
    return `${prefix}${chat.lastMessage.body}`;
  };

  const handleCopyInvite = () => {
    navigator.clipboard?.writeText(window.location.origin);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <section className="w-full md:w-[320px] lg:w-[350px] shrink-0 bg-slate-50/80 dark:bg-[#12122c] border-r border-slate-200 dark:border-white/[0.07] flex flex-col h-full">
      {/* Search & Actions */}
      <div className="p-4 pb-3 space-y-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Menyuni ochish"
            className="md:hidden p-2.5 rounded-xl bg-white dark:bg-[#1a1a38] border border-slate-200 dark:border-white/[0.07] text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>

          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchChats}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl text-sm bg-white dark:bg-[#1a1a38] border border-slate-200 dark:border-white/[0.07] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            />
          </div>
          <button
            type="button"
            onClick={onOpenNewChat}
            title={t.newChat}
            className="p-2.5 rounded-xl bg-gradient-to-br from-[#5B5CE6] to-[#7C3AED] text-white shadow-md shadow-indigo-500/25 hover:opacity-95 transition-opacity cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenDiscover}
            title="Ochiq guruh va kanallar"
            className="p-2.5 rounded-xl bg-white dark:bg-[#1a1a38] border border-slate-200 dark:border-white/[0.07] text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors cursor-pointer shrink-0"
          >
            <Compass className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/[0.04]">
          {(
            [
              ['all', t.allChats],
              ['direct', t.directChats],
              ['group', t.groups],
              ['channel', t.channels],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                filter === key
                  ? 'bg-white dark:bg-[#232250] text-indigo-600 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-1">
        {loading ? (
          <div className="space-y-2 p-2">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-16 rounded-xl bg-slate-200/70 dark:bg-white/[0.04] animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-5 mt-4 mx-1 rounded-2xl bg-white dark:bg-[#171737] border border-slate-200/80 dark:border-white/[0.07] text-center space-y-3">
            <p className="text-sm font-medium text-slate-800 dark:text-white">
              {chats.length === 0 ? 'Hozircha faol suhbatlar yoʻq' : 'Suhbatlar topilmadi'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Haqiqiy foydalanuvchilar bilan suhbat boshlang, guruh/kanal yarating yoki oʻzingiz uchun saqlangan xabarlar boʻlimini oching.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={onOpenNewChat}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] text-white text-xs font-medium cursor-pointer"
              >
                {t.newChat} / Guruh / Kanal
              </button>
              <button
                type="button"
                onClick={onOpenSavedMessages}
                className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5 text-indigo-500" />
                <span>Saqlangan xabarlar</span>
              </button>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="w-full py-2 px-3 rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedLink ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
                <span>{copiedLink ? 'Havola nusxalandi' : 'Doʻstlarni taklif qilish'}</span>
              </button>
            </div>
          </div>
        ) : (
          filtered.map((chat) => {
            const active = chat.id === selectedChatId;
            return (
              <button
                key={chat.id}
                type="button"
                onClick={() => onSelectChat(chat.id)}
                className={`w-full flex items-center gap-3 p-3 rounded-xl text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-indigo-50 dark:bg-gradient-to-r dark:from-[#262357] dark:to-[#1e1d46] ring-1 ring-indigo-300/60 dark:ring-indigo-500/35'
                    : 'hover:bg-slate-200/55 dark:hover:bg-white/[0.04]'
                }`}
              >
                <Avatar
                  src={chat.avatarUrl}
                  name={chat.title}
                  type={chat.type}
                  isOnline={chat.peer?.isOnline}
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                      {chat.isPinned && (
                        <Pin className="w-3 h-3 text-indigo-500 shrink-0" />
                      )}
                      <span className="truncate">{chat.title}</span>
                      {chat.isMuted && (
                        <VolumeX className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                    </span>
                    <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                      {formatTime(chat.updatedAt)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-1">
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {renderPreview(chat)}
                    </p>
                    {chat.unreadCount > 0 && (
                      <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] text-white shrink-0">
                        {chat.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
};
