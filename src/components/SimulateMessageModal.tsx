import { useMemo, useState } from 'react';
import { X, Send, ArrowRight } from 'lucide-react';
import { CATEGORY_LABELS, classifyMessage, getCategoryLabel } from '../utils/classifier';
import { SIMULATOR_PRESETS } from '../data/seedData';
import type { ClassificationRule, CustomGroup, MessageCategory, MessageChannel } from '../types';

interface SimulateMessageModalProps {
  open: boolean;
  onClose: () => void;
  rules: ClassificationRule[];
  customGroups?: CustomGroup[];
  onDeliver: (payload: {
    senderName: string;
    senderHandle: string;
    channel: MessageChannel;
    text: string;
    category: MessageCategory;
  }) => void;
}

export function SimulateMessageModal({ open, onClose, rules, customGroups = [], onDeliver }: SimulateMessageModalProps) {
  const [senderName, setSenderName] = useState(SIMULATOR_PRESETS[0].senderName);
  const [senderHandle, setSenderHandle] = useState(SIMULATOR_PRESETS[0].senderHandle);
  const [channel, setChannel] = useState<MessageChannel>(SIMULATOR_PRESETS[0].channel);
  const [text, setText] = useState(SIMULATOR_PRESETS[0].text);
  const [error, setError] = useState('');

  const preview = useMemo(
    () =>
      classifyMessage({
        senderName: senderName.trim() || 'Unknown Sender',
        senderHandle: senderHandle.trim() || '00000',
        text: text.trim(),
        customRules: rules,
      }),
    [senderName, senderHandle, text, rules]
  );

  if (!open) return null;

  const applyPreset = (presetId: string) => {
    const preset = SIMULATOR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSenderName(preset.senderName);
    setSenderHandle(preset.senderHandle);
    setChannel(preset.channel);
    setText(preset.text);
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!senderName.trim()) {
      setError('Enter a sender name or phone number.');
      return;
    }
    if (!text.trim()) {
      setError('Enter a message to classify and deliver.');
      return;
    }
    onDeliver({
      senderName: senderName.trim(),
      senderHandle: senderHandle.trim() || senderName.trim(),
      channel,
      text: text.trim(),
      category: preview.category,
    });
    setError('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sim-modal-title"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="sim-modal-title" className="text-lg font-semibold text-slate-900">
              Simulate incoming message
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Test how Postline auto-groups SMS and chat texts before delivering to your inbox
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close simulate dialog"
            className="h-9 w-9 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <span className="block text-xs font-medium text-slate-600 mb-2">Quick examples</span>
            <div className="flex flex-wrap gap-2">
              {SIMULATOR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sim-sender" className="block text-xs font-medium text-slate-700 mb-1.5">
                Sender name
              </label>
              <input
                id="sim-sender"
                type="text"
                value={senderName}
                onChange={(e) => {
                  setSenderName(e.target.value);
                  setError('');
                }}
                placeholder="e.g. Stripe Verify or Mom"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
              />
            </div>

            <div>
              <label htmlFor="sim-handle" className="block text-xs font-medium text-slate-700 mb-1.5">
                Phone or handle
              </label>
              <input
                id="sim-handle"
                type="text"
                value={senderHandle}
                onChange={(e) => setSenderHandle(e.target.value)}
                placeholder="e.g. 28104 or @name"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">Channel</span>
            <div className="inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200/80">
              <button
                type="button"
                onClick={() => setChannel('sms')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  channel === 'sms' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Carrier SMS
              </button>
              <button
                type="button"
                onClick={() => setChannel('chat')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  channel === 'chat' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Encrypted Chat
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="sim-body" className="block text-xs font-medium text-slate-700 mb-1.5">
              Message body
            </label>
            <textarea
              id="sim-body"
              rows={3}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError('');
              }}
              placeholder="Paste any OTP, bank alert, promo, spam, or chat message..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700 resize-none"
            />
          </div>

          {/* Live classification preview */}
          <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>Detected group</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
                <span className="font-semibold text-teal-800">{getCategoryLabel(preview.category, customGroups)}</span>
                {preview.meta.otpCode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      Code {preview.meta.otpCode}
                    </span>
                  </>
                )}
                {preview.meta.amount && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      {preview.meta.amount}
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-1">{preview.meta.reason}</p>
            </div>
            <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
              {preview.meta.confidence === 'high' ? 'High confidence' : 'Standard match'}
            </span>
          </div>

          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 transition-colors cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Deliver to {getCategoryLabel(preview.category, customGroups)}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
