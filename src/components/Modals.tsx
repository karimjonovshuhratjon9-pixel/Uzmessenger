import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Ban,
  Check,
  Clock,
  Copy,
  FileText,
  Globe,
  Lock,
  MessageCircle,
  MessageSquare,
  Pin,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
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

/* 4. Chat Info, Group/Channel Management, Media Gallery & Member Moderation Drawer */
export const ChatInfoModal: React.FC<{
  chat: ChatSummary;
  messages: MessageItem[];
  onClose: () => void;
  onChatUpdated: () => Promise<void>;
  onTogglePinChat: () => void;
  onToggleMuteChat: () => void;
  onReportChat: (reason: string) => Promise<void>;
}> = ({
  chat,
  messages,
  onClose,
  onChatUpdated,
  onTogglePinChat,
  onToggleMuteChat,
  onReportChat,
}) => {
  const [members, setMembers] = useState<any[]>([]);
  const [reportText, setReportText] = useState('');
  const [reported, setReported] = useState(false);
  const [editTitle, setEditTitle] = useState(chat.title);
  const [editDesc, setEditDesc] = useState(chat.description || '');
  const [slowMode, setSlowMode] = useState(chat.slowModeSec || 0);
  const [isPublic, setIsPublic] = useState(chat.isPublic);
  const [savingSettings, setSavingSettings] = useState(false);

  const canManage =
    chat.type !== 'direct' && ['owner', 'admin'].includes(chat.memberRole);
  const canModerate =
    chat.type !== 'direct' && ['owner', 'admin', 'moderator'].includes(chat.memberRole);

  const mediaItems = messages.filter((m) => !m.isDeleted && m.mediaUrl);

  const loadMembers = async () => {
    const r = await apiFetch<{ members: any[] }>(`/api/chats/${chat.id}/members`);
    setMembers(r.members);
  };

  useEffect(() => {
    loadMembers();
  }, [chat.id]);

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
    } finally {
      setSavingSettings(false);
    }
  };

  const manageMember = async (
    userId: number,
    action: 'role' | 'ban' | 'unban' | 'restrict' | 'remove',
    role?: string,
  ) => {
    await apiFetch(`/api/chats/${chat.id}/members`, {
      method: 'POST',
      body: JSON.stringify({ action, userId, role, restrictedMinutes: 60 }),
    });
    await loadMembers();
    await onChatUpdated();
  };

  const copyInvite = () => {
    if (chat.inviteSlug) {
      navigator.clipboard?.writeText(chat.inviteSlug);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#20263A]/45 dark:bg-black/60 backdrop-blur-sm flex justify-end">
      <div className="w-full max-w-md h-full bg-[#F5F6FA] dark:bg-[#111129] border-l border-[#DCE2EF] dark:border-white/10 overflow-y-auto p-6 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-[#20263A] dark:text-white">
            Chat maʼlumotlari
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#737D94] hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 rounded-2xl uz-card flex flex-col items-center text-center space-y-2">
          <Avatar src={chat.avatarUrl} name={chat.title} type={chat.type} size="xl" />
          <div className="font-display font-bold text-lg text-[#20263A] dark:text-white">
            {chat.title}
          </div>
          {chat.description && (
            <p className="text-xs text-[#737D94] dark:text-slate-400">{chat.description}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onTogglePinChat}
            className="p-3 rounded-xl bg-white dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-transparent text-xs font-medium text-[#20263A] dark:text-slate-200 hover:bg-[#E4E9F5] flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Pin className="w-4 h-4 text-[#5578FF]" />
            <span>{chat.isPinned ? 'Boʻshatish' : 'Chatni mahkamlash'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleMuteChat}
            className="p-3 rounded-xl bg-white dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-transparent text-xs font-medium text-[#20263A] dark:text-slate-200 hover:bg-[#E4E9F5] flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {chat.isMuted ? (
              <Volume2 className="w-4 h-4 text-[#5578FF]" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#737D94]" />
            )}
            <span>{chat.isMuted ? 'Ovozni yoqish' : 'Ovozsiz'}</span>
          </button>
        </div>

        {chat.inviteSlug && (
          <div className="p-3.5 rounded-xl bg-[#ECEFF7] dark:bg-indigo-500/10 border border-[#DCE2EF] dark:border-indigo-500/20 flex items-center justify-between gap-2 text-xs">
            <span className="font-mono-num text-[#5578FF] dark:text-indigo-300 truncate">
              Taklif kodi: {chat.inviteSlug}
            </span>
            <button
              type="button"
              onClick={copyInvite}
              className="p-1.5 rounded-lg neon-gradient text-white cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Group/Channel Settings */}
        {canManage && (
          <form
            onSubmit={handleSaveGroupSettings}
            className="p-4 rounded-2xl uz-card space-y-3"
          >
            <div className="font-display font-semibold text-xs text-[#20263A] dark:text-white">
              Guruh/Kanal sozlamalari
            </div>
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
                Sekin rejim (soniya):
              </span>
              <select
                value={slowMode}
                onChange={(e) => setSlowMode(Number(e.target.value))}
                className="px-2.5 py-1 rounded-lg bg-[#F5F6FA] dark:bg-[#19193c] border border-[#DCE2EF] dark:border-transparent text-[#20263A] dark:text-white"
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
              {savingSettings ? 'Saqlanmoqda...' : 'Oʻzgarishlarni saqlash'}
            </button>
          </form>
        )}

        {/* Media Gallery */}
        <div className="space-y-2.5">
          <h4 className="font-display font-semibold text-sm text-[#20263A] dark:text-white">
            Media galereya ({mediaItems.length})
          </h4>
          {mediaItems.length === 0 ? (
            <p className="text-xs text-[#737D94]">Hozircha media fayllar yoʻq</p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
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
                    <FileText className="w-5 h-5 text-[#5578FF]" />
                  )}
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Members */}
        <div className="space-y-2.5">
          <h4 className="font-display font-semibold text-sm text-[#20263A] dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-[#5578FF]" />
            <span>Ishtirokchilar ({members.length})</span>
          </h4>
          <div className="p-3 rounded-2xl uz-card space-y-2">
            {members.map((m) => (
              <div key={m.userId} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar src={m.avatarUrl} name={m.displayName} size="sm" isOnline={m.isOnline} />
                  <div className="min-w-0">
                    <div className="font-medium text-[#20263A] dark:text-white truncate">
                      {m.displayName}
                    </div>
                    <div className="text-[#737D94] truncate">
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
                          className="px-1.5 py-1 rounded bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-transparent text-[11px] text-[#20263A] dark:text-white"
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
                    <span className="text-[#5578FF] font-medium">{m.role}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Report */}
        <div className="pt-4 border-t border-[#DCE2EF] dark:border-white/[0.07] space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-500">
            <ShieldAlert className="w-4 h-4" />
            <span>Shikoyat yuborish</span>
          </div>
          {reported ? (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">Shikoyatingiz moderatorlarga yuborildi.</p>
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
      </div>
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
