import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Ban,
  BarChart2,
  Bookmark,
  Check,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Link as LinkIcon,
  Lock,
  LogOut,
  MessageCircle,
  MessageSquare,
  Mic,
  Pin,
  Plus,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ChannelCommentItem,
  ChatSummary,
  MessageItem,
  UserProfile,
} from '../types/messenger.ts';
import { apiFetch } from '../lib/api.ts';
import {
  computeSharedSafetyNumber,
  getOrCreateLocalKeyBundle,
} from '../lib/e2ee.ts';
import { Avatar } from './Avatar.tsx';

const MODAL_BACKDROP =
  'fixed inset-0 z-50 bg-[#20263A]/45 dark:bg-black/65 backdrop-blur-sm flex items-center justify-center p-4';
const INPUT_CLASS =
  'w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35';

/* 1. New Chat / Encrypted Chat / Group / Channel Modal */
export const NewChatModal: React.FC<{
  onClose: () => void;
  onChatCreated: (chatId: number) => void;
}> = ({ onClose, onChatCreated }) => {
  const [mode, setMode] = useState<'direct' | 'secret' | 'group' | 'channel'>('direct');
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiFetch<{ users: any[] }>(`/api/users/search?q=${encodeURIComponent(query)}`).then(
      (res) => setUsers(res.users),
    );
  }, [query]);

  const toggleUser = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleCreateDirect = async (peerId: number, encrypted: boolean) => {
    setSubmitting(true);
    try {
      const res = await apiFetch<{ chatId: number }>('/api/chats', {
        method: 'POST',
        body: JSON.stringify({
          type: 'direct',
          peerUserId: peerId,
          isEncrypted: encrypted,
        }),
      });
      onChatCreated(res.chatId);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateGroupOrChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const res = await apiFetch<{ chatId: number }>('/api/chats', {
        method: 'POST',
        body: JSON.stringify({
          type: mode,
          title,
          description,
          isPublic,
          memberIds: selectedIds,
        }),
      });
      onChatCreated(res.chatId);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={MODAL_BACKDROP}>
      <div className="w-full max-w-lg rounded-2xl uz-glass overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DCE2EF] dark:border-white/[0.08] bg-[#F5F6FA]/70 dark:bg-transparent flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-[#20263A] dark:text-white">
            Yangi suhbat yaratish
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#737D94] hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A] dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-transparent">
            {(
              [
                ['direct', 'Shaxsiy'],
                ['secret', 'E2EE Shifrlangan'],
                ['group', 'Guruh'],
                ['channel', 'Kanal'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMode(k)}
                className={`flex-1 py-2 px-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap transition-all ${
                  mode === k
                    ? 'neon-gradient text-white'
                    : 'text-[#737D94] dark:text-slate-300 hover:text-[#20263A]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === 'secret' && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                Web Crypto ECDH P-256 + AES-GCM-256 bilan mijoz qurilmasida shifrlanadigan suhbat (server matnni oʻqiy olmaydi).
              </span>
            </div>
          )}

          {(mode === 'group' || mode === 'channel') && (
            <form onSubmit={handleCreateGroupOrChannel} className="space-y-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={mode === 'channel' ? 'Kanal nomi...' : 'Guruh nomi...'}
                className={INPUT_CLASS}
              />
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tavsif (ixtiyoriy)..."
                className={INPUT_CLASS}
              />
              <label className="flex items-center justify-between text-xs text-[#20263A] dark:text-slate-300 p-2.5 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.04] border border-[#DCE2EF] dark:border-transparent">
                <span className="flex items-center gap-2">
                  {isPublic ? <Globe className="w-4 h-4 text-[#5578FF]" /> : <Lock className="w-4 h-4 text-[#5578FF]" />}
                  {isPublic ? 'Ochiq (barchaga koʻrinadi)' : 'Yopiq (faqat taklif havolasi)'}
                </span>
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                />
              </label>
              <button
                type="submit"
                disabled={submitting || !title.trim()}
                className="w-full py-2.5 rounded-xl neon-gradient text-white text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                {mode === 'channel' ? 'Kanalni yaratish' : 'Guruhni yaratish'}
              </button>
            </form>
          )}

          <div className="space-y-2">
            {mode === 'direct' && (
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  setSubmitting(true);
                  try {
                    const res = await apiFetch<{ chatId: number }>('/api/chats', {
                      method: 'POST',
                      body: JSON.stringify({ type: 'self' }),
                    });
                    onChatCreated(res.chatId);
                    onClose();
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="w-full py-2.5 px-3.5 rounded-xl bg-[#ECEFF7] dark:bg-indigo-500/15 border border-[#DCE2EF] dark:border-indigo-500/20 text-[#5578FF] dark:text-indigo-300 text-xs font-semibold text-left hover:bg-[#E4E9F5] dark:hover:bg-indigo-500/25 transition-colors cursor-pointer"
              >
                + Saqlangan xabarlar (oʻzimga yozish)
              </button>
            )}

            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Roʻyxatdan oʻtgan foydalanuvchini qidirish (ism, @username, email)..."
              className={INPUT_CLASS}
            />
            <div className="max-h-56 overflow-y-auto space-y-1.5">
              {users.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#F5F6FA] dark:bg-white/[0.03] border border-[#DCE2EF] dark:border-transparent text-center text-xs text-[#737D94] dark:text-slate-400">
                  Hozircha boshqa roʻyxatdan oʻtgan foydalanuvchilar topilmadi.
                </div>
              ) : (
                users.map((u) => {
                  const selected = selectedIds.includes(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        mode === 'direct' || mode === 'secret'
                          ? handleCreateDirect(u.id, mode === 'secret')
                          : toggleUser(u.id)
                      }
                      className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#5578FF]/15 ring-1 ring-[#5578FF]'
                          : 'hover:bg-[#E4E9F5] dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <Avatar src={u.avatarUrl} name={u.displayName} size="sm" isOnline={u.isOnline} />
                        <div>
                          <div className="text-sm font-medium text-[#20263A] dark:text-white">
                            {u.displayName}
                          </div>
                          <div className="text-xs text-[#737D94]">@{u.username}</div>
                        </div>
                      </div>
                      {(mode === 'group' || mode === 'channel') && selected && (
                        <span className="text-xs font-medium text-[#5578FF]">Tanlandi</span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* 2. Discover Public Groups & Channels Modal */
export const DiscoverModal: React.FC<{
  onClose: () => void;
  onJoined: (chatId: number) => void;
}> = ({ onClose, onJoined }) => {
  const [items, setItems] = useState<any[]>([]);
  const [slugInput, setSlugInput] = useState('');

  useEffect(() => {
    apiFetch<{ chats: any[] }>('/api/chats/discover').then((r) => setItems(r.chats));
  }, []);

  const joinBySlug = async (slug: string) => {
    const res = await apiFetch<{ chatId: number }>(`/api/chats/join/${encodeURIComponent(slug)}`, {
      method: 'POST',
    });
    onJoined(res.chatId);
    onClose();
  };

  return (
    <div className={MODAL_BACKDROP}>
      <div className="w-full max-w-lg rounded-2xl uz-glass overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DCE2EF] dark:border-white/[0.08] bg-[#F5F6FA]/70 dark:bg-transparent flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-[#20263A] dark:text-white">
            Ochiq guruhlar va kanallar
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#737D94] hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={slugInput}
              onChange={(e) => setSlugInput(e.target.value)}
              placeholder="Taklif kodi (masalan: it-club-1)..."
              className="flex-1 px-3.5 py-2 rounded-xl bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
            />
            <button
              type="button"
              onClick={() => slugInput.trim() && joinBySlug(slugInput.trim())}
              className="px-4 py-2 rounded-xl neon-gradient text-white text-xs font-medium cursor-pointer"
            >
              Qoʻshilish
            </button>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto">
            {items.length === 0 ? (
              <p className="text-xs text-[#737D94] text-center py-6">
                Hozircha ochiq guruh yoki kanallar yaratilmagan.
              </p>
            ) : (
              items.map((c) => (
                <div
                  key={c.id}
                  className="p-3.5 rounded-xl bg-[#F5F6FA] dark:bg-white/[0.04] border border-[#DCE2EF] dark:border-transparent flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#20263A] dark:text-white truncate">
                      {c.title}
                    </div>
                    <div className="text-xs text-[#737D94] truncate">{c.description}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => c.inviteSlug && joinBySlug(c.inviteSlug)}
                    className="px-3 py-1.5 rounded-lg neon-gradient text-white text-xs font-medium shrink-0 cursor-pointer"
                  >
                    Kirish
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* 3. Forward Message(s) Modal */
export const ForwardModal: React.FC<{
  chats: ChatSummary[];
  messagesToForward: MessageItem[];
  onClose: () => void;
  onForward: (targetChatId: number) => void;
}> = ({ chats, messagesToForward, onClose, onForward }) => (
  <div className={MODAL_BACKDROP}>
    <div className="w-full max-w-md rounded-2xl uz-glass overflow-hidden">
      <div className="px-6 py-4 border-b border-[#DCE2EF] dark:border-white/[0.08] bg-[#F5F6FA]/70 dark:bg-transparent flex items-center justify-between">
        <h3 className="font-display font-bold text-base text-[#20263A] dark:text-white">
          {messagesToForward.length > 1
            ? `${messagesToForward.length} ta xabarni yoʻnaltirish`
            : 'Xabarni yoʻnaltirish'}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-[#737D94] hover:bg-[#E4E9F5] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="p-4 max-h-80 overflow-y-auto space-y-1.5">
        {chats.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              onForward(c.id);
              onClose();
            }}
            className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-[#E4E9F5] dark:hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <Avatar src={c.avatarUrl} name={c.title} type={c.type} size="sm" />
            <span className="text-sm font-medium text-[#20263A] dark:text-white truncate">
              {c.title}
            </span>
          </button>
        ))}
      </div>
    </div>
  </div>
);

/* 4. Telegram-style Right Chat Info, Tabbed Shared Media & Member Management Drawer */
export const ChatInfoModal: React.FC<{
  chat: ChatSummary;
  messages: MessageItem[];
  onClose: () => void;
  onChatUpdated: () => Promise<void>;
  onTogglePinChat: () => void;
  onToggleMuteChat: () => void;
  onLeaveChat?: () => Promise<void>;
  onReportChat: (reason: string) => Promise<void>;
}> = ({
  chat,
  messages,
  onClose,
  onChatUpdated,
  onTogglePinChat,
  onToggleMuteChat,
  onLeaveChat,
  onReportChat,
}) => {
  const [members, setMembers] = useState<any[]>([]);
  const [sharedTab, setSharedTab] = useState<'media' | 'files' | 'links' | 'voice' | 'members'>(
    chat.type === 'direct' ? 'media' : 'members',
  );
  const [reportText, setReportText] = useState('');
  const [reported, setReported] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(chat.title);
  const [editDesc, setEditDesc] = useState(chat.description || '');
  const [slowMode, setSlowMode] = useState(chat.slowModeSec || 0);
  const [isPublic, setIsPublic] = useState(chat.isPublic);
  const [savingSettings, setSavingSettings] = useState(false);
  const [addMemberQuery, setAddMemberQuery] = useState('');
  const [candidateUsers, setCandidateUsers] = useState<any[]>([]);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const canManage =
    chat.type !== 'direct' && ['owner', 'admin'].includes(chat.memberRole);
  const canModerate =
    chat.type !== 'direct' && ['owner', 'admin', 'moderator'].includes(chat.memberRole);

  useEffect(() => {
    setEditTitle(chat.title);
    setEditDesc(chat.description || '');
    setSlowMode(chat.slowModeSec || 0);
    setIsPublic(chat.isPublic);
    setSharedTab(chat.type === 'direct' ? 'media' : 'members');
  }, [chat.id]);

  const mediaItems = messages.filter(
    (m) => !m.isDeleted && (m.kind === 'image' || m.kind === 'video') && m.mediaUrl,
  );
  const fileItems = messages.filter(
    (m) => !m.isDeleted && m.kind === 'document' && m.mediaUrl,
  );
  const voiceItems = messages.filter(
    (m) => !m.isDeleted && (m.kind === 'voice' || m.kind === 'audio') && m.mediaUrl,
  );
  const linkItems = messages
    .filter((m) => !m.isDeleted && m.linkPreviewJson)
    .map((m) => {
      try {
        const parsed = JSON.parse(m.linkPreviewJson!);
        return { id: m.id, url: parsed.url as string, host: parsed.host as string, body: m.body };
      } catch {
        return null;
      }
    })
    .filter(Boolean) as Array<{ id: number; url: string; host: string; body: string }>;

  const loadMembers = async () => {
    const r = await apiFetch<{ members: any[] }>(`/api/chats/${chat.id}/members`);
    setMembers(r.members);
  };

  useEffect(() => {
    loadMembers();
  }, [chat.id]);

  useEffect(() => {
    if (!canModerate || addMemberQuery.trim().length < 2) {
      setCandidateUsers([]);
      return;
    }
    const timer = window.setTimeout(() => {
      apiFetch<{ users: any[] }>(
        `/api/users/search?q=${encodeURIComponent(addMemberQuery.trim())}`,
      ).then((r) => setCandidateUsers(r.users));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [addMemberQuery, canModerate]);

  const handleSaveGroupSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiFetch(`/api/chats/${chat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle,
          description: editDesc,
          slowModeSec: Number(slowMode) || 0,
          isPublic,
        }),
      });
      await onChatUpdated();
      setEditOpen(false);
    } finally {
      setSavingSettings(false);
    }
  };

  const manageMember = async (
    userId: number,
    action: 'add' | 'role' | 'ban' | 'unban' | 'restrict' | 'remove',
    role?: string,
  ) => {
    await apiFetch(`/api/chats/${chat.id}/members`, {
      method: 'POST',
      body: JSON.stringify({ action, userId, role, restrictedMinutes: 60 }),
    });
    if (action === 'add') setAddMemberQuery('');
    await loadMembers();
    await onChatUpdated();
  };

  const copyInvite = () => {
    if (chat.inviteSlug) {
      navigator.clipboard?.writeText(chat.inviteSlug);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1600);
    }
  };

  return (
    <div className="fixed inset-0 z-40 xl:static xl:inset-auto xl:z-auto flex justify-end shrink-0">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-[#20263A]/40 dark:bg-black/55 backdrop-blur-xs xl:hidden"
      />
      <aside className="relative z-10 w-full max-w-[360px] xl:w-[348px] h-full bg-[#F5F6FA] dark:bg-[#111129] border-l border-[#DCE2EF] dark:border-white/[0.08] flex flex-col overflow-hidden">
        {/* Drawer Header */}
        <div className="px-4 py-3.5 border-b border-[#DCE2EF] dark:border-white/[0.07] bg-white/80 dark:bg-[#141432] flex items-center justify-between gap-2">
          <h3 className="font-display font-bold text-sm text-[#20263A] dark:text-white">
            {chat.type === 'direct'
              ? 'Foydalanuvchi maʼlumotlari'
              : chat.type === 'channel'
                ? 'Kanal maʼlumotlari'
                : 'Guruh maʼlumotlari'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#737D94] hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Profile Card */}
          <div className="p-4 rounded-2xl uz-card flex flex-col items-center text-center space-y-2">
            {chat.isSelfChat ? (
              <div className="w-20 h-20 rounded-full neon-gradient text-white flex items-center justify-center">
                <Bookmark className="w-8 h-8" />
              </div>
            ) : (
              <Avatar src={chat.avatarUrl} name={chat.title} type={chat.type} size="xl" />
            )}
            <div className="font-display font-bold text-base text-[#20263A] dark:text-white">
              {chat.title}
            </div>
            {chat.peer?.username && (
              <div className="text-xs font-medium text-[#5578FF] dark:text-sky-400">
                @{chat.peer.username}
              </div>
            )}
            {chat.description && (
              <p className="text-xs text-[#737D94] dark:text-slate-400 leading-relaxed">
                {chat.description}
              </p>
            )}
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onTogglePinChat}
              className="p-2.5 rounded-xl bg-white dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-transparent text-xs font-medium text-[#20263A] dark:text-slate-200 hover:bg-[#E4E9F5] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Pin className="w-3.5 h-3.5 text-[#5578FF]" />
              <span>{chat.isPinned ? 'Boʻshatish' : 'Mahkamlash'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleMuteChat}
              className="p-2.5 rounded-xl bg-white dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-transparent text-xs font-medium text-[#20263A] dark:text-slate-200 hover:bg-[#E4E9F5] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {chat.isMuted ? (
                <Volume2 className="w-3.5 h-3.5 text-[#5578FF]" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-[#737D94]" />
              )}
              <span>{chat.isMuted ? 'Ovozni yoqish' : 'Ovozsiz'}</span>
            </button>
          </div>

          {chat.inviteSlug && (
            <div className="p-3 rounded-xl bg-[#ECEFF7] dark:bg-indigo-500/10 border border-[#DCE2EF] dark:border-indigo-500/20 flex items-center justify-between gap-2 text-xs">
              <span className="font-mono-num text-[#5578FF] dark:text-indigo-300 truncate">
                Taklif kodi: {chat.inviteSlug}
              </span>
              <button
                type="button"
                onClick={copyInvite}
                className="p-1.5 rounded-lg neon-gradient text-white cursor-pointer shrink-0"
              >
                {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          )}

          {/* Group/Channel Settings Toggle */}
          {canManage && (
            <div className="rounded-2xl uz-card overflow-hidden">
              <button
                type="button"
                onClick={() => setEditOpen((s) => !s)}
                className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-[#20263A] dark:text-white cursor-pointer"
              >
                <span>Guruh/Kanal sozlamalari</span>
                <span className="text-[#5578FF]">{editOpen ? 'Yopish' : 'Tahrirlash'}</span>
              </button>
              {editOpen && (
                <form onSubmit={handleSaveGroupSettings} className="px-4 pb-4 space-y-2.5">
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F6FA] dark:bg-[#19193c] text-xs text-[#20263A] dark:text-white border border-[#DCE2EF] dark:border-white/10"
                  />
                  <textarea
                    rows={2}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Tavsif..."
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F6FA] dark:bg-[#19193c] text-xs text-[#20263A] dark:text-white border border-[#DCE2EF] dark:border-white/10"
                  />
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#737D94] dark:text-slate-300 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      Sekin rejim:
                    </span>
                    <select
                      value={slowMode}
                      onChange={(e) => setSlowMode(Number(e.target.value))}
                      className="px-2 py-1 rounded-lg bg-[#F5F6FA] dark:bg-[#19193c] border border-[#DCE2EF] dark:border-transparent text-[#20263A] dark:text-white"
                    >
                      <option value={0}>Oʻchirilgan</option>
                      <option value={5}>5 soniya</option>
                      <option value={15}>15 soniya</option>
                      <option value={30}>30 soniya</option>
                      <option value={60}>1 daqiqa</option>
                      <option value={300}>5 daqiqa</option>
                    </select>
                  </div>
                  <label className="flex items-center justify-between text-xs text-[#20263A] dark:text-slate-300">
                    <span>Ochiq qidiruvda koʻrinsin</span>
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={(e) => setIsPublic(e.target.checked)}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="w-full py-2 rounded-xl neon-gradient text-white text-xs font-semibold cursor-pointer"
                  >
                    {savingSettings ? 'Saqlanmoqda...' : 'Saqlash'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Telegram Shared Content Tabs */}
          <div className="space-y-3">
            <div className="flex items-center gap-1 border-b border-[#DCE2EF] dark:border-white/[0.08] overflow-x-auto no-scrollbar">
              {(
                [
                  ...(chat.type !== 'direct'
                    ? [['members', `Aʼzo (${members.length})`] as const]
                    : []),
                  ['media', `Media (${mediaItems.length})`] as const,
                  ['files', `Fayl (${fileItems.length})`] as const,
                  ['links', `Havola (${linkItems.length})`] as const,
                  ['voice', `Ovoz (${voiceItems.length})`] as const,
                ]
              ).map(([tabKey, label]) => {
                const active = sharedTab === tabKey;
                return (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => setSharedTab(tabKey)}
                    className={`relative px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap cursor-pointer shrink-0 ${
                      active
                        ? 'text-[#5578FF] dark:text-sky-400'
                        : 'text-[#737D94] dark:text-slate-400 hover:text-[#20263A] dark:hover:text-white'
                    }`}
                  >
                    <span>{label}</span>
                    {active && (
                      <span className="absolute bottom-0 left-1.5 right-1.5 h-[2px] rounded-t-full bg-[#5578FF] dark:bg-sky-400" />
                    )}
                  </button>
                );
              })}
            </div>

            {sharedTab === 'media' &&
              (mediaItems.length === 0 ? (
                <p className="text-xs text-[#737D94] py-4 text-center">Hozircha foto va video yoʻq</p>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {mediaItems.map((m) => (
                    <a
                      key={m.id}
                      href={m.mediaUrl || '#'}
                      target="_blank"
                      rel="noreferrer"
                      className="aspect-square rounded-xl overflow-hidden bg-white dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-transparent flex items-center justify-center"
                    >
                      {m.kind === 'image' && m.mediaUrl ? (
                        <img
                          src={m.mediaUrl}
                          alt={m.mediaName || 'Media'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <video src={m.mediaUrl || undefined} className="w-full h-full object-cover" />
                      )}
                    </a>
                  ))}
                </div>
              ))}

            {sharedTab === 'files' &&
              (fileItems.length === 0 ? (
                <p className="text-xs text-[#737D94] py-4 text-center">Hujjatlar topilmadi</p>
              ) : (
                <div className="space-y-1.5">
                  {fileItems.map((f) => (
                    <a
                      key={f.id}
                      href={f.mediaUrl || '#'}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white dark:bg-white/[0.04] border border-[#DCE2EF] dark:border-white/[0.06] text-xs hover:bg-[#E4E9F5] dark:hover:bg-white/[0.08]"
                    >
                      <FileText className="w-4 h-4 text-[#5578FF] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-[#20263A] dark:text-white truncate">
                          {f.mediaName || 'Hujjat'}
                        </div>
                        {f.mediaSize && (
                          <div className="text-[11px] text-[#737D94] font-mono-num">
                            {Math.round(f.mediaSize / 1024)} KB
                          </div>
                        )}
                      </div>
                    </a>
                  ))}
                </div>
              ))}

            {sharedTab === 'links' &&
              (linkItems.length === 0 ? (
                <p className="text-xs text-[#737D94] py-4 text-center">Havolalar topilmadi</p>
              ) : (
                <div className="space-y-1.5">
                  {linkItems.map((lk) => (
                    <a
                      key={lk.id}
                      href={lk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-white/[0.04] border border-[#DCE2EF] dark:border-white/[0.06] text-xs hover:bg-[#E4E9F5] dark:hover:bg-white/[0.08]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <LinkIcon className="w-3.5 h-3.5 text-[#5578FF] shrink-0" />
                        <span className="truncate font-medium text-[#20263A] dark:text-white">
                          {lk.host}
                        </span>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-[#737D94] shrink-0" />
                    </a>
                  ))}
                </div>
              ))}

            {sharedTab === 'voice' &&
              (voiceItems.length === 0 ? (
                <p className="text-xs text-[#737D94] py-4 text-center">Ovozli xabarlar yoʻq</p>
              ) : (
                <div className="space-y-2">
                  {voiceItems.map((v) => (
                    <div
                      key={v.id}
                      className="p-2.5 rounded-xl bg-white dark:bg-white/[0.04] border border-[#DCE2EF] dark:border-white/[0.06] space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px] text-[#737D94]">
                        <span className="inline-flex items-center gap-1 font-medium text-[#20263A] dark:text-slate-200">
                          <Mic className="w-3 h-3 text-[#5578FF]" />
                          {v.senderName || 'Foydalanuvchi'}
                        </span>
                        <span className="font-mono-num">
                          {new Date(v.createdAt).toLocaleDateString('uz-UZ')}
                        </span>
                      </div>
                      {v.mediaUrl && <audio src={v.mediaUrl} controls className="w-full h-8" />}
                    </div>
                  ))}
                </div>
              ))}

            {sharedTab === 'members' && (
              <div className="space-y-2.5">
                {canModerate && (
                  <div className="space-y-1.5">
                    <div className="relative">
                      <UserPlus className="w-3.5 h-3.5 text-[#737D94] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={addMemberQuery}
                        onChange={(e) => setAddMemberQuery(e.target.value)}
                        placeholder="Aʼzo qoʻshish (ism yoki @username)..."
                        className="w-full pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-[#19193c] border border-[#DCE2EF] dark:border-white/10 text-xs text-[#20263A] dark:text-white focus:outline-none"
                      />
                    </div>
                    {candidateUsers.length > 0 && (
                      <div className="rounded-xl uz-card p-1.5 space-y-1 max-h-40 overflow-y-auto">
                        {candidateUsers
                          .filter((u) => !members.some((m) => m.userId === u.id))
                          .map((u) => (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => manageMember(u.id, 'add')}
                              className="w-full flex items-center justify-between p-1.5 rounded-lg hover:bg-[#E4E9F5] dark:hover:bg-white/10 text-xs cursor-pointer"
                            >
                              <span className="truncate font-medium text-[#20263A] dark:text-white">
                                {u.displayName} (@{u.username})
                              </span>
                              <Plus className="w-3.5 h-3.5 text-[#5578FF]" />
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="p-2.5 rounded-2xl uz-card space-y-2">
                  {members.map((m) => (
                    <div key={m.userId} className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar src={m.avatarUrl} name={m.displayName} size="sm" isOnline={m.isOnline} />
                        <div className="min-w-0">
                          <div className="font-medium text-[#20263A] dark:text-white truncate">
                            {m.displayName}
                          </div>
                          <div className="text-[11px] text-[#737D94] truncate">
                            @{m.username} {m.isBanned ? '· Ban' : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {canModerate && m.role !== 'owner' ? (
                          <>
                            {canManage && (
                              <select
                                value={m.role}
                                onChange={(e) => manageMember(m.userId, 'role', e.target.value)}
                                className="px-1.5 py-1 rounded bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-transparent text-[10px] text-[#20263A] dark:text-white"
                              >
                                <option value="member">member</option>
                                <option value="moderator">moderator</option>
                                <option value="admin">admin</option>
                              </select>
                            )}
                            <button
                              type="button"
                              onClick={() => manageMember(m.userId, m.isBanned ? 'unban' : 'ban')}
                              title={m.isBanned ? 'Bandan chiqarish' : 'Ban qilish'}
                              className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => manageMember(m.userId, 'remove')}
                              title="Chiqarish"
                              className="p-1 text-[#737D94] hover:text-rose-500 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <span className="text-[11px] text-[#5578FF] font-medium">{m.role}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Leave Group / Channel */}
          {chat.type !== 'direct' && chat.memberRole !== 'owner' && onLeaveChat && (
            <button
              type="button"
              onClick={onLeaveChat}
              className="w-full py-2.5 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{chat.type === 'channel' ? 'Kanaldan chiqish' : 'Guruhdan chiqish'}</span>
            </button>
          )}

          {/* Report */}
          {!chat.isSelfChat && (
            <div className="pt-3 border-t border-[#DCE2EF] dark:border-white/[0.07] space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-500">
                <ShieldAlert className="w-4 h-4" />
                <span>Shikoyat yuborish</span>
              </div>
              {reported ? (
                <p className="text-xs text-emerald-600 dark:text-emerald-400">
                  Shikoyatingiz moderatorlarga yuborildi.
                </p>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={reportText}
                    onChange={(e) => setReportText(e.target.value)}
                    placeholder="Sababini yozing..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-xs text-[#20263A] dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!reportText.trim()) return;
                      await onReportChat(reportText);
                      setReported(true);
                      setReportText('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-medium cursor-pointer"
                  >
                    Yuborish
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};

/* 5. Global Search Modal (Ctrl/Cmd+K) */
export const GlobalSearchModal: React.FC<{
  onClose: () => void;
  onSelectChat: (chatId: number) => void;
  onStartDirectChat: (userId: number) => Promise<void>;
}> = ({ onClose, onSelectChat, onStartDirectChat }) => {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'all' | 'users' | 'chats' | 'messages' | 'files'>('all');
  const [results, setResults] = useState<{
    users: any[];
    chats: any[];
    messages: any[];
    files: any[];
  }>({ users: [], chats: [], messages: [], files: [] });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      if (query.trim().length < 2) {
        setResults({ users: [], chats: [], messages: [], files: [] });
        return;
      }
      setLoading(true);
      try {
        const res = await apiFetch<typeof results>(
          `/api/search?q=${encodeURIComponent(query.trim())}&type=${tab}`,
        );
        setResults(res);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, tab]);

  return (
    <div className="fixed inset-0 z-50 bg-[#20263A]/50 dark:bg-black/65 backdrop-blur-sm flex items-start justify-center pt-16 p-4">
      <div className="w-full max-w-2xl rounded-2xl uz-glass overflow-hidden">
        <div className="p-4 border-b border-[#DCE2EF] dark:border-white/[0.08] bg-[#F5F6FA]/70 dark:bg-transparent flex items-center gap-3">
          <Search className="w-5 h-5 text-[#5578FF]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Foydalanuvchilar, chatlar, xabarlar va fayllar boʻylab qidirish..."
            className="flex-1 bg-transparent text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#737D94] hover:bg-[#E4E9F5] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 py-2.5 bg-[#ECEFF7]/60 dark:bg-transparent border-b border-[#DCE2EF] dark:border-white/[0.06] flex gap-1.5 overflow-x-auto">
          {(
            [
              ['all', 'Barchasi'],
              ['users', 'Odamlar'],
              ['chats', 'Chatlar'],
              ['messages', 'Xabarlar'],
              ['files', 'Fayllar'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all ${
                tab === k
                  ? 'neon-gradient text-white'
                  : 'bg-white dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-transparent text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="max-h-96 overflow-y-auto p-4 space-y-4">
          {loading && <div className="text-xs text-[#737D94]">Qidirilmoqda...</div>}

          {results.users.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase text-[#737D94]">Odamlar</div>
              {results.users.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={async () => {
                    await onStartDirectChat(u.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-[#E4E9F5] dark:hover:bg-white/[0.05] text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <Avatar src={u.avatarUrl} name={u.displayName} size="sm" isOnline={u.isOnline} />
                    <div>
                      <div className="text-sm font-medium text-[#20263A] dark:text-white">
                        {u.displayName}
                      </div>
                      <div className="text-xs text-[#737D94]">@{u.username}</div>
                    </div>
                  </div>
                  <MessageSquare className="w-4 h-4 text-[#5578FF]" />
                </button>
              ))}
            </div>
          )}

          {results.chats.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase text-[#737D94]">
                Guruh va kanallar
              </div>
              {results.chats.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectChat(c.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-[#E4E9F5] dark:hover:bg-white/[0.05] text-left transition-colors cursor-pointer"
                >
                  <div className="text-sm font-medium text-[#20263A] dark:text-white">
                    {c.title}
                  </div>
                  <span className="text-xs text-[#5578FF]">{c.type}</span>
                </button>
              ))}
            </div>
          )}

          {results.messages.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase text-[#737D94]">Xabarlar</div>
              {results.messages.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onSelectChat(m.chatId);
                    onClose();
                  }}
                  className="w-full p-2.5 rounded-xl hover:bg-[#E4E9F5] dark:hover:bg-white/[0.05] text-left transition-colors cursor-pointer"
                >
                  <div className="text-xs font-semibold text-[#5578FF]">
                    {m.chatTitle || m.senderName}
                  </div>
                  <div className="text-sm text-[#20263A] dark:text-slate-200 truncate">
                    {m.body}
                  </div>
                </button>
              ))}
            </div>
          )}

          {results.files.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase text-[#737D94]">Fayllar</div>
              {results.files.map((f) => (
                <a
                  key={f.id}
                  href={f.mediaUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between p-2.5 rounded-xl hover:bg-[#E4E9F5] dark:hover:bg-white/[0.05]"
                >
                  <span className="text-sm text-[#20263A] dark:text-white truncate">
                    {f.mediaName || 'Media fayl'}
                  </span>
                  <FileText className="w-4 h-4 text-[#5578FF]" />
                </a>
              ))}
            </div>
          )}

          {query.trim().length >= 2 &&
            !loading &&
            results.users.length === 0 &&
            results.chats.length === 0 &&
            results.messages.length === 0 &&
            results.files.length === 0 && (
              <div className="text-center text-xs text-[#737D94] py-8">Hech narsa topilmadi</div>
            )}
        </div>
      </div>
    </div>
  );
};

/* 6. Channel Post Comments Modal */
export const ChannelCommentsModal: React.FC<{
  message: MessageItem;
  onClose: () => void;
  onCommentAdded: () => void;
}> = ({ message, onClose, onCommentAdded }) => {
  const [comments, setComments] = useState<ChannelCommentItem[]>([]);
  const [text, setText] = useState('');

  const loadComments = async () => {
    const res = await apiFetch<{ comments: ChannelCommentItem[] }>(
      `/api/messages/${message.id}/comments`,
    );
    setComments(res.comments);
  };

  useEffect(() => {
    loadComments();
  }, [message.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    await apiFetch(`/api/messages/${message.id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: text.trim() }),
    });
    setText('');
    await loadComments();
    onCommentAdded();
  };

  return (
    <div className={MODAL_BACKDROP}>
      <div className="w-full max-w-md rounded-2xl uz-glass overflow-hidden flex flex-col max-h-[80vh]">
        <div className="px-5 py-4 border-b border-[#DCE2EF] dark:border-white/[0.08] bg-[#F5F6FA]/70 dark:bg-transparent flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-[#5578FF]" />
            <h3 className="font-display font-bold text-base text-[#20263A] dark:text-white">
              Post izohlari
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#737D94] hover:bg-[#E4E9F5] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 bg-[#ECEFF7] dark:bg-white/[0.03] border-b border-[#DCE2EF] dark:border-white/[0.06] text-xs text-[#20263A] dark:text-slate-300 line-clamp-2">
          {message.body || message.mediaName}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {comments.length === 0 ? (
            <p className="text-xs text-[#737D94] text-center py-6">
              Birinchi izohni qoldiring
            </p>
          ) : (
            comments.map((c) => (
              <div key={c.id} className="flex items-start gap-2.5">
                <Avatar src={c.avatarUrl} name={c.displayName} size="sm" />
                <div className="flex-1 p-2.5 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.05] text-xs">
                  <div className="font-semibold text-[#20263A] dark:text-white">
                    {c.displayName}
                  </div>
                  <p className="text-[#20263A]/90 dark:text-slate-200 mt-0.5">{c.body}</p>
                </div>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-3 bg-[#F5F6FA] dark:bg-transparent border-t border-[#DCE2EF] dark:border-white/[0.08] flex items-center gap-2"
        >
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Izoh yozing..."
            className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-transparent text-xs text-[#20263A] dark:text-white focus:outline-none"
          />
          <button
            type="submit"
            className="p-2.5 rounded-xl neon-gradient text-white cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};

/* 7. E2EE Safety Fingerprint Verification Modal */
export const SafetyVerifyModal: React.FC<{
  currentUser: UserProfile;
  chat: ChatSummary;
  onClose: () => void;
}> = ({ currentUser, chat, onClose }) => {
  const [myFp, setMyFp] = useState('');
  const [peerFp, setPeerFp] = useState('');
  const [sharedFp, setSharedFp] = useState('');
  const [hasPeerKey, setHasPeerKey] = useState(false);

  useEffect(() => {
    const load = async () => {
      const myBundle = await getOrCreateLocalKeyBundle(currentUser.id);
      setMyFp(myBundle.fingerprint);
      if (chat.peer) {
        const res = await apiFetch<{ bundle: any }>(
          `/api/encryption/bundle/${chat.peer.id}`,
        );
        if (res.bundle?.fingerprint) {
          setHasPeerKey(true);
          setPeerFp(res.bundle.fingerprint);
          setSharedFp(
            await computeSharedSafetyNumber(myBundle.fingerprint, res.bundle.fingerprint),
          );
        }
      }
    };
    load();
  }, [currentUser.id, chat.peer?.id]);

  return (
    <div className={MODAL_BACKDROP}>
      <div className="w-full max-w-md rounded-2xl uz-glass p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="w-5 h-5" />
            <h3 className="font-display font-bold text-base text-[#20263A] dark:text-white">
              E2EE Xavfsizlik raqami
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#737D94] hover:bg-[#E4E9F5] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-[#737D94] dark:text-slate-300 leading-relaxed">
          Ushbu chat Web Crypto ECDH P-256 + AES-GCM-256 kalitlari bilan himoyalangan. Agar quyidagi barmoq izi suhbatdoshingiz ekranidagi bilan bir xil boʻlsa, aloqa toʻliq xavfsiz.
        </p>

        <div className="space-y-2 font-mono-num text-xs">
          <div className="p-3 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-transparent">
            <div className="text-[#737D94] mb-1">Sizning kalit barmoq izingiz:</div>
            <div className="text-[#20263A] dark:text-white break-all">{myFp}</div>
          </div>

          {hasPeerKey ? (
            <>
              <div className="p-3 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-transparent">
                <div className="text-[#737D94] mb-1">{chat.peer?.displayName} kaliti:</div>
                <div className="text-[#20263A] dark:text-white break-all">{peerFp}</div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30">
                <div className="text-emerald-700 dark:text-emerald-300 font-semibold mb-1">
                  Umumiy xavfsizlik kodi:
                </div>
                <div className="text-emerald-800 dark:text-emerald-200 break-all">
                  {sharedFp}
                </div>
              </div>
            </>
          ) : (
            <div className="p-3 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              Suhbatdosh hali brauzer E2EE ochiq kalitini yuklamagan.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* 8. QR Profile Card Modal */
export const QrProfileModal: React.FC<{
  user: UserProfile;
  onClose: () => void;
}> = ({ user, onClose }) => {
  const [dataUrl, setDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const shareUrl = `${window.location.origin}/?u=${encodeURIComponent(user.username || user.email)}`;

  useEffect(() => {
    QRCode.toDataURL(shareUrl, { width: 220, margin: 2 }).then(setDataUrl).catch(() => {});
  }, [shareUrl]);

  return (
    <div className={MODAL_BACKDROP}>
      <div className="w-full max-w-sm rounded-2xl uz-glass p-6 text-center space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base text-[#20263A] dark:text-white">
            Profil QR kodi
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#737D94] hover:bg-[#E4E9F5] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {dataUrl && (
          <div className="inline-block p-3 rounded-2xl bg-white border border-[#DCE2EF] shadow-md">
            <img src={dataUrl} alt="QR Code" className="w-48 h-48" />
          </div>
        )}
        <div>
          <div className="font-semibold text-sm text-[#20263A] dark:text-white">
            {user.displayName}
          </div>
          <div className="text-xs text-[#5578FF]">@{user.username}</div>
        </div>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(shareUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
          className="w-full py-2.5 rounded-xl neon-gradient text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>{copied ? 'Havola nusxalandi' : 'Profil havolasini nusxalash'}</span>
        </button>
      </div>
    </div>
  );
};

/* 9. Telegram-Style Poll / Quiz Creator Modal */
export const PollCreatorModal: React.FC<{
  onClose: () => void;
  onCreatePoll: (payload: {
    question: string;
    options: string[];
    allowsMultiple: boolean;
    isAnonymous: boolean;
    isQuiz: boolean;
    correctOptionIndex: number | null;
  }) => Promise<void>;
}> = ({ onClose, onCreatePoll }) => {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [allowsMultiple, setAllowsMultiple] = useState(false);
  const [isQuiz, setIsQuiz] = useState(false);
  const [correctOptionIndex, setCorrectOptionIndex] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);

  const validOptions = options.map((o) => o.trim()).filter(Boolean);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || validOptions.length < 2) return;
    setSubmitting(true);
    try {
      await onCreatePoll({
        question: question.trim(),
        options: validOptions,
        allowsMultiple: isQuiz ? false : allowsMultiple,
        isAnonymous,
        isQuiz,
        correctOptionIndex: isQuiz ? correctOptionIndex : null,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={MODAL_BACKDROP}>
      <div className="w-full max-w-md rounded-2xl uz-glass overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE2EF] dark:border-white/[0.08] bg-[#F5F6FA]/75 dark:bg-transparent flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-[#5578FF]" />
            <h3 className="font-display font-bold text-base text-[#20263A] dark:text-white">
              Yangi soʻrovnoma
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#737D94] hover:bg-[#E4E9F5] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#737D94]">Savol</label>
            <input
              type="text"
              required
              autoFocus
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Masalan: Uchrashuvni qachon oʻtkazamiz?"
              className={INPUT_CLASS}
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-[#737D94]">Javob variantlari</label>
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                {isQuiz && (
                  <input
                    type="radio"
                    name="quiz-correct"
                    checked={correctOptionIndex === idx}
                    onChange={() => setCorrectOptionIndex(idx)}
                    title="Toʻgʻri javob"
                    className="accent-emerald-500 cursor-pointer"
                  />
                )}
                <input
                  type="text"
                  value={opt}
                  onChange={(e) =>
                    setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                  }
                  placeholder={`Variant ${idx + 1}`}
                  className={INPUT_CLASS}
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      setOptions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-2 rounded-lg text-[#737D94] hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
            {options.length < 8 && (
              <button
                type="button"
                onClick={() => setOptions((prev) => [...prev, ''])}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5578FF] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Variant qoʻshish</span>
              </button>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-[#DCE2EF] dark:border-white/[0.08] text-xs">
            <label className="flex items-center justify-between text-[#20263A] dark:text-slate-200 cursor-pointer">
              <span>Anonim ovoz berish</span>
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="accent-[#5578FF]"
              />
            </label>
            {!isQuiz && (
              <label className="flex items-center justify-between text-[#20263A] dark:text-slate-200 cursor-pointer">
                <span>Bir nechta javob tanlash</span>
                <input
                  type="checkbox"
                  checked={allowsMultiple}
                  onChange={(e) => setAllowsMultiple(e.target.checked)}
                  className="accent-[#5578FF]"
                />
              </label>
            )}
            <label className="flex items-center justify-between text-[#20263A] dark:text-slate-200 cursor-pointer">
              <span>Viktorina rejimi (toʻgʻri javobni belgilash)</span>
              <input
                type="checkbox"
                checked={isQuiz}
                onChange={(e) => setIsQuiz(e.target.checked)}
                className="accent-[#5578FF]"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting || !question.trim() || validOptions.length < 2}
            className="w-full py-2.5 rounded-xl neon-gradient text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Yuborilmoqda...' : 'Soʻrovnomani yuborish'}
          </button>
        </form>
      </div>
    </div>
  );
};
