import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  MessageSquare,
  Phone,
  Search,
  Star,
  Users,
  Video,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { groupContactsByInitial } from '../utils/samsungFeatures';
import { normalizeHandleKey } from '../native/smsMapper';
import { isValidPhoneNumber } from '../utils/phoneHelpers';
import {
  getSmsPermissionStatus,
  isNativeAndroid,
  readNativeContacts,
  requestContactsPermission,
} from '../native/smsBridge';
import type { DeviceContact } from '../native/smsBridge';
import type {
  BlockedNumberEntry,
  CallMode,
  MessageChannel,
  MessageThread,
  OnlineUser,
} from '../types';

export interface UnifiedContact {
  id: string;
  key: string;
  name: string;
  phone: string;
  source: 'device' | 'online' | 'recent';
  isOnline?: boolean;
}

interface ContactsModalProps {
  open: boolean;
  threads: MessageThread[];
  onlineUsers: OnlineUser[];
  favoriteKeys: string[];
  blockedNumbers: BlockedNumberEntry[];
  onClose: () => void;
  onToggleFavorite: (contactKey: string, name: string) => void;
  onStartMessage: (payload: { phone: string; name: string; channel: MessageChannel }) => void;
  onStartCall: (payload: { phone: string; name: string; mode: CallMode }) => void;
  onBlockNumber: (phone: string, label?: string, reason?: 'spam' | 'blocked') => void;
  onUnblockNumber: (phoneDigits: string) => void;
}

