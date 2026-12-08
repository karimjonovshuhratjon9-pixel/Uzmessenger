import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import multer from 'multer';
import { WebSocket, WebSocketServer } from 'ws';
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db, pool } from './src/db/index.ts';
import {
  auditLogs,
  calls,
  chatMembers,
  chats,
  contacts,
  devices,
  encryptionMetadata,
  messageReactions,
  messageReceipts,
  messages,
  notes,
  outboxEvents,
  reports,
  systemSettings,
  users,
} from './src/db/schema.ts';
import {
  ensureDefaultSystemSettings,
  initializeRealUserWorkspace,
} from './src/db/seed.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  type AuthRequest,
  getOrCreateDbUser,
  requireAdmin,
  requireAuth,
} from './src/middleware/auth.ts';

const PORT = Number(process.env.PORT || 3000);
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const ALLOWED_MIME_PREFIXES = [
  'image/',
  'video/',
  'audio/',
  'application/pdf',
  'text/plain',
  'application/zip',
  'application/vnd.',
  'application/msword',
];

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).slice(0, 12).replace(/[^a-zA-Z0-9.]/g, '');
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ALLOWED_MIME_PREFIXES.some((prefix) =>
      file.mimetype.startsWith(prefix),
    );
    if (!allowed) {
      cb(new Error('Ruxsat etilmagan fayl turi'));
      return;
    }
    cb(null, true);
  },
});

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);
app.use(express.json({ limit: '4mb' }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api', apiLimiter);
app.use('/api/auth', authLimiter);

app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  }),
);

// WebSocket state: userId -> Set<WebSocket>
const wsClients = new Map<number, Set<WebSocket>>();

function sendToUsers(userIds: number[], event: string, data: unknown) {
  const payload = JSON.stringify({ event, data });
  for (const uid of userIds) {
    const sockets = wsClients.get(uid);
    if (!sockets) continue;
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(payload);
      }
    }
  }
}

async function getChatMemberIds(chatId: number): Promise<number[]> {
  const rows = await db
    .select({ userId: chatMembers.userId })
    .from(chatMembers)
    .where(eq(chatMembers.chatId, chatId));
  return rows.map((r) => r.userId);
}

async function broadcastToChat(chatId: number, event: string, data: unknown) {
  const memberIds = await getChatMemberIds(chatId);
  sendToUsers(memberIds, event, data);
}

// 1. Health Endpoint
app.get('/api/health', async (_req, res) => {
  const start = performance.now();
  try {
    await db.execute(sql`SELECT 1`);
    const dbLatencyMs = Math.round((performance.now() - start) * 100) / 100;
    let totalWs = 0;
    for (const set of wsClients.values()) totalWs += set.size;

    res.json({
      status: 'ok',
      database: 'connected',
      dbLatencyMs,
      activeWebSockets: totalWs,
      onlineUsers: wsClients.size,
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Health check failed:', error);
    res.status(503).json({ status: 'degraded', error: 'Database unreachable' });
  }
});

// 2. Session & Device Bootstrap
app.post('/api/auth/session', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const { deviceName, platform } = req.body || {};
    const validPlatform = ['web', 'windows', 'android', 'ios'].includes(platform)
      ? platform
      : 'web';

    await initializeRealUserWorkspace(user.id);

    const existingDevice = await db
      .select()
      .from(devices)
      .where(
        and(
          eq(devices.userId, user.id),
          eq(devices.deviceName, String(deviceName || 'Web Brauzer').slice(0, 80)),
          eq(devices.isRevoked, false),
        ),
      )
      .limit(1);

    let deviceRecord = existingDevice[0];
    if (!deviceRecord) {
      const [createdDevice] = await db
        .insert(devices)
        .values({
          userId: user.id,
          deviceName: String(deviceName || 'Web Brauzer').slice(0, 80),
          platform: validPlatform,
          userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
          ipAddress: req.ip || 'unknown',
        })
        .returning();
      deviceRecord = createdDevice;
    } else {
      await db
        .update(devices)
        .set({ lastActiveAt: new Date() })
        .where(eq(devices.id, deviceRecord.id));
    }

    const [freshUser] = await db
      .update(users)
      .set({ isOnline: true, lastSeenAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();

    res.json({ user: freshUser, device: deviceRecord });
  } catch (error) {
    console.error('Session bootstrap error:', error);
    res.status(500).json({ error: 'Sessiyani ishga tushirishda xatolik' });
  }
});

// 3. Profile & Preferences
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.dbUser });
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const {
      displayName,
      username,
      phone,
      bio,
      statusText,
      avatarUrl,
      privacyLastSeen,
      privacyProfilePhoto,
      privacyCalls,
      preferredLang,
      theme,
    } = req.body || {};

    const updates: Partial<typeof users.$inferInsert> = {};
    if (typeof displayName === 'string' && displayName.trim().length >= 2) {
      updates.displayName = displayName.trim().slice(0, 80);
    }
    if (typeof username === 'string' && username.trim().length >= 3) {
      const clean = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 32);
      if (clean.length >= 3) updates.username = clean;
    }
    if (typeof phone === 'string') updates.phone = phone.trim().slice(0, 32);
    if (typeof bio === 'string') updates.bio = bio.trim().slice(0, 240);
    if (typeof statusText === 'string') updates.statusText = statusText.trim().slice(0, 60);
    if (typeof avatarUrl === 'string' || avatarUrl === null) updates.avatarUrl = avatarUrl;
    if (['everyone', 'contacts', 'nobody'].includes(privacyLastSeen)) {
      updates.privacyLastSeen = privacyLastSeen;
    }
    if (['everyone', 'contacts', 'nobody'].includes(privacyProfilePhoto)) {
      updates.privacyProfilePhoto = privacyProfilePhoto;
    }
    if (['everyone', 'contacts', 'nobody'].includes(privacyCalls)) {
      updates.privacyCalls = privacyCalls;
    }
    if (['uz', 'en', 'ru'].includes(preferredLang)) updates.preferredLang = preferredLang;
    if (['dark', 'light'].includes(theme)) updates.theme = theme;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, user.id))
      .returning();

    res.json({ user: updated });
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'Ushbu foydalanuvchi nomi band' });
    }
    console.error('Update profile failed:', error);
    res.status(500).json({ error: 'Profilni yangilashda xatolik' });
  }
});

