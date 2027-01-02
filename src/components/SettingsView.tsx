import { useEffect, useState } from 'react';
import {
  Bell,
  Clock,
  Download,
  EyeOff,
  Image as ImageIcon,
  Info,
  Link2,
  Lock,
  MessageSquareText,
  Minus,
  Monitor,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  User,
  ZoomIn,
} from 'lucide-react';
import {
  RETENTION_WINDOW_LABELS,
  countMessagesOlderThan,
  getGroupRetentionWindow,
  setGroupRetentionWindow,
} from '../utils/messagingHelpers';
import { getAllCategoryIds, getCategoryLabel } from '../utils/classifier';
import {
  DEFAULT_UI_SCALE,
  MAX_UI_SCALE,
  MIN_UI_SCALE,
  UI_SCALE_STEP,
  clampUiScale,
  formatZoomPercent,
} from '../utils/uiZoom';
import {
  getNotificationPermissionState,
  getNotificationPermissionStateAsync,
  requestNotificationPermission,
} from '../utils/notifications';
import type {
  AppSettings,
  CustomGroup,
  MessageThread,
  PrivacySettings,
  QuickResponse,
  RetentionWindow,
  SimSubscription,
  ThemeMode,
  TrashRetentionDays,
  UserProfile,
} from '../types';

interface SettingsViewProps {
  settings: AppSettings;
  privacySettings: PrivacySettings;
  threads: MessageThread[];
  customGroups: CustomGroup[];
  trashCount: number;
  quickResponses: QuickResponse[];
  activeSims: SimSubscription[];
  profile: UserProfile | null;
  nativeAndroid: boolean;
  smsPermissionGranted: boolean;
  smsSyncing: boolean;
  isDefaultSms: boolean;
  isInstalled: boolean;
  isInstallable: boolean;
  onUpdateSettings: (next: AppSettings) => void;
  onOpenRecycleBin: () => void;
  onAddQuickResponse: (title: string, text: string) => void;
  onUpdateQuickResponse: (id: string, title: string, text: string) => void;
  onDeleteQuickResponse: (id: string) => void;
  onRunCleanupNow: () => void;
  onToggleIncognito: () => void;
  onToggleAutoBlock: () => void;
  onOpenPrivacyModal: () => void;
  onOpenAccount: () => void;
  onOpenInstall: () => void;
  onQuickInstall: () => void;
  onSyncAllSms: () => void;
  onRequestDefaultSms: () => void;
  onSendTestNotification: () => void;
  onOpenExportBackup: () => void;
  onOpenImportBackup: () => void;
}

const OTP_OPTIONS: RetentionWindow[] = ['off', '15m', '1h', '24h', '3d', '7d', '15d', '30d'];
const GROUP_RETENTION_OPTIONS: RetentionWindow[] = ['off', '24h', '3d', '7d', '15d', '30d'];
const TRASH_DAYS_OPTIONS: TrashRetentionDays[] = [7, 14, 30];

