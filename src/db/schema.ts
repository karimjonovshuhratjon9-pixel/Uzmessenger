import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    phone: text('phone'),
    username: text('username').unique(),
    displayName: text('display_name').notNull(),
    avatarUrl: text('avatar_url'),
    bio: text('bio').default('UzMessenger foydalanuvchisi'),
    statusText: text('status_text').default('Onlayn'),
    isOnline: boolean('is_online').default(false).notNull(),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
    role: text('role').default('user').notNull(), // 'user' | 'support' | 'moderator' | 'admin' | 'super_admin'
    privacyLastSeen: text('privacy_last_seen').default('everyone').notNull(),
    privacyProfilePhoto: text('privacy_profile_photo').default('everyone').notNull(),
    privacyCalls: text('privacy_calls').default('everyone').notNull(),
    privacyPhone: text('privacy_phone').default('contacts').notNull(),
    privacyOnline: text('privacy_online').default('everyone').notNull(),
    privacyGroupInvite: text('privacy_group_invite').default('everyone').notNull(),
    twoFactorEnabled: boolean('two_factor_enabled').default(false).notNull(),
    twoFactorHash: text('two_factor_hash'),
    loginAlertsEnabled: boolean('login_alerts_enabled').default(true).notNull(),
    notificationsJson: text('notifications_json'),
    appearanceJson: text('appearance_json'),
    storageQuotaMb: integer('storage_quota_mb').default(500).notNull(),
    storageUsedBytes: integer('storage_used_bytes').default(0).notNull(),
    preferredLang: text('preferred_lang').default('uz').notNull(),
    theme: text('theme').default('dark').notNull(),
    isSuspended: boolean('is_suspended').default(false).notNull(),
    passwordHash: text('password_hash'),
    adminPasswordHash: text('admin_password_hash'),
    adminMfaSecret: text('admin_mfa_secret'),
    adminMfaEnabled: boolean('admin_mfa_enabled').default(false).notNull(),
    adminRecoveryHashesJson: text('admin_recovery_hashes_json'),
    adminFailedAttempts: integer('admin_failed_attempts').default(0).notNull(),
    adminLockedUntil: timestamp('admin_locked_until'),
    adminAccessSuspended: boolean('admin_access_suspended').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_email_idx').on(table.email),
    index('users_username_idx').on(table.username),
  ],
);

export const devices = pgTable(
  'devices',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    deviceName: text('device_name').notNull(),
    platform: text('platform').notNull(),
    userAgent: text('user_agent'),
    ipAddress: text('ip_address'),
    lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
    isRevoked: boolean('is_revoked').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('devices_user_idx').on(table.userId)],
);

export const emailAuthCodes = pgTable(
  'email_auth_codes',
  {
    id: serial('id').primaryKey(),
    email: text('email').notNull(),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').default(0).notNull(),
    maxAttempts: integer('max_attempts').default(5).notNull(),
    ipAddress: text('ip_address'),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('email_auth_codes_email_idx').on(table.email, table.createdAt)],
);

export const emailAuthSessions = pgTable(
  'email_auth_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: text('session_id').notNull().unique(),
    refreshTokenHash: text('refresh_token_hash').notNull(),
    deviceName: text('device_name').default('Web Brauzer').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('email_auth_sessions_user_idx').on(table.userId),
    index('email_auth_sessions_sid_idx').on(table.sessionId),
  ],
);

export const contacts = pgTable(
  'contacts',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    contactUserId: integer('contact_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    alias: text('alias'),
    isBlocked: boolean('is_blocked').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('contacts_owner_contact_uq').on(table.ownerId, table.contactUserId),
  ],
);

export const chatFolders = pgTable(
  'chat_folders',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    includeTypes: text('include_types').default('all').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('chat_folders_user_idx').on(table.userId)],
);

