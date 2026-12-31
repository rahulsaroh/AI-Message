import { useState } from 'react';
import {
  Bell,
  Clock,
  Download,
  EyeOff,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  User,
} from 'lucide-react';
import {
  RETENTION_WINDOW_LABELS,
  countMessagesOlderThan,
} from '../utils/messagingHelpers';
import {
  getNotificationPermissionState,
  requestNotificationPermission,
} from '../utils/notifications';
import type {
  AppSettings,
  MessageThread,
  PrivacySettings,
  RetentionWindow,
  UserProfile,
} from '../types';

interface SettingsViewProps {
  settings: AppSettings;
  privacySettings: PrivacySettings;
  threads: MessageThread[];
  profile: UserProfile | null;
  nativeAndroid: boolean;
  smsPermissionGranted: boolean;
  smsSyncing: boolean;
  isDefaultSms: boolean;
  isInstalled: boolean;
  isInstallable: boolean;
  onUpdateSettings: (next: AppSettings) => void;
  onRunCleanupNow: () => void;
  onToggleIncognito: () => void;
  onToggleAutoBlock: () => void;
  onOpenPrivacyModal: () => void;
  onOpenAccount: () => void;
  onOpenInstall: () => void;
  onQuickInstall: () => void;
  onSyncAllSms: () => void;
  onRequestDefaultSms: () => void;
}

const OTP_OPTIONS: RetentionWindow[] = ['off', '15m', '1h', '24h', '7d'];
const BULK_OPTIONS: RetentionWindow[] = ['off', '7d', '30d'];