// 4. Devices
app.get('/api/devices', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(devices)
      .where(and(eq(devices.userId, req.dbUser!.id), eq(devices.isRevoked, false)))
      .orderBy(desc(devices.lastActiveAt));
    res.json({ devices: rows });
  } catch (error) {
    console.error('Fetch devices failed:', error);
    res.status(500).json({ error: 'Qurilmalarni yuklashda xatolik' });
  }
});

app.delete('/api/devices/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const deviceId = Number(req.params.id);
    await db
      .update(devices)
      .set({ isRevoked: true })
      .where(and(eq(devices.id, deviceId), eq(devices.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Revoke device failed:', error);
    res.status(500).json({ error: 'Qurilmani uzishda xatolik' });
  }
});

// 5. User Search & Contacts
app.get('/api/users/search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const me = req.dbUser!.id;
    const rows = await db
      .select({
        id: users.id,
        displayName: users.displayName,
        username: users.username,
        avatarUrl: users.avatarUrl,
        bio: users.bio,
        isOnline: users.isOnline,
        lastSeenAt: users.lastSeenAt,
        statusText: users.statusText,
      })
      .from(users)
      .where(
        and(
          ne(users.id, me),
          eq(users.isSuspended, false),
          q
            ? or(
                ilike(users.displayName, `%${q}%`),
                ilike(users.username, `%${q}%`),
                ilike(users.email, `%${q}%`),
              )
            : sql`true`,
        ),
      )
      .limit(25);
    res.json({ users: rows });
  } catch (error) {
    console.error('User search failed:', error);
    res.status(500).json({ error: 'Foydalanuvchilarni qidirishda xatolik' });
  }
});

app.get('/api/contacts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: contacts.id,
        alias: contacts.alias,
        isBlocked: contacts.isBlocked,
        contactUserId: users.id,
        displayName: users.displayName,
        username: users.username,
        avatarUrl: users.avatarUrl,
        bio: users.bio,
        phone: users.phone,
        isOnline: users.isOnline,
        lastSeenAt: users.lastSeenAt,
        statusText: users.statusText,
      })
      .from(contacts)
      .innerJoin(users, eq(contacts.contactUserId, users.id))
      .where(eq(contacts.ownerId, req.dbUser!.id))
      .orderBy(asc(users.displayName));
    res.json({ contacts: rows });
  } catch (error) {
    console.error('Fetch contacts failed:', error);
    res.status(500).json({ error: 'Kontaktlarni yuklashda xatolik' });
  }
});

app.post('/api/contacts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { contactUserId, alias } = req.body || {};
    const targetId = Number(contactUserId);
    if (!targetId || targetId === req.dbUser!.id) {
      return res.status(400).json({ error: 'Notoʻgʻri kontakt identifikatori' });
    }
    const [created] = await db
      .insert(contacts)
      .values({
        ownerId: req.dbUser!.id,
        contactUserId: targetId,
        alias: typeof alias === 'string' ? alias.slice(0, 80) : null,
      })
      .onConflictDoUpdate({
        target: [contacts.ownerId, contacts.contactUserId],
        set: { alias: typeof alias === 'string' ? alias.slice(0, 80) : null },
      })
      .returning();
    res.status(201).json({ contact: created });
  } catch (error) {
    console.error('Add contact failed:', error);
    res.status(500).json({ error: 'Kontakt qoʻshishda xatolik' });
  }
});

app.patch('/api/contacts/:contactUserId/block', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params.contactUserId);
    const blocked = Boolean(req.body?.isBlocked);
    await db
      .insert(contacts)
      .values({
        ownerId: req.dbUser!.id,
        contactUserId: targetId,
        isBlocked: blocked,
      })
      .onConflictDoUpdate({
        target: [contacts.ownerId, contacts.contactUserId],
        set: { isBlocked: blocked },
      });
    res.json({ ok: true, isBlocked: blocked });
  } catch (error) {
    console.error('Block toggle failed:', error);
    res.status(500).json({ error: 'Bloklash holatini oʻzgartirishda xatolik' });
  }
});

// 6. Media Upload
app.post('/api/upload', requireAuth, upload.single('file'), (req: AuthRequest, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Fayl tanlanmadi' });
  }
  const url = `/uploads/${req.file.filename}`;
  let kind: 'image' | 'video' | 'audio' | 'document' = 'document';
  if (req.file.mimetype.startsWith('image/')) kind = 'image';
  else if (req.file.mimetype.startsWith('video/')) kind = 'video';
  else if (req.file.mimetype.startsWith('audio/')) kind = 'audio';

  res.status(201).json({
    url,
    kind,
    mime: req.file.mimetype,
    name: req.file.originalname,
    size: req.file.size,
  });
});

