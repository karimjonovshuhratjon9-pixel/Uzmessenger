import React, { useEffect, useState } from 'react';
import {
  Copy,
  FileText,
  Globe,
  Lock,
  Pin,
  ShieldAlert,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ChatSummary, MessageItem } from '../types/messenger.ts';
import { apiFetch } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';

/* 1. New Chat / Group / Channel Modal */
export const NewChatModal: React.FC<{
  onClose: () => void;
  onChatCreated: (chatId: number) => void;
}> = ({ onClose, onChatCreated }) => {
  const [mode, setMode] = useState<'direct' | 'group' | 'channel'>('direct');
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

  const handleCreateDirect = async (peerId: number) => {
    setSubmitting(true);
    try {
      const res = await apiFetch<{ chatId: number }>('/api/chats', {
        method: 'POST',
        body: JSON.stringify({ type: 'direct', peerUserId: peerId }),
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
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-slate-900 dark:text-white">
            Yangi suhbat yaratish
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/[0.05]">
            {(
              [
                ['direct', 'Shaxsiy chat'],
                ['group', 'Guruh'],
                ['channel', 'Kanal'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMode(k)}
                className={`flex-1 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                  mode === k
                    ? 'bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode !== 'direct' && (
            <form onSubmit={handleCreateGroupOrChannel} className="space-y-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={mode === 'channel' ? 'Kanal nomi...' : 'Guruh nomi...'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#1b1b3e] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
              />
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tavsif (ixtiyoriy)..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#1b1b3e] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
              />
              <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 p-2 rounded-xl bg-slate-50 dark:bg-white/[0.04]">
                <span className="flex items-center gap-2">
                  {isPublic ? <Globe className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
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
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] text-white text-sm font-medium cursor-pointer disabled:opacity-50"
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
                className="w-full py-2.5 px-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-semibold text-left hover:bg-indigo-100 dark:hover:bg-indigo-500/25 transition-colors cursor-pointer"
              >
                + Saqlangan xabarlar (oʻzimga yozish)
              </button>
            )}

            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Roʻyxatdan oʻtgan foydalanuvchini qidirish (ism, @username, email)..."
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#1b1b3e] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
            />
            <div className="max-h-56 overflow-y-auto space-y-1.5">
              {users.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.03] text-center text-xs text-slate-500 dark:text-slate-400">
                  Hozircha boshqa roʻyxatdan oʻtgan foydalanuvchilar topilmadi. Doʻstlaringiz ilovaga Google orqali kirishi bilan shu yerda koʻrinadi.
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
                        mode === 'direct' ? handleCreateDirect(u.id) : toggleUser(u.id)
                      }
                      className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left cursor-pointer ${
                        selected
                          ? 'bg-indigo-500/15 ring-1 ring-indigo-500'
                          : 'hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <Avatar src={u.avatarUrl} name={u.displayName} size="sm" isOnline={u.isOnline} />
                        <div>
                          <div className="text-sm font-medium text-slate-900 dark:text-white">
                            {u.displayName}
                          </div>
                          <div className="text-xs text-slate-400">@{u.username}</div>
                        </div>
                      </div>
                      {mode !== 'direct' && selected && (
                        <span className="text-xs font-medium text-indigo-500">Tanlandi</span>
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
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-slate-900 dark:text-white">
            Ochiq guruhlar va kanallar
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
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
              className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#1b1b3e] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => slugInput.trim() && joinBySlug(slugInput.trim())}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium cursor-pointer"
            >
              Qoʻshilish
            </button>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto">
            {items.map((c) => (
              <div
                key={c.id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.04] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {c.title}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{c.description}</div>
                </div>
                <button
                  type="button"
                  onClick={() => c.inviteSlug && joinBySlug(c.inviteSlug)}
                  className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] text-white text-xs font-medium shrink-0 cursor-pointer"
                >
                  Kirish
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/* 3. Forward Message Modal */
export const ForwardModal: React.FC<{
  chats: ChatSummary[];
  message: MessageItem;
  onClose: () => void;
  onForward: (targetChatId: number) => void;
}> = ({ chats, onClose, onForward }) => (
  <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
    <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
        <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
          Xabarni yoʻnaltirish
        </h3>
        <button type="button" onClick={onClose} className="text-slate-400">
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
            className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-left cursor-pointer"
          >
            <Avatar src={c.avatarUrl} name={c.title} type={c.type} size="sm" />
            <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
              {c.title}
            </span>
          </button>
        ))}
      </div>
    </div>
  </div>
);

/* 4. Chat Info, Media Gallery & Member Role Drawer */
export const ChatInfoModal: React.FC<{
  chat: ChatSummary;
  messages: MessageItem[];
  onClose: () => void;
  onTogglePinChat: () => void;
  onToggleMuteChat: () => void;
  onReportChat: (reason: string) => Promise<void>;
}> = ({ chat, messages, onClose, onTogglePinChat, onToggleMuteChat, onReportChat }) => {
  const [members, setMembers] = useState<any[]>([]);
  const [reportText, setReportText] = useState('');
  const [reported, setReported] = useState(false);

  const mediaItems = messages.filter((m) => !m.isDeleted && m.mediaUrl);

  useEffect(() => {
    apiFetch<{ members: any[] }>(`/api/chats/${chat.id}/members`).then((r) =>
      setMembers(r.members),
    );
  }, [chat.id]);

  const copyInvite = () => {
    if (chat.inviteSlug) {
      navigator.clipboard?.writeText(chat.inviteSlug);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-end">
      <div className="w-full max-w-md h-full bg-white dark:bg-[#111129] border-l border-slate-200 dark:border-white/10 overflow-y-auto p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-slate-900 dark:text-white">
            Chat maʼlumotlari
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-400 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center text-center space-y-2">
          <Avatar src={chat.avatarUrl} name={chat.title} type={chat.type} size="xl" />
          <div className="font-display font-bold text-lg text-slate-900 dark:text-white">
            {chat.title}
          </div>
          {chat.description && (
            <p className="text-xs text-slate-500 dark:text-slate-400">{chat.description}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onTogglePinChat}
            className="p-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Pin className="w-4 h-4" />
            <span>{chat.isPinned ? 'Boʻshatish' : 'Chatni mahkamlash'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleMuteChat}
            className="p-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
          >
            {chat.isMuted ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>{chat.isMuted ? 'Ovozni yoqish' : 'Ovozsiz'}</span>
          </button>
        </div>

        {chat.inviteSlug && (
          <div className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-between gap-2 text-xs">
            <span className="font-mono-num text-indigo-700 dark:text-indigo-300 truncate">
              Taklif kodi: {chat.inviteSlug}
            </span>
            <button
              type="button"
              onClick={copyInvite}
              className="p-1.5 rounded-lg bg-indigo-600 text-white cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Media Gallery */}
        <div className="space-y-2.5">
          <h4 className="font-display font-semibold text-sm text-slate-900 dark:text-white">
            Media galereya ({mediaItems.length})
          </h4>
          {mediaItems.length === 0 ? (
            <p className="text-xs text-slate-500">Hozircha media fayllar yoʻq</p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {mediaItems.map((m) => (
                <a
                  key={m.id}
                  href={m.mediaUrl || '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-white/[0.05] flex items-center justify-center"
                >
                  {m.kind === 'image' && m.mediaUrl ? (
                    <img
                      src={m.mediaUrl}
                      alt={m.mediaName || 'Media'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <FileText className="w-5 h-5 text-indigo-500" />
                  )}
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Members */}
        <div className="space-y-2.5">
          <h4 className="font-display font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4" />
            <span>Ishtirokchilar ({members.length})</span>
          </h4>
          <div className="space-y-2">
            {members.map((m) => (
              <div key={m.userId} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <Avatar src={m.avatarUrl} name={m.displayName} size="sm" isOnline={m.isOnline} />
                  <div>
                    <div className="font-medium text-slate-900 dark:text-white">
                      {m.displayName}
                    </div>
                    <div className="text-slate-400">@{m.username}</div>
                  </div>
                </div>
                <span className="text-indigo-500 font-medium">{m.role}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Report */}
        <div className="pt-4 border-t border-slate-200 dark:border-white/[0.07] space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-500">
            <ShieldAlert className="w-4 h-4" />
            <span>Shikoyat yuborish</span>
          </div>
          {reported ? (
            <p className="text-xs text-emerald-500">Shikoyatingiz moderatorlarga yuborildi.</p>
          ) : (
            <div className="flex gap-2">
              <input
                type="text"
                value={reportText}
                onChange={(e) => setReportText(e.target.value)}
                placeholder="Sababini yozing..."
                className="flex-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1b1b3e] text-xs text-slate-900 dark:text-white"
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
