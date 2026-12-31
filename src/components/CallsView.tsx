import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Loader2,
  MessageSquare,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  User,
  Video,
  Voicemail,
  Wifi,
  X,
} from 'lucide-react';
import type {
  BlockedNumberEntry,
  CallLogEntry,
  CallLogPermissionStatus,
  CallMode,
  CallSessionTarget,
  MessageThread,
  NativeCallLogEntry,
  OnlineUser,
  UserProfile,
} from '../types';
import { formatCallDuration } from '../utils/callHelpers';
import { evaluateCallerRisk } from '../utils/callerId';
import {
  buildCallRoomFromPhone,
  extractPhoneDigits,
  isValidPhoneNumber,
  normalizePhoneNumber,
} from '../utils/phoneHelpers';
import {
  getCallLogPermissionStatus,
  isCallLogPluginAvailable,
  isNativeAndroid,
  readNativeCallLog,
  requestCallLogPermissions,
} from '../native/callsBridge';

interface CallsViewProps {
  history: CallLogEntry[];
  profile: UserProfile | null;
  onlineUsers: OnlineUser[];
  threads: MessageThread[];
  blockedNumbers: BlockedNumberEntry[];
  autoBlockSpammers: boolean;
  onToggleAutoBlock: () => void;
  onBlockNumber: (phone: string, label?: string, reason?: 'spam' | 'blocked') => void;
  onUnblockNumber: (phoneDigits: string) => void;
  onOpenAccount: () => void;
  onStartCall: (target: CallSessionTarget) => void;
  onStartMessageByPhone: (phone: string, name?: string) => void;
}

