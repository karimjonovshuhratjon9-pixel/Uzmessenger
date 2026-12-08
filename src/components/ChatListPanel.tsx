import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Bookmark,
  Check,
  Compass,
  FileText,
  Film,
  FolderPlus,
  Image as ImageIcon,
  Lock,
  Menu,
  Mic,
  MoreHorizontal,
  Pin,
  Plus,
  Search,
  Share2,
  Trash2,
  User as UserIcon,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ChatFolder, ChatSummary, LangCode } from '../types/messenger.ts';
import { useT } from '../i18n/translations.ts';
import { Avatar } from './Avatar.tsx';

interface ChatListPanelProps {
  chats: ChatSummary[];
  folders: ChatFolder[];
  selectedChatId: number | null;
  onSelectChat: (chatId: number) => void;
  onOpenNewChat: () => void;
  onOpenDiscover: () => void;
  onOpenSavedMessages: () => void;
  onOpenMobileMenu: () => void;
  onCreateFolder: (name: string) => Promise<void>;
  onDeleteFolder: (id: number) => Promise<void>;
  onUpdateChatMember: (
    chatId: number,
    patch: {
      isPinned?: boolean;
      isMuted?: boolean;
      isArchived?: boolean;
      folderId?: number | null;
      markRead?: boolean;
    },
  ) => Promise<void>;
  lang: LangCode;
  loading: boolean;
}