export const chats = pgTable(
  'chats',
  {
    id: serial('id').primaryKey(),
    type: text('type').notNull(), // 'direct' | 'group' | 'channel'
    title: text('title'),
    description: text('description'),
    avatarUrl: text('avatar_url'),
    isPublic: boolean('is_public').default(false).notNull(),
    inviteSlug: text('invite_slug').unique(),
    ownerId: integer('owner_id').references(() => users.id, { onDelete: 'set null' }),
    slowModeSec: integer('slow_mode_sec').default(0).notNull(),
    isEncrypted: boolean('is_encrypted').default(false).notNull(),
    discussionChatId: integer('discussion_chat_id'),
    permissionsJson: text('permissions_json'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('chats_type_idx').on(table.type)],
);

export const chatMembers = pgTable(
  'chat_members',
  {
    id: serial('id').primaryKey(),
    chatId: integer('chat_id')
      .references(() => chats.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').default('member').notNull(), // 'owner' | 'admin' | 'moderator' | 'member'
    unreadCount: integer('unread_count').default(0).notNull(),
    isPinned: boolean('is_pinned').default(false).notNull(),
    isMuted: boolean('is_muted').default(false).notNull(),
    isArchived: boolean('is_archived').default(false).notNull(),
    folderId: integer('folder_id'),
    isBanned: boolean('is_banned').default(false).notNull(),
    restrictedUntil: timestamp('restricted_until'),
    lastMessageAt: timestamp('last_message_at'),
    draftText: text('draft_text').default(''),
    lastReadMessageId: integer('last_read_message_id'),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('chat_members_chat_user_uq').on(table.chatId, table.userId),
    index('chat_members_user_idx').on(table.userId),
  ],
);

export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    chatId: integer('chat_id')
      .references(() => chats.id, { onDelete: 'cascade' })
      .notNull(),
    senderId: integer('sender_id')
      .references(() => users.id, { onDelete: 'set null' }),
    clientMutationId: text('client_mutation_id').unique(),
    replyToId: integer('reply_to_id'),
    forwardedFromChatId: integer('forwarded_from_chat_id'),
    topic: text('topic'),
    kind: text('kind').default('text').notNull(), // 'text' | 'image' | 'video' | 'audio' | 'voice' | 'document' | 'contact' | 'system'
    body: text('body').default('').notNull(),
    mediaUrl: text('media_url'),
    mediaMime: text('media_mime'),
    mediaName: text('media_name'),
    mediaSize: integer('media_size'),
    mediaDurationSec: integer('media_duration_sec'),
    linkPreviewJson: text('link_preview_json'),
    isPinned: boolean('is_pinned').default(false).notNull(),
    isEdited: boolean('is_edited').default(false).notNull(),
    isDeleted: boolean('is_deleted').default(false).notNull(),
    isSilent: boolean('is_silent').default(false).notNull(),
    isEncryptedPayload: boolean('is_encrypted_payload').default(false).notNull(),
    scheduledAt: timestamp('scheduled_at'),
    isScheduledPending: boolean('is_scheduled_pending').default(false).notNull(),
    viewsCount: integer('views_count').default(1).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('messages_chat_created_idx').on(table.chatId, table.createdAt),
    index('messages_sender_idx').on(table.senderId),
    index('messages_scheduled_idx').on(table.isScheduledPending, table.scheduledAt),
  ],
);

export const hiddenMessages = pgTable(
  'hidden_messages',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('hidden_msg_user_uq').on(table.messageId, table.userId)],
);

export const channelComments = pgTable(
  'channel_comments',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('channel_comments_msg_idx').on(table.messageId)],
);

export const messageReceipts = pgTable(
  'message_receipts',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').default('sent').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('receipts_msg_user_uq').on(table.messageId, table.userId),
  ],
);

export const messageReactions = pgTable(
  'message_reactions',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    emoji: text('emoji').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('reactions_msg_user_emoji_uq').on(
      table.messageId,
      table.userId,
      table.emoji,
    ),
  ],
);

export const pollVotes = pgTable(
  'poll_votes',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    optionIndex: integer('option_index').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('poll_votes_msg_user_opt_uq').on(
      table.messageId,
      table.userId,
      table.optionIndex,
    ),
    index('poll_votes_msg_idx').on(table.messageId),
  ],
);

export const calls = pgTable(
  'calls',
  {
    id: serial('id').primaryKey(),
    chatId: integer('chat_id')
      .references(() => chats.id, { onDelete: 'cascade' })
      .notNull(),
    callerId: integer('caller_id')
      .references(() => users.id, { onDelete: 'set null' })
      .notNull(),
    calleeId: integer('callee_id').references(() => users.id, { onDelete: 'set null' }),
    callType: text('call_type').default('audio').notNull(),
    status: text('status').default('ringing').notNull(),
    startedAt: timestamp('started_at').defaultNow().notNull(),
    endedAt: timestamp('ended_at'),
    durationSec: integer('duration_sec').default(0).notNull(),
  },
  (table) => [index('calls_chat_idx').on(table.chatId)],
);

