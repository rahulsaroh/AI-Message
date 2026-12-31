import { useEffect } from 'react';
import { Ban, Phone, PhoneOff, ShieldAlert, ShieldCheck, Video } from 'lucide-react';
import { Avatar } from './Avatar';
import { startRingtone, stopRingtone } from '../utils/ringtone';
import type { CallerRiskResult } from '../utils/callerId';
import type { IncomingCallInvite } from '../types';

interface IncomingCallModalProps {
  invite: IncomingCallInvite;
  callerRisk: CallerRiskResult;
  onAccept: () => void;
  onDecline: () => void;
  onBlockAndDecline: () => void;
}

export function IncomingCallModal({
  invite,
  callerRisk,
  onAccept,
  onDecline,
  onBlockAndDecline,
}: IncomingCallModalProps) {
  useEffect(() => {
    startRingtone('incoming');
    return () => {
      stopRingtone();
    };
  }, [invite.callId]);

  const handleAccept = () => {
    stopRingtone();
    onAccept();
  };

  const handleDecline = () => {
    stopRingtone();
    onDecline();
  };

  const handleBlock = () => {
    stopRingtone();
    onBlockAndDecline();
  };

  const safeFromPhone = typeof invite.fromPhone === 'string' ? invite.fromPhone.trim() : '';
  const safeFromName =
    (typeof invite.fromName === 'string' ? invite.fromName.trim() : '') ||
    safeFromPhone ||
    'Unknown Caller';

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-label={`Incoming ${invite.mode === 'video' ? 'video' : 'audio'} call from ${safeFromName}`}
    >
      <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 text-white shadow-2xl p-8 flex flex-col items-center text-center space-y-5">
        <div className="text-xs font-medium tracking-wide uppercase text-teal-400">
          Incoming {invite.mode === 'video' ? 'video' : 'audio'} call
        </div>

        <Avatar name={safeFromName} category={callerRisk.level === 'spam' ? 'spam' : 'friends'} size="lg" />

        <div className="space-y-1.5">
          <h2 className="text-2xl font-bold text-white">{safeFromName}</h2>
          {safeFromPhone && (
            <p className="text-sm font-mono text-slate-300">{safeFromPhone}</p>
          )}
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
              callerRisk.level === 'spam'
                ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                : callerRisk.level === 'safe'
                ? 'bg-teal-500/20 text-teal-200 border border-teal-500/40'
                : 'bg-slate-800 text-slate-300 border border-slate-600'
            }`}
          >
            {callerRisk.level === 'spam' ? (
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            ) : callerRisk.level === 'safe' ? (
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ) : null}
            <span>{callerRisk.label}</span>
          </div>
          {callerRisk.level === 'spam' && (
            <p className="text-xs text-rose-300/90 max-w-xs">{callerRisk.reason}</p>
          )}
        </div>

        <div className="w-full flex items-center justify-center gap-6 pt-2">
          <button
            type="button"
            onClick={handleDecline}
            aria-label="Decline call"
            className="flex flex-col items-center gap-2 group cursor-pointer"
          >
            <span className="h-14 w-14 rounded-full bg-rose-600 group-hover:bg-rose-700 text-white flex items-center justify-center transition-colors shadow-lg">
              <PhoneOff className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="text-xs font-medium text-slate-300">Decline</span>
          </button>

          <button
            type="button"
            onClick={handleAccept}
            aria-label="Accept call"
            className="flex flex-col items-center gap-2 group cursor-pointer"
          >
            <span className="h-14 w-14 rounded-full bg-teal-600 group-hover:bg-teal-500 text-white flex items-center justify-center transition-colors shadow-lg">
              {invite.mode === 'video' ? (
                <Video className="h-6 w-6" aria-hidden="true" />
              ) : (
                <Phone className="h-6 w-6" aria-hidden="true" />
              )}
            </span>
            <span className="text-xs font-medium text-slate-100">Accept</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleBlock}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-rose-300 cursor-pointer pt-1"
        >
          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
          Block &amp; report spam
        </button>
      </div>
    </div>
  );
}
