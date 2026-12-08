import React, { useEffect, useState } from 'react';
import {
  Ban,
  Bell,
  Camera,
  Check,
  Database,
  Download,
  Edit2,
  Globe,
  HelpCircle,
  KeyRound,
  Laptop,
  Lock,
  MapPin,
  MessageSquare,
  Moon,
  Palette,
  PhoneCall,
  PhoneIncoming,
  Pin,
  Plus,
  QrCode,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  User as UserIcon,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import type {
  AppearancePrefs,
  CallRecord,
  ContactItem,
  DeviceItem,
  LangCode,
  NeonAccent,
  NoteItem,
  NotificationPrefs,
  SupportTicketItem,
  ThemeMode,
  UserProfile,
} from '../types/messenger.ts';
import { apiFetch } from '../lib/api.ts';
import {
  getOrCreateLocalKeyBundle,
  rotateLocalKeyBundle,
} from '../lib/e2ee.ts';
import { useT } from '../i18n/translations.ts';
import { UZBEKISTAN_REGIONS, preloadRegionAsset } from '../data/regions.ts';
import { Avatar } from './Avatar.tsx';
import { AvatarEditorModal } from './AvatarEditorModal.tsx';
import { QrProfileModal } from './Modals.tsx';
import { RegionalBackdrop } from './RegionalBackdrop.tsx';

export type SettingsCategory =
  | 'account'
  | 'privacy'
  | 'notifications'
  | 'appearance'
  | 'language'
  | 'storage'
  | 'devices'
  | 'help';

/* 1. Contacts View */
export const ContactsView: React.FC<{
  onStartDirectChat: (userId: number) => void;
}> = ({ onStartDirectChat }) => {
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [aliasInput, setAliasInput] = useState('');
  const [mutualGroups, setMutualGroups] = useState<{
    name: string;
    groups: Array<{ id: number; title: string }>;
  } | null>(null);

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

  const saveAlias = async (contactId: number) => {
    await apiFetch(`/api/contacts/${contactId}`, {
      method: 'PATCH',
      body: JSON.stringify({ alias: aliasInput }),
    });
    setEditingId(null);
    await loadContacts();
  };

  const removeContact = async (contactId: number) => {
    await apiFetch(`/api/contacts/${contactId}`, { method: 'DELETE' });
    await loadContacts();
  };

  const toggleBlock = async (c: ContactItem) => {
    await apiFetch(`/api/contacts/${c.contactUserId}/block`, {
      method: 'PATCH',
      body: JSON.stringify({ isBlocked: !c.isBlocked }),
    });
    await loadContacts();
  };

  const openMutual = async (c: ContactItem) => {
    const res = await apiFetch<{ groups: Array<{ id: number; title: string }> }>(
      `/api/contacts/${c.contactUserId}/mutual`,
    );
    setMutualGroups({ name: c.alias || c.displayName, groups: res.groups });
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[#F5F6FA] dark:bg-[#0a0a1e]">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#20263A] dark:text-white">
              Kontaktlar
            </h1>
            <p className="text-sm text-[#737D94] dark:text-slate-400">
              Hamkasblar va doʻstlaringizni qidiring, tahrirlang yoki yangi suhbat boshlang
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#737D94] dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Foydalanuvchi qidirish..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white dark:bg-[#141432] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35 shadow-xs"
            />
          </div>
        </div>

        {searchResults.length > 0 && (
          <div className="rounded-2xl bg-[#ECEFF7] dark:bg-[#131331] border border-[#5578FF]/30 p-4 space-y-3">
            <div className="text-xs font-semibold text-[#5578FF] dark:text-indigo-300">
              Qidiruv natijalari
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {searchResults.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-white/[0.04] border border-[#DCE2EF] dark:border-white/[0.06] hover:bg-[#E4E9F5] dark:hover:bg-white/[0.07] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={u.avatarUrl} name={u.displayName} isOnline={u.isOnline} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#20263A] dark:text-white truncate">
                        {u.displayName}
                      </div>
                      <div className="text-xs text-[#737D94] dark:text-slate-400 truncate">
                        @{u.username}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => addContact(u.id)}
                      className="p-2 rounded-lg neon-gradient text-white hover:opacity-95 cursor-pointer"
                      title="Kontaktga qoʻshish"
                    >
                      <UserPlus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartDirectChat(u.id)}
                      className="p-2 rounded-lg bg-[#E9EDF6] dark:bg-white/10 text-[#20263A] dark:text-white hover:bg-[#DCE2EF] cursor-pointer"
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

        {mutualGroups && (
          <div className="p-4 rounded-2xl bg-[#ECEFF7] dark:bg-[#131331] border border-[#5578FF]/30 flex items-center justify-between gap-4 text-xs text-[#20263A] dark:text-slate-200">
            <div>
              <span className="font-semibold text-[#5578FF] dark:text-indigo-400">
                {mutualGroups.name}
              </span>{' '}
              bilan umumiy guruhlar:{' '}
              {mutualGroups.groups.length === 0
                ? 'yoʻq'
                : mutualGroups.groups.map((g) => g.title).join(', ')}
            </div>
            <button
              type="button"
              onClick={() => setMutualGroups(null)}
              className="text-[#737D94] hover:text-[#20263A] dark:hover:text-white cursor-pointer"
            >
              Yopish
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-24 rounded-2xl bg-[#E9EDF6] dark:bg-white/[0.04] animate-pulse"
              />
            ))}
          </div>
        ) : contacts.length === 0 ? (
          <div className="p-8 rounded-2xl uz-card text-center space-y-2">
            <p className="text-sm font-semibold text-[#20263A] dark:text-white">
              Hozircha kontaktlar roʻyxati boʻsh
            </p>
            <p className="text-xs text-[#737D94] dark:text-slate-400">
              Yuqoridagi qidiruv maydoni orqali UzMessengerʼga qoʻshilgan haqiqiy foydalanuvchilarni topib kontaktlaringizga qoʻshing.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {contacts.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-2xl uz-card hover:bg-[#FCFDFE] dark:hover:bg-[#161638] transition-colors flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar
                    src={c.avatarUrl}
                    name={c.alias || c.displayName}
                    size="lg"
                    isOnline={c.isOnline}
                  />
                  <div className="min-w-0">
                    {editingId === c.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={aliasInput}
                          onChange={(e) => setAliasInput(e.target.value)}
                          className="px-2 py-1 rounded-lg bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-xs text-[#20263A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
                        />
                        <button
                          type="button"
                          onClick={() => saveAlias(c.id)}
                          className="p-1 text-emerald-500 cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="font-semibold text-sm text-[#20263A] dark:text-white truncate">
                        {c.alias || c.displayName}
                      </div>
                    )}
                    <div className="text-xs text-[#737D94] dark:text-slate-400 truncate">
                      @{c.username} {c.phone ? `· ${c.phone}` : ''}
                    </div>
                    {c.bio && (
                      <div className="text-xs text-[#737D94] dark:text-slate-400 truncate mt-0.5">
                        {c.bio}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStartDirectChat(c.contactUserId)}
                    className="p-2 rounded-xl neon-gradient text-white cursor-pointer"
                    title="Suhbat boshlash"
                  >
                    <MessageSquare className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openMutual(c)}
                    className="p-2 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.06] border border-[#DCE2EF] dark:border-white/10 text-[#737D94] hover:text-[#5578FF] hover:bg-[#E4E9F5] cursor-pointer transition-colors"
                    title="Umumiy guruhlar"
                  >
                    <Users className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(c.id);
                      setAliasInput(c.alias || c.displayName);
                    }}
                    className="p-2 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.06] border border-[#DCE2EF] dark:border-white/10 text-[#737D94] hover:text-[#5578FF] hover:bg-[#E4E9F5] cursor-pointer transition-colors"
                    title="Nomni tahrirlash"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleBlock(c)}
                    title={c.isBlocked ? 'Blokdan chiqarish' : 'Bloklash'}
                    className={`p-2 rounded-xl border cursor-pointer transition-colors ${
                      c.isBlocked
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-500'
                        : 'bg-[#E9EDF6] dark:bg-white/[0.06] border-[#DCE2EF] dark:border-white/10 text-[#737D94] hover:text-rose-500 hover:bg-[#E4E9F5]'
                    }`}
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeContact(c.id)}
                    title="Kontaktni oʻchirish"
                    className="p-2 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.06] border border-[#DCE2EF] dark:border-white/10 text-[#737D94] hover:text-rose-500 hover:bg-[#E4E9F5] cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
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
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[#F5F6FA] dark:bg-[#0a0a1e]">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#20263A] dark:text-white">
            Qoʻngʻiroqlar tarixi
          </h1>
          <p className="text-sm text-[#737D94] dark:text-slate-400">
            WebRTC orqali amalga oshirilgan audio va video qoʻngʻiroqlar jurnali
          </p>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-16 rounded-2xl bg-[#E9EDF6] dark:bg-white/[0.04] animate-pulse"
              />
            ))}
          </div>
        ) : calls.length === 0 ? (
          <div className="p-10 rounded-2xl uz-card text-center text-sm text-[#737D94] dark:text-slate-400">
            Hozircha qoʻngʻiroqlar tarixi boʻsh
          </div>
        ) : (
          <div className="rounded-2xl uz-card divide-y divide-[#DCE2EF] dark:divide-white/[0.06] overflow-hidden">
            {calls.map((c) => (
              <div
                key={c.id}
                className="p-4 flex items-center justify-between gap-4 hover:bg-[#E4E9F5]/60 dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[#5578FF]/12 text-[#5578FF] dark:text-indigo-300 flex items-center justify-center">
                    {c.callType === 'video' ? (
                      <Video className="w-5 h-5" />
                    ) : (
                      <PhoneIncoming className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <div className="font-semibold text-sm text-[#20263A] dark:text-white">
                      {c.callType === 'video' ? 'Video qoʻngʻiroq' : 'Audio qoʻngʻiroq'} · Chat #{c.chatId}
                    </div>
                    <div className="text-xs text-[#737D94] dark:text-slate-400 font-mono-num">
                      {new Date(c.startedAt).toLocaleString('uz-UZ')} · {c.durationSec}s · {c.status}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onJoinChatCall(c.chatId, c.callType === 'video' ? 'video' : 'audio')
                  }
                  className="px-3.5 py-2 rounded-xl neon-gradient text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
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
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[#F5F6FA] dark:bg-[#0a0a1e]">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#20263A] dark:text-white">
            Shaxsiy eslatmalar
          </h1>
          <p className="text-sm text-[#737D94] dark:text-slate-400">
            Muhim fikrlar, topshiriqlar va saqlangan matnlar xavfsiz bazada saqlanadi
          </p>
        </div>

        <form
          onSubmit={handleCreate}
          className="p-5 rounded-2xl uz-card space-y-3"
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Eslatma sarlavhasi..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
          />
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={3}
            placeholder="Matnni kiriting..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
          />
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              {(['indigo', 'emerald', 'amber', 'rose'] as const).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setColorTag(tag)}
                  className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                    colorTag === tag ? 'scale-125 ring-2 ring-offset-2 ring-[#5578FF]' : ''
                  } ${
                    tag === 'indigo'
                      ? 'bg-[#5578FF]'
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
              className="px-4 py-2 rounded-xl neon-gradient text-white text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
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
              className="p-5 rounded-2xl uz-card space-y-2.5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display font-semibold text-base text-[#20263A] dark:text-white">
                    {n.title}
                  </h3>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => togglePin(n)}
                      className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                        n.isPinned
                          ? 'text-[#5578FF] bg-[#5578FF]/12'
                          : 'text-[#737D94] hover:text-[#20263A] dark:hover:text-white hover:bg-[#E4E9F5] dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeNote(n.id)}
                      className="p-1.5 rounded-lg text-[#737D94] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-sm text-[#20263A]/85 dark:text-slate-300 mt-2 whitespace-pre-wrap">
                  {n.content}
                </p>
              </div>
              <div className="text-[11px] font-mono-num text-[#737D94] dark:text-slate-400 pt-2 border-t border-[#DCE2EF] dark:border-white/[0.06]">
                {new Date(n.updatedAt).toLocaleString('uz-UZ')}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* 4. Privacy & Security View (2FA, Privacy Matrix, Devices, Real WebCrypto E2EE) */
export const PrivacyView: React.FC<{
  user: UserProfile;
  onProfileUpdated: (u: UserProfile) => void;
}> = ({ user, onProfileUpdated }) => {
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [localFingerprint, setLocalFingerprint] = useState('');
  const [saving, setSaving] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [twoFaMsg, setTwoFaMsg] = useState<string | null>(null);

  const loadAll = async () => {
    const [d, localBundle] = await Promise.all([
      apiFetch<{ devices: DeviceItem[] }>('/api/devices'),
      getOrCreateLocalKeyBundle(user.id),
    ]);
    setDevices(d.devices);
    setLocalFingerprint(localBundle.fingerprint);
  };

  useEffect(() => {
    loadAll();
  }, [user.id]);

  const updatePrivacy = async (field: string, value: string | boolean) => {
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

  const handleSet2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFaMsg(null);
    try {
      const endpoint = user.twoFactorEnabled ? '/api/me/2fa/disable' : '/api/me/2fa/set';
      const res = await apiFetch<{ user: UserProfile }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      onProfileUpdated(res.user);
      setPasscodeInput('');
      setTwoFaMsg(
        res.user.twoFactorEnabled
          ? 'Ikki bosqichli himoya paroli yoqildi'
          : 'Ikki bosqichli himoya oʻchirildi',
      );
    } catch (err: any) {
      setTwoFaMsg(err?.message || 'Xatolik');
    }
  };

  const revokeDevice = async (id: number) => {
    await apiFetch(`/api/devices/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const revokeAllOthers = async () => {
    await apiFetch('/api/devices/others', { method: 'DELETE' });
    await loadAll();
  };

  const rotateBrowserKeys = async () => {
    const bundle = await rotateLocalKeyBundle(user.id);
    setLocalFingerprint(bundle.fingerprint);
    await apiFetch('/api/encryption/bundle', {
      method: 'POST',
      body: JSON.stringify({
        identityKeyPublic: bundle.identityPublicJwk,
        signedPreKeyPublic: bundle.ecdhPublicJwk,
        fingerprint: bundle.fingerprint,
      }),
    });
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[#F5F6FA] dark:bg-[#0a0a1e]">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#20263A] dark:text-white">
            Maxfiylik va xavfsizlik
          </h1>
          <p className="text-sm text-[#737D94] dark:text-slate-400">
            Hisob maxfiyligi, 2FA parol, faol sessiyalar va Web Crypto E2EE kalitlari
          </p>
        </div>

        {/* Privacy Controls */}
        <div className="rounded-2xl uz-card p-5 space-y-4">
          <h2 className="font-display font-semibold text-base text-[#20263A] dark:text-white">
            Maxfiylik matritsasi
          </h2>
          {(
            [
              ['privacyPhone', 'Telefon raqami koʻrinishi', user.privacyPhone],
              ['privacyLastSeen', 'Oxirgi faollik vaqti', user.privacyLastSeen],
              ['privacyOnline', 'Onlayn holati', user.privacyOnline],
              ['privacyProfilePhoto', 'Profil rasmi', user.privacyProfilePhoto],
              ['privacyCalls', 'Qoʻngʻiroqlarni qabul qilish', user.privacyCalls],
              ['privacyGroupInvite', 'Guruhlarga taklif qilish', user.privacyGroupInvite],
            ] as const
          ).map(([field, label, val]) => (
            <div key={field} className="flex items-center justify-between gap-4">
              <span className="text-sm text-[#20263A] dark:text-slate-300">{label}</span>
              <select
                value={val}
                disabled={saving}
                onChange={(e) => updatePrivacy(field, e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1c1c42] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
              >
                <option value="everyone">Barchaga</option>
                <option value="contacts">Faqat kontaktlar</option>
                <option value="nobody">Hech kimga</option>
              </select>
            </div>
          ))}
          <label className="flex items-center justify-between pt-3 border-t border-[#DCE2EF] dark:border-white/[0.06] text-sm text-[#20263A] dark:text-slate-300">
            <span>Yangi qurilmadan kirish ogohlantirishi</span>
            <input
              type="checkbox"
              checked={user.loginAlertsEnabled}
              onChange={(e) => updatePrivacy('loginAlertsEnabled', e.target.checked)}
              className="accent-[#5578FF] w-4 h-4 cursor-pointer"
            />
          </label>
        </div>

        {/* Two-Step Verification (2FA Passcode) */}
        <form onSubmit={handleSet2FA} className="rounded-2xl uz-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#5578FF]" />
              <h2 className="font-display font-semibold text-base text-[#20263A] dark:text-white">
                Ikki bosqichli himoya (2FA Parol)
              </h2>
            </div>
            <span
              className={`text-xs font-semibold px-2.5 py-0.5 rounded-lg ${
                user.twoFactorEnabled
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-[#E9EDF6] dark:bg-white/10 text-[#737D94] dark:text-slate-400'
              }`}
            >
              {user.twoFactorEnabled ? 'Faol' : 'Oʻchirilgan'}
            </span>
          </div>
          {twoFaMsg && <p className="text-xs text-[#5578FF] dark:text-indigo-400">{twoFaMsg}</p>}
          <div className="flex gap-2">
            <input
              type="password"
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              placeholder={
                user.twoFactorEnabled
                  ? 'Oʻchirish uchun joriy parolni kiriting...'
                  : 'Kamida 4 ta belgili 2FA parol oʻrnating...'
              }
              className="flex-1 px-3.5 py-2 rounded-xl bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl neon-gradient text-white text-xs font-semibold cursor-pointer"
            >
              {user.twoFactorEnabled ? 'Oʻchirish' : 'Yoqish'}
            </button>
          </div>
        </form>

        {/* Active Devices */}
        <div className="rounded-2xl uz-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-base text-[#20263A] dark:text-white">
              Faol qurilmalar ({devices.length})
            </h2>
            {devices.length > 1 && (
              <button
                type="button"
                onClick={revokeAllOthers}
                className="text-xs text-rose-500 hover:underline cursor-pointer"
              >
                Barcha boshqa sessiyalarni yopish
              </button>
            )}
          </div>
          <div className="space-y-2.5">
            {devices.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-4 p-3 rounded-xl bg-[#ECEFF7] dark:bg-[#171737] border border-[#DCE2EF] dark:border-white/[0.06]"
              >
                <div className="flex items-center gap-3">
                  {d.platform === 'android' || d.platform === 'ios' ? (
                    <Smartphone className="w-5 h-5 text-[#5578FF]" />
                  ) : (
                    <Laptop className="w-5 h-5 text-[#5578FF]" />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-[#20263A] dark:text-white">
                      {d.deviceName}
                    </div>
                    <div className="text-xs text-[#737D94] dark:text-slate-400 font-mono-num">
                      {d.platform.toUpperCase()} · Oxirgi faollik:{' '}
                      {new Date(d.lastActiveAt).toLocaleString('uz-UZ')}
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

        {/* Real Browser Web Crypto E2EE */}
        <div className="rounded-2xl uz-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-500" />
              <h2 className="font-display font-semibold text-base text-[#20263A] dark:text-white">
                Web Crypto E2EE Kalitlari (ECDH P-256 + AES-GCM-256)
              </h2>
            </div>
            <button
              type="button"
              onClick={rotateBrowserKeys}
              className="px-3.5 py-2 rounded-xl neon-gradient text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Kalitlarni yangilash</span>
            </button>
          </div>
          <p className="text-xs text-[#737D94] dark:text-slate-400">
            Shaxsiy kalitlar faqat ushbu brauzer xotirasida saqlanadi va serverga yuborilmaydi. Serverda faqat ochiq kalit toʻplami saqlanadi.
          </p>
          <div className="p-3.5 rounded-xl bg-[#ECEFF7] dark:bg-[#171737] border border-[#DCE2EF] dark:border-white/[0.06] font-mono-num text-xs text-[#20263A] dark:text-slate-300">
            <div className="text-[#737D94] dark:text-slate-400 mb-1">
              Qurilma barmoq izi (SHA-256):
            </div>
            <div className="break-all">{localFingerprint}</div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* 5. Complete 8-Category Settings Center */
export const SettingsView: React.FC<{
  user: UserProfile;
  theme: ThemeMode;
  lang: LangCode;
  appearance: AppearancePrefs;
  initialCategory?: SettingsCategory;
  onToggleTheme: (next: ThemeMode) => void;
  onChangeLang: (next: LangCode) => void;
  onChangeAppearance: (next: AppearancePrefs) => Promise<void>;
  onProfileUpdated: (u: UserProfile) => void;
  onNavigatePrivacy: () => void;
  onSignedOutAfterDelete: () => void;
}> = ({
  user,
  theme,
  lang,
  appearance,
  initialCategory,
  onToggleTheme,
  onChangeLang,
  onChangeAppearance,
  onProfileUpdated,
  onNavigatePrivacy,
  onSignedOutAfterDelete,
}) => {
  const t = useT(lang);
  const [cat, setCat] = useState<SettingsCategory>(initialCategory || 'account');

  useEffect(() => {
    if (initialCategory) {
      setCat(initialCategory);
    }
  }, [initialCategory]);

  const [displayName, setDisplayName] = useState(user.displayName);
  const [username, setUsername] = useState(user.username || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [bio, setBio] = useState(user.bio || '');
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [showAvatarEditor, setShowAvatarEditor] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [notif, setNotif] = useState<NotificationPrefs>(() => {
    try {
      return (
        (user.notificationsJson && JSON.parse(user.notificationsJson)) || {
          directSound: true,
          groupSound: true,
          channelSound: false,
          previewText: true,
          dndEnabled: false,
          dndStart: '23:00',
          dndEnd: '07:00',
        }
      );
    } catch {
      return {
        directSound: true,
        groupSound: true,
        channelSound: false,
        previewText: true,
        dndEnabled: false,
        dndStart: '23:00',
        dndEnd: '07:00',
      };
    }
  });

  const [storageStats, setStorageStats] = useState<{
    usedBytes: number;
    fileCount: number;
    quotaMb: number;
  } | null>(null);
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [ticketSubj, setTicketSubj] = useState('');
  const [ticketMsg, setTicketMsg] = useState('');

  useEffect(() => {
    if (cat === 'storage') {
      apiFetch<typeof storageStats>('/api/me/storage').then(setStorageStats).catch(() => {});
    } else if (cat === 'devices') {
      apiFetch<{ devices: DeviceItem[] }>('/api/devices')
        .then((r) => setDevices(r.devices))
        .catch(() => {});
    } else if (cat === 'help') {
      apiFetch<{ tickets: SupportTicketItem[] }>('/api/support')
        .then((r) => setTickets(r.tickets))
        .catch(() => {});
    }
  }, [cat]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setSaved(false);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, username, phone, bio }),
      });
      onProfileUpdated(res.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (error: any) {
      setErr(error?.message || 'Saqlashda xatolik');
    }
  };

  const saveNotifications = async (next: NotificationPrefs) => {
    setNotif(next);
    const res = await apiFetch<{ user: UserProfile }>('/api/me', {
      method: 'PATCH',
      body: JSON.stringify({ notificationsJson: JSON.stringify(next) }),
    });
    onProfileUpdated(res.user);
  };

  const handleExportAccount = async () => {
    const data = await apiFetch('/api/me/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uzmessenger-export-${user.username || user.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteAccount = async () => {
    await apiFetch('/api/me', { method: 'DELETE' });
    onSignedOutAfterDelete();
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketSubj.trim() || !ticketMsg.trim()) return;
    await apiFetch('/api/support', {
      method: 'POST',
      body: JSON.stringify({ subject: ticketSubj, message: ticketMsg }),
    });
    setTicketSubj('');
    setTicketMsg('');
    const r = await apiFetch<{ tickets: SupportTicketItem[] }>('/api/support');
    setTickets(r.tickets);
  };

  const categories = [
    { id: 'account', label: 'Hisob', icon: <UserIcon className="w-4 h-4" /> },
    { id: 'privacy', label: 'Maxfiylik', icon: <Shield className="w-4 h-4" /> },
    { id: 'notifications', label: 'Bildirishnomalar', icon: <Bell className="w-4 h-4" /> },
    { id: 'appearance', label: 'Koʻrinish', icon: <Palette className="w-4 h-4" /> },
    { id: 'language', label: 'Til', icon: <Globe className="w-4 h-4" /> },
    { id: 'storage', label: 'Xotira', icon: <Database className="w-4 h-4" /> },
    { id: 'devices', label: 'Qurilmalar', icon: <Laptop className="w-4 h-4" /> },
    { id: 'help', label: 'Yordam', icon: <HelpCircle className="w-4 h-4" /> },
  ] as const;

  const activeRegionId = appearance.region || 'standard';

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[#F5F6FA] dark:bg-[#0a0a1e]">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#20263A] dark:text-white">
              {t.settings}
            </h1>
            <p className="text-sm text-[#737D94] dark:text-slate-400">
              Toʻliq tizim sozlamalari, koʻrinish neon aksentlari, hududiy fonlar va xavfsizlik boshqaruvi
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowQr(true)}
            className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#131331] border border-[#DCE2EF] dark:border-white/10 hover:bg-[#E4E9F5] dark:hover:bg-[#191940] text-xs font-medium text-[#20263A] dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <QrCode className="w-4 h-4 text-[#5578FF]" />
            <span>QR Profil</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Categories Rail */}
          <div className="lg:col-span-3">
            <div className="p-2 rounded-2xl bg-[#ECEFF7] dark:bg-[#12122c] border border-[#DCE2EF] dark:border-white/[0.07] space-y-1">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCat(c.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                    cat === c.id
                      ? 'neon-gradient text-white'
                      : 'text-[#20263A] dark:text-slate-300 hover:bg-[#E4E9F5] dark:hover:bg-[#191940]'
                  }`}
                >
                  {c.icon}
                  <span>{c.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Active Category Body */}
          <div className="lg:col-span-9 space-y-5">
            {cat === 'account' && (
              <>
                <form onSubmit={handleSaveProfile} className="p-6 rounded-2xl uz-card space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-[#ECEFF7] dark:bg-[#171737] border border-[#DCE2EF] dark:border-white/[0.07]">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => setShowAvatarEditor(true)}
                        className="relative group rounded-full cursor-pointer"
                        title="Profil rasmini koʻrish va almashtirish"
                      >
                        <Avatar src={user.avatarUrl} name={displayName} size="xl" isOnline />
                        <span className="absolute inset-0 rounded-full bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Camera className="w-5 h-5 text-white" />
                        </span>
                      </button>
                      <div>
                        <div className="font-display font-bold text-lg text-[#20263A] dark:text-white">
                          {displayName}
                        </div>
                        <div className="text-xs text-[#737D94] dark:text-slate-400">
                          {user.email}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAvatarEditor(true)}
                      className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#22224c] border border-[#DCE2EF] dark:border-white/10 text-[#5578FF] dark:text-indigo-300 hover:bg-[#E4E9F5] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Camera className="w-4 h-4" />
                      <span>{user.avatarUrl ? 'Rasmni almashtirish' : 'Rasm yuklash'}</span>
                    </button>
                  </div>

                  {err && (
                    <div className="p-3 rounded-xl bg-rose-500/10 text-rose-500 text-xs">{err}</div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#737D94] dark:text-slate-400">
                        Ism va familiya
                      </span>
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#737D94] dark:text-slate-400">
                        Foydalanuvchi nomi
                      </span>
                      <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#737D94] dark:text-slate-400">
                      Telefon raqami
                    </span>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+998 90 123 45 67"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#737D94] dark:text-slate-400">
                      Bio
                    </span>
                    <textarea
                      rows={2}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
                    />
                  </label>

                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl neon-gradient text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                  >
                    {saved && <Check className="w-4 h-4" />}
                    <span>{saved ? 'Saqlandi' : t.save}</span>
                  </button>
                </form>

                <div className="p-5 rounded-2xl bg-[#ECEFF7] dark:bg-[#131331] border border-[#DCE2EF] dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleExportAccount}
                    className="px-4 py-2 rounded-xl bg-white dark:bg-white/[0.06] border border-[#DCE2EF] dark:border-white/10 hover:bg-[#E4E9F5] text-xs font-semibold text-[#20263A] dark:text-white inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Download className="w-4 h-4 text-[#5578FF]" />
                    <span>Maʼlumotlarni JSON eksport qilish</span>
                  </button>
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="px-4 py-2 rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Hisobni oʻchirish
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-rose-500 font-medium">Tasdiqlaysizmi?</span>
                      <button
                        type="button"
                        onClick={handleDeleteAccount}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Ha, oʻchirish
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-white/10 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#20263A] dark:text-white cursor-pointer"
                      >
                        Yoʻq
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            {cat === 'privacy' && (
              <div className="p-6 rounded-2xl uz-card space-y-4">
                <h2 className="font-display font-semibold text-base text-[#20263A] dark:text-white">
                  Maxfiylik va 2FA himoya
                </h2>
                <p className="text-xs text-[#737D94] dark:text-slate-400">
                  Maxfiylik matritsasi, 2FA parol, faol sessiyalar va Web Crypto E2EE kalitlarini toʻliq Maxfiylik markazida boshqaring.
                </p>
                <button
                  type="button"
                  onClick={onNavigatePrivacy}
                  className="px-4 py-2.5 rounded-xl neon-gradient text-white text-xs font-semibold cursor-pointer"
                >
                  Maxfiylik va xavfsizlik markazini ochish
                </button>
              </div>
            )}

            {cat === 'notifications' && (
              <div className="p-6 rounded-2xl uz-card space-y-4">
                <h2 className="font-display font-semibold text-base text-[#20263A] dark:text-white">
                  Bildirishnomalar va DND
                </h2>
                <div className="space-y-2">
                  {(
                    [
                      ['directSound', 'Shaxsiy xabarlar ovozi'],
                      ['groupSound', 'Guruh xabarlari ovozi'],
                      ['channelSound', 'Kanal postlari ovozi'],
                      ['previewText', 'Bildirishnomada xabar matnini koʻrsatish'],
                      ['dndEnabled', 'Bezovta qilmaslik rejimi (DND)'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex items-center justify-between p-3 rounded-xl bg-[#ECEFF7] dark:bg-[#171737] border border-[#DCE2EF] dark:border-white/[0.06] text-sm text-[#20263A] dark:text-slate-200 cursor-pointer"
                    >
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={notif[key]}
                        onChange={(e) => saveNotifications({ ...notif, [key]: e.target.checked })}
                        className="accent-[#5578FF] w-4 h-4 cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
                {notif.dndEnabled && (
                  <div className="flex items-center gap-3 text-xs pt-2 text-[#20263A] dark:text-slate-200">
                    <span>Vaqt oraligʻi:</span>
                    <input
                      type="time"
                      value={notif.dndStart}
                      onChange={(e) => saveNotifications({ ...notif, dndStart: e.target.value })}
                      className="px-2.5 py-1.5 rounded-lg bg-[#F5F6FA] dark:bg-[#1c1c42] border border-[#DCE2EF] dark:border-white/10"
                    />
                    <span>—</span>
                    <input
                      type="time"
                      value={notif.dndEnd}
                      onChange={(e) => saveNotifications({ ...notif, dndEnd: e.target.value })}
                      className="px-2.5 py-1.5 rounded-lg bg-[#F5F6FA] dark:bg-[#1c1c42] border border-[#DCE2EF] dark:border-white/10"
                    />
                  </div>
                )}
              </div>
            )}

            {cat === 'appearance' && (
              <div className="space-y-5">
                <div className="p-6 rounded-2xl uz-card space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-[#20263A] dark:text-white">
                      Koʻrinish rejimi
                    </span>
                    <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#ECEFF7] dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-white/[0.08]">
                      <button
                        type="button"
                        onClick={() => onToggleTheme('light')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                          theme === 'light'
                            ? 'bg-white text-[#5578FF] shadow-xs border border-[#DCE2EF]'
                            : 'text-[#737D94] dark:text-slate-300'
                        }`}
                      >
                        <Sun className="w-3.5 h-3.5" />
                        <span>{t.lightMode}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleTheme('dark')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                          theme === 'dark' ? 'neon-gradient text-white' : 'text-[#737D94]'
                        }`}
                      >
                        <Moon className="w-3.5 h-3.5" />
                        <span>{t.darkMode}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <span className="text-sm font-medium text-[#20263A] dark:text-white">
                      Neon aksent rangi
                    </span>
                    <div className="flex items-center gap-2">
                      {(['indigo', 'cyan', 'violet', 'emerald'] as NeonAccent[]).map((acc) => (
                        <button
                          key={acc}
                          type="button"
                          onClick={() => onChangeAppearance({ ...appearance, accent: acc })}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize cursor-pointer transition-colors ${
                            (appearance.accent || 'indigo') === acc
                              ? 'neon-gradient text-white'
                              : 'bg-[#E9EDF6] dark:bg-white/[0.06] text-[#20263A] dark:text-slate-300 hover:bg-[#E4E9F5]'
                          }`}
                        >
                          {acc}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-[#20263A] dark:text-white">
                      Shrift oʻlchami
                    </span>
                    <select
                      value={appearance.fontSize || 'md'}
                      onChange={(e) =>
                        onChangeAppearance({ ...appearance, fontSize: e.target.value as any })
                      }
                      className="px-3 py-1.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1c1c42] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
                    >
                      <option value="sm">Kichik</option>
                      <option value="md">Standart</option>
                      <option value="lg">Katta</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-[#20263A] dark:text-white">
                      Xabarlar zichligi
                    </span>
                    <select
                      value={appearance.density || 'comfortable'}
                      onChange={(e) =>
                        onChangeAppearance({ ...appearance, density: e.target.value as any })
                      }
                      className="px-3 py-1.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1c1c42] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
                    >
                      <option value="comfortable">Qulay</option>
                      <option value="compact">Zich</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-[#20263A] dark:text-white">
                      Chat orqa foni
                    </span>
                    <select
                      value={appearance.chatBg || 'grid'}
                      onChange={(e) =>
                        onChangeAppearance({ ...appearance, chatBg: e.target.value as any })
                      }
                      className="px-3 py-1.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1c1c42] border border-[#DCE2EF] dark:border-white/10 text-sm text-[#20263A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
                    >
                      <option value="grid">Nuqtali panjara</option>
                      <option value="aurora">Neon aurora</option>
                      <option value="minimal">Sokin tekis</option>
                    </select>
                  </div>

                  <label className="flex items-center justify-between text-sm text-[#20263A] dark:text-slate-300 pt-2 border-t border-[#DCE2EF] dark:border-white/[0.06]">
                    <span>Harakatni kamaytirish (Reduced Motion)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(appearance.reducedMotion)}
                      onChange={(e) =>
                        onChangeAppearance({ ...appearance, reducedMotion: e.target.checked })
                      }
                      className="accent-[#5578FF] w-4 h-4 cursor-pointer"
                    />
                  </label>
                </div>

                {/* 14 Regions + Standard Visual Selector */}
                <div className="p-6 rounded-2xl uz-card space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-[#5578FF]" />
                        <h2 className="font-display font-semibold text-base text-[#20263A] dark:text-white">
                          Oʻzbekiston hududiy neon foni
                        </h2>
                      </div>
                      <p className="text-xs text-[#737D94] dark:text-slate-400 mt-0.5">
                        14 ta hududning noyob meʼmoriy va tabiiy manzarasidan birini tanlang — chat oynasi va yon panel moslashadi
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {UZBEKISTAN_REGIONS.map((reg) => {
                      const isSelected = activeRegionId === reg.id;
                      return (
                        <button
                          key={reg.id}
                          type="button"
                          onMouseEnter={() => preloadRegionAsset(reg.id)}
                          onClick={() => onChangeAppearance({ ...appearance, region: reg.id })}
                          className={`group relative h-32 rounded-2xl overflow-hidden text-left transition-all cursor-pointer border ${
                            isSelected
                              ? 'border-[#5578FF] ring-2 ring-[#5578FF]/45 shadow-md'
                              : 'border-[#DCE2EF] dark:border-white/10 hover:border-[#5578FF]/60'
                          }`}
                        >
                          <RegionalBackdrop
                            region={reg.id}
                            theme={theme}
                            variant="preview"
                            className="absolute inset-0 transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                          <div
                            className={`absolute inset-0 ${
                              theme === 'light'
                                ? 'bg-gradient-to-t from-[#20263A]/85 via-[#20263A]/25 to-transparent'
                                : 'bg-gradient-to-t from-[#070718]/92 via-[#09091f]/35 to-transparent'
                            }`}
                          />
                          {isSelected && (
                            <span className="absolute top-2.5 right-2.5 w-6 h-6 rounded-lg neon-gradient text-white flex items-center justify-center shadow-sm">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          )}
                          <div className="relative z-10 h-full p-3 flex flex-col justify-end">
                            <div className="font-display font-semibold text-xs text-white leading-tight truncate">
                              {reg.name}
                            </div>
                            <div className="text-[11px] text-white/80 truncate mt-0.5">
                              {reg.landmark}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {cat === 'language' && (
              <div className="p-6 rounded-2xl uz-card space-y-4">
                <h2 className="font-display font-semibold text-base text-[#20263A] dark:text-white">
                  {t.language}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      ['uz', 'Oʻzbekcha (Asosiy)'],
                      ['en', 'English'],
                      ['ru', 'Русский'],
                    ] as const
                  ).map(([code, label]) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onChangeLang(code)}
                      className={`p-3.5 rounded-xl text-sm font-medium text-left cursor-pointer transition-colors ${
                        lang === code
                          ? 'neon-gradient text-white'
                          : 'bg-[#ECEFF7] dark:bg-white/[0.05] border border-[#DCE2EF] dark:border-white/[0.06] text-[#20263A] dark:text-slate-200 hover:bg-[#E4E9F5]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {cat === 'storage' && (
              <div className="p-6 rounded-2xl uz-card space-y-4">
                <h2 className="font-display font-semibold text-base text-[#20263A] dark:text-white">
                  Maʼlumotlar va xotira
                </h2>
                {storageStats ? (
                  <div className="space-y-3 text-xs p-4 rounded-xl bg-[#ECEFF7] dark:bg-[#171737] border border-[#DCE2EF] dark:border-white/[0.06]">
                    <div className="flex justify-between font-mono-num text-[#20263A] dark:text-white">
                      <span>Ishlatilgan hajm:</span>
                      <span>
                        {(storageStats.usedBytes / (1024 * 1024)).toFixed(2)} MB / {storageStats.quotaMb} MB
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-white dark:bg-white/10 overflow-hidden border border-[#DCE2EF] dark:border-transparent">
                      <div
                        className="h-full neon-gradient"
                        style={{
                          width: `${Math.min(
                            100,
                            (storageStats.usedBytes / (storageStats.quotaMb * 1024 * 1024)) * 100,
                          )}%`,
                        }}
                      />
                    </div>
                    <div className="text-[#737D94] dark:text-slate-400">
                      Yuklangan fayllar soni: {storageStats.fileCount}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[#737D94] dark:text-slate-400">Yuklanmoqda...</p>
                )}
              </div>
            )}

            {cat === 'devices' && (
              <div className="p-6 rounded-2xl uz-card space-y-3">
                <h2 className="font-display font-semibold text-base text-[#20263A] dark:text-white">
                  Faol qurilmalar ({devices.length})
                </h2>
                {devices.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between p-3.5 rounded-xl bg-[#ECEFF7] dark:bg-[#171737] border border-[#DCE2EF] dark:border-white/[0.06] text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[#20263A] dark:text-white">
                        {d.deviceName}
                      </div>
                      <div className="text-[#737D94] dark:text-slate-400 font-mono-num">
                        {d.platform.toUpperCase()} · {new Date(d.lastActiveAt).toLocaleString('uz-UZ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/devices/${d.id}`, { method: 'DELETE' });
                        const r = await apiFetch<{ devices: DeviceItem[] }>('/api/devices');
                        setDevices(r.devices);
                      }}
                      className="text-rose-500 hover:underline cursor-pointer"
                    >
                      Uzish
                    </button>
                  </div>
                ))}
              </div>
            )}

            {cat === 'help' && (
              <div className="space-y-4">
                <div className="p-6 rounded-2xl uz-card space-y-3">
                  <h2 className="font-display font-semibold text-base text-[#20263A] dark:text-white">
                    Koʻp beriladigan savollar (FAQ)
                  </h2>
                  <div className="text-xs text-[#20263A]/85 dark:text-slate-300 space-y-2">
                    <p>
                      <strong>Shifrlangan chat qanday ishlaydi?</strong> «Yangi suhbat» → «E2EE Shifrlangan» orqali yaratilgan chatlarda matnlar brauzeringizda ECDH P-256 + AES-GCM-256 bilan shifrlanadi.
                    </p>
                    <p>
                      <strong>Tezkor qidiruv:</strong> Istalgan joydan{' '}
                      <kbd className="px-1.5 py-0.5 rounded bg-[#E9EDF6] dark:bg-white/10 border border-[#DCE2EF] dark:border-white/10 text-[#20263A] dark:text-white">
                        Ctrl+K
                      </kbd>{' '}
                      bosing.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleCreateTicket} className="p-6 rounded-2xl uz-card space-y-3">
                  <h3 className="font-display font-semibold text-sm text-[#20263A] dark:text-white">
                    Qoʻllab-quvvatlash xizmatiga murojaat
                  </h3>
                  <input
                    type="text"
                    value={ticketSubj}
                    onChange={(e) => setTicketSubj(e.target.value)}
                    placeholder="Murojaat mavzusi..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-xs text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
                  />
                  <textarea
                    rows={3}
                    value={ticketMsg}
                    onChange={(e) => setTicketMsg(e.target.value)}
                    placeholder="Muammo yoki taklifingizni yozing..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] dark:bg-[#1b1b3e] border border-[#DCE2EF] dark:border-white/10 text-xs text-[#20263A] dark:text-white placeholder:text-[#737D94] focus:outline-none focus:ring-2 focus:ring-[#5578FF]/35"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl neon-gradient text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Yuborish</span>
                  </button>
                </form>

                {tickets.length > 0 && (
                  <div className="p-5 rounded-2xl uz-card space-y-3">
                    <h4 className="font-display font-semibold text-xs text-[#20263A] dark:text-white">
                      Mening murojaatlarim
                    </h4>
                    {tickets.map((tk) => (
                      <div
                        key={tk.id}
                        className="p-3 rounded-xl bg-[#ECEFF7] dark:bg-[#171737] border border-[#DCE2EF] dark:border-white/[0.06] text-xs space-y-1"
                      >
                        <div className="flex justify-between font-semibold text-[#20263A] dark:text-white">
                          <span>{tk.subject}</span>
                          <span className="text-[#5578FF] dark:text-indigo-400">{tk.status}</span>
                        </div>
                        <p className="text-[#737D94] dark:text-slate-300">{tk.message}</p>
                        {tk.adminReply && (
                          <div className="mt-1 p-2 rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                            Javob: {tk.adminReply}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {showQr && <QrProfileModal user={user} onClose={() => setShowQr(false)} />}
      {showAvatarEditor && (
        <AvatarEditorModal
          user={user}
          onClose={() => setShowAvatarEditor(false)}
          onAvatarUpdated={onProfileUpdated}
        />
      )}
    </div>
  );
};
