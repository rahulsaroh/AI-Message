import { useEffect, useState } from 'react';
import { LogOut, Phone, User, X } from 'lucide-react';
import { isValidPhoneNumber, normalizePhoneNumber } from '../utils/phoneHelpers';
import type { UserProfile } from '../types';

interface AccountModalProps {
  open: boolean;
  profile: UserProfile | null;
  connected: boolean;
  onClose: () => void;
  onSaveProfile: (profile: UserProfile) => void;
  onSignOut: () => void;
}

export function AccountModal({
  open,
  profile,
  connected,
  onClose,
  onSaveProfile,
  onSignOut,
}: AccountModalProps) {
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setPhone(profile?.phone ?? '');
      setDisplayName(profile?.displayName ?? '');
      setError('');
    }
  }, [open, profile]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizePhoneNumber(phone);
    if (!isValidPhoneNumber(normalized)) {
      setError('Enter a valid phone number (7–15 digits, e.g. +1 415 555 0102).');
      return;
    }
    const cleanName = displayName.trim().slice(0, 40) || normalized;
    setError('');
    onSaveProfile({
      phone: normalized.startsWith('+') ? normalized : `+${normalized}`,
      displayName: cleanName,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="account-modal-title" className="text-base font-bold text-slate-900">
            {profile ? 'Your calling number' : 'Sign in with phone number'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in dialog"
            className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Register your number so other signed-in Postline users can ring you directly with Accept / Decline — no invite link needed while Postline is open.
          </p>

          <div className="space-y-1.5">
            <label htmlFor="account-phone" className="block text-xs font-semibold text-slate-700">
              Your phone number
            </label>
            <div className="relative">
              <Phone
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="account-phone"
                type="tel"
                inputMode="tel"
                autoFocus
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setError('');
                }}
                placeholder="+1 415 555 0102"
                className="w-full pl-9 pr-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="account-name" className="block text-xs font-semibold text-slate-700">
              Display name
            </label>
            <div className="relative">
              <User
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="account-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Rahul"
                className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
              />
            </div>
          </div>

          {profile && (
            <div className="text-xs text-slate-500">
              Calling directory: {connected ? 'Connected and reachable' : 'Connecting...'}
            </div>
          )}

          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}

          <div className="pt-2 flex items-center justify-between gap-2">
            {profile ? (
              <button
                type="button"
                onClick={() => {
                  onSignOut();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </button>
            ) : (
              <span className="text-[11px] text-slate-400">Stored locally + live session</span>
            )}
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
            >
              {profile ? 'Update number' : 'Sign in & go online'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