// 7. Chats, Groups, Channels
app.get('/api/chats', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const memberships = await db
      .select({
        chatId: chats.id,
        type: chats.type,
        title: chats.title,
        description: chats.description,
        avatarUrl: chats.avatarUrl,
        isPublic: chats.isPublic,
        inviteSlug: chats.inviteSlug,
        ownerId: chats.ownerId,
        updatedAt: chats.updatedAt,
        memberRole: chatMembers.role,
        unreadCount: chatMembers.unreadCount,
        isPinned: chatMembers.isPinned,
        isMuted: chatMembers.isMuted,
        draftText: chatMembers.draftText,
      })
      .from(chatMembers)
      .innerJoin(chats, eq(chatMembers.chatId, chats.id))
      .where(eq(chatMembers.userId, me))
      .orderBy(desc(chatMembers.isPinned), desc(chats.updatedAt));

    if (memberships.length === 0) {
      return res.json({ chats: [] });
    }

    const chatIds = memberships.map((m) => m.chatId);

    // Fetch all members for these chats to resolve direct peers & member counts
    const allMembers = await db
      .select({
        chatId: chatMembers.chatId,
        userId: users.id,
        role: chatMembers.role,
        displayName: users.displayName,
        username: users.username,
        avatarUrl: users.avatarUrl,
        isOnline: users.isOnline,
        lastSeenAt: users.lastSeenAt,
        bio: users.bio,
        privacyLastSeen: users.privacyLastSeen,
      })
      .from(chatMembers)
      .innerJoin(users, eq(chatMembers.userId, users.id))
      .where(inArray(chatMembers.chatId, chatIds));

    // Fetch latest message per chat
    const recentMessages = await db
      .select({
        id: messages.id,
        chatId: messages.chatId,
        senderId: messages.senderId,
        kind: messages.kind,
        body: messages.body,
        mediaName: messages.mediaName,
        isDeleted: messages.isDeleted,
        createdAt: messages.createdAt,
        senderName: users.displayName,
      })
      .from(messages)
      .leftJoin(users, eq(messages.senderId, users.id))
      .where(inArray(messages.chatId, chatIds))
      .orderBy(desc(messages.createdAt));

    const latestByChat = new Map<number, (typeof recentMessages)[number]>();
    for (const msg of recentMessages) {
      if (!latestByChat.has(msg.chatId)) {
        latestByChat.set(msg.chatId, msg);
      }
    }

    const membersByChat = new Map<number, (typeof allMembers)[number][]>();
    for (const mem of allMembers) {
      const list = membersByChat.get(mem.chatId) || [];
      list.push(mem);
      membersByChat.set(mem.chatId, list);
    }

    const enriched = memberships.map((chat) => {
      const mems = membersByChat.get(chat.chatId) || [];
      const isSelfChat = chat.type === 'direct' && mems.length === 1;
      const peer =
        chat.type === 'direct' && !isSelfChat
          ? mems.find((m) => m.userId !== me) || null
          : null;
      const lastMessage = latestByChat.get(chat.chatId) || null;

      return {
        id: chat.chatId,
        type: chat.type,
        title: isSelfChat
          ? 'Saqlangan xabarlar'
          : chat.type === 'direct'
            ? peer?.displayName || 'Foydalanuvchi'
            : chat.title,
        description: isSelfChat
          ? 'Oʻzingiz uchun shaxsiy xabarlar va fayllar ombori'
          : chat.type === 'direct'
            ? peer?.bio
            : chat.description,
        avatarUrl: isSelfChat
          ? null
          : chat.type === 'direct'
            ? peer?.avatarUrl
            : chat.avatarUrl,
        isPublic: chat.isPublic,
        inviteSlug: chat.inviteSlug,
        ownerId: chat.ownerId,
        memberRole: chat.memberRole,
        unreadCount: chat.unreadCount,
        isPinned: chat.isPinned,
        isMuted: chat.isMuted,
        draftText: chat.draftText || '',
        memberCount: mems.length,
        peer: peer
          ? {
              id: peer.userId,
              displayName: peer.displayName,
              username: peer.username,
              avatarUrl: peer.avatarUrl,
              isOnline: peer.isOnline,
              lastSeenAt:
                peer.privacyLastSeen === 'nobody' ? null : peer.lastSeenAt,
              bio: peer.bio,
            }
          : null,
        lastMessage,
        updatedAt: lastMessage?.createdAt || chat.updatedAt,
      };
    });

    enriched.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    res.json({ chats: enriched });
  } catch (error) {
    console.error('Fetch chats failed:', error);
    res.status(500).json({ error: 'Chatlarni yuklashda xatolik' });
  }
});

app.get('/api/chats/discover', requireAuth, async (req: AuthRequest, res) => {
  try {
    const publicChats = await db
      .select({
        id: chats.id,
        type: chats.type,
        title: chats.title,
        description: chats.description,
        inviteSlug: chats.inviteSlug,
        createdAt: chats.createdAt,
      })
      .from(chats)
      .where(and(eq(chats.isPublic, true), ne(chats.type, 'direct')))
      .orderBy(desc(chats.createdAt))
      .limit(30);
    res.json({ chats: publicChats });
  } catch (error) {
    console.error('Discover chats failed:', error);
    res.status(500).json({ error: 'Ochiq guruh va kanallarni yuklashda xatolik' });
  }
});

app.post('/api/chats', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const { type, peerUserId, title, description, isPublic, memberIds } = req.body || {};

    if (type === 'self') {
      const existingSelf = await db.execute(sql`
        SELECT c.id
        FROM chats c
        JOIN chat_members m1 ON m1.chat_id = c.id AND m1.user_id = ${me}
        WHERE c.type = 'direct'
          AND (SELECT COUNT(*) FROM chat_members mx WHERE mx.chat_id = c.id) = 1
        LIMIT 1
      `);
      if (existingSelf.rows.length > 0) {
        return res.json({ chatId: Number((existingSelf.rows[0] as any).id), existing: true });
      }
      const [selfChat] = await db
        .insert(chats)
        .values({ type: 'direct', ownerId: me, title: 'Saqlangan xabarlar' })
        .returning();
      await db.insert(chatMembers).values({ chatId: selfChat.id, userId: me, role: 'owner' });
      return res.status(201).json({ chatId: selfChat.id });
    }

    if (type === 'direct') {
      const targetId = Number(peerUserId);
      if (!targetId || targetId === me) {
        return res.status(400).json({ error: 'Suhbatdosh tanlanmadi' });
      }
      // Check if direct chat already exists between me and targetId
      const existing = await db.execute(sql`
        SELECT c.id
        FROM chats c
        JOIN chat_members m1 ON m1.chat_id = c.id AND m1.user_id = ${me}
        JOIN chat_members m2 ON m2.chat_id = c.id AND m2.user_id = ${targetId}
        WHERE c.type = 'direct'
        LIMIT 1
      `);
      if (existing.rows.length > 0) {
        return res.json({ chatId: Number((existing.rows[0] as any).id), existing: true });
      }

      const [chat] = await db
        .insert(chats)
        .values({ type: 'direct', ownerId: me })
        .returning();

      await db.insert(chatMembers).values([
        { chatId: chat.id, userId: me, role: 'member' },
        { chatId: chat.id, userId: targetId, role: 'member' },
      ]);

      sendToUsers([me, targetId], 'chat:created', { chatId: chat.id });
      return res.status(201).json({ chatId: chat.id });
    }

    if (type === 'group' || type === 'channel') {
      if (!title || String(title).trim().length < 2) {
        return res.status(400).json({ error: 'Nom kamida 2 ta belgidan iborat boʻlishi kerak' });
      }
      const slugBase = String(title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 24);
      const inviteSlug = `${slugBase || type}-${crypto.randomBytes(3).toString('hex')}`;

      const [chat] = await db
        .insert(chats)
        .values({
          type,
          title: String(title).trim().slice(0, 80),
          description: typeof description === 'string' ? description.trim().slice(0, 300) : '',
          isPublic: Boolean(isPublic),
          inviteSlug,
          ownerId: me,
        })
        .returning();

      const uniqueMembers = Array.from(
        new Set<number>(
          Array.isArray(memberIds)
            ? memberIds.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n !== me)
            : [],
        ),
      );

      await db.insert(chatMembers).values([
        { chatId: chat.id, userId: me, role: 'owner' },
        ...uniqueMembers.map((uid) => ({
          chatId: chat.id,
          userId: uid,
          role: 'member',
        })),
      ]);

      await db.insert(messages).values({
        chatId: chat.id,
        senderId: me,
        kind: 'system',
        body:
          type === 'channel'
            ? `«${chat.title}» kanali yaratildi`
            : `«${chat.title}» guruhi yaratildi`,
      });

      sendToUsers([me, ...uniqueMembers], 'chat:created', { chatId: chat.id });
      return res.status(201).json({ chatId: chat.id, inviteSlug });
    }

    return res.status(400).json({ error: 'Notoʻgʻri chat turi' });
  } catch (error) {
    console.error('Create chat failed:', error);
    res.status(500).json({ error: 'Chat yaratishda xatolik' });
  }
});

