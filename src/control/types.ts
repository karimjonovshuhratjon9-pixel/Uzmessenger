export type ControlRole = 'support' | 'moderator' | 'admin' | 'super_admin';

export interface ControlAdminUser {
  id: number;
  email: string;
  displayName: string;
  username: string | null;
  role: ControlRole;
  adminMfaEnabled: boolean;
  adminAccessSuspended: boolean;
  createdAt: string;
}

export interface ControlDashboardMetrics {
  totalUsers: number;
  activeUsers24h: number;
  totalChats: number;
  totalMessages: number;
  messages24h: number;
  storageUsedBytes: number;
  openReports: number;
  openTickets: number;
  outboxPending: number;
  outboxFailed: number;
  suspiciousAlerts24h: number;
  activeWebSockets: number;
  onlineUsers: number;
  apiRequestsTotal: number;
  apiErrors4xx: number;
  apiErrors5xx: number;
  dbLatencyMs: number;
  memoryMb: number;
  uptimeSec: number;
  redisStatus: 'configured' | 'single_instance_memory';
}

export interface ControlUserRow {
  id: number;
  displayName: string;
  email: string;
  username: string | null;
  role: string;
  isOnline: boolean;
  lastSeenAt: string;
  isSuspended: boolean;
  adminAccessSuspended: boolean;
  adminMfaEnabled: boolean;
  storageQuotaMb: number;
  storageUsedBytes: number;
  loginAlertsEnabled: boolean;
  createdAt: string;
}

export interface ControlReportRow {
  id: number;
  reporterId: number | null;
  targetUserId: number | null;
  targetChatId: number | null;
  targetMessageId: number | null;
  reason: string;
  status: string;
  appealReason: string | null;
  appealStatus: string | null;
  moderationNotes: string | null;
  createdAt: string;
}

export interface ControlChatRow {
  id: number;
  type: string;
  title: string | null;
  description: string | null;
  isPublic: boolean;
  inviteSlug: string | null;
  ownerId: number | null;
  slowModeSec: number;
  createdAt: string;
}

export interface ControlTicketRow {
  id: number;
  userId: number;
  subject: string;
  message: string;
  status: string;
  adminReply: string | null;
  createdAt: string;
  updatedAt: string;
  userName: string;
  userEmail: string;
}

export interface ControlSessionRow {
  id: number;
  userId: number;
  sessionId: string;
  deviceName: string;
  ipAddress: string | null;
  userAgent: string | null;
  lastActiveAt: string;
  expiresAt: string;
  createdAt: string;
  adminEmail?: string;
  adminRole?: string;
}

export interface ControlLoginEventRow {
  id: number;
  userId: number | null;
  emailAttempt: string;
  eventType: string;
  ipAddress: string | null;
  userAgent: string | null;
  details: string | null;
  isSuspicious: boolean;
  createdAt: string;
}

export interface ControlAuditRow {
  id: number;
  actorId: number | null;
  sessionId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  details: string | null;
  ipAddress: string | null;
  result: string;
  createdAt: string;
}

export interface ControlMonitoringData {
  database: { status: string; latencyMs: number };
  redis: { status: string };
  api: { totalRequests: number; errors4xx: number; errors5xx: number };
  websocket: { activeConnections: number; onlineUsers: number };
  storage: { uploadFileCount: number; uploadDiskBytes: number };
  process: { rssMb: number; heapUsedMb: number; uptimeSec: number; nodeVersion: string };
  outbox: Array<{
    id: number;
    eventType: string;
    aggregateId: string;
    status: string;
    attempts: number;
    lastError: string | null;
    createdAt: string;
  }>;
}
