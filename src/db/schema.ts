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
    role: text('role').default('user').notNull(), // 'user' | 'moderator' | 'admin'
    privacyLastSeen: text('privacy_last_seen').default('everyone').notNull(), // 'everyone' | 'contacts' | 'nobody'
    privacyProfilePhoto: text('privacy_profile_photo').default('everyone').notNull(),
    privacyCalls: text('privacy_calls').default('everyone').notNull(),
    preferredLang: text('preferred_lang').default('uz').notNull(), // 'uz' | 'en' | 'ru'
    theme: text('theme').default('dark').notNull(), // 'dark' | 'light'
    isSuspended: boolean('is_suspended').default(false).notNull(),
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
    platform: text('platform').notNull(), // 'web' | 'windows' | 'android' | 'ios'
    userAgent: text('user_agent'),
    ipAddress: text('ip_address'),
    lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
    isRevoked: boolean('is_revoked').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('devices_user_idx').on(table.userId)],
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
    kind: text('kind').default('text').notNull(), // 'text' | 'image' | 'video' | 'audio' | 'voice' | 'document' | 'system'
    body: text('body').default('').notNull(),
    mediaUrl: text('media_url'),
    mediaMime: text('media_mime'),
    mediaName: text('media_name'),
    mediaSize: integer('media_size'),
    mediaDurationSec: integer('media_duration_sec'),
    isPinned: boolean('is_pinned').default(false).notNull(),
    isEdited: boolean('is_edited').default(false).notNull(),
    isDeleted: boolean('is_deleted').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('messages_chat_created_idx').on(table.chatId, table.createdAt),
    index('messages_sender_idx').on(table.senderId),
  ],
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
    status: text('status').default('sent').notNull(), // 'sent' | 'delivered' | 'read'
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
    callType: text('call_type').default('audio').notNull(), // 'audio' | 'video' | 'group'
    status: text('status').default('ringing').notNull(), // 'ringing' | 'active' | 'ended' | 'missed' | 'declined'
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
  status: text('status').default('open').notNull(), // 'open' | 'reviewed' | 'resolved' | 'dismissed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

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
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_created_idx').on(table.createdAt)],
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
  keyAlgorithm: text('key_algorithm').default('X25519-Ed25519-Planned').notNull(),
  verified: boolean('verified').default(false).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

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
}));

export const messageReactionsRelations = relations(messageReactions, ({ one }) => ({
  message: one(messages, { fields: [messageReactions.messageId], references: [messages.id] }),
  user: one(users, { fields: [messageReactions.userId], references: [users.id] }),
}));

export const messageReceiptsRelations = relations(messageReceipts, ({ one }) => ({
  message: one(messages, { fields: [messageReceipts.messageId], references: [messages.id] }),
  user: one(users, { fields: [messageReceipts.userId], references: [users.id] }),
}));
