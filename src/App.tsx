import { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { InboxView } from './components/InboxView';
import type { CategoryFilter } from './components/InboxView';
import { CallsView } from './components/CallsView';
import { CallModal } from './components/CallModal';
import { RulesView } from './components/RulesView';
import { SettingsView } from './components/SettingsView';
import { InstallModal } from './components/InstallModal';
import { SimulateMessageModal } from './components/SimulateMessageModal';
import { NewMessageModal } from './components/NewMessageModal';
import { AccountModal } from './components/AccountModal';
import { IncomingCallModal } from './components/IncomingCallModal';
import { PrivacyLockModal } from './components/PrivacyLockModal';
import { SafetyNumberModal } from './components/SafetyNumberModal';
import { RecycleBinModal } from './components/RecycleBinModal';
import { ContactsModal } from './components/ContactsModal';
import { ManageGroupsModal } from './components/ManageGroupsModal';
import { MessagePopupBanner } from './components/MessagePopupBanner';
import type { MessagePopupData } from './components/MessagePopupBanner';
import { BackupRestoreModal } from './components/BackupRestoreModal';
import { extractOtpFromText } from './utils/searchFilters';
import type { PostlineBackupPayload } from './utils/backupCrypto';
import { ErrorBoundary } from './components/ErrorBoundary';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePinchZoom } from './hooks/usePinchZoom';
import { useCallPresence } from './hooks/useCallPresence';
import type { IncomingLiveChatMessage } from './hooks/useCallPresence';
import { ZoomIn } from 'lucide-react';
import { formatZoomPercent } from './utils/uiZoom';
import { INITIAL_CUSTOM_RULES, buildSeedThreads } from './data/seedData';
import { classifyMessage, getCategoryLabel, senderMatchesPattern, upsertSenderAutoRouteRule } from './utils/classifier';
import {
  createCustomGroup,
  removeCustomGroup,
  renameCustomGroup,
  validateGroupName,
} from './utils/customGroups';
import { evaluateCallerRisk } from './utils/callerId';
import {
  getNotificationPermissionStateAsync,
  playMessageChime,
  requestNotificationPermission,
  showBackgroundNotification,
  showIncomingSystemNotification,
} from './utils/notifications';
import { reclassifyThreads } from './utils/threadHelpers';
import {
  DEFAULT_APP_SETTINGS,
  RETENTION_WINDOW_MS,
  applyRetentionSettings,
  getDueScheduledMessages,
  pruneExpiredOtps,
  toggleReaction,
} from './utils/messagingHelpers';
import {
  DEFAULT_QUICK_RESPONSES,
  pruneExpiredTrash,
} from './utils/samsungFeatures';
import { buildCallRoomId, formatCallDuration, parseCallDeepLink } from './utils/callHelpers';
import {
  buildCallRoomFromPhone,
  formatPhoneDisplay,
  isValidPhoneNumber,
  normalizePhoneNumber,
} from './utils/phoneHelpers';
import {
  clearNativeNotification,
  consumePendingNotificationTap,
  deleteNativeSmsMessage,
  deleteNativeSmsThread,
  getActiveSims,
  getSmsPermissionStatus,
  isNativeAndroid,
  listenForIncomingSms,
  listenForNotificationInlineReply,
  listenForNotificationMarkRead,
  listenForNotificationTaps,
  listenForSmsInboxChanges,
  readAllNativeSmsInbox,
  readNativeSmsInbox,
  requestDefaultSmsRole,
  requestSmsPermissions,
  sendNativeSms,
  setNativeActiveConversation,
} from './native/smsBridge';
import {
  isDuplicateIncomingSms,
  mapNativeSmsToThreads,
  mergeNativeSmsIntoThreads,
  normalizeHandleKey,
} from './native/smsMapper';
import type { NativeSmsRecord } from './native/smsMapper';
import type {
  AppSettings,
  AppView,
  BlockedNumberEntry,
  CallLogEntry,
  CallMode,
  CallSessionTarget,
  ChatMessage,
  ClassificationRule,
  MessageAttachment,
  MessageCategory,
  MessageChannel,
  MessageReplyRef,
  MessageThread,
  PrivacySettings,
  QuickResponse,
  ScheduledMessage,
  SimSubscription,
  TrashEntry,
  UserProfile,
  CustomGroup,
  CustomGroupId,
} from './types';

const STORAGE_KEYS = {
  threads: 'postline_threads_v1',
  rules: 'postline_rules_v1',
  customGroups: 'postline_custom_groups_v1',
  calls: 'postline_calls_v1',
  profile: 'postline_profile_v1',
  scheduled: 'postline_scheduled_v1',
  blocked: 'postline_blocked_v1',
  privacy: 'postline_privacy_v1',
  settings: 'postline_settings_v1',
  trash: 'postline_trash_v1',
  quickResponses: 'postline_quick_responses_v1',
  favorites: 'postline_favorites_v1',
  smsSynced: 'postline_sms_synced_v1',
  smsFullHistorySynced: 'postline_sms_full_history_v1',
};

const DEFAULT_PRIVACY: PrivacySettings = {
  incognitoRead: false,
  autoBlockSpammers: true,
  lockedCategories: [],
};

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed === null || parsed === undefined) return fallback;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