app.post('/api/chats/join/:slug', requireAuth, async (req: AuthRequest, res) => {
  try {
    const slug = String(req.params.slug || '').trim();
    const [chat] = await db
      .select()
      .from(chats)
      .where(eq(chats.inviteSlug, slug))
      .limit(1);
    if (!chat) {
      return res.status(404).json({ error: 'Taklif havolasi topilmadi' });
    }

    await db
      .insert(chatMembers)
      .values({ chatId: chat.id, userId: req.dbUser!.id, role: 'member' })
      .onConflictDoNothing();

    res.json({ chatId: chat.id });
  } catch (error) {
    console.error('Join chat failed:', error);
    res.status(500).json({ error: 'Chatga qoʻshilishda xatolik' });
  }
});

app.patch('/api/chats/:id/member', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    const me = req.dbUser!.id;
    const { isPinned, isMuted, draftText, markRead } = req.body || {};

    const updates: Partial<typeof chatMembers.$inferInsert> = {};
    if (typeof isPinned === 'boolean') updates.isPinned = isPinned;
    if (typeof isMuted === 'boolean') updates.isMuted = isMuted;
    if (typeof draftText === 'string') updates.draftText = draftText.slice(0, 2000);
    if (markRead === true) updates.unreadCount = 0;

    if (Object.keys(updates).length > 0) {
      await db
        .update(chatMembers)
        .set(updates)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)));
    }

    if (markRead === true) {
      // Mark messages in this chat from others as 'read'
      const unreadMsgs = await db
        .select({ id: messages.id })
        .from(messages)
        .where(and(eq(messages.chatId, chatId), ne(messages.senderId, me)))
        .orderBy(desc(messages.createdAt))
        .limit(50);

      for (const m of unreadMsgs) {
        await db
          .insert(messageReceipts)
          .values({ messageId: m.id, userId: me, status: 'read', updatedAt: new Date() })
          .onConflictDoUpdate({
            target: [messageReceipts.messageId, messageReceipts.userId],
            set: { status: 'read', updatedAt: new Date() },
          });
      }
      await broadcastToChat(chatId, 'receipt:update', { chatId, readerId: me, status: 'read' });
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Update chat member state failed:', error);
    res.status(500).json({ error: 'Chat holatini yangilashda xatolik' });
  }
});

app.get('/api/chats/:id/members', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    const me = req.dbUser!.id;
    const [membership] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)))
      .limit(1);
    if (!membership) {
      return res.status(403).json({ error: 'Ushbu chatga ruxsat yoʻq' });
    }

    const rows = await db
      .select({
        userId: users.id,
        role: chatMembers.role,
        displayName: users.displayName,
        username: users.username,
        avatarUrl: users.avatarUrl,
        isOnline: users.isOnline,
      })
      .from(chatMembers)
      .innerJoin(users, eq(chatMembers.userId, users.id))
      .where(eq(chatMembers.chatId, chatId));

    res.json({ members: rows });
  } catch (error) {
    console.error('Get chat members failed:', error);
    res.status(500).json({ error: 'Aʼzolarni yuklashda xatolik' });
  }
});

app.post('/api/chats/:id/members', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    const me = req.dbUser!.id;
    const { action, userId, role } = req.body || {};

    const [myMembership] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)))
      .limit(1);
    if (!myMembership || !['owner', 'admin', 'moderator'].includes(myMembership.role)) {
      return res.status(403).json({ error: 'Faqat administratorlar aʼzolarni boshqara oladi' });
    }

    const targetId = Number(userId);
    if (!targetId) return res.status(400).json({ error: 'Foydalanuvchi ID si kerak' });

    if (action === 'add') {
      await db
        .insert(chatMembers)
        .values({ chatId, userId: targetId, role: 'member' })
        .onConflictDoNothing();
    } else if (action === 'role' && ['admin', 'moderator', 'member'].includes(role)) {
      await db
        .update(chatMembers)
        .set({ role })
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, targetId)));
    } else if (action === 'remove') {
      await db
        .delete(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, targetId)));
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Manage chat member failed:', error);
    res.status(500).json({ error: 'Aʼzoni boshqarishda xatolik' });
  }
});

