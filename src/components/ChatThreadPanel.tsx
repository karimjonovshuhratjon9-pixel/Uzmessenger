import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Edit3,
  FileText,
  Forward,
  Image as ImageIcon,
  Info,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  Pin,
  Reply,
  Search,
  Send,
  Smile,
  Square,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type {
  ChatSummary,
  LangCode,
  MessageItem,
  UserProfile,
} from '../types/messenger.ts';
import { useT } from '../i18n/translations.ts';
import { apiUpload } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';

interface ChatThreadPanelProps {
  chat: ChatSummary | null;
  messages: MessageItem[];
  currentUser: UserProfile;
  typingUsers: string[];
  lang: LangCode;
  loading: boolean;
  onBack?: () => void;
  onSendMessage: (payload: {
    kind: MessageItem['kind'];
    body: string;
    replyToId?: number | null;
    mediaUrl?: string;
    mediaMime?: string;
    mediaName?: string;
    mediaSize?: number;
    mediaDurationSec?: number;
  }) => Promise<void>;
  onEditMessage: (id: number, body: string) => Promise<void>;
  onDeleteMessage: (id: number) => Promise<void>;
  onPinMessage: (id: number) => Promise<void>;
  onReactMessage: (id: number, emoji: string) => Promise<void>;
  onForwardMessage: (msg: MessageItem) => void;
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
  currentUser,
  typingUsers,
  lang,
  loading,
  onBack,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onPinMessage,
  onReactMessage,
  onForwardMessage,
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
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [activeMenuMsgId, setActiveMenuMsgId] = useState<number | null>(null);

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
  }, [chat?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, chat?.id]);

  const pinnedMsg = useMemo(
    () => [...messages].reverse().find((m) => m.isPinned && !m.isDeleted) || null,
    [messages],
  );

  const visibleMessages = useMemo(() => {
    if (!searchQuery.trim()) return messages;
    const q = searchQuery.toLowerCase();
    return messages.filter((m) => m.body.toLowerCase().includes(q));
  }, [messages, searchQuery]);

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
    await onSendMessage({
      kind: 'text',
      body: clean,
      replyToId: replyId,
    });
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await apiUpload(file);
      await onSendMessage({
        kind: uploaded.kind,
        body: text.trim(),
        replyToId: replyTo?.id ?? null,
        mediaUrl: uploaded.url,
        mediaMime: uploaded.mime,
        mediaName: uploaded.name,
        mediaSize: uploaded.size,
      });
      setText('');
      setReplyTo(null);
    } catch (err) {
      console.error('Upload error:', err);
    } finally {
      setUploading(false);
    }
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

  if (!chat) {
    return (
      <main className="flex-1 hidden md:flex flex-col items-center justify-center bg-[#f4f6fc] dark:bg-[#0a0a1e] chat-canvas-pattern p-8 text-center">
        <div className="max-w-md space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-[#5B5CE6] to-[#7C3AED] flex items-center justify-center shadow-xl shadow-indigo-500/25">
            <Send className="w-7 h-7 text-white -translate-x-0.5" />
          </div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            UzMessenger ish maydoni
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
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
      : `${chat.memberCount} aʼzo · ${chat.type === 'channel' ? 'Kanal' : 'Guruh'}`;

  return (
    <main className="flex-1 flex flex-col h-full bg-[#f4f6fc] dark:bg-[#0a0a1e] chat-canvas-pattern relative overflow-hidden">
      {/* Header */}
      <header className="px-4 md:px-6 py-3.5 bg-white/90 dark:bg-[#111129]/90 backdrop-blur-md border-b border-slate-200 dark:border-white/[0.07] flex items-center justify-between gap-4 z-10">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="md:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <Avatar
            src={chat.avatarUrl}
            name={chat.title}
            type={chat.type}
            isOnline={chat.peer?.isOnline}
          />
          <button
            type="button"
            onClick={onOpenChatInfo}
            className="text-left min-w-0 cursor-pointer"
          >
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-white truncate">
              {chat.title}
            </h2>
            <p
              className={`text-xs truncate ${
                typingUsers.length > 0 || chat.peer?.isOnline
                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {subtitle}
            </p>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onStartCall('audio')}
            title="Audio qoʻngʻiroq"
            className="p-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-indigo-600 dark:hover:text-white transition-colors cursor-pointer"
          >
            <Phone className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onStartCall('video')}
            title="Video qoʻngʻiroq"
            className="p-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-indigo-600 dark:hover:text-white transition-colors cursor-pointer"
          >
            <Video className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSearchOpen((s) => !s)}
            title="Xabarlardan qidirish"
            className={`p-2.5 rounded-xl transition-colors cursor-pointer ${
              searchOpen
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenChatInfo}
            title="Chat maʼlumotlari va media"
            className="p-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Search bar inside thread */}
      {searchOpen && (
        <div className="px-4 md:px-6 py-2.5 bg-white dark:bg-[#141432] border-b border-slate-200 dark:border-white/[0.07] flex items-center gap-2">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Suhbat ichida qidirish..."
            autoFocus
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-white"
            >
              Tozalash
            </button>
          )}
        </div>
      )}

      {/* Pinned Banner */}
      {pinnedMsg && (
        <div className="px-4 md:px-6 py-2 bg-indigo-50/90 dark:bg-[#19183e]/95 border-b border-indigo-200/60 dark:border-indigo-500/20 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Pin className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="font-semibold text-indigo-700 dark:text-indigo-300 shrink-0">
              Mahkamlangan xabar:
            </span>
            <span className="text-slate-700 dark:text-slate-200 truncate">
              {pinnedMsg.body || pinnedMsg.mediaName || 'Media fayl'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onPinMessage(pinnedMsg.id)}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Message List */}
      <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6 space-y-3">
        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className={`h-14 w-64 rounded-2xl bg-slate-200/70 dark:bg-white/[0.05] animate-pulse ${
                  i % 2 === 0 ? 'ml-auto' : ''
                }`}
              />
            ))}
          </div>
        ) : visibleMessages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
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
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {msg.body}
                  </span>
                </div>
              );
            }

            const isOwn = msg.senderId === currentUser.id;
            const menuOpen = activeMenuMsgId === msg.id;

            return (
              <React.Fragment key={msg.id}>
                {showDate && (
                  <div className="flex justify-center py-2">
                    <span className="px-3 py-1 rounded-full text-xs font-medium bg-white/80 dark:bg-[#191939] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-white/[0.06]">
                      {formatDateDivider(msg.createdAt)}
                    </span>
                  </div>
                )}

                <div
                  className={`group flex items-end gap-2 ${
                    isOwn ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {!isOwn && chat.type === 'group' && (
                    <Avatar
                      src={msg.senderAvatar}
                      name={msg.senderName || 'U'}
                      size="sm"
                    />
                  )}

                  <div
                    className={`relative max-w-[82%] md:max-w-[66%] rounded-2xl px-4 py-2.5 shadow-sm ${
                      isOwn
                        ? 'bg-gradient-to-br from-[#5B5CE6] to-[#7448F7] text-white rounded-br-md'
                        : 'bg-white dark:bg-[#1b1b3b] text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-white/[0.06] rounded-bl-md'
                    }`}
                  >
                    {!isOwn && chat.type === 'group' && msg.senderName && (
                      <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-300 mb-1">
                        {msg.senderName}
                      </div>
                    )}

                    {msg.forwardedFromChatId && (
                      <div
                        className={`text-[11px] mb-1 flex items-center gap-1 ${
                          isOwn ? 'text-indigo-100/80' : 'text-slate-400'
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
                            : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <div className="font-semibold">{msg.replyTo.senderName}</div>
                        <div className="truncate opacity-85">{msg.replyTo.body}</div>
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
                            : 'bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/10'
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

                    {msg.body && (
                      <p
                        className={`text-sm leading-relaxed whitespace-pre-wrap break-words ${
                          msg.isDeleted ? 'italic opacity-70' : ''
                        }`}
                      >
                        {msg.body}
                      </p>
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
                                  ? 'bg-indigo-500/30 ring-1 ring-indigo-300/60'
                                  : isOwn
                                    ? 'bg-white/15 hover:bg-white/25'
                                    : 'bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20'
                              }`}
                            >
                              <span>{r.emoji}</span>
                              <span className="font-mono-num text-[11px]">{r.count}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Metadata footer */}
                    <div
                      className={`mt-1 flex items-center justify-end gap-1.5 text-[11px] font-mono-num ${
                        isOwn ? 'text-indigo-100/80' : 'text-slate-400'
                      }`}
                    >
                      {msg.isEdited && !msg.isDeleted && <span>tahrirlangan</span>}
                      <span>{formatMsgTime(msg.createdAt)}</span>
                      {isOwn &&
                        (msg.deliveryStatus === 'read' ? (
                          <CheckCheck className="w-3.5 h-3.5 text-sky-300" />
                        ) : msg.deliveryStatus === 'delivered' ? (
                          <CheckCheck className="w-3.5 h-3.5 opacity-80" />
                        ) : (
                          <Check className="w-3.5 h-3.5 opacity-80" />
                        ))}
                    </div>

                    {/* Hover Quick Actions */}
                    {!msg.isDeleted && (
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
                          className="p-1.5 rounded-lg bg-white dark:bg-[#1f1f44] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-200 shadow-md cursor-pointer"
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {menuOpen && (
                      <div
                        className={`absolute z-30 top-8 ${
                          isOwn ? 'right-0' : 'left-0'
                        } w-48 rounded-xl bg-white dark:bg-[#19193a] border border-slate-200 dark:border-white/10 shadow-xl p-1.5 space-y-1 text-slate-800 dark:text-slate-100`}
                      >
                        <div className="flex items-center justify-between px-1.5 py-1 border-b border-slate-100 dark:border-white/10">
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
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Reply className="w-3.5 h-3.5" />
                          <span>{t.reply}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onForwardMessage(msg);
                            setActiveMenuMsgId(null);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Forward className="w-3.5 h-3.5" />
                          <span>{t.forward}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onPinMessage(msg.id);
                            setActiveMenuMsgId(null);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Pin className="w-3.5 h-3.5" />
                          <span>{msg.isPinned ? 'Boʻshatish' : t.pin}</span>
                        </button>
                        {isOwn && msg.kind === 'text' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsg(msg);
                              setText(msg.body);
                              setActiveMenuMsgId(null);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                        )}
                        {isOwn && (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteMessage(msg.id);
                              setActiveMenuMsgId(null);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t.delete}</span>
                          </button>
                        )}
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

      {/* Reply / Edit Banner */}
      {(replyTo || editingMsg) && (
        <div className="mx-4 md:mx-6 mb-2 px-4 py-2 rounded-xl bg-white dark:bg-[#171737] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-3 text-xs">
          <div className="min-w-0">
            <span className="font-semibold text-indigo-600 dark:text-indigo-300">
              {editingMsg
                ? 'Xabarni tahrirlash'
                : `${replyTo?.senderName || 'Foydalanuvchi'} ga javob`}
            </span>
            <p className="text-slate-500 dark:text-slate-400 truncate">
              {editingMsg ? editingMsg.body : replyTo?.body || 'Media'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setReplyTo(null);
              setEditingMsg(null);
              if (editingMsg) setText('');
            }}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Composer */}
      <footer className="p-3 md:px-6 md:pb-5 pt-2">
        {!canPost ? (
          <div className="py-3 px-4 rounded-2xl bg-white/80 dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] text-center text-xs text-slate-500 dark:text-slate-400">
            {t.channelReadOnly}
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="relative flex items-center gap-2 p-2 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.08] shadow-lg shadow-slate-900/5 dark:shadow-black/30"
          >
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowEmojiPicker((s) => !s)}
                className="p-2.5 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Smile className="w-5 h-5" />
              </button>
              {showEmojiPicker && (
                <div className="absolute bottom-14 left-0 p-2 rounded-xl bg-white dark:bg-[#1b1b3e] border border-slate-200 dark:border-white/10 shadow-xl flex items-center gap-2 z-20">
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
                placeholder={uploading ? 'Fayl yuklanmoqda...' : t.typeMessage}
                disabled={uploading}
                className="flex-1 bg-transparent px-2 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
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
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || recording}
              title="Fayl biriktirish"
              className="p-2.5 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={uploading || recording}
              title="Rasm yoki video"
              className="p-2.5 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
            </button>

            {text.trim() ? (
              <button
                type="submit"
                disabled={uploading}
                className="p-3 rounded-xl bg-gradient-to-br from-[#5B5CE6] to-[#7C3AED] text-white shadow-md shadow-indigo-500/30 hover:opacity-95 transition-opacity cursor-pointer"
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
                className="p-3 rounded-xl bg-gradient-to-br from-[#5B5CE6] to-[#7C3AED] text-white shadow-md shadow-indigo-500/30 hover:opacity-95 transition-opacity cursor-pointer"
              >
                <Mic className="w-4 h-4" />
              </button>
            )}
          </form>
        )}
      </footer>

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
    </main>
  );
};