export const notes = pgTable(
  'notes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    content: text('content').default('').notNull(),
    isPinned: boolean('is_pinned').default(false).notNull(),
    colorTag: text('color_tag').default('indigo').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('notes_user_idx').on(table.userId)],
);

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'set null' }),
  targetUserId: integer('target_user_id').references(() => users.id, { onDelete: 'set null' }),
  targetChatId: integer('target_chat_id').references(() => chats.id, { onDelete: 'set null' }),
  targetMessageId: integer('target_message_id').references(() => messages.id, { onDelete: 'set null' }),
  reason: text('reason').notNull(),
  status: text('status').default('open').notNull(),
  appealReason: text('appeal_reason'),
  appealStatus: text('appeal_status'),
  moderationNotes: text('moderation_notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportTickets = pgTable(
  'support_tickets',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    subject: text('subject').notNull(),
    message: text('message').notNull(),
    status: text('status').default('open').notNull(), // 'open' | 'answered' | 'closed'
    adminReply: text('admin_reply'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('support_user_idx').on(table.userId)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    details: text('details'),
    ipAddress: text('ip_address'),
    sessionId: text('session_id'),
    result: text('result').default('success').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_created_idx').on(table.createdAt)],
);

export const adminSessions = pgTable(
  'admin_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: text('session_id').notNull().unique(),
    refreshTokenHash: text('refresh_token_hash').notNull(),
    csrfToken: text('csrf_token').notNull(),
    deviceName: text('device_name').default('UzMessenger Control').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    mfaVerified: boolean('mfa_verified').default(false).notNull(),
    lastReauthAt: timestamp('last_reauth_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('admin_sessions_user_idx').on(table.userId),
    index('admin_sessions_sid_idx').on(table.sessionId),
  ],
);

export const adminLoginEvents = pgTable(
  'admin_login_events',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    emailAttempt: text('email_attempt').notNull(),
    eventType: text('event_type').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    details: text('details'),
    isSuspicious: boolean('is_suspicious').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('admin_login_events_created_idx').on(table.createdAt)],
);

export const adminPasswordResets = pgTable(
  'admin_password_resets',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    createdByAdminId: integer('created_by_admin_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('admin_resets_user_idx').on(table.userId)],
);

export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: serial('id').primaryKey(),
    eventType: text('event_type').notNull(),
    aggregateId: text('aggregate_id').notNull(),
    payload: text('payload').notNull(),
    status: text('status').default('pending').notNull(),
    attempts: integer('attempts').default(0).notNull(),
    lastError: text('last_error'),
    processedAt: timestamp('processed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('outbox_status_idx').on(table.status)],
);

export const encryptionMetadata = pgTable('encryption_metadata', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  deviceId: integer('device_id').references(() => devices.id, { onDelete: 'cascade' }),
  identityKeyPublic: text('identity_key_public').notNull(),
  signedPreKeyPublic: text('signed_pre_key_public').notNull(),
  keyAlgorithm: text('key_algorithm').default('ECDH-P256-AES-GCM-256').notNull(),
  fingerprint: text('fingerprint'),
  verified: boolean('verified').default(false).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const oneTimePrekeys = pgTable(
  'one_time_prekeys',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    keyId: text('key_id').notNull(),
    publicKey: text('public_key').notNull(),
    used: boolean('used').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('otpk_user_idx').on(table.userId, table.used)],
);

export const systemSettings = pgTable('system_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  description: text('description'),
  updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ many }) => ({
  devices: many(devices),
  memberships: many(chatMembers),
  messages: many(messages),
  notes: many(notes),
  folders: many(chatFolders),
}));

export const chatsRelations = relations(chats, ({ many, one }) => ({
  members: many(chatMembers),
  messages: many(messages),
  owner: one(users, { fields: [chats.ownerId], references: [users.id] }),
}));

export const chatMembersRelations = relations(chatMembers, ({ one }) => ({
  chat: one(chats, { fields: [chatMembers.chatId], references: [chats.id] }),
  user: one(users, { fields: [chatMembers.userId], references: [users.id] }),
}));

export const messagesRelations = relations(messages, ({ one, many }) => ({
  chat: one(chats, { fields: [messages.chatId], references: [chats.id] }),
  sender: one(users, { fields: [messages.senderId], references: [users.id] }),
  reactions: many(messageReactions),
  receipts: many(messageReceipts),
  comments: many(channelComments),
  pollVotes: many(pollVotes),
}));

export const messageReactionsRelations = relations(messageReactions, ({ one }) => ({
  message: one(messages, { fields: [messageReactions.messageId], references: [messages.id] }),
  user: one(users, { fields: [messageReactions.userId], references: [users.id] }),
}));

export const messageReceiptsRelations = relations(messageReceipts, ({ one }) => ({
  message: one(messages, { fields: [messageReceipts.messageId], references: [messages.id] }),
  user: one(users, { fields: [messageReceipts.userId], references: [users.id] }),
}));
