import { signOut } from 'firebase/auth';
import { auth } from './firebase.ts';

let emailAccessToken: string | null = null;
let emailAccessExpiresAt = 0;

export function setEmailSessionToken(token: string | null, expiresInSec = 900): void {
  emailAccessToken = token;
  emailAccessExpiresAt = token ? Date.now() + expiresInSec * 1000 : 0;
}

export async function refreshEmailSession(): Promise<{
  accessToken: string;
  expiresInSec: number;
  user: any;
} | null> {
  try {
    const res = await fetch('/api/auth/email/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'UzMessenger',
      },
    });
    if (!res.ok) {
      setEmailSessionToken(null);
      return null;
    }
    const data = await res.json();
    if (data?.accessToken) {
      setEmailSessionToken(data.accessToken, data.expiresInSec || 900);
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearAllClientAuth(): Promise<void> {
  setEmailSessionToken(null);
  try {
    await fetch('/api/auth/email/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'UzMessenger',
      },
    });
  } catch {}
  if (auth.currentUser) {
    await signOut(auth).catch(() => {});
  }
}

async function getIdToken(forceRefresh = false): Promise<string> {
  const user = auth.currentUser;
  if (user) {
    return user.getIdToken(forceRefresh);
  }
  if (emailAccessToken) {
    if (forceRefresh || Date.now() + 45_000 >= emailAccessExpiresAt) {
      const refreshed = await refreshEmailSession();
      if (refreshed?.accessToken) return refreshed.accessToken;
    }
    if (emailAccessToken) return emailAccessToken;
  }
  const refreshed = await refreshEmailSession();
  if (refreshed?.accessToken) return refreshed.accessToken;
  throw new Error('Avtorizatsiya talab qilinadi');
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = await getIdToken();
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res = await fetch(path, { ...options, headers });
  if (res.status === 401 && !auth.currentUser) {
    const refreshed = await refreshEmailSession();
    if (refreshed?.accessToken) {
      headers.set('Authorization', `Bearer ${refreshed.accessToken}`);
      res = await fetch(path, { ...options, headers });
    }
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Server xatosi (${res.status})`);
  }
  return data as T;
}

export interface UploadResult {
  url: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  mime: string;
  name: string;
  size: number;
}

export async function apiUpload(
  file: File | Blob,
  filename?: string,
  onProgress?: (pct: number) => void,
): Promise<UploadResult> {
  const token = await getIdToken();
  const form = new FormData();
  form.append('file', file, filename || (file instanceof File ? file.name : 'voice.webm'));

  if (!onProgress) {
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'Faylni yuklashda xatolik');
    }
    return data as UploadResult;
  }

  return new Promise<UploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data as UploadResult);
        } else {
          reject(new Error(data?.error || 'Faylni yuklashda xatolik'));
        }
      } catch {
        reject(new Error('Server javobini oʻqishda xatolik'));
      }
    };
    xhr.onerror = () => reject(new Error('Tarmoq xatosi'));
    xhr.send(form);
  });
}

export async function uploadAvatar(
  file: File | Blob,
  filename = 'avatar.webp',
  onProgress?: (pct: number) => void,
): Promise<{ user: any; avatarUrl: string | null }> {
  const token = await getIdToken();
  const form = new FormData();
  form.append('avatar', file, filename);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/me/avatar');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data);
        } else {
          reject(new Error(data?.error || 'Profil rasmini yuklashda xatolik'));
        }
      } catch {
        reject(new Error('Server javobini oʻqishda xatolik'));
      }
    };
    xhr.onerror = () => reject(new Error('Tarmoq xatosi'));
    xhr.send(form);
  });
}

export async function deleteAvatar(): Promise<{ user: any }> {
  return apiFetch('/api/me/avatar', { method: 'DELETE' });
}

export async function createAuthenticatedSocket(): Promise<WebSocket> {
  const token = await getIdToken();
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
  return new WebSocket(wsUrl);
}
