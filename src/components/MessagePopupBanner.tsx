import { useEffect, useState } from 'react';
import { Check, CheckCheck, Copy, X } from 'lucide-react';
import type { MessageCategory, MessageChannel } from '../types';
import { Avatar } from './Avatar';

export interface MessagePopupData {
  id: string;
  senderName: string;
  senderHandle: string;
  channel: MessageChannel;
  category: MessageCategory;
  avatarUrl?: string;
  preview: string;
  hiddenPreview?: boolean;
  otpCode?: string;
  timestamp: number;
}

interface MessagePopupBannerProps {
  popup: MessagePopupData | null;
  onOpen: (popup: MessagePopupData) => void;
  onDismiss: () => void;
  onMarkRead?: (popup: MessagePopupData) => void;
  onCopyOtp?: (otpCode: string) => void;
}

export function MessagePopupBanner({
  popup,
  onOpen,
  onDismiss,
  onMarkRead,
  onCopyOtp,
}: MessagePopupBannerProps) {
  const [hovered, setHovered] = useState(false);
  const [copiedOtp, setCopiedOtp] = useState(false);

  useEffect(() => {
    setCopiedOtp(false);
  }, [popup?.id]);

  useEffect(() => {
    if (!popup || hovered) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, popup.otpCode ? 7600 : 5200);
    return () => window.clearTimeout(timer);
  }, [popup, hovered, onDismiss]);

  if (!popup) return null;

  const handleCopyOtp = () => {
    if (!popup.otpCode) return;
    if (onCopyOtp) {
      onCopyOtp(popup.otpCode);
    } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(popup.otpCode);
    }
    setCopiedOtp(true);
    window.setTimeout(() => setCopiedOtp(false), 1800);
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="fixed top-16 inset-x-3 md:inset-x-auto md:right-5 md:w-[376px] z-[80] message-popup-enter"
    >
      <div className="p-3 rounded-2xl bg-white/95 backdrop-blur-md border border-teal-200/90 shadow-2xl shadow-slate-900/18">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => onOpen(popup)}
            className="flex items-start gap-3 flex-1 min-w-0 text-left cursor-pointer"
          >
            <Avatar
              name={popup.senderName}
              category={popup.category}
              src={popup.avatarUrl}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 truncate">
                  {popup.senderName}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-teal-700 shrink-0">
                  {popup.channel === 'chat' ? 'Chat' : 'SMS'} · Now
                </span>
              </div>
              <p className="text-xs text-slate-600 line-clamp-2 mt-0.5 leading-snug">
                {popup.hiddenPreview ? 'New private message — tap to unlock' : popup.preview}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="h-6 w-6 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0 -mr-0.5 -mt-0.5"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {!popup.hiddenPreview && (popup.otpCode || onMarkRead) && (
          <div className="flex items-center gap-2 mt-2.5 pl-12">
            {popup.otpCode && (
              <button
                type="button"
                onClick={handleCopyOtp}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold transition-colors cursor-pointer tabular-nums"
              >
                {copiedOtp ? (
                  <>
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Copied {popup.otpCode}
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Copy {popup.otpCode}
                  </>
                )}
              </button>
            )}
            {onMarkRead && (
              <button
                type="button"
                onClick={() => onMarkRead(popup)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors cursor-pointer"
              >
                <CheckCheck className="h-3 w-3" aria-hidden="true" />
                Mark read
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
