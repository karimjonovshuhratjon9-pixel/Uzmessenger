import React, { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  KeyRound,
  Laptop,
  MessageSquare,
  Moon,
  PhoneCall,
  PhoneIncoming,
  Pin,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  UserPlus,
  Video,
} from 'lucide-react';
import type {
  CallRecord,
  ContactItem,
  DeviceItem,
  LangCode,
  NoteItem,
  ThemeMode,
  UserProfile,
} from '../types/messenger.ts';
import { apiFetch } from '../lib/api.ts';
import { useT } from '../i18n/translations.ts';
import { Avatar } from './Avatar.tsx';

/* 1. Contacts View */
export const ContactsView: React.FC<{
  onStartDirectChat: (userId: number) => void;
}> = ({ onStartDirectChat }) => {
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const loadContacts = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ contacts: ContactItem[] }>('/api/contacts');
      setContacts(data.contacts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadContacts();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      if (!query.trim()) {
        setSearchResults([]);
        return;
      }
      const res = await apiFetch<{ users: any[] }>(
        `/api/users/search?q=${encodeURIComponent(query)}`,
      );
      setSearchResults(res.users);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const addContact = async (userId: number) => {
    await apiFetch('/api/contacts', {
      method: 'POST',
      body: JSON.stringify({ contactUserId: userId }),
    });
    setQuery('');
    setSearchResults([]);
    await loadContacts();
  };

  const toggleBlock = async (c: ContactItem) => {
    await apiFetch(`/api/contacts/${c.contactUserId}/block`, {
      method: 'PATCH',
      body: JSON.stringify({ isBlocked: !c.isBlocked }),
    });
    await loadContacts();
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[#f4f6fc] dark:bg-[#0a0a1e]">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Kontaktlar
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Hamkasblar va doʻstlaringizni qidiring yoki yangi suhbat boshlang
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Foydalanuvchi qidirish..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white dark:bg-[#141432] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            />
          </div>
        </div>

        {searchResults.length > 0 && (
          <div className="rounded-2xl bg-white dark:bg-[#131331] border border-indigo-200 dark:border-indigo-500/30 p-4 space-y-3">
            <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">
              Qidiruv natijalari
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {searchResults.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-white/[0.04]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={u.avatarUrl} name={u.displayName} isOnline={u.isOnline} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {u.displayName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">@{u.username}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => addContact(u.id)}
                      className="p-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                      title="Kontaktga qoʻshish"
                    >
                      <UserPlus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartDirectChat(u.id)}
                      className="p-2 rounded-lg bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-white cursor-pointer"
                      title="Xabar yozish"
                    >
                      <MessageSquare className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-24 rounded-2xl bg-slate-200/70 dark:bg-white/[0.04] animate-pulse"
              />
            ))}
          </div>
        ) : contacts.length === 0 ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Hozircha kontaktlar roʻyxati boʻsh
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Yuqoridagi qidiruv maydoni orqali UzMessengerʼga qoʻshilgan haqiqiy foydalanuvchilarni topib kontaktlaringizga qoʻshing.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {contacts.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar
                    src={c.avatarUrl}
                    name={c.displayName}
                    size="lg"
                    isOnline={c.isOnline}
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                      {c.displayName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      @{c.username} {c.phone ? `· ${c.phone}` : ''}
                    </div>
                    {c.bio && (
                      <div className="text-xs text-slate-400 truncate mt-0.5">{c.bio}</div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStartDirectChat(c.contactUserId)}
                    className="p-2.5 rounded-xl bg-gradient-to-br from-[#5B5CE6] to-[#7C3AED] text-white shadow-sm cursor-pointer"
                    title="Suhbat boshlash"
                  >
                    <MessageSquare className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleBlock(c)}
                    title={c.isBlocked ? 'Blokdan chiqarish' : 'Bloklash'}
                    className={`p-2.5 rounded-xl border cursor-pointer ${
                      c.isBlocked
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-500'
                        : 'border-slate-200 dark:border-white/10 text-slate-500 hover:text-rose-500'
                    }`}
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* 2. Calls View */
export const CallsView: React.FC<{
  onJoinChatCall: (chatId: number, type: 'audio' | 'video') => void;
}> = ({ onJoinChatCall }) => {
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ calls: CallRecord[] }>('/api/calls')
      .then((res) => setCalls(res.calls))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[#f4f6fc] dark:bg-[#0a0a1e]">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Qoʻngʻiroqlar tarixi
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            WebRTC orqali amalga oshirilgan audio va video qoʻngʻiroqlar jurnali
          </p>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-2xl bg-slate-200/70 dark:bg-white/[0.04] animate-pulse" />
            ))}
          </div>
        ) : calls.length === 0 ? (
          <div className="p-10 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] text-center text-sm text-slate-500">
            Hozircha qoʻngʻiroqlar tarixi boʻsh
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] divide-y divide-slate-100 dark:divide-white/[0.06]">
            {calls.map((c) => (
              <div
                key={c.id}
                className="p-4 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 flex items-center justify-center">
                    {c.callType === 'video' ? (
                      <Video className="w-5 h-5" />
                    ) : (
                      <PhoneIncoming className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">
                      {c.callType === 'video' ? 'Video qoʻngʻiroq' : 'Audio qoʻngʻiroq'} · Chat #{c.chatId}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                      {new Date(c.startedAt).toLocaleString('uz-UZ')} · {c.durationSec}s · {c.status}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onJoinChatCall(c.chatId, c.callType === 'video' ? 'video' : 'audio')
                  }
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>Qayta qoʻngʻiroq</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* 3. Notes View */
export const NotesView: React.FC = () => {
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [colorTag, setColorTag] = useState<'indigo' | 'emerald' | 'amber' | 'rose'>('indigo');

  const loadNotes = async () => {
    const res = await apiFetch<{ notes: NoteItem[] }>('/api/notes');
    setNotes(res.notes);
  };

  useEffect(() => {
    loadNotes();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await apiFetch('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ title, content, colorTag }),
    });
    setTitle('');
    setContent('');
    await loadNotes();
  };

  const togglePin = async (n: NoteItem) => {
    await apiFetch(`/api/notes/${n.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPinned: !n.isPinned }),
    });
    await loadNotes();
  };

  const removeNote = async (id: number) => {
    await apiFetch(`/api/notes/${id}`, { method: 'DELETE' });
    await loadNotes();
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[#f4f6fc] dark:bg-[#0a0a1e]">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Shaxsiy eslatmalar
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Muhim fikrlar, topshiriqlar va saqlangan matnlar PostgreSQL bazasida saqlanadi
          </p>
        </div>

        <form
          onSubmit={handleCreate}
          className="p-5 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] space-y-3"
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Eslatma sarlavhasi..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#1b1b3e] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none"
          />
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={3}
            placeholder="Matnni kiriting..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#1b1b3e] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none"
          />
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              {(['indigo', 'emerald', 'amber', 'rose'] as const).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setColorTag(tag)}
                  className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                    colorTag === tag ? 'scale-125 ring-2 ring-offset-2 ring-indigo-500' : ''
                  } ${
                    tag === 'indigo'
                      ? 'bg-indigo-500'
                      : tag === 'emerald'
                        ? 'bg-emerald-500'
                        : tag === 'amber'
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                  }`}
                />
              ))}
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] text-white text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Saqlash</span>
            </button>
          </div>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {notes.map((n) => (
            <div
              key={n.id}
              className="p-5 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] space-y-2.5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                    {n.title}
                  </h3>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => togglePin(n)}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        n.isPinned
                          ? 'text-indigo-500 bg-indigo-500/10'
                          : 'text-slate-400 hover:text-slate-600 dark:hover:text-white'
                      }`}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeNote(n.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 whitespace-pre-wrap">
                  {n.content}
                </p>
              </div>
              <div className="text-[11px] font-mono-num text-slate-400 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                {new Date(n.updatedAt).toLocaleString('uz-UZ')}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* 4. Privacy & Security View */
export const PrivacyView: React.FC<{
  user: UserProfile;
  onProfileUpdated: (u: UserProfile) => void;
}> = ({ user, onProfileUpdated }) => {
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [keys, setKeys] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);

  const loadAll = async () => {
    const [d, k] = await Promise.all([
      apiFetch<{ devices: DeviceItem[] }>('/api/devices'),
      apiFetch<{ keys: any[] }>('/api/encryption/keys'),
    ]);
    setDevices(d.devices);
    setKeys(k.keys);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const updatePrivacy = async (field: string, value: string) => {
    setSaving(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ [field]: value }),
      });
      onProfileUpdated(res.user);
    } finally {
      setSaving(false);
    }
  };

  const revokeDevice = async (id: number) => {
    await apiFetch(`/api/devices/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const rotateKey = async () => {
    await apiFetch('/api/encryption/keys', { method: 'POST' });
    await loadAll();
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[#f4f6fc] dark:bg-[#0a0a1e]">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Maxfiylik va xavfsizlik
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Hisob maxfiyligi, faol qurilmalar sessiyasi va kriptografik kalitlar boshqaruvi
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] p-5 space-y-4">
          <h2 className="font-display font-semibold text-base text-slate-900 dark:text-white">
            Koʻrinish sozlamalari
          </h2>
          {(
            [
              ['privacyLastSeen', 'Oxirgi faollik vaqti', user.privacyLastSeen],
              ['privacyProfilePhoto', 'Profil rasmi', user.privacyProfilePhoto],
              ['privacyCalls', 'Qoʻngʻiroqlarni qabul qilish', user.privacyCalls],
            ] as const
          ).map(([field, label, val]) => (
            <div key={field} className="flex items-center justify-between gap-4">
              <span className="text-sm text-slate-700 dark:text-slate-300">{label}</span>
              <select
                value={val}
                disabled={saving}
                onChange={(e) => updatePrivacy(field, e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1c1c42] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
              >
                <option value="everyone">Barchaga</option>
                <option value="contacts">Faqat kontaktlar</option>
                <option value="nobody">Hech kimga</option>
              </select>
            </div>
          ))}
        </div>

        {/* Active Devices */}
        <div className="rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] p-5 space-y-4">
          <h2 className="font-display font-semibold text-base text-slate-900 dark:text-white">
            Faol qurilmalar ({devices.length})
          </h2>
          <div className="space-y-3">
            {devices.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-4 p-3 rounded-xl bg-slate-50 dark:bg-white/[0.04]"
              >
                <div className="flex items-center gap-3">
                  {d.platform === 'android' || d.platform === 'ios' ? (
                    <Smartphone className="w-5 h-5 text-indigo-500" />
                  ) : (
                    <Laptop className="w-5 h-5 text-indigo-500" />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {d.deviceName}
                    </div>
                    <div className="text-xs text-slate-500 font-mono-num">
                      {d.platform.toUpperCase()} · Oxirgi faollik: {new Date(d.lastActiveAt).toLocaleString('uz-UZ')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => revokeDevice(d.id)}
                  className="px-3 py-1.5 rounded-lg text-xs text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                >
                  Uzish
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Cryptographic Metadata */}
        <div className="rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-500" />
              <h2 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                Kriptografik kalit metamaʼlumotlari
              </h2>
            </div>
            <button
              type="button"
              onClick={rotateKey}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Kalitni yangilash</span>
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Qurilmalararo ochiq kalit almashinuvi (X25519/Ed25519) metamaʼlumotlari. Transport TLS orqali shifrlanadi; toʻliq E2EE shifrlash alohida tekshiruvdan soʻng faollashtiriladi.
          </p>
          {keys.slice(0, 2).map((k) => (
            <div
              key={k.id}
              className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.04] font-mono-num text-xs space-y-1 text-slate-700 dark:text-slate-300"
            >
              <div>Algoritm: {k.keyAlgorithm}</div>
              <div className="truncate">Identity Key: {k.identityKeyPublic}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* 5. Settings View */
export const SettingsView: React.FC<{
  user: UserProfile;
  theme: ThemeMode;
  lang: LangCode;
  onToggleTheme: (next: ThemeMode) => void;
  onChangeLang: (next: LangCode) => void;
  onProfileUpdated: (u: UserProfile) => void;
}> = ({ user, theme, lang, onToggleTheme, onChangeLang, onProfileUpdated }) => {
  const t = useT(lang);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [username, setUsername] = useState(user.username || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [bio, setBio] = useState(user.bio || '');
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setSaved(false);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName,
          username,
          phone,
          bio,
          theme,
          preferredLang: lang,
        }),
      });
      onProfileUpdated(res.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (error: any) {
      setErr(error?.message || 'Saqlashda xatolik');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[#f4f6fc] dark:bg-[#0a0a1e]">
      <div className="max-w-2xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.settings}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Profil maʼlumotlari, oq/qora mavzu va interfeys tili
          </p>
        </div>

        {/* Theme & Language */}
        <div className="p-5 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] space-y-4">
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-medium text-slate-900 dark:text-white">
              Koʻrinish rejimi
            </span>
            <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-100 dark:bg-white/[0.05]">
              <button
                type="button"
                onClick={() => onToggleTheme('light')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  theme === 'light'
                    ? 'bg-white text-indigo-600 shadow-sm'
                    : 'text-slate-500 dark:text-slate-300'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>{t.lightMode}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleTheme('dark')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>{t.darkMode}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-medium text-slate-900 dark:text-white">
              {t.language}
            </span>
            <select
              value={lang}
              onChange={(e) => onChangeLang(e.target.value as LangCode)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1c1c42] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
            >
              <option value="uz">Oʻzbekcha (Asosiy)</option>
              <option value="en">English</option>
              <option value="ru">Русский</option>
            </select>
          </div>
        </div>

        {/* Profile Form */}
        <form
          onSubmit={handleSave}
          className="p-6 rounded-2xl bg-white dark:bg-[#131331] border border-slate-200 dark:border-white/[0.07] space-y-4"
        >
          <div className="flex items-center gap-4 pb-2">
            <Avatar src={user.avatarUrl} name={displayName} size="xl" isOnline />
            <div>
              <div className="font-display font-bold text-lg text-slate-900 dark:text-white">
                {displayName}
              </div>
              <div className="text-xs text-slate-500">{user.email}</div>
            </div>
          </div>

          {err && (
            <div className="p-3 rounded-xl bg-rose-500/10 text-rose-500 text-xs">{err}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Ism va familiya
              </span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#1b1b3e] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Foydalanuvchi nomi (@username)
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#1b1b3e] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Telefon raqami
            </span>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+998 90 123 45 67"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#1b1b3e] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Oʻzingiz haqingizda (Bio)
            </span>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#1b1b3e] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
            />
          </label>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#5B5CE6] to-[#7C3AED] text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            {saved && <Check className="w-4 h-4" />}
            <span>{saved ? 'Saqlandi' : t.save}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
