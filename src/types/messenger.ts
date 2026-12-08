export type ThemeMode = 'dark' | 'light';
export type LangCode = 'uz' | 'en' | 'ru';

export type NavSection =
  | 'chats'
  | 'contacts'
  | 'calls'
  | 'notes'
  | 'privacy'
  | 'settings'
  | 'admin';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  phone: string | null;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  statusText: string | null;
  isOnline: boolean;
  lastSeenAt: string;
  role: 'user' | 'moderator' | 'admin';
  privacyLastSeen: 'everyone' | 'contacts' | 'nobody';
  privacyProfilePhoto: 'everyone' | 'contacts' | 'nobody';
  privacyCalls: 'everyone' | 'contacts' | 'nobody';
  preferredLang: LangCode;
  theme: ThemeMode;
}

export interface ChatPeer {
  id: number;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  isOnline: boolean;
  lastSeenAt: string | null;
  bio: string | null;
}

export interface ChatSummary {
  id: number;
  type: 'direct' | 'group' | 'channel';
  title: string;
  description: string | null;
  avatarUrl: string | null;
  isPublic: boolean;
  inviteSlug: string | null;
  ownerId: number | null;
  memberRole: string;
  unreadCount: number;
  isPinned: boolean;
  isMuted: boolean;
  draftText: string;
  memberCount: number;
  peer: ChatPeer | null;
  lastMessage: {
    id: number;
    kind: string;
    body: string;
    mediaName: string | null;
    isDeleted: boolean;
    createdAt: string;
    senderName: string | null;
  } | null;
  updatedAt: string;
}

export interface MessageReaction {
  emoji: string;
  count: number;
  userIds: number[];
}

export interface MessageItem {
  id: number;
  chatId: number;
  senderId: number | null;
  clientMutationId: string | null;
  replyToId: number | null;
  forwardedFromChatId: number | null;
  kind: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'document' | 'system';
  body: string;
  mediaUrl: string | null;
  mediaMime: string | null;
  mediaName: string | null;
  mediaSize: number | null;
  mediaDurationSec: number | null;
  isPinned: boolean;
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  senderName: string | null;
  senderAvatar: string | null;
  reactions: MessageReaction[];
  deliveryStatus: 'sent' | 'delivered' | 'read';
  replyTo: {
    id: number;
    senderName: string;
    body: string;
    kind: string;
  } | null;
}

export interface ContactItem {
  id: number;
  alias: string | null;
  isBlocked: boolean;
  contactUserId: number;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  bio: string | null;
  phone: string | null;
  isOnline: boolean;
  lastSeenAt: string;
  statusText: string | null;
}

export interface NoteItem {
  id: number;
  title: string;
  content: string;
  isPinned: boolean;
  colorTag: 'indigo' | 'emerald' | 'amber' | 'rose';
  createdAt: string;
  updatedAt: string;
}

export interface CallRecord {
  id: number;
  chatId: number;
  callerId: number;
  calleeId: number | null;
  callType: 'audio' | 'video' | 'group';
  status: 'ringing' | 'active' | 'ended' | 'missed' | 'declined';
  startedAt: string;
  endedAt: string | null;
  durationSec: number;
}

export interface DeviceItem {
  id: number;
  deviceName: string;
  platform: string;
  userAgent: string | null;
  ipAddress: string | null;
  lastActiveAt: string;
  createdAt: string;
}

export interface AdminOverview {
  metrics: {
    totalUsers: number;
    totalChats: number;
    totalMessages: number;
    openReports: number;
    outboxEvents: number;
    activeWebSockets: number;
    onlineUsers: number;
    dbLatencyMs: number;
    memoryMb: number;
    uptimeSec: number;
  };
  users: Array<{
    id: number;
    displayName: string;
    email: string;
    username: string | null;
    role: string;
    isOnline: boolean;
    isSuspended: boolean;
    createdAt: string;
  }>;
  reports: Array<{
    id: number;
    reporterId: number | null;
    targetUserId: number | null;
    targetChatId: number | null;
    targetMessageId: number | null;
    reason: string;
    status: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: number;
    actorId: number | null;
    action: string;
    targetType: string;
    targetId: string | null;
    details: string | null;
    createdAt: string;
  }>;
  settings: Array<{
    key: string;
    value: string;
    description: string | null;
  }>;
}
