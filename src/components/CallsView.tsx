import { useEffect, useState } from 'react';
import {
  CallLogEntry,
  NativeCallLogEntry,
  CallMode,
  UserProfile,
  MessageThread,
  BlockedNumberEntry,
} from '../types';
import { Phone, ArrowRight, ArrowLeft, ArrowDown, Minus, X, Loader2, Filter, Shield, ArrowUpRight, PhoneMissed, PhoneIncoming, PhoneOutgoing, MoreVertical, Mic, Volume2, Video, User, UserCheck, Wifi } from 'lucide-react';
import { useCallPresence } from '../hooks/useCallPresence';
import { useCallRecorder } from '../hooks/useCallRecorder';
import { useVoiceNoteRecorder } from '../hooks/useVoiceNoteRecorder';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useWebRTCCall } from '../hooks/useWebRTCCall';
import { formatCallDuration } from '../utils/callHelpers';
import { readNativeCallLog, requestCallLogPermissions, getCallLogPermissionStatus, isNativeAndroid } from '../native/callsBridge';

interface CallsViewProps {
  history: CallLogEntry[];
  profile: UserProfile | null;
  onlineUsers: Record<string, boolean>;
  threads: MessageThread[];
  blockedNumbers: BlockedNumberEntry[];
  autoBlockSpammers: boolean;
  onToggleAutoBlock: () => void;
  onBlockNumber: (number: string) => void;
  onUnblockNumber: (number: string) => void;
  onOpenAccount: () => void;
  onStartCall: (target: { roomId: string; peerName: string; mode: CallMode; threadId?: string; avatarUrl?: string }) => void;
  onStartMessageByPhone: (phone: string, name?: string) => void;
}