function hydrateAppSettings(stored: Partial<AppSettings> | null | undefined): AppSettings {
  const base = stored ?? {};
  const legacyGroupOverrides: Record<string, AppSettings['otpAutoDelete']> = {};
  if (base.otpAutoDelete) legacyGroupOverrides.otp = base.otpAutoDelete;
  if (base.promoAutoDelete) legacyGroupOverrides.promo = base.promoAutoDelete;
  if (base.spamAutoDelete) legacyGroupOverrides.spam = base.spamAutoDelete;
  return {
    ...DEFAULT_APP_SETTINGS,
    ...base,
    groupAutoDelete: {
      ...DEFAULT_APP_SETTINGS.groupAutoDelete,
      ...legacyGroupOverrides,
      ...(base.groupAutoDelete ?? {}),
    },
  };
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('inbox');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [rules, setRules] = useState<ClassificationRule[]>(() => {
    const loaded = loadFromStorage<ClassificationRule[]>(STORAGE_KEYS.rules, INITIAL_CUSTOM_RULES);
    return Array.isArray(loaded) && loaded.length > 0 ? loaded : INITIAL_CUSTOM_RULES;
  });
  const [appSettings, setAppSettings] = useState<AppSettings>(() =>
    hydrateAppSettings(loadFromStorage<Partial<AppSettings>>(STORAGE_KEYS.settings, DEFAULT_APP_SETTINGS))
  );
  const handleCommitUiScale = useCallback((nextScale: number) => {
    setAppSettings((prev) => (prev.uiScale === nextScale ? prev : { ...prev, uiScale: nextScale }));
  }, []);
  const {
    displayScale: activeUiScale,
    indicatorVisible: zoomIndicatorVisible,
    resetZoom,
  } = usePinchZoom({
    scale: appSettings.uiScale,
    enabled: appSettings.pinchZoomEnabled,
    onCommitScale: handleCommitUiScale,
  });
  const [threads, setThreads] = useState<MessageThread[]>(() => {
    const initialSettings = hydrateAppSettings(
      loadFromStorage<Partial<AppSettings>>(STORAGE_KEYS.settings, DEFAULT_APP_SETTINGS)
    );
    const stored = loadFromStorage<MessageThread[] | null>(STORAGE_KEYS.threads, null);
    const base =
      Array.isArray(stored) && stored.length > 0 ? stored : buildSeedThreads(INITIAL_CUSTOM_RULES);
    return applyRetentionSettings(base, initialSettings).threads;
  });
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(() => {
    const stored = loadFromStorage<MessageThread[] | null>(STORAGE_KEYS.threads, null);
    return Array.isArray(stored) && stored.length > 0 ? stored[0].id : 't-mom';
  });
  const [callHistory, setCallHistory] = useState<CallLogEntry[]>(() => {
    const loaded = loadFromStorage<CallLogEntry[]>(STORAGE_KEYS.calls, []);
    return Array.isArray(loaded) ? loaded : [];
  });
  const [scheduledMessages, setScheduledMessages] = useState<ScheduledMessage[]>(() => {
    const loaded = loadFromStorage<ScheduledMessage[]>(STORAGE_KEYS.scheduled, []);
    return Array.isArray(loaded) ? loaded : [];
  });
  const [userProfile, setUserProfile] = useState<UserProfile | null>(() =>
    loadFromStorage<UserProfile | null>(STORAGE_KEYS.profile, null)
  );
  const [activeCall, setActiveCall] = useState<CallSessionTarget | null>(() => {
    const link = parseCallDeepLink(window.location.search);
    if (!link) return null;
    return {
      roomId: link.roomId,
      peerName: `Room ${link.roomId}`,
      mode: link.mode,
    };
  });
  const callDirectionRef = useRef<'outgoing' | 'joined'>(
    parseCallDeepLink(window.location.search) ? 'joined' : 'outgoing'
  );
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showSimulator, setShowSimulator] = useState(false);
  const [showNewMessage, setShowNewMessage] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showRecycleBin, setShowRecycleBin] = useState(false);
  const [showContactsModal, setShowContactsModal] = useState(false);
  const [showManageGroups, setShowManageGroups] = useState(false);
  const [customGroups, setCustomGroups] = useState<CustomGroup[]>(() => {
    const loaded = loadFromStorage<CustomGroup[]>(STORAGE_KEYS.customGroups, []);
    return Array.isArray(loaded) ? loaded : [];
  });
  const [trash, setTrash] = useState<TrashEntry[]>(() => {
    const initialSettings = hydrateAppSettings(
      loadFromStorage<Partial<AppSettings>>(STORAGE_KEYS.settings, DEFAULT_APP_SETTINGS)
    );
    const loaded = loadFromStorage<TrashEntry[]>(STORAGE_KEYS.trash, []);
    return Array.isArray(loaded)
      ? pruneExpiredTrash(loaded, initialSettings.trashRetentionDays)
      : [];
  });
  const [quickResponses, setQuickResponses] = useState<QuickResponse[]>(() => {
    const loaded = loadFromStorage<QuickResponse[] | null>(STORAGE_KEYS.quickResponses, null);
    return Array.isArray(loaded) ? loaded : DEFAULT_QUICK_RESPONSES;
  });
  const [favoriteContactKeys, setFavoriteContactKeys] = useState<string[]>(() => {
    const loaded = loadFromStorage<string[]>(STORAGE_KEYS.favorites, []);
    return Array.isArray(loaded) ? loaded : [];
  });
  const [activeSims, setActiveSims] = useState<SimSubscription[]>([]);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [navReArmTick, setNavReArmTick] = useState(0);
  const [blockedNumbers, setBlockedNumbers] = useState<BlockedNumberEntry[]>(() => {
    const loaded = loadFromStorage<BlockedNumberEntry[]>(STORAGE_KEYS.blocked, []);
    return Array.isArray(loaded) ? loaded : [];
  });
  const [privacySettings, setPrivacySettings] = useState<PrivacySettings>(() => ({
    ...DEFAULT_PRIVACY,
    ...loadFromStorage<Partial<PrivacySettings>>(STORAGE_KEYS.privacy, DEFAULT_PRIVACY),
  }));
  const [unlockedCategories, setUnlockedCategories] = useState<MessageCategory[]>([]);
  const [privacyModalMode, setPrivacyModalMode] = useState<'manage' | 'unlock' | null>(null);
  const [pendingUnlockCategory, setPendingUnlockCategory] = useState<MessageCategory | null>(null);
  const [safetyNumberTarget, setSafetyNumberTarget] = useState<{
    name: string;
    phone: string;
    peerPublicKeyJwk: JsonWebKey | null;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [messagePopup, setMessagePopup] = useState<MessagePopupData | null>(null);
  const [backupModalMode, setBackupModalMode] = useState<'export' | 'import' | null>(null);
  const [nativeAndroid] = useState<boolean>(() => isNativeAndroid());
  const [smsSyncing, setSmsSyncing] = useState(false);
  const [smsPermissionGranted, setSmsPermissionGranted] = useState(false);
  const [smsSynced, setSmsSynced] = useState<boolean>(() =>
    loadFromStorage<boolean>(STORAGE_KEYS.smsSynced, false)
  );
  const [smsFullHistorySynced, setSmsFullHistorySynced] = useState<boolean>(() =>
    loadFromStorage<boolean>(STORAGE_KEYS.smsFullHistorySynced, false)
  );
  const [smsSyncProgress, setSmsSyncProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [isDefaultSms, setIsDefaultSms] = useState(false);
  const smsSyncedRef = useRef(smsSynced);
  const smsFullHistorySyncedRef = useRef(smsFullHistorySynced);
  const smsSyncInFlightRef = useRef(false);
  const smsGrantedRef = useRef(smsPermissionGranted);
  const rulesRef = useRef(rules);
  const privacyRef = useRef(privacySettings);
  const blockedRef = useRef(blockedNumbers);
  const inboxOverlayCloserRef = useRef<(() => boolean) | null>(null);
  const backHandlerRef = useRef<() => boolean>(() => false);
  const historyGuardPushedRef = useRef(false);
  const ignoreNextPopStateRef = useRef(false);
  const registerInboxOverlayCloser = useCallback((closer: (() => boolean) | null) => {
    inboxOverlayCloserRef.current = closer;
  }, []);

  useEffect(() => {
    smsSyncedRef.current = smsSynced;
    try {
      window.localStorage.setItem(STORAGE_KEYS.smsSynced, JSON.stringify(smsSynced));
    } catch {
      // Ignore storage errors
    }
  }, [smsSynced]);

  useEffect(() => {
    smsFullHistorySyncedRef.current = smsFullHistorySynced;
    try {
      window.localStorage.setItem(STORAGE_KEYS.smsFullHistorySynced, JSON.stringify(smsFullHistorySynced));
    } catch {
      // Ignore storage errors
    }
  }, [smsFullHistorySynced]);

  useEffect(() => {
    smsGrantedRef.current = smsPermissionGranted;
  }, [smsPermissionGranted]);

  useEffect(() => {
    privacyRef.current = privacySettings;
  }, [privacySettings]);

  useEffect(() => {
    blockedRef.current = blockedNumbers;
  }, [blockedNumbers]);

  useEffect(() => {
    rulesRef.current = rules;
  }, [rules]);

  useEffect(() => {
    try {
      if (userProfile) {
        window.localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(userProfile));
      } else {
        window.localStorage.removeItem(STORAGE_KEYS.profile);
      }
    } catch {
      // Ignore storage errors
    }
  }, [userProfile]);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const isOnline = useOnlineStatus();

  const selectedThreadIdRef = useRef<string | null>(selectedThreadId);
  const activeViewRef = useRef<AppView>(activeView);
  const threadsRef = useRef<MessageThread[]>(threads);

  useEffect(() => {
    selectedThreadIdRef.current = selectedThreadId;
    activeViewRef.current = activeView;
    threadsRef.current = threads;
  }, [selectedThreadId, activeView, threads]);

  const currentActorId = userProfile ? `me-${userProfile.phone.replace(/\D/g, '')}` : 'me';

  const presence = useCallPresence({
    profile: userProfile,
    onCallDeclined: ({ byName }) => {
      setToastMessage(`${byName} declined the call`);
      window.setTimeout(() => {
        setToastMessage((prev) => (prev === `${byName} declined the call` ? null : prev));
      }, 3200);
    },
    onIncomingChat: (incoming: IncomingLiveChatMessage) => {
      const senderKey = normalizeHandleKey(incoming.fromPhone);
      const cls = classifyMessage({
        senderName: incoming.fromName,
        senderHandle: incoming.fromPhone,
        text: incoming.text,
        customRules: rulesRef.current,
      });
      const newMsg = {
        id: incoming.id,
        text: incoming.text,
        timestamp: incoming.timestamp,
        direction: 'incoming' as const,
        channel: 'chat' as const,
        e2ee: incoming.e2ee,
        meta: incoming.text ? cls.meta : undefined,
        replyTo: incoming.replyTo,
        attachment: incoming.attachment,
      };

      const existing = threadsRef.current.find((t) => normalizeHandleKey(t.senderHandle) === senderKey);
      const isCurrentlyOpen =
        activeViewRef.current === 'inbox' && existing && selectedThreadIdRef.current === existing.id;

      setThreads((prev) => {
        const idx = prev.findIndex((t) => normalizeHandleKey(t.senderHandle) === senderKey);
        if (idx >= 0) {
          return prev.map((t, i) => {
            if (i !== idx) return t;
            if (t.messages.some((m) => m.id === incoming.id)) return t;
            const hasRuleMatch = Boolean(cls.meta.matchedRuleId);
            return {
              ...t,
              senderName: t.senderName || incoming.fromName,
              channel: 'chat',
              archived: false,
              category: hasRuleMatch ? cls.category : t.category,
              categoryLockedByRule: hasRuleMatch || t.categoryLockedByRule,
              classificationReason: hasRuleMatch ? cls.meta.reason : t.classificationReason,
              unreadCount: isCurrentlyOpen ? 0 : t.unreadCount + 1,
              messages: [...t.messages, newMsg],
            };
          });
        }
        const created: MessageThread = {
          id: `t-live-${Date.now()}`,
          senderName: incoming.fromName,
          senderHandle: incoming.fromPhone,
          channel: 'chat',
          category: cls.meta.matchedRuleId
            ? cls.category
            : incoming.text
            ? cls.category
            : 'friends',
          categoryLockedByRule: Boolean(cls.meta.matchedRuleId),
          classificationReason: cls.meta.matchedRuleId
            ? cls.meta.reason
            : 'Live Postline internet chat',
          unreadCount: 1,
          messages: [newMsg],
        };
        return [created, ...prev];
      });

      if (isCurrentlyOpen && (typeof document === 'undefined' || !document.hidden)) {
        if (!privacyRef.current.incognitoRead) {
          presence.sendChatRead(incoming.fromPhone, incoming.timestamp);
        }
      } else {
        const previewText =
          incoming.text || (incoming.attachment?.type === 'audio' ? 'Voice note' : 'Photo');
        const isMuted = Boolean(existing?.muted);
        const catForPrivacy = existing?.category ?? cls.category;
        const isLockedCat =
          privacyRef.current.lockedCategories.includes(catForPrivacy) &&
          Boolean(privacyRef.current.pinHash);

        if (!isMuted) {
          if (appSettingsRef.current.messagePopupsEnabled) {
            setMessagePopup({
              id: `popup-chat-${incoming.id}`,
              senderName: incoming.fromName,
              senderHandle: incoming.fromPhone,
              channel: 'chat',
              category: catForPrivacy,
              avatarUrl: existing?.avatarUrl,
              preview: previewText,
              hiddenPreview: isLockedCat,
              otpCode: isLockedCat ? undefined : extractOtpFromText(previewText),
              timestamp: incoming.timestamp,
            });
          }
          if (appSettingsRef.current.messageSoundEnabled) {
            playMessageChime();
          }
          if (nativeAndroid || (typeof document !== 'undefined' && document.hidden)) {
            void showIncomingSystemNotification({
              senderName: incoming.fromName,
              senderHandle: incoming.fromPhone,
              body: isLockedCat ? 'New private message' : previewText,
              channel: 'chat',
              tag: `chat-${senderKey}`,
              timestamp: incoming.timestamp,
              onClick: () => openConversationFromNotification(incoming.fromPhone),
            });
          }
        }
      }
    },
    onChatSent: ({ messageId, status }) => {
      setThreads((prev) =>
        prev.map((t) => ({
          ...t,
          messages: t.messages.map((m) => (m.id === messageId ? { ...m, status } : m)),
        }))
      );
    },
    onChatReact: ({ fromPhoneDigits, messageId, emoji }) => {
      setThreads((prev) =>
        prev.map((t) => {
          if (normalizeHandleKey(t.senderHandle) !== normalizeHandleKey(fromPhoneDigits)) return t;
          return {
            ...t,
            messages: t.messages.map((m) =>
              m.id === messageId
                ? { ...m, reactions: toggleReaction(m.reactions, emoji, fromPhoneDigits) }
                : m
            ),
          };
        })
      );
    },
    onChatRead: ({ fromPhoneDigits, upToTimestamp }) => {
      setThreads((prev) =>
        prev.map((t) => {
          if (normalizeHandleKey(t.senderHandle) !== normalizeHandleKey(fromPhoneDigits)) return t;
          return {
            ...t,
            messages: t.messages.map((m) =>
              m.direction === 'outgoing' && m.channel === 'chat' && m.timestamp <= upToTimestamp
                ? { ...m, status: 'read' }
                : m
            ),
          };
        })
      );
    },
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.threads, JSON.stringify(threads));
    } catch {
      // Ignore storage quota errors
    }
  }, [threads]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.rules, JSON.stringify(rules));
    } catch {
      // Ignore storage quota errors
    }
  }, [rules]);

  const appSettingsRef = useRef(appSettings);

  useEffect(() => {
    appSettingsRef.current = appSettings;
    try {
      window.localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(appSettings));
    } catch {
      // Ignore storage quota errors
    }
    setThreads((prev) => {
      const res = applyRetentionSettings(prev, appSettings);
      return res.totalRemoved > 0 ? res.threads : prev;
    });
  }, [appSettings]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setThreads((prev) => {
        const res = applyRetentionSettings(prev, appSettingsRef.current);
        return res.totalRemoved > 0 ? res.threads : prev;
      });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.calls, JSON.stringify(callHistory));
    } catch {
      // Ignore storage quota errors
    }
  }, [callHistory]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.scheduled, JSON.stringify(scheduledMessages));
    } catch {
      // Ignore storage quota errors
    }
  }, [scheduledMessages]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.blocked, JSON.stringify(blockedNumbers));
    } catch {
      // Ignore storage quota errors
    }
  }, [blockedNumbers]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.privacy, JSON.stringify(privacySettings));
    } catch {
      // Ignore storage quota errors
    }
  }, [privacySettings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.trash, JSON.stringify(trash));
    } catch {
      // Ignore storage quota errors
    }
  }, [trash]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.quickResponses, JSON.stringify(quickResponses));
    } catch {
      // Ignore storage quota errors
    }
  }, [quickResponses]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.customGroups, JSON.stringify(customGroups));
    } catch {
      // Ignore storage quota errors
    }
  }, [customGroups]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favoriteContactKeys));
    } catch {
      // Ignore storage quota errors
    }
  }, [favoriteContactKeys]);

  useEffect(() => {
    setTrash((prev) => {
      const pruned = pruneExpiredTrash(prev, appSettings.trashRetentionDays);
      return pruned.length === prev.length ? prev : pruned;
    });
  }, [appSettings.trashRetentionDays]);

  useEffect(() => {
    if (!nativeAndroid) return;
    void getActiveSims().then((sims) => {
      setActiveSims(sims);
    });
  }, [nativeAndroid, smsPermissionGranted]);

  const openConversationFromNotification = useCallback((senderHandle: string) => {
    const key = normalizeHandleKey(senderHandle);
    const match = threadsRef.current.find((t) => normalizeHandleKey(t.senderHandle) === key);
    if (match) {
      setSelectedThreadId(match.id);
      setCategoryFilter('all');
      setActiveView('inbox');
      setMobileShowDetail(true);
      setThreads((prev) =>
        prev.map((t) => (t.id === match.id ? { ...t, unreadCount: 0 } : t))
      );
      void clearNativeNotification(match.senderHandle);
    } else {
      setActiveView('inbox');
      setMobileShowDetail(false);
    }
  }, []);

  useEffect(() => {
    if (!nativeAndroid) return;
    const curThread = threadsRef.current.find((t) => t.id === selectedThreadId);
    const isViewingThread =
      activeView === 'inbox' &&
      Boolean(curThread) &&
      (typeof window === 'undefined' || window.innerWidth >= 768 || mobileShowDetail);
    const isVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
    void setNativeActiveConversation(isViewingThread ? curThread!.senderHandle : null, isVisible);
    if (isViewingThread && curThread) {
      void clearNativeNotification(curThread.senderHandle);
    }
  }, [nativeAndroid, activeView, selectedThreadId, mobileShowDetail]);

  // Apply Light / Dark / System theme mode to documentElement
  useEffect(() => {
    const mode = appSettings.themeMode ?? 'light';
    const root = document.documentElement;
    const apply = (dark: boolean) => {
      root.classList.toggle('dark', dark);
    };
    if (mode === 'dark') {
      apply(true);
      return;
    }
    if (mode === 'light') {
      apply(false);
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    apply(mq.matches);
    const listener = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, [appSettings.themeMode]);

  const markThreadReadByHandle = useCallback((senderHandle: string) => {
    const key = normalizeHandleKey(senderHandle);
    setThreads((prev) =>
      prev.map((t) =>
        normalizeHandleKey(t.senderHandle) === key ||
        senderMatchesPattern(t.senderName, t.senderHandle, senderHandle)
          ? { ...t, unreadCount: 0 }
          : t
      )
    );
    if (nativeAndroid) {
      void clearNativeNotification(senderHandle);
    }
  }, [nativeAndroid]);

  const buildBackupPayload = useCallback((): PostlineBackupPayload => ({
    version: 1,
    createdAt: Date.now(),
    threads,
    customGroups,
    rules,
    quickResponses,
    scheduledMessages,
    trash,
    settings: appSettings,
    privacy: privacySettings,
    blockedNumbers,
  }), [threads, customGroups, rules, quickResponses, scheduledMessages, trash, appSettings, privacySettings, blockedNumbers]);

  const handleRestoreBackup = useCallback((payload: PostlineBackupPayload) => {
    if (Array.isArray(payload.threads)) setThreads(payload.threads);
    if (Array.isArray(payload.customGroups)) setCustomGroups(payload.customGroups);
    if (Array.isArray(payload.rules)) setRules(payload.rules);
    if (Array.isArray(payload.quickResponses)) setQuickResponses(payload.quickResponses);
    if (Array.isArray(payload.scheduledMessages)) setScheduledMessages(payload.scheduledMessages);
    if (Array.isArray(payload.trash)) setTrash(payload.trash);
    if (payload.settings) {
      setAppSettings(hydrateAppSettings(payload.settings));
    }
    if (payload.privacy) {
      setPrivacySettings({ ...DEFAULT_PRIVACY, ...payload.privacy });
    }
    if (Array.isArray(payload.blockedNumbers)) setBlockedNumbers(payload.blockedNumbers);
  }, []);

  const handleSendTestNotification = () => {
    const sampleThread = threadsRef.current[0];
    const senderName = sampleThread?.senderName || 'Postline';
    const senderHandle = sampleThread?.senderHandle || 'Postline';
    const sampleText = 'Notification alerts are working! Tap to open this conversation.';
    setMessagePopup({
      id: `popup-test-${Date.now()}`,
      senderName,
      senderHandle,
      channel: sampleThread?.channel ?? 'sms',
      category: sampleThread?.category ?? 'friends',
      avatarUrl: sampleThread?.avatarUrl,
      preview: sampleText,
      timestamp: Date.now(),
    });
    if (appSettingsRef.current.messageSoundEnabled) {
      playMessageChime();
    }
    void showIncomingSystemNotification({
      senderName,
      senderHandle,
      body: sampleText,
      channel: sampleThread?.channel ?? 'sms',
      tag: 'postline-test-alert',
      timestamp: Date.now(),
      skipDedup: true,
      onClick: () => openConversationFromNotification(senderHandle),
    });
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  const refreshAndroidSmsSilently = async () => {
    if (!nativeAndroid || !smsGrantedRef.current || smsSyncInFlightRef.current) return;
    if (!smsFullHistorySyncedRef.current) {
      void syncAndroidSms(false);
      return;
    }
    try {
      const rawMessages = await readNativeSmsInbox(250);
      if (rawMessages.length === 0) return;
      setThreads((prev) => {
        const { threads: merged, addedCount } = mergeNativeSmsIntoThreads(
          prev,
          rawMessages,
          rulesRef.current
        );
        if (addedCount === 0) return prev;
        return applyRetentionSettings(merged, appSettingsRef.current).threads;
      });
    } catch {
      // Silent background sync; ignore transient errors
    }
  };

  const syncAndroidSms = async (promptIfNeeded: boolean) => {
    if (!nativeAndroid || smsSyncInFlightRef.current) return;
    smsSyncInFlightRef.current = true;
    setSmsSyncing(true);
    try {
      const status = promptIfNeeded
        ? await requestSmsPermissions()
        : await getSmsPermissionStatus();
      const granted = status?.sms === 'granted';
      setSmsPermissionGranted(granted);
      smsGrantedRef.current = granted;
      setIsDefaultSms(Boolean(status?.isDefaultSmsApp));
      if (!granted) {
        setSmsSynced(false);
        setSmsFullHistorySynced(false);
        if (promptIfNeeded) {
          showToast('Grant SMS permission to load real messages');
        }
        return;
      }

      const rawMessages = await readAllNativeSmsInbox({
        batchSize: 500,
        onProgress: (loaded, total) => {
          setSmsSyncProgress({ loaded, total });
        },
      });

      if (rawMessages.length > 0) {
        if (smsSyncedRef.current && !promptIfNeeded) {
          setThreads((prev) => {
            const { threads: merged, addedCount } = mergeNativeSmsIntoThreads(
              prev,
              rawMessages,
              rulesRef.current
            );
            if (addedCount === 0) return prev;
            return applyRetentionSettings(merged, appSettingsRef.current).threads;
          });
          if (!smsFullHistorySyncedRef.current) {
            showToast(`Synced full history (${rawMessages.length.toLocaleString()} SMS messages)`);
          }
        } else {
          const mapped = applyRetentionSettings(
            mapNativeSmsToThreads(rawMessages, rulesRef.current),
            appSettingsRef.current
          ).threads;
          setThreads(mapped);
          setSelectedThreadId((prev) => (mapped.some((t) => t.id === prev) ? prev : mapped[0]?.id ?? null));
          showToast(`Synced all ${rawMessages.length.toLocaleString()} SMS messages`);
        }
      } else if (promptIfNeeded) {
        showToast('No SMS messages found on device');
      }
      setSmsSynced(true);
      setSmsFullHistorySynced(true);
    } catch (err) {
      if (promptIfNeeded) {
        showToast(err instanceof Error ? err.message : 'Unable to sync Android SMS');
      }
    } finally {
      smsSyncInFlightRef.current = false;
      setSmsSyncing(false);
      setSmsSyncProgress(null);
    }
  };

  const handleRequestDefaultSms = async () => {
    if (!nativeAndroid) return;
    try {
      const granted = await requestDefaultSmsRole();
      setIsDefaultSms(granted);
      showToast(granted ? 'Postline is now your Default SMS app' : 'Default SMS role not changed');
    } catch {
      showToast('Could not open Default SMS prompt');
    }
  };

  useEffect(() => {
    if (!nativeAndroid) return;
    let cleanupSms = () => {};
    let cleanupInbox = () => {};
    void syncAndroidSms(false);
    void listenForIncomingSms((sms: NativeSmsRecord) => {
      setThreads((prev) => {
        if (isDuplicateIncomingSms(prev, sms)) return prev;
        const senderKey = normalizeHandleKey(sms.address);
        const senderName = sms.contactName?.trim() || sms.address;
        const cls = classifyMessage({
          senderName,
          senderHandle: sms.address,
          text: sms.body,
          customRules: rulesRef.current,
        });
        const newMsg = {
          id: `sms-${sms.id}`,
          text: sms.body,
          timestamp: sms.timestamp,
          direction: 'incoming' as const,
          channel: 'sms' as const,
          meta: cls.meta,
        };
        const existingIdx = prev.findIndex((t) => normalizeHandleKey(t.senderHandle) === senderKey);
        if (existingIdx >= 0) {
          return prev.map((t, idx) =>
            idx === existingIdx
              ? {
                  ...t,
                  senderName: sms.contactName?.trim() || t.senderName,
                  archived: false,
                  category: t.categoryLockedByRule ? t.category : cls.category,
                  classificationReason: t.categoryLockedByRule ? t.classificationReason : cls.meta.reason,
                  unreadCount: t.unreadCount + 1,
                  messages: [...t.messages, newMsg],
                }
              : t
          );
        }
        const created: MessageThread = {
          id: `native-live-${Date.now()}`,
          senderName,
          senderHandle: sms.address,
          channel: 'sms',
          category: cls.category,
          categoryLockedByRule: Boolean(cls.meta.matchedRuleId),
          classificationReason: cls.meta.reason,
          unreadCount: 1,
          messages: [newMsg],
        };
        return [created, ...prev];
      });
      const senderKey = normalizeHandleKey(sms.address);
      const existingThread = threadsRef.current.find(
        (t) => normalizeHandleKey(t.senderHandle) === senderKey
      );
      const displayName = sms.contactName?.trim() || existingThread?.senderName || sms.address;
      const isViewingThis =
        activeViewRef.current === 'inbox' &&
        existingThread &&
        selectedThreadIdRef.current === existingThread.id &&
        (typeof document === 'undefined' || !document.hidden) &&
        (typeof window === 'undefined' || window.innerWidth >= 768 || mobileShowDetail);

      if (!existingThread?.muted && !isViewingThis) {
        const catForPrivacy = existingThread?.category ?? 'friends';
        const isLockedCat =
          privacyRef.current.lockedCategories.includes(catForPrivacy) &&
          Boolean(privacyRef.current.pinHash);
        if (appSettingsRef.current.messagePopupsEnabled) {
          setMessagePopup({
            id: `popup-sms-${sms.id}-${sms.timestamp}`,
            senderName: displayName,
            senderHandle: sms.address,
            channel: 'sms',
            category: catForPrivacy,
            avatarUrl: existingThread?.avatarUrl,
            preview: sms.body || 'New SMS message',
            hiddenPreview: isLockedCat,
            otpCode: isLockedCat ? undefined : extractOtpFromText(sms.body || ''),
            timestamp: sms.timestamp,
          });
        }
        if (appSettingsRef.current.messageSoundEnabled) {
          playMessageChime();
        }
      }
    }).then((unsub) => {
      cleanupSms = unsub;
    });

    void listenForSmsInboxChanges(() => {
      void refreshAndroidSmsSilently();
    }).then((unsub) => {
      cleanupInbox = unsub;
    });

    let cleanupNotifTap = () => {};
    let cleanupNotifMarkRead = () => {};
    let cleanupNotifInlineReply = () => {};

    void listenForNotificationTaps(({ senderHandle }) => {
      if (senderHandle) {
        openConversationFromNotification(senderHandle);
      }
    }).then((unsub) => {
      cleanupNotifTap = unsub;
    });

    void listenForNotificationMarkRead(({ senderHandle }) => {
      if (senderHandle) {
        markThreadReadByHandle(senderHandle);
      }
    }).then((unsub) => {
      cleanupNotifMarkRead = unsub;
    });

    void listenForNotificationInlineReply(({ senderHandle, channel, text }) => {
      if (!senderHandle || !text.trim()) return;
      const now = Date.now();
      const key = normalizeHandleKey(senderHandle);
      setThreads((prev) =>
        prev.map((t) => {
          if (
            normalizeHandleKey(t.senderHandle) !== key &&
            !senderMatchesPattern(t.senderName, t.senderHandle, senderHandle)
          ) {
            return t;
          }
          return {
            ...t,
            unreadCount: 0,
            messages: [
              ...t.messages,
              {
                id: `reply-notif-${now}`,
                text: text.trim(),
                timestamp: now,
                direction: 'outgoing',
                channel,
                status: 'sent',
              },
            ],
          };
        })
      );
      if (channel === 'chat') {
        openConversationFromNotification(senderHandle);
      }
    }).then((unsub) => {
      cleanupNotifInlineReply = unsub;
    });

    void consumePendingNotificationTap().then((pending) => {
      if (pending?.senderHandle) {
        openConversationFromNotification(pending.senderHandle);
      }
    });

    // Politely prompt for POST_NOTIFICATIONS on Android 13+ so message alerts work immediately
    void getNotificationPermissionStateAsync().then((state) => {
      if (state === 'default') {
        void requestNotificationPermission();
      }
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshAndroidSmsSilently();
      }
      const curThread = threadsRef.current.find((t) => t.id === selectedThreadIdRef.current);
      const isViewingThread =
        activeViewRef.current === 'inbox' &&
        Boolean(curThread) &&
        (window.innerWidth >= 768 || mobileShowDetail);
      void setNativeActiveConversation(
        isViewingThread ? curThread!.senderHandle : null,
        document.visibilityState === 'visible'
      );
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cleanupSms();
      cleanupInbox();
      cleanupNotifTap();
      cleanupNotifMarkRead();
      cleanupNotifInlineReply();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [nativeAndroid]);

  const handleSelectThread = (id: string | null) => {
    setSelectedThreadId(id);
    if (!id) return;
    const target = threads.find((t) => t.id === id);
    if (
      target &&
      target.unreadCount > 0 &&
      userProfile &&
      !privacyRef.current.incognitoRead &&
      isValidPhoneNumber(target.senderHandle)
    ) {
      const latestIncoming = [...target.messages].reverse().find((m) => m.direction === 'incoming');
      if (latestIncoming) {
        presence.sendChatRead(target.senderHandle, latestIncoming.timestamp);
      }
    }
    setThreads((prev) =>
      prev.map((t) => (t.id === id && t.unreadCount > 0 ? { ...t, unreadCount: 0 } : t))
    );
  };

  const handleSendReply = (
    threadId: string,
    text: string,
    channel: MessageChannel,
    options?: {
      replyTo?: MessageReplyRef;
      attachment?: MessageAttachment;
      subscriptionId?: number | null;
    }
  ) => {
    const target = threadsRef.current.find((t) => t.id === threadId);
    const messageId = `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const timestamp = Date.now();
    const resolvedSimId =
      channel === 'sms'
        ? options?.subscriptionId ?? appSettingsRef.current.defaultSimId ?? undefined
        : undefined;
    const matchedSim =
      typeof resolvedSimId === 'number'
        ? activeSims.find((s) => s.subscriptionId === resolvedSimId)
        : undefined;
    const shouldRelayChat =
      channel === 'chat' && Boolean(target && userProfile && isValidPhoneNumber(target.senderHandle));
    const initialStatus: 'sent' | 'delivered' = shouldRelayChat ? 'sent' : 'delivered';

    if (nativeAndroid && channel === 'sms' && target && text) {
      void sendNativeSms(target.senderHandle, text, resolvedSimId)
        .then((sent) => {
          if (!sent) showToast('SMS could not be sent');
        })
        .catch(() => {
          showToast('SMS send failed — check SMS permission');
        });
    } else if (shouldRelayChat && target) {
      void presence
        .sendChatMessage({
          messageId,
          toPhone: target.senderHandle,
          text,
          timestamp,
          replyTo: options?.replyTo,
          attachment: options?.attachment,
        })
        .then(({ relayed, e2ee }) => {
          setThreads((prev) =>
            prev.map((t) =>
              t.id !== threadId
                ? t
                : {
                    ...t,
                    messages: t.messages.map((m) =>
                      m.id !== messageId
                        ? m
                        : { ...m, status: relayed ? m.status : 'delivered', e2ee: e2ee || m.e2ee }
                    ),
                  }
            )
          );
        });
    }

    const newMsg = {
      id: messageId,
      text,
      timestamp,
      direction: 'outgoing' as const,
      channel,
      status: initialStatus,
      replyTo: options?.replyTo,
      attachment: options?.attachment,
      ...(typeof resolvedSimId === 'number' ? { simSubscriptionId: resolvedSimId } : {}),
      ...(matchedSim ? { simSlot: matchedSim.slotIndex, simCarrier: matchedSim.carrierName } : {}),
    };
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              unreadCount: 0,
              messages: [...t.messages, newMsg],
            }
          : t
      )
    );
  };

  const handleScheduleReply = (threadId: string, text: string, channel: MessageChannel, sendAt: number) => {
    const item: ScheduledMessage = {
      id: `sched-${Date.now()}`,
      threadId,
      text,
      channel,
      sendAt,
      createdAt: Date.now(),
    };
    setScheduledMessages((prev) => [...prev, item]);
    showToast('Message scheduled');
  };

  const handleSendScheduledNow = (scheduleId: string) => {
    const item = scheduledMessages.find((s) => s.id === scheduleId);
    if (!item) return;
    setScheduledMessages((prev) => prev.filter((s) => s.id !== scheduleId));
    handleSendReply(item.threadId, item.text, item.channel);
    showToast('Scheduled message sent');
  };

  const handleCancelScheduled = (scheduleId: string) => {
    setScheduledMessages((prev) => prev.filter((s) => s.id !== scheduleId));
    showToast('Scheduled message cancelled');
  };

  useEffect(() => {
    if (scheduledMessages.length === 0) return;
    const interval = window.setInterval(() => {
      const { due, remaining } = getDueScheduledMessages(scheduledMessages, Date.now());
      if (due.length === 0) return;
      setScheduledMessages(remaining);
      for (const item of due) {
        handleSendReply(item.threadId, item.text, item.channel);
      }
      showToast(`Sent ${due.length} scheduled message${due.length === 1 ? '' : 's'}`);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [scheduledMessages]);

  const handleToggleReaction = (threadId: string, messageId: string, emoji: string) => {
    const target = threadsRef.current.find((t) => t.id === threadId);
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== threadId) return t;
        return {
          ...t,
          messages: t.messages.map((m) =>
            m.id === messageId
              ? { ...m, reactions: toggleReaction(m.reactions, emoji, currentActorId) }
              : m
          ),
        };
      })
    );
    if (target && userProfile && isValidPhoneNumber(target.senderHandle)) {
      presence.sendChatReaction(target.senderHandle, messageId, emoji);
    }
  };

  const handleToggleStarMessage = (threadId: string, messageId: string) => {
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== threadId) return t;
        return {
          ...t,
          messages: t.messages.map((m) => (m.id === messageId ? { ...m, starred: !m.starred } : m)),
        };
      })
    );
  };

  const handleTogglePinThread = (threadId: string) => {
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, pinned: !t.pinned } : t))
    );
  };

  const handleToggleMuteThread = (threadId: string) => {
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, muted: !t.muted } : t))
    );
  };

  const handleToggleArchiveThread = (threadId: string) => {
    const target = threads.find((t) => t.id === threadId);
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, archived: !t.archived } : t))
    );
    if (target) {
      showToast(target.archived ? `Unarchived ${target.senderName}` : `Archived ${target.senderName}`);
    }
  };

  const handleCleanupExpiredOtps = () => {
    const maxAgeMs = RETENTION_WINDOW_MS[appSettings.otpAutoDelete] ?? 24 * 60 * 60 * 1000;
    const { threads: nextThreads, removedCount } = pruneExpiredOtps(threads, maxAgeMs);
    if (removedCount === 0) {
      showToast('No expired OTP messages to remove');
      return;
    }
    setThreads(nextThreads);
    showToast(`Cleaned up ${removedCount} expired OTP${removedCount === 1 ? '' : 's'}`);
  };

  const handleRunCleanupNow = () => {
    const res = applyRetentionSettings(threads, appSettings);
    if (res.totalRemoved === 0) {
      showToast('No expired messages to remove');
      return;
    }
    setThreads(res.threads);
    showToast(`Removed ${res.totalRemoved} expired message${res.totalRemoved === 1 ? '' : 's'}`);
  };

  const handleMoveCategory = (threadId: string, newCategory: MessageCategory) => {
    const currentThreads = threadsRef.current;
    const target = currentThreads.find((t) => t.id === threadId);
    if (!target) return;

    const groupLabel = getCategoryLabel(newCategory, customGroups);
    const nextRules = upsertSenderAutoRouteRule(rulesRef.current, {
      senderName: target.senderName,
      senderHandle: target.senderHandle,
      targetCategory: newCategory,
      groupLabel,
    });
    const activeRuleId = nextRules[0].id;
    const targetHandleKey = normalizeHandleKey(target.senderHandle);

    rulesRef.current = nextRules;
    setRules(nextRules);

    let movedCount = 0;
    setThreads((prev) => {
      const reclassified = reclassifyThreads(prev, nextRules);
      return reclassified.map((t) => {
        const sameSender =
          t.id === threadId ||
          normalizeHandleKey(t.senderHandle) === targetHandleKey ||
          senderMatchesPattern(t.senderName, t.senderHandle, target.senderHandle);
        if (!sameSender) return t;
        movedCount += 1;
        return {
          ...t,
          category: newCategory,
          categoryLockedByRule: true,
          relationship:
            newCategory === 'family'
              ? 'family'
              : t.relationship === 'family'
              ? undefined
              : t.relationship,
          classificationReason:
            newCategory === 'family'
              ? 'Moved to Family permanently'
              : `Matched sender rule "${target.senderHandle}"`,
          messages: t.messages.map((m) =>
            m.direction === 'incoming'
              ? {
                  ...m,
                  meta: {
                    ...m.meta,
                    matchedRuleId: activeRuleId,
                    reason:
                      newCategory === 'family'
                        ? 'Moved to Family permanently'
                        : `Matched sender rule "${target.senderHandle}"`,
                    confidence: 'high',
                  },
                }
              : m
          ),
        };
      });
    });

    const countLabel = movedCount > 1 ? ` (${movedCount} chats)` : '';
    showToast(
      newCategory === 'family'
        ? `Moved ${target.senderName}${countLabel} to Family permanently`
        : `Moved ${target.senderName}${countLabel} to ${groupLabel} · Future messages auto-grouped`
    );
  };

  const handleCreateCustomGroup = (rawName: string): CustomGroup | null => {
    if (validateGroupName(rawName, customGroups)) return null;
    const created = createCustomGroup(rawName, customGroups);
    setCustomGroups((prev) => [...prev, created]);
    showToast(`Created group “${created.name}”`);
    return created;
  };

  const handleRenameCustomGroup = (id: CustomGroupId, rawName: string): boolean => {
    if (validateGroupName(rawName, customGroups, id)) return false;
    const nextGroups = renameCustomGroup(customGroups, id, rawName);
    const updated = nextGroups.find((g) => g.id === id);
    setCustomGroups(nextGroups);
    if (updated) {
      showToast(`Renamed group to “${updated.name}”`);
    }
    return true;
  };

  const handleDeleteCustomGroup = (id: CustomGroupId) => {
    const target = customGroups.find((g) => g.id === id);
    const nextGroups = removeCustomGroup(customGroups, id);
    const nextRules = rulesRef.current.filter((r) => r.targetCategory !== id);
    setCustomGroups(nextGroups);
    rulesRef.current = nextRules;
    setRules(nextRules);
    setThreads((prev) => reclassifyThreads(prev, nextRules));
    setPrivacySettings((prev) => ({
      ...prev,
      lockedCategories: prev.lockedCategories.filter((c) => c !== id),
    }));
    setUnlockedCategories((prev) => prev.filter((c) => c !== id));
    if (categoryFilter === id) {
      setCategoryFilter('all');
    }
    showToast(target ? `Deleted group “${target.name}”` : 'Group deleted');
  };

  const handleDeleteThread = (threadId: string) => {
    const target = threadsRef.current.find((t) => t.id === threadId);
    if (!target) return;

    if (appSettingsRef.current.trashEnabled) {
      const entry: TrashEntry = {
        id: `trash-t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'thread',
        deletedAt: Date.now(),
        thread: target,
      };
      setTrash((prev) => [entry, ...prev]);
      showToast('Moved to Recycle Bin');
    } else {
      if (nativeAndroid && isDefaultSms && appSettingsRef.current.deleteFromCarrierSms) {
        void deleteNativeSmsThread(target.senderHandle);
      }
      showToast('Conversation deleted');
    }

    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== threadId);
      if (selectedThreadId === threadId) {
        setSelectedThreadId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  };

  const handleDeleteSingleMessage = (threadId: string, messageId: string) => {
    const thread = threadsRef.current.find((t) => t.id === threadId);
    const msg = thread?.messages.find((m) => m.id === messageId);
    if (!thread || !msg) return;

    if (appSettingsRef.current.trashEnabled) {
      const entry: TrashEntry = {
        id: `trash-m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'message',
        deletedAt: Date.now(),
        thread: { ...thread, messages: [msg] },
        message: msg,
        sourceThreadId: threadId,
      };
      setTrash((prev) => [entry, ...prev]);
      showToast('Message moved to Recycle Bin');
    } else {
      if (nativeAndroid && isDefaultSms && appSettingsRef.current.deleteFromCarrierSms) {
        void deleteNativeSmsMessage(messageId);
      }
      showToast('Message deleted');
    }

    setThreads((prev) => {
      const next: MessageThread[] = [];
      for (const t of prev) {
        if (t.id !== threadId) {
          next.push(t);
          continue;
        }
        const kept = t.messages.filter((m) => m.id !== messageId);
        if (kept.length > 0) {
          next.push({ ...t, unreadCount: Math.min(t.unreadCount, kept.length), messages: kept });
        }
      }
      return next;
    });
  };

  const handleRestoreTrashEntry = (entryId: string) => {
    const entry = trash.find((e) => e.id === entryId);
    if (!entry) return;
    setTrash((prev) => prev.filter((e) => e.id !== entryId));

    if (entry.kind === 'message' && entry.message) {
      const restoredMsg = entry.message;
      const targetId = entry.sourceThreadId ?? entry.thread.id;
      setThreads((prev) => {
        const exists = prev.some((t) => t.id === targetId);
        if (exists) {
          return prev.map((t) => {
            if (t.id !== targetId) return t;
            if (t.messages.some((m) => m.id === restoredMsg.id)) return t;
            const merged = [...t.messages, restoredMsg].sort((a, b) => a.timestamp - b.timestamp);
            return { ...t, messages: merged };
          });
        }
        return [{ ...entry.thread, messages: [restoredMsg] }, ...prev];
      });
      showToast('Message restored');
      return;
    }

    setThreads((prev) => {
      if (prev.some((t) => t.id === entry.thread.id)) return prev;
      return [entry.thread, ...prev];
    });
    showToast(`Restored ${entry.thread.senderName}`);
  };

  const handleDeleteTrashForever = (entryId: string) => {
    const entry = trash.find((e) => e.id === entryId);
    if (!entry) return;
    setTrash((prev) => prev.filter((e) => e.id !== entryId));
    if (nativeAndroid && isDefaultSms && appSettingsRef.current.deleteFromCarrierSms) {
      if (entry.kind === 'message' && entry.message) {
        void deleteNativeSmsMessage(entry.message.id);
      } else {
        void deleteNativeSmsThread(entry.thread.senderHandle);
      }
    }
    showToast('Permanently deleted');
  };

  const handleEmptyTrash = () => {
    if (trash.length === 0) return;
    if (nativeAndroid && isDefaultSms && appSettingsRef.current.deleteFromCarrierSms) {
      for (const entry of trash) {
        if (entry.kind === 'message' && entry.message) {
          void deleteNativeSmsMessage(entry.message.id);
        } else {
          void deleteNativeSmsThread(entry.thread.senderHandle);
        }
      }
    }
    setTrash([]);
    showToast('Recycle Bin emptied');
  };

  const handleToggleUnreadThread = (threadId: string) => {
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId ? { ...t, unreadCount: t.unreadCount > 0 ? 0 : 1 } : t
      )
    );
  };

  const handleBulkAction = (threadIds: string[], action: 'read' | 'unread' | 'archive' | 'delete') => {
    if (threadIds.length === 0) return;
    const idSet = new Set(threadIds);
    if (action === 'read') {
      setThreads((prev) => prev.map((t) => (idSet.has(t.id) ? { ...t, unreadCount: 0 } : t)));
      showToast(`Marked ${threadIds.length} as read`);
      return;
    }
    if (action === 'unread') {
      setThreads((prev) =>
        prev.map((t) => (idSet.has(t.id) ? { ...t, unreadCount: Math.max(1, t.unreadCount) } : t))
      );
      showToast(`Marked ${threadIds.length} as unread`);
      return;
    }
    if (action === 'archive') {
      setThreads((prev) => prev.map((t) => (idSet.has(t.id) ? { ...t, archived: true } : t)));
      showToast(`Archived ${threadIds.length} conversation${threadIds.length === 1 ? '' : 's'}`);
      return;
    }
    const victims = threadsRef.current.filter((t) => idSet.has(t.id));
    if (appSettingsRef.current.trashEnabled && victims.length > 0) {
      const now = Date.now();
      const entries: TrashEntry[] = victims.map((t, i) => ({
        id: `trash-b-${now}-${i}`,
        kind: 'thread',
        deletedAt: now,
        thread: t,
      }));
      setTrash((prev) => [...entries, ...prev]);
      showToast(`Moved ${victims.length} to Recycle Bin`);
    } else {
      if (nativeAndroid && isDefaultSms && appSettingsRef.current.deleteFromCarrierSms) {
        for (const t of victims) void deleteNativeSmsThread(t.senderHandle);
      }
      showToast(`Deleted ${victims.length} conversation${victims.length === 1 ? '' : 's'}`);
    }
    setThreads((prev) => {
      const remaining = prev.filter((t) => !idSet.has(t.id));
      if (selectedThreadId && idSet.has(selectedThreadId)) {
        setSelectedThreadId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  };

  const handleForwardToThread = (targetThreadId: string, msg: ChatMessage) => {
    const target = threadsRef.current.find((t) => t.id === targetThreadId);
    if (!target) return;
    handleSendReply(targetThreadId, msg.text, target.channel, { attachment: msg.attachment });
    setSelectedThreadId(targetThreadId);
    setMobileShowDetail(true);
    showToast(`Forwarded to ${target.senderName}`);
  };

  const handleForwardToPhone = (phone: string, msg: ChatMessage) => {
    handleStartMessageByPhone({
      phone,
      channel: 'sms',
      initialText: msg.text || undefined,
    });
  };

  const handleAddQuickResponse = (title: string, text: string) => {
    setQuickResponses((prev) => [{ id: `qr-${Date.now()}`, title, text }, ...prev]);
    showToast('Quick response added');
  };

  const handleUpdateQuickResponse = (id: string, title: string, text: string) => {
    setQuickResponses((prev) => prev.map((qr) => (qr.id === id ? { ...qr, title, text } : qr)));
    showToast('Quick response updated');
  };

  const handleDeleteQuickResponse = (id: string) => {
    setQuickResponses((prev) => prev.filter((qr) => qr.id !== id));
    showToast('Quick response removed');
  };

  const handleToggleFavoriteContact = (contactKey: string, name: string) => {
    setFavoriteContactKeys((prev) => {
      const exists = prev.includes(contactKey);
      showToast(exists ? `Removed ${name} from favorites` : `Added ${name} to favorites`);
      return exists ? prev.filter((k) => k !== contactKey) : [...prev, contactKey];
    });
  };

  const handleDeliverSimulated = (payload: {
    senderName: string;
    senderHandle: string;
    channel: MessageChannel;
    text: string;
    category: MessageCategory;
  }) => {
    const simKey = normalizeHandleKey(payload.senderHandle);
    const existing = threadsRef.current.find(
      (t) => normalizeHandleKey(t.senderHandle) === simKey
    );

    const result = classifyMessage({
      senderName: payload.senderName,
      senderHandle: payload.senderHandle,
      text: payload.text,
      relationship: existing?.relationship,
      isSavedContact: existing?.isSavedContact ?? false,
      customRules: rules,
    });

    const newMsg = {
      id: `m-sim-${Date.now()}`,
      text: payload.text,
      timestamp: Date.now(),
      direction: 'incoming' as const,
      channel: payload.channel,
      meta: result.meta,
    };

    const deliveredThreadId = existing ? existing.id : `t-sim-${Date.now()}`;
    if (existing) {
      setThreads((prev) =>
        prev.map((t) =>
          t.id === existing.id
            ? {
                ...t,
                category: result.category,
                categoryLockedByRule: Boolean(result.meta.matchedRuleId),
                classificationReason: result.meta.reason,
                unreadCount: t.unreadCount + 1,
                messages: [...t.messages, newMsg],
              }
            : t
        )
      );
      setSelectedThreadId(existing.id);
    } else {
      const newThread: MessageThread = {
        id: deliveredThreadId,
        senderName: payload.senderName,
        senderHandle: payload.senderHandle,
        channel: payload.channel,
        category: result.category,
        categoryLockedByRule: Boolean(result.meta.matchedRuleId),
        classificationReason: result.meta.reason,
        unreadCount: 1,
        messages: [newMsg],
      };
      setThreads((prev) => [newThread, ...prev]);
      setSelectedThreadId(newThread.id);
    }

    setCategoryFilter(result.category);
    setActiveView('inbox');
    setMobileShowDetail(true);
    showToast(`Delivered to ${getCategoryLabel(result.category, customGroups)} inbox`);
    if (appSettingsRef.current.messagePopupsEnabled) {
      setMessagePopup({
        id: `popup-sim-${Date.now()}`,
        senderName: payload.senderName,
        senderHandle: payload.senderHandle,
        channel: payload.channel,
        category: result.category,
        preview: payload.text,
        otpCode: extractOtpFromText(payload.text),
        timestamp: newMsg.timestamp,
      });
    }
    if (appSettingsRef.current.messageSoundEnabled) {
      playMessageChime();
    }
    if (nativeAndroid) {
      void showIncomingSystemNotification({
        senderName: payload.senderName,
        senderHandle: payload.senderHandle,
        body: payload.text,
        channel: payload.channel,
        timestamp: newMsg.timestamp,
        skipDedup: true,
      });
    }
  };

  const handleAddRule = (ruleData: Omit<ClassificationRule, 'id'>) => {
    const nextRules: ClassificationRule[] = [
      { ...ruleData, id: `rule-${Date.now()}` },
      ...rules,
    ];
    setRules(nextRules);
    setThreads((prev) => reclassifyThreads(prev, nextRules));
    showToast(`Rule added — inbox updated`);
  };

  const handleToggleRule = (id: string) => {
    const nextRules = rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
    setRules(nextRules);
    setThreads((prev) => reclassifyThreads(prev, nextRules));
  };

  const handleDeleteRule = (id: string) => {
    const nextRules = rules.filter((r) => r.id !== id);
    setRules(nextRules);
    setThreads((prev) => reclassifyThreads(prev, nextRules));
    showToast('Rule removed');
  };

  const handleStartCall = (target: CallSessionTarget, direction: 'outgoing' | 'joined' = 'outgoing') => {
    callDirectionRef.current = direction;
    let ringCallId: string | undefined;
    if (direction === 'outgoing' && userProfile && target.peerPhone) {
      const sentId = presence.sendRingInvite(target.peerPhone, target.roomId, target.mode);
      if (sentId) ringCallId = sentId;
    } else {
      presence.clearOutgoingRing();
    }
    setActiveCall({ ...target, ringCallId });
  };

  const handleStartCallFromThread = (thread: MessageThread, mode: CallMode) => {
    const hasPhone = isValidPhoneNumber(thread.senderHandle);
    const roomId = hasPhone
      ? buildCallRoomFromPhone(thread.senderHandle)
      : buildCallRoomId(thread.senderName);
    handleStartCall(
      {
        roomId,
        peerName: thread.senderName,
        peerPhone: hasPhone ? normalizePhoneNumber(thread.senderHandle) : undefined,
        threadId: thread.id,
        avatarUrl: thread.avatarUrl,
        mode,
      },
      'outgoing'
    );
  };

  const handleStartCallByPhone = (payload: { phone: string; name?: string; mode: CallMode }) => {
    const normalized = normalizePhoneNumber(payload.phone);
    if (!isValidPhoneNumber(normalized)) return;
    const key = normalizeHandleKey(normalized);
    const existing = threads.find((t) => normalizeHandleKey(t.senderHandle) === key);
    handleStartCall(
      {
        roomId: buildCallRoomFromPhone(normalized),
        peerName: payload.name || existing?.senderName || formatPhoneDisplay(normalized),
        peerPhone: normalized,
        threadId: existing?.id,
        avatarUrl: existing?.avatarUrl,
        mode: payload.mode,
      },
      'outgoing'
    );
  };

  const handleAcceptIncomingCall = () => {
    const invite = presence.acceptIncomingCall();
    if (!invite) return;
    callDirectionRef.current = 'joined';
    presence.clearOutgoingRing();
    const safePhone = typeof invite.fromPhone === 'string' ? invite.fromPhone.trim() : '';
    const safeName =
      (typeof invite.fromName === 'string' ? invite.fromName.trim() : '') ||
      safePhone ||
      'Unknown Caller';
    setActiveCall({
      roomId: invite.roomId,
      peerName: safeName,
      peerPhone: safePhone || undefined,
      mode: invite.mode === 'audio' ? 'audio' : 'video',
    });
  };

  const handleDeclineIncomingCall = () => {
    presence.declineIncomingCall();
    showToast('Call declined');
  };

  const handleBlockNumber = (phone: string, label?: string, reason: 'spam' | 'blocked' = 'spam') => {
    const phoneDigits = phone.replace(/\D/g, '');
    if (!phoneDigits) return;
    setBlockedNumbers((prev) => {
      if (prev.some((b) => b.phoneDigits === phoneDigits)) return prev;
      return [
        {
          phoneDigits,
          phone: formatPhoneDisplay(phone),
          label: label?.trim() || undefined,
          reason,
          addedAt: Date.now(),
        },
        ...prev,
      ];
    });
    showToast(`Blocked ${formatPhoneDisplay(phone)}`);
  };

  const handleUnblockNumber = (phoneDigits: string) => {
    setBlockedNumbers((prev) => prev.filter((b) => b.phoneDigits !== phoneDigits));
    showToast('Number unblocked');
  };

  const handleBlockAndDecline = () => {
    const invite = presence.incomingInvite;
    if (invite && typeof invite.fromPhone === 'string' && invite.fromPhone.trim()) {
      const safeName =
        (typeof invite.fromName === 'string' ? invite.fromName.trim() : '') || 'Unknown Caller';
      handleBlockNumber(invite.fromPhone.trim(), safeName, 'spam');
    }
    presence.declineIncomingCall();
  };

  const handleToggleAutoBlock = () => {
    setPrivacySettings((prev) => {
      const next = !prev.autoBlockSpammers;
      showToast(next ? 'Auto-block spam callers enabled' : 'Auto-block spam callers paused');
      return { ...prev, autoBlockSpammers: next };
    });
  };

  const handleRequestUnlockCategory = (cat: MessageCategory) => {
    setPendingUnlockCategory(cat);
    setPrivacyModalMode('unlock');
  };

  useEffect(() => {
    const invite = presence.incomingInvite;
    if (!invite) return;
    const risk = evaluateCallerRisk(invite.fromPhone, blockedRef.current, threadsRef.current, presence.onlineUsers);
    if (privacyRef.current.autoBlockSpammers && risk.level === 'spam') {
      presence.declineIncomingCall();
      showToast(`Auto-blocked spam call from ${invite.fromName}`);
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) {
      showBackgroundNotification(
        `Incoming ${invite.mode} call`,
        `${invite.fromName} (${invite.fromPhone}) · ${risk.label}`,
        `call-${invite.callId}`
      );
    }
  }, [presence.incomingInvite?.callId]);

  const handleStartMessageByPhone = (payload: {
    phone: string;
    name?: string;
    channel?: MessageChannel;
    initialText?: string;
  }) => {
    const normalized = normalizePhoneNumber(payload.phone);
    if (!isValidPhoneNumber(normalized)) return;
    const channel: MessageChannel = payload.channel ?? 'sms';
    const key = normalizeHandleKey(normalized);
    const existing = threads.find((t) => normalizeHandleKey(t.senderHandle) === key);
    const initialMsg = payload.initialText?.trim();

    if (existing) {
      if (initialMsg) {
        handleSendReply(existing.id, initialMsg, channel);
      }
      setSelectedThreadId(existing.id);
      setCategoryFilter('all');
      setActiveView('inbox');
      setMobileShowDetail(true);
      return;
    }

    const displayName = payload.name?.trim() || formatPhoneDisplay(normalized);
    const newThread: MessageThread = {
      id: `t-phone-${Date.now()}`,
      senderName: displayName,
      senderHandle: normalized,
      channel,
      category: 'friends',
      classificationReason: 'Direct phone conversation',
      unreadCount: 0,
      messages: initialMsg
        ? [
            {
              id: `m-${Date.now()}`,
              text: initialMsg,
              timestamp: Date.now(),
              direction: 'outgoing',
              channel,
              status: 'delivered',
            },
          ]
        : [],
    };

    if (nativeAndroid && channel === 'sms' && initialMsg) {
      void sendNativeSms(normalized, initialMsg).catch(() => {
        showToast('SMS send failed — check SMS permission');
      });
    }

    setThreads((prev) => [newThread, ...prev]);
    setSelectedThreadId(newThread.id);
    setCategoryFilter('all');
    setActiveView('inbox');
    setMobileShowDetail(true);
    showToast(`Started conversation with ${displayName}`);
  };

  const handleEndCall = (summary: { durationSec: number; connected: boolean }) => {
    if (activeCall?.ringCallId && !summary.connected) {
      presence.cancelOutgoingRing(activeCall.ringCallId);
    } else {
      presence.clearOutgoingRing();
    }
    if (activeCall) {
      const entry: CallLogEntry = {
        id: `call-${Date.now()}`,
        roomId: activeCall.roomId,
        peerName: activeCall.peerName,
        threadId: activeCall.threadId,
        avatarUrl: activeCall.avatarUrl,
        mode: activeCall.mode,
        direction: callDirectionRef.current,
        status: summary.connected ? 'connected' : 'unanswered',
        durationSec: summary.durationSec,
        timestamp: Date.now(),
      };
      setCallHistory((prev) => [entry, ...prev].slice(0, 100));
      showToast(
        summary.connected
          ? `Call ended · ${formatCallDuration(summary.durationSec)}`
          : 'Call ended'
      );
    }
    setActiveCall(null);
    if (window.location.search.includes('call=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('call');
      url.searchParams.delete('mode');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  };

  const handleChangeView = (nextView: AppView) => {
    if (nextView === 'inbox') {
      if (activeView === 'inbox' && mobileShowDetail) {
        setMobileShowDetail(false);
        return;
      }
      setActiveView('inbox');
      return;
    }
    setMobileShowDetail(false);
    setActiveView(nextView);
  };

  const hasDeeperNavState = Boolean(
    activeCall ||
      presence.incomingInvite ||
      safetyNumberTarget ||
      privacyModalMode !== null ||
      showRecycleBin ||
      showContactsModal ||
      showManageGroups ||
      showAccountModal ||
      showInstallModal ||
      showNewMessage ||
      showSimulator ||
      (activeView === 'inbox' && mobileShowDetail) ||
      activeView !== 'inbox' ||
      categoryFilter !== 'all'
  );

  backHandlerRef.current = () => {
    if (inboxOverlayCloserRef.current?.()) {
      return true;
    }
    if (activeCall) {
      handleEndCall({ durationSec: 0, connected: false });
      return true;
    }
    if (presence.incomingInvite) {
      presence.declineIncomingCall();
      return true;
    }
    if (safetyNumberTarget) {
      setSafetyNumberTarget(null);
      return true;
    }
    if (privacyModalMode !== null) {
      setPrivacyModalMode(null);
      setPendingUnlockCategory(null);
      return true;
    }
    if (showRecycleBin) {
      setShowRecycleBin(false);
      return true;
    }
    if (showContactsModal) {
      setShowContactsModal(false);
      return true;
    }
    if (showManageGroups) {
      setShowManageGroups(false);
      return true;
    }
    if (showAccountModal) {
      setShowAccountModal(false);
      return true;
    }
    if (showInstallModal) {
      setShowInstallModal(false);
      return true;
    }
    if (showNewMessage) {
      setShowNewMessage(false);
      return true;
    }
    if (showSimulator) {
      setShowSimulator(false);
      return true;
    }
    if (activeView === 'inbox' && mobileShowDetail) {
      setMobileShowDetail(false);
      return true;
    }
    if (activeView !== 'inbox') {
      setMobileShowDetail(false);
      setActiveView('inbox');
      return true;
    }
    if (categoryFilter !== 'all') {
      setCategoryFilter('all');
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const win = window as Window & { __postlineHandleBack?: () => boolean };
    win.__postlineHandleBack = () => backHandlerRef.current();

    const onPopState = () => {
      if (ignoreNextPopStateRef.current) {
        ignoreNextPopStateRef.current = false;
        return;
      }
      const handled = backHandlerRef.current();
      historyGuardPushedRef.current = false;
      if (handled) {
        setNavReArmTick((n) => n + 1);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      delete win.__postlineHandleBack;
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (hasDeeperNavState && !historyGuardPushedRef.current) {
      window.history.pushState({ postlineNavGuard: true }, '');
      historyGuardPushedRef.current = true;
    } else if (!hasDeeperNavState && historyGuardPushedRef.current) {
      historyGuardPushedRef.current = false;
      if (window.history.state?.postlineNavGuard) {
        ignoreNextPopStateRef.current = true;
        window.history.back();
      }
    }
  }, [hasDeeperNavState, navReArmTick]);

  return (
    <div className="h-screen flex flex-col bg-[#f6f7f9] text-slate-900 overflow-hidden">
      <TopBar
        activeView={activeView}
        onChangeView={handleChangeView}
        onOpenInstall={() => setShowInstallModal(true)}
        onOpenAccount={() => setShowAccountModal(true)}
        profile={userProfile}
        isInstalled={isInstalled}
        isInstallable={isInstallable}
        onQuickInstall={install}
      />

      {nativeAndroid && smsSyncing && smsSyncProgress && smsSynced && (
        <div className="bg-teal-50 border-b border-teal-200 px-4 py-1.5 flex items-center justify-between gap-2 text-xs text-teal-950 shrink-0">
          <span>
            Syncing full message history… {smsSyncProgress.loaded.toLocaleString()} / {smsSyncProgress.total.toLocaleString()}
          </span>
          <span className="font-mono tabular-nums text-teal-800">
            {smsSyncProgress.total > 0
              ? `${Math.min(100, Math.round((smsSyncProgress.loaded / smsSyncProgress.total) * 100))}%`
              : ''}
          </span>
        </div>
      )}

      {nativeAndroid && !smsSynced && (
        <div className="bg-teal-50 border-b border-teal-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-teal-950 shrink-0">
          <span>
            {smsSyncing && smsSyncProgress
              ? `Syncing all SMS history (${smsSyncProgress.loaded.toLocaleString()} / ${smsSyncProgress.total.toLocaleString()})…`
              : smsPermissionGranted
              ? isDefaultSms
                ? 'Connected to real Android SMS (Default SMS app)'
                : 'Connected to real Android SMS'
              : 'Android SMS bridge ready — grant permission to load real messages'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void syncAndroidSms(true)}
              disabled={smsSyncing}
              className="px-3 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white font-semibold disabled:opacity-60 cursor-pointer"
            >
              {smsSyncing ? 'Syncing...' : smsPermissionGranted ? 'Refresh SMS' : 'Sync SMS'}
            </button>
            {!isDefaultSms && (
              <button
                type="button"
                onClick={() => void handleRequestDefaultSms()}
                className="px-3 py-1 rounded-md bg-white border border-teal-300 text-teal-900 font-medium hover:bg-teal-100/60 cursor-pointer"
              >
                Set Default SMS
              </button>
            )}
          </div>
        </div>
      )}

      {activeView === 'inbox' && (
        <ErrorBoundary label="Inbox" resetKey={activeView}>
          <InboxView
            threads={threads}
            scheduledMessages={scheduledMessages}
            onlineUsers={presence.onlineUsers}
            typingByPhone={presence.typingByPhone}
            currentActorId={currentActorId}
            categoryFilter={categoryFilter}
            onChangeCategoryFilter={setCategoryFilter}
            selectedThreadId={selectedThreadId}
            onSelectThread={handleSelectThread}
            onSendReply={handleSendReply}
            onScheduleReply={handleScheduleReply}
            onSendScheduledNow={handleSendScheduledNow}
            onCancelScheduled={handleCancelScheduled}
            onToggleReaction={handleToggleReaction}
            onToggleStarMessage={handleToggleStarMessage}
            onTogglePinThread={handleTogglePinThread}
            onToggleMuteThread={handleToggleMuteThread}
            onToggleArchiveThread={handleToggleArchiveThread}
            onToggleUnreadThread={handleToggleUnreadThread}
            onBulkAction={handleBulkAction}
            onDeleteSingleMessage={handleDeleteSingleMessage}
            onForwardToThread={handleForwardToThread}
            onForwardToPhone={handleForwardToPhone}
            onCleanupExpiredOtps={handleCleanupExpiredOtps}
            onTypingChange={presence.sendChatTyping}
            onMoveCategory={handleMoveCategory}
            onAddRule={handleAddRule}
            onDeleteThread={handleDeleteThread}
            onOpenSimulator={() => setShowSimulator(true)}
            onOpenNewMessage={() => setShowNewMessage(true)}
            onOpenContacts={() => setShowContactsModal(true)}
            onOpenRecycleBin={() => setShowRecycleBin(true)}
            onOpenManageGroups={() => setShowManageGroups(true)}
            customGroups={customGroups}
            onNotify={showToast}
            onStartCall={handleStartCallFromThread}
            privacySettings={privacySettings}
            otpRetention={appSettings.otpAutoDelete}
            trashCount={trash.length}
            quickResponses={quickResponses}
            activeSims={activeSims}
            defaultSimId={appSettings.defaultSimId}
            stripImageLocation={appSettings.stripImageLocation}
            linkPreviewsEnabled={appSettings.linkPreviewsEnabled}
            linkPreviewsContactsOnly={appSettings.linkPreviewsContactsOnly}
            unlockedCategories={unlockedCategories}
            onOpenPrivacyModal={() => {
              setPendingUnlockCategory(null);
              setPrivacyModalMode('manage');
            }}
            onRequestUnlockCategory={handleRequestUnlockCategory}
            onOpenSafetyNumber={(peer) => setSafetyNumberTarget(peer)}
            mobileShowDetail={mobileShowDetail}
            onChangeMobileShowDetail={setMobileShowDetail}
            onRegisterOverlayCloser={registerInboxOverlayCloser}
          />
        </ErrorBoundary>
      )}

      {activeView === 'calls' && (
        <ErrorBoundary
          label="Calls"
          resetKey={activeView}
          onReset={() => setActiveView('inbox')}
          resetLabel="Back to Inbox"
        >
          <CallsView
            history={callHistory}
            profile={userProfile}
            onlineUsers={presence.onlineUsers}
            threads={threads}
            blockedNumbers={blockedNumbers}
            autoBlockSpammers={privacySettings.autoBlockSpammers}
            onToggleAutoBlock={handleToggleAutoBlock}
            onBlockNumber={handleBlockNumber}
            onUnblockNumber={handleUnblockNumber}
            onOpenAccount={() => setShowAccountModal(true)}
            onStartCall={(target) => handleStartCall(target, 'outgoing')}
            onStartMessageByPhone={(phone, name) =>
              handleStartMessageByPhone({ phone, name, channel: 'sms' })
            }
          />
        </ErrorBoundary>
      )}

      {activeView === 'rules' && (
        <ErrorBoundary
          label="Rules"
          resetKey={activeView}
          onReset={() => setActiveView('inbox')}
          resetLabel="Back to Inbox"
        >
          <RulesView
            rules={rules}
            customGroups={customGroups}
            onOpenManageGroups={() => setShowManageGroups(true)}
            onAddRule={handleAddRule}
            onToggleRule={handleToggleRule}
            onDeleteRule={handleDeleteRule}
          />
        </ErrorBoundary>
      )}

      {activeView === 'settings' && (
        <SettingsView
          settings={appSettings}
          privacySettings={privacySettings}
          threads={threads}
          customGroups={customGroups}
          trashCount={trash.length}
          quickResponses={quickResponses}
          activeSims={activeSims}
          profile={userProfile}
          nativeAndroid={nativeAndroid}
          smsPermissionGranted={smsPermissionGranted}
          smsSyncing={smsSyncing}
          isDefaultSms={isDefaultSms}
          isInstalled={isInstalled}
          isInstallable={isInstallable}
          onUpdateSettings={(next) => {
            setAppSettings(next);
            showToast('Settings saved');
          }}
          onOpenRecycleBin={() => setShowRecycleBin(true)}
          onAddQuickResponse={handleAddQuickResponse}
          onUpdateQuickResponse={handleUpdateQuickResponse}
          onDeleteQuickResponse={handleDeleteQuickResponse}
          onRunCleanupNow={handleRunCleanupNow}
          onToggleIncognito={() =>
            setPrivacySettings((prev) => {
              const next = !prev.incognitoRead;
              showToast(next ? 'Incognito read receipts enabled' : 'Read receipts restored');
              return { ...prev, incognitoRead: next };
            })
          }
          onToggleAutoBlock={handleToggleAutoBlock}
          onOpenPrivacyModal={() => {
            setPendingUnlockCategory(null);
            setPrivacyModalMode('manage');
          }}
          onOpenAccount={() => setShowAccountModal(true)}
          onOpenInstall={() => setShowInstallModal(true)}
          onQuickInstall={install}
          onSyncAllSms={() => void syncAndroidSms(true)}
          onRequestDefaultSms={() => void handleRequestDefaultSms()}
          onSendTestNotification={handleSendTestNotification}
          onOpenExportBackup={() => setBackupModalMode('export')}
          onOpenImportBackup={() => setBackupModalMode('import')}
        />
      )}

      <InstallModal
        open={showInstallModal}
        onClose={() => setShowInstallModal(false)}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isIOS={isIOS}
        onTriggerInstall={install}
      />

      <SimulateMessageModal
        open={showSimulator}
        onClose={() => setShowSimulator(false)}
        rules={rules}
        customGroups={customGroups}
        onDeliver={handleDeliverSimulated}
      />

      <NewMessageModal
        open={showNewMessage}
        threads={threads}
        onlineUsers={presence.onlineUsers}
        onClose={() => setShowNewMessage(false)}
        onStartMessage={handleStartMessageByPhone}
        onStartCall={handleStartCallByPhone}
      />

      <AccountModal
        open={showAccountModal}
        profile={userProfile}
        connected={presence.connected}
        onClose={() => setShowAccountModal(false)}
        onSaveProfile={(next) => {
          setUserProfile(next);
          showToast(`Signed in as ${next.displayName}`);
        }}
        onSignOut={() => {
          setUserProfile(null);
          showToast('Signed out of calling directory');
        }}
      />

      {presence.incomingInvite && (
        <IncomingCallModal
          invite={presence.incomingInvite}
          callerRisk={evaluateCallerRisk(
            presence.incomingInvite.fromPhone,
            blockedNumbers,
            threads,
            presence.onlineUsers
          )}
          onAccept={handleAcceptIncomingCall}
          onDecline={handleDeclineIncomingCall}
          onBlockAndDecline={handleBlockAndDecline}
        />
      )}

      <PrivacyLockModal
        open={privacyModalMode !== null}
        mode={privacyModalMode ?? 'manage'}
        unlockTargetLabel={
          pendingUnlockCategory ? getCategoryLabel(pendingUnlockCategory, customGroups) : undefined
        }
        settings={privacySettings}
        customGroups={customGroups}
        onClose={() => {
          setPrivacyModalMode(null);
          setPendingUnlockCategory(null);
        }}
        onUpdateSettings={(next) => {
          setPrivacySettings(next);
          if (!next.pinHash) {
            setUnlockedCategories([]);
          } else {
            const nextUnlocked = unlockedCategories.filter((c) => next.lockedCategories.includes(c));
            setUnlockedCategories(nextUnlocked);
            if (
              categoryFilter !== 'all' &&
              categoryFilter !== 'starred' &&
              categoryFilter !== 'archived' &&
              next.lockedCategories.includes(categoryFilter) &&
              !nextUnlocked.includes(categoryFilter)
            ) {
              setCategoryFilter('all');
            }
          }
        }}
        onUnlocked={() => {
          if (pendingUnlockCategory) {
            setUnlockedCategories((prev) =>
              prev.includes(pendingUnlockCategory) ? prev : [...prev, pendingUnlockCategory]
            );
            setCategoryFilter(pendingUnlockCategory);
          }
          setPendingUnlockCategory(null);
        }}
      />

      <SafetyNumberModal
        open={safetyNumberTarget !== null}
        peerName={safetyNumberTarget?.name ?? ''}
        peerPhone={safetyNumberTarget?.phone ?? ''}
        ownPublicKeyJwk={presence.devicePublicKeyJwk}
        peerPublicKeyJwk={safetyNumberTarget?.peerPublicKeyJwk ?? null}
        onClose={() => setSafetyNumberTarget(null)}
      />

      <RecycleBinModal
        open={showRecycleBin}
        entries={trash}
        retentionDays={appSettings.trashRetentionDays}
        onClose={() => setShowRecycleBin(false)}
        onRestore={handleRestoreTrashEntry}
        onDeleteForever={handleDeleteTrashForever}
        onEmptyTrash={handleEmptyTrash}
      />

      <ManageGroupsModal
        open={showManageGroups}
        customGroups={customGroups}
        threads={threads}
        onClose={() => setShowManageGroups(false)}
        onCreateGroup={handleCreateCustomGroup}
        onRenameGroup={handleRenameCustomGroup}
        onDeleteGroup={handleDeleteCustomGroup}
      />

      <ContactsModal
        open={showContactsModal}
        threads={threads}
        onlineUsers={presence.onlineUsers}
        favoriteKeys={favoriteContactKeys}
        blockedNumbers={blockedNumbers}
        onClose={() => setShowContactsModal(false)}
        onToggleFavorite={handleToggleFavoriteContact}
        onStartMessage={({ phone, name, channel }) =>
          handleStartMessageByPhone({ phone, name, channel })
        }
        onStartCall={handleStartCallByPhone}
        onBlockNumber={handleBlockNumber}
        onUnblockNumber={handleUnblockNumber}
      />

      {activeCall && (
        <ErrorBoundary
          label="Call screen"
          resetKey={activeCall.roomId}
          onReset={() => setActiveCall(null)}
          resetLabel="Close call"
        >
          <CallModal
            session={activeCall}
            displayName={userProfile?.displayName || 'You'}
            ringStatusText={
              activeCall.ringCallId && presence.outgoingRing?.callId === activeCall.ringCallId
                ? presence.outgoingRing.message
                : null
            }
            onEnd={handleEndCall}
          />
        </ErrorBoundary>
      )}

      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-16 md:bottom-4 left-4 z-40 px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-medium shadow-md"
        >
          Offline mode — showing cached messages
        </div>
      )}

      {zoomIndicatorVisible && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-28 md:top-16 left-1/2 -translate-x-1/2 z-50 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/92 text-white text-xs font-semibold shadow-lg backdrop-blur-sm whitespace-nowrap"
        >
          <ZoomIn className="h-3.5 w-3.5 text-teal-300 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">{formatZoomPercent(activeUiScale)}</span>
          {activeUiScale !== 1 && (
            <button
              type="button"
              onClick={resetZoom}
              className="pl-2 border-l border-white/25 text-teal-200 hover:text-white transition-colors cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      )}

      <MessagePopupBanner
        popup={messagePopup}
        onOpen={(popup) => {
          setMessagePopup(null);
          openConversationFromNotification(popup.senderHandle);
        }}
        onDismiss={() => setMessagePopup(null)}
        onMarkRead={(popup) => {
          markThreadReadByHandle(popup.senderHandle);
          setMessagePopup(null);
          showToast(`Marked ${popup.senderName} as read`);
        }}
        onCopyOtp={(otpCode) => {
          if (navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText(otpCode);
          }
          showToast(`Copied OTP ${otpCode}`);
        }}
      />

      <BackupRestoreModal
        mode={backupModalMode}
        getPayload={buildBackupPayload}
        onRestore={handleRestoreBackup}
        onClose={() => setBackupModalMode(null)}
        onNotify={showToast}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 md:bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
