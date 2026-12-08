import type { ControlAdminUser } from './types.ts';

// Short-lived access token and CSRF token are held strictly in JS memory (never localStorage/sessionStorage).
let memoryAccessToken: string | null = null;
let memoryCsrfToken: string | null = null;

export class ControlReauthRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ControlReauthRequiredError';
  }
}

export function setControlAuthTokens(accessToken: string | null, csrfToken: string | null) {
  memoryAccessToken = accessToken;
  memoryCsrfToken = csrfToken;
}

export function getControlAccessToken(): string | null {
  return memoryAccessToken;
}

export async function refreshControlSession(): Promise<{
  accessToken: string;
  csrfToken: string;
  sessionId: string;
  admin: ControlAdminUser;
} | null> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'UzMessengerControl',
  };
  if (memoryCsrfToken) {
    headers['X-Control-CSRF'] = memoryCsrfToken;
  }

  const res = await fetch('/api/control/auth/refresh', {
    method: 'POST',
    credentials: 'include',
    headers,
  });

  if (!res.ok) {
    setControlAuthTokens(null, null);
    return null;
  }
  const data = await res.json();
  setControlAuthTokens(data.accessToken, data.csrfToken);
  return data;
}

export async function controlFetch<T = any>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true,
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (memoryAccessToken) {
    headers.set('Authorization', `Bearer ${memoryAccessToken}`);
  }
  if (memoryCsrfToken) {
    headers.set('X-Control-CSRF', memoryCsrfToken);
  }
  headers.set('X-Requested-With', 'UzMessengerControl');
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (res.status === 401 && retryOn401 && !path.startsWith('/api/control/auth/')) {
    const refreshed = await refreshControlSession();
    if (refreshed?.accessToken) {
      return controlFetch<T>(path, options, false);
    }
  }

  const data = await res.json().catch(() => ({}));
  if (res.status === 428 || data?.reauthRequired) {
    throw new ControlReauthRequiredError(
      data?.error || 'Ushbu amal uchun qayta tasdiqlash talab qilinadi',
    );
  }
  if (!res.ok) {
    throw new Error(data?.error || `Server xatosi (${res.status})`);
  }
  return data as T;
}
