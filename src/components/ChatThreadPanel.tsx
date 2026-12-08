import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BellOff,
  Check,
  CheckCheck,
  CheckSquare,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Forward,
  Hash,
  Image as ImageIcon,
  Info,
  Lock,
  MessageCircle,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  Pin,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Square,
  Trash2,
  User as UserIcon,
  Video,
  X,
} from 'lucide-react';
import type {
  ChatSummary,
  ContactItem,
  LangCode,
  MessageItem,
  ThemeMode,
  UserProfile,
  UzbekistanRegionId,
} from '../types/messenger.ts';
import { useT } from '../i18n/translations.ts';
import { apiFetch, apiUpload } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';
import { AvatarViewerModal } from './AvatarEditorModal.tsx';
import { RegionalBackdrop } from './RegionalBackdrop.tsx';

interface ChatThreadPanelProps {
  chat: ChatSummary | null;
  messages: MessageItem[];
  hasMoreMessages: boolean;
  decryptedBodies: Record<number, string>;
  currentUser: UserProfile;
  typingUsers: string[];
  lang: LangCode;
  theme: ThemeMode;
  region?: UzbekistanRegionId;
  loading: boolean;
  density?: 'compact' | 'comfortable';
  onBack?: () => void;
  onLoadOlder: () => Promise<void>;
  onSendMessage: (payload: {
    kind: MessageItem['kind'];
    body: string;
    replyToId?: number | null;
    topic?: string | null;
    isSilent?: boolean;
    scheduledAt?: string | null;
    mediaUrl?: string;
    mediaMime?: string;
    mediaName?: string;
    mediaSize?: number;
    mediaDurationSec?: number;
  }) => Promise<void>;
  onEditMessage: (id: number, body: string) => Promise<void>;
  onDeleteMessage: (id: number, scope: 'me' | 'everyone') => Promise<void>;
  onPinMessage: (id: number) => Promise<void>;
  onReactMessage: (id: number, emoji: string) => Promise<void>;
  onForwardMessage: (msg: MessageItem) => void;
  onBulkForward: (msgs: MessageItem[]) => void;
  onOpenComments: (msg: MessageItem) => void;
  onOpenSafetyVerify: () => void;
  onReportMessage: (msg: MessageItem) => void;
  onStartCall: (type: 'audio' | 'video') => void;
  onOpenChatInfo: () => void;
  onTyping: (isTyping: boolean) => void;
  onSaveDraft: (draft: string) => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '🔥', '🚀', '👏', '😊', '🎉'];

