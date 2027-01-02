import { useEffect, useState } from 'react';
import { Check, Folder, FolderPlus, Pencil, Trash2, X } from 'lucide-react';
import { MAX_GROUP_NAME_LENGTH, validateGroupName } from '../utils/customGroups';
import type { CustomGroup, CustomGroupId, MessageThread } from '../types';

interface ManageGroupsModalProps {
  open: boolean;
  customGroups: CustomGroup[];
  threads: MessageThread[];
  onClose: () => void;
  onCreateGroup: (name: string) => CustomGroup | null;
  onRenameGroup: (id: CustomGroupId, name: string) => boolean;
  onDeleteGroup: (id: CustomGroupId) => void;
}

export function ManageGroupsModal({
  open,
  customGroups,
  threads,
  onClose,
  onCreateGroup,
  onRenameGroup,
  onDeleteGroup,
}: ManageGroupsModalProps) {
  const [newName, setNewName] = useState('');
  const [createError, setCreateError] = useState('');
  const [editingId, setEditingId] = useState<CustomGroupId | null>(null);
  const [editName, setEditName] = useState('');
  const [editError, setEditError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<CustomGroupId | null>(null);

  useEffect(() => {
    if (!open) return;
    setCreateError('');
    setEditError('');
    setEditingId(null);
    setConfirmDeleteId(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const getThreadCount = (groupId: CustomGroupId) =>
    threads.filter((t) => !t.archived && t.category === groupId).length;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateGroupName(newName, customGroups);
    if (err) {
      setCreateError(err);
      return;
    }
    const created = onCreateGroup(newName);
    if (created) {
      setNewName('');
      setCreateError('');
    }
  };

  const handleStartRename = (group: CustomGroup) => {
    setConfirmDeleteId(null);
    setEditingId(group.id);
    setEditName(group.name);
    setEditError('');
  };

  const handleSaveRename = (e: React.FormEvent, id: CustomGroupId) => {
    e.preventDefault();
    const err = validateGroupName(editName, customGroups, id);
    if (err) {
      setEditError(err);
      return;
    }
    if (onRenameGroup(id, editName)) {
      setEditingId(null);
      setEditName('');
      setEditError('');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-groups-title"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[85vh] flex flex-col"
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <FolderPlus className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="manage-groups-title" className="text-sm font-semibold text-slate-900">
                Custom groups
              </h2>
              <p className="text-xs text-slate-500">
                Create, rename, or delete your own inbox folders
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close custom groups dialog"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Create new folder form */}
        <form onSubmit={handleCreate} className="p-5 border-b border-slate-100 bg-slate-50/70 space-y-2 shrink-0">
          <label htmlFor="new-custom-group-name" className="block text-xs font-medium text-slate-700">
            New group name
          </label>
          <div className="flex items-center gap-2">
            <input
              id="new-custom-group-name"
              type="text"
              maxLength={MAX_GROUP_NAME_LENGTH + 4}
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (createError) setCreateError('');
              }}
              placeholder="e.g. Work, Orders, Travel"
              className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer shrink-0"
            >
              Create
            </button>
          </div>
          {createError && <p className="text-xs font-medium text-rose-700">{createError}</p>}
        </form>

        {/* Existing custom folders list */}
        <div className="flex-1 overflow-y-auto slim-scroll divide-y divide-slate-100">
          {customGroups.length === 0 ? (
            <div className="px-5 py-10 text-center space-y-1.5">
              <Folder className="h-7 w-7 text-slate-300 mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-700">No custom groups yet</p>
              <p className="text-xs text-slate-500">
                Add folders like Work, Orders, or Travel to organize chats alongside OTP and Family.
              </p>
            </div>
          ) : (
            customGroups.map((group) => {
              const count = getThreadCount(group.id);
              const isEditing = editingId === group.id;
              const isConfirmingDelete = confirmDeleteId === group.id;

              return (
                <div key={group.id} className="px-5 py-3">
                  {isEditing ? (
                    <form onSubmit={(e) => handleSaveRename(e, group.id)} className="space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => {
                            setEditName(e.target.value);
                            if (editError) setEditError('');
                          }}
                          aria-label={`Rename ${group.name}`}
                          maxLength={MAX_GROUP_NAME_LENGTH + 4}
                          autoFocus
                          className="flex-1 min-w-0 px-3 py-1.5 text-sm rounded-lg border border-teal-600 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700"
                        />
                        <button
                          type="submit"
                          aria-label="Save group name"
                          className="h-8 w-8 rounded-lg bg-teal-700 hover:bg-teal-800 text-white flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditError('');
                          }}
                          aria-label="Cancel rename"
                          className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                      {editError && <p className="text-xs font-medium text-rose-700">{editError}</p>}
                    </form>
                  ) : isConfirmingDelete ? (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          Delete “{group.name}”?
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {count > 0
                            ? `${count} conversation${count === 1 ? '' : 's'} will re-sort back to built-in folders.`
                            : 'Rules targeting this folder will also be removed.'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteGroup(group.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-8 w-8 rounded-lg bg-slate-100 text-teal-700 flex items-center justify-center shrink-0">
                          <Folder className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">{group.name}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {count} conversation{count === 1 ? '' : 's'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartRename(group)}
                          aria-label={`Rename ${group.name}`}
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setConfirmDeleteId(group.id);
                          }}
                          aria-label={`Delete ${group.name}`}
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500 shrink-0">
          Built-in folders (OTP, Family, Friends, Others, Banks, Company &amp; Promo, Spam) are always kept.
        </div>
      </div>
    </div>
  );
}
