import { Info, Lock, Smartphone, X } from 'lucide-react';
import { getCategoryLabel } from '../utils/classifier';
import { formatAttachmentSummary, formatFileSize } from '../utils/samsungFeatures';
import type { ChatMessage, CustomGroup, MessageThread, SimSubscription } from '../types';

interface MessageInfoModalProps {
  open: boolean;
  message: ChatMessage | null;
  thread: MessageThread | null;
  activeSims: SimSubscription[];
  customGroups?: CustomGroup[];
  onClose: () => void;
}

export function MessageInfoModal({
  open,
  message,
  thread,
  activeSims,
  customGroups = [],
  onClose,
}: MessageInfoModalProps) {
  if (!open || !message || !thread) return null;

  const matchedSim =
    typeof message.simSubscriptionId === 'number'
      ? activeSims.find((s) => s.subscriptionId === message.simSubscriptionId)
      : undefined;

  const simLabel = matchedSim
    ? `SIM ${matchedSim.slotIndex + 1} · ${matchedSim.carrierName || matchedSim.displayName}`
    : typeof message.simSlot === 'number'
    ? `SIM ${message.simSlot + 1}${message.simCarrier ? ` · ${message.simCarrier}` : ''}`
    : typeof message.simSubscriptionId === 'number'
    ? `SIM ID ${message.simSubscriptionId}`
    : undefined;

  const exactDate = new Date(message.timestamp).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Conversation', value: thread.senderName },
    { label: 'Address', value: thread.senderHandle, mono: true },
    { label: 'Direction', value: message.direction === 'outgoing' ? 'Sent by you' : 'Received' },
    {
      label: 'Channel',
      value: message.channel === 'chat' ? 'Internet chat (Postline)' : 'Carrier SMS',
    },
    { label: 'Timestamp', value: exactDate, mono: true },
    {
      label: 'Group',
      value: getCategoryLabel(thread.category, customGroups),
    },
  ];

  if (message.direction === 'outgoing' && message.status) {
    rows.push({
      label: 'Delivery status',
      value:
        message.status === 'read'
          ? 'Read'
          : message.status === 'delivered'
          ? 'Delivered'
          : 'Sent',
    });
  }

  if (simLabel) {
    rows.push({ label: 'SIM card', value: simLabel });
  }

  if (message.attachment) {
    rows.push({
      label: 'Attachment',
      value: [
        formatAttachmentSummary(message.attachment),
        message.attachment.sizeBytes ? formatFileSize(message.attachment.sizeBytes) : '',
      ]
        .filter(Boolean)
        .join(' · '),
    });
  }

  if (message.meta?.reason || thread.classificationReason) {
    rows.push({
      label: 'Auto-sort reason',
      value: message.meta?.reason || thread.classificationReason,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="message-info-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="message-info-title" className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Info className="h-4 w-4 text-teal-700" aria-hidden="true" />
            Message info
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close message info"
            className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {message.text && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 max-h-32 overflow-y-auto slim-scroll whitespace-pre-wrap break-words">
              {message.text}
            </div>
          )}

          <dl className="divide-y divide-slate-100 text-xs">
            {rows.map((row) => (
              <div key={row.label} className="py-2.5 flex items-start justify-between gap-4">
                <dt className="text-slate-500 shrink-0">{row.label}</dt>
                <dd
                  className={`text-right text-slate-900 font-medium break-words ${
                    row.mono ? 'font-mono tabular-nums' : ''
                  }`}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {message.e2ee && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-teal-50 text-teal-800 font-medium">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                End-to-end encrypted
              </span>
            )}
            {simLabel && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-medium">
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                {simLabel}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
