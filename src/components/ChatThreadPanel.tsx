import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  BarChart2,
  BellOff,
  BellRing,
  Bookmark,
  Check,
  CheckCheck,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Edit3,
  Eraser,
  ExternalLink,
  Eye,
  FileText,
  Forward,
  Hash,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Mic,
  MoreVertical,
  PanelRight,
  Paperclip,
  Pause,
  Phone,
  Pin,
  Play,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Square,
  Sticker,
  Trash2,
  User as UserIcon,
  Video,
  VolumeX,
  X,
  XCircle,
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
import { UZ_STICKERS, parseStickerBody, type UzSticker } from '../data/stickers.ts';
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
  infoOpen?: boolean;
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
  onVotePoll: (id: number, optionIndex: number) => Promise<void>;
  onPublishScheduled: (id: number) => Promise<void>;
  onOpenPollCreator: () => void;
  onClearChatHistory: () => Promise<void>;
  onToggleMuteChat: () => Promise<void>;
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

const QUICK_EMOJIS = ['👍', '❤️', '🔥', '😂', '👏', '🎉', '🙏'];
const PICKER_EMOJIS = [
  '😀', '😂', '🥰', '😍', '🤩', '😎', '🤔', '😅',
  '🙏', '👍', '👎', '👏', '🙌', '🤝', '🔥', '❤️',
  '💯', '🚀', '✨', '🎉', '🇺🇿', '☕', '📌', '✅',
];

const WAVE_BARS = [
  35, 65, 48, 85, 92, 55, 40, 72, 95, 60, 44, 78,
  88, 52, 36, 68, 90, 74, 46, 82, 62, 42, 70, 45,
];

