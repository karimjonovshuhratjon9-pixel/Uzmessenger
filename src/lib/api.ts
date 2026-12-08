import { auth } from './firebase.ts';

async function getIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Avtorizatsiya talab qilinadi');
  return user.getIdToken();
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

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Server xatosi (${res.status})`);
  }
  return data as T;
}

export async function apiUpload(file: File | Blob, filename?: string) {
  const token = await getIdToken();
  const form = new FormData();
  form.append('file', file, filename || (file instanceof File ? file.name : 'voice.webm'));

  const res = await fetch('/api/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'Faylni yuklashda xatolik');
  }
  return data as {
    url: string;
    kind: 'image' | 'video' | 'audio' | 'document';
    mime: string;
    name: string;
    size: number;
  };
}

export async function createAuthenticatedSocket(): Promise<WebSocket> {
  const token = await getIdToken();
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
  return new WebSocket(wsUrl);
}
