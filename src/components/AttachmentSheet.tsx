import {
  Camera,
  Clock,
  FileText,
  Image as ImageIcon,
  MapPin,
  MessageSquareText,
  Mic,
  UserSquare2,
  X,
} from 'lucide-react';
import type { QuickResponse } from '../types';

export type AttachmentAction =
  | 'gallery'
  | 'camera'
  | 'file'
  | 'location'
  | 'contact'
  | 'voice'
  | 'schedule'
  | 'quick-response';

interface AttachmentSheetProps {
  open: boolean;
  quickResponses: QuickResponse[];
  showQuickResponses: boolean;
  onToggleQuickResponses: (show: boolean) => void;
  onAction: (action: AttachmentAction) => void;
  onSelectQuickResponse: (text: string) => void;
  onClose: () => void;
}

const SHEET_ITEMS: Array<{
  id: AttachmentAction;
  label: string;
  icon: typeof ImageIcon;
  accent: string;
}> = [
  { id: 'gallery', label: 'Gallery', icon: ImageIcon, accent: 'bg-teal-50 text-teal-700' },
  { id: 'camera', label: 'Camera', icon: Camera, accent: 'bg-sky-50 text-sky-700' },
  { id: 'file', label: 'File', icon: FileText, accent: 'bg-indigo-50 text-indigo-700' },
  { id: 'location', label: 'Location', icon: MapPin, accent: 'bg-rose-50 text-rose-700' },
  { id: 'contact', label: 'Contact', icon: UserSquare2, accent: 'bg-amber-50 text-amber-700' },
  { id: 'voice', label: 'Voice note', icon: Mic, accent: 'bg-emerald-50 text-emerald-700' },
  { id: 'schedule', label: 'Schedule', icon: Clock, accent: 'bg-slate-100 text-slate-700' },
  { id: 'quick-response', label: 'Quick reply', icon: MessageSquareText, accent: 'bg-teal-50 text-teal-800' },
];

export function AttachmentSheet({
  open,
  quickResponses,
  showQuickResponses,
  onToggleQuickResponses,
  onAction,
  onSelectQuickResponse,
  onClose,
}: AttachmentSheetProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Attachments and quick tools"
      className="mb-2.5 rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">
          {showQuickResponses ? 'Quick responses' : 'Share & attach'}
        </span>
        <div className="flex items-center gap-2">
          {showQuickResponses && (
            <button
              type="button"
              onClick={() => onToggleQuickResponses(false)}
              className="text-xs font-medium text-teal-700 hover:underline cursor-pointer"
            >
              Back
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close attachment menu"
            className="h-6 w-6 flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-200 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {showQuickResponses ? (
        quickResponses.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            No quick responses saved yet. Add templates in Settings.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto slim-scroll">
            {quickResponses.map((qr) => (
              <button
                key={qr.id}
                type="button"
                onClick={() => onSelectQuickResponse(qr.text)}
                className="text-left px-3 py-2 rounded-lg bg-white border border-slate-200 hover:border-teal-400 hover:bg-teal-50/60 transition-colors cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-900 truncate">{qr.title}</div>
                <div className="text-[11px] text-slate-500 truncate mt-0.5">{qr.text}</div>
              </button>
            ))}
          </div>
        )
      ) : (
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
          {SHEET_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  item.id === 'quick-response'
                    ? onToggleQuickResponses(true)
                    : onAction(item.id)
                }
                className="flex flex-col items-center gap-1.5 p-2 rounded-xl bg-white border border-slate-200 hover:border-teal-400 hover:bg-teal-50/40 transition-colors cursor-pointer"
              >
                <span className={`h-8 w-8 rounded-lg flex items-center justify-center ${item.accent}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-[11px] font-medium text-slate-700 leading-tight text-center">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