export function SettingsView({
  settings,
  privacySettings,
  threads,
  profile,
  nativeAndroid,
  smsPermissionGranted,
  smsSyncing,
  isDefaultSms,
  isInstalled,
  isInstallable,
  onUpdateSettings,
  onRunCleanupNow,
  onToggleIncognito,
  onToggleAutoBlock,
  onOpenPrivacyModal,
  onOpenAccount,
  onOpenInstall,
  onQuickInstall,
  onSyncAllSms,
  onRequestDefaultSms,
}: SettingsViewProps) {
  const [notifPermission, setNotifPermission] = useState(() => getNotificationPermissionState());

  const expiredOtpCount = countMessagesOlderThan(threads, 'otp', settings.otpAutoDelete);
  const expiredPromoCount = countMessagesOlderThan(threads, 'promo', settings.promoAutoDelete);
  const expiredSpamCount = countMessagesOlderThan(threads, 'spam', settings.spamAutoDelete);
  const totalExpiredCount = expiredOtpCount + expiredPromoCount + expiredSpamCount;
  const totalMessages = threads.reduce((sum, t) => sum + t.messages.length, 0);

  const handleEnableNotifications = async () => {
    const next = await requestNotificationPermission();
    setNotifPermission(next);
  };

  return (
    <main className="flex-1 overflow-y-auto slim-scroll bg-[#f6f7f9] pb-20 md:pb-8">
      <div className="max-w-2xl mx-auto px-4 lg:px-6 py-6 space-y-6">
        <header>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Settings</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Control automatic cleanup, privacy, notifications, and SMS sync.
          </p>
        </header>

        {/* Auto-Cleanup & Message Retention */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">Auto-cleanup</h2>
            </div>
            <button
              type="button"
              onClick={onRunCleanupNow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clean up now{totalExpiredCount > 0 ? ` (${totalExpiredCount})` : ''}
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">Remove OTP messages</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Automatically delete old verification codes. Starred OTPs are kept.
                </div>
              </div>
              <select
                aria-label="Remove OTP messages after"
                value={settings.otpAutoDelete}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, otpAutoDelete: e.target.value as RetentionWindow })
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700 cursor-pointer shrink-0"
              >
                {OTP_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === 'off' ? 'Never' : `After ${RETENTION_WINDOW_LABELS[opt]}`}
                  </option>
                ))}
              </select>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">Remove Promo messages</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Clear old marketing offers and coupons from your inbox.
                </div>
              </div>
              <select
                aria-label="Remove Promo messages after"
                value={settings.promoAutoDelete}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, promoAutoDelete: e.target.value as RetentionWindow })
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700 cursor-pointer shrink-0"
              >
                {BULK_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === 'off' ? 'Never' : `After ${RETENTION_WINDOW_LABELS[opt]}`}
                  </option>
                ))}
              </select>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">Remove Spam messages</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Automatically clear quarantined spam threads after a set time.
                </div>
              </div>
              <select
                aria-label="Remove Spam messages after"
                value={settings.spamAutoDelete}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, spamAutoDelete: e.target.value as RetentionWindow })
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700 cursor-pointer shrink-0"
              >
                {BULK_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === 'off' ? 'Never' : `After ${RETENTION_WINDOW_LABELS[opt]}`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500">
            Removes expired messages inside Postline only — your phone&apos;s carrier SMS store is untouched.
          </div>
        </section>

        {/* Privacy & Notifications */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">Privacy &amp; notifications</h2>
          </div>

          <div className="divide-y divide-slate-100">
            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0 flex items-start gap-2.5">
                <EyeOff className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="text-sm font-medium text-slate-900">Incognito read receipts</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Read live chats without sending blue-tick read confirmations.
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={privacySettings.incognitoRead}
                onClick={onToggleIncognito}
                className={`relative inline-flex items-center h-6 w-11 rounded-full transition-colors cursor-pointer shrink-0 ${
                  privacySettings.incognitoRead ? 'bg-teal-700' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    privacySettings.incognitoRead ? 'translate-x-5.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0 flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="text-sm font-medium text-slate-900">Auto-block spam callers</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Automatically decline incoming calls flagged as spam.
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={privacySettings.autoBlockSpammers}
                onClick={onToggleAutoBlock}
                className={`relative inline-flex items-center h-6 w-11 rounded-full transition-colors cursor-pointer shrink-0 ${
                  privacySettings.autoBlockSpammers ? 'bg-teal-700' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    privacySettings.autoBlockSpammers ? 'translate-x-5.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0 flex items-start gap-2.5">
                <Lock className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="text-sm font-medium text-slate-900">Locked inbox tabs (PIN)</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {privacySettings.pinHash
                      ? `${privacySettings.lockedCategories.length} tab${privacySettings.lockedCategories.length === 1 ? '' : 's'} protected with a PIN`
                      : 'Lock sensitive tabs like Banks or Family behind a PIN.'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenPrivacyModal}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                Manage
              </button>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0 flex items-start gap-2.5">
                <Bell className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="text-sm font-medium text-slate-900">Background alerts</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {notifPermission === 'granted'
                      ? 'Notifications enabled for incoming messages and calls.'
                      : notifPermission === 'denied'
                      ? 'Blocked in browser/app settings — enable from system settings.'
                      : notifPermission === 'unsupported'
                      ? 'Not supported on this device browser.'
                      : 'Get notified when messages or calls arrive in the background.'}
                  </div>
                </div>
              </div>
              {notifPermission === 'default' ? (
                <button
                  type="button"
                  onClick={() => void handleEnableNotifications()}
                  className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                >
                  Enable
                </button>
              ) : (
                <span className="text-xs font-medium text-slate-500 capitalize shrink-0">
                  {notifPermission === 'granted' ? 'On' : notifPermission}
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Android SMS & Sync (native Android only) */}
        {nativeAndroid && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center gap-2.5">
              <Smartphone className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">Android SMS sync</h2>
            </div>
            <div className="divide-y divide-slate-100">
              <div className="px-4 py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900">Full SMS history</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {smsPermissionGranted
                      ? `${threads.length.toLocaleString()} conversations · ${totalMessages.toLocaleString()} messages loaded`
                      : 'Grant SMS permission to sync your message history.'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSyncAllSms}
                  disabled={smsSyncing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-60 transition-colors cursor-pointer shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${smsSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {smsSyncing ? 'Syncing…' : 'Sync now'}
                </button>
              </div>
              {!isDefaultSms && (
                <div className="px-4 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900">Default SMS app</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Set Postline as default so incoming texts are saved directly to your inbox.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onRequestDefaultSms}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    Set default
                  </button>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Account & App */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center gap-2.5">
            <User className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">Account &amp; app</h2>
          </div>
          <div className="divide-y divide-slate-100">
            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900 truncate">
                  {profile ? profile.displayName : 'Phone number sign-in'}
                </div>
                <div className="text-xs text-slate-500 mt-0.5 truncate font-mono">
                  {profile ? profile.phone : 'Sign in to enable live internet chat and calling'}
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAccount}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                {profile ? 'Edit' : 'Sign in'}
              </button>
            </div>

            {!isInstalled && !nativeAndroid && (
              <div className="px-4 py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900">Install Postline</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Add Postline to your phone or desktop home screen.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => (isInstallable ? onQuickInstall() : onOpenInstall())}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Install
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