export function ContactsModal({
  open,
  threads,
  onlineUsers,
  favoriteKeys,
  blockedNumbers,
  onClose,
  onToggleFavorite,
  onStartMessage,
  onStartCall,
  onBlockNumber,
  onUnblockNumber,
}: ContactsModalProps) {
  const [search, setSearch] = useState('');
  const [deviceContacts, setDeviceContacts] = useState<DeviceContact[]>([]);
  const [loading, setLoading] = useState(false);
  const [needsPermission, setNeedsPermission] = useState(false);
  const nativeAndroid = isNativeAndroid();

  useEffect(() => {
    if (!open || !nativeAndroid) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const status = await getSmsPermissionStatus();
        if (!active) return;
        if (status?.contacts !== 'granted') {
          setNeedsPermission(true);
          setDeviceContacts([]);
          return;
        }
        setNeedsPermission(false);
        const list = await readNativeContacts();
        if (active) setDeviceContacts(list);
      } catch {
        if (active) setNeedsPermission(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [open, nativeAndroid]);

  const handleRequestPermission = async () => {
    setLoading(true);
    try {
      const granted = await requestContactsPermission();
      if (!granted) {
        setNeedsPermission(true);
        return;
      }
      setNeedsPermission(false);
      const list = await readNativeContacts();
      setDeviceContacts(list);
    } catch {
      setNeedsPermission(true);
    } finally {
      setLoading(false);
    }
  };

  const mergedContacts = useMemo<UnifiedContact[]>(() => {
    const byKey = new Map<string, UnifiedContact>();
    const onlineSet = new Set(onlineUsers.map((u) => normalizeHandleKey(u.phone)));

    for (const c of deviceContacts) {
      const key = normalizeHandleKey(c.phone);
      if (!key) continue;
      byKey.set(key, {
        id: `dev-${c.id}`,
        key,
        name: c.name || c.phone,
        phone: c.phone,
        source: 'device',
        isOnline: onlineSet.has(key),
      });
    }

    for (const u of onlineUsers) {
      const key = normalizeHandleKey(u.phone);
      if (!key) continue;
      const existing = byKey.get(key);
      if (existing) {
        existing.isOnline = true;
      } else {
        byKey.set(key, {
          id: `online-${u.phoneDigits}`,
          key,
          name: u.displayName || u.phone,
          phone: u.phone,
          source: 'online',
          isOnline: true,
        });
      }
    }

    for (const t of threads) {
      if (t.category === 'spam' || !isValidPhoneNumber(t.senderHandle)) continue;
      const key = normalizeHandleKey(t.senderHandle);
      if (!key || byKey.has(key)) continue;
      byKey.set(key, {
        id: `thread-${t.id}`,
        key,
        name: t.senderName || t.senderHandle,
        phone: t.senderHandle,
        source: 'recent',
        isOnline: onlineSet.has(key),
      });
    }

    return Array.from(byKey.values());
  }, [deviceContacts, onlineUsers, threads]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    if (!q) return mergedContacts;
    return mergedContacts.filter((c) => {
      if (c.name.toLowerCase().includes(q)) return true;
      if (c.phone.toLowerCase().includes(q)) return true;
      if (qDigits && c.phone.replace(/\D/g, '').includes(qDigits)) return true;
      return false;
    });
  }, [mergedContacts, search]);

  const favoriteSet = useMemo(() => new Set(favoriteKeys), [favoriteKeys]);
  const blockedDigitsSet = useMemo(
    () => new Set(blockedNumbers.map((b) => b.phoneDigits)),
    [blockedNumbers]
  );

  const favorites = useMemo(
    () => filtered.filter((c) => favoriteSet.has(c.key)).sort((a, b) => a.name.localeCompare(b.name)),
    [filtered, favoriteSet]
  );

  const grouped = useMemo(
    () => groupContactsByInitial(filtered.filter((c) => !favoriteSet.has(c.key))),
    [filtered, favoriteSet]
  );

  if (!open) return null;

  const renderContactRow = (contact: UnifiedContact) => {
    const isFav = favoriteSet.has(contact.key);
    const digits = contact.phone.replace(/\D/g, '');
    const isBlocked = Boolean(digits && blockedDigitsSet.has(digits));

    return (
      <div
        key={contact.id}
        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={contact.name} category="friends" size="sm" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate flex items-center gap-1.5">
              <span className="truncate">{contact.name}</span>
              {contact.isOnline && (
                <span className="text-[11px] font-medium text-teal-700 shrink-0">Online</span>
              )}
              {isBlocked && (
                <span className="text-[11px] font-medium text-rose-700 shrink-0">Blocked</span>
              )}
            </div>
            <div className="text-xs font-mono text-slate-500 truncate">{contact.phone}</div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onToggleFavorite(contact.key, contact.name)}
            aria-label={isFav ? `Remove ${contact.name} from favorites` : `Add ${contact.name} to favorites`}
            title={isFav ? 'Remove favorite' : 'Favorite'}
            className={`h-8 w-8 flex items-center justify-center rounded-lg cursor-pointer ${
              isFav ? 'text-amber-500 bg-amber-50' : 'text-slate-400 hover:bg-slate-100 hover:text-amber-500'
            }`}
          >
            <Star className={`h-4 w-4 ${isFav ? 'fill-amber-500' : ''}`} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              onStartMessage({
                phone: contact.phone,
                name: contact.name,
                channel: contact.isOnline ? 'chat' : 'sms',
              });
              onClose();
            }}
            aria-label={`Message ${contact.name}`}
            title="Message"
            className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-teal-50 hover:text-teal-800 cursor-pointer"
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              onStartCall({ phone: contact.phone, name: contact.name, mode: 'audio' });
              onClose();
            }}
            aria-label={`Audio call ${contact.name}`}
            title="Audio call"
            className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-teal-50 hover:text-teal-800 cursor-pointer"
          >
            <Phone className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              onStartCall({ phone: contact.phone, name: contact.name, mode: 'video' });
              onClose();
            }}
            aria-label={`Video call ${contact.name}`}
            title="Video call"
            className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-teal-50 hover:text-teal-800 cursor-pointer"
          >
            <Video className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() =>
              isBlocked
                ? onUnblockNumber(digits)
                : onBlockNumber(contact.phone, contact.name, 'blocked')
            }
            aria-label={isBlocked ? `Unblock ${contact.name}` : `Block ${contact.name}`}
            title={isBlocked ? 'Unblock' : 'Block'}
            className={`h-8 w-8 flex items-center justify-center rounded-lg cursor-pointer ${
              isBlocked
                ? 'text-rose-700 bg-rose-50'
                : 'text-slate-400 hover:bg-rose-50 hover:text-rose-700'
            }`}
          >
            <Ban className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contacts-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <h2 id="contacts-modal-title" className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Users className="h-4 w-4 text-teal-700" aria-hidden="true" />
            Contacts
            {mergedContacts.length > 0 && (
              <span className="font-mono text-xs font-medium text-slate-500">
                ({mergedContacts.length})
              </span>
            )}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close contacts"
            className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-slate-100 space-y-2.5 shrink-0">
          <div className="relative">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search contacts by name or number"
              aria-label="Search contacts directory"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-1 focus:ring-teal-700"
            />
          </div>
          {nativeAndroid && needsPermission && (
            <div className="rounded-lg bg-teal-50 border border-teal-200 px-3 py-2 flex items-center justify-between gap-2 text-xs text-teal-900">
              <span>Allow contacts access to view your full phonebook.</span>
              <button
                type="button"
                onClick={() => void handleRequestPermission()}
                className="font-semibold text-teal-800 underline underline-offset-2 shrink-0 cursor-pointer"
              >
                Allow
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto slim-scroll">
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading contacts…</div>
          ) : favorites.length === 0 && grouped.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No contacts found yet. Add contacts on your device or start a new conversation.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {favorites.length > 0 && (
                <div>
                  <div className="px-4 py-1.5 bg-amber-50/70 border-b border-amber-100 text-[11px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5 sticky top-0 z-10">
                    <Star className="h-3 w-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                    Favorites ({favorites.length})
                  </div>
                  <div className="divide-y divide-slate-100">
                    {favorites.map(renderContactRow)}
                  </div>
                </div>
              )}

              {grouped.map((group) => (
                <div key={group.letter}>
                  <div className="px-4 py-1 bg-slate-50 border-y border-slate-100 text-[11px] font-bold text-slate-500 sticky top-0 z-10">
                    {group.letter}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {group.items.map(renderContactRow)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