// 8. Messages Engine
async function hydrateMessages(chatId: number, q?: string, mediaOnly?: boolean) {
  const rows = await db
    .select({
      id: messages.id,
      chatId: messages.chatId,
      senderId: messages.senderId,
      clientMutationId: messages.clientMutationId,
      replyToId: messages.replyToId,
      forwardedFromChatId: messages.forwardedFromChatId,
      kind: messages.kind,
      body: messages.body,
      mediaUrl: messages.mediaUrl,
      mediaMime: messages.mediaMime,
      mediaName: messages.mediaName,
      mediaSize: messages.mediaSize,
      mediaDurationSec: messages.mediaDurationSec,
      isPinned: messages.isPinned,
      isEdited: messages.isEdited,
      isDeleted: messages.isDeleted,
      createdAt: messages.createdAt,
      updatedAt: messages.updatedAt,
      senderName: users.displayName,
      senderAvatar: users.avatarUrl,
    })
    .from(messages)
    .leftJoin(users, eq(messages.senderId, users.id))
    .where(
      and(
        eq(messages.chatId, chatId),
        q ? ilike(messages.body, `%${q}%`) : sql`true`,
        mediaOnly ? ne(messages.kind, 'text') : sql`true`,
      ),
    )
    .orderBy(asc(messages.createdAt))
    .limit(200);

  if (rows.length === 0) return [];

  const msgIds = rows.map((r) => r.id);

  const reactionsRows = await db
    .select({
      messageId: messageReactions.messageId,
      userId: messageReactions.userId,
      emoji: messageReactions.emoji,
    })
    .from(messageReactions)
    .where(inArray(messageReactions.messageId, msgIds));

  const receiptRows = await db
    .select({
      messageId: messageReceipts.messageId,
      userId: messageReceipts.userId,
      status: messageReceipts.status,
    })
    .from(messageReceipts)
    .where(inArray(messageReceipts.messageId, msgIds));

  const byId = new Map(rows.map((r) => [r.id, r]));

  return rows.map((m) => {
    const reactionsMap = new Map<string, number[]>();
    for (const r of reactionsRows) {
      if (r.messageId !== m.id) continue;
      const list = reactionsMap.get(r.emoji) || [];
      list.push(r.userId);
      reactionsMap.set(r.emoji, list);
    }
    const reactions = Array.from(reactionsMap.entries()).map(([emoji, userIds]) => ({
      emoji,
      count: userIds.length,
      userIds,
    }));

    const receipts = receiptRows.filter((rc) => rc.messageId === m.id);
    const deliveryStatus = receipts.some((rc) => rc.status === 'read')
      ? 'read'
      : receipts.some((rc) => rc.status === 'delivered')
        ? 'delivered'
        : 'sent';

    const replyTarget = m.replyToId ? byId.get(m.replyToId) : null;

    return {
      ...m,
      body: m.isDeleted ? 'Xabar oʻchirildi' : m.body,
      reactions,
      deliveryStatus,
      replyTo: replyTarget
        ? {
            id: replyTarget.id,
            senderName: replyTarget.senderName || 'Foydalanuvchi',
            body: replyTarget.isDeleted ? 'Xabar oʻchirildi' : replyTarget.body,
            kind: replyTarget.kind,
          }
        : null,
    };
  });
}

app.get('/api/chats/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    const me = req.dbUser!.id;
    const [membership] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)))
      .limit(1);

    if (!membership) {
      return res.status(403).json({ error: 'Ushbu chat xabarlariga ruxsat yoʻq' });
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const mediaOnly = req.query.mediaOnly === 'true';
    const list = await hydrateMessages(chatId, q, mediaOnly);
    res.json({ messages: list });
  } catch (error) {
    console.error('Fetch messages failed:', error);
    res.status(500).json({ error: 'Xabarlarni yuklashda xatolik' });
  }
});

app.post('/api/chats/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const chatId = Number(req.params.id);
    const me = req.dbUser!.id;
    const {
      clientMutationId,
      kind = 'text',
      body = '',
      replyToId,
      mediaUrl,
      mediaMime,
      mediaName,
      mediaSize,
      mediaDurationSec,
    } = req.body || {};

    const [membership] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)))
      .limit(1);

    if (!membership) {
      return res.status(403).json({ error: 'Siz ushbu chat aʼzosi emassiz' });
    }

    const [chat] = await db
      .select()
      .from(chats)
      .where(eq(chats.id, chatId))
      .limit(1);

    if (!chat) return res.status(404).json({ error: 'Chat topilmadi' });

    if (
      chat.type === 'channel' &&
      !['owner', 'admin', 'moderator'].includes(membership.role)
    ) {
      return res
        .status(403)
        .json({ error: 'Kanalga faqat adminlar xabar yubora oladi' });
    }

    // Check idempotency key
    if (clientMutationId) {
      const existing = await db
        .select()
        .from(messages)
        .where(eq(messages.clientMutationId, String(clientMutationId)))
        .limit(1);
      if (existing.length > 0) {
        return res.json({ message: existing[0], deduplicated: true });
      }
    }

    const cleanBody = String(body || '').trim();
    if (!cleanBody && !mediaUrl) {
      return res.status(400).json({ error: 'Boʻsh xabar yuborib boʻlmaydi' });
    }

    const validKinds = ['text', 'image', 'video', 'audio', 'voice', 'document'];
    const safeKind = validKinds.includes(kind) ? kind : 'text';

    const [created] = await db
      .insert(messages)
      .values({
        chatId,
        senderId: me,
        clientMutationId: clientMutationId ? String(clientMutationId) : null,
        replyToId: replyToId ? Number(replyToId) : null,
        kind: safeKind,
        body: cleanBody,
        mediaUrl: mediaUrl || null,
        mediaMime: mediaMime || null,
        mediaName: mediaName || null,
        mediaSize: mediaSize ? Number(mediaSize) : null,
        mediaDurationSec: mediaDurationSec ? Number(mediaDurationSec) : null,
      })
      .returning();

    await db
      .update(chats)
      .set({ updatedAt: new Date() })
      .where(eq(chats.id, chatId));

    // Increment unread count & clear draft for sender
    await db
      .update(chatMembers)
      .set({ draftText: '' })
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, me)));

    await db
      .update(chatMembers)
      .set({ unreadCount: sql`${chatMembers.unreadCount} + 1` })
      .where(and(eq(chatMembers.chatId, chatId), ne(chatMembers.userId, me)));

    // Outbox event for durable event processing
    await db.insert(outboxEvents).values({
      eventType: 'MESSAGE_CREATED',
      aggregateId: String(created.id),
      payload: JSON.stringify({ chatId, senderId: me, messageId: created.id }),
      status: 'processed',
    });

    // Delivery receipt if peer is currently online via WebSocket
    const memberIds = await getChatMemberIds(chatId);
    for (const mid of memberIds) {
      if (mid === me) continue;
      const isConnected = (wsClients.get(mid)?.size ?? 0) > 0;
      await db
        .insert(messageReceipts)
        .values({
          messageId: created.id,
          userId: mid,
          status: isConnected ? 'delivered' : 'sent',
        })
        .onConflictDoNothing();
    }

    const hydratedList = await hydrateMessages(chatId);
    const fullMessage = hydratedList.find((m) => m.id === created.id) || {
      ...created,
      senderName: req.dbUser!.displayName,
      senderAvatar: req.dbUser!.avatarUrl,
      reactions: [],
      deliveryStatus: 'sent',
      replyTo: null,
    };

    await broadcastToChat(chatId, 'message:new', fullMessage);
    res.status(201).json({ message: fullMessage });
  } catch (error) {
    console.error('Send message failed:', error);
    res.status(500).json({ error: 'Xabar yuborishda xatolik' });
  }
});

