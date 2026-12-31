import { useEffect, useState } from 'react';
import { EyeOff, Lock, Unlock, X } from 'lucide-react';
import { getCategoryLabel } from '../utils/classifier';
import { generateSaltHex, hashPin, verifyPin } from '../utils/e2eeCrypto';
import type { CustomGroup, MessageCategory, PrivacySettings } from '../types';

interface PrivacyLockModalProps {
  open: boolean;
  mode: 'manage' | 'unlock';
  unlockTargetLabel?: string;
  settings: PrivacySettings;
  customGroups?: CustomGroup[];
  onClose: () => void;
  onUpdateSettings: (next: PrivacySettings) => void;
  onUnlocked?: () => void;
}

const LOCKABLE_CATEGORIES: MessageCategory[] = ['bank', 'family', 'otp', 'friends'];

export function PrivacyLockModal({
  open,
  mode,
  unlockTargetLabel,
  settings,
  customGroups = [],
  onClose,
  onUpdateSettings,
  onUnlocked,
}: PrivacyLockModalProps) {
  const [pinInput, setPinInput] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setPinInput('');
      setConfirmPin('');
      setError('');
      setBusy(false);
    }
  }, [open, mode]);

  if (!open) return null;

  const hasPin = Boolean(settings.pinHash && settings.pinSalt);

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings.pinHash || !settings.pinSalt) {
      onUnlocked?.();
      onClose();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const ok = await verifyPin(pinInput.trim(), settings.pinSalt, settings.pinHash);
      if (!ok) {
        setError('Incorrect PIN. Please try again.');
        return;
      }
      onUnlocked?.();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleSetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!/^\d{4,8}$/.test(cleaned)) {
      setError('Enter a 4 to 8 digit numeric PIN.');
      return;
    }
    if (cleaned !== confirmPin.trim()) {
      setError('PINs do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const salt = generateSaltHex();
      const hash = await hashPin(cleaned, salt);
      const nextLocked = settings.lockedCategories.length > 0 ? settings.lockedCategories : (['bank', 'family'] as MessageCategory[]);
      onUpdateSettings({
        ...settings,
        pinHash: hash,
        pinSalt: salt,
        lockedCategories: nextLocked,
      });
      setPinInput('');
      setConfirmPin('');
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePin = () => {
    onUpdateSettings({
      ...settings,
      pinHash: undefined,
      pinSalt: undefined,
      lockedCategories: [],
    });
  };

  const handleToggleCategory = (cat: MessageCategory) => {
    const exists = settings.lockedCategories.includes(cat);
    const nextLocked = exists
      ? settings.lockedCategories.filter((c) => c !== cat)
      : [...settings.lockedCategories, cat];
    onUpdateSettings({ ...settings, lockedCategories: nextLocked });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'unlock' ? 'Unlock protected messages' : 'Privacy and tab lock settings'}
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {mode === 'unlock' ? (
              <Lock className="h-5 w-5 text-teal-700" aria-hidden="true" />
            ) : (
              <EyeOff className="h-5 w-5 text-teal-700" aria-hidden="true" />
            )}
            <h2 className="text-base font-bold text-slate-900">
              {mode === 'unlock'
                ? `Unlock ${unlockTargetLabel || 'protected tab'}`
                : 'Privacy & Incognito Settings'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close privacy dialog"
            className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {mode === 'unlock' ? (
          <form onSubmit={(e) => void handleUnlockSubmit(e)} className="p-6 space-y-4">
            <p className="text-sm text-slate-600">
              Enter your privacy PIN to view <strong className="text-slate-900">{unlockTargetLabel}</strong> conversations.
            </p>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setError('');
              }}
              placeholder="Enter PIN"
              aria-label="Privacy PIN"
              className="w-full px-3.5 py-2.5 text-center font-mono text-lg tracking-widest rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
            {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
            <button
              type="submit"
              disabled={busy || !pinInput.trim()}
              className="w-full py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Unlock className="h-4 w-4" aria-hidden="true" />
                Unlock
              </span>
            </button>
          </form>
        ) : (
          <div className="p-6 space-y-6">
            {/* Incognito Read Mode */}
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Incognito Read Mode</h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Open live internet chats without sending blue/teal read receipts back to the sender.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.incognitoRead}
                aria-label="Toggle Incognito Read Mode"
                onClick={() =>
                  onUpdateSettings({ ...settings, incognitoRead: !settings.incognitoRead })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                  settings.incognitoRead ? 'bg-teal-700' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    settings.incognitoRead ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="border-t border-slate-200 pt-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Tab Privacy Lock (PIN)</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Stored locally as a salted SHA-256 hash. Lock sensitive categories from casual eyes.
                  </p>
                </div>
                {hasPin && (
                  <button
                    type="button"
                    onClick={handleRemovePin}
                    className="text-xs font-medium text-rose-700 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Remove PIN
                  </button>
                )}
              </div>

              {!hasPin ? (
                <form onSubmit={(e) => void handleSetPin(e)} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="password"
                      inputMode="numeric"
                      value={pinInput}
                      onChange={(e) => {
                        setPinInput(e.target.value);
                        setError('');
                      }}
                      placeholder="New PIN (4–8 digits)"
                      aria-label="New privacy PIN"
                      className="px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-700"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      value={confirmPin}
                      onChange={(e) => {
                        setConfirmPin(e.target.value);
                        setError('');
                      }}
                      placeholder="Confirm PIN"
                      aria-label="Confirm privacy PIN"
                      className="px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-700"
                    />
                  </div>
                  {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Enable Privacy PIN Lock
                  </button>
                </form>
              ) : (
                <div className="space-y-2.5">
                  <div className="text-xs font-medium text-slate-700">Protected tabs:</div>
                  <div className="grid grid-cols-2 gap-2">
                    {[...LOCKABLE_CATEGORIES, ...customGroups.map((g) => g.id)].map((cat) => {
                      const active = settings.lockedCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleToggleCategory(cat)}
                          className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 cursor-pointer ${
                            active
                              ? 'bg-teal-50 border-teal-300 text-teal-900'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <span className="truncate">{getCategoryLabel(cat, customGroups)}</span>
                          {active ? (
                            <Lock className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                          ) : (
                            <Unlock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
