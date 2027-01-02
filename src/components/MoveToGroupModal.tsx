import { useEffect, useMemo, useState } from 'react';
import {
  Folder,
  FolderInput,
  FolderPlus,
  KeyRound,
  Landmark,
  ShieldAlert,
  Tag,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { CATEGORY_LABELS, extractSuggestedKeyword, getCategoryLabel } from '../utils/classifier';
import type { CustomGroup, MessageCategory, MessageThread } from '../types';

interface MoveToGroupModalProps {
  open: boolean;
  thread: MessageThread | null;
  threads: MessageThread[];
  customGroups?: CustomGroup[];
  messageText?: string;
  initialScope?: 'similar' | 'sender';
  onClose: () => void;
  onMoveSender: (threadId: string, category: MessageCategory) => void;
  onCreateKeywordRule: (pattern: string, category: MessageCategory) => void;
  onOpenManageGroups?: () => void;
}

const BUILT_IN_GROUP_OPTIONS: Array<{ id: MessageCategory; label: string; icon: typeof Users }> = [
  { id: 'otp', label: CATEGORY_LABELS.otp, icon: KeyRound },
  { id: 'family', label: CATEGORY_LABELS.family, icon: Users },
  { id: 'friends', label: CATEGORY_LABELS.friends, icon: UserCheck },
  { id: 'others', label: CATEGORY_LABELS.others, icon: User },
  { id: 'bank', label: CATEGORY_LABELS.bank, icon: Landmark },
  { id: 'promo', label: CATEGORY_LABELS.promo, icon: Tag },
  { id: 'spam', label: CATEGORY_LABELS.spam, icon: ShieldAlert },
];

export function MoveToGroupModal({
  open,
  thread,
  threads,
  customGroups = [],
  messageText = '',
  initialScope = 'similar',
  onClose,
  onMoveSender,
  onCreateKeywordRule,
  onOpenManageGroups,
}: MoveToGroupModalProps) {
  const [scope, setScope] = useState<'similar' | 'sender'>(initialScope);
  const [keyword, setKeyword] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<MessageCategory>('promo');

  useEffect(() => {
    if (!open || !thread) return;
    setScope(initialScope);
    const suggested = extractSuggestedKeyword(messageText);
    setKeyword(suggested || (thread.senderName || '').trim().toLowerCase());
    setSelectedGroup(thread.category);
  }, [open, thread?.id, messageText, initialScope]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const matchingCount = useMemo(() => {
    if (scope !== 'similar') return 1;
    const q = keyword.trim().toLowerCase();
    if (!q) return 0;
    return threads.filter(
      (t) =>
        t.senderName.toLowerCase().includes(q) ||
        t.senderHandle.toLowerCase().includes(q) ||
        t.messages.some((m) => m.text.toLowerCase().includes(q))
    ).length;
  }, [scope, keyword, threads]);

  if (!open || !thread) return null;

  const trimmedKeyword = keyword.trim();
  const canSubmit = scope === 'sender' || trimmedKeyword.length >= 2;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    if (scope === 'sender') {
      onMoveSender(thread.id, selectedGroup);
    } else {
      onCreateKeywordRule(trimmedKeyword, selectedGroup);
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Move messages to group"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <FolderInput className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 truncate">Move to group</h2>
              <p className="text-xs text-slate-500 truncate">{thread.senderName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close move to group dialog"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {messageText.trim() && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600 line-clamp-2">
              “{messageText.trim()}”
            </div>
          )}

          {/* Scope selector */}
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Move scope">
            <button
              type="button"
              role="radio"
              aria-checked={scope === 'similar'}
              onClick={() => setScope('similar')}
              className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                scope === 'similar'
                  ? 'border-teal-700 bg-teal-50/70 text-teal-950'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-semibold">Messages like this</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Auto-sort by keyword</div>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={scope === 'sender'}
              onClick={() => setScope('sender')}
              className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                scope === 'sender'
                  ? 'border-teal-700 bg-teal-50/70 text-teal-950'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-semibold">This sender only</div>
              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                Always group {thread.senderName}
              </div>
            </button>
          </div>

          {scope === 'similar' && (
            <div className="space-y-1.5">
              <label htmlFor="move-group-keyword" className="block text-xs font-medium text-slate-700">
                Match messages containing
              </label>
              <input
                id="move-group-keyword"
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="e.g. order shipped, invoice, alert"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
              />
              <p className="text-[11px] text-slate-500">
                {trimmedKeyword.length < 2
                  ? 'Enter at least 2 characters to create an auto-sort rule.'
                  : `${matchingCount} existing conversation${matchingCount === 1 ? ' matches' : 's match'} “${trimmedKeyword}”. Future matches will move automatically.`}
              </p>
            </div>
          )}

          {/* Group selector */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-700">Choose destination group</div>
              {onOpenManageGroups && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenManageGroups();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                >
                  <FolderPlus className="h-3 w-3" aria-hidden="true" />
                  New / edit
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto slim-scroll">
              {[
                ...BUILT_IN_GROUP_OPTIONS,
                ...customGroups.map((g) => ({ id: g.id as MessageCategory, label: g.name, icon: Folder })),
              ].map((opt) => {
                const Icon = opt.icon;
                const active = selectedGroup === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedGroup(opt.id)}
                    aria-pressed={active}
                    className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate max-w-full">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            {scope === 'sender'
              ? `Move to ${getCategoryLabel(selectedGroup, customGroups)}`
              : `Move & save rule`}
          </button>
        </div>
      </form>
    </div>
  );
}