app.patch('/api/messages/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    const me = req.dbUser!.id;
    const body = String(req.body?.body || '').trim();
    if (!body) return res.status(400).json({ error: 'Xabar matni boʻsh boʻlmasligi kerak' });

    const [existing] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Xabar topilmadi' });
    if (existing.senderId !== me) {
      return res.status(403).json({ error: 'Faqat oʻz xabaringizni tahrirlashingiz mumkin' });
    }

    const [updated] = await db
      .update(messages)
      .set({ body, isEdited: true, updatedAt: new Date() })
      .where(eq(messages.id, msgId))
      .returning();

    await broadcastToChat(existing.chatId, 'message:updated', updated);
    res.json({ message: updated });
  } catch (error) {
    console.error('Edit message failed:', error);
    res.status(500).json({ error: 'Xabarni tahrirlashda xatolik' });
  }
});

app.delete('/api/messages/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    const me = req.dbUser!.id;

    const [existing] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Xabar topilmadi' });

    const [mem] = await db
      .select()
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, existing.chatId), eq(chatMembers.userId, me)))
      .limit(1);

    const canDelete =
      existing.senderId === me ||
      req.dbUser!.role === 'admin' ||
      (mem && ['owner', 'admin', 'moderator'].includes(mem.role));

    if (!canDelete) {
      return res.status(403).json({ error: 'Xabarni oʻchirishga ruxsat yoʻq' });
    }

    const [updated] = await db
      .update(messages)
      .set({ isDeleted: true, body: '', updatedAt: new Date() })
      .where(eq(messages.id, msgId))
      .returning();

    await broadcastToChat(existing.chatId, 'message:deleted', {
      id: msgId,
      chatId: existing.chatId,
    });
    res.json({ message: updated });
  } catch (error) {
    console.error('Delete message failed:', error);
    res.status(500).json({ error: 'Xabarni oʻchirishda xatolik' });
  }
});

app.post('/api/messages/:id/pin', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    const [existing] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Xabar topilmadi' });

    const [updated] = await db
      .update(messages)
      .set({ isPinned: !existing.isPinned })
      .where(eq(messages.id, msgId))
      .returning();

    await broadcastToChat(existing.chatId, 'message:pinned', {
      id: msgId,
      chatId: existing.chatId,
      isPinned: updated.isPinned,
    });
    res.json({ message: updated });
  } catch (error) {
    console.error('Pin message failed:', error);
    res.status(500).json({ error: 'Xabarni mahkamlashda xatolik' });
  }
});

app.post('/api/messages/:id/react', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    const me = req.dbUser!.id;
    const emoji = String(req.body?.emoji || '').slice(0, 12);
    if (!emoji) return res.status(400).json({ error: 'Emoji kerak' });

    const [msg] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!msg) return res.status(404).json({ error: 'Xabar topilmadi' });

    const existing = await db
      .select()
      .from(messageReactions)
      .where(
        and(
          eq(messageReactions.messageId, msgId),
          eq(messageReactions.userId, me),
          eq(messageReactions.emoji, emoji),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      await db
        .delete(messageReactions)
        .where(eq(messageReactions.id, existing[0].id));
    } else {
      await db.insert(messageReactions).values({ messageId: msgId, userId: me, emoji });
    }

    const hydrated = await hydrateMessages(msg.chatId);
    const updatedMsg = hydrated.find((m) => m.id === msgId);
    await broadcastToChat(msg.chatId, 'message:reaction', {
      messageId: msgId,
      chatId: msg.chatId,
      reactions: updatedMsg?.reactions || [],
    });
    res.json({ reactions: updatedMsg?.reactions || [] });
  } catch (error) {
    console.error('React failed:', error);
    res.status(500).json({ error: 'Reaksiya bildirishda xatolik' });
  }
});

app.post('/api/messages/:id/forward', requireAuth, async (req: AuthRequest, res) => {
  try {
    const msgId = Number(req.params.id);
    const targetChatId = Number(req.body?.targetChatId);
    const me = req.dbUser!.id;

    const [orig] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!orig || orig.isDeleted) {
      return res.status(404).json({ error: 'Asl xabar topilmadi' });
    }

    const [created] = await db
      .insert(messages)
      .values({
        chatId: targetChatId,
        senderId: me,
        forwardedFromChatId: orig.chatId,
        kind: orig.kind,
        body: orig.body,
        mediaUrl: orig.mediaUrl,
        mediaMime: orig.mediaMime,
        mediaName: orig.mediaName,
        mediaSize: orig.mediaSize,
        mediaDurationSec: orig.mediaDurationSec,
      })
      .returning();

    const hydrated = await hydrateMessages(targetChatId);
    const fullMessage = hydrated.find((m) => m.id === created.id);
    if (fullMessage) {
      await broadcastToChat(targetChatId, 'message:new', fullMessage);
    }
    res.status(201).json({ message: fullMessage || created });
  } catch (error) {
    console.error('Forward failed:', error);
    res.status(500).json({ error: 'Xabarni yoʻnaltirishda xatolik' });
  }
});

// 9. Personal Notes Workspace
app.get('/api/notes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notes)
      .where(eq(notes.userId, req.dbUser!.id))
      .orderBy(desc(notes.isPinned), desc(notes.updatedAt));
    res.json({ notes: rows });
  } catch (error) {
    console.error('Fetch notes failed:', error);
    res.status(500).json({ error: 'Eslatmalarni yuklashda xatolik' });
  }
});

app.post('/api/notes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { title, content, colorTag, isPinned } = req.body || {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Sarlavha kiritilishi shart' });
    }
    const [created] = await db
      .insert(notes)
      .values({
        userId: req.dbUser!.id,
        title: String(title).trim().slice(0, 120),
        content: String(content || '').slice(0, 5000),
        colorTag: ['indigo', 'emerald', 'amber', 'rose'].includes(colorTag)
          ? colorTag
          : 'indigo',
        isPinned: Boolean(isPinned),
      })
      .returning();
    res.status(201).json({ note: created });
  } catch (error) {
    console.error('Create note failed:', error);
    res.status(500).json({ error: 'Eslatma yaratishda xatolik' });
  }
});

