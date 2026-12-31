import { useState } from 'react';
import { ArrowRight, Ban, BellRing, MessageSquare, Phone, ShieldAlert, ShieldCheck, Trash2, Video } from 'lucide-react';
import { Avatar } from './Avatar';
import { extractRoomIdFromInput, formatCallDuration, generateRandomRoomId } from '../utils/callHelpers';
import { evaluateCallerRisk } from '../utils/callerId';
import {
  getNotificationPermissionState,
  requestNotificationPermission,
  showBackgroundNotification,
} from '../utils/notifications';
import {
  buildCallRoomFromPhone,
  formatPhoneDisplay,
  isValidPhoneNumber,
  normalizePhoneNumber,
} from '../utils/phoneHelpers';
import { formatRelativeTime } from '../utils/threadHelpers';
import type {
  BlockedNumberEntry,
  CallLogEntry,
  CallMode,
  CallSessionTarget,
  MessageThread,
  OnlineUser,
  UserProfile,
} from '../types';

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
  const [phoneInput, setPhoneInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [phoneError, setPhoneError] = useState('');

  const [joinInput, setJoinInput] = useState('');
  const [joinMode, setJoinMode] = useState<CallMode>('video');
  const [joinError, setJoinError] = useState('');

  const [blockInput, setBlockInput] = useState('');
  const [blockLabel, setBlockLabel] = useState('');
  const [notifState, setNotifState] = useState(() => getNotificationPermissionState());
  const [notifNote, setNotifNote] = useState<string | null>(null);

  const dialRisk = phoneInput.trim().length >= 7
    ? evaluateCallerRisk(phoneInput, blockedNumbers, threads, onlineUsers)
    : null;

  const resolvePhoneTarget = () => {
    const normalized = normalizePhoneNumber(phoneInput);
    if (!isValidPhoneNumber(normalized)) {
      setPhoneError('Enter a valid phone number (7–15 digits, e.g. +1 415 555 0102).');
      return null;
    }
    setPhoneError('');
    return {
      phone: normalized,
      label: nameInput.trim() || formatPhoneDisplay(normalized),
    };
  };

  const handleDialCall = (mode: CallMode) => {
    const target = resolvePhoneTarget();
    if (!target) return;
    onStartCall({
      roomId: buildCallRoomFromPhone(target.phone),
      peerName: target.label,
      peerPhone: target.phone,
      mode,
    });
  };

  const handleMessageNumber = () => {
    const target = resolvePhoneTarget();
    if (!target) return;
    setPhoneInput('');
    setNameInput('');
    onStartMessageByPhone(target.phone, nameInput.trim() || undefined);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const roomId = extractRoomIdFromInput(joinInput);
    if (!roomId) {
      setJoinError('Paste a Postline call link or enter a room code (3+ characters).');
      return;
    }
    setJoinError('');
    setJoinInput('');
    onStartCall({
      roomId,
      peerName: `Room ${roomId}`,
      mode: joinMode,
    });
  };

  const handleStartNew = (mode: CallMode) => {
    const roomId = generateRandomRoomId();
    onStartCall({
      roomId,
      peerName: mode === 'video' ? 'New Video Call' : 'New Audio Call',
      mode,
    });
  };

  return (
    <div className="flex-1 overflow-y-auto slim-scroll bg-[#f6f7f9] pb-20 md:pb-12">
      <div className="max-w-4xl mx-auto px-4 lg:px-8 py-8 lg:py-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">
              Calls & Direct Dial
            </h1>
            <p className="text-sm sm:text-base text-slate-600 mt-2 leading-relaxed">
              Call or message any phone number directly, or start an internet WebRTC audio/video room with a shareable link or QR code.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleStartNew('audio')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Phone className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              New audio room
            </button>
            <button
              type="button"
              onClick={() => handleStartNew('video')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Video className="h-3.5 w-3.5" aria-hidden="true" />
              New video room
            </button>
          </div>
        </div>

        {/* Phone Sign-in Banner or Live Online Directory */}
        {!profile ? (
          <section className="bg-white border border-teal-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900">
                Ring people directly without sending a link
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Sign in with your phone number so other open Postline devices can call you with live Accept / Decline ringing.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAccount}
              className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign in with phone
            </button>
          </section>
        ) : (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">Online on Postline right now</h2>
                <p className="text-xs text-slate-500 truncate">
                  Signed in as {profile.displayName} · <span className="font-mono">{profile.phone}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAccount}
                className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Edit
              </button>
            </div>

            {onlineUsers.length === 0 ? (
              <div className="px-4 sm:px-6 py-5 text-xs text-slate-500">
                No other signed-in devices are open right now. Open Postline in another browser tab or phone and sign in with a different phone number to test live ringing.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {onlineUsers.map((user) => (
                  <div
                    key={user.phoneDigits}
                    className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={user.displayName} category="friends" size="sm" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {user.displayName}
                        </div>
                        <div className="text-xs font-mono text-slate-500 truncate">
                          {user.phone}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onStartCall({
                            roomId: buildCallRoomFromPhone(user.phone),
                            peerName: user.displayName,
                            peerPhone: user.phone,
                            mode: 'audio',
                          })
                        }
                        aria-label={`Ring ${user.displayName} audio`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
                      >
                        <Phone className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                        Audio
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onStartCall({
                            roomId: buildCallRoomFromPhone(user.phone),
                            peerName: user.displayName,
                            peerPhone: user.phone,
                            mode: 'video',
                          })
                        }
                        aria-label={`Ring ${user.displayName} video`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Video className="h-3.5 w-3.5" aria-hidden="true" />
                        Video
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Call or Message by Phone Number */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Call or message by phone number</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter a number to open a dedicated call room or start a direct SMS/chat conversation in your Inbox.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="tel"
              inputMode="tel"
              value={phoneInput}
              onChange={(e) => {
                setPhoneInput(e.target.value);
                setPhoneError('');
              }}
              placeholder="Phone number (e.g. +1 415 555 0102)"
              aria-label="Phone number"
              className="sm:col-span-2 px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
            />
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Name (optional)"
              aria-label="Contact name (optional)"
              className="px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleDialCall('audio')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-900 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Phone className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              Audio call
            </button>
            <button
              type="button"
              onClick={() => handleDialCall('video')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Video className="h-3.5 w-3.5" aria-hidden="true" />
              Video call
            </button>
            <button
              type="button"
              onClick={handleMessageNumber}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              Message
            </button>
          </div>

          {phoneError && <p className="text-xs font-medium text-rose-700">{phoneError}</p>}
          {dialRisk && (
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium ${
                dialRisk.level === 'spam'
                  ? 'bg-rose-50 text-rose-800 border border-rose-200'
                  : dialRisk.level === 'safe'
                  ? 'bg-teal-50 text-teal-800 border border-teal-200'
                  : 'bg-slate-50 text-slate-700 border border-slate-200'
              }`}
            >
              {dialRisk.level === 'spam' ? (
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                Caller ID: <strong>{dialRisk.label}</strong> — {dialRisk.reason}
              </span>
            </div>
          )}
        </section>

        {/* Live Spam Caller ID & Auto-Block + Background Notifications */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Spam Caller ID &amp; Auto-Block</h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Automatically decline incoming calls from blocked numbers or numbers flagged in your Spam SMS inbox.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoBlockSpammers}
                aria-label="Auto-block top spammers"
                onClick={onToggleAutoBlock}
                className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                  autoBlockSpammers ? 'bg-teal-700' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    autoBlockSpammers ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!isValidPhoneNumber(normalizePhoneNumber(blockInput))) return;
                onBlockNumber(blockInput, blockLabel.trim() || undefined, 'spam');
                setBlockInput('');
                setBlockLabel('');
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                type="tel"
                value={blockInput}
                onChange={(e) => setBlockInput(e.target.value)}
                placeholder="Block number..."
                aria-label="Phone number to block"
                className="flex-1 min-w-[140px] px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
              <input
                type="text"
                value={blockLabel}
                onChange={(e) => setBlockLabel(e.target.value)}
                placeholder="Label (optional)"
                aria-label="Spam label"
                className="w-32 px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
              <button
                type="submit"
                disabled={!isValidPhoneNumber(normalizePhoneNumber(blockInput))}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
              >
                <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                Block
              </button>
            </form>

            {blockedNumbers.length > 0 && (
              <div className="divide-y divide-slate-100 border-t border-slate-100 pt-1 max-h-32 overflow-y-auto slim-scroll">
                {blockedNumbers.map((entry) => (
                  <div key={entry.phoneDigits} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-medium text-slate-800">{entry.phone}</span>
                      {entry.label && <span className="text-slate-500"> · {entry.label}</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => onUnblockNumber(entry.phoneDigits)}
                      aria-label={`Unblock ${entry.phone}`}
                      className="text-slate-400 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">Background Call &amp; Message Alerts</h2>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                    notifState === 'granted'
                      ? 'bg-teal-50 text-teal-800'
                      : notifState === 'denied'
                      ? 'bg-rose-50 text-rose-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {notifState === 'granted'
                    ? 'Enabled'
                    : notifState === 'denied'
                    ? 'Blocked'
                    : notifState === 'unsupported'
                    ? 'Unsupported'
                    : 'Not enabled'}
                </span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Alerts you about incoming calls and live chats when the Postline tab is minimized or in the background.
              </p>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Closed-app OS wake ringing still requires FCM + Android ConnectionService or APNs + iOS CallKit credentials.
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void requestNotificationPermission().then((next) => {
                      setNotifState(next);
                      setNotifNote(
                        next === 'granted'
                          ? 'Background alerts enabled!'
                          : next === 'denied'
                          ? 'Notifications blocked in browser settings.'
                          : 'Permission dismissed.'
                      );
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                  {notifState === 'granted' ? 'Alerts active' : 'Enable alerts'}
                </button>
                {notifState === 'granted' && (
                  <button
                    type="button"
                    onClick={() => {
                      const ok = showBackgroundNotification(
                        'Postline',
                        'Test background notification for calls and chats.',
                        'postline-test'
                      );
                      setNotifNote(ok ? 'Test notification sent.' : 'Could not show notification.');
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium cursor-pointer"
                  >
                    Send test
                  </button>
                )}
              </div>
              {notifNote && <p className="text-xs text-teal-800">{notifNote}</p>}
            </div>
          </div>
        </section>

        {/* How to connect guide */}
        <section className="bg-teal-50/70 border border-teal-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-teal-950">How to connect an audio or video call</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-teal-900 leading-relaxed">
            <div className="space-y-1">
              <div className="font-semibold text-teal-950">1. Start the call</div>
              <p>Enter a phone number above, tap Audio/Video inside any chat, or open a new room.</p>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-teal-950">2. Share the link or QR</div>
              <p>Tap <strong>Invite link</strong> in the call screen to copy the link or let the other person scan the QR code.</p>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-teal-950">3. Both join live</div>
              <p>Once they open the link in Chrome, Safari, Edge, or Postline Android and allow mic/camera, WebRTC connects you directly.</p>
            </div>
          </div>
          <p className="text-[11px] text-teal-800 pt-1 border-t border-teal-200/80">
            Note: Automatic background ringing to a phone number (without sending a link) requires a registered user directory and push notification calling (Android ConnectionService / iOS CallKit — listed in Phase 05 of the Roadmap).
          </p>
        </section>

        {/* Join existing call room */}
        <form onSubmit={handleJoinSubmit} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Join with a call link or room code</h2>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={joinInput}
              onChange={(e) => {
                setJoinInput(e.target.value);
                setJoinError('');
              }}
              placeholder="Paste invite link or room code (e.g. postline-mom)"
              aria-label="Call link or room code"
              className="flex-1 min-w-0 px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
            />
            <div className="flex sm:inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200/80 shrink-0">
              <button
                type="button"
                onClick={() => setJoinMode('audio')}
                aria-pressed={joinMode === 'audio'}
                className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  joinMode === 'audio' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Audio
              </button>
              <button
                type="button"
                onClick={() => setJoinMode('video')}
                aria-pressed={joinMode === 'video'}
                className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  joinMode === 'video' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Video
              </button>
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Join
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {joinError && <p className="text-xs font-medium text-rose-700">{joinError}</p>}
        </form>

        {/* Call History */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent calls</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">{history.length} total</span>
          </div>

          {history.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-800">No calls logged yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Start a call by phone number above or from any conversation in your Inbox.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {history.map((entry) => (
                <div key={entry.id} className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-2 sm:gap-4 hover:bg-slate-50/70">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={entry.peerName} category="friends" src={entry.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">{entry.peerName}</div>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                        <span className="whitespace-nowrap">{entry.mode === 'video' ? 'Video' : 'Audio'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap">
                          {entry.status === 'connected'
                            ? `${formatCallDuration(entry.durationSec)}`
                            : 'Unanswered'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums whitespace-nowrap">{formatRelativeTime(entry.timestamp)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onStartCall({
                          roomId: entry.roomId,
                          peerName: entry.peerName,
                          threadId: entry.threadId,
                          avatarUrl: entry.avatarUrl,
                          mode: 'audio',
                        })
                      }
                      aria-label={`Audio call ${entry.peerName}`}
                      className="h-9 w-9 flex items-center justify-center rounded-lg text-slate-600 hover:bg-teal-50 hover:text-teal-800 transition-colors cursor-pointer"
                    >
                      <Phone className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onStartCall({
                          roomId: entry.roomId,
                          peerName: entry.peerName,
                          threadId: entry.threadId,
                          avatarUrl: entry.avatarUrl,
                          mode: 'video',
                        })
                      }
                      aria-label={`Video call ${entry.peerName}`}
                      className="h-9 w-9 flex items-center justify-center rounded-lg text-slate-600 hover:bg-teal-50 hover:text-teal-800 transition-colors cursor-pointer"
                    >
                      <Video className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
