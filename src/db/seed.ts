import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { auditLogs, systemSettings } from './schema.ts';

export async function ensureDefaultSystemSettings() {
  const defaults = [
    {
      key: 'registration_enabled',
      value: 'true',
      description: 'Yangi foydalanuvchilarni roʻyxatdan oʻtkazishga ruxsat berish',
    },
    {
      key: 'voice_video_calls_enabled',
      value: 'true',
      description: 'WebRTC audio va video qoʻngʻiroqlarni yoqish',
    },
    {
      key: 'max_upload_mb',
      value: '25',
      description: 'Bitta fayl uchun maksimal yuklash hajmi (MB)',
    },
    {
      key: 'maintenance_mode',
      value: 'false',
      description: 'Texnik xizmat koʻrsatish rejimi',
    },
  ];

  for (const item of defaults) {
    await db
      .insert(systemSettings)
      .values(item)
      .onConflictDoNothing({ target: systemSettings.key });
  }
}

export async function initializeRealUserWorkspace(userId: number) {
  await ensureDefaultSystemSettings();

  const existingLogs = await db
    .select({ id: auditLogs.id })
    .from(auditLogs)
    .where(eq(auditLogs.actorId, userId))
    .limit(1);

  if (existingLogs.length === 0) {
    await db.insert(auditLogs).values({
      actorId: userId,
      action: 'USER_WORKSPACE_READY',
      targetType: 'user',
      targetId: String(userId),
      details: 'Haqiqiy foydalanuvchi ish maydoni ishga tushirildi',
    });
  }
}