export const ChatListPanel: React.FC<ChatListPanelProps> = ({
  chats,
  folders,
  selectedChatId,
  onSelectChat,
  onOpenNewChat,
  onOpenDiscover,
  onOpenSavedMessages,
  onOpenMobileMenu,
  onCreateFolder,
  onDeleteFolder,
  onUpdateChatMember,
  lang,
  loading,
}) => {
  const t = useT(lang);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'direct' | 'group' | 'channel' | 'archived'>('all');
  const [activeFolderId, setActiveFolderId] = useState<number | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [menuChatId, setMenuChatId] = useState<number | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const archivedCount = useMemo(
    () => chats.filter((c) => c.isArchived).length,
    [chats],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chats.filter((c) => {
      if (filter === 'archived') {
        if (!c.isArchived) return false;
      } else {
        if (c.isArchived) return false;
        if (activeFolderId !== null && c.folderId !== activeFolderId) return false;
        if (filter !== 'all' && c.type !== filter) return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        (c.lastMessage?.body || '').toLowerCase().includes(q)
      );
    });
  }, [chats, filter, activeFolderId, search]);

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
    if (chat.lastMessage.isEncryptedPayload) {
      return (
        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
          <Lock className="w-3 h-3 shrink-0" />
          <span>Shifrlangan xabar</span>
        </span>
      );
    }
    const prefix =
      chat.type === 'group' && chat.lastMessage.senderName
        ? `${chat.lastMessage.senderName.split(' ')[0]}: `
        : '';

    const kind = chat.lastMessage.kind;
    if (kind === 'image') {
      return (
        <span className="inline-flex items-center gap-1 truncate">
          <ImageIcon className="w-3 h-3 text-indigo-400 shrink-0" />
          <span>{prefix}Rasm</span>
        </span>
      );
    }
    if (kind === 'voice' || kind === 'audio') {
      return (
        <span className="inline-flex items-center gap-1 truncate">
          <Mic className="w-3 h-3 text-indigo-400 shrink-0" />
          <span>{prefix}Ovozli xabar</span>
        </span>
      );
    }
    if (kind === 'video') {
      return (
        <span className="inline-flex items-center gap-1 truncate">
          <Film className="w-3 h-3 text-indigo-400 shrink-0" />
          <span>{prefix}Video</span>
        </span>
      );
    }
    if (kind === 'document') {
      return (
        <span className="inline-flex items-center gap-1 truncate">
          <FileText className="w-3 h-3 text-indigo-400 shrink-0" />
          <span className="truncate">{prefix}{chat.lastMessage.mediaName || 'Fayl'}</span>
        </span>
      );
    }
    if (kind === 'contact') {
      return (
        <span className="inline-flex items-center gap-1 truncate">
          <UserIcon className="w-3 h-3 text-indigo-400 shrink-0" />
          <span>{prefix}Kontakt ulashildi</span>
        </span>
      );
    }
    return <span className="truncate">{prefix}{chat.lastMessage.body}</span>;
  };

  const handleCopyInvite = () => {
    navigator.clipboard?.writeText(window.location.origin);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderName.trim()) return;
    await onCreateFolder(folderName.trim());
    setFolderName('');
    setCreatingFolder(false);
  };

  return (
    <section className="w-full md:w-[320px] lg:w-[355px] shrink-0 bg-[#F5F6FA] dark:bg-[#12122c] border-r border-[#DCE2EF] dark:border-white/[0.07] flex flex-col h-full">
      {/* Search & Actions */}
      <div className="p-4 pb-2.5 space-y-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Menyuni ochish"
            className="md:hidden p-2.5 rounded-xl bg-white dark:bg-[#1a1a38] border border-[#DCE2EF] dark:border-white/[0.07] text-[#20263A] dark:text-slate-300 shrink-0 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>

          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#737D94] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchChats}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl text-sm bg-white dark:bg-[#1a1a38] border border-[#DCE2EF] dark:border-white/[0.07] text-[#20263A] dark:text-white placeholder:text-[#737D94] shadow-[0_2px_8px_-4px_rgba(32,38,58,0.08)] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/40"
            />
          </div>
          <button
            type="button"
            onClick={onOpenNewChat}
            title={t.newChat}
            className="p-2.5 rounded-xl neon-gradient text-white hover:brightness-105 transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenDiscover}
            title="Ochiq guruh va kanallar"
            className="p-2.5 rounded-xl bg-white dark:bg-[#1a1a38] border border-[#DCE2EF] dark:border-white/[0.07] text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#5578FF] dark:hover:text-indigo-300 transition-colors cursor-pointer shrink-0"
          >
            <Compass className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.04] border border-[#DCE2EF]/75 dark:border-transparent">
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
              onClick={() => {
                setFilter(key);
                setActiveFolderId(null);
              }}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                filter === key && activeFolderId === null
                  ? 'bg-white dark:bg-[#232250] text-[#5578FF] dark:text-white shadow-xs'
                  : 'text-[#737D94] dark:text-slate-400 hover:text-[#20263A] dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Custom Folders + Archived Row */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {folders.map((f) => (
            <div key={f.id} className="inline-flex items-center shrink-0">
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  setActiveFolderId(activeFolderId === f.id ? null : f.id);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  activeFolderId === f.id
                    ? 'neon-gradient text-white'
                    : 'bg-[#E9EDF6] dark:bg-white/[0.05] text-[#20263A] dark:text-slate-300 hover:bg-[#E4E9F5]'
                }`}
              >
                {f.name}
              </button>
              {activeFolderId === f.id && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteFolder(f.id);
                    setActiveFolderId(null);
                  }}
                  title="Papkani oʻchirish"
                  className="ml-0.5 p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}

          {archivedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveFolderId(null);
                setFilter(filter === 'archived' ? 'all' : 'archived');
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 cursor-pointer ${
                filter === 'archived'
                  ? 'neon-gradient text-white'
                  : 'bg-[#E9EDF6] dark:bg-white/[0.05] text-[#20263A] dark:text-slate-300 hover:bg-[#E4E9F5]'
              }`}
            >
              <Archive className="w-3 h-3" />
              <span>
                {t.archived} ({archivedCount})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCreatingFolder((s) => !s)}
            title="Yangi papka"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-[#737D94] dark:text-slate-400 hover:bg-[#E4E9F5] dark:hover:bg-white/[0.06] hover:text-[#20263A] shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-3 h-3" />
            <span>Papka</span>
          </button>
        </div>

        {creatingFolder && (
          <form onSubmit={handleSaveFolder} className="flex items-center gap-1.5">
            <input
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder="Papka nomi (Ish, Oila...)"
              className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#1a1a38] border border-[#DCE2EF] dark:border-white/10 text-[#20263A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5578FF]/30"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-lg neon-gradient text-white text-xs font-medium cursor-pointer"
            >
              Saqlash
            </button>
          </form>
        )}
      </div>

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-1">
        {loading ? (
          <div className="space-y-2 p-2">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-16 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.04] animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-5 mt-4 mx-1 rounded-2xl uz-card text-center space-y-3">
            <p className="text-sm font-semibold text-[#20263A] dark:text-white">
              {chats.length === 0 ? 'Hozircha faol suhbatlar yoʻq' : 'Suhbatlar topilmadi'}
            </p>
            <p className="text-xs text-[#737D94] dark:text-slate-400 leading-relaxed">
              Haqiqiy foydalanuvchilar bilan suhbat boshlang, guruh/kanal yarating yoki oʻzingiz uchun saqlangan xabarlar boʻlimini oching.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={onOpenNewChat}
                className="w-full py-2.5 px-3 rounded-xl neon-gradient text-white text-xs font-medium cursor-pointer"
              >
                {t.newChat} / Guruh / Kanal
              </button>
              <button
                type="button"
                onClick={onOpenSavedMessages}
                className="w-full py-2 px-3 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.06] text-[#20263A] dark:text-slate-200 hover:bg-[#E4E9F5] text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5 text-[#5578FF]" />
                <span>Saqlangan xabarlar</span>
              </button>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="w-full py-2 px-3 rounded-xl border border-[#DCE2EF] dark:border-white/10 text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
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
            const menuOpen = menuChatId === chat.id;
            return (
              <div key={chat.id} className="relative group">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectChat(chat.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onSelectChat(chat.id);
                  }}
                  className={`w-full flex items-center gap-3 p-3 rounded-xl text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-gradient-to-r dark:from-[#262357] dark:to-[#1e1d46] ring-1 ring-[#5578FF]/40 dark:ring-indigo-500/35 shadow-[0_8px_20px_-10px_rgba(85,120,255,0.28)]'
                      : 'hover:bg-[#E4E9F5] dark:hover:bg-white/[0.04]'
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
                      <span className="font-semibold text-sm text-[#20263A] dark:text-white truncate flex items-center gap-1.5">
                        {chat.isEncrypted && (
                          <Lock className="w-3 h-3 text-emerald-500 shrink-0" />
                        )}
                        {chat.isPinned && (
                          <Pin className="w-3 h-3 text-[#5578FF] shrink-0" />
                        )}
                        <span className="truncate">{chat.title}</span>
                        {chat.isMuted && (
                          <VolumeX className="w-3 h-3 text-[#737D94] shrink-0" />
                        )}
                      </span>
                      <span className="font-mono-num text-[11px] text-[#737D94] dark:text-slate-400 shrink-0">
                        {formatTime(chat.updatedAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-1">
                      <p className="text-xs text-[#737D94] dark:text-slate-400 truncate flex-1">
                        {renderPreview(chat)}
                      </p>
                      <div className="flex items-center gap-1 shrink-0">
                        {chat.unreadCount > 0 && (
                          <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-full neon-gradient text-white">
                            {chat.unreadCount}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMenuChatId(menuOpen ? null : chat.id);
                          }}
                          className="p-1 rounded-md opacity-0 group-hover:opacity-100 text-[#737D94] hover:text-[#20263A] dark:hover:text-white hover:bg-[#DCE2EF]/70 dark:hover:bg-white/10 transition-all cursor-pointer"
                          title="Chat amallari"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {menuOpen && (
                  <div className="absolute right-2 top-12 z-30 w-52 rounded-xl uz-glass p-1.5 space-y-1 text-xs text-[#20263A] dark:text-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateChatMember(chat.id, { isPinned: !chat.isPinned });
                        setMenuChatId(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <Pin className="w-3.5 h-3.5 text-[#5578FF]" />
                      <span>{chat.isPinned ? 'Boʻshatish' : 'Yuqoriga mahkamlash'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateChatMember(chat.id, { isMuted: !chat.isMuted });
                        setMenuChatId(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {chat.isMuted ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                      <span>{chat.isMuted ? 'Ovozni yoqish' : 'Ovozsiz qilish'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateChatMember(chat.id, { isArchived: !chat.isArchived });
                        setMenuChatId(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {chat.isArchived ? (
                        <ArchiveRestore className="w-3.5 h-3.5" />
                      ) : (
                        <Archive className="w-3.5 h-3.5" />
                      )}
                      <span>{chat.isArchived ? 'Arxivdan chiqarish' : 'Arxivlash'}</span>
                    </button>
                    {chat.unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateChatMember(chat.id, { markRead: true });
                          setMenuChatId(null);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Oʻqilgan deb belgilash</span>
                      </button>
                    )}
                    {folders.length > 0 && (
                      <div className="pt-1 border-t border-[#DCE2EF] dark:border-white/10">
                        <div className="px-2 py-1 text-[10px] text-[#737D94]">Papkaga biriktirish:</div>
                        {folders.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              onUpdateChatMember(chat.id, {
                                folderId: chat.folderId === f.id ? null : f.id,
                              });
                              setMenuChatId(null);
                            }}
                            className="w-full flex items-center justify-between px-2.5 py-1 rounded-lg hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                          >
                            <span>{f.name}</span>
                            {chat.folderId === f.id && <Check className="w-3 h-3 text-[#5578FF]" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
