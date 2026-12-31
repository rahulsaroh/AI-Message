import { useEffect, useMemo, useState } from 'react';
import { MessageSquare, Phone, Search, Users, Video, X } from 'lucide-react';
import { isValidPhoneNumber, normalizePhoneNumber } from '../utils/phoneHelpers';
import { normalizeHandleKey } from '../native/smsMapper';
import {
  getSmsPermissionStatus,
  isNativeAndroid,
  readNativeContacts,
  requestContactsPermission,
} from '../native/smsBridge';
import type { DeviceContact } from '../native/smsBridge';
import type { CallMode, MessageChannel, MessageThread, OnlineUser } from '../types';

interface NewMessageModalProps {
  open: boolean;
  threads: MessageThread[];
  onlineUsers: OnlineUser[];
  onClose: () => void;
  onStartMessage: (payload: {
    phone: string;
    name?: string;
    channel: MessageChannel;
    initialText?: string;
  }) => void;
  onStartCall: (payload: { phone: string; name?: string; mode: CallMode }) => void;
}

interface ContactListItem {
  id: string;
  name: string;
  phone: string;
  source: 'device' | 'online' | 'recent';
  isOnline?: boolean;
}

export function NewMessageModal({
  open,
  threads,
  onlineUsers,
  onClose,
  onStartMessage,
  onStartCall,
}: NewMessageModalProps) {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [contactSearch, setContactSearch] = useState('');
  const [channel, setChannel] = useState<MessageChannel>('sms');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [deviceContacts, setDeviceContacts] = useState<DeviceContact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [needsContactsPermission, setNeedsContactsPermission] = useState(false);

  const nativeAndroid = isNativeAndroid();

  useEffect(() => {
    if (!open || !nativeAndroid) return;
    let active = true;
    const load = async () => {
      setContactsLoading(true);
      try {
        const status = await getSmsPermissionStatus();
        if (!active) return;
        if (status?.contacts !== 'granted') {
          setNeedsContactsPermission(true);
          setDeviceContacts([]);
          return;
        }
        setNeedsContactsPermission(false);
        const list = await readNativeContacts();
        if (active) setDeviceContacts(list);
      } catch {
        if (active) setNeedsContactsPermission(true);
      } finally {
        if (active) setContactsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [open, nativeAndroid]);

  const handleRequestContacts = async () => {
    setContactsLoading(true);
    try {
      const granted = await requestContactsPermission();
      if (!granted) {
        setNeedsContactsPermission(true);
        return;
      }
      setNeedsContactsPermission(false);
      const list = await readNativeContacts();
      setDeviceContacts(list);
    } catch {
      setNeedsContactsPermission(true);
    } finally {
      setContactsLoading(false);
    }
  };

  const mergedContacts = useMemo<ContactListItem[]>(() => {
    const byKey = new Map<string, ContactListItem>();
    const onlineSet = new Set(onlineUsers.map((u) => normalizeHandleKey(u.phone)));

    for (const c of deviceContacts) {
      const key = normalizeHandleKey(c.phone);
      if (!key) continue;
      byKey.set(key, {
        id: `dev-${c.id}`,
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
        name: t.senderName || t.senderHandle,
        phone: t.senderHandle,
        source: 'recent',
        isOnline: onlineSet.has(key),
      });
    }

    return Array.from(byKey.values()).sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [deviceContacts, onlineUsers, threads]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    const list = q
      ? mergedContacts.filter((c) => {
          if (c.name.toLowerCase().includes(q)) return true;
          if (c.phone.toLowerCase().includes(q)) return true;
          if (qDigits && c.phone.replace(/\D/g, '').includes(qDigits)) return true;
          return false;
        })
      : mergedContacts;
    return list.slice(0, 60);
  }, [mergedContacts, contactSearch]);

  if (!open) return null;

  const validate = () => {
    const normalized = normalizePhoneNumber(phone);
    if (!isValidPhoneNumber(normalized)) {
      setError('Enter a valid phone number (7–15 digits, e.g. +1 415 555 0102).');
      return null;
    }
    setError('');
    return normalized;
  };

  const resetAndClose = () => {
    setPhone('');
    setName('');
    setContactSearch('');
    setText('');
    setError('');
    onClose();
  };

  const handleSelectContact = (contact: ContactListItem) => {
    setPhone(contact.phone);
    setName(contact.name);
    setChannel(contact.isOnline ? 'chat' : 'sms');
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = validate();
    if (!normalized) return;
    onStartMessage({
      phone: normalized,
      name: name.trim() || undefined,
      channel,
      initialText: text.trim() || undefined,
    });
    resetAndClose();
  };

  const handleCall = (mode: CallMode) => {
    const normalized = validate();
    if (!normalized) return;
    onStartCall({
      phone: normalized,
      name: name.trim() || undefined,
      mode,
    });
    resetAndClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-message-title"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h2 id="new-message-title" className="text-base font-bold text-slate-900">
            New message or call
          </h2>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close new message dialog"
            className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto slim-scroll">
          {/* Device & Saved Contacts Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Users className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                {nativeAndroid && deviceContacts.length > 0 ? 'Device contacts' : 'Contacts'}
                {mergedContacts.length > 0 && (
                  <span className="font-mono text-[11px] font-normal text-slate-400">
                    ({mergedContacts.length})
                  </span>
                )}
              </span>
              {nativeAndroid && needsContactsPermission && (
                <button
                  type="button"
                  onClick={() => void handleRequestContacts()}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-900 underline underline-offset-2 cursor-pointer"
                >
                  Allow contacts
                </button>
              )}
            </div>

            <div className="relative">
              <Search
                className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder="Search contacts by name or number"
                aria-label="Search contacts"
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-1 focus:ring-teal-700"
              />
            </div>

            <div className="max-h-44 overflow-y-auto slim-scroll rounded-lg border border-slate-200 divide-y divide-slate-100 bg-white">
              {contactsLoading ? (
                <div className="px-3 py-4 text-center text-xs text-slate-500">
                  Loading contacts…
                </div>
              ) : filteredContacts.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-500">
                  {needsContactsPermission && nativeAndroid
                    ? 'Allow contacts access to pick from your phonebook.'
                    : 'No matching contacts. Enter a phone number below.'}
                </div>
              ) : (
                filteredContacts.map((contact) => {
                  const selected =
                    Boolean(phone) &&
                    normalizeHandleKey(phone) === normalizeHandleKey(contact.phone);
                  return (
                    <button
                      key={contact.id}
                      type="button"
                      onClick={() => handleSelectContact(contact)}
                      className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        selected ? 'bg-teal-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate flex items-center gap-1.5">
                          <span className="truncate">{contact.name}</span>
                          {contact.isOnline && (
                            <span className="text-[10px] font-medium text-teal-700 shrink-0">
                              Online
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          {contact.phone}
                        </div>
                      </div>
                      <span className="text-[10px] font-medium text-slate-400 shrink-0 capitalize">
                        {contact.source === 'device' ? 'Device' : contact.source === 'online' ? 'Postline' : 'Recent'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="new-msg-phone" className="block text-xs font-semibold text-slate-700">
              Phone number
            </label>
            <input
              id="new-msg-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setError('');
              }}
              placeholder="+1 415 555 0102"
              className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-slate-300 text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="new-msg-name" className="block text-xs font-semibold text-slate-700">
              Name (optional)
            </label>
            <input
              id="new-msg-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alex"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-700">Channel</span>
            <div className="inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200">
              {(['sms', 'chat'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  aria-pressed={channel === ch}
                  className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    channel === ch ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {ch === 'sms' ? 'SMS' : 'Chat'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="new-msg-text" className="block text-xs font-semibold text-slate-700">
              First message (optional)
            </label>
            <textarea
              id="new-msg-text"
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type a message..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700 resize-none"
            />
          </div>

          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}

          <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleCall('audio')}
                aria-label="Start audio call"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              >
                <Phone className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                Audio
              </button>
              <button
                type="button"
                onClick={() => handleCall('video')}
                aria-label="Start video call"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              >
                <Video className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                Video
              </button>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              Open chat
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
