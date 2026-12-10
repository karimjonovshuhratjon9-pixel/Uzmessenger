export type ThemeMode = 'dark' | 'light';
export type LangCode = 'uz' | 'en' | 'ru';
export type SystemRole = 'user' | 'support' | 'moderator' | 'admin' | 'super_admin';
export type NeonAccent = 'indigo' | 'cyan' | 'violet' | 'emerald';

export type NavSection =
  | 'chats'
  | 'contacts'
  | 'calls'
  | 'notes'
  | 'privacy'
  | 'settings';

export type UzbekistanRegionId =
  | 'standard'
  | 'andijon'
  | 'buxoro'
  | 'fargona'
  | 'jizzax'
  | 'namangan'
  | 'navoiy'
  | 'qashqadaryo'
  | 'samarqand'
  | 'sirdaryo'
  | 'surxondaryo'
  | 'toshkent_vil'
  | 'xorazm'
  | 'qoraqalpogiston'
  | 'toshkent_shahar';

export interface AppearancePrefs {
  themePreference?: 'system' | 'dark' | 'light';
  accent?: NeonAccent;
  fontSize?: 'sm' | 'md' | 'lg';
  density?: 'compact' | 'comfortable';
  chatBg?: 'grid' | 'aurora' | 'minimal';
  region?: UzbekistanRegionId;
  reducedMotion?: boolean;
}

export interface NotificationPrefs {
  directSound: boolean;
  groupSound: boolean;
  channelSound: boolean;
  previewText: boolean;
  dndEnabled: boolean;
  dndStart: string;
  dndEnd: string;
}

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
  role: SystemRole;
  privacyLastSeen: 'everyone' | 'contacts' | 'nobody';
  privacyProfilePhoto: 'everyone' | 'contacts' | 'nobody';
  privacyCalls: 'everyone' | 'contacts' | 'nobody';
  privacyPhone: 'everyone' | 'contacts' | 'nobody';
  privacyOnline: 'everyone' | 'contacts' | 'nobody';
  privacyGroupInvite: 'everyone' | 'contacts' | 'nobody';
  twoFactorEnabled: boolean;
  loginAlertsEnabled: boolean;
  notificationsJson: string | null;
  appearanceJson: string | null;
  storageQuotaMb: number;
  storageUsedBytes: number;
  preferredLang: LangCode;
  theme: ThemeMode;
}

export interface ChatFolder {
  id: number;
  userId: number;
  name: string;
  includeTypes: string;
  createdAt: string;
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
  slowModeSec: number;
  isEncrypted: boolean;
  discussionChatId: number | null;
  permissionsJson: string | null;
  memberRole: string;
  unreadCount: number;
  isPinned: boolean;
  isMuted: boolean;
  isArchived: boolean;
  folderId: number | null;
  draftText: string;
  memberCount: number;
  isSelfChat?: boolean;
  peer: ChatPeer | null;
  lastMessage: {
    id: number;
    senderId?: number | null;
    kind: string;
    body: string;
    mediaName: string | null;
    isDeleted: boolean;
    isEncryptedPayload?: boolean;
    deliveryStatus?: 'sent' | 'delivered' | 'read';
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

export interface PollOptionSummary {
  text: string;
  count: number;
  percentage: number;
}

export interface PollData {
  question: string;
  options: PollOptionSummary[];
  allowsMultiple: boolean;
  isAnonymous: boolean;
  isQuiz: boolean;
  correctOptionIndex?: number | null;
  totalVotes: number;
  myVotes: number[];
}

export interface MessageItem {
  id: number;
  chatId: number;
  senderId: number | null;
  clientMutationId: string | null;
  replyToId: number | null;
  forwardedFromChatId: number | null;
  topic: string | null;
  kind:
    | 'text'
    | 'image'
    | 'video'
    | 'audio'
    | 'voice'
    | 'document'
    | 'contact'
    | 'poll'
    | 'sticker'
    | 'system';
  body: string;
  mediaUrl: string | null;
  mediaMime: string | null;
  mediaName: string | null;
  mediaSize: number | null;
  mediaDurationSec: number | null;
  linkPreviewJson: string | null;
  isPinned: boolean;
  isEdited: boolean;
  isDeleted: boolean;
  isSilent: boolean;
  isEncryptedPayload: boolean;
  scheduledAt: string | null;
  isScheduledPending: boolean;
  viewsCount: number;
  commentsCount?: number;
  createdAt: string;
  updatedAt: string;
  senderName: string | null;
  senderAvatar: string | null;
  reactions: MessageReaction[];
  poll?: PollData | null;
  deliveryStatus: 'sent' | 'delivered' | 'read';
  replyTo: {
    id: number;
    senderName: string;
    body: string;
    kind: string;
  } | null;
}

export interface ChannelCommentItem {
  id: number;
  messageId: number;
  userId: number;
  body: string;
  createdAt: string;
  displayName: string;
  avatarUrl: string | null;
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

export interface SupportTicketItem {
  id: number;
  userId: number;
  subject: string;
  message: string;
  status: 'open' | 'answered' | 'closed';
  adminReply: string | null;
  createdAt: string;
  updatedAt: string;
  userName?: string;
}
