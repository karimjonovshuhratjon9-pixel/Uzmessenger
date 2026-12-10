import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BarChart2,
  Bookmark,
  Check,
  CheckCheck,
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
  Search,
  Share2,
  Smile,
  SquarePen,
  Trash2,
  User as UserIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ChatFolder, ChatSummary, LangCode } from '../types/messenger.ts';
import { useT } from '../i18n/translations.ts';
import { Avatar } from './Avatar.tsx';

interface ChatListPanelProps {
  chats: ChatSummary[];
  folders: ChatFolder[];
  currentUserId: number;
  typingByChat?: Record<number, string[]>;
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
  currentUserId,
  typingByChat = {},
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

  const archivedChats = useMemo(
    () => chats.filter((c) => c.isArchived),
    [chats],
  );
  const archivedUnreadCount = useMemo(
    () => archivedChats.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [archivedChats],
  );
  const totalUnarchivedUnread = useMemo(
    () => chats.filter((c) => !c.isArchived).reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [chats],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chats.filter((c) => {
      if (filter === 'archived') {
        if (!c.isArchived) return false;
      } else {
        if (c.isArchived && !q) return false;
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
    const typingList = typingByChat[chat.id] || [];
    if (typingList.length > 0) {
      return (
        <span className="text-[#5578FF] dark:text-sky-400 font-medium truncate">
          {chat.type === 'group' ? `${typingList[0].split(' ')[0]} ${t.typing}` : t.typing}
        </span>
      );
    }

    if (chat.draftText) {
      return (
        <span className="truncate">
          <span className="text-rose-500 dark:text-rose-400 font-medium">Qoralama: </span>
          <span>{chat.draftText}</span>
        </span>
      );
    }
    if (!chat.lastMessage) {
      return <span className="text-[#737D94] dark:text-slate-500">Hozircha xabar yoʻq</span>;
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
          <ImageIcon className="w-3 h-3 text-[#5578FF] shrink-0" />
          <span>{prefix}Rasm</span>
        </span>
      );
    }
    if (kind === 'voice' || kind === 'audio') {
      return (
        <span className="inline-flex items-center gap-1 truncate">
          <Mic className="w-3 h-3 text-[#5578FF] shrink-0" />
          <span>{prefix}Ovozli xabar</span>
        </span>
      );
    }
    if (kind === 'video') {
      return (
        <span className="inline-flex items-center gap-1 truncate">
          <Film className="w-3 h-3 text-[#5578FF] shrink-0" />
          <span>{prefix}Video</span>
        </span>
      );
    }
    if (kind === 'document') {
      return (
        <span className="inline-flex items-center gap-1 truncate">
          <FileText className="w-3 h-3 text-[#5578FF] shrink-0" />
          <span className="truncate">{prefix}{chat.lastMessage.mediaName || 'Fayl'}</span>
        </span>
      );
    }
    if (kind === 'contact') {
      return (
        <span className="inline-flex items-center gap-1 truncate">
          <UserIcon className="w-3 h-3 text-[#5578FF] shrink-0" />
          <span>{prefix}Kontakt ulashildi</span>
        </span>
      );
    }
    if (kind === 'poll') {
      let question = 'Soʻrovnoma';
      try {
        const parsed = JSON.parse(chat.lastMessage.body);
        if (parsed?.question) question = parsed.question;
      } catch {}
      return (
        <span className="inline-flex items-center gap-1 truncate">
          <BarChart2 className="w-3 h-3 text-[#5578FF] shrink-0" />
          <span className="truncate">{prefix}{question}</span>
        </span>
      );
    }
    if (kind === 'sticker') {
      let stickerLabel = 'Stiker';
      try {
        const parsed = JSON.parse(chat.lastMessage.body);
        if (parsed?.emoji || parsed?.label) {
          stickerLabel = `${parsed.emoji || ''} ${parsed.label || 'Stiker'}`.trim();
        }
      } catch {}
      return (
        <span className="inline-flex items-center gap-1 truncate">
          <Smile className="w-3 h-3 text-[#5578FF] shrink-0" />
          <span className="truncate">{prefix}{stickerLabel}</span>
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
    <section
      onClick={() => menuChatId && setMenuChatId(null)}
      className="w-full md:w-[330px] lg:w-[368px] shrink-0 bg-[#F5F6FA] dark:bg-[#12122c] border-r border-[#DCE2EF] dark:border-white/[0.07] flex flex-col h-full"
    >
      {/* Telegram Top Search & Compose Bar */}
      <div className="px-3.5 pt-3 pb-0 space-y-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Menyuni ochish"
            className="md:hidden p-2 rounded-full text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          {filter === 'archived' ? (
            <div className="flex-1 flex items-center gap-2 py-1.5">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="p-1.5 rounded-full hover:bg-[#E4E9F5] dark:hover:bg-white/10 text-[#20263A] dark:text-white cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="font-display font-semibold text-sm text-[#20263A] dark:text-white">
                Arxivlangan chatlar
              </span>
            </div>
          ) : (
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#737D94] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchChats}
                className="w-full pl-9 pr-8 py-2 rounded-full text-sm bg-[#E9EDF6] dark:bg-[#1a1a38] border border-transparent focus:border-[#5578FF]/45 focus:bg-white dark:focus:bg-[#1e1e42] text-[#20263A] dark:text-white placeholder:text-[#737D94] transition-all focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-[#737D94] hover:text-[#20263A] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenDiscover}
            title="Ochiq guruh va kanallar"
            className="p-2 rounded-full text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#5578FF] dark:hover:text-indigo-300 transition-colors cursor-pointer shrink-0"
          >
            <Compass className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenNewChat}
            title={t.newChat}
            className="p-2 rounded-full neon-gradient text-white hover:brightness-105 transition-all cursor-pointer shrink-0"
          >
            <SquarePen className="w-4 h-4" />
          </button>
        </div>

        {/* Telegram Folder Tabs Row with Bottom Indicator */}
        {filter !== 'archived' && (
          <div className="flex items-center gap-1 overflow-x-auto border-b border-[#DCE2EF] dark:border-white/[0.06] no-scrollbar">
            {(
              [
                ['all', t.allChats, totalUnarchivedUnread],
                ['direct', t.directChats, 0],
                ['group', t.groups, 0],
                ['channel', t.channels, 0],
              ] as const
            ).map(([key, label, badgeCount]) => {
              const active = filter === key && activeFolderId === null;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setFilter(key);
                    setActiveFolderId(null);
                  }}
                  className={`relative px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1.5 shrink-0 ${
                    active
                      ? 'text-[#5578FF] dark:text-sky-400'
                      : 'text-[#737D94] dark:text-slate-400 hover:text-[#20263A] dark:hover:text-slate-200'
                  }`}
                >
                  <span>{label}</span>
                  {badgeCount > 0 && (
                    <span className="font-mono-num text-[10px] px-1.5 py-0.2 rounded-full bg-[#5578FF]/15 text-[#5578FF] dark:bg-sky-500/20 dark:text-sky-300">
                      {badgeCount}
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-t-full bg-[#5578FF] dark:bg-sky-400" />
                  )}
                </button>
              );
            })}

            {folders.map((f) => {
              const active = activeFolderId === f.id;
              return (
                <div key={f.id} className="relative inline-flex items-center shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('all');
                      setActiveFolderId(active ? null : f.id);
                    }}
                    className={`relative px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'text-[#5578FF] dark:text-sky-400'
                        : 'text-[#737D94] dark:text-slate-400 hover:text-[#20263A] dark:hover:text-slate-200'
                    }`}
                  >
                    <span>{f.name}</span>
                    {active && (
                      <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-t-full bg-[#5578FF] dark:bg-sky-400" />
                    )}
                  </button>
                  {active && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteFolder(f.id);
                        setActiveFolderId(null);
                      }}
                      title="Papkani oʻchirish"
                      className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => setCreatingFolder((s) => !s)}
              title="Yangi papka"
              className="px-2 py-2 text-[#737D94] dark:text-slate-400 hover:text-[#5578FF] shrink-0 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {creatingFolder && (
          <form onSubmit={handleSaveFolder} className="flex items-center gap-1.5 pb-2">
            <input
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder="Papka nomi (Ish, Oila...)"
              className="flex-1 px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-[#1a1a38] border border-[#DCE2EF] dark:border-white/10 text-[#20263A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5578FF]/30"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg neon-gradient text-white text-xs font-medium cursor-pointer"
            >
              Saqlash
            </button>
          </form>
        )}
      </div>

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto px-2 py-1.5 space-y-0.5">
        {/* Telegram Archived Chats Top Row */}
        {archivedChats.length > 0 && filter === 'all' && activeFolderId === null && !search && (
          <button
            type="button"
            onClick={() => setFilter('archived')}
            className="w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl hover:bg-[#E4E9F5] dark:hover:bg-white/[0.05] text-left transition-colors cursor-pointer"
          >
            <div className="w-11 h-11 rounded-full bg-[#737D94]/20 dark:bg-white/10 text-[#5578FF] dark:text-slate-300 flex items-center justify-center shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm text-[#20263A] dark:text-white">
                  Arxivlangan chatlar
                </span>
                {archivedUnreadCount > 0 && (
                  <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#737D94]/25 dark:bg-white/15 text-[#20263A] dark:text-slate-200">
                    {archivedUnreadCount}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#737D94] dark:text-slate-400 truncate mt-0.5">
                {archivedChats.map((c) => c.title).join(', ')}
              </p>
            </div>
          </button>
        )}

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
              Haqiqiy foydalanuvchilar bilan suhbat boshlang, guruh/kanal yarating yoki saqlangan xabarlarni oching.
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
            const isOwnLast =
              chat.lastMessage &&
              chat.lastMessage.senderId === currentUserId &&
              !chat.lastMessage.isDeleted;

            return (
              <div key={chat.id} className="relative group">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectChat(chat.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setMenuChatId(menuOpen ? null : chat.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onSelectChat(chat.id);
                  }}
                  className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-[#5578FF]/14 dark:bg-gradient-to-r dark:from-[#28255c] dark:to-[#1e1d46] ring-1 ring-[#5578FF]/35 dark:ring-indigo-500/40'
                      : 'hover:bg-[#E4E9F5] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  {chat.isSelfChat ? (
                    <div className="w-11 h-11 rounded-full neon-gradient text-white flex items-center justify-center shrink-0">
                      <Bookmark className="w-5 h-5" />
                    </div>
                  ) : (
                    <Avatar
                      src={chat.avatarUrl}
                      name={chat.title}
                      type={chat.type}
                      isOnline={chat.peer?.isOnline}
                    />
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[14px] text-[#20263A] dark:text-white truncate flex items-center gap-1.5">
                        {chat.isEncrypted && (
                          <Lock className="w-3 h-3 text-emerald-500 shrink-0" />
                        )}
                        <span className="truncate">{chat.title}</span>
                        {chat.isMuted && (
                          <VolumeX className="w-3 h-3 text-[#737D94] shrink-0" />
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-num text-[11px] text-[#737D94] dark:text-slate-400 shrink-0">
                        {isOwnLast &&
                          (chat.lastMessage?.deliveryStatus === 'read' ? (
                            <CheckCheck className="w-3.5 h-3.5 text-[#5578FF] dark:text-sky-400" />
                          ) : (
                            <Check className="w-3.5 h-3.5 text-[#737D94]" />
                          ))}
                        <span>{formatTime(chat.updatedAt)}</span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-[12.5px] text-[#737D94] dark:text-slate-400 truncate flex-1">
                        {renderPreview(chat)}
                      </p>
                      <div className="flex items-center gap-1 shrink-0">
                        {chat.unreadCount > 0 ? (
                          <span
                            className={`font-mono-num text-[11px] font-semibold min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center ${
                              chat.isMuted
                                ? 'bg-[#737D94]/30 dark:bg-white/15 text-[#20263A] dark:text-slate-200'
                                : 'neon-gradient text-white'
                            }`}
                          >
                            {chat.unreadCount}
                          </span>
                        ) : (
                          chat.isPinned && (
                            <Pin className="w-3.5 h-3.5 text-[#737D94] dark:text-slate-400 rotate-45" />
                          )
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
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-2 top-12 z-30 w-52 rounded-xl uz-glass p-1.5 space-y-1 text-xs text-[#20263A] dark:text-slate-100"
                  >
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