function formatTimestamp(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === 1) {
    return `Yesterday ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
  if (diffDays < 7 && diffDays >= 0) {
    return `${date.toLocaleDateString([], { weekday: 'short' })} ${date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function NativeCallIcon({ type }: { type: NativeCallLogEntry['type'] }) {
  switch (type) {
    case 'incoming':
      return <PhoneIncoming className="h-4.5 w-4.5 text-emerald-700" aria-hidden="true" />;
    case 'outgoing':
      return <PhoneOutgoing className="h-4.5 w-4.5 text-teal-700" aria-hidden="true" />;
    case 'missed':
      return <PhoneMissed className="h-4.5 w-4.5 text-rose-600" aria-hidden="true" />;
    case 'rejected':
      return <X className="h-4.5 w-4.5 text-amber-700" aria-hidden="true" />;
    case 'blocked':
      return <Ban className="h-4.5 w-4.5 text-slate-500" aria-hidden="true" />;
    case 'voicemail':
      return <Voicemail className="h-4.5 w-4.5 text-indigo-600" aria-hidden="true" />;
    default:
      return <Phone className="h-4.5 w-4.5 text-slate-400" aria-hidden="true" />;
  }
}

export function CallsView({
  history,
  profile,
  onlineUsers,
  threads,
  blockedNumbers,
  autoBlockSpammers,
  onToggleAutoBlock,
  onBlockNumber,
  onUnblockNumber,
  onOpenAccount,
  onStartCall,
  onStartMessageByPhone,
}: CallsViewProps) {
  const nativeAndroid = isNativeAndroid();
  const callLogSupported = isCallLogPluginAvailable();
  const safeHistory = Array.isArray(history) ? history : [];
  const safeOnlineUsers = Array.isArray(onlineUsers) ? onlineUsers : [];
  const safeThreads = Array.isArray(threads) ? threads : [];
  const safeBlocked = Array.isArray(blockedNumbers) ? blockedNumbers : [];

  const [activeTab, setActiveTab] = useState<'postline' | 'phone'>(
    callLogSupported ? 'phone' : 'postline'
  );

  // Dial pad / quick call state
  const [dialPhone, setDialPhone] = useState('');
  const [dialError, setDialError] = useState<string | null>(null);
  const [blockInput, setBlockInput] = useState('');

  // Native Android call log state
  const [nativeCalls, setNativeCalls] = useState<NativeCallLogEntry[]>([]);
  const [nativeLoading, setNativeLoading] = useState(false);
  const [nativeError, setNativeError] = useState<string | null>(null);
  const [nativePermission, setNativePermission] = useState<CallLogPermissionStatus | null>(null);

  const loadNativeCalls = useCallback(async () => {
    if (!nativeAndroid) return;
    setNativeLoading(true);
    setNativeError(null);
    try {
      const calls = await readNativeCallLog(200);
      setNativeCalls(calls);
    } catch (err) {
      setNativeError(err instanceof Error ? err.message : 'Unable to read phone call history.');
    } finally {
      setNativeLoading(false);
    }
  }, [nativeAndroid]);

  useEffect(() => {
    if (!nativeAndroid) return;
    let active = true;
    void (async () => {
      try {
        const status = await getCallLogPermissionStatus();
        if (!active || !status) return;
        setNativePermission(status);
        if (status.callLog === 'granted') {
          await loadNativeCalls();
        }
      } catch (err) {
        if (active) {
          setNativeError(err instanceof Error ? err.message : 'Unable to check call log access.');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [nativeAndroid, loadNativeCalls]);

  const handleRequestCallLogPermission = async () => {
    setNativeError(null);
    try {
      const status = await requestCallLogPermissions();
      if (!status) return;
      setNativePermission(status);
      if (status.callLog === 'granted') {
        await loadNativeCalls();
      } else {
        setNativeError(
          'Call log access was denied. Enable Call logs permission in Android App Settings.'
        );
      }
    } catch (err) {
      setNativeError(err instanceof Error ? err.message : 'Permission request failed.');
    }
  };

  const myDigits = profile ? extractPhoneDigits(profile.phone) : '';
  const otherOnlineUsers = useMemo(
    () => safeOnlineUsers.filter((u) => u && (!myDigits || u.phoneDigits !== myDigits)),
    [safeOnlineUsers, myDigits]
  );

  const dialRisk = useMemo(() => {
    if (!dialPhone.trim() || !isValidPhoneNumber(dialPhone)) return null;
    return evaluateCallerRisk(dialPhone, safeBlocked, safeThreads, safeOnlineUsers);
  }, [dialPhone, safeBlocked, safeThreads, safeOnlineUsers]);

  const blockedDigitSet = useMemo(
    () => new Set(safeBlocked.map((b) => b?.phoneDigits).filter(Boolean)),
    [safeBlocked]
  );

  const startCallByPhone = (rawPhone: string, name: string | undefined, mode: CallMode) => {
    const normalized = normalizePhoneNumber(rawPhone);
    if (!isValidPhoneNumber(normalized)) {
      setDialError('Enter a valid phone number (7–15 digits).');
      return;
    }
    setDialError(null);
    onStartCall({
      roomId: buildCallRoomFromPhone(normalized),
      peerName: name?.trim() || normalized,
      peerPhone: normalized,
      mode,
    });
  };

  const handleQuickBlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizePhoneNumber(blockInput);
    if (!isValidPhoneNumber(normalized)) return;
    onBlockNumber(normalized, undefined, 'blocked');
    setBlockInput('');
  };

  const newMissedCount = useMemo(
    () => nativeCalls.filter((c) => c.isNew && c.type === 'missed').length,
    [nativeCalls]
  );

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-3xl mx-auto px-4 lg:px-6 py-5 pb-24 md:pb-8 space-y-5">
        {/* Header & segmented tab bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">Calls</h1>
            <p className="text-sm text-slate-600">
              Voice and video calls, spam screening, and phone call history.
            </p>
          </div>
          <div
            role="tablist"
            aria-label="Calls view"
            className="inline-flex rounded-lg border border-slate-200 bg-white p-1 self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'postline'}
              onClick={() => setActiveTab('postline')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                activeTab === 'postline'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
              Postline Calls
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'phone'}
              onClick={() => setActiveTab('phone')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                activeTab === 'phone'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Phone
              {newMissedCount > 0 && (
                <span className="ml-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white">
                  {newMissedCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {activeTab === 'postline' ? (
          <>
            {/* Account row */}
            <section className="bg-white border border-slate-200 rounded-xl px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-full bg-teal-50 border border-teal-100 flex items-center justify-center shrink-0">
                  <User className="h-4.5 w-4.5 text-teal-700" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  {profile ? (
                    <>
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        Signed in as {profile.displayName}
                      </p>
                      <p className="text-xs text-slate-500 truncate">{profile.phone}</p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-semibold text-slate-900">Sign in to receive calls</p>
                      <p className="text-xs text-slate-500">
                        Add your phone number to appear online for Postline voice and video calls.
                      </p>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAccount}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors shrink-0 cursor-pointer"
              >
                {profile ? 'Edit' : 'Sign in'}
              </button>
            </section>

            {/* Dial by phone number */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">Call or message a number</h2>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="tel"
                  value={dialPhone}
                  onChange={(e) => {
                    setDialPhone(e.target.value);
                    if (dialError) setDialError(null);
                  }}
                  placeholder="+1 555 010 2020"
                  aria-label="Phone number"
                  className="flex-1 h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => startCallByPhone(dialPhone, undefined, 'audio')}
                    className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 transition-colors cursor-pointer"
                  >
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    Audio
                  </button>
                  <button
                    type="button"
                    onClick={() => startCallByPhone(dialPhone, undefined, 'video')}
                    className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <Video className="h-3.5 w-3.5" aria-hidden="true" />
                    Video
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const normalized = normalizePhoneNumber(dialPhone);
                      if (!isValidPhoneNumber(normalized)) {
                        setDialError('Enter a valid phone number (7–15 digits).');
                        return;
                      }
                      setDialError(null);
                      onStartMessageByPhone(normalized);
                    }}
                    aria-label="Message number"
                    className="inline-flex items-center justify-center h-10 w-10 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <MessageSquare className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {dialError && <p className="text-xs font-medium text-rose-600">{dialError}</p>}

              {dialRisk && (
                <div
                  className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs border ${
                    dialRisk.level === 'spam'
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : dialRisk.level === 'safe'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  {dialRisk.level === 'spam' ? (
                    <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : dialRisk.level === 'safe' ? (
                    <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <Shield className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div>
                    <span className="font-semibold">{dialRisk.label}:</span> {dialRisk.reason}
                  </div>
                </div>
              )}
            </section>

            {/* Online Postline users */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Online on Postline ({otherOnlineUsers.length})
                </h2>
              </div>
              {otherOnlineUsers.length === 0 ? (
                <p className="px-4 py-6 text-sm text-slate-500 text-center">
                  No other Postline users are online right now. You can still dial any number above.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {otherOnlineUsers.map((user) => (
                    <div
                      key={user.phoneDigits}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative h-9 w-9 rounded-full bg-teal-50 flex items-center justify-center shrink-0">
                          <User className="h-4 w-4 text-teal-700" aria-hidden="true" />
                          <span
                            className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 border-2 border-white"
                            aria-label="Online"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {user.displayName}
                          </p>
                          <p className="text-xs text-slate-500 truncate">{user.phone}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startCallByPhone(user.phone, user.displayName, 'audio')}
                          aria-label={`Audio call ${user.displayName}`}
                          className="p-2 rounded-lg text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                        >
                          <Phone className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startCallByPhone(user.phone, user.displayName, 'video')}
                          aria-label={`Video call ${user.displayName}`}
                          className="p-2 rounded-lg text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                        >
                          <Video className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartMessageByPhone(user.phone, user.displayName)}
                          aria-label={`Message ${user.displayName}`}
                          className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <MessageSquare className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recent Postline Calls */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900">Recent Postline calls</h2>
              </div>
              {safeHistory.length === 0 ? (
                <p className="px-4 py-6 text-sm text-slate-500 text-center">
                  No internet calls yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {safeHistory.slice(0, 30).map((entry) => {
                    const safePeerName =
                      (typeof entry.peerName === 'string' ? entry.peerName.trim() : '') ||
                      (typeof entry.roomId === 'string' ? entry.roomId.trim() : '') ||
                      'Unknown Caller';
                    return (
                      <div key={entry.id} className="px-4 py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-9 w-9 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                            {entry.mode === 'video' ? (
                              <Video className="h-4 w-4 text-teal-700" aria-hidden="true" />
                            ) : (
                              <Phone className="h-4 w-4 text-teal-700" aria-hidden="true" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {safePeerName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {entry.status === 'connected'
                                ? formatCallDuration(entry.durationSec)
                                : 'Unanswered'}{' '}
                              · {formatTimestamp(entry.timestamp)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onStartCall({
                              roomId: entry.roomId,
                              peerName: safePeerName,
                              threadId: entry.threadId,
                              avatarUrl: entry.avatarUrl,
                              mode: entry.mode,
                            })
                          }
                          aria-label={`Call back ${safePeerName}`}
                          className="p-2 rounded-lg text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer shrink-0"
                        >
                          {entry.mode === 'video' ? (
                            <Video className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Phone className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Spam protection & blocked numbers */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Spam caller protection</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Automatically silence incoming calls from flagged spam numbers.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoBlockSpammers}
                  onClick={onToggleAutoBlock}
                  className={`relative inline-flex items-center h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                    autoBlockSpammers ? 'bg-teal-700' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      autoBlockSpammers ? 'translate-x-5.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              <form onSubmit={handleQuickBlockSubmit} className="flex gap-2">
                <input
                  type="tel"
                  value={blockInput}
                  onChange={(e) => setBlockInput(e.target.value)}
                  placeholder="Block a phone number"
                  aria-label="Block a phone number"
                  className="flex-1 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
                <button
                  type="submit"
                  disabled={!isValidPhoneNumber(blockInput)}
                  className="px-3.5 h-9 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Block
                </button>
              </form>

              {safeBlocked.length > 0 && (
                <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg overflow-hidden">
                  {safeBlocked.map((entry) => (
                    <div
                      key={entry.phoneDigits}
                      className="px-3 py-2 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">
                          {entry.label || entry.phone}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {entry.phone} · {entry.reason === 'spam' ? 'Spam' : 'Blocked'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUnblockNumber(entry.phoneDigits)}
                        className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer shrink-0"
                      >
                        Unblock
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : (
          /* Native Android phone call history tab */
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900">Phone call history</h2>
              {nativeAndroid && nativePermission?.callLog === 'granted' && (
                <button
                  type="button"
                  onClick={() => void loadNativeCalls()}
                  disabled={nativeLoading}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${nativeLoading ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  Refresh
                </button>
              )}
            </div>

            {!nativeAndroid ? (
              <div className="px-6 py-12 text-center">
                <Phone className="h-10 w-10 mx-auto mb-3 text-slate-300" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-800">
                  Available in the Android app
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Phone call logs require Android system permission. Use the Postline Calls tab here
                  for voice and video calls on web and desktop.
                </p>
              </div>
            ) : !callLogSupported ? (
              <div className="px-6 py-12 text-center space-y-2">
                <Phone className="h-10 w-10 mx-auto text-slate-300" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-800">
                  Update the Android app for call history
                </p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Rebuild and reinstall the latest APK to enable reading your Android call log.
                  You can still use the Postline Calls tab right now.
                </p>
              </div>
            ) : nativePermission?.callLog !== 'granted' ? (
              <div className="px-6 py-12 text-center space-y-3">
                <Shield className="h-10 w-10 mx-auto text-teal-700" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Allow call history access</p>
                  <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                    Postline reads your Android call log locally to show incoming, outgoing, and
                    missed calls with contact names.
                  </p>
                </div>
                {nativeError && <p className="text-xs font-medium text-rose-600">{nativeError}</p>}
                <button
                  type="button"
                  onClick={() => void handleRequestCallLogPermission()}
                  disabled={nativeLoading}
                  className="px-5 py-2.5 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  Grant Permission
                </button>
              </div>
            ) : nativeLoading && nativeCalls.length === 0 ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-teal-700" aria-hidden="true" />
              </div>
            ) : nativeError ? (
              <div className="px-6 py-10 text-center space-y-2">
                <p className="text-sm font-medium text-rose-700">{nativeError}</p>
                <button
                  type="button"
                  onClick={() => void loadNativeCalls()}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                >
                  Try again
                </button>
              </div>
            ) : nativeCalls.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <Phone className="h-10 w-10 mx-auto mb-3 text-slate-300" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-700">No phone calls found</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {nativeCalls.map((call) => {
                  const safeNumber = String(call.number || 'Unknown');
                  const hasNumber = Boolean(safeNumber && safeNumber !== 'Unknown');
                  const risk = hasNumber
                    ? evaluateCallerRisk(safeNumber, safeBlocked, safeThreads, safeOnlineUsers)
                    : null;
                  const digits = extractPhoneDigits(safeNumber);
                  const isBlocked = digits ? blockedDigitSet.has(digits) : false;

                  return (
                    <div
                      key={call.id}
                      className={`px-4 py-3 flex items-center gap-3 ${
                        call.isNew && call.type === 'missed' ? 'bg-rose-50/40' : ''
                      }`}
                    >
                      <div className="h-9 w-9 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                        <NativeCallIcon type={call.type} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {call.contactName || call.number}
                          </p>
                          {risk?.level === 'spam' && (
                            <span className="text-[11px] font-semibold text-rose-700 shrink-0">
                              Spam
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          <span className="capitalize">{call.type}</span>
                          {call.contactName ? ` · ${call.number}` : ''}
                          {call.duration > 0 ? ` · ${formatCallDuration(call.duration)}` : ''} ·{' '}
                          {formatTimestamp(call.timestamp)}
                        </p>
                      </div>
                      {hasNumber && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startCallByPhone(call.number, call.contactName, 'audio')}
                            aria-label={`Call ${call.contactName || call.number}`}
                            className="p-2 rounded-lg text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                          >
                            <Phone className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartMessageByPhone(call.number, call.contactName)}
                            aria-label={`Message ${call.contactName || call.number}`}
                            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                          >
                            <MessageSquare className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              isBlocked
                                ? onUnblockNumber(digits)
                                : onBlockNumber(call.number, call.contactName, 'blocked')
                            }
                            aria-label={
                              isBlocked
                                ? `Unblock ${call.contactName || call.number}`
                                : `Block ${call.contactName || call.number}`
                            }
                            className={`p-2 rounded-lg transition-colors cursor-pointer ${
                              isBlocked
                                ? 'text-rose-700 bg-rose-50 hover:bg-rose-100'
                                : 'text-slate-500 hover:bg-slate-100'
                            }`}
                          >
                            <Ban className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}