app.patch('/api/notes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const noteId = Number(req.params.id);
    const { title, content, isPinned, colorTag } = req.body || {};
    const updates: Partial<typeof notes.$inferInsert> = { updatedAt: new Date() };
    if (typeof title === 'string') updates.title = title.trim().slice(0, 120);
    if (typeof content === 'string') updates.content = content.slice(0, 5000);
    if (typeof isPinned === 'boolean') updates.isPinned = isPinned;
    if (['indigo', 'emerald', 'amber', 'rose'].includes(colorTag)) updates.colorTag = colorTag;

    const [updated] = await db
      .update(notes)
      .set(updates)
      .where(and(eq(notes.id, noteId), eq(notes.userId, req.dbUser!.id)))
      .returning();
    res.json({ note: updated });
  } catch (error) {
    console.error('Update note failed:', error);
    res.status(500).json({ error: 'Eslatmani yangilashda xatolik' });
  }
});

app.delete('/api/notes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const noteId = Number(req.params.id);
    await db
      .delete(notes)
      .where(and(eq(notes.id, noteId), eq(notes.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete note failed:', error);
    res.status(500).json({ error: 'Eslatmani oʻchirishda xatolik' });
  }
});

// 10. Calls History
app.get('/api/calls', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const rows = await db
      .select({
        id: calls.id,
        chatId: calls.chatId,
        callerId: calls.callerId,
        calleeId: calls.calleeId,
        callType: calls.callType,
        status: calls.status,
        startedAt: calls.startedAt,
        endedAt: calls.endedAt,
        durationSec: calls.durationSec,
      })
      .from(calls)
      .where(or(eq(calls.callerId, me), eq(calls.calleeId, me)))
      .orderBy(desc(calls.startedAt))
      .limit(40);
    res.json({ calls: rows });
  } catch (error) {
    console.error('Fetch calls failed:', error);
    res.status(500).json({ error: 'Qoʻngʻiroqlar tarixini yuklashda xatolik' });
  }
});

app.post('/api/calls', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const { chatId, calleeId, callType = 'audio', status = 'ended', durationSec = 0 } = req.body || {};
    const [created] = await db
      .insert(calls)
      .values({
        chatId: Number(chatId),
        callerId: me,
        calleeId: calleeId ? Number(calleeId) : null,
        callType: ['audio', 'video', 'group'].includes(callType) ? callType : 'audio',
        status: ['ringing', 'active', 'ended', 'missed', 'declined'].includes(status)
          ? status
          : 'ended',
        durationSec: Number(durationSec) || 0,
        endedAt: status === 'ended' ? new Date() : null,
      })
      .returning();
    res.status(201).json({ call: created });
  } catch (error) {
    console.error('Log call failed:', error);
    res.status(500).json({ error: 'Qoʻngʻiroqni saqlashda xatolik' });
  }
});

// 11. Reports & Encryption Keys Metadata
app.post('/api/reports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { targetUserId, targetChatId, targetMessageId, reason } = req.body || {};
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ error: 'Shikoyat sababi kiritilishi shart' });
    }
    const [created] = await db
      .insert(reports)
      .values({
        reporterId: req.dbUser!.id,
        targetUserId: targetUserId ? Number(targetUserId) : null,
        targetChatId: targetChatId ? Number(targetChatId) : null,
        targetMessageId: targetMessageId ? Number(targetMessageId) : null,
        reason: String(reason).trim().slice(0, 500),
      })
      .returning();

    await db.insert(auditLogs).values({
      actorId: req.dbUser!.id,
      action: 'REPORT_SUBMITTED',
      targetType: 'report',
      targetId: String(created.id),
      details: created.reason,
    });
    res.status(201).json({ report: created });
  } catch (error) {
    console.error('Submit report failed:', error);
    res.status(500).json({ error: 'Shikoyat yuborishda xatolik' });
  }
});

app.get('/api/encryption/keys', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(encryptionMetadata)
      .where(eq(encryptionMetadata.userId, req.dbUser!.id))
      .orderBy(desc(encryptionMetadata.updatedAt));
    res.json({ keys: rows });
  } catch (error) {
    console.error('Fetch encryption keys failed:', error);
    res.status(500).json({ error: 'Kalit maʼlumotlarini yuklashda xatolik' });
  }
});

app.post('/api/encryption/keys', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!.id;
    const [created] = await db
      .insert(encryptionMetadata)
      .values({
        userId: me,
        identityKeyPublic: `uzm_ed25519_${crypto.randomBytes(16).toString('hex')}`,
        signedPreKeyPublic: `uzm_x25519_${crypto.randomBytes(16).toString('hex')}`,
        keyAlgorithm: 'X25519-Ed25519 (Kriptografik tayyorgarlik)',
        verified: true,
      })
      .returning();

    await db.insert(auditLogs).values({
      actorId: me,
      action: 'CRYPTO_KEY_ROTATED',
      targetType: 'encryption_metadata',
      targetId: String(created.id),
      details: 'Qurilma ochiq kriptografik kaliti yangilandi',
    });
    res.status(201).json({ key: created });
  } catch (error) {
    console.error('Rotate key failed:', error);
    res.status(500).json({ error: 'Kalitni yangilashda xatolik' });
  }
});

// 12. Admin & Developer Control Center
app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res) => {
  try {
    await ensureDefaultSystemSettings();
    const t0 = performance.now();
    await db.execute(sql`SELECT 1`);
    const dbLatencyMs = Math.round((performance.now() - t0) * 100) / 100;

    const [userCount] = await db.select({ count: sql<number>`count(*)::int` }).from(users);
    const [chatCount] = await db.select({ count: sql<number>`count(*)::int` }).from(chats);
    const [msgCount] = await db.select({ count: sql<number>`count(*)::int` }).from(messages);
    const [reportCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(reports)
      .where(eq(reports.status, 'open'));
    const [outboxCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(outboxEvents);

    const allUsers = await db
      .select({
        id: users.id,
        displayName: users.displayName,
        email: users.email,
        username: users.username,
        role: users.role,
        isOnline: users.isOnline,
        isSuspended: users.isSuspended,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt))
      .limit(50);

    const recentReports = await db
      .select()
      .from(reports)
      .orderBy(desc(reports.createdAt))
      .limit(25);

    const recentAudit = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(40);

    const settings = await db.select().from(systemSettings);

    let activeSockets = 0;
    for (const s of wsClients.values()) activeSockets += s.size;

    res.json({
      metrics: {
        totalUsers: userCount?.count ?? 0,
        totalChats: chatCount?.count ?? 0,
        totalMessages: msgCount?.count ?? 0,
        openReports: reportCount?.count ?? 0,
        outboxEvents: outboxCount?.count ?? 0,
        activeWebSockets: activeSockets,
        onlineUsers: wsClients.size,
        dbLatencyMs,
        memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
        uptimeSec: Math.round(process.uptime()),
      },
      users: allUsers,
      reports: recentReports,
      auditLogs: recentAudit,
      settings,
    });
  } catch (error) {
    console.error('Admin overview failed:', error);
    res.status(500).json({ error: 'Admin maʼlumotlarini yuklashda xatolik' });
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params.id);
    const { role, isSuspended } = req.body || {};
    const updates: Partial<typeof users.$inferInsert> = {};
    if (['user', 'moderator', 'admin'].includes(role)) updates.role = role;
    if (typeof isSuspended === 'boolean') updates.isSuspended = isSuspended;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, targetId))
      .returning();

    await db.insert(auditLogs).values({
      actorId: req.dbUser!.id,
      action: 'ADMIN_USER_UPDATED',
      targetType: 'user',
      targetId: String(targetId),
      details: JSON.stringify(updates),
      ipAddress: req.ip,
    });

    res.json({ user: updated });
  } catch (error) {
    console.error('Admin update user failed:', error);
    res.status(500).json({ error: 'Foydalanuvchini tahrirlashda xatolik' });
  }
});