function formatTimestamp(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  
  if (days === 0) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } else if (days === 1) {
    return 'Yesterday ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } else if (days < 7) {
    return date.toLocaleDateString([], { weekday: 'short' }) + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } else {
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

function CallTypeIcon({ type, className = 'h-5 w-5' }: { type: NativeCallLogEntry['type']; className?: string }) {
  switch (type) {
    case 'incoming':
      return <PhoneIncoming className={`${className} text-green-600`} aria-hidden="true" />;
    case 'outgoing':
      return <PhoneOutgoing className={`${className} text-blue-600`} aria-hidden="true" />;
    case 'missed':
      return <PhoneMissed className={`${className} text-red-600`} aria-hidden="true" />;
    case 'rejected':
      return <X className={`${className} text-orange-600`} aria-hidden="true" />;
    case 'blocked':
      return <Shield className={`${className} text-slate-500`} aria-hidden="true" />;
    case 'voicemail':
      return <ArrowDown className={`${className} text-purple-600`} aria-hidden="true" />;
    default:
      return <Phone className={`${className} text-slate-400`} aria-hidden="true" />;
  }
}

function NativeCallItem({
  call,
  onPress,
  onCallBack,
}: {
  call: NativeCallLogEntry;
  onPress?: () => void;
  onCallBack?: () => void;
}) {
  const durationStr = formatCallDuration(call.duration);
  const timeStr = formatTimestamp(call.timestamp);
  const isMissed = call.type === 'missed' || call.type === 'rejected';

  return (
    <div
      className={`flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors hover:bg-slate-50 border-b border-slate-100 last:border-0 ${call.isNew ? 'bg-blue-50' : ''}`}
      onClick={onPress}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPress?.(); } }}
    >
      <div className="flex-shrink-0 w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center">
        <CallTypeIcon type={call.type} className="h-6 w-6" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <p className="font-medium text-slate-900 truncate">
            {call.contactName || call.number}
          </p>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${isMissed ? 'bg-red-100 text-red-700' : call.type === 'incoming' ? 'bg-green-100 text-green-700' : call.type === 'outgoing' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700'}`}>
            {call.type.charAt(0).toUpperCase() + call.type.slice(1)}
          </span>
        </div>
        <div className="flex items-center gap-2 mt-1 text-sm text-slate-500">
          <span className="truncate">{call.number}</span>
          {call.duration > 0 && <span>• {durationStr}</span>}
          <span>{timeStr}</span>
        </div>
      </div>
      <button
        onClick={(e) => { e.stopPropagation(); onCallBack?.(); }}
        className="flex-shrink-0 p-2 rounded-full bg-teal-100 text-teal-700 hover:bg-teal-200 transition-colors"
        aria-label={`Call back ${call.contactName || call.number}`}
      >
        <Phone className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  );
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
  const { presence, startCall, callUser } = useCallPresence({ profile });
  const { isRecording, startRecording, stopRecording, recordingUrl, audioLevel } = useCallRecorder();
  const { isRecording: isVoiceRecording, startRecording: startVoiceRecording, stopRecording: stopVoiceRecording, audioLevel: voiceLevel } = useVoiceNoteRecorder();
  const { isOnline, checkOnlineStatus } = useOnlineStatus();
  const {
    state: callState,
    localStream,
    remoteStream,
    incomingCall,
    outgoingCall,
    answerCall,
    hangupCall,
    rejectCall,
    toggleMute,
    toggleVideo,
    toggleSpeaker,
    error: callError,
  } = useWebRTCCall();

  const [activeTab, setActiveTab] = useState<'webrtc' | 'native'>('native');
  const [nativeCalls, setNativeCalls] = useState<NativeCallLogEntry[]>([]);
  const [nativeLoading, setNativeLoading] = useState(false);
  const [nativePermission, setNativePermission] = useState<{ callLog: string; contacts: string } | null>(null);
  const [showPermissionPrompt, setShowPermissionPrompt] = useState(false);

  const loadNativeCalls = async () => {
    if (!isNativeAndroid()) return;
    setNativeLoading(true);
    try {
      const calls = await readNativeCallLog(200);
      setNativeCalls(calls);
    } catch (e) {
      console.error('Failed to load native call log:', e);
    } finally {
      setNativeLoading(false);
    }
  };

  const checkPermissions = async () => {
    if (!isNativeAndroid()) return;
    const status = await getCallLogPermissionStatus();
    if (status) setNativePermission(status);
  };

  useEffect(() => {
    checkPermissions();
    loadNativeCalls();
  }, []);

  const handleRequestPermissions = async () => {
    const status = await requestCallLogPermissions();
    if (status) {
      setNativePermission(status);
      if (status.callLog === 'granted') {
        setShowPermissionPrompt(false);
        loadNativeCalls();
      }
    }
  };

  const filteredCalls = nativeCalls;

  if (callState === 'connected' || callState === 'connecting' || incomingCall || outgoingCall) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/95 flex flex-col items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Active call">
        <div className="w-full max-w-md flex flex-col items-center gap-6">
          {remoteStream && (
            <video ref={remoteStream} className="w-full aspect-video rounded-2xl bg-slate-800" autoPlay playsInline muted={false} />
          )}
          {localStream && (
            <video ref={localStream} className="absolute bottom-24 right-4 w-32 h-24 rounded-lg border-2 border-slate-700 bg-slate-800" autoPlay playsInline muted />
          )}
          <div className="w-full max-w-md flex flex-col items-center gap-4 text-center">
            <p className="text-2xl font-semibold text-white">{outgoingCall?.name || incomingCall?.name || 'Call'}</p>
            <p className="text-slate-400">
              {callState === 'connecting' && 'Connecting…'}
              {incomingCall && 'Incoming call…'}
              {callState === 'connected' && 'Connected'}
            </p>
          </div>
          <div className="flex items-center gap-4 w-full max-w-md">
            <button onClick={toggleMute} className="flex-1 flex flex-col items-center gap-2 p-4 rounded-xl bg-slate-800 text-white" aria-label="Toggle mute">
              <Mic className="h-6 w-6" aria-hidden="true" />
              <span className="text-sm">Mute</span>
            </button>
            <button onClick={hangupCall} className="flex-1 flex flex-col items-center gap-2 p-4 rounded-xl bg-red-600 text-white" aria-label="End call">
              <Phone className="h-6 w-6" aria-hidden="true" />
              <span className="text-sm">End</span>
            </button>
            <button onClick={toggleSpeaker} className="flex-1 flex flex-col items-center gap-2 p-4 rounded-xl bg-slate-800 text-white" aria-label="Toggle speaker">
              <Volume2 className="h-6 w-6" aria-hidden="true" />
              <span className="text-sm">Speaker</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white">
      <div className="border-b border-slate-200 px-4 py-3 sticky top-0 bg-white z-10">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 border-b-2 border-transparent pb-2">
            <button
              onClick={() => setActiveTab('native')}
              className={`flex items-center gap-2 px-3 py-2 text-sm font-medium transition-colors rounded-lg ${activeTab === 'native' ? 'text-teal-700 border-b-2 border-teal-700' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <Phone className="h-5 w-5" aria-hidden="true" />
              <span>Phone</span>
              {nativeCalls.filter(c => c.isNew).length > 0 && (
                <span className="bg-red-500 text-white text-xs font-bold px-1.5 py-0.5 rounded-full">
                  {nativeCalls.filter(c => c.isNew).length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('webrtc')}
              className={`flex items-center gap-2 px-3 py-2 text-sm font-medium transition-colors rounded-lg ${activeTab === 'webrtc' ? 'text-teal-700 border-b-2 border-teal-700' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <Wifi className="h-5 w-5" aria-hidden="true" />
              <span>Postline Calls</span>
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        {activeTab === 'native' ? (
          <div className="p-4 space-y-4">
            {!isNativeAndroid() ? (
              <div className="text-center py-12 text-slate-500">
                <Phone className="h-12 w-12 mx-auto mb-4 text-slate-300" aria-hidden="true" />
                <p className="text-lg font-medium text-slate-700">Native call logs only available on Android</p>
                <p className="text-sm mt-1">This feature requires the Android app</p>
              </div>
            ) : nativePermission?.callLog !== 'granted' ? (
              <div className="text-center py-12">
                <Shield className="h-12 w-12 mx-auto mb-4 text-teal-500" aria-hidden="true" />
                <h3 className="text-lg font-semibold text-slate-900 mb-2">Access Call History</h3>
                <p className="text-slate-500 mb-6 max-w-xs mx-auto">
                  Allow Postline to read your call log to show incoming, outgoing, and missed calls with contact names.
                </p>
                <button
                  onClick={handleRequestPermissions}
                  disabled={nativeLoading}
                  className="px-6 py-3 bg-teal-700 text-white font-semibold rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-60"
                >
                  {nativeLoading ? 'Loading…' : 'Grant Permission'}
                </button>
              </div>
            ) : nativeLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-teal-600" aria-hidden="true" />
              </div>
            ) : filteredCalls.length === 0 ? (
              <div className="text-center py-12 text-slate-500">
                <Phone className="h-12 w-12 mx-auto mb-4 text-slate-300" aria-hidden="true" />
                <p className="text-lg font-medium text-slate-700">No call history found</p>
                <p className="text-sm mt-1">Your call log appears to be empty</p>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                {filteredCalls.map((call) => (
                  <NativeCallItem
                    key={call.id}
                    call={call}
                    onPress={() => {}}
                    onCallBack={() => {
                      if (call.number && call.number !== 'Unknown') {
                        onStartMessageByPhone(call.number, call.contactName);
                      }
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 space-y-6">
            <div className="text-center py-8">
              <Wifi className="h-16 w-16 mx-auto mb-4 text-teal-500" aria-hidden="true" />
              <h3 className="text-xl font-semibold text-slate-900 mb-2">Postline Calls</h3>
              <p className="text-slate-500 max-w-md mx-auto">
                Make free voice and video calls over the internet with other Postline users.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <button
                onClick={() => startCall('voice')}
                disabled={callState !== 'idle' || !profile}
                className="p-6 rounded-xl bg-teal-50 border border-teal-100 hover:bg-teal-100 transition-colors disabled:opacity-50 flex flex-col items-center gap-3"
              >
                <Phone className="h-10 w-10 text-teal-700" aria-hidden="true" />
                <span className="font-medium text-teal-900">Voice Call</span>
                <span className="text-xs text-teal-600">Audio only</span>
              </button>
              <button
                onClick={() => startCall('video')}
                disabled={callState !== 'idle' || !profile}
                className="p-6 rounded-xl bg-teal-50 border border-teal-100 hover:bg-teal-100 transition-colors disabled:opacity-50 flex flex-col items-center gap-3"
              >
                <Video className="h-10 w-10 text-teal-700" aria-hidden="true" />
                <span className="font-medium text-teal-900">Video Call</span>
                <span className="text-xs text-teal-600">With camera</span>
              </button>
            </div>

            {presence.onlineContacts.length > 0 && (
              <div>
                <h4 className="font-semibold text-slate-900 mb-3 flex items-center gap-2">
                  <UserCheck className="h-5 w-5 text-green-500" aria-hidden="true" />
                  Online Contacts ({presence.onlineContacts.length})
                </h4>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {presence.onlineContacts.slice(0, 6).map((contact) => (
                    <button
                      key={contact.id}
                      onClick={() => callUser(contact.id, 'voice')}
                      disabled={callState !== 'idle'}
                      className="p-4 rounded-xl bg-white border border-slate-200 hover:border-teal-300 hover:bg-teal-50 transition-colors disabled:opacity-50 text-left"
                    >
                      <div className="flex items-center gap-3">
                        <div className="relative w-10 h-10">
                          {contact.avatarUrl ? (
                            <img src={contact.avatarUrl} alt="" className="w-10 h-10 rounded-full object-cover" />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-teal-100 flex items-center justify-center">
                              <User className="h-5 w-5 text-teal-600" aria-hidden="true" />
                            </div>
                          )}
                          <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-white rounded-full" aria-label="Online" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-slate-900 truncate">{contact.name}</p>
                          <p className="text-xs text-slate-500">Tap to call</p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-slate-200">
              <h4 className="font-semibold text-slate-900 mb-3">Recent Postline Calls</h4>
              {(history || []).length === 0 ? (
                <p className="text-slate-500 text-sm">No recent internet calls yet</p>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  {(history || []).slice(0, 20).map((call) => (
                    <div
                      key={call.id}
                      className="flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors hover:bg-slate-50 border-b border-slate-100 last:border-0"
                    >
                      <div className="flex-shrink-0 w-12 h-12 rounded-full bg-teal-100 flex items-center justify-center">
                        <Phone className="h-6 w-6 text-teal-700" aria-hidden="true" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-slate-900 truncate">{call.peerName}</p>
                        <div className="flex items-center gap-2 mt-1 text-sm text-slate-500">
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${call.status === 'connected' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-700'}`}>
                            {call.mode.charAt(0).toUpperCase() + call.mode.slice(1)}
                          </span>
                          <span>• {formatCallDuration(call.durationSec)}</span>
                          <span>{formatTimestamp(call.timestamp)}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}