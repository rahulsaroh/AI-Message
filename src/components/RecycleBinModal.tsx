import { RotateCcw, Trash2, X } from 'lucide-react';
import { Avatar } from './Avatar';
import {
  formatAttachmentSummary,
  getTrashDaysRemaining,
} from '../utils/samsungFeatures';
import { formatMessageTime } from '../utils/threadHelpers';
import type { TrashEntry, TrashRetentionDays } from '../types';

interface RecycleBinModalProps {
  open: boolean;
  entries: TrashEntry[];
  retentionDays: TrashRetentionDays;
  onClose: () => void;
  onRestore: (entryId: string) => void;
  onDeleteForever: (entryId: string) => void;
  onEmptyTrash: () => void;
}

export function RecycleBinModal({
  open,
  entries,
  retentionDays,
  onClose,
  onRestore,
  onDeleteForever,
  onEmptyTrash,
}: RecycleBinModalProps) {
  if (!open) return null;

  const sorted = [...entries].sort((a, b) => b.deletedAt - a.deletedAt);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recycle-bin-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[86vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 id="recycle-bin-title" className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              Recycle Bin
              {sorted.length > 0 && (
                <span className="font-mono text-xs font-medium text-slate-500">({sorted.length})</span>
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Items are permanently removed after {retentionDays} days.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {sorted.length > 0 && (
              <button
                type="button"
                onClick={onEmptyTrash}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                Empty bin
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Recycle Bin"
              className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto slim-scroll divide-y divide-slate-100">
          {sorted.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <Trash2 className="h-8 w-8 text-slate-300 mx-auto mb-2.5" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-800">Recycle Bin is empty</p>
              <p className="text-xs text-slate-500 mt-1">
                Deleted conversations and messages stay here so you can restore them anytime.
              </p>
            </div>
          ) : (
            sorted.map((entry) => {
              const daysLeft = getTrashDaysRemaining(entry.deletedAt, retentionDays);
              const isMessage = entry.kind === 'message' && entry.message;
              const previewText = isMessage
                ? entry.message?.text.trim() || formatAttachmentSummary(entry.message?.attachment)
                : entry.thread.messages[entry.thread.messages.length - 1]?.text.trim() ||
                  formatAttachmentSummary(
                    entry.thread.messages[entry.thread.messages.length - 1]?.attachment
                  ) ||
                  'Empty conversation';

              return (
                <div
                  key={entry.id}
                  className="px-5 py-3.5 flex items-start gap-3 hover:bg-slate-50/70"
                >
                  <Avatar
                    name={entry.thread.senderName}
                    category={entry.thread.category}
                    src={entry.thread.avatarUrl}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {entry.thread.senderName}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                        {daysLeft}d left
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 truncate mt-0.5">{previewText}</p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11px] text-slate-400">
                      <span>{isMessage ? 'Single message' : `${entry.thread.messages.length} messages`}</span>
                      <span aria-hidden="true">·</span>
                      <span>Deleted {formatMessageTime(entry.deletedAt)}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() => onRestore(entry.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteForever(entry.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-600 text-xs font-medium cursor-pointer"
                      >
                        Delete forever
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
