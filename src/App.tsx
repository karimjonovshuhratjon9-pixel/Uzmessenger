import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Lock, Menu, Search } from 'lucide-react';
import { auth } from './lib/firebase.ts';
import {
  apiFetch,
  clearAllClientAuth,
  createAuthenticatedSocket,
  refreshEmailSession,
  setEmailSessionToken,
} from './lib/api.ts';
import {
  decryptE2eeMessage,
  encryptE2eeMessage,
  getOrCreateLocalKeyBundle,
} from './lib/e2ee.ts';
import type {
  AppearancePrefs,
  ChatFolder,
  ChatSummary,
  LangCode,
  MessageItem,
  NavSection,
  ThemeMode,
  UserProfile,
} from './types/messenger.ts';
import { AuthGate } from './components/AuthGate.tsx';
import { SidebarNav } from './components/SidebarNav.tsx';
import { ChatListPanel } from './components/ChatListPanel.tsx';
import { ChatThreadPanel } from './components/ChatThreadPanel.tsx';
import {
  CallsView,
  ContactsView,
  NotesView,
  PrivacyView,
  SettingsView,
} from './components/WorkspacePanels.tsx';
import { AvatarEditorModal } from './components/AvatarEditorModal.tsx';
import { type ActiveCallState, CallOverlay } from './components/CallOverlay.tsx';
import {
  ChannelCommentsModal,
  ChatInfoModal,
  DiscoverModal,
  ForwardModal,
  GlobalSearchModal,
  NewChatModal,
  PollCreatorModal,
  SafetyVerifyModal,
} from './components/Modals.tsx';
import { preloadRegionAsset } from './data/regions.ts';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [twoFaUnlocked, setTwoFaUnlocked] = useState(false);
  const [twoFaInput, setTwoFaInput] = useState('');
  const [twoFaError, setTwoFaError] = useState<string | null>(null);

  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [lang, setLang] = useState<LangCode>('uz');
  const [appearance, setAppearance] = useState<AppearancePrefs>(() => {
    try {
      const cachedRegion = localStorage.getItem('uzm_region');
      return cachedRegion ? { region: cachedRegion as AppearancePrefs['region'] } : {};
    } catch {
      return {};
    }
  });
  const [activeNav, setActiveNav] = useState<NavSection>('chats');

  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [folders, setFolders] = useState<ChatFolder[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [selectedChatId, setSelectedChatId] = useState<number | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [decryptedBodies, setDecryptedBodies] = useState<Record<number, string>>({});
  const [typingByChat, setTypingByChat] = useState<Record<number, string[]>>({});

  const [showNewChat, setShowNewChat] = useState(false);
  const [showDiscover, setShowDiscover] = useState(false);
  const [showChatInfo, setShowChatInfo] = useState(false);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [showSafetyVerify, setShowSafetyVerify] = useState(false);
  const [showAvatarEditor, setShowAvatarEditor] = useState(false);
  const [showPollCreator, setShowPollCreator] = useState(false);
  const [commentsMsg, setCommentsMsg] = useState<MessageItem | null>(null);
  const [forwardMsgs, setForwardMsgs] = useState<MessageItem[] | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('uzm_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const selectedChatIdRef = useRef<number | null>(null);
  selectedChatIdRef.current = selectedChatId;

  // Apply theme & neon appearance tokens on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');

    root.setAttribute('data-accent', appearance.accent || 'indigo');
    root.setAttribute('data-font', appearance.fontSize || 'md');
    root.setAttribute('data-chat-bg', appearance.chatBg || 'grid');
    root.setAttribute('data-reduced-motion', appearance.reducedMotion ? 'true' : 'false');
    if (appearance.region) {
      preloadRegionAsset(appearance.region);
      try {
        localStorage.setItem('uzm_region', appearance.region);
      } catch {}
    }
  }, [theme, appearance]);

  // Ctrl+K / Cmd+K Global Search shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowGlobalSearch((s) => !s);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const loadChats = useCallback(async () => {
    setChatsLoading(true);
    try {
      const [chatRes, folderRes] = await Promise.all([
        apiFetch<{ chats: ChatSummary[] }>('/api/chats'),
        apiFetch<{ folders: ChatFolder[] }>('/api/folders'),
      ]);
      setChats(chatRes.chats);
      setFolders(folderRes.folders);
      if (!selectedChatIdRef.current && chatRes.chats.length > 0) {
        setSelectedChatId(chatRes.chats[0].id);
      }
    } finally {
      setChatsLoading(false);
    }
  }, []);

  const decryptIncomingMessages = useCallback(
    async (list: MessageItem[], chat: ChatSummary | null, currentUserId: number) => {
      const encryptedList = list.filter((m) => m.isEncryptedPayload && !m.isDeleted);
      if (encryptedList.length === 0) return;
      const myBundle = await getOrCreateLocalKeyBundle(currentUserId);
      let peerPub: string | undefined;
      if (chat?.peer?.id) {
        const res = await apiFetch<{ bundle: any }>(
          `/api/encryption/bundle/${chat.peer.id}`,
        ).catch(() => ({ bundle: null }));
        peerPub = res.bundle?.signedPreKeyPublic;
      }
      const updates: Record<number, string> = {};
      for (const m of encryptedList) {
        const res = await decryptE2eeMessage(m.body, myBundle, peerPub);
        updates[m.id] = res.text;
      }
      setDecryptedBodies((prev) => ({ ...prev, ...updates }));
    },
    [],
  );

  const loadMessages = useCallback(
    async (chatId: number, currentUserId?: number) => {
      setMessagesLoading(true);
      try {
        const res = await apiFetch<{ messages: MessageItem[]; hasMore: boolean }>(
          `/api/chats/${chatId}/messages?limit=60`,
        );
        setMessages(res.messages);
        setHasMoreMessages(Boolean(res.hasMore));
        await apiFetch(`/api/chats/${chatId}/member`, {
          method: 'PATCH',
          body: JSON.stringify({ markRead: true }),
        });
        setChats((prev) =>
          prev.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c)),
        );
        const uid = currentUserId || user?.id;
        if (uid) {
          const targetChat = chats.find((c) => c.id === chatId) || null;
          decryptIncomingMessages(res.messages, targetChat, uid);
        }
      } finally {
        setMessagesLoading(false);
      }
    },
    [user?.id, chats, decryptIncomingMessages],
  );

  const loadOlderMessages = async () => {
    if (!selectedChatId || messages.length === 0) return;
    const oldestId = messages[0].id;
    const res = await apiFetch<{ messages: MessageItem[]; hasMore: boolean }>(
      `/api/chats/${selectedChatId}/messages?before=${oldestId}&limit=50`,
    );
    setHasMoreMessages(Boolean(res.hasMore));
    setMessages((prev) => [...res.messages, ...prev]);
    if (user) {
      const targetChat = chats.find((c) => c.id === selectedChatId) || null;
      decryptIncomingMessages(res.messages, targetChat, user.id);
    }
  };

  const bootstrapSignedInUser = useCallback(
    async (profile: UserProfile) => {
      setUser(profile);
      setTwoFaUnlocked(!profile.twoFactorEnabled);

      if (profile.theme === 'light' || profile.theme === 'dark') {
        setTheme(profile.theme);
      }
      if (
        profile.preferredLang === 'uz' ||
        profile.preferredLang === 'en' ||
        profile.preferredLang === 'ru'
      ) {
        setLang(profile.preferredLang);
      }
      if (profile.appearanceJson) {
        try {
          setAppearance(JSON.parse(profile.appearanceJson));
        } catch {}
      }

      getOrCreateLocalKeyBundle(profile.id)
        .then((bundle) =>
          apiFetch('/api/encryption/bundle', {
            method: 'POST',
            body: JSON.stringify({
              identityKeyPublic: bundle.identityPublicJwk,
              signedPreKeyPublic: bundle.ecdhPublicJwk,
              fingerprint: bundle.fingerprint,
            }),
          }),
        )
        .catch(() => {});

      await loadChats();
    },
    [loadChats],
  );

  const handleSignOut = useCallback(async () => {
    await clearAllClientAuth();
    wsRef.current?.close();
    wsRef.current = null;
    setUser(null);
    setTwoFaUnlocked(false);
    setChats([]);
    setMessages([]);
    setSelectedChatId(null);
  }, []);

  // Auth listener & Session bootstrap + E2EE key bundle publish
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        const refreshed = await refreshEmailSession();
        if (refreshed?.user) {
          try {
            await bootstrapSignedInUser(refreshed.user);
          } catch (err) {
            console.error('Email session restore failed:', err);
          } finally {
            setAuthReady(true);
          }
          return;
        }
        setUser(null);
        setTwoFaUnlocked(false);
        setChats([]);
        setMessages([]);
        wsRef.current?.close();
        wsRef.current = null;
        setAuthReady(true);
        return;
      }

      try {
        const res = await apiFetch<{ user: UserProfile }>('/api/auth/session', {
          method: 'POST',
          body: JSON.stringify({
            deviceName: navigator.userAgent.includes('Mac')
              ? 'macOS Brauzer'
              : navigator.userAgent.includes('Windows')
                ? 'Windows Brauzer'
                : 'Web Brauzer',
            platform: 'web',
          }),
        });
        await bootstrapSignedInUser(res.user);
      } catch (err) {
        console.error('Session init failed:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [bootstrapSignedInUser]);

  // WebSocket real-time connection with auto-reconnect
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let reconnectTimer: number | null = null;

    const connect = async () => {
      try {
        const ws = await createAuthenticatedSocket();
        if (cancelled) {
          ws.close();
          return;
        }
        wsRef.current = ws;

        ws.onmessage = (ev) => {
          try {
            const parsed = JSON.parse(ev.data);
            const { event, data } = parsed || {};

            if (event === 'message:new') {
              const incoming = data as MessageItem;
              if (incoming.chatId === selectedChatIdRef.current) {
                setMessages((prev) =>
                  prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
                );
                if (incoming.isEncryptedPayload) {
                  decryptIncomingMessages([incoming], null, user.id);
                }
                apiFetch(`/api/chats/${incoming.chatId}/member`, {
                  method: 'PATCH',
                  body: JSON.stringify({ markRead: true }),
                }).catch(() => {});
              }
              loadChats();
            } else if (event === 'message:updated') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === data.id ? { ...m, body: data.body, isEdited: true } : m,
                ),
              );
            } else if (event === 'message:deleted') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === data.id
                    ? { ...m, isDeleted: true, body: 'Xabar oʻchirildi', mediaUrl: null }
                    : m,
                ),
              );
            } else if (event === 'message:pinned') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === data.id ? { ...m, isPinned: data.isPinned } : m,
                ),
              );
            } else if (event === 'message:reaction') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === data.messageId ? { ...m, reactions: data.reactions } : m,
                ),
              );
            } else if (event === 'message:poll') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === data.messageId && m.poll
                    ? {
                        ...m,
                        poll: {
                          ...m.poll,
                          options: data.options,
                          totalVotes: data.totalVotes,
                        },
                      }
                    : m,
                ),
              );
            } else if (event === 'receipt:update') {
              if (data.chatId === selectedChatIdRef.current) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.senderId === user.id ? { ...m, deliveryStatus: 'read' } : m,
                  ),
                );
              }
            } else if (event === 'presence:update') {
              setChats((prev) =>
                prev.map((c) =>
                  c.peer && c.peer.id === data.userId
                    ? {
                        ...c,
                        peer: {
                          ...c.peer,
                          isOnline: data.isOnline,
                          lastSeenAt: data.lastSeenAt,
                        },
                      }
                    : c,
                ),
              );
            } else if (event === 'typing:start') {
              setTypingByChat((prev) => {
                const list = prev[data.chatId] || [];
                if (list.includes(data.displayName)) return prev;
                return { ...prev, [data.chatId]: [...list, data.displayName] };
              });
            } else if (event === 'typing:stop') {
              setTypingByChat((prev) => ({
                ...prev,
                [data.chatId]: (prev[data.chatId] || []).filter(
                  (n) => n !== data.displayName,
                ),
              }));
            } else if (event === 'chat:created' || event === 'chat:updated') {
              loadChats();
            } else if (event === 'user:updated') {
              if (data?.userId === user.id) {
                setUser((prev) =>
                  prev
                    ? {
                        ...prev,
                        avatarUrl: data.avatarUrl ?? null,
                        displayName: data.displayName || prev.displayName,
                      }
                    : prev,
                );
              }
              setChats((prev) =>
                prev.map((c) =>
                  c.peer && c.peer.id === data?.userId
                    ? {
                        ...c,
                        avatarUrl: c.type === 'direct' ? (data.avatarUrl ?? null) : c.avatarUrl,
                        title: c.type === 'direct' ? (data.displayName || c.title) : c.title,
                        peer: {
                          ...c.peer,
                          avatarUrl: data.avatarUrl ?? null,
                          displayName: data.displayName || c.peer.displayName,
                        },
                      }
                    : c,
                ),
              );
              setMessages((prev) =>
                prev.map((m) =>
                  m.senderId === data?.userId
                    ? {
                        ...m,
                        senderAvatar: data.avatarUrl ?? null,
                        senderName: data.displayName || m.senderName,
                      }
                    : m,
                ),
              );
            } else if (event === 'call:ring') {
              setActiveCall({
                chatId: data.chatId,
                peerUserId: data.fromUserId,
                peerName: data.fromName || 'Qoʻngʻiroq',
                peerAvatar: data.fromAvatar,
                callType: data.callType === 'video' ? 'video' : 'audio',
                direction: 'incoming',
                status: 'ringing',
              });
            } else if (event === 'call:accept') {
              setActiveCall((prev) => (prev ? { ...prev, status: 'active' } : prev));
            } else if (event === 'call:hangup' || event === 'call:decline') {
              setActiveCall(null);
            }
          } catch (err) {
            console.warn('WS parse error:', err);
          }
        };

        ws.onclose = () => {
          if (!cancelled) {
            reconnectTimer = window.setTimeout(connect, 3000);
          }
        };
      } catch {
        if (!cancelled) reconnectTimer = window.setTimeout(connect, 4000);
      }
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [user?.id, loadChats, decryptIncomingMessages]);

  useEffect(() => {
    if (selectedChatId && user) {
      loadMessages(selectedChatId, user.id);
    }
  }, [selectedChatId, user?.id]);

  const selectedChat = useMemo(
    () => chats.find((c) => c.id === selectedChatId) || null,
    [chats, selectedChatId],
  );

  const totalUnread = useMemo(
    () => chats.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [chats],
  );

  const handleToggleTheme = async (explicit?: ThemeMode) => {
    const next = explicit || (theme === 'dark' ? 'light' : 'dark');
    setTheme(next);
    if (user) {
      await apiFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ theme: next }),
      }).catch(() => {});
    }
  };

  const handleChangeLang = async (next: LangCode) => {
    setLang(next);
    if (user) {
      await apiFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ preferredLang: next }),
      }).catch(() => {});
    }
  };

  const handleChangeAppearance = async (next: AppearancePrefs) => {
    setAppearance(next);
    if (user) {
      const res = await apiFetch<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ appearanceJson: JSON.stringify(next) }),
      });
      setUser(res.user);
    }
  };

  const handleSendMessage = async (payload: {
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
  }) => {
    if (!selectedChatId || !user) return;
    let bodyToSend = payload.body;
    let isEncryptedPayload = false;

    if (selectedChat?.isEncrypted && selectedChat.peer && payload.kind === 'text' && payload.body) {
      const bundleRes = await apiFetch<{ bundle: any }>(
        `/api/encryption/bundle/${selectedChat.peer.id}`,
      );
      if (!bundleRes.bundle?.signedPreKeyPublic) {
        throw new Error('Suhbatdoshning E2EE ochiq kaliti hali mavjud emas');
      }
      const myBundle = await getOrCreateLocalKeyBundle(user.id);
      bodyToSend = await encryptE2eeMessage(
        payload.body,
        myBundle,
        bundleRes.bundle.signedPreKeyPublic,
      );
      isEncryptedPayload = true;
    }

    const mutationId = crypto.randomUUID();
    const res = await apiFetch<{ message: MessageItem }>(
      `/api/chats/${selectedChatId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          body: bodyToSend,
          isEncryptedPayload,
          clientMutationId: mutationId,
        }),
      },
    );

    if (isEncryptedPayload) {
      setDecryptedBodies((prev) => ({ ...prev, [res.message.id]: payload.body }));
    }

    setMessages((prev) =>
      prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
    );
    loadChats();
  };

  const openSavedMessages = useCallback(async () => {
    const res = await apiFetch<{ chatId: number }>('/api/chats', {
      method: 'POST',
      body: JSON.stringify({ type: 'self' }),
    });
    await loadChats();
    setSelectedChatId(res.chatId);
    setActiveNav('chats');
    setMobileShowThread(true);
  }, [loadChats]);

  const handleStartCall = (chat: ChatSummary, callType: 'audio' | 'video') => {
    const peerId = chat.peer?.id;
    setActiveCall({
      chatId: chat.id,
      peerUserId: peerId,
      peerName: chat.title,
      peerAvatar: chat.avatarUrl,
      callType,
      direction: 'outgoing',
      status: 'active',
    });
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          event: 'call:ring',
          data: { chatId: chat.id, targetUserId: peerId, callType },
        }),
      );
    }
  };

  const handleEndCall = async (durationSec: number) => {
    if (!activeCall) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          event: 'call:hangup',
          data: { chatId: activeCall.chatId, targetUserId: activeCall.peerUserId },
        }),
      );
    }
    await apiFetch('/api/calls', {
      method: 'POST',
      body: JSON.stringify({
        chatId: activeCall.chatId,
        calleeId: activeCall.peerUserId,
        callType: activeCall.callType,
        status: durationSec > 0 ? 'ended' : 'missed',
        durationSec,
      }),
    }).catch(() => {});
    setActiveCall(null);
  };

  const handleVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFaError(null);
    try {
      const res = await apiFetch<{ verified: boolean }>('/api/me/2fa/verify', {
        method: 'POST',
        body: JSON.stringify({ passcode: twoFaInput }),
      });
      if (res.verified) {
        setTwoFaUnlocked(true);
        setTwoFaInput('');
      }
    } catch (err: any) {
      setTwoFaError(err?.message || 'Notoʻgʻri parol');
    }
  };

  const [settingsCatTrigger, setSettingsCatTrigger] = useState<'account' | 'appearance'>('account');

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F5F6FA] dark:bg-[#09091a] flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-2 border-[#5578FF] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        theme={theme}
        onToggleTheme={() => handleToggleTheme()}
        lang={lang}
        onChangeLang={handleChangeLang}
        region={appearance.region}
        onChangeRegion={(nextRegion) =>
          setAppearance((prev) => ({ ...prev, region: nextRegion }))
        }
        onEmailAuthenticated={(accessToken, expiresInSec, profile) => {
          setEmailSessionToken(accessToken, expiresInSec);
          bootstrapSignedInUser(profile);
        }}
      />
    );
  }

  if (user.twoFactorEnabled && !twoFaUnlocked) {
    return (
      <div className="min-h-screen bg-[#F5F6FA] dark:bg-[#09091a] flex items-center justify-center p-4">
        <form
          onSubmit={handleVerify2FA}
          className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#131331] border border-[#DCE2EF] dark:border-white/10 shadow-[0_24px_60px_-20px_rgba(32,38,58,0.18)] dark:shadow-2xl p-6 space-y-4 text-center"
        >
          <div className="w-12 h-12 mx-auto rounded-2xl neon-gradient flex items-center justify-center text-white">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="font-display font-bold text-lg text-[#20263A] dark:text-white">
            Ikki bosqichli himoya
          </h2>
          <p className="text-xs text-[#737D94] dark:text-slate-400">
            Hisobingizga kirish uchun oʻrnatilgan 2FA parolingizni kiriting.
          </p>
          {twoFaError && <p className="text-xs text-rose-500">{twoFaError}</p>}
          <input
            type="password"
            autoFocus
            value={twoFaInput}
            onChange={(e) => setTwoFaInput(e.target.value)}
            placeholder="2FA Parol..."
            className="w-full px-4 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5578FF]/40"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl neon-gradient text-white text-sm font-semibold cursor-pointer"
          >
            Tasdiqlash
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="text-xs text-[#737D94] hover:text-rose-500 cursor-pointer"
          >
            Chiqish
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#F5F6FA] dark:bg-[#09091a] text-[#20263A] dark:text-slate-100 flex flex-col md:flex-row">
      <SidebarNav
        user={user}
        activeNav={activeNav}
        onSelectNav={(nav) => {
          setActiveNav(nav);
          if (nav !== 'chats') setMobileShowThread(false);
        }}
        totalUnread={totalUnread}
        theme={theme}
        region={appearance.region}
        onToggleTheme={() => handleToggleTheme()}
        onOpenGlobalSearch={() => setShowGlobalSearch(true)}
        onOpenNewChat={() => setShowNewChat(true)}
        onOpenSavedMessages={openSavedMessages}
        onOpenAvatarEditor={() => setShowAvatarEditor(true)}
        onOpenRegionSettings={() => {
          setSettingsCatTrigger('appearance');
          setActiveNav('settings');
          setMobileShowThread(false);
        }}
        onSignOut={handleSignOut}
        lang={lang}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => {
          setSidebarCollapsed((prev) => {
            const next = !prev;
            try {
              localStorage.setItem('uzm_sidebar_collapsed', String(next));
            } catch {}
            return next;
          });
        }}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      {activeNav !== 'chats' && (
        <div className="md:hidden px-4 py-3 bg-[#ECEFF7]/95 dark:bg-[#0e0e26] backdrop-blur-md border-b border-[#DCE2EF] dark:border-white/[0.07] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Menyuni ochish"
              className="p-2 rounded-xl bg-white dark:bg-white/[0.06] border border-[#DCE2EF] dark:border-transparent text-[#20263A] dark:text-slate-200 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="font-display font-bold text-sm text-[#20263A] dark:text-white">
              UZ Messenger
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowGlobalSearch(true)}
            className="p-2 rounded-xl bg-white dark:bg-white/[0.06] border border-[#DCE2EF] dark:border-transparent text-[#20263A] dark:text-slate-200 cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeNav === 'chats' && (
        <div className="flex-1 flex min-w-0 h-full overflow-hidden">
          <div
            className={`${
              mobileShowThread ? 'hidden md:flex' : 'flex'
            } w-full md:w-auto h-full`}
          >
            <ChatListPanel
              chats={chats}
              folders={folders}
              currentUserId={user.id}
              typingByChat={typingByChat}
              selectedChatId={selectedChatId}
              onSelectChat={(id) => {
                setSelectedChatId(id);
                setMobileShowThread(true);
              }}
              onOpenNewChat={() => setShowNewChat(true)}
              onOpenDiscover={() => setShowDiscover(true)}
              onOpenSavedMessages={openSavedMessages}
              onOpenMobileMenu={() => setMobileSidebarOpen(true)}
              onCreateFolder={async (name) => {
                await apiFetch('/api/folders', {
                  method: 'POST',
                  body: JSON.stringify({ name }),
                });
                await loadChats();
              }}
              onDeleteFolder={async (id) => {
                await apiFetch(`/api/folders/${id}`, { method: 'DELETE' });
                await loadChats();
              }}
              onUpdateChatMember={async (chatId, patch) => {
                await apiFetch(`/api/chats/${chatId}/member`, {
                  method: 'PATCH',
                  body: JSON.stringify(patch),
                });
                await loadChats();
              }}
              lang={lang}
              loading={chatsLoading}
            />
          </div>

          <div
            className={`${
              mobileShowThread ? 'flex' : 'hidden md:flex'
            } flex-1 min-w-0 h-full`}
          >
            <ChatThreadPanel
              chat={selectedChat}
              messages={messages}
              hasMoreMessages={hasMoreMessages}
              decryptedBodies={decryptedBodies}
              currentUser={user}
              typingUsers={selectedChatId ? typingByChat[selectedChatId] || [] : []}
              lang={lang}
              theme={theme}
              region={appearance.region}
              loading={messagesLoading}
              density={appearance.density}
              infoOpen={showChatInfo}
              onBack={() => setMobileShowThread(false)}
              onLoadOlder={loadOlderMessages}
              onSendMessage={handleSendMessage}
              onEditMessage={async (id, body) => {
                await apiFetch(`/api/messages/${id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ body }),
                });
              }}
              onDeleteMessage={async (id, scope) => {
                await apiFetch(`/api/messages/${id}?scope=${scope}`, {
                  method: 'DELETE',
                });
                if (scope === 'me') {
                  setMessages((prev) => prev.filter((m) => m.id !== id));
                }
              }}
              onPinMessage={async (id) => {
                await apiFetch(`/api/messages/${id}/pin`, { method: 'POST' });
              }}
              onReactMessage={async (id, emoji) => {
                await apiFetch(`/api/messages/${id}/react`, {
                  method: 'POST',
                  body: JSON.stringify({ emoji }),
                });
              }}
              onVotePoll={async (id, optionIndex) => {
                const res = await apiFetch<{ poll: MessageItem['poll'] }>(
                  `/api/messages/${id}/vote`,
                  {
                    method: 'POST',
                    body: JSON.stringify({ optionIndex }),
                  },
                );
                if (res.poll) {
                  setMessages((prev) =>
                    prev.map((m) => (m.id === id ? { ...m, poll: res.poll } : m)),
                  );
                }
              }}
              onPublishScheduled={async (id) => {
                const res = await apiFetch<{ message?: MessageItem }>(
                  `/api/messages/${id}/publish-now`,
                  { method: 'POST' },
                );
                if (res.message) {
                  setMessages((prev) =>
                    prev.map((m) => (m.id === id ? res.message! : m)),
                  );
                } else if (selectedChatId) {
                  await loadMessages(selectedChatId);
                }
                loadChats();
              }}
              onOpenPollCreator={() => setShowPollCreator(true)}
              onClearChatHistory={async () => {
                if (!selectedChatId) return;
                await apiFetch(`/api/chats/${selectedChatId}/clear`, { method: 'POST' });
                setMessages([]);
                await loadChats();
              }}
              onToggleMuteChat={async () => {
                if (!selectedChat) return;
                await apiFetch(`/api/chats/${selectedChat.id}/member`, {
                  method: 'PATCH',
                  body: JSON.stringify({ isMuted: !selectedChat.isMuted }),
                });
                await loadChats();
              }}
              onForwardMessage={(msg) => setForwardMsgs([msg])}
              onBulkForward={(msgs) => setForwardMsgs(msgs)}
              onOpenComments={(msg) => setCommentsMsg(msg)}
              onOpenSafetyVerify={() => setShowSafetyVerify(true)}
              onReportMessage={async (msg) => {
                await apiFetch('/api/reports', {
                  method: 'POST',
                  body: JSON.stringify({
                    targetMessageId: msg.id,
                    targetChatId: msg.chatId,
                    targetUserId: msg.senderId,
                    reason: 'Foydalanuvchi xabar ustidan shikoyat yubordi',
                  }),
                });
              }}
              onStartCall={(type) => selectedChat && handleStartCall(selectedChat, type)}
              onOpenChatInfo={() => setShowChatInfo((s) => !s)}
              onTyping={(isTyping) => {
                if (
                  selectedChatId &&
                  wsRef.current &&
                  wsRef.current.readyState === WebSocket.OPEN
                ) {
                  wsRef.current.send(
                    JSON.stringify({
                      event: isTyping ? 'typing:start' : 'typing:stop',
                      data: { chatId: selectedChatId },
                    }),
                  );
                }
              }}
              onSaveDraft={(draftText) => {
                if (!selectedChatId) return;
                apiFetch(`/api/chats/${selectedChatId}/member`, {
                  method: 'PATCH',
                  body: JSON.stringify({ draftText }),
                }).catch(() => {});
              }}
            />
          </div>

          {showChatInfo && selectedChat && (
            <ChatInfoModal
              chat={selectedChat}
              messages={messages}
              onClose={() => setShowChatInfo(false)}
              onChatUpdated={loadChats}
              onTogglePinChat={async () => {
                await apiFetch(`/api/chats/${selectedChat.id}/member`, {
                  method: 'PATCH',
                  body: JSON.stringify({ isPinned: !selectedChat.isPinned }),
                });
                await loadChats();
              }}
              onToggleMuteChat={async () => {
                await apiFetch(`/api/chats/${selectedChat.id}/member`, {
                  method: 'PATCH',
                  body: JSON.stringify({ isMuted: !selectedChat.isMuted }),
                });
                await loadChats();
              }}
              onLeaveChat={async () => {
                await apiFetch(`/api/chats/${selectedChat.id}/leave`, {
                  method: 'POST',
                });
                setShowChatInfo(false);
                setSelectedChatId(null);
                setMobileShowThread(false);
                await loadChats();
              }}
              onReportChat={async (reason) => {
                await apiFetch('/api/reports', {
                  method: 'POST',
                  body: JSON.stringify({
                    targetChatId: selectedChat.id,
                    targetUserId: selectedChat.peer?.id || null,
                    reason,
                  }),
                });
              }}
            />
          )}
        </div>
      )}

      {activeNav === 'contacts' && (
        <ContactsView
          onStartDirectChat={async (peerUserId) => {
            const res = await apiFetch<{ chatId: number }>('/api/chats', {
              method: 'POST',
              body: JSON.stringify({ type: 'direct', peerUserId }),
            });
            await loadChats();
            setSelectedChatId(res.chatId);
            setActiveNav('chats');
            setMobileShowThread(true);
          }}
        />
      )}

      {activeNav === 'calls' && (
        <CallsView
          onJoinChatCall={(chatId, type) => {
            const target = chats.find((c) => c.id === chatId);
            if (target) handleStartCall(target, type);
          }}
        />
      )}

      {activeNav === 'notes' && <NotesView />}

      {activeNav === 'privacy' && (
        <PrivacyView user={user} onProfileUpdated={(u) => setUser(u)} />
      )}

      {activeNav === 'settings' && (
        <SettingsView
          user={user}
          theme={theme}
          lang={lang}
          appearance={appearance}
          initialCategory={settingsCatTrigger}
          onToggleTheme={handleToggleTheme}
          onChangeLang={handleChangeLang}
          onChangeAppearance={handleChangeAppearance}
          onProfileUpdated={(u) => setUser(u)}
          onNavigatePrivacy={() => setActiveNav('privacy')}
          onSignedOutAfterDelete={handleSignOut}
        />
      )}

      {/* Modals & Call Overlay */}
      {showNewChat && (
        <NewChatModal
          onClose={() => setShowNewChat(false)}
          onChatCreated={async (chatId) => {
            await loadChats();
            setSelectedChatId(chatId);
            setActiveNav('chats');
            setMobileShowThread(true);
          }}
        />
      )}

      {showDiscover && (
        <DiscoverModal
          onClose={() => setShowDiscover(false)}
          onJoined={async (chatId) => {
            await loadChats();
            setSelectedChatId(chatId);
            setActiveNav('chats');
            setMobileShowThread(true);
          }}
        />
      )}

      {showGlobalSearch && (
        <GlobalSearchModal
          onClose={() => setShowGlobalSearch(false)}
          onSelectChat={(chatId) => {
            setSelectedChatId(chatId);
            setActiveNav('chats');
            setMobileShowThread(true);
          }}
          onStartDirectChat={async (peerUserId) => {
            const res = await apiFetch<{ chatId: number }>('/api/chats', {
              method: 'POST',
              body: JSON.stringify({ type: 'direct', peerUserId }),
            });
            await loadChats();
            setSelectedChatId(res.chatId);
            setActiveNav('chats');
            setMobileShowThread(true);
          }}
        />
      )}

      {forwardMsgs && (
        <ForwardModal
          chats={chats}
          messagesToForward={forwardMsgs}
          onClose={() => setForwardMsgs(null)}
          onForward={async (targetChatId) => {
            for (const m of forwardMsgs) {
              await apiFetch(`/api/messages/${m.id}/forward`, {
                method: 'POST',
                body: JSON.stringify({ targetChatId }),
              });
            }
            loadChats();
          }}
        />
      )}

      {commentsMsg && (
        <ChannelCommentsModal
          message={commentsMsg}
          onClose={() => setCommentsMsg(null)}
          onCommentAdded={() => selectedChatId && loadMessages(selectedChatId)}
        />
      )}

      {showSafetyVerify && selectedChat && (
        <SafetyVerifyModal
          currentUser={user}
          chat={selectedChat}
          onClose={() => setShowSafetyVerify(false)}
        />
      )}

      {showPollCreator && selectedChatId && (
        <PollCreatorModal
          onClose={() => setShowPollCreator(false)}
          onCreatePoll={async (pollPayload) => {
            await handleSendMessage({
              kind: 'poll',
              body: JSON.stringify(pollPayload),
            });
          }}
        />
      )}

      {activeCall && (
        <CallOverlay
          call={activeCall}
          ws={wsRef.current}
          onAcceptIncoming={() => {
            if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
              wsRef.current.send(
                JSON.stringify({
                  event: 'call:accept',
                  data: {
                    chatId: activeCall.chatId,
                    targetUserId: activeCall.peerUserId,
                  },
                }),
              );
            }
            setActiveCall((prev) => (prev ? { ...prev, status: 'active' } : prev));
          }}
          onEndCall={handleEndCall}
        />
      )}

      {showAvatarEditor && (
        <AvatarEditorModal
          user={user}
          onClose={() => setShowAvatarEditor(false)}
          onAvatarUpdated={(u) => setUser(u)}
        />
      )}
    </div>
  );
}
