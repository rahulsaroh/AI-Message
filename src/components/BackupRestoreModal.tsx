import { useRef, useState } from 'react';
import { Download, Lock, Upload, X } from 'lucide-react';
import { decryptBackup, encryptBackup, type PostlineBackupPayload } from '../utils/backupCrypto';

interface BackupRestoreModalProps {
  mode: 'export' | 'import' | null;
  getPayload: () => PostlineBackupPayload;
  onRestore: (payload: PostlineBackupPayload) => void;
  onClose: () => void;
  onNotify: (message: string) => void;
}

export function BackupRestoreModal({
  mode,
  getPayload,
  onRestore,
  onClose,
  onNotify,
}: BackupRestoreModalProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fileText, setFileText] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!mode) return null;

  const resetAndClose = () => {
    setPassword('');
    setConfirmPassword('');
    setFileText(null);
    setFileName('');
    setError('');
    setBusy(false);
    onClose();
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const text = await file.text();
      setFileText(text);
      setFileName(file.name);
    } catch {
      setError('Could not read the selected file.');
    }
  };

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.trim().length < 4) {
      setError('Choose a password with at least 4 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const payload = getPayload();
      const encrypted = await encryptBackup(payload, password);
      const blob = new Blob([encrypted], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `postline-backup-${dateStr}.postline`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify(`Encrypted backup saved (${payload.threads.length} conversations).`);
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create encrypted backup.');
      setBusy(false);
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!fileText) {
      setError('Select a .postline backup file first.');
      return;
    }
    if (password.trim().length < 4) {
      setError('Enter the backup password.');
      return;
    }
    setBusy(true);
    try {
      const payload = await decryptBackup(fileText, password);
      onRestore(payload);
      onNotify(`Restored ${payload.threads.length} conversations from backup.`);
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore backup.');
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'export' ? 'Export encrypted backup' : 'Restore encrypted backup'}
      onClick={resetAndClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {mode === 'export' ? 'Export encrypted backup' : 'Restore backup'}
              </h2>
              <p className="text-xs text-slate-500">AES-256 encrypted on your device</p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close backup modal"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={mode === 'export' ? handleExport : handleImport} className="p-5 space-y-4">
          {mode === 'import' && (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".postline,.json,application/json"
                onChange={(e) => void handleFileChange(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
              >
                <Upload className="h-4 w-4 text-teal-700" aria-hidden="true" />
                {fileName || 'Choose .postline backup file'}
              </button>
            </div>
          )}

          <div>
            <label htmlFor="backup-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Backup password
            </label>
            <input
              id="backup-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'export' ? 'Create a password (min 4 chars)' : 'Enter backup password'}
              autoFocus
              className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/30 focus:border-teal-700"
            />
          </div>

          {mode === 'export' && (
            <div>
              <label htmlFor="backup-password-confirm" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Confirm password
              </label>
              <input
                id="backup-password-confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/30 focus:border-teal-700"
              />
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <p className="text-[11px] text-slate-500 leading-relaxed">
            {mode === 'export'
              ? 'Includes conversations, custom groups, sorting rules, quick replies, scheduled messages, Recycle Bin, and settings. Keep this password safe — it cannot be recovered.'
              : 'Restoring replaces your current local conversations, groups, rules, and settings with the contents of this backup.'}
          </p>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={resetAndClose}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 cursor-pointer transition-colors"
            >
              {mode === 'export' ? (
                <>
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {busy ? 'Encrypting...' : 'Download backup'}
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {busy ? 'Decrypting...' : 'Restore now'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