function ToggleSwitch({
  checked,
  label,
  onClick,
}: {
  checked: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onClick}
      className={`relative inline-flex items-center h-6 w-11 rounded-full transition-colors cursor-pointer shrink-0 ${
        checked ? 'bg-teal-700' : 'bg-slate-300'
      }`}
    >
      <span
        className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-5.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function SettingsView({
  settings,
  privacySettings,
  threads,
  customGroups,
  trashCount,
  quickResponses,
  activeSims,
  profile,
  nativeAndroid,
  smsPermissionGranted,
  smsSyncing,
  isDefaultSms,
  isInstalled,
  isInstallable,
  onUpdateSettings,
  onOpenRecycleBin,
  onAddQuickResponse,
  onUpdateQuickResponse,
  onDeleteQuickResponse,
  onRunCleanupNow,
  onToggleIncognito,
  onToggleAutoBlock,
  onOpenPrivacyModal,
  onOpenAccount,
  onOpenInstall,
  onQuickInstall,
  onSyncAllSms,
  onRequestDefaultSms,
  onSendTestNotification,
  onOpenExportBackup,
  onOpenImportBackup,
}: SettingsViewProps) {
  const [notifPermission, setNotifPermission] = useState(() => getNotificationPermissionState());

  useEffect(() => {
    let active = true;
    void getNotificationPermissionStateAsync().then((state) => {
      if (active) setNotifPermission(state);
    });
    return () => {
      active = false;
    };
  }, []);
  const [editingQrId, setEditingQrId] = useState<string | null>(null);
  const [qrTitle, setQrTitle] = useState('');
  const [qrText, setQrText] = useState('');
  const [showQrForm, setShowQrForm] = useState(false);

  const allGroupIds = getAllCategoryIds(customGroups);
  const expiredCountByGroup = allGroupIds.reduce<Record<string, number>>((acc, catId) => {
    acc[catId] = countMessagesOlderThan(threads, catId, getGroupRetentionWindow(settings, catId));
    return acc;
  }, {});
  const totalExpiredCount = Object.values(expiredCountByGroup).reduce((sum, n) => sum + n, 0);
  const totalMessages = threads.reduce((sum, t) => sum + t.messages.length, 0);

  const handleEnableNotifications = async () => {
    const next = await requestNotificationPermission();
    setNotifPermission(next);
  };

  const resetQrForm = () => {
    setEditingQrId(null);
    setQrTitle('');
    setQrText('');
    setShowQrForm(false);
  };

  const handleSaveQr = (e: React.FormEvent) => {
    e.preventDefault();
    const t = qrTitle.trim();
    const body = qrText.trim();
    if (!t || !body) return;
    if (editingQrId) {
      onUpdateQuickResponse(editingQrId, t, body);
    } else {
      onAddQuickResponse(t, body);
    }
    resetQrForm();
  };

  const toggleMutedSim = (subscriptionId: number) => {
    const isMuted = settings.mutedSimIds.includes(subscriptionId);
    const mutedSimIds = isMuted
      ? settings.mutedSimIds.filter((id) => id !== subscriptionId)
      : [...settings.mutedSimIds, subscriptionId];
    onUpdateSettings({ ...settings, mutedSimIds });
  };

  return (
    <main className="flex-1 overflow-y-auto slim-scroll bg-[#f6f7f9] pb-20 md:pb-8">
      <div className="max-w-2xl mx-auto px-4 lg:px-6 py-6 space-y-6">
        <header>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Settings</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Control automatic cleanup, display zoom, Recycle Bin, quick responses, privacy, Dual-SIM, and SMS sync.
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
            {allGroupIds.map((catId) => {
              const label = getCategoryLabel(catId, customGroups);
              const currentWindow = getGroupRetentionWindow(settings, catId);
              const expiredHere = expiredCountByGroup[catId] ?? 0;
              const options = catId === 'otp' ? OTP_OPTIONS : GROUP_RETENTION_OPTIONS;
              return (
                <div key={catId} className="px-4 py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{label}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {currentWindow === 'off'
                        ? 'Messages kept until you delete them.'
                        : expiredHere > 0
                        ? `${expiredHere} expired message${expiredHere === 1 ? '' : 's'} ready to remove.`
                        : `Deletes incoming messages after ${RETENTION_WINDOW_LABELS[currentWindow]}.`}
                    </div>
                  </div>
                  <select
                    aria-label={`Auto-delete ${label} messages after`}
                    value={currentWindow}
                    onChange={(e) =>
                      onUpdateSettings(
                        setGroupRetentionWindow(settings, catId, e.target.value as RetentionWindow)
                      )
                    }
                    className="w-36 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700 cursor-pointer shrink-0"
                  >
                    {options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt === 'off' ? 'Never' : `After ${RETENTION_WINDOW_LABELS[opt]}`}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>

          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500">
            Starred messages are always kept. Removes expired messages inside Postline only — your phone&apos;s carrier SMS store is untouched.
          </div>
        </section>

        {/* Display & Zoom */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <ZoomIn className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">Display &amp; zoom</h2>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, uiScale: DEFAULT_UI_SCALE })}
              disabled={clampUiScale(settings.uiScale) === DEFAULT_UI_SCALE}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 disabled:opacity-45 disabled:hover:bg-slate-100 text-slate-800 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default"
            >
              Reset
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            <div className="px-4 py-3.5 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900">Text &amp; screen size</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Scale messages, buttons, and layout across the app.
                  </div>
                </div>
                <span className="text-sm font-semibold text-teal-700 tabular-nums shrink-0">
                  {formatZoomPercent(settings.uiScale)}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-label="Zoom out"
                  disabled={clampUiScale(settings.uiScale) <= MIN_UI_SCALE}
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      uiScale: clampUiScale(settings.uiScale - UI_SCALE_STEP),
                    })
                  }
                  className="h-8 w-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center text-slate-700 cursor-pointer shrink-0"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <input
                  type="range"
                  aria-label="Text and screen zoom level"
                  min={MIN_UI_SCALE}
                  max={MAX_UI_SCALE}
                  step={UI_SCALE_STEP}
                  value={clampUiScale(settings.uiScale)}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      uiScale: clampUiScale(Number(e.target.value)),
                    })
                  }
                  className="flex-1 accent-teal-700 cursor-pointer"
                />
                <button
                  type="button"
                  aria-label="Zoom in"
                  disabled={clampUiScale(settings.uiScale) >= MAX_UI_SCALE}
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      uiScale: clampUiScale(settings.uiScale + UI_SCALE_STEP),
                    })
                  }
                  className="h-8 w-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center text-slate-700 cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2.5 flex items-center justify-between gap-2">
                <p className="text-sm text-slate-800">
                  Your messages and screen scale smoothly.
                </p>
                <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                  {formatZoomPercent(settings.uiScale)}
                </span>
              </div>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">Pinch to zoom</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Pinch out with two fingers anywhere to make text larger, or pinch in to make it smaller.
                </div>
              </div>
              <ToggleSwitch
                checked={settings.pinchZoomEnabled}
                label="Pinch to zoom"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    pinchZoomEnabled: !settings.pinchZoomEnabled,
                  })
                }
              />
            </div>

            <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">Appearance</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Choose Light, Dark, or follow your device theme.
                </div>
              </div>
              <div
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100"
                role="radiogroup"
                aria-label="Theme mode"
              >
                {(
                  [
                    { id: 'light', label: 'Light', icon: Sun },
                    { id: 'dark', label: 'Dark', icon: Moon },
                    { id: 'system', label: 'Auto', icon: Monitor },
                  ] as Array<{ id: ThemeMode; label: string; icon: typeof Sun }>
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = (settings.themeMode ?? 'light') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          themeMode: opt.id,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Recycle Bin */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Trash2 className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">Recycle Bin</h2>
            </div>
            <button
              type="button"
              onClick={onOpenRecycleBin}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold cursor-pointer"
            >
              Open bin{trashCount > 0 ? ` (${trashCount})` : ''}
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">Keep deleted messages</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Deleted conversations and messages move to the Recycle Bin before permanent removal.
                </div>
              </div>
              <ToggleSwitch
                checked={settings.trashEnabled}
                label="Keep deleted messages in Recycle Bin"
                onClick={() => onUpdateSettings({ ...settings, trashEnabled: !settings.trashEnabled })}
              />
            </div>
            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">Keep items for</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Items older than this are automatically cleared.
                </div>
              </div>
              <select
                aria-label="Keep Recycle Bin items for"
                value={settings.trashRetentionDays}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    trashRetentionDays: Number(e.target.value) as TrashRetentionDays,
                  })
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700 cursor-pointer shrink-0"
              >
                {TRASH_DAYS_OPTIONS.map((days) => (
                  <option key={days} value={days}>
                    {days} days
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Quick Responses */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <MessageSquareText className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">Quick responses</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingQrId(null);
                setQrTitle('');
                setQrText('');
                setShowQrForm((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add template
            </button>
          </div>

          {showQrForm && (
            <form onSubmit={handleSaveQr} className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 space-y-2.5">
              <input
                type="text"
                value={qrTitle}
                onChange={(e) => setQrTitle(e.target.value)}
                placeholder="Short label (e.g. Running late)"
                aria-label="Quick response label"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
              <textarea
                rows={2}
                value={qrText}
                onChange={(e) => setQrText(e.target.value)}
                placeholder="Message text to insert when tapped..."
                aria-label="Quick response message text"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700 resize-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={resetQrForm}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                >
                  {editingQrId ? 'Save changes' : 'Save template'}
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-100">
            {quickResponses.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                No templates yet. Add reusable phrases for one-tap replies.
              </div>
            ) : (
              quickResponses.map((qr) => (
                <div key={qr.id} className="px-4 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{qr.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5 break-words">{qr.text}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingQrId(qr.id);
                        setQrTitle(qr.title);
                        setQrText(qr.text);
                        setShowQrForm(true);
                      }}
                      aria-label={`Edit ${qr.title}`}
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteQuickResponse(qr.id)}
                      aria-label={`Delete ${qr.title}`}
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Privacy, Media & Notifications */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">Privacy, media &amp; notifications</h2>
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
              <ToggleSwitch
                checked={privacySettings.incognitoRead}
                label="Incognito read receipts"
                onClick={onToggleIncognito}
              />
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0 flex items-start gap-2.5">
                <ImageIcon className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="text-sm font-medium text-slate-900">Strip photo location data</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Remove embedded GPS and camera details before sending photos.
                  </div>
                </div>
              </div>
              <ToggleSwitch
                checked={settings.stripImageLocation}
                label="Strip photo location data"
                onClick={() =>
                  onUpdateSettings({ ...settings, stripImageLocation: !settings.stripImageLocation })
                }
              />
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0 flex items-start gap-2.5">
                <Link2 className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="text-sm font-medium text-slate-900">Show link previews</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Fetch title and thumbnail cards for safe web links inside messages.
                  </div>
                </div>
              </div>
              <ToggleSwitch
                checked={settings.linkPreviewsEnabled}
                label="Show link previews"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    linkPreviewsEnabled: !settings.linkPreviewsEnabled,
                  })
                }
              />
            </div>

            {settings.linkPreviewsEnabled && (
              <div className="px-4 py-3.5 flex items-center justify-between gap-4 pl-10">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900">Contacts only</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Skip automatic link previews for unknown senders and promo/spam tabs.
                  </div>
                </div>
                <ToggleSwitch
                  checked={settings.linkPreviewsContactsOnly}
                  label="Link previews for contacts only"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      linkPreviewsContactsOnly: !settings.linkPreviewsContactsOnly,
                    })
                  }
                />
              </div>
            )}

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
              <ToggleSwitch
                checked={privacySettings.autoBlockSpammers}
                label="Auto-block spam callers"
                onClick={onToggleAutoBlock}
              />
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
                  <div className="text-sm font-medium text-slate-900">Notification bar alerts</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {notifPermission === 'granted'
                      ? 'System alerts enabled for incoming messages and calls.'
                      : notifPermission === 'denied'
                      ? 'Blocked in system settings — allow Postline notifications to see alerts.'
                      : notifPermission === 'unsupported'
                      ? 'System notifications unavailable here — in-app popups still work.'
                      : 'Allow alerts so messages show in your notification bar and popup.'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {notifPermission === 'default' && (
                  <button
                    type="button"
                    onClick={() => void handleEnableNotifications()}
                    className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Enable
                  </button>
                )}
                {notifPermission !== 'default' && (
                  <span
                    className={`text-xs font-semibold capitalize ${
                      notifPermission === 'granted' ? 'text-teal-700' : 'text-slate-500'
                    }`}
                  >
                    {notifPermission === 'granted' ? 'On' : notifPermission}
                  </span>
                )}
              </div>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">Heads-up message popup</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Slide a tap-to-open preview banner down at the top when a new message arrives.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.messagePopupsEnabled}
                aria-label="Toggle heads-up message popup"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    messagePopupsEnabled: !settings.messagePopupsEnabled,
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                  settings.messagePopupsEnabled ? 'bg-teal-700' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    settings.messagePopupsEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">Message alert sound</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Play a soft chime when a new message arrives while Postline is open.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.messageSoundEnabled}
                aria-label="Toggle message alert sound"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    messageSoundEnabled: !settings.messageSoundEnabled,
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                  settings.messageSoundEnabled ? 'bg-teal-700' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    settings.messageSoundEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">Test message alert</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Send a sample notification banner, sound, and status bar alert right now.
                </div>
              </div>
              <button
                type="button"
                onClick={onSendTestNotification}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                Send test
              </button>
            </div>
          </div>
        </section>

        {/* Android Dual-SIM & SMS Sync (native Android only) */}
        {nativeAndroid && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center gap-2.5">
              <Smartphone className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">Dual-SIM &amp; Android SMS sync</h2>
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
                      Set Postline as default so incoming texts save directly and deletions can sync to Android.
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

              <div className="px-4 py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900">Also delete from carrier SMS</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {isDefaultSms
                      ? 'When permanently deleting a message or thread, remove it from Android SMS storage too.'
                      : 'Requires Postline to be set as your Default SMS app.'}
                  </div>
                </div>
                <ToggleSwitch
                  checked={settings.deleteFromCarrierSms}
                  label="Also delete from carrier SMS"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      deleteFromCarrierSms: !settings.deleteFromCarrierSms,
                    })
                  }
                />
              </div>

              {activeSims.length > 0 && (
                <>
                  <div className="px-4 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900">Default SIM for SMS</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Choose which SIM card sends replies unless overridden inside a chat.
                      </div>
                    </div>
                    <select
                      aria-label="Default SIM for SMS"
                      value={settings.defaultSimId ?? ''}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          defaultSimId: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 cursor-pointer shrink-0"
                    >
                      <option value="">System default</option>
                      {activeSims.map((sim) => (
                        <option key={sim.subscriptionId} value={sim.subscriptionId}>
                          SIM {sim.slotIndex + 1} · {sim.carrierName || sim.displayName}
                        </option>
                      ))}
                    </select>
                  </div>

                  {activeSims.map((sim) => {
                    const muted = settings.mutedSimIds.includes(sim.subscriptionId);
                    return (
                      <div key={`mute-${sim.subscriptionId}`} className="px-4 py-3.5 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900">
                            Mute alerts for SIM {sim.slotIndex + 1}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 truncate">
                            {sim.carrierName || sim.displayName}
                            {sim.phoneNumber ? ` · ${sim.phoneNumber}` : ''}
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={muted}
                          label={`Mute SIM ${sim.slotIndex + 1}`}
                          onClick={() => toggleMutedSim(sim.subscriptionId)}
                        />
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </section>
        )}

        {/* Permissions Guide */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">Permissions guide</h2>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            <div className="px-4 py-3 flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-900">SMS (Read, Receive, Send)</div>
                <div className="text-slate-500 mt-0.5">Syncs carrier text messages and lets you reply from Postline.</div>
              </div>
              <span className="text-[11px] font-semibold text-teal-700 shrink-0">Core</span>
            </div>
            <div className="px-4 py-3 flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-900">Contacts</div>
                <div className="text-slate-500 mt-0.5">Matches sender names, builds Favorites, and enables quick lookup.</div>
              </div>
              <span className="text-[11px] font-medium text-slate-500 shrink-0">Optional</span>
            </div>
            <div className="px-4 py-3 flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-900">Camera &amp; Microphone</div>
                <div className="text-slate-500 mt-0.5">Used only for voice notes, taking photos, and live audio/video calls.</div>
              </div>
              <span className="text-[11px] font-medium text-slate-500 shrink-0">Optional</span>
            </div>
            <div className="px-4 py-3 flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-900">Location</div>
                <div className="text-slate-500 mt-0.5">Used strictly when you tap Location inside the attachment menu.</div>
              </div>
              <span className="text-[11px] font-medium text-slate-500 shrink-0">Optional</span>
            </div>
            <div className="px-4 py-3 flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-900">Phone State &amp; Call Log</div>
                <div className="text-slate-500 mt-0.5">Detects Dual-SIM cards and displays recent device call history.</div>
              </div>
              <span className="text-[11px] font-medium text-slate-500 shrink-0">Optional</span>
            </div>
          </div>
        </section>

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

        {/* Encrypted Backup & Restore */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">Backup &amp; restore</h2>
          </div>
          <div className="divide-y divide-slate-100">
            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">Encrypted local backup</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Save all chats, custom groups, rules, and Recycle Bin in a password-protected .postline file.
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenExportBackup}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export
              </button>
            </div>
            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">Restore from file</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Import a previously saved encrypted Postline backup.
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenImportBackup}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Restore
              </button>
            </div>
          </div>
        </section>

        {/* About Postline */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center gap-2.5">
            <Info className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">About Postline</h2>
          </div>
          <div className="px-4 py-3.5 space-y-1.5 text-xs text-slate-600">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-900">Version</span>
              <span className="font-mono tabular-nums text-slate-500">1.3.0</span>
            </div>
            <p className="leading-relaxed pt-1">
              Postline keeps your messages, rules, Recycle Bin, quick responses, and contacts stored locally on your device. Live internet chats support end-to-end encryption, and photo location metadata is stripped before sharing by default.
            </p>
            <p className="text-[11px] text-slate-400 pt-1">
              Built with React, TypeScript, Tailwind CSS, Capacitor, Lucide Icons, and WebRTC.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
