import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { Menu } from 'lucide-react';
import { auth } from './lib/firebase.ts';
import { apiFetch, createAuthenticatedSocket } from './lib/api.ts';
import type {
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
import { AdminPanel } from './components/AdminPanel.tsx';
import { type ActiveCallState, CallOverlay } from './components/CallOverlay.tsx';
import {
  ChatInfoModal,
  DiscoverModal,
  ForwardModal,
  NewChatModal,
} from './components/Modals.tsx';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [lang, setLang] = useState<LangCode>('uz');
  const [activeNav, setActiveNav] = useState<NavSection>('chats');

  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [selectedChatId, setSelectedChatId] = useState<number | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [typingByChat, setTypingByChat] = useState<Record<number, string[]>>({});

  const [showNewChat, setShowNewChat] = useState(false);
  const [showDiscover, setShowDiscover] = useState(false);
  const [showChatInfo, setShowChatInfo] = useState(false);
  const [forwardMsg, setForwardMsg] = useState<MessageItem | null>(null);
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

  // Apply Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  const loadChats = useCallback(async () => {
    setChatsLoading(true);
    try {
      const res = await apiFetch<{ chats: ChatSummary[] }>('/api/chats');
      setChats(res.chats);
      if (!selectedChatIdRef.current && res.chats.length > 0) {
        setSelectedChatId(res.chats[0].id);
      }
    } finally {
      setChatsLoading(false);
    }
  }, []);

  const loadMessages = useCallback(async (chatId: number) => {
    setMessagesLoading(true);
    try {
      const res = await apiFetch<{ messages: MessageItem[] }>(
        `/api/chats/${chatId}/messages`,
      );
      setMessages(res.messages);
      await apiFetch(`/api/chats/${chatId}/member`, {
        method: 'PATCH',
        body: JSON.stringify({ markRead: true }),
      });
      setChats((prev) =>
        prev.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c)),
      );
    } finally {
      setMessagesLoading(false);
    }
  }, []);

  // Auth listener & Session bootstrap
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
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
        setUser(res.user);
        if (res.user.theme === 'light' || res.user.theme === 'dark') {
          setTheme(res.user.theme);
        }
        if (
          res.user.preferredLang === 'uz' ||
          res.user.preferredLang === 'en' ||
          res.user.preferredLang === 'ru'
        ) {
          setLang(res.user.preferredLang);
        }
        await loadChats();
      } catch (err) {
        console.error('Session init failed:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [loadChats]);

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
                    ? { ...m, isDeleted: true, body: 'Xabar oʻchirildi' }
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
            } else if (event === 'chat:created') {
              loadChats();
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
      } catch (err) {
        if (!cancelled) reconnectTimer = window.setTimeout(connect, 4000);
      }
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [user?.id, loadChats]);

  useEffect(() => {
    if (selectedChatId && user) {
      loadMessages(selectedChatId);
    }
  }, [selectedChatId, user?.id, loadMessages]);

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

  const handleSendMessage = async (payload: {
    kind: MessageItem['kind'];
    body: string;
    replyToId?: number | null;
    mediaUrl?: string;
    mediaMime?: string;
    mediaName?: string;
    mediaSize?: number;
    mediaDurationSec?: number;
  }) => {
    if (!selectedChatId) return;
    const mutationId = crypto.randomUUID();
    const res = await apiFetch<{ message: MessageItem }>(
      `/api/chats/${selectedChatId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, clientMutationId: mutationId }),
      },
    );
    setMessages((prev) =>
      prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
    );
    loadChats();
  };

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

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f4f6fc] dark:bg-[#09091a] flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin" />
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
      />
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#f4f6fc] dark:bg-[#09091a] text-slate-900 dark:text-slate-100 flex flex-col md:flex-row">
      <SidebarNav
        user={user}
        activeNav={activeNav}
        onSelectNav={(nav) => {
          setActiveNav(nav);
          if (nav !== 'chats') setMobileShowThread(false);
        }}
        totalUnread={totalUnread}
        theme={theme}
        onToggleTheme={() => handleToggleTheme()}
        onSignOut={() => signOut(auth)}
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
        <div className="md:hidden px-4 py-3 bg-white dark:bg-[#0e0e26] border-b border-slate-200 dark:border-white/[0.07] flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label="Menyuni ochish"
            className="p-2 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
          <span className="font-display font-bold text-sm text-slate-900 dark:text-white">
            UZ Messenger
          </span>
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
              selectedChatId={selectedChatId}
              onSelectChat={(id) => {
                setSelectedChatId(id);
                setMobileShowThread(true);
              }}
              onOpenNewChat={() => setShowNewChat(true)}
              onOpenDiscover={() => setShowDiscover(true)}
              onOpenSavedMessages={async () => {
                const res = await apiFetch<{ chatId: number }>('/api/chats', {
                  method: 'POST',
                  body: JSON.stringify({ type: 'self' }),
                });
                await loadChats();
                setSelectedChatId(res.chatId);
                setMobileShowThread(true);
              }}
              onOpenMobileMenu={() => setMobileSidebarOpen(true)}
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
              currentUser={user}
              typingUsers={selectedChatId ? typingByChat[selectedChatId] || [] : []}
              lang={lang}
              loading={messagesLoading}
              onBack={() => setMobileShowThread(false)}
              onSendMessage={handleSendMessage}
              onEditMessage={async (id, body) => {
                await apiFetch(`/api/messages/${id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ body }),
                });
              }}
              onDeleteMessage={async (id) => {
                await apiFetch(`/api/messages/${id}`, { method: 'DELETE' });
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
              onForwardMessage={(msg) => setForwardMsg(msg)}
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
              onOpenChatInfo={() => setShowChatInfo(true)}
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
          onToggleTheme={handleToggleTheme}
          onChangeLang={handleChangeLang}
          onProfileUpdated={(u) => setUser(u)}
        />
      )}

      {activeNav === 'admin' && <AdminPanel />}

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

      {forwardMsg && (
        <ForwardModal
          chats={chats}
          message={forwardMsg}
          onClose={() => setForwardMsg(null)}
          onForward={async (targetChatId) => {
            await apiFetch(`/api/messages/${forwardMsg.id}/forward`, {
              method: 'POST',
              body: JSON.stringify({ targetChatId }),
            });
            loadChats();
          }}
        />
      )}

      {showChatInfo && selectedChat && (
        <ChatInfoModal
          chat={selectedChat}
          messages={messages}
          onClose={() => setShowChatInfo(false)}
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
    </div>
  );
}