const VoicePlayerBubble: React.FC<{
  src: string;
  durationSec?: number | null;
  isOwn: boolean;
}> = ({ src, durationSec, isOwn }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [totalSec, setTotalSec] = useState(durationSec || 0);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTime = () => {
      if (el.duration && Number.isFinite(el.duration)) {
        setTotalSec(Math.round(el.duration));
        setProgress(el.currentTime / el.duration);
      }
    };
    const onEnded = () => {
      setPlaying(false);
      setProgress(0);
    };
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('ended', onEnded);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('ended', onEnded);
    };
  }, [src]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.playbackRate = speed;
      el.play().catch(() => {});
      setPlaying(true);
    }
  };

  const cycleSpeed = () => {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const fmt = (sec: number) => {
    const s = Math.max(0, Math.round(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${rem.toString().padStart(2, '0')}`;
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[215px] sm:min-w-[250px] py-0.5">
      <audio ref={audioRef} src={src} preload="metadata" />
      <button
        type="button"
        onClick={togglePlay}
        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95 ${
          isOwn
            ? 'bg-white text-[#5578FF]'
            : 'neon-gradient text-white'
        }`}
      >
        {playing ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current translate-x-0.5" />
        )}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-end gap-[2px] h-6">
          {WAVE_BARS.map((h, i) => {
            const active = i / WAVE_BARS.length <= progress;
            return (
              <span
                key={i}
                style={{ height: `${h}%` }}
                className={`w-[3px] rounded-full transition-colors ${
                  active
                    ? isOwn
                      ? 'bg-white'
                      : 'bg-[#5578FF]'
                    : isOwn
                      ? 'bg-white/35'
                      : 'bg-[#737D94]/35 dark:bg-white/20'
                }`}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono-num opacity-85">
          <span>{fmt(totalSec)}</span>
          <button
            type="button"
            onClick={cycleSpeed}
            className={`px-1.5 py-0.2 rounded font-semibold cursor-pointer ${
              isOwn
                ? 'bg-white/20 text-white'
                : 'bg-[#5578FF]/15 text-[#5578FF] dark:text-sky-300'
            }`}
          >
            {speed}x
          </button>
        </div>
      </div>
    </div>
  );
};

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
  infoOpen = false,
  onBack,
  onLoadOlder,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onPinMessage,
  onReactMessage,
  onVotePoll,
  onPublishScheduled,
  onOpenPollCreator,
  onClearChatHistory,
  onToggleMuteChat,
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
  const [searchMatchIdx, setSearchMatchIdx] = useState(0);
  const [pickerTab, setPickerTab] = useState<'emoji' | 'sticker' | null>(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [scheduledDrawerOpen, setScheduledDrawerOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [avatarViewerOpen, setAvatarViewerOpen] = useState(false);
  const [activeMenuMsgId, setActiveMenuMsgId] = useState<number | null>(null);
  const [highlightMsgId, setHighlightMsgId] = useState<number | null>(null);
  const [pinnedIdx, setPinnedIdx] = useState(0);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<number | null>(null);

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

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const cancelRecordRef = useRef(false);

  useEffect(() => {
    setText(chat?.draftText || '');
    setReplyTo(null);
    setEditingMsg(null);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchMatchIdx(0);
    setActiveMenuMsgId(null);
    setSelectMode(false);
    setSelectedIds([]);
    setActiveTopic('all');
    setTopicInput('');
    setPickerTab(null);
    setAttachMenuOpen(false);
    setHeaderMenuOpen(false);
    setScheduledDrawerOpen(false);
    setPinnedIdx(0);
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

  // Auto-resize multiline composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 130)}px`;
  }, [text]);

  const jumpToMessage = (messageId: number) => {
    const el = scrollContainerRef.current?.querySelector(
      `[data-msg-id="${messageId}"]`,
    ) as HTMLElement | null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightMsgId(messageId);
      window.setTimeout(() => {
        setHighlightMsgId((prev) => (prev === messageId ? null : prev));
      }, 1700);
    }
  };

  const topics = useMemo(() => {
    const set = new Set<string>();
    for (const m of messages) {
      if (m.topic) set.add(m.topic);
    }
    return Array.from(set);
  }, [messages]);

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.isPinned && !m.isDeleted && !m.isScheduledPending),
    [messages],
  );

  const scheduledMessages = useMemo(
    () => messages.filter((m) => m.isScheduledPending && !m.isDeleted),
    [messages],
  );

  const regularMessages = useMemo(() => {
    let list = messages.filter((m) => !m.isScheduledPending);
    if (activeTopic !== 'all') {
      list = list.filter((m) => m.topic === activeTopic);
    }
    return list;
  }, [messages, activeTopic]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return regularMessages
      .filter((m) => {
        const displayBody = decryptedBodies[m.id] || m.body;
        return displayBody.toLowerCase().includes(q) || (m.mediaName || '').toLowerCase().includes(q);
      })
      .map((m) => m.id);
  }, [regularMessages, searchQuery, decryptedBodies]);

  useEffect(() => {
    if (searchMatches.length > 0) {
      const safeIdx = Math.min(searchMatchIdx, searchMatches.length - 1);
      jumpToMessage(searchMatches[safeIdx]);
    }
  }, [searchMatchIdx, searchQuery]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(distanceFromBottom > 240);
  };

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

  const handleSendSticker = async (sticker: UzSticker) => {
    setPickerTab(null);
    setErrorBanner(null);
    try {
      await onSendMessage({
        kind: 'sticker',
        body: JSON.stringify(sticker),
        replyToId: replyTo?.id ?? null,
        isSilent: silentMode,
      });
      setReplyTo(null);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Stiker yuborishda xatolik');
    }
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAttachMenuOpen(false);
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
    setAttachMenuOpen(false);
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
      cancelRecordRef.current = false;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (cancelRecordRef.current) return;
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
      setErrorBanner('Mikrofonga ruxsat berilmadi');
    }
  };

  const stopVoiceRecord = (discard = false) => {
    cancelRecordRef.current = discard;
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

  const applySchedulePreset = (minutesFromNow: number) => {
    const target = new Date(Date.now() + minutesFromNow * 60_000);
    const localIso = new Date(target.getTime() - target.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);
    setScheduleTime(localIso);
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
        <div className="relative z-10 px-6 py-4 rounded-full uz-glass text-sm font-medium text-[#20263A] dark:text-slate-200">
          Suhbat boshlash uchun chatni tanlang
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
    const yesterday = new Date(Date.now() - 86_400_000);
    if (d.toDateString() === today.toDateString()) return 'Bugun';
    if (d.toDateString() === yesterday.toDateString()) return 'Kecha';
    return d.toLocaleDateString('uz-UZ', { day: 'numeric', month: 'long' });
  };

  const subtitle = typingUsers.length > 0
    ? `${typingUsers.join(', ')} ${t.typing}`
    : chat.isSelfChat
      ? 'Shaxsiy bulut omboringiz'
      : chat.type === 'direct'
        ? chat.peer?.isOnline
          ? t.online
          : chat.peer?.lastSeenAt
            ? `oxirgi faollik ${new Date(chat.peer.lastSeenAt).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}`
            : t.offline
        : `${chat.memberCount} ${chat.type === 'channel' ? 'obunachi' : 'aʼzo'}${chat.slowModeSec > 0 ? ` · Sekin rejim (${chat.slowModeSec}s)` : ''}`;

  const firstUnreadIndex =
    chat.unreadCount > 0 ? Math.max(0, regularMessages.length - chat.unreadCount) : -1;

  const activePinned =
    pinnedMessages.length > 0
      ? pinnedMessages[pinnedIdx % pinnedMessages.length]
      : null;

  return (
    <main
      onClick={() => {
        if (activeMenuMsgId) setActiveMenuMsgId(null);
        if (attachMenuOpen) setAttachMenuOpen(false);
        if (headerMenuOpen) setHeaderMenuOpen(false);
      }}
      className="flex-1 flex flex-col h-full bg-white dark:bg-[#0a0a1e] chat-canvas-pattern relative overflow-hidden"
    >
      <RegionalBackdrop
        region={region || 'standard'}
        theme={theme}
        variant="canvas"
        className="absolute inset-0 z-0"
      />

      {/* Telegram-style Header */}
      <header className="relative z-20 px-4 md:px-5 py-2.5 bg-white/90 dark:bg-[#111129]/92 backdrop-blur-md border-b border-[#DCE2EF] dark:border-white/[0.07] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="md:hidden p-2 -ml-2 rounded-full text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          {chat.isSelfChat ? (
            <button
              type="button"
              onClick={onOpenChatInfo}
              className="w-10 h-10 rounded-full neon-gradient text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Bookmark className="w-5 h-5" />
            </button>
          ) : (
            <Avatar
              src={chat.avatarUrl}
              name={chat.title}
              type={chat.type}
              isOnline={chat.peer?.isOnline}
              onClick={() => setAvatarViewerOpen(true)}
            />
          )}
          <button
            type="button"
            onClick={onOpenChatInfo}
            className="text-left min-w-0 cursor-pointer"
          >
            <h2 className="font-display font-semibold text-[15px] text-[#20263A] dark:text-white truncate flex items-center gap-1.5">
              {chat.isEncrypted && <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
              <span className="truncate">{chat.title}</span>
              {chat.isMuted && <VolumeX className="w-3.5 h-3.5 text-[#737D94] shrink-0" />}
            </h2>
            <p
              className={`text-xs truncate ${
                typingUsers.length > 0 || chat.peer?.isOnline
                  ? 'text-[#5578FF] dark:text-sky-400 font-medium'
                  : 'text-[#737D94] dark:text-slate-400'
              }`}
            >
              {subtitle}
            </p>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0 relative">
          {chat.isEncrypted && (
            <button
              type="button"
              onClick={onOpenSafetyVerify}
              title="E2EE kalit barmoq izini tekshirish"
              className="p-2 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-[18px] h-[18px]" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setSearchOpen((s) => !s)}
            title="Xabarlardan qidirish"
            className={`p-2 rounded-full transition-colors cursor-pointer ${
              searchOpen
                ? 'neon-gradient text-white'
                : 'text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A]'
            }`}
          >
            <Search className="w-[18px] h-[18px]" />
          </button>

          {!chat.isSelfChat && chat.type !== 'channel' && (
            <>
              <button
                type="button"
                onClick={() => onStartCall('audio')}
                title="Audio qoʻngʻiroq"
                className="p-2 rounded-full text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#5578FF] dark:hover:text-white transition-colors cursor-pointer"
              >
                <Phone className="w-[18px] h-[18px]" />
              </button>
              <button
                type="button"
                onClick={() => onStartCall('video')}
                title="Video qoʻngʻiroq"
                className="hidden sm:inline-flex p-2 rounded-full text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#5578FF] dark:hover:text-white transition-colors cursor-pointer"
              >
                <Video className="w-[18px] h-[18px]" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onOpenChatInfo}
            title="Chat profili va media"
            className={`p-2 rounded-full transition-colors cursor-pointer ${
              infoOpen
                ? 'bg-[#5578FF]/15 text-[#5578FF] dark:text-sky-400'
                : 'text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A]'
            }`}
          >
            <PanelRight className="w-[18px] h-[18px]" />
          </button>

          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setHeaderMenuOpen((s) => !s)}
              title="Qoʻshimcha amallar"
              className="p-2 rounded-full text-[#737D94] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A] transition-colors cursor-pointer"
            >
              <MoreVertical className="w-[18px] h-[18px]" />
            </button>

            {headerMenuOpen && (
              <div className="absolute right-0 top-11 z-30 w-56 rounded-xl uz-glass p-1.5 space-y-1 text-xs text-[#20263A] dark:text-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode((s) => !s);
                    setSelectedIds([]);
                    setHeaderMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
                >
                  <CheckSquare className="w-4 h-4 text-[#5578FF]" />
                  <span>{selectMode ? 'Tanlashni bekor qilish' : 'Xabarlarni tanlash'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onToggleMuteChat();
                    setHeaderMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
                >
                  {chat.isMuted ? (
                    <BellRing className="w-4 h-4 text-[#5578FF]" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-[#737D94]" />
                  )}
                  <span>{chat.isMuted ? 'Bildirishnomalarni yoqish' : 'Ovozsiz qilish'}</span>
                </button>
                {scheduledMessages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setScheduledDrawerOpen((s) => !s);
                      setHeaderMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Clock className="w-4 h-4 text-amber-500" />
                      <span>Rejalashtirilgan</span>
                    </span>
                    <span className="font-mono-num px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300">
                      {scheduledMessages.length}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setHeaderMenuOpen(false);
                    await onClearChatHistory();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Eraser className="w-4 h-4" />
                  <span>Tarixni mendan tozalash</span>
                </button>
              </div>
            )}
          </div>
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

      {/* Telegram In-Chat Search Bar with Match Navigation */}
      {searchOpen && (
        <div className="relative z-10 px-4 md:px-6 py-2 bg-[#F5F6FA]/95 dark:bg-[#141432] border-b border-[#DCE2EF] dark:border-white/[0.07] flex items-center gap-2">
          <Search className="w-4 h-4 text-[#5578FF]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchMatchIdx(0);
            }}
            placeholder="Suhbat ichida qidirish..."
            autoFocus
            className="flex-1 bg-transparent text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none"
          />
          {searchQuery.trim() && (
            <div className="flex items-center gap-1 text-xs font-mono-num text-[#737D94]">
              <span>
                {searchMatches.length === 0
                  ? '0 / 0'
                  : `${(searchMatchIdx % searchMatches.length) + 1} / ${searchMatches.length}`}
              </span>
              <button
                type="button"
                disabled={searchMatches.length === 0}
                onClick={() =>
                  setSearchMatchIdx((i) =>
                    searchMatches.length === 0
                      ? 0
                      : (i - 1 + searchMatches.length) % searchMatches.length,
                  )
                }
                className="p-1 rounded hover:bg-[#E4E9F5] dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={searchMatches.length === 0}
                onClick={() =>
                  setSearchMatchIdx((i) =>
                    searchMatches.length === 0 ? 0 : (i + 1) % searchMatches.length,
                  )
                }
                className="p-1 rounded hover:bg-[#E4E9F5] dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSearchOpen(false);
            }}
            className="p-1 rounded text-[#737D94] hover:text-[#20263A] dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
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
                const chosen = regularMessages.filter((m) => selectedIds.includes(m.id));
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
              <span>Oʻchirish</span>
            </button>
          </div>
        </div>
      )}

      {/* Telegram Clickable Pinned Message Bar */}
      {activePinned && (
        <div className="relative z-10 px-4 md:px-6 py-2 bg-[#ECEFF7]/92 dark:bg-[#16163a]/95 backdrop-blur-sm border-b border-[#DCE2EF] dark:border-indigo-500/20 flex items-center justify-between gap-3 text-xs">
          <button
            type="button"
            onClick={() => {
              jumpToMessage(activePinned.id);
              if (pinnedMessages.length > 1) {
                setPinnedIdx((i) => (i + 1) % pinnedMessages.length);
              }
            }}
            className="flex-1 flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <div className="w-0.5 h-7 rounded-full bg-[#5578FF] shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-[#5578FF] dark:text-sky-400 flex items-center gap-1.5">
                <Pin className="w-3 h-3 shrink-0" />
                <span>
                  Mahkamlangan xabar
                  {pinnedMessages.length > 1
                    ? ` (${(pinnedIdx % pinnedMessages.length) + 1}/${pinnedMessages.length})`
                    : ''}
                </span>
              </div>
              <div className="text-[#20263A] dark:text-slate-200 truncate">
                {activePinned.kind === 'poll'
                  ? activePinned.poll?.question || 'Soʻrovnoma'
                  : decryptedBodies[activePinned.id] ||
                    activePinned.body ||
                    activePinned.mediaName ||
                    'Media fayl'}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onPinMessage(activePinned.id)}
            title="Mahkamlashdan chiqarish"
            className="p-1 text-[#737D94] hover:text-[#20263A] dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Scheduled Messages Quick Bar */}
      {scheduledMessages.length > 0 && !scheduledDrawerOpen && (
        <button
          type="button"
          onClick={() => setScheduledDrawerOpen(true)}
          className="relative z-10 px-4 md:px-6 py-1.5 bg-amber-500/12 border-b border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 flex items-center justify-between cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Clock className="w-3.5 h-3.5" />
            <span>{scheduledMessages.length} ta rejalashtirilgan xabar kutmoqda</span>
          </span>
          <span className="font-semibold underline">Koʻrish</span>
        </button>
      )}

      {/* Scheduled Messages Drawer */}
      {scheduledDrawerOpen && scheduledMessages.length > 0 && (
        <div className="relative z-20 px-4 md:px-6 py-3 bg-[#F5F6FA] dark:bg-[#141434] border-b border-[#DCE2EF] dark:border-white/10 space-y-2 max-h-56 overflow-y-auto">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#20263A] dark:text-white flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              Rejalashtirilgan xabarlar
            </span>
            <button
              type="button"
              onClick={() => setScheduledDrawerOpen(false)}
              className="text-[#737D94] hover:text-[#20263A] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {scheduledMessages.map((sm) => (
            <div
              key={sm.id}
              className="p-2.5 rounded-xl bg-white dark:bg-[#1c1c42] border border-[#DCE2EF] dark:border-white/10 flex items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0">
                <div className="text-[#20263A] dark:text-white truncate">{sm.body}</div>
                <div className="text-[11px] text-amber-600 dark:text-amber-300 font-mono-num">
                  {sm.scheduledAt ? new Date(sm.scheduledAt).toLocaleString('uz-UZ') : ''}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onPublishScheduled(sm.id)}
                  className="px-2.5 py-1 rounded-lg neon-gradient text-white font-medium cursor-pointer"
                >
                  Hozir yuborish
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteMessage(sm.id, 'everyone')}
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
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
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className={`relative z-10 flex-1 overflow-y-auto px-3 sm:px-6 md:px-10 ${
          density === 'compact' ? 'py-3' : 'py-5'
        }`}
      >
        {hasMoreMessages && !loading && (
          <div className="flex justify-center pb-3">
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
        ) : regularMessages.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <div className="px-5 py-3 rounded-2xl uz-glass text-xs text-[#737D94] dark:text-slate-300">
              {t.noMessages}
            </div>
          </div>
        ) : (
          regularMessages.map((msg, idx) => {
            const prev = regularMessages[idx - 1];
            const next = regularMessages[idx + 1];

            const showDate =
              !prev ||
              new Date(prev.createdAt).toDateString() !==
                new Date(msg.createdAt).toDateString();

            const sameSenderAsPrev =
              !showDate &&
              prev &&
              prev.kind !== 'system' &&
              prev.senderId === msg.senderId &&
              new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() < 180_000;

            const sameSenderAsNext =
              next &&
              next.kind !== 'system' &&
              new Date(next.createdAt).toDateString() ===
                new Date(msg.createdAt).toDateString() &&
              next.senderId === msg.senderId &&
              new Date(next.createdAt).getTime() - new Date(msg.createdAt).getTime() < 180_000;

            if (msg.kind === 'system') {
              return (
                <div key={msg.id} className="text-center py-2">
                  <span className="px-3 py-1 rounded-full bg-[#F5F6FA]/90 dark:bg-white/[0.06] text-xs text-[#737D94] dark:text-slate-300 border border-[#DCE2EF] dark:border-transparent">
                    {msg.body}
                  </span>
                </div>
              );
            }

            const isOwn = msg.senderId === currentUser.id;
            const menuOpen = activeMenuMsgId === msg.id;
            const isSelected = selectedIds.includes(msg.id);
            const isHighlighted = highlightMsgId === msg.id;
            const displayText = msg.isEncryptedPayload
              ? decryptedBodies[msg.id] || 'Shifr ochilmoqda...'
              : msg.body;

            const stickerData =
              !msg.isDeleted && msg.kind === 'sticker'
                ? parseStickerBody(msg.body)
                : null;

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
                  <div className="flex justify-center py-2.5">
                    <span className="px-3.5 py-1 rounded-full text-xs font-medium bg-[#F5F6FA]/95 dark:bg-[#191939] text-[#737D94] dark:text-slate-300 border border-[#DCE2EF] dark:border-white/[0.06] shadow-xs backdrop-blur-sm">
                      {formatDateDivider(msg.createdAt)}
                    </span>
                  </div>
                )}

                {idx === firstUnreadIndex && firstUnreadIndex > 0 && (
                  <div className="flex items-center gap-3 py-2">
                    <div className="flex-1 h-px bg-[#5578FF]/30" />
                    <span className="text-[11px] font-semibold text-[#5578FF] dark:text-sky-300">
                      Oʻqilmagan xabarlar
                    </span>
                    <div className="flex-1 h-px bg-[#5578FF]/30" />
                  </div>
                )}

                <div
                  data-msg-id={msg.id}
                  onClick={() => selectMode && toggleSelectId(msg.id)}
                  onDoubleClick={() => {
                    if (!msg.isDeleted && !selectMode) onReactMessage(msg.id, '❤️');
                  }}
                  onContextMenu={(e) => {
                    if (!msg.isDeleted && !selectMode) {
                      e.preventDefault();
                      setActiveMenuMsgId(menuOpen ? null : msg.id);
                    }
                  }}
                  className={`group flex items-end gap-2 ${
                    sameSenderAsPrev ? 'mt-0.5' : 'mt-2.5'
                  } ${isOwn ? 'justify-end' : 'justify-start'} ${
                    selectMode ? 'cursor-pointer' : ''
                  } ${isSelected ? 'bg-[#5578FF]/12 rounded-xl p-1 -mx-1' : ''} ${
                    isHighlighted
                      ? 'ring-2 ring-[#5578FF] bg-[#5578FF]/15 rounded-2xl p-1 -m-1 transition-all'
                      : ''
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
                    <div className="w-8 shrink-0">
                      {!sameSenderAsNext && (
                        <Avatar
                          src={msg.senderAvatar}
                          name={msg.senderName || 'U'}
                          size="sm"
                        />
                      )}
                    </div>
                  )}

                  {stickerData ? (
                    <div className="relative max-w-[220px] flex flex-col items-center">
                      <div
                        className="w-36 h-36 rounded-3xl flex flex-col items-center justify-center gap-1.5 shadow-lg select-none p-3 text-white"
                        style={{
                          background: `linear-gradient(135deg, ${stickerData.bgFrom}, ${stickerData.bgTo})`,
                        }}
                      >
                        <span className="text-5xl leading-none">{stickerData.emoji}</span>
                        <span className="font-display font-bold text-sm text-center leading-tight">
                          {stickerData.label}
                        </span>
                      </div>
                      <div className="mt-1 px-2 py-0.5 rounded-full bg-white/85 dark:bg-[#191939] border border-[#DCE2EF] dark:border-white/10 text-[10px] font-mono-num text-[#737D94] dark:text-slate-300 flex items-center gap-1">
                        <span>{formatMsgTime(msg.createdAt)}</span>
                        {isOwn &&
                          (msg.deliveryStatus === 'read' ? (
                            <CheckCheck className="w-3 h-3 text-[#5578FF] dark:text-sky-400" />
                          ) : (
                            <Check className="w-3 h-3" />
                          ))}
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`relative max-w-[84%] md:max-w-[66%] rounded-2xl ${
                        density === 'compact' ? 'px-3 py-1.5' : 'px-3.5 py-2'
                      } ${
                        isOwn
                          ? `neon-gradient text-white ${sameSenderAsNext ? 'rounded-br-lg' : 'rounded-br-xs'}`
                          : `bg-[#E9EDF6] dark:bg-[#1b1b3b] text-[#20263A] dark:text-slate-100 border border-[#DCE2EF] dark:border-white/[0.06] shadow-[0_2px_10px_-6px_rgba(32,38,58,0.14)] ${
                              sameSenderAsNext ? 'rounded-bl-lg' : 'rounded-bl-xs'
                            }`
                      }`}
                    >
                      {!isOwn &&
                        chat.type === 'group' &&
                        msg.senderName &&
                        !sameSenderAsPrev && (
                          <div className="text-xs font-semibold text-[#5578FF] dark:text-sky-400 mb-1 flex items-center gap-2">
                            <span>{msg.senderName}</span>
                            {msg.topic && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#5578FF]/15 text-[#5578FF] dark:text-indigo-300">
                                #{msg.topic}
                              </span>
                            )}
                          </div>
                        )}

                      {msg.forwardedFromChatId && (
                        <div
                          className={`text-[11px] mb-1 flex items-center gap-1 ${
                            isOwn ? 'text-indigo-100/85' : 'text-[#5578FF] dark:text-sky-400'
                          }`}
                        >
                          <Forward className="w-3 h-3" />
                          <span>Yoʻnaltirilgan xabar</span>
                        </div>
                      )}

                      {msg.replyTo && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (msg.replyTo?.id) jumpToMessage(msg.replyTo.id);
                          }}
                          className={`w-full text-left mb-1.5 px-2.5 py-1.5 rounded-xl text-xs cursor-pointer transition-colors ${
                            isOwn
                              ? 'bg-white/15 hover:bg-white/25 text-white/95'
                              : 'bg-white/85 dark:bg-white/[0.07] hover:bg-white text-[#20263A] dark:text-slate-200 border border-[#DCE2EF]/70 dark:border-transparent'
                          }`}
                        >
                          <div className="font-semibold text-[11px] text-[#5578FF] dark:text-sky-300">
                            {isOwn ? msg.replyTo.senderName : msg.replyTo.senderName}
                          </div>
                          <div className="truncate opacity-85">
                            {decryptedBodies[msg.replyTo.id] || msg.replyTo.body}
                          </div>
                        </button>
                      )}

                      {/* Poll Card */}
                      {!msg.isDeleted && msg.kind === 'poll' && msg.poll && (
                        <div className="min-w-[235px] sm:min-w-[285px] space-y-2.5 py-0.5">
                          <div>
                            <div className="font-display font-bold text-sm leading-snug">
                              {msg.poll.question}
                            </div>
                            <div
                              className={`text-[11px] mt-0.5 ${
                                isOwn ? 'text-indigo-100/80' : 'text-[#737D94] dark:text-slate-400'
                              }`}
                            >
                              {msg.poll.isQuiz
                                ? 'Viktorina'
                                : msg.poll.allowsMultiple
                                  ? 'Bir nechta javob'
                                  : msg.poll.isAnonymous
                                    ? 'Anonim soʻrovnoma'
                                    : 'Ochiq soʻrovnoma'}
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            {msg.poll.options.map((opt, oIdx) => {
                              const myPicked = msg.poll!.myVotes.includes(oIdx);
                              const hasVotedAny = msg.poll!.myVotes.length > 0;
                              const isCorrect =
                                msg.poll!.isQuiz && msg.poll!.correctOptionIndex === oIdx;
                              const isWrongPicked =
                                msg.poll!.isQuiz &&
                                myPicked &&
                                msg.poll!.correctOptionIndex !== null &&
                                msg.poll!.correctOptionIndex !== oIdx;

                              return (
                                <button
                                  key={oIdx}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onVotePoll(msg.id, oIdx);
                                  }}
                                  className={`relative w-full text-left rounded-xl px-3 py-2 text-xs overflow-hidden border transition-all cursor-pointer ${
                                    isWrongPicked
                                      ? 'border-rose-400 bg-rose-500/15'
                                      : isCorrect && hasVotedAny
                                        ? 'border-emerald-400 bg-emerald-500/15'
                                        : myPicked
                                          ? isOwn
                                            ? 'border-white/70 bg-white/20'
                                            : 'border-[#5578FF] bg-[#5578FF]/12'
                                          : isOwn
                                            ? 'border-white/20 bg-white/10 hover:bg-white/15'
                                            : 'border-[#DCE2EF] dark:border-white/10 bg-white/80 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08]'
                                  }`}
                                >
                                  {hasVotedAny && (
                                    <div
                                      className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                                        isOwn
                                          ? 'bg-white/20'
                                          : 'bg-[#5578FF]/16 dark:bg-sky-500/20'
                                      }`}
                                      style={{ width: `${opt.percentage}%` }}
                                    />
                                  )}
                                  <div className="relative z-10 flex items-center justify-between gap-2">
                                    <span className="flex items-center gap-2 min-w-0">
                                      {isWrongPicked ? (
                                        <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                      ) : isCorrect && hasVotedAny ? (
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                      ) : myPicked ? (
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                      ) : (
                                        <span className="w-3.5 h-3.5 rounded-full border border-current opacity-60 shrink-0" />
                                      )}
                                      <span className="font-medium truncate">{opt.text}</span>
                                    </span>
                                    {hasVotedAny && (
                                      <span className="font-mono-num font-semibold shrink-0">
                                        {opt.percentage}%
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>

                          <div
                            className={`text-[11px] flex items-center justify-between ${
                              isOwn ? 'text-indigo-100/80' : 'text-[#737D94] dark:text-slate-400'
                            }`}
                          >
                            <span className="font-mono-num">
                              {msg.poll.totalVotes} ta ovoz
                            </span>
                            {msg.poll.myVotes.length > 0 && !msg.poll.isQuiz && !msg.poll.allowsMultiple && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onVotePoll(msg.id, msg.poll!.myVotes[0]);
                                }}
                                className="underline hover:opacity-100 cursor-pointer"
                              >
                                Ovozni qaytarish
                              </button>
                            )}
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
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxUrl(msg.mediaUrl);
                          }}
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
                          <VoicePlayerBubble
                            src={msg.mediaUrl}
                            durationSec={msg.mediaDurationSec}
                            isOwn={isOwn}
                          />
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

                      {msg.kind !== 'contact' &&
                        msg.kind !== 'poll' &&
                        displayText && (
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
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {msg.reactions.map((r) => {
                            const reacted = r.userIds.includes(currentUser.id);
                            return (
                              <button
                                key={r.emoji}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onReactMessage(msg.id, r.emoji);
                                }}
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
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenComments(msg);
                          }}
                          className={`mt-2 pt-1.5 border-t w-full flex items-center justify-between text-xs cursor-pointer ${
                            isOwn
                              ? 'border-white/15 text-indigo-100 hover:text-white'
                              : 'border-[#DCE2EF] dark:border-white/10 text-[#5578FF] dark:text-sky-300'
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
                        className={`mt-1 flex items-center justify-end gap-1.5 text-[10.5px] font-mono-num ${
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
                    </div>
                  )}

                  {/* Quick Hover Trigger */}
                  {!msg.isDeleted && !selectMode && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="relative opacity-0 group-hover:opacity-100 transition-opacity self-center"
                    >
                      <button
                        type="button"
                        onClick={() => setActiveMenuMsgId(menuOpen ? null : msg.id)}
                        className="p-1.5 rounded-full bg-white/90 dark:bg-[#1f1f44] border border-[#DCE2EF] dark:border-white/10 text-[#737D94] dark:text-slate-200 hover:text-[#20263A] shadow-sm cursor-pointer"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>

                      {menuOpen && (
                        <div
                          className={`absolute z-30 bottom-8 ${
                            isOwn ? 'right-0' : 'left-0'
                          } w-52 rounded-xl uz-glass p-1.5 space-y-1 text-[#20263A] dark:text-slate-100`}
                        >
                          <div className="flex items-center justify-between px-1.5 py-1 border-b border-[#DCE2EF] dark:border-white/10">
                            {QUICK_EMOJIS.slice(0, 6).map((em) => (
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
                              textareaRef.current?.focus();
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                          >
                            <Reply className="w-3.5 h-3.5 text-[#5578FF]" />
                            <span>{t.reply}</span>
                          </button>
                          {displayText && msg.kind === 'text' && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(displayText);
                                setCopiedMsgId(msg.id);
                                window.setTimeout(() => setCopiedMsgId(null), 1500);
                                setActiveMenuMsgId(null);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5 text-[#5578FF]" />
                              <span>{copiedMsgId === msg.id ? 'Nusxalandi' : 'Nusxalash'}</span>
                            </button>
                          )}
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
                          <button
                            type="button"
                            onClick={() => {
                              setSelectMode(true);
                              setSelectedIds([msg.id]);
                              setActiveMenuMsgId(null);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs hover:bg-[#E4E9F5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                          >
                            <CheckSquare className="w-3.5 h-3.5 text-[#5578FF]" />
                            <span>{t.selectMessages}</span>
                          </button>
                          {isOwn && msg.kind === 'text' && !msg.isEncryptedPayload && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsg(msg);
                                setText(msg.body);
                                setActiveMenuMsgId(null);
                                textareaRef.current?.focus();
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
                  )}
                </div>
              </React.Fragment>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Floating Telegram Scroll-to-Bottom Button */}
      {showScrollDown && (
        <button
          type="button"
          onClick={() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' })}
          aria-label="Pastga tushish"
          className="absolute right-5 bottom-24 z-20 w-10 h-10 rounded-full uz-glass text-[#5578FF] dark:text-sky-400 flex items-center justify-center hover:scale-105 transition-transform cursor-pointer"
        >
          <ArrowDown className="w-5 h-5" />
        </button>
      )}

      {/* Upload Progress Indicator */}
      {uploading && uploadProgress > 0 && (
        <div className="relative z-10 mx-4 md:mx-8 mb-2">
          <div className="h-1.5 rounded-full bg-[#DCE2EF] dark:bg-white/10 overflow-hidden">
            <div
              className="h-full neon-gradient transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Schedule Picker Bar with Quick Presets */}
      {scheduleOpen && (
        <div className="relative z-10 mx-4 md:mx-8 mb-2 px-4 py-2.5 rounded-xl uz-glass flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-[#5578FF] dark:text-sky-400 flex items-center gap-1.5 mr-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Vaqt:</span>
            </span>
            <button
              type="button"
              onClick={() => applySchedulePreset(30)}
              className="px-2 py-1 rounded-lg bg-[#E9EDF6] dark:bg-white/10 hover:bg-[#E4E9F5] cursor-pointer"
            >
              +30 daq
            </button>
            <button
              type="button"
              onClick={() => applySchedulePreset(60)}
              className="px-2 py-1 rounded-lg bg-[#E9EDF6] dark:bg-white/10 hover:bg-[#E4E9F5] cursor-pointer"
            >
              +1 soat
            </button>
            <button
              type="button"
              onClick={() => applySchedulePreset(60 * 12)}
              className="px-2 py-1 rounded-lg bg-[#E9EDF6] dark:bg-white/10 hover:bg-[#E4E9F5] cursor-pointer"
            >
              +12 soat
            </button>
          </div>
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
        <div className="relative z-10 mx-4 md:mx-8 mb-2 px-4 py-2 rounded-xl uz-glass flex items-center justify-between gap-3 text-xs">
          <div className="min-w-0">
            <span className="font-semibold text-[#5578FF] dark:text-sky-400">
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

      {/* Telegram-style Emoji + Uzbek Stickers Drawer */}
      {pickerTab && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative z-30 mx-4 md:mx-8 mb-2 rounded-2xl uz-glass p-3 space-y-3 max-w-md"
        >
          <div className="flex items-center justify-between border-b border-[#DCE2EF] dark:border-white/10 pb-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPickerTab('emoji')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  pickerTab === 'emoji'
                    ? 'neon-gradient text-white'
                    : 'text-[#737D94] hover:text-[#20263A] dark:hover:text-white'
                }`}
              >
                <Smile className="w-3.5 h-3.5" />
                <span>Emoji</span>
              </button>
              <button
                type="button"
                onClick={() => setPickerTab('sticker')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  pickerTab === 'sticker'
                    ? 'neon-gradient text-white'
                    : 'text-[#737D94] hover:text-[#20263A] dark:hover:text-white'
                }`}
              >
                <Sticker className="w-3.5 h-3.5" />
                <span>Stikerlar</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPickerTab(null)}
              className="p-1 text-[#737D94] hover:text-[#20263A] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {pickerTab === 'emoji' ? (
            <div className="grid grid-cols-8 gap-1.5">
              {PICKER_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setText((prev) => prev + em)}
                  className="h-9 rounded-lg hover:bg-[#E4E9F5] dark:hover:bg-white/10 text-xl flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                >
                  {em}
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-60 overflow-y-auto pr-1">
              {UZ_STICKERS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleSendSticker(st)}
                  className="p-2.5 rounded-2xl text-white flex flex-col items-center justify-center gap-1 hover:scale-105 transition-transform cursor-pointer shadow-sm"
                  style={{
                    background: `linear-gradient(135deg, ${st.bgFrom}, ${st.bgTo})`,
                  }}
                >
                  <span className="text-2xl leading-none">{st.emoji}</span>
                  <span className="text-[10px] font-semibold leading-tight text-center">
                    {st.label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Composer */}
      <footer className="relative z-20 p-3 md:px-8 md:pb-4 pt-1.5">
        {!canPost ? (
          <div className="py-3 px-4 rounded-2xl bg-[#E9EDF6]/90 dark:bg-[#131331] backdrop-blur-md border border-[#DCE2EF] dark:border-white/[0.07] text-center text-xs text-[#737D94] dark:text-slate-400">
            {t.channelReadOnly}
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="relative flex items-end gap-1.5 p-1.5 sm:p-2 rounded-2xl bg-[#F5F6FA]/95 dark:bg-[#131331] backdrop-blur-md border border-[#DCE2EF] dark:border-white/[0.08] shadow-[0_12px_32px_-12px_rgba(32,38,58,0.14)] dark:shadow-black/30"
          >
            {/* Emoji / Sticker Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setAttachMenuOpen(false);
                setPickerTab((prev) => (prev ? null : 'emoji'));
              }}
              title="Emoji va Stikerlar"
              className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
                pickerTab
                  ? 'bg-[#5578FF]/15 text-[#5578FF]'
                  : 'text-[#737D94] dark:text-slate-400 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A]'
              }`}
            >
              <Smile className="w-5 h-5" />
            </button>

            {/* Attachment Popover Button */}
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => {
                  setPickerTab(null);
                  setAttachMenuOpen((s) => !s);
                }}
                disabled={uploading || recording}
                title="Biriktirish (Rasm, Fayl, Soʻrovnoma, Kontakt)"
                className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
                  attachMenuOpen
                    ? 'bg-[#5578FF]/15 text-[#5578FF]'
                    : 'text-[#737D94] dark:text-slate-400 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A]'
                }`}
              >
                <Paperclip className="w-5 h-5" />
              </button>

              {attachMenuOpen && (
                <div className="absolute bottom-12 left-0 z-30 w-56 rounded-2xl uz-glass p-1.5 space-y-1 text-xs text-[#20263A] dark:text-slate-100">
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-sky-500" />
                    <span>Rasm yoki video</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-[#5578FF]" />
                    <span>Fayl / Hujjat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      onOpenPollCreator();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
                  >
                    <BarChart2 className="w-4 h-4 text-amber-500" />
                    <span>Soʻrovnoma yaratish</span>
                  </button>
                  <button
                    type="button"
                    onClick={openContactShare}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
                  >
                    <UserIcon className="w-4 h-4 text-emerald-500" />
                    <span>Kontakt ulashish</span>
                  </button>
                </div>
              )}
            </div>

            {chat.type === 'group' && (
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder="#mavzu"
                className="hidden sm:block w-20 px-2.5 py-2 rounded-xl bg-white dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-transparent text-xs text-[#20263A] dark:text-slate-200 focus:outline-none"
              />
            )}

            {recording ? (
              <div className="flex-1 flex items-center justify-between px-3 py-2 rounded-xl bg-rose-500/10 text-rose-500 text-sm">
                <span className="font-medium flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                  Ovoz yozilmoqda...
                </span>
                <div className="flex items-center gap-3">
                  <span className="font-mono-num">{recordSeconds}s</span>
                  <button
                    type="button"
                    onClick={() => stopVoiceRecord(true)}
                    className="text-xs font-semibold hover:underline cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                </div>
              </div>
            ) : (
              <textarea
                ref={textareaRef}
                rows={1}
                value={text}
                onChange={(e) => handleTextChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                onBlur={() => {
                  if (!editingMsg) onSaveDraft(text);
                }}
                placeholder={
                  uploading
                    ? 'Fayl yuklanmoqda...'
                    : chat.isEncrypted
                      ? 'E2EE shifrlangan xabar...'
                      : t.typeMessage
                }
                disabled={uploading}
                className="flex-1 resize-none max-h-32 bg-white dark:bg-transparent px-3.5 py-2 rounded-xl border border-[#DCE2EF]/80 dark:border-transparent text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/30 dark:focus:ring-0"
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
              className={`hidden sm:inline-flex p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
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
              className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
                scheduleOpen
                  ? 'bg-[#5578FF]/15 text-[#5578FF]'
                  : 'text-[#737D94] dark:text-slate-400 hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A]'
              }`}
            >
              <Clock className="w-4 h-4" />
            </button>

            {text.trim() ? (
              <button
                type="submit"
                disabled={uploading}
                className="p-2.5 rounded-xl neon-gradient text-white hover:brightness-105 transition-all cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            ) : recording ? (
              <button
                type="button"
                onClick={() => stopVoiceRecord(false)}
                title={t.stopRecord}
                className="p-2.5 rounded-xl bg-rose-600 text-white shadow-md hover:bg-rose-700 transition-colors cursor-pointer shrink-0"
              >
                <Square className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={startVoiceRecord}
                title={t.voiceRecord}
                className="p-2.5 rounded-xl neon-gradient text-white hover:brightness-105 transition-all cursor-pointer shrink-0"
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
