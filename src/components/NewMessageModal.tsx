import { useState } from 'react';
import { MessageSquare, Phone, Video, X } from 'lucide-react';
import { isValidPhoneNumber, normalizePhoneNumber } from '../utils/phoneHelpers';
import type { CallMode, MessageChannel } from '../types';

interface NewMessageModalProps {
  open: boolean;
  onClose: () => void;
  onStartMessage: (payload: {
    phone: string;
    name?: string;
    channel: MessageChannel;
    initialText?: string;
  }) => void;
  onStartCall: (payload: { phone: string; name?: string; mode: CallMode }) => void;
}

export function NewMessageModal({
  open,
  onClose,
  onStartMessage,
  onStartCall,
}: NewMessageModalProps) {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [channel, setChannel] = useState<MessageChannel>('sms');
  const [text, setText] = useState('');
  const [error, setError] = useState('');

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
    setText('');
    setError('');
    onClose();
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
        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="new-msg-phone" className="block text-xs font-semibold text-slate-700">
              Phone number
            </label>
            <input
              id="new-msg-phone"
              type="tel"
              inputMode="tel"
              autoFocus
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setError('');
              }}
              placeholder="+1 415 555 0102"
              className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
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
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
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

          <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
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