export const ChatThreadPanel: React.FC<ChatThreadPanelProps> = ({
  chat,
  messages,
  hasMoreMessages,
  decryptedBodies,
  currentUser,
  typingUsers,
  lang,
  theme,
  region,
  loading,
  density = 'comfortable',
  onBack,
  onLoadOlder,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onPinMessage,
  onReactMessage,
  onForwardMessage,
  onBulkForward,
  onOpenComments,
  onOpenSafetyVerify,
  onReportMessage,
  onStartCall,
  onOpenChatInfo,
  onTyping,
  onSaveDraft,
}) => {
  const t = useT(lang);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  const [editingMsg, setEditingMsg] = useState<MessageItem | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [avatarViewerOpen, setAvatarViewerOpen] = useState(false);
  const [activeMenuMsgId, setActiveMenuMsgId] = useState<number | null>(null);

  // Telegram-benchmark features
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<MessageItem | null>(null);
  const [silentMode, setSilentMode] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleTime, setScheduleTime] = useState('');
  const [activeTopic, setActiveTopic] = useState<string>('all');
  const [topicInput, setTopicInput] = useState('');
  const [contactPickerOpen, setContactPickerOpen] = useState(false);
  const [contactsList, setContactsList] = useState<ContactItem[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    setText(chat?.draftText || '');
    setReplyTo(null);
    setEditingMsg(null);
    setSearchOpen(false);
    setSearchQuery('');
    setActiveMenuMsgId(null);
    setSelectMode(false);
    setSelectedIds([]);
    setActiveTopic('all');
    setTopicInput('');
    setErrorBanner(null);
  }, [chat?.id]);

  useEffect(() => {
    if (!hasMoreMessages) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, chat?.id]);

  useEffect(() => {
    if (chat?.type === 'channel' && messages.length > 0) {
      const ids = messages.slice(-20).map((m) => m.id);
      apiFetch(`/api/chats/${chat.id}/views`, {
        method: 'POST',
        body: JSON.stringify({ messageIds: ids }),
      }).catch(() => {});
    }
  }, [chat?.id, chat?.type, messages.length]);

  const topics = useMemo(() => {
    const set = new Set<string>();
    for (const m of messages) {
      if (m.topic) set.add(m.topic);
    }
    return Array.from(set);
  }, [messages]);

  const pinnedMsg = useMemo(
    () => [...messages].reverse().find((m) => m.isPinned && !m.isDeleted) || null,
    [messages],
  );

  const visibleMessages = useMemo(() => {
    let list = messages;
    if (activeTopic !== 'all') {
      list = list.filter((m) => m.topic === activeTopic);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((m) => {
        const displayBody = decryptedBodies[m.id] || m.body;
        return displayBody.toLowerCase().includes(q);
      });
    }
    return list;
  }, [messages, searchQuery, activeTopic, decryptedBodies]);

  const handleTextChange = (val: string) => {
    setText(val);
    onTyping(val.length > 0);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      onTyping(false);
    }, 1800);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    setErrorBanner(null);

    try {
      if (editingMsg) {
        await onEditMessage(editingMsg.id, clean);
        setEditingMsg(null);
        setText('');
        return;
      }

      setText('');
      onTyping(false);
      onSaveDraft('');
      const replyId = replyTo?.id ?? null;
      setReplyTo(null);
      const sched = scheduleOpen && scheduleTime ? new Date(scheduleTime).toISOString() : null;
      setScheduleOpen(false);
      setScheduleTime('');

      await onSendMessage({
        kind: 'text',
        body: clean,
        replyToId: replyId,
        topic: topicInput.trim() || (activeTopic !== 'all' ? activeTopic : null),
        isSilent: silentMode,
        scheduledAt: sched,
      });
    } catch (err: any) {
      setErrorBanner(err?.message || 'Xabar yuborishda xatolik');
    }
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setUploadProgress(0);
    setErrorBanner(null);
    try {
      const uploaded = await apiUpload(file, undefined, (pct) => setUploadProgress(pct));
      await onSendMessage({
        kind: uploaded.kind,
        body: text.trim(),
        replyToId: replyTo?.id ?? null,
        isSilent: silentMode,
        mediaUrl: uploaded.url,
        mediaMime: uploaded.mime,
        mediaName: uploaded.name,
        mediaSize: uploaded.size,
      });
      setText('');
      setReplyTo(null);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Faylni yuklashda xatolik');
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const openContactShare = async () => {
    setContactPickerOpen(true);
    const res = await apiFetch<{ contacts: ContactItem[] }>('/api/contacts');
    setContactsList(res.contacts);
  };

  const shareContact = async (c: ContactItem) => {
    setContactPickerOpen(false);
    await onSendMessage({
      kind: 'contact',
      body: JSON.stringify({
        displayName: c.displayName,
        username: c.username,
        phone: c.phone,
        userId: c.contactUserId,
      }),
    });
  };

  const startVoiceRecord = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (blob.size > 200) {
          setUploading(true);
          try {
            const uploaded = await apiUpload(blob, `voice-${Date.now()}.webm`);
            await onSendMessage({
              kind: 'voice',
              body: '',
              isSilent: silentMode,
              mediaUrl: uploaded.url,
              mediaMime: uploaded.mime,
              mediaName: uploaded.name,
              mediaSize: uploaded.size,
              mediaDurationSec: recordSeconds || 1,
            });
          } finally {
            setUploading(false);
          }
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      console.error('Microphone access denied:', err);
    }
  };

  const stopVoiceRecord = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const toggleSelectId = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  if (!chat) {
    return (
      <main className="flex-1 hidden md:flex flex-col items-center justify-center bg-white dark:bg-[#0a0a1e] chat-canvas-pattern p-8 text-center relative overflow-hidden">
        <RegionalBackdrop
          region={region || 'standard'}
          theme={theme}
          variant="canvas"
          className="absolute inset-0 z-0"
        />
        <div className="relative z-10 max-w-md p-8 rounded-3xl uz-glass space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl neon-gradient flex items-center justify-center">
            <Send className="w-7 h-7 text-white -translate-x-0.5" />
          </div>
          <h2 className="font-display text-2xl font-bold text-[#20263A] dark:text-white">
            UzMessenger ish maydoni
          </h2>
          <p className="text-sm text-[#737D94] dark:text-slate-400 leading-relaxed">
            Suhbatni boshlash uchun chap paneldan biror chatni tanlang yoki yangi suhbat, guruh yoʻki kanal yarating.
          </p>
        </div>
      </main>
    );
  }

  const canPost =
    chat.type !== 'channel' ||
    ['owner', 'admin', 'moderator'].includes(chat.memberRole);

  const formatMsgTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });

  const formatDateDivider = (iso: string) => {
    const d = new Date(iso);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return 'Bugun';
    return d.toLocaleDateString('uz-UZ', { day: 'numeric', month: 'long' });
  };

  const subtitle = typingUsers.length > 0
    ? `${typingUsers.join(', ')} ${t.typing}`
    : chat.type === 'direct'
      ? chat.peer?.isOnline
        ? t.online
        : chat.peer?.lastSeenAt
          ? `Oxirgi faollik: ${new Date(chat.peer.lastSeenAt).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}`
          : t.offline
      : `${chat.memberCount} aʼzo · ${chat.type === 'channel' ? 'Kanal' : 'Guruh'}${chat.slowModeSec > 0 ? ` · Sekin rejim (${chat.slowModeSec}s)` : ''}`;

  const firstUnreadIndex =
    chat.unreadCount > 0 ? Math.max(0, visibleMessages.length - chat.unreadCount) : -1;

  return (
    <main className="flex-1 flex flex-col h-full bg-white dark:bg-[#0a0a1e] chat-canvas-pattern relative overflow-hidden">
      <RegionalBackdrop
        region={region || 'standard'}
        theme={theme}
        variant="canvas"
        className="absolute inset-0 z-0"
      />

      {/* Header */}
      <header className="relative z-20 px-4 md:px-6 py-3.5 bg-white/85 dark:bg-[#111129]/88 backdrop-blur-md border-b border-[#DCE2EF] dark:border-white/[0.07] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="md:hidden p-2 -ml-2 rounded-lg text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <Avatar
            src={chat.avatarUrl}
            name={chat.title}
            type={chat.type}
            isOnline={chat.peer?.isOnline}
            onClick={() => setAvatarViewerOpen(true)}
          />
          <button
            type="button"
            onClick={onOpenChatInfo}
            className="text-left min-w-0 cursor-pointer"
          >
            <h2 className="font-display font-semibold text-base text-[#20263A] dark:text-white truncate flex items-center gap-1.5">
              {chat.isEncrypted && <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
              <span className="truncate">{chat.title}</span>
            </h2>
            <p
              className={`text-xs truncate ${
                typingUsers.length > 0 || chat.peer?.isOnline
                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                  : 'text-[#737D94] dark:text-slate-400'
              }`}
            >
              {subtitle}
            </p>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {chat.isEncrypted && (
            <button
              type="button"
              onClick={onOpenSafetyVerify}
              title="E2EE kalit barmoq izini tekshirish"
              className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSelectMode((s) => !s);
              setSelectedIds([]);
            }}
            title={t.selectMessages}
            className={`p-2.5 rounded-xl transition-colors cursor-pointer ${
              selectMode
                ? 'neon-gradient text-white'
                : 'text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A]'
            }`}
          >
            <CheckSquare className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onStartCall('audio')}
            title="Audio qoʻngʻiroq"
            className="p-2.5 rounded-xl text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#5578FF] dark:hover:text-white transition-colors cursor-pointer"
          >
            <Phone className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onStartCall('video')}
            title="Video qoʻngʻiroq"
            className="p-2.5 rounded-xl text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#5578FF] dark:hover:text-white transition-colors cursor-pointer"
          >
            <Video className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSearchOpen((s) => !s)}
            title="Xabarlardan qidirish"
            className={`p-2.5 rounded-xl transition-colors cursor-pointer ${
              searchOpen
                ? 'neon-gradient text-white'
                : 'text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A]'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenChatInfo}
            title="Chat maʼlumotlari va media"
            className="p-2.5 rounded-xl text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A] transition-colors cursor-pointer"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Group Topics Bar (when topics exist) */}
      {chat.type === 'group' && topics.length > 0 && (
        <div className="relative z-10 px-4 md:px-6 py-2 bg-[#F5F6FA]/90 dark:bg-[#131330]/90 backdrop-blur-sm border-b border-[#DCE2EF] dark:border-white/[0.06] flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTopic('all')}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer shrink-0 ${
              activeTopic === 'all'
                ? 'neon-gradient text-white'
                : 'bg-[#E9EDF6] dark:bg-white/[0.05] text-[#20263A] dark:text-slate-300 hover:bg-[#E4E9F5]'
            }`}
          >
            Barcha mavzular
          </button>
          {topics.map((tp) => (
            <button
              key={tp}
              type="button"
              onClick={() => setActiveTopic(tp)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                activeTopic === tp
                  ? 'neon-gradient text-white'
                  : 'bg-[#E9EDF6] dark:bg-white/[0.05] text-[#20263A] dark:text-slate-300 hover:bg-[#E4E9F5]'
              }`}
            >
              <Hash className="w-3 h-3" />
              <span>{tp}</span>
            </button>
          ))}
        </div>
      )}

      {/* Search bar inside thread */}
      {searchOpen && (
        <div className="relative z-10 px-4 md:px-6 py-2.5 bg-[#F5F6FA]/95 dark:bg-[#141432] border-b border-[#DCE2EF] dark:border-white/[0.07] flex items-center gap-2">
          <Search className="w-4 h-4 text-[#737D94]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Suhbat ichida qidirish..."
            autoFocus
            className="flex-1 bg-transparent text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs text-[#737D94] hover:text-[#20263A] dark:hover:text-white cursor-pointer"
            >
              Tozalash
            </button>
          )}
        </div>
      )}

      {/* Bulk Select Action Bar */}
      {selectMode && selectedIds.length > 0 && (
        <div className="relative z-10 px-4 md:px-6 py-2.5 neon-gradient text-white flex items-center justify-between text-xs">
          <span className="font-semibold">{selectedIds.length} ta xabar tanlandi</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const chosen = messages.filter((m) => selectedIds.includes(m.id));
                onBulkForward(chosen);
                setSelectMode(false);
                setSelectedIds([]);
              }}
              className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Forward className="w-3.5 h-3.5" />
              <span>Yoʻnaltirish</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                for (const id of selectedIds) {
                  await onDeleteMessage(id, 'me');
                }
                setSelectMode(false);
                setSelectedIds([]);
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-600 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Mendan oʻchirish</span>
            </button>
          </div>
        </div>
      )}

      {/* Pinned Banner */}
      {pinnedMsg && (
        <div className="relative z-10 px-4 md:px-6 py-2 bg-[#ECEFF7]/90 dark:bg-[#19183e]/95 backdrop-blur-sm border-b border-[#DCE2EF] dark:border-indigo-500/20 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Pin className="w-3.5 h-3.5 text-[#5578FF] dark:text-indigo-400 shrink-0" />
            <span className="font-semibold text-[#5578FF] dark:text-indigo-300 shrink-0">
              Mahkamlangan xabar:
            </span>
            <span className="text-[#20263A] dark:text-slate-200 truncate">
              {decryptedBodies[pinnedMsg.id] || pinnedMsg.body || pinnedMsg.mediaName || 'Media fayl'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onPinMessage(pinnedMsg.id)}
            className="text-[#737D94] hover:text-[#20263A] dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Error Banner */}
      {errorBanner && (
        <div className="relative z-10 px-4 md:px-6 py-2 bg-rose-500/15 border-b border-rose-500/30 text-xs text-rose-500 flex items-center justify-between">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Message List */}
      <div
        className={`relative z-10 flex-1 overflow-y-auto px-4 md:px-8 ${
          density === 'compact' ? 'py-3 space-y-1.5' : 'py-6 space-y-3'
        }`}
      >
        {hasMoreMessages && !loading && (
          <div className="flex justify-center pb-2">
            <button
              type="button"
              onClick={onLoadOlder}
              className="px-4 py-1.5 rounded-full bg-[#E9EDF6] dark:bg-[#1a1a3d] border border-[#DCE2EF] dark:border-white/10 text-xs font-medium text-[#5578FF] dark:text-indigo-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
            >
              {t.loadOlder}
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className={`h-14 w-64 rounded-2xl bg-[#E9EDF6] dark:bg-white/[0.05] animate-pulse ${
                  i % 2 === 0 ? 'ml-auto' : ''
                }`}
              />
            ))}
          </div>
        ) : visibleMessages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-[#737D94] dark:text-slate-400">
            {t.noMessages}
          </div>
        ) : (
          visibleMessages.map((msg, idx) => {
            const prev = visibleMessages[idx - 1];
            const showDate =
              !prev ||
              new Date(prev.createdAt).toDateString() !==
                new Date(msg.createdAt).toDateString();

            if (msg.kind === 'system') {
              return (
                <div key={msg.id} className="text-center py-2">
                  <span className="px-3 py-1 rounded-full bg-[#F5F6FA]/90 dark:bg-white/[0.04] text-xs text-[#737D94] dark:text-slate-400 border border-[#DCE2EF] dark:border-transparent">
                    {msg.body}
                  </span>
                </div>
              );
            }

            const isOwn = msg.senderId === currentUser.id;
            const menuOpen = activeMenuMsgId === msg.id;
            const isSelected = selectedIds.includes(msg.id);
            const displayText = msg.isEncryptedPayload
              ? decryptedBodies[msg.id] || 'Shifr ochilmoqda...'
              : msg.body;

            let parsedLink: { url: string; host: string } | null = null;
            if (msg.linkPreviewJson) {
              try {
                parsedLink = JSON.parse(msg.linkPreviewJson);
              } catch {}
            }

            let sharedContact: {
              displayName: string;
              username?: string;
              phone?: string;
            } | null = null;
            if (msg.kind === 'contact') {
              try {
                sharedContact = JSON.parse(msg.body);
              } catch {}
            }

            return (
              <React.Fragment key={msg.id}>
                {showDate && (
                  <div className="flex justify-center py-2">
                    <span className="px-3.5 py-1 rounded-full text-xs font-medium bg-[#F5F6FA]/95 dark:bg-[#191939] text-[#737D94] dark:text-slate-300 border border-[#DCE2EF] dark:border-white/[0.06] shadow-xs backdrop-blur-sm">
                      {formatDateDivider(msg.createdAt)}
                    </span>
                  </div>
                )}

                {idx === firstUnreadIndex && firstUnreadIndex > 0 && (
                  <div className="flex items-center gap-3 py-2">
                    <div className="flex-1 h-px bg-[#5578FF]/30" />
                    <span className="text-[11px] font-semibold text-[#5578FF] dark:text-indigo-300">
                      Oʻqilmagan xabarlar
                    </span>
                    <div className="flex-1 h-px bg-[#5578FF]/30" />
                  </div>
                )}

                <div
                  onClick={() => selectMode && toggleSelectId(msg.id)}
                  className={`group flex items-end gap-2 ${
                    isOwn ? 'justify-end' : 'justify-start'
                  } ${selectMode ? 'cursor-pointer' : ''} ${
                    isSelected ? 'bg-[#5578FF]/10 rounded-xl p-1 -mx-1' : ''
                  }`}
                >
                  {selectMode && (
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      className="mb-2 accent-[#5578FF]"
                    />
                  )}

                  {!isOwn && chat.type === 'group' && (
                    <Avatar
                      src={msg.senderAvatar}
                      name={msg.senderName || 'U'}
                      size="sm"
                    />
                  )}

                  <div
                    className={`relative max-w-[82%] md:max-w-[66%] rounded-2xl ${
                      density === 'compact' ? 'px-3 py-1.5' : 'px-4 py-2.5'
                    } ${
                      isOwn
                        ? 'neon-gradient text-white rounded-br-md'
                        : 'bg-[#E9EDF6] dark:bg-[#1b1b3b] text-[#20263A] dark:text-slate-100 border border-[#DCE2EF] dark:border-white/[0.06] shadow-[0_2px_10px_-6px_rgba(32,38,58,0.14)] rounded-bl-md'
                    }`}
                  >
                    {!isOwn && chat.type === 'group' && msg.senderName && (
                      <div className="text-xs font-semibold text-[#5578FF] dark:text-indigo-300 mb-1 flex items-center gap-2">
                        <span>{msg.senderName}</span>
                        {msg.topic && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#5578FF]/15 text-[#5578FF] dark:text-indigo-300">
                            #{msg.topic}
                          </span>
                        )}
                      </div>
                    )}

                    {msg.isScheduledPending && (
                      <div className="text-[10px] mb-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-400/20 text-amber-200">
                        <Clock className="w-3 h-3" />
                        <span>
                          Rejalashtirilgan:{' '}
                          {msg.scheduledAt
                            ? new Date(msg.scheduledAt).toLocaleString('uz-UZ')
                            : ''}
                        </span>
                      </div>
                    )}

                    {msg.forwardedFromChatId && (
                      <div
                        className={`text-[11px] mb-1 flex items-center gap-1 ${
                          isOwn ? 'text-indigo-100/80' : 'text-[#737D94]'
                        }`}
                      >
                        <Forward className="w-3 h-3" />
                        <span>Yoʻnaltirilgan xabar</span>
                      </div>
                    )}

                    {msg.replyTo && (
                      <div
                        className={`mb-2 px-3 py-1.5 rounded-xl text-xs ${
                          isOwn
                            ? 'bg-white/15 text-white/90'
                            : 'bg-white/80 dark:bg-white/[0.06] text-[#20263A] dark:text-slate-300 border border-[#DCE2EF]/70 dark:border-transparent'
                        }`}
                      >
                        <div className="font-semibold text-[#5578FF] dark:text-inherit">{msg.replyTo.senderName}</div>
                        <div className="truncate opacity-85">
                          {decryptedBodies[msg.replyTo.id] || msg.replyTo.body}
                        </div>
                      </div>
                    )}

                    {/* Contact Card */}
                    {sharedContact && (
                      <div
                        className={`mb-1 flex items-center gap-3 p-2.5 rounded-xl ${
                          isOwn
                            ? 'bg-white/15'
                            : 'bg-white/80 dark:bg-white/[0.06] border border-[#DCE2EF]/70 dark:border-transparent'
                        }`}
                      >
                        <div className="w-9 h-9 rounded-full bg-[#5578FF]/20 text-[#5578FF] dark:text-indigo-300 flex items-center justify-center">
                          <UserIcon className="w-4 h-4" />
                        </div>
                        <div className="text-xs">
                          <div className="font-semibold">{sharedContact.displayName}</div>
                          <div className="opacity-80">
                            {sharedContact.username ? `@${sharedContact.username}` : ''}{' '}
                            {sharedContact.phone || ''}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Media Attachments */}
                    {!msg.isDeleted && msg.kind === 'image' && msg.mediaUrl && (
                      <button
                        type="button"
                        onClick={() => setLightboxUrl(msg.mediaUrl)}
                        className="block mb-2 rounded-xl overflow-hidden cursor-zoom-in"
                      >
                        <img
                          src={msg.mediaUrl}
                          alt={msg.mediaName || 'Rasm'}
                          referrerPolicy="no-referrer"
                          className="max-h-72 w-full object-cover rounded-xl"
                        />
                      </button>
                    )}

                    {!msg.isDeleted && msg.kind === 'video' && msg.mediaUrl && (
                      <video
                        src={msg.mediaUrl}
                        controls
                        className="max-h-72 rounded-xl mb-2 w-full"
                      />
                    )}

                    {!msg.isDeleted &&
                      (msg.kind === 'voice' || msg.kind === 'audio') &&
                      msg.mediaUrl && (
                        <div className="mb-1.5 flex items-center gap-2">
                          <audio src={msg.mediaUrl} controls className="h-9 max-w-[240px]" />
                        </div>
                      )}

                    {!msg.isDeleted && msg.kind === 'document' && msg.mediaUrl && (
                      <a
                        href={msg.mediaUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={`mb-2 flex items-center gap-2.5 p-2.5 rounded-xl text-xs ${
                          isOwn
                            ? 'bg-white/15 hover:bg-white/20 text-white'
                            : 'bg-white/85 dark:bg-white/[0.06] hover:bg-white dark:hover:bg-white/10 border border-[#DCE2EF]/70 dark:border-transparent'
                        }`}
                      >
                        <FileText className="w-4 h-4 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium truncate">
                            {msg.mediaName || 'Hujjat'}
                          </div>
                          {msg.mediaSize && (
                            <div className="opacity-75 font-mono-num">
                              {Math.round(msg.mediaSize / 1024)} KB
                            </div>
                          )}
                        </div>
                      </a>
                    )}

                    {msg.kind !== 'contact' && displayText && (
                      <p
                        className={`text-sm leading-relaxed whitespace-pre-wrap break-words ${
                          msg.isDeleted ? 'italic opacity-70' : ''
                        }`}
                      >
                        {displayText}
                      </p>
                    )}

                    {parsedLink && !msg.isDeleted && (
                      <a
                        href={parsedLink.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`mt-2 flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs ${
                          isOwn
                            ? 'bg-white/15 text-white'
                            : 'bg-white/85 dark:bg-white/[0.06] text-[#5578FF] dark:text-indigo-300 border border-[#DCE2EF]/70 dark:border-transparent'
                        }`}
                      >
                        <span className="truncate font-medium">{parsedLink.host}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    )}

                    {/* Reactions */}
                    {msg.reactions.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {msg.reactions.map((r) => {
                          const reacted = r.userIds.includes(currentUser.id);
                          return (
                            <button
                              key={r.emoji}
                              type="button"
                              onClick={() => onReactMessage(msg.id, r.emoji)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs cursor-pointer transition-colors ${
                                reacted
                                  ? 'bg-[#5578FF]/25 ring-1 ring-[#5578FF]/50'
                                  : isOwn
                                    ? 'bg-white/15 hover:bg-white/25'
                                    : 'bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20'
                              }`}
                            >
                              <span>{r.emoji}</span>
                              <span className="font-mono-num text-[11px]">{r.count}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Channel Comments Trigger */}
                    {chat.type === 'channel' && !msg.isDeleted && (
                      <button
                        type="button"
                        onClick={() => onOpenComments(msg)}
                        className={`mt-2 pt-1.5 border-t w-full flex items-center justify-between text-xs cursor-pointer ${
                          isOwn
                            ? 'border-white/15 text-indigo-100 hover:text-white'
                            : 'border-[#DCE2EF] dark:border-white/10 text-[#5578FF] dark:text-indigo-300'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{t.comments}</span>
                        </span>
                        <span className="font-mono-num">{msg.commentsCount || 0}</span>
                      </button>
                    )}

                    {/* Metadata footer */}
                    <div
                      className={`mt-1 flex items-center justify-end gap-1.5 text-[11px] font-mono-num ${
                        isOwn ? 'text-indigo-100/85' : 'text-[#737D94] dark:text-slate-400'
                      }`}
                    >
                      {msg.isEncryptedPayload && <Lock className="w-3 h-3" />}
                      {msg.isSilent && <BellOff className="w-3 h-3" />}
                      {chat.type === 'channel' && (
                        <span className="inline-flex items-center gap-0.5 mr-1">
                          <Eye className="w-3 h-3" />
                          <span>{msg.viewsCount || 1}</span>
                        </span>
                      )}
                      {msg.isEdited && !msg.isDeleted && <span>tahrirlangan</span>}
                      <span>{formatMsgTime(msg.createdAt)}</span>
                      {isOwn &&
                        (msg.deliveryStatus === 'read' ? (
                          <CheckCheck className="w-3.5 h-3.5 text-sky-200" />
                        ) : msg.deliveryStatus === 'delivered' ? (
                          <CheckCheck className="w-3.5 h-3.5 opacity-80" />
                        ) : (
                          <Check className="w-3.5 h-3.5 opacity-80" />
                        ))}
                    </div>

                    {/* Hover Quick Actions */}
                    {!msg.isDeleted && !selectMode && (
                      <div
                        className={`absolute top-1 ${
                          isOwn ? '-left-9' : '-right-9'
                        } opacity-0 group-hover:opacity-100 transition-opacity`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setActiveMenuMsgId(menuOpen ? null : msg.id)
                          }
                          className="p-1.5 rounded-lg bg-white dark:bg-[#1f1f44] border border-[#DCE2EF] dark:border-white/10 text-[#737D94] dark:text-slate-200 hover:text-[#20263A] shadow-md cursor-pointer"
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {menuOpen && (
                      <div
                        className={`absolute z-30 top-8 ${
                          isOwn ? 'right-0' : 'left-0'
                        } w-52 rounded-xl uz-glass p-1.5 space-y-1 text-[#20263A] dark:text-slate-100`}
                      >
                        <div className="flex items-center justify-between px-1.5 py-1 border-b border-[#DCE2EF] dark:border-white/10">
                          {QUICK_EMOJIS.slice(0, 5).map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => {
                                onReactMessage(msg.id, em);
                                setActiveMenuMsgId(null);
                              }}
                              className="hover:scale-125 transition-transform text-sm cursor-pointer"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTo(msg);
                            setActiveMenuMsgId(null);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          <Reply className="w-3.5 h-3.5 text-[#5578FF]" />
                          <span>{t.reply}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onForwardMessage(msg);
                            setActiveMenuMsgId(null);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          <Forward className="w-3.5 h-3.5 text-[#5578FF]" />
                          <span>{t.forward}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onPinMessage(msg.id);
                            setActiveMenuMsgId(null);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          <Pin className="w-3.5 h-3.5 text-[#5578FF]" />
                          <span>{msg.isPinned ? 'Boʻshatish' : t.pin}</span>
                        </button>
                        {isOwn && msg.kind === 'text' && !msg.isEncryptedPayload && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsg(msg);
                              setText(msg.body);
                              setActiveMenuMsgId(null);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#5578FF]" />
                            <span>{t.edit}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(msg);
                            setActiveMenuMsgId(null);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t.delete}</span>
                        </button>
                        {!isOwn && (
                          <button
                            type="button"
                            onClick={() => {
                              onReportMessage(msg);
                              setActiveMenuMsgId(null);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-amber-500 hover:bg-amber-500/10 cursor-pointer"
                          >
                            <span>{t.report}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Upload Progress Indicator */}
      {uploading && uploadProgress > 0 && (
        <div className="relative z-10 mx-4 md:mx-6 mb-2">
          <div className="h-1.5 rounded-full bg-[#DCE2EF] dark:bg-white/10 overflow-hidden">
            <div
              className="h-full neon-gradient transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Schedule Picker Bar */}
      {scheduleOpen && (
        <div className="relative z-10 mx-4 md:mx-6 mb-2 px-4 py-2 rounded-xl uz-glass flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-[#5578FF] dark:text-indigo-300 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>Rejalashtirilgan vaqt:</span>
          </span>
          <div className="flex items-center gap-2">
            <input
              type="datetime-local"
              value={scheduleTime}
              onChange={(e) => setScheduleTime(e.target.value)}
              className="px-2.5 py-1 rounded-lg bg-[#E9EDF6] dark:bg-[#22224d] text-[#20263A] dark:text-white border border-[#DCE2EF] dark:border-transparent"
            />
            <button
              type="button"
              onClick={() => {
                setScheduleOpen(false);
                setScheduleTime('');
              }}
              className="p-1 text-[#737D94] hover:text-rose-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Reply / Edit Banner */}
      {(replyTo || editingMsg) && (
        <div className="relative z-10 mx-4 md:mx-6 mb-2 px-4 py-2 rounded-xl uz-glass flex items-center justify-between gap-3 text-xs">
          <div className="min-w-0">
            <span className="font-semibold text-[#5578FF] dark:text-indigo-300">
              {editingMsg
                ? 'Xabarni tahrirlash'
                : `${replyTo?.senderName || 'Foydalanuvchi'} ga javob`}
            </span>
            <p className="text-[#737D94] dark:text-slate-400 truncate">
              {editingMsg
                ? editingMsg.body
                : (replyTo && (decryptedBodies[replyTo.id] || replyTo.body)) || 'Media'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setReplyTo(null);
              setEditingMsg(null);
              if (editingMsg) setText('');
            }}
            className="p-1 text-[#737D94] hover:text-[#20263A] dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Composer */}
      <footer className="relative z-20 p-3 md:px-6 md:pb-5 pt-2">
        {!canPost ? (
          <div className="py-3 px-4 rounded-2xl bg-[#E9EDF6]/90 dark:bg-[#131331] backdrop-blur-md border border-[#DCE2EF] dark:border-white/[0.07] text-center text-xs text-[#737D94] dark:text-slate-400">
            {t.channelReadOnly}
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="relative flex items-center gap-1.5 p-2 rounded-2xl bg-[#F5F6FA]/95 dark:bg-[#131331] backdrop-blur-md border border-[#DCE2EF] dark:border-white/[0.08] shadow-[0_12px_32px_-12px_rgba(32,38,58,0.14)] dark:shadow-black/30"
          >
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowEmojiPicker((s) => !s)}
                className="p-2 rounded-xl text-[#737D94] dark:text-slate-400 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A] transition-colors cursor-pointer"
              >
                <Smile className="w-5 h-5" />
              </button>
              {showEmojiPicker && (
                <div className="absolute bottom-14 left-0 p-2 rounded-xl uz-glass flex items-center gap-2 z-20">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setText((prev) => prev + em);
                        setShowEmojiPicker(false);
                      }}
                      className="text-lg hover:scale-125 transition-transform cursor-pointer"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {chat.type === 'group' && (
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder="#mavzu"
                className="hidden sm:block w-20 px-2.5 py-1.5 rounded-xl bg-white dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-transparent text-xs text-[#20263A] dark:text-slate-200 focus:outline-none"
              />
            )}

            {recording ? (
              <div className="flex-1 flex items-center justify-between px-3 py-1.5 rounded-xl bg-rose-500/10 text-rose-500 text-sm">
                <span className="font-medium flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                  Ovoz yozilmoqda...
                </span>
                <span className="font-mono-num">{recordSeconds}s</span>
              </div>
            ) : (
              <input
                type="text"
                value={text}
                onChange={(e) => handleTextChange(e.target.value)}
                onBlur={() => {
                  if (!editingMsg) onSaveDraft(text);
                }}
                placeholder={
                  uploading
                    ? 'Fayl yuklanmoqda...'
                    : chat.isEncrypted
                      ? 'E2EE shifrlangan xabar yozing...'
                      : t.typeMessage
                }
                disabled={uploading}
                className="flex-1 bg-white dark:bg-transparent px-3.5 py-2 rounded-xl border border-[#DCE2EF]/80 dark:border-transparent text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/30 dark:focus:ring-0"
              />
            )}

            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={handleFilePicked}
            />
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={handleFilePicked}
            />

            <button
              type="button"
              onClick={() => setSilentMode((s) => !s)}
              title={t.silentSend}
              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                silentMode
                  ? 'bg-[#5578FF]/15 text-[#5578FF]'
                  : 'text-[#737D94] dark:text-slate-400 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A]'
              }`}
            >
              <BellOff className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setScheduleOpen((s) => !s)}
              title={t.scheduleSend}
              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                scheduleOpen
                  ? 'bg-[#5578FF]/15 text-[#5578FF]'
                  : 'text-[#737D94] dark:text-slate-400 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A]'
              }`}
            >
              <Clock className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={openContactShare}
              title="Kontakt ulashish"
              className="hidden sm:inline-flex p-2 rounded-xl text-[#737D94] dark:text-slate-400 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A] transition-colors cursor-pointer"
            >
              <UserIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || recording}
              title="Fayl biriktirish"
              className="p-2 rounded-xl text-[#737D94] dark:text-slate-400 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A] transition-colors cursor-pointer"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={uploading || recording}
              title="Rasm yoki video"
              className="p-2 rounded-xl text-[#737D94] dark:text-slate-400 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A] transition-colors cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
            </button>

            {text.trim() ? (
              <button
                type="submit"
                disabled={uploading}
                className="p-3 rounded-xl neon-gradient text-white hover:brightness-105 transition-all cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            ) : recording ? (
              <button
                type="button"
                onClick={stopVoiceRecord}
                title={t.stopRecord}
                className="p-3 rounded-xl bg-rose-600 text-white shadow-md hover:bg-rose-700 transition-colors cursor-pointer"
              >
                <Square className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={startVoiceRecord}
                title={t.voiceRecord}
                className="p-3 rounded-xl neon-gradient text-white hover:brightness-105 transition-all cursor-pointer"
              >
                <Mic className="w-4 h-4" />
              </button>
            )}
          </form>
        )}
      </footer>

      {/* Delete Scope Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-[#20263A]/45 dark:bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl uz-glass p-5 space-y-4">
            <h4 className="font-display font-bold text-base text-[#20263A] dark:text-white">
              Xabarni oʻchirish
            </h4>
            <p className="text-xs text-[#737D94] dark:text-slate-400">
              Ushbu xabarni faqat oʻzingizdan yashirishingiz yoki barcha uchun oʻchirishingiz mumkin.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onDeleteMessage(deleteTarget.id, 'me');
                  setDeleteTarget(null);
                }}
                className="w-full py-2.5 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.06] hover:bg-[#E4E9F5] text-xs font-semibold text-[#20263A] dark:text-white cursor-pointer"
              >
                {t.deleteForMe}
              </button>
              {(deleteTarget.senderId === currentUser.id ||
                ['owner', 'admin', 'moderator'].includes(chat.memberRole)) && (
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteMessage(deleteTarget.id, 'everyone');
                    setDeleteTarget(null);
                  }}
                  className="w-full py-2.5 rounded-xl bg-rose-600 text-xs font-semibold text-white cursor-pointer"
                >
                  {t.deleteForEveryone}
                </button>
              )}
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="w-full py-2 text-xs text-[#737D94] cursor-pointer"
              >
                {t.cancel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share Contact Picker */}
      {contactPickerOpen && (
        <div className="fixed inset-0 z-50 bg-[#20263A]/45 dark:bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl uz-glass p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-display font-bold text-sm text-[#20263A] dark:text-white">
                Kontakt ulashish
              </h4>
              <button type="button" onClick={() => setContactPickerOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4 text-[#737D94]" />
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-1.5">
              {contactsList.length === 0 ? (
                <p className="text-xs text-[#737D94] py-4 text-center">Kontaktlar topilmadi</p>
              ) : (
                contactsList.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => shareContact(c)}
                    className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-[#E4E9F5] dark:hover:bg-white/[0.06] text-left text-xs cursor-pointer"
                  >
                    <Avatar src={c.avatarUrl} name={c.displayName} size="sm" />
                    <div>
                      <div className="font-semibold text-[#20263A] dark:text-white">
                        {c.displayName}
                      </div>
                      <div className="text-[#737D94]">@{c.username}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={lightboxUrl}
            alt="Kattalashtirilgan rasm"
            referrerPolicy="no-referrer"
            className="max-h-[90vh] max-w-[92vw] rounded-2xl object-contain"
          />
        </div>
      )}

      {avatarViewerOpen && (
        <AvatarViewerModal
          src={chat.avatarUrl}
          name={chat.title}
          subtitle={subtitle}
          type={chat.type}
          onClose={() => setAvatarViewerOpen(false)}
        />
      )}
    </main>
  );
};