app.patch('/api/admin/reports/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const reportId = Number(req.params.id);
    const { status } = req.body || {};
    if (!['open', 'reviewed', 'resolved', 'dismissed'].includes(status)) {
      return res.status(400).json({ error: 'Notoʻgʻri holat' });
    }
    const [updated] = await db
      .update(reports)
      .set({ status })
      .where(eq(reports.id, reportId))
      .returning();

    await db.insert(auditLogs).values({
      actorId: req.dbUser!.id,
      action: 'ADMIN_REPORT_UPDATED',
      targetType: 'report',
      targetId: String(reportId),
      details: `Holat: ${status}`,
      ipAddress: req.ip,
    });
    res.json({ report: updated });
  } catch (error) {
    console.error('Admin update report failed:', error);
    res.status(500).json({ error: 'Shikoyat holatini yangilashda xatolik' });
  }
});

app.patch('/api/admin/settings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { key, value } = req.body || {};
    if (!key || value === undefined) {
      return res.status(400).json({ error: 'Kalit va qiymat kerak' });
    }
    const [updated] = await db
      .insert(systemSettings)
      .values({
        key: String(key),
        value: String(value),
        updatedBy: req.dbUser!.id,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: systemSettings.key,
        set: {
          value: String(value),
          updatedBy: req.dbUser!.id,
          updatedAt: new Date(),
        },
      })
      .returning();

    await db.insert(auditLogs).values({
      actorId: req.dbUser!.id,
      action: 'ADMIN_SETTING_CHANGED',
      targetType: 'system_settings',
      targetId: String(key),
      details: `${key} = ${value}`,
      ipAddress: req.ip,
    });

    res.json({ setting: updated });
  } catch (error) {
    console.error('Update setting failed:', error);
    res.status(500).json({ error: 'Sozlamani saqlashda xatolik' });
  }
});

// Create HTTP server and attach WebSocket Server
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', async (ws, req) => {
  let currentUserId: number | null = null;
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const token = url.searchParams.get('token');
    if (!token) {
      ws.close(4001, 'Missing auth token');
      return;
    }
    const decoded = await adminAuth.verifyIdToken(token);
    const dbUser = await getOrCreateDbUser(decoded);
    currentUserId = dbUser.id;

    let set = wsClients.get(currentUserId);
    if (!set) {
      set = new Set();
      wsClients.set(currentUserId, set);
    }
    set.add(ws);

    await db
      .update(users)
      .set({ isOnline: true, lastSeenAt: new Date() })
      .where(eq(users.id, currentUserId));

    // Broadcast presence to connected users
    sendToUsers(Array.from(wsClients.keys()), 'presence:update', {
      userId: currentUserId,
      isOnline: true,
      lastSeenAt: new Date().toISOString(),
    });

    ws.send(JSON.stringify({ event: 'ws:ready', data: { userId: currentUserId } }));

    ws.on('message', async (raw) => {
      if (!currentUserId) return;
      try {
        const parsed = JSON.parse(raw.toString());
        const { event, data } = parsed || {};

        if (event === 'typing:start' || event === 'typing:stop') {
          const chatId = Number(data?.chatId);
          if (!chatId) return;
          const memberIds = await getChatMemberIds(chatId);
          sendToUsers(
            memberIds.filter((id) => id !== currentUserId),
            event,
            { chatId, userId: currentUserId, displayName: dbUser.displayName },
          );
        } else if (
          [
            'call:ring',
            'call:accept',
            'call:decline',
            'call:hangup',
            'call:offer',
            'call:answer',
            'call:ice',
          ].includes(event)
        ) {
          const targetUserId = Number(data?.targetUserId);
          const chatId = Number(data?.chatId);
          if (targetUserId) {
            sendToUsers([targetUserId], event, {
              ...data,
              fromUserId: currentUserId,
              fromName: dbUser.displayName,
              fromAvatar: dbUser.avatarUrl,
            });
          } else if (chatId) {
            const memberIds = await getChatMemberIds(chatId);
            sendToUsers(
              memberIds.filter((id) => id !== currentUserId),
              event,
              {
                ...data,
                fromUserId: currentUserId,
                fromName: dbUser.displayName,
                fromAvatar: dbUser.avatarUrl,
              },
            );
          }
        }
      } catch (err) {
        console.error('WS message error:', err);
      }
    });

    ws.on('close', async () => {
      if (!currentUserId) return;
      const userSockets = wsClients.get(currentUserId);
      if (userSockets) {
        userSockets.delete(ws);
        if (userSockets.size === 0) {
          wsClients.delete(currentUserId);
          const now = new Date();
          await db
            .update(users)
            .set({ isOnline: false, lastSeenAt: now })
            .where(eq(users.id, currentUserId));

          sendToUsers(Array.from(wsClients.keys()), 'presence:update', {
            userId: currentUserId,
            isOnline: false,
            lastSeenAt: now.toISOString(),
          });
        }
      }
    });
  } catch (error) {
    console.error('WS connection auth error:', error);
    ws.close(4003, 'Unauthorized');
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`UzMessenger server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

const shutdown = async () => {
  server.close();
  await pool.end();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
