import { useMemo, useState } from 'react';
import { Forward, Search, Send, X } from 'lucide-react';
import { Avatar } from './Avatar';
import { formatAttachmentSummary } from '../utils/samsungFeatures';
import { isValidPhoneNumber, normalizePhoneNumber } from '../utils/phoneHelpers';
import type { ChatMessage, MessageThread } from '../types';

interface ForwardMessageModalProps {
  open: boolean;
  message: ChatMessage | null;
  sourceSenderName?: string;
  threads: MessageThread[];
  onClose: () => void;
  onForwardToThread: (targetThreadId: string, message: ChatMessage) => void;
  onForwardToPhone: (phone: string, message: ChatMessage) => void;
}

export function ForwardMessageModal({
  open,
  message,
  sourceSenderName,
  threads,
  onClose,
  onForwardToThread,
  onForwardToPhone,
}: ForwardMessageModalProps) {
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  const filteredThreads = useMemo(() => {
    const q = query.trim().toLowerCase();
    const active = threads.filter((t) => t.category !== 'spam');
    if (!q) return active.slice(0, 30);
    return active
      .filter(
        (t) =>
          t.senderName.toLowerCase().includes(q) ||
          t.senderHandle.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [threads, query]);

  if (!open || !message) return null;

  const previewText =
    message.text.trim() || formatAttachmentSummary(message.attachment) || 'Empty message';
  const normalizedQueryPhone = normalizePhoneNumber(query);
  const canSendToTypedPhone = isValidPhoneNumber(normalizedQueryPhone);

  const resetAndClose = () => {
    setQuery('');
    setError('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forward-message-title"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-md max-h-[85vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h2 id="forward-message-title" className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Forward className="h-4 w-4 text-teal-700" aria-hidden="true" />
            Forward message
          </h2>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close forward dialog"
            className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 space-y-3 border-b border-slate-100 shrink-0">
          <div className="rounded-lg bg-slate-50 border-l-2 border-teal-700 px-3 py-2 text-xs text-slate-700">
            {sourceSenderName && (
              <div className="font-semibold text-teal-800 mb-0.5">From {sourceSenderName}</div>
            )}
            <div className="line-clamp-3 whitespace-pre-wrap break-words">{previewText}</div>
          </div>

          <div className="relative">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setError('');
              }}
              placeholder="Search conversations or type a phone number"
              aria-label="Search forward recipient"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-1 focus:ring-teal-700"
            />
          </div>

          {canSendToTypedPhone && (
            <button
              type="button"
              onClick={() => {
                onForwardToPhone(normalizedQueryPhone, message);
                resetAndClose();
              }}
              className="w-full px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Forward to {normalizedQueryPhone}
            </button>
          )}
          {error && <p className="text-xs text-rose-700 font-medium">{error}</p>}
        </div>

        <div className="flex-1 overflow-y-auto slim-scroll divide-y divide-slate-100">
          {filteredThreads.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No matching conversations. Enter a full phone number above to forward.
            </div>
          ) : (
            filteredThreads.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onForwardToThread(t.id, message);
                  resetAndClose();
                }}
                className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-teal-50/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={t.senderName} category={t.category} src={t.avatarUrl} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{t.senderName}</div>
                    <div className="text-xs font-mono text-slate-500 truncate">{t.senderHandle}</div>
                  </div>
                </div>
                <span className="text-xs font-semibold text-teal-700 shrink-0">Send</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
