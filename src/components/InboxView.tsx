import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BarChart3,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  EyeOff,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  Forward,
  Inbox,
  Info,
  KeyRound,
  Landmark,
  Lock,
  Mail,
  MailOpen,
  MapPin,
  MessageSquarePlus,
  Mic,
  MoreVertical,
  Package,
  Paperclip,
  Phone,
  Pin,
  PinOff,
  Plane,
  Plus,
  Reply,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  SmilePlus,
  Sparkles,
  Square,
  Star,
  Tag,
  TrainFront,
  Trash2,
  User,
  UserCheck,
  UserSquare2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { AttachmentSheet } from './AttachmentSheet';
import { SpendingInsightsModal } from './SpendingInsightsModal';
import {
  getOtpExpiryStatus,
  threadMatchesSearchFilter,
  type InboxSearchFilter,
} from '../utils/searchFilters';
import type { AttachmentAction } from './AttachmentSheet';
import { ForwardMessageModal } from './ForwardMessageModal';
import { LinkPreviewCard } from './LinkPreviewCard';
import { MessageInfoModal } from './MessageInfoModal';
import { MoveToGroupModal } from './MoveToGroupModal';
import { getAllCategoryIds, getCategoryLabel } from '../utils/classifier';
import { isValidPhoneNumber } from '../utils/phoneHelpers';
import {
  buildMapsLink,
  buildSmartReplies,
  buildVCardText,
  extractFirstUrl,
  extractSafePreviewUrl,
  formatAttachmentSummary,
  formatFileSize,
  processImageAttachment,
  readFileAsAttachment,
} from '../utils/samsungFeatures';
import {
  QUICK_REACTION_EMOJIS,
  RETENTION_WINDOW_LABELS,
  countMessagesOlderThan,
  detectSuspiciousLinks,
  extractBankSummary,
  formatCurrency,
  formatVoiceDuration,
  getScheduledPresetTimestamp,
  sortThreadsPinnedFirst,
} from '../utils/messagingHelpers';
import type { SchedulePreset } from '../utils/messagingHelpers';
import { extractTravelDeliveryDetails } from '../utils/travelParser';
import { buildCatchUpSummary } from '../utils/threadSummary';
import { countUnreadByCategory, formatMessageTime, formatRelativeTime, getLatestMessage } from '../utils/threadHelpers';
import { useVoiceNoteRecorder } from '../hooks/useVoiceNoteRecorder';
import { useThreadDragAndDrop } from '../hooks/useThreadDragAndDrop';
import type {
  CallMode,
  ChatMessage,
  ClassificationRule,
  CustomGroup,
  MessageAttachment,
  MessageCategory,
  MessageChannel,
  MessageReplyRef,
  MessageThread,
  OnlineUser,
  PrivacySettings,
  QuickResponse,
  RetentionWindow,
  ScheduledMessage,
  SimSubscription,
} from '../types';

export type CategoryFilter = 'all' | MessageCategory | 'starred' | 'archived';

interface InboxViewProps {
  threads: MessageThread[];
  scheduledMessages: ScheduledMessage[];
  onlineUsers: OnlineUser[];
  typingByPhone: Record<string, boolean>;
  currentActorId: string;
  categoryFilter: CategoryFilter;
  onChangeCategoryFilter: (category: CategoryFilter) => void;
  selectedThreadId: string | null;
  onSelectThread: (id: string | null) => void;
  onSendReply: (
    threadId: string,
    text: string,
    channel: MessageChannel,
    options?: {
      replyTo?: MessageReplyRef;
      attachment?: MessageAttachment;
      subscriptionId?: number | null;
    }
  ) => void;
  onScheduleReply: (threadId: string, text: string, channel: MessageChannel, sendAt: number) => void;
  onSendScheduledNow: (scheduleId: string) => void;
  onCancelScheduled: (scheduleId: string) => void;
  onToggleReaction: (threadId: string, messageId: string, emoji: string) => void;
  onToggleStarMessage: (threadId: string, messageId: string) => void;
  onTogglePinThread: (threadId: string) => void;
  onToggleMuteThread: (threadId: string) => void;
  onToggleArchiveThread: (threadId: string) => void;
  onToggleUnreadThread: (threadId: string) => void;
  onBulkAction: (threadIds: string[], action: 'read' | 'unread' | 'archive' | 'delete') => void;
  onDeleteSingleMessage: (threadId: string, messageId: string) => void;
  onForwardToThread: (targetThreadId: string, message: ChatMessage) => void;
  onForwardToPhone: (phone: string, message: ChatMessage) => void;
  onCleanupExpiredOtps: () => void;
  onTypingChange: (toPhone: string, isTyping: boolean) => void;
  onMoveCategory: (threadId: string, newCategory: MessageCategory) => void;
  onAddRule: (ruleData: Omit<ClassificationRule, 'id'>) => void;
  onDeleteThread: (threadId: string) => void;
  onOpenSimulator: () => void;
  onOpenNewMessage: () => void;
  onOpenContacts: () => void;
  onOpenRecycleBin: () => void;
  onOpenManageGroups: () => void;
  customGroups: CustomGroup[];
  onNotify: (message: string) => void;
  onStartCall: (thread: MessageThread, mode: CallMode) => void;
  privacySettings: PrivacySettings;
  otpRetention: RetentionWindow;
  trashCount: number;
  quickResponses: QuickResponse[];
  activeSims: SimSubscription[];
  defaultSimId: number | null;
  stripImageLocation: boolean;
  linkPreviewsEnabled: boolean;
  linkPreviewsContactsOnly: boolean;
  unlockedCategories: MessageCategory[];
  onOpenPrivacyModal: () => void;
  onRequestUnlockCategory: (cat: MessageCategory) => void;
  onOpenSafetyNumber: (peer: { name: string; phone: string; peerPublicKeyJwk: JsonWebKey | null }) => void;
  mobileShowDetail: boolean;
  onChangeMobileShowDetail: (show: boolean) => void;
  onRegisterOverlayCloser?: (closer: (() => boolean) | null) => void;
}

const CATEGORY_ITEMS: Array<{ id: CategoryFilter; label: string; icon: typeof Inbox }> = [
  { id: 'all', label: 'All Inbox', icon: Inbox },
  { id: 'otp', label: 'OTP', icon: KeyRound },
  { id: 'family', label: 'Family', icon: Users },
  { id: 'friends', label: 'Friends', icon: UserCheck },
  { id: 'others', label: 'Others', icon: User },
  { id: 'bank', label: 'Banks', icon: Landmark },
  { id: 'promo', label: 'Company & Promo', icon: Tag },
  { id: 'spam', label: 'Spam', icon: ShieldAlert },
];

const UTILITY_ITEMS: Array<{ id: CategoryFilter; label: string; icon: typeof Star }> = [
  { id: 'starred', label: 'Starred', icon: Star },
  { id: 'archived', label: 'Archived', icon: Archive },
];

const SCHEDULE_PRESETS: Array<{ id: SchedulePreset; label: string }> = [
  { id: '1m', label: 'In 1 min' },
  { id: '10m', label: 'In 10 min' },
  { id: '1h', label: 'In 1 hour' },
  { id: 'tomorrow9', label: 'Tomorrow 9 AM' },
];

function digitsOnly(input: string): string {
  return input.replace(/\D/g, '');
}

export function InboxView({
  threads,
  scheduledMessages,
  onlineUsers,
  typingByPhone,
  currentActorId,
  categoryFilter,
  onChangeCategoryFilter,
  selectedThreadId,
  onSelectThread,
  onSendReply,
  onScheduleReply,
  onSendScheduledNow,
  onCancelScheduled,
  onToggleReaction,
  onToggleStarMessage,
  onTogglePinThread,
  onToggleMuteThread,
  onToggleArchiveThread,
  onToggleUnreadThread,
  onBulkAction,
  onDeleteSingleMessage,
  onForwardToThread,
  onForwardToPhone,
  onCleanupExpiredOtps,
  onTypingChange,
  onMoveCategory,
  onAddRule,
  onDeleteThread,
  onOpenSimulator,
  onOpenNewMessage,
  onOpenContacts,
  onOpenRecycleBin,
  onNotify,
  onStartCall,
  privacySettings,
  otpRetention,
  trashCount,
  quickResponses,
  activeSims,
  defaultSimId,
  stripImageLocation,
  linkPreviewsEnabled,
  linkPreviewsContactsOnly,
  unlockedCategories,
  onOpenPrivacyModal,
  onRequestUnlockCategory,
  onOpenSafetyNumber,
  onOpenManageGroups,
  customGroups,
  mobileShowDetail,
  onChangeMobileShowDetail,
  onRegisterOverlayCloser,
}: InboxViewProps) {
  const [channelFilter, setChannelFilter] = useState<'all' | MessageChannel>('all');
  const [searchFilter, setSearchFilter] = useState<InboxSearchFilter>('all');
  const [showSpendingInsights, setShowSpendingInsights] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [draftsByThread, setDraftsByThread] = useState<Record<string, string>>({});
  const [replyChannel, setReplyChannel] = useState<MessageChannel>('chat');
  const [selectedSimId, setSelectedSimId] = useState<number | null>(defaultSimId);
  const [replyingTo, setReplyingTo] = useState<MessageReplyRef | null>(null);
  const [pendingAttachment, setPendingAttachment] = useState<MessageAttachment | null>(null);
  const [reactPickerMsgId, setReactPickerMsgId] = useState<string | null>(null);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [showScheduleMenu, setShowScheduleMenu] = useState(false);
  const [showThreadMenu, setShowThreadMenu] = useState(false);
  const [showAttachmentSheet, setShowAttachmentSheet] = useState(false);
  const [showQuickResponses, setShowQuickResponses] = useState(false);
  const [showContactSharePicker, setShowContactSharePicker] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedBulkIds, setSelectedBulkIds] = useState<string[]>([]);
  const [swipeOpenThreadId, setSwipeOpenThreadId] = useState<string | null>(null);
  const [forwardTarget, setForwardTarget] = useState<{
    message: ChatMessage;
    senderName: string;
  } | null>(null);
  const [infoTarget, setInfoTarget] = useState<{
    message: ChatMessage;
    thread: MessageThread;
  } | null>(null);
  const [moveGroupTarget, setMoveGroupTarget] = useState<{
    thread: MessageThread;
    messageText?: string;
    initialScope: 'similar' | 'sender';
  } | null>(null);
  const [lightboxImage, setLightboxImage] = useState<MessageAttachment | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [visibleThreadCount, setVisibleThreadCount] = useState(100);
  const [visibleMessageCount, setVisibleMessageCount] = useState(120);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const swipeStartRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const isTypingSentRef = useRef(false);

  const voiceRecorder = useVoiceNoteRecorder();
  const {
    dragState,
    recentDropCategory,
    floatingCardRef,
    getRowDragHandlers,
    shouldSuppressClick,
  } = useThreadDragAndDrop({
    enabled: !bulkMode,
    onMoveThread: onMoveCategory,
  });
  const isDraggingThread = dragState !== null;
  const isActivelyDragging = dragState?.phase === 'dragging';

  const onlineDigitsSet = useMemo(() => new Set(onlineUsers.map((u) => u.phoneDigits)), [onlineUsers]);

  const counts = useMemo(() => countUnreadByCategory(threads), [threads]);
  const starredThreadCount = useMemo(
    () => threads.filter((t) => t.messages.some((m) => m.starred)).length,
    [threads]
  );
  const archivedCount = useMemo(() => threads.filter((t) => t.archived).length, [threads]);
  const expiredOtpCount = useMemo(
    () => countMessagesOlderThan(threads, 'otp', otpRetention === 'off' ? '24h' : otpRetention),
    [threads, otpRetention]
  );
  const bankSummary = useMemo(() => extractBankSummary(threads), [threads]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = threads.filter((t) => {
      const threadLocked =
        Boolean(privacySettings.pinHash) &&
        privacySettings.lockedCategories.includes(t.category) &&
        !unlockedCategories.includes(t.category);
      if (threadLocked) return false;
      if (categoryFilter === 'archived') {
        if (!t.archived) return false;
      } else if (categoryFilter === 'starred') {
        if (!t.messages.some((m) => m.starred)) return false;
      } else {
        if (t.archived) return false;
        if (categoryFilter === 'all') {
          if (t.category === 'spam') return false;
        } else if (t.category !== categoryFilter) {
          return false;
        }
      }
      if (channelFilter !== 'all' && t.channel !== channelFilter) return false;
      if (!threadMatchesSearchFilter(t, searchFilter)) return false;
      if (q) {
        const hay = `${t.senderName} ${t.senderHandle} ${t.messages.map((m) => m.text).join(' ')}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
    return sortThreadsPinnedFirst(list);
  }, [threads, categoryFilter, channelFilter, searchFilter, searchQuery, privacySettings, unlockedCategories]);

  const activeThread = useMemo(
    () => filteredThreads.find((t) => t.id === selectedThreadId) ?? filteredThreads[0] ?? null,
    [selectedThreadId, filteredThreads]
  );

  const visibleThreads = useMemo(
    () => filteredThreads.slice(0, visibleThreadCount),
    [filteredThreads, visibleThreadCount]
  );
  const visibleMessages = useMemo(() => {
    if (!activeThread) return [];
    const total = activeThread.messages.length;
    return total > visibleMessageCount ? activeThread.messages.slice(total - visibleMessageCount) : activeThread.messages;
  }, [activeThread, visibleMessageCount]);
  const hiddenOlderMessageCount = activeThread ? Math.max(0, activeThread.messages.length - visibleMessages.length) : 0;

  const replyText = activeThread ? draftsByThread[activeThread.id] ?? '' : '';
  const setReplyText = (val: string) => {
    if (!activeThread) return;
    setDraftsByThread((prev) => {
      if (!val) {
        if (!(activeThread.id in prev)) return prev;
        const next = { ...prev };
        delete next[activeThread.id];
        return next;
      }
      return { ...prev, [activeThread.id]: val };
    });
  };

  const activeScheduled = useMemo(
    () => (activeThread ? scheduledMessages.filter((s) => s.threadId === activeThread.id) : []),
    [scheduledMessages, activeThread]
  );

  const activeHandleDigits = activeThread ? digitsOnly(activeThread.senderHandle) : '';
  const activePeer = useMemo(
    () => (activeHandleDigits ? onlineUsers.find((u) => u.phoneDigits === activeHandleDigits) ?? null : null),
    [onlineUsers, activeHandleDigits]
  );
  const isActivePeerOnline = Boolean(activePeer);
  const isActivePeerTyping = Boolean(activeHandleDigits && typingByPhone[activeHandleDigits]);
  const isActivePeerE2ee = Boolean(activePeer?.publicKeyJwk);

  const isCategoryLocked = (id: CategoryFilter): boolean => {
    if (id === 'all' || id === 'starred' || id === 'archived') return false;
    return (
      Boolean(privacySettings.pinHash) &&
      privacySettings.lockedCategories.includes(id) &&
      !unlockedCategories.includes(id)
    );
  };

  useEffect(() => {
    setSelectedSimId(defaultSimId);
  }, [defaultSimId]);

  useEffect(() => {
    if (activeThread) {
      setReplyChannel(isActivePeerOnline ? 'chat' : activeThread.channel);
      setReplyingTo(null);
      setPendingAttachment(null);
      setReactPickerMsgId(null);
      setSelectedMsgId(null);
      setShowScheduleMenu(false);
      setShowThreadMenu(false);
      setShowAttachmentSheet(false);
      setShowQuickResponses(false);
      setShowContactSharePicker(false);
      setSummaryExpanded(false);
      setVisibleMessageCount(120);
      if (typeof activeThread.simSubscriptionId === 'number' && activeSims.length > 0) {
        setSelectedSimId(activeThread.simSubscriptionId);
      } else {
        setSelectedSimId(defaultSimId);
      }
    }
  }, [activeThread?.id]);

  useEffect(() => {
    if (!onRegisterOverlayCloser) return;
    onRegisterOverlayCloser(() => {
      if (lightboxImage) {
        setLightboxImage(null);
        return true;
      }
      if (forwardTarget) {
        setForwardTarget(null);
        return true;
      }
      if (infoTarget) {
        setInfoTarget(null);
        return true;
      }
      if (showContactSharePicker) {
        setShowContactSharePicker(false);
        return true;
      }
      if (moveGroupTarget) {
        setMoveGroupTarget(null);
        return true;
      }
      if (showThreadMenu) {
        setShowThreadMenu(false);
        return true;
      }
      if (showAttachmentSheet) {
        if (showQuickResponses) {
          setShowQuickResponses(false);
        } else {
          setShowAttachmentSheet(false);
        }
        return true;
      }
      if (showScheduleMenu) {
        setShowScheduleMenu(false);
        return true;
      }
      if (reactPickerMsgId) {
        setReactPickerMsgId(null);
        return true;
      }
      if (selectedMsgId) {
        setSelectedMsgId(null);
        return true;
      }
      if (bulkMode) {
        setBulkMode(false);
        setSelectedBulkIds([]);
        return true;
      }
      if (swipeOpenThreadId) {
        setSwipeOpenThreadId(null);
        return true;
      }
      return false;
    });
    return () => onRegisterOverlayCloser(null);
  }, [
    onRegisterOverlayCloser,
    lightboxImage,
    forwardTarget,
    infoTarget,
    showContactSharePicker,
    moveGroupTarget,
    showThreadMenu,
    showAttachmentSheet,
    showQuickResponses,
    showScheduleMenu,
    reactPickerMsgId,
    selectedMsgId,
    bulkMode,
    swipeOpenThreadId,
  ]);

  useEffect(() => {
    setVisibleThreadCount(100);
  }, [categoryFilter, channelFilter, searchQuery]);

  const lastMessageId = activeThread?.messages[activeThread.messages.length - 1]?.id ?? null;
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread?.id, lastMessageId, isActivePeerTyping]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current !== null) window.clearTimeout(typingTimerRef.current);
    };
  }, []);

  const handleCopyOtp = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Clipboard fallback
    }
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 2000);
  };

  const handleDraftChange = (val: string) => {
    setReplyText(val);
    if (!activeThread || replyChannel !== 'chat' || !isValidPhoneNumber(activeThread.senderHandle)) return;

    if (!isTypingSentRef.current && val.trim().length > 0) {
      isTypingSentRef.current = true;
      onTypingChange(activeThread.senderHandle, true);
    }
    if (typingTimerRef.current !== null) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      if (isTypingSentRef.current && activeThread) {
        isTypingSentRef.current = false;
        onTypingChange(activeThread.senderHandle, false);
      }
    }, 1800);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread) return;
    const text = replyText.trim();
    if (!text && !pendingAttachment) return;

    if (isTypingSentRef.current) {
      isTypingSentRef.current = false;
      onTypingChange(activeThread.senderHandle, false);
    }

    onSendReply(activeThread.id, text, replyChannel, {
      replyTo: replyingTo ?? undefined,
      attachment: pendingAttachment ?? undefined,
      subscriptionId: replyChannel === 'sms' ? selectedSimId : undefined,
    });
    setReplyText('');
    setReplyingTo(null);
    setPendingAttachment(null);
    setShowScheduleMenu(false);
    setShowAttachmentSheet(false);
    setShowQuickResponses(false);
  };

  const handlePickImage = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    const processed = await processImageAttachment(file, { stripMetadata: stripImageLocation });
    if (processed) {
      setPendingAttachment(processed);
      setShowAttachmentSheet(false);
      if (stripImageLocation) {
        onNotify('Photo ready (location metadata stripped)');
      }
    } else {
      onNotify('Could not read selected image');
    }
  };

  const handlePickDocument = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    const result = await readFileAsAttachment(file);
    if (!result.ok) {
      onNotify(result.error);
      return;
    }
    setPendingAttachment(result.attachment);
    setShowAttachmentSheet(false);
  };

  const handleShareLocation = () => {
    setShowAttachmentSheet(false);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onNotify('Location sharing is not supported on this device');
      return;
    }
    onNotify('Getting your current location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const mapsUrl = buildMapsLink(latitude, longitude);
        setPendingAttachment({
          type: 'location',
          url: mapsUrl,
          name: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
          latitude,
          longitude,
        });
      },
      () => {
        onNotify('Could not access location — check permission');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleAttachmentAction = (action: AttachmentAction) => {
    if (action === 'gallery') {
      fileInputRef.current?.click();
      return;
    }
    if (action === 'camera') {
      cameraInputRef.current?.click();
      return;
    }
    if (action === 'file') {
      docInputRef.current?.click();
      return;
    }
    if (action === 'location') {
      handleShareLocation();
      return;
    }
    if (action === 'contact') {
      setShowAttachmentSheet(false);
      setShowContactSharePicker(true);
      return;
    }
    if (action === 'voice') {
      setShowAttachmentSheet(false);
      void handleToggleVoiceNote();
      return;
    }
    if (action === 'schedule') {
      setShowAttachmentSheet(false);
      if (!replyText.trim()) {
        onNotify('Type a message first to schedule it');
        return;
      }
      setShowScheduleMenu(true);
    }
  };

  const handleCopyMessageText = async (msg: ChatMessage) => {
    const content = msg.text.trim() || formatAttachmentSummary(msg.attachment);
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      onNotify('Copied to clipboard');
    } catch {
      onNotify('Unable to copy text');
    }
    setSelectedMsgId(null);
  };

  const toggleBulkSelectId = (id: string) => {
    setSelectedBulkIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkRun = (action: 'read' | 'unread' | 'archive' | 'delete') => {
    if (selectedBulkIds.length === 0) return;
    onBulkAction(selectedBulkIds, action);
    setSelectedBulkIds([]);
    setBulkMode(false);
  };

  const handleSchedulePreset = (preset: SchedulePreset) => {
    if (!activeThread || !replyText.trim()) return;
    onScheduleReply(activeThread.id, replyText.trim(), replyChannel, getScheduledPresetTimestamp(preset));
    setReplyText('');
    setReplyingTo(null);
    setShowScheduleMenu(false);
  };

  const handleToggleVoiceNote = async () => {
    if (!activeThread) return;
    if (voiceRecorder.isRecording) {
      const result = await voiceRecorder.stopAndCapture();
      if (result) {
        onSendReply(activeThread.id, '', replyChannel, {
          replyTo: replyingTo ?? undefined,
          attachment: {
            type: 'audio',
            url: result.dataUrl,
            durationSec: result.durationSec,
            mimeType: result.mimeType,
            transcript: result.transcript,
          },
          subscriptionId: replyChannel === 'sms' ? selectedSimId : undefined,
        });
        setReplyingTo(null);
      }
    } else {
      await voiceRecorder.startRecording();
    }
  };

  const startReplyTo = (msg: ChatMessage) => {
    if (!activeThread) return;
    const snippet = msg.text.trim()
      ? msg.text.trim().slice(0, 120)
      : formatAttachmentSummary(msg.attachment);
    setReplyingTo({
      id: msg.id,
      senderName: msg.direction === 'outgoing' ? 'You' : activeThread.senderName,
      text: snippet,
    });
    setReactPickerMsgId(null);
  };

  const latestActiveIncoming = activeThread
    ? [...activeThread.messages].reverse().find((m) => m.direction === 'incoming')
    : undefined;

  const smartReplies = useMemo(
    () => buildSmartReplies(latestActiveIncoming?.text, activeThread?.category),
    [latestActiveIncoming?.text, activeThread?.category]
  );

  const shareableContacts = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ id: string; name: string; phone: string }> = [];
    for (const t of threads) {
      if (t.category === 'spam' || !isValidPhoneNumber(t.senderHandle)) continue;
      const key = digitsOnly(t.senderHandle).slice(-10);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push({ id: t.id, name: t.senderName, phone: t.senderHandle });
    }
    return list.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 40);
  }, [threads]);

  const getSimBadge = (subId?: number, slot?: number): string | null => {
    if (typeof subId === 'number') {
      const match = activeSims.find((s) => s.subscriptionId === subId);
      if (match) return `SIM ${match.slotIndex + 1}`;
      if (activeSims.length > 1) return `SIM`;
    }
    if (typeof slot === 'number') return `SIM ${slot + 1}`;
    return null;
  };

  const activeTravelCard = useMemo(() => {
    if (!activeThread) return null;
    for (let i = activeThread.messages.length - 1; i >= 0; i--) {
      const m = activeThread.messages[i];
      if (m.direction !== 'incoming' || !m.text) continue;
      const parsed = extractTravelDeliveryDetails(m.text, activeThread.senderName);
      if (parsed) return parsed;
    }
    return null;
  }, [activeThread]);

  const activeCatchUpSummary = useMemo(
    () => (activeThread ? buildCatchUpSummary(activeThread) : null),
    [activeThread]
  );

  const privacyActive = Boolean(privacySettings.incognitoRead || privacySettings.pinHash);

  const customCategoryItems: Array<{ id: CategoryFilter; label: string; icon: typeof Folder }> =
    customGroups.map((g) => ({ id: g.id, label: g.name, icon: Folder }));

  const activeCategoryLabel =
    [...CATEGORY_ITEMS, ...customCategoryItems, ...UTILITY_ITEMS].find((c) => c.id === categoryFilter)
      ?.label ?? 'Inbox';

  const getCountForFilter = (id: CategoryFilter): number => {
    if (id === 'starred') return starredThreadCount;
    if (id === 'archived') return archivedCount;
    return counts[id] ?? 0;
  };

  return (
    <div className="flex flex-1 min-h-0 bg-white overflow-hidden">
      {/* Column 1: Smart Category Sidebar (desktop) */}
      <aside
        aria-label="Message categories"
        className="hidden lg:flex w-56 xl:w-60 shrink-0 flex-col border-r border-slate-200 bg-[#fafbfc] p-3"
      >
        <div className="space-y-2 mb-4">
          <button
            type="button"
            onClick={onOpenNewMessage}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            New message / call
          </button>
          <button
            type="button"
            onClick={onOpenContacts}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Users className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            Contacts
          </button>
          <button
            type="button"
            onClick={onOpenSimulator}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Test auto-sort
          </button>
        </div>

        <div className="space-y-0.5 flex-1 overflow-y-auto slim-scroll">
          {CATEGORY_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = categoryFilter === item.id;
            const count = getCountForFilter(item.id);
            const locked = isCategoryLocked(item.id);
            const isDropEligible = item.id !== 'all';
            const isHoveredTarget =
              isActivelyDragging && isDropEligible && dragState?.hoveredCategory === item.id;
            const isPulsingTarget = isDropEligible && recentDropCategory === item.id;
            const isSameAsSource =
              isActivelyDragging && isDropEligible && dragState?.thread.category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-drop-category={isDropEligible ? item.id : undefined}
                onClick={() => {
                  if (locked) {
                    onRequestUnlockCategory(item.id as MessageCategory);
                    return;
                  }
                  onChangeCategoryFilter(item.id);
                  onChangeMobileShowDetail(false);
                }}
                aria-pressed={active}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-all duration-150 cursor-pointer border ${
                  isHoveredTarget
                    ? isSameAsSource
                      ? 'bg-slate-100 border-slate-300 text-slate-600 scale-[1.02]'
                      : 'bg-teal-700 border-teal-700 text-white font-semibold scale-[1.04] shadow-md shadow-teal-900/15'
                    : isActivelyDragging && isDropEligible && !isSameAsSource
                    ? 'bg-teal-50/40 border-dashed border-teal-300/80 text-slate-800 font-medium'
                    : active
                    ? 'bg-teal-50 border-transparent text-teal-900 font-semibold'
                    : 'border-transparent text-slate-700 hover:bg-slate-100 font-medium'
                } ${isPulsingTarget ? 'drop-target-pulse' : ''}`}
              >
                <span className="flex items-center gap-2.5 truncate pointer-events-none">
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                      isHoveredTarget
                        ? isSameAsSource
                          ? 'text-slate-500'
                          : 'text-white scale-110'
                        : active
                        ? 'text-teal-700'
                        : item.id === 'spam'
                        ? 'text-rose-600'
                        : 'text-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                  {locked && (
                    <Lock className="h-3 w-3 opacity-60 shrink-0" aria-label="Locked tab" />
                  )}
                </span>
                <span
                  className={`text-xs font-mono tabular-nums pointer-events-none ${
                    isHoveredTarget && !isSameAsSource
                      ? 'text-teal-100 font-semibold'
                      : active
                      ? 'text-teal-800 font-semibold'
                      : 'text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}

          <div className="my-2.5 border-t border-slate-200" />

          <div className="px-3 pb-1 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Custom groups
            </span>
            <button
              type="button"
              onClick={onOpenManageGroups}
              aria-label="Create or manage custom groups"
              title="Create or manage custom groups"
              className="h-6 w-6 rounded-md flex items-center justify-center text-slate-500 hover:bg-teal-50 hover:text-teal-700 transition-colors cursor-pointer"
            >
              <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {customCategoryItems.length === 0 ? (
            <button
              type="button"
              onClick={onOpenManageGroups}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs font-medium text-teal-800 hover:bg-teal-50 transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>New group</span>
            </button>
          ) : (
            customCategoryItems.map((item) => {
              const Icon = item.icon;
              const active = categoryFilter === item.id;
              const count = getCountForFilter(item.id);
              const locked = isCategoryLocked(item.id);
              const isHoveredTarget = isActivelyDragging && dragState?.hoveredCategory === item.id;
              const isPulsingTarget = recentDropCategory === item.id;
              const isSameAsSource = isActivelyDragging && dragState?.thread.category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-drop-category={item.id}
                  onClick={() => {
                    if (locked) {
                      onRequestUnlockCategory(item.id as MessageCategory);
                      return;
                    }
                    onChangeCategoryFilter(item.id);
                    onChangeMobileShowDetail(false);
                  }}
                  aria-pressed={active}
                  className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-sm transition-all duration-150 cursor-pointer border ${
                    isHoveredTarget
                      ? isSameAsSource
                        ? 'bg-slate-100 border-slate-300 text-slate-600 scale-[1.02]'
                        : 'bg-teal-700 border-teal-700 text-white font-semibold scale-[1.04] shadow-md shadow-teal-900/15'
                      : isActivelyDragging && !isSameAsSource
                      ? 'bg-teal-50/40 border-dashed border-teal-300/80 text-slate-800 font-medium'
                      : active
                      ? 'bg-teal-50 border-transparent text-teal-900 font-semibold'
                      : 'border-transparent text-slate-700 hover:bg-slate-100 font-medium'
                  } ${isPulsingTarget ? 'drop-target-pulse' : ''}`}
                >
                  <span className="flex items-center gap-2.5 truncate pointer-events-none">
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                        isHoveredTarget
                          ? isSameAsSource
                            ? 'text-slate-500'
                            : 'text-white scale-110'
                          : active
                          ? 'text-teal-700'
                          : 'text-slate-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                    {locked && (
                      <Lock className="h-3 w-3 opacity-60 shrink-0" aria-label="Locked tab" />
                    )}
                  </span>
                  <span
                    className={`text-xs font-mono tabular-nums pointer-events-none ${
                      isHoveredTarget && !isSameAsSource
                        ? 'text-teal-100 font-semibold'
                        : active
                        ? 'text-teal-800 font-semibold'
                        : 'text-slate-500'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })
          )}

          <div className="my-2.5 border-t border-slate-200" />

          {UTILITY_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = categoryFilter === item.id;
            const count = getCountForFilter(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onChangeCategoryFilter(item.id);
                  onChangeMobileShowDetail(false);
                }}
                aria-pressed={active}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-50 text-teal-900 font-semibold'
                    : 'text-slate-700 hover:bg-slate-100 font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-teal-700' : item.id === 'starred' ? 'text-amber-500' : 'text-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <span
                  className={`text-xs font-mono tabular-nums ${
                    active ? 'text-teal-800 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onOpenRecycleBin}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-slate-100 font-medium transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5 truncate">
              <Trash2 className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              <span className="truncate">Recycle Bin</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">{trashCount}</span>
          </button>
        </div>

        <div className="pt-3 mt-3 border-t border-slate-200 space-y-2">
          <button
            type="button"
            onClick={onOpenPrivacyModal}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              privacyActive
                ? 'bg-teal-50 text-teal-900 border border-teal-200 hover:bg-teal-100/70'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Privacy &amp; Incognito</span>
            </span>
            {privacyActive && (
              <span className="text-[11px] font-medium text-teal-700 shrink-0">On</span>
            )}
          </button>
          <p className="px-1 text-[11px] text-slate-500 leading-relaxed">
            Pin, star, forward, quick-reply, schedule, or send E2EE Chat &amp; SMS.
          </p>
        </div>
      </aside>

      {/* Column 2: Thread List */}
      <section
        aria-label="Conversations"
        className={`${
          mobileShowDetail ? 'hidden md:flex' : 'flex'
        } w-full md:w-[340px] lg:w-[360px] xl:w-[390px] shrink-0 flex-col border-r border-slate-200 bg-white min-h-0`}
      >
        <div className="p-3.5 border-b border-slate-200 space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-base font-bold text-slate-900 tracking-tight truncate">
              {activeCategoryLabel}
            </h1>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setBulkMode((prev) => !prev);
                  setSelectedBulkIds([]);
                  setSwipeOpenThreadId(null);
                }}
                aria-pressed={bulkMode}
                aria-label="Select multiple conversations"
                title={bulkMode ? 'Exit selection' : 'Select'}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                  bulkMode
                    ? 'bg-teal-50 border-teal-300 text-teal-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{bulkMode ? 'Done' : 'Select'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenContacts}
                aria-label="Open contacts directory"
                title="Contacts"
                className="lg:hidden h-8 w-8 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 cursor-pointer"
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onOpenPrivacyModal}
                aria-label="Privacy and incognito settings"
                className={`lg:hidden h-8 w-8 flex items-center justify-center rounded-lg border cursor-pointer ${
                  privacyActive
                    ? 'bg-teal-50 border-teal-300 text-teal-800'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onOpenNewMessage}
                aria-label="New message or call"
                className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                New
              </button>
              <button
                type="button"
                onClick={onOpenSimulator}
                className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Test
              </button>
            </div>
          </div>

          {/* Search input */}
          <div className="relative">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search senders, codes, or amounts"
              aria-label="Search conversations"
              className="w-full pl-9 pr-8 py-2 text-sm rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-1 focus:ring-teal-700"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="h-6 w-6 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Quick search filter chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 slim-scroll" role="group" aria-label="Search filters">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'unread', label: 'Unread' },
                { id: 'starred', label: 'Starred' },
                { id: 'otp', label: 'OTP' },
                { id: 'media', label: 'Media' },
                { id: 'links', label: 'Links' },
              ] as Array<{ id: InboxSearchFilter; label: string }>
            ).map((chip) => {
              const active = searchFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSearchFilter(chip.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {/* Responsive category scroll strip (tablet/mobile only) */}
          <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-0.5 slim-scroll">
            {[...CATEGORY_ITEMS, ...customCategoryItems, ...UTILITY_ITEMS].map((item) => {
              const active = categoryFilter === item.id;
              const locked = isCategoryLocked(item.id);
              const isDropEligible =
                item.id !== 'all' && item.id !== 'starred' && item.id !== 'archived';
              const isHoveredTarget =
                isActivelyDragging && isDropEligible && dragState?.hoveredCategory === item.id;
              const isPulsingTarget = isDropEligible && recentDropCategory === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-drop-category={isDropEligible ? item.id : undefined}
                  onClick={() => {
                    if (locked) {
                      onRequestUnlockCategory(item.id as MessageCategory);
                      return;
                    }
                    onChangeCategoryFilter(item.id);
                  }}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer ${
                    isHoveredTarget
                      ? 'bg-teal-700 text-white scale-105 shadow-md'
                      : active
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  } ${isPulsingTarget ? 'drop-target-pulse' : ''}`}
                >
                  {locked && <Lock className="h-3 w-3 opacity-80" aria-label="Locked" />}
                  <span>{item.label}</span>{' '}
                  <span className="font-mono tabular-nums opacity-80">{getCountForFilter(item.id)}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={onOpenManageGroups}
              aria-label="Manage custom groups"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 bg-teal-50 text-teal-800 hover:bg-teal-100 cursor-pointer"
            >
              <FolderPlus className="h-3 w-3" aria-hidden="true" />
              <span>Groups</span>
            </button>
            <button
              type="button"
              onClick={onOpenRecycleBin}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>Bin</span>
              <span className="font-mono tabular-nums opacity-80">{trashCount}</span>
            </button>
          </div>

          {/* Channel filter segmented control */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100">
            {(['all', 'sms', 'chat'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                aria-pressed={channelFilter === ch}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  channelFilter === ch
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ch === 'all' ? 'All channels' : ch === 'sms' ? 'SMS' : 'Chat'}
              </button>
            ))}
          </div>

          {/* Local Bank Passbook Card (when viewing Banks tab) */}
          {categoryFilter === 'bank' && bankSummary.byCurrency.length > 0 && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-semibold text-slate-900">Local Expense Passbook</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {bankSummary.transactionCount} alerts
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSpendingInsights(true)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    <BarChart3 className="h-3 w-3" aria-hidden="true" />
                    Insights
                  </button>
                </div>
              </div>
              <div className="space-y-2 divide-y divide-slate-200/80">
                {bankSummary.byCurrency.map((bucket, idx) => (
                  <div
                    key={bucket.currency}
                    className={`grid grid-cols-3 gap-2 text-xs ${idx > 0 ? 'pt-2' : ''}`}
                  >
                    <div>
                      <div className="text-[11px] text-slate-500">In ({bucket.currency})</div>
                      <div className="font-mono font-semibold text-teal-800 tabular-nums">
                        +{formatCurrency(bucket.totalCredit, bucket.currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Out ({bucket.currency})</div>
                      <div className="font-mono font-semibold text-slate-900 tabular-nums">
                        -{formatCurrency(bucket.totalDebit, bucket.currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Net</div>
                      <div
                        className={`font-mono font-semibold tabular-nums ${
                          bucket.netFlow >= 0 ? 'text-teal-800' : 'text-rose-700'
                        }`}
                      >
                        {bucket.netFlow >= 0 ? '+' : ''}
                        {formatCurrency(bucket.netFlow, bucket.currency)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* OTP Cleanup Bar */}
          {categoryFilter === 'otp' && expiredOtpCount > 0 && (
            <div className="rounded-lg bg-teal-50 border border-teal-200 px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <span className="text-teal-900">
                {expiredOtpCount} expired OTP{expiredOtpCount === 1 ? '' : 's'} (&gt;
                {RETENTION_WINDOW_LABELS[otpRetention === 'off' ? '24h' : otpRetention]})
              </span>
              <button
                type="button"
                onClick={onCleanupExpiredOtps}
                className="font-semibold text-teal-800 hover:text-teal-950 underline underline-offset-2 whitespace-nowrap cursor-pointer"
              >
                Clean up
              </button>
            </div>
          )}
        </div>

        {/* Thread Rows */}
        <div className="flex-1 overflow-y-auto slim-scroll divide-y divide-slate-100 pb-14 md:pb-0">
          {filteredThreads.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-800">No messages match this view</p>
              <p className="text-xs text-slate-500 mt-1">
                {categoryFilter === 'starred'
                  ? 'Star any message inside a chat to bookmark it here.'
                  : categoryFilter === 'archived'
                  ? 'Archived conversations will appear here.'
                  : 'Try switching categories or test the auto-grouping engine with a sample message.'}
              </p>
              {categoryFilter !== 'starred' && categoryFilter !== 'archived' && (
                <button
                  type="button"
                  onClick={onOpenSimulator}
                  className="mt-4 px-3.5 py-2 rounded-lg text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 transition-colors cursor-pointer"
                >
                  Simulate a message
                </button>
              )}
            </div>
          ) : (
            <>
              {visibleThreads.map((thread) => {
                const latest = getLatestMessage(thread);
                const isSelected = activeThread?.id === thread.id;
                const isBulkChecked = selectedBulkIds.includes(thread.id);
                const isSwipeOpen = !bulkMode && swipeOpenThreadId === thread.id;
                const digits = digitsOnly(thread.senderHandle);
                const peerOnline = Boolean(digits && onlineDigitsSet.has(digits));
                const peerTyping = Boolean(digits && typingByPhone[digits]);
                const threadScheduledCount = scheduledMessages.filter((s) => s.threadId === thread.id).length;
                const previewText = latest
                  ? latest.text.trim()
                    ? latest.text
                    : formatAttachmentSummary(latest.attachment)
                  : 'No messages yet';

                return (
                  <div
                    key={thread.id}
                    className="relative overflow-hidden bg-white"
                    onTouchStart={(e) => {
                      if (bulkMode) return;
                      const touch = e.touches[0];
                      if (!touch) return;
                      swipeStartRef.current = { id: thread.id, x: touch.clientX, y: touch.clientY };
                    }}
                    onTouchMove={(e) => {
                      const start = swipeStartRef.current;
                      if (!start || start.id !== thread.id) return;
                      const touch = e.touches[0];
                      if (!touch) return;
                      const dx = touch.clientX - start.x;
                      const dy = touch.clientY - start.y;
                      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 36) {
                        if (dx < -36) setSwipeOpenThreadId(thread.id);
                        if (dx > 36 && swipeOpenThreadId === thread.id) setSwipeOpenThreadId(null);
                      }
                    }}
                    onTouchEnd={() => {
                      swipeStartRef.current = null;
                    }}
                  >
                    {/* Swipe-revealed quick actions tray (mobile) */}
                    {isSwipeOpen && (
                      <div className="absolute inset-y-0 right-0 flex items-stretch z-10 md:hidden">
                        <button
                          type="button"
                          onClick={() => {
                            onToggleUnreadThread(thread.id);
                            setSwipeOpenThreadId(null);
                          }}
                          aria-label={thread.unreadCount > 0 ? 'Mark read' : 'Mark unread'}
                          className="w-16 bg-slate-700 text-white text-[10px] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer"
                        >
                          {thread.unreadCount > 0 ? (
                            <MailOpen className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Mail className="h-4 w-4" aria-hidden="true" />
                          )}
                          <span>{thread.unreadCount > 0 ? 'Read' : 'Unread'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onToggleArchiveThread(thread.id);
                            setSwipeOpenThreadId(null);
                          }}
                          aria-label="Archive"
                          className="w-16 bg-teal-700 text-white text-[10px] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer"
                        >
                          <Archive className="h-4 w-4" aria-hidden="true" />
                          <span>Archive</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteThread(thread.id);
                            setSwipeOpenThreadId(null);
                          }}
                          aria-label="Delete"
                          className="w-16 bg-rose-600 text-white text-[10px] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      {...getRowDragHandlers(thread)}
                      title={bulkMode ? undefined : 'Drag onto a group folder to move'}
                      onClick={() => {
                        if (shouldSuppressClick()) return;
                        if (bulkMode) {
                          toggleBulkSelectId(thread.id);
                          return;
                        }
                        if (isSwipeOpen) {
                          setSwipeOpenThreadId(null);
                          return;
                        }
                        onSelectThread(thread.id);
                        onChangeMobileShowDetail(true);
                      }}
                      className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-700 ${
                        bulkMode ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing select-none'
                      } ${
                        dragState?.thread.id === thread.id
                          ? 'opacity-30 scale-[0.98] bg-teal-50/50'
                          : isSwipeOpen
                          ? '-translate-x-48'
                          : 'translate-x-0'
                      } ${
                        isBulkChecked
                          ? 'bg-teal-50'
                          : isSelected && !bulkMode
                          ? 'bg-teal-50/70'
                          : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      {bulkMode && (
                        <input
                          type="checkbox"
                          checked={isBulkChecked}
                          onChange={() => {}}
                          aria-label={`Select ${thread.senderName}`}
                          className="mt-2 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700 shrink-0 pointer-events-none"
                        />
                      )}
                      <Avatar name={thread.senderName} category={thread.category} src={thread.avatarUrl} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-sm truncate ${
                                thread.unreadCount > 0 ? 'font-bold text-slate-950' : 'font-semibold text-slate-900'
                              }`}
                            >
                              {thread.senderName}
                            </span>
                            {thread.muted && (
                              <BellOff className="h-3 w-3 text-slate-400 shrink-0" aria-label="Muted" />
                            )}
                          </span>
                          <span className="flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                            {thread.pinned && <Pin className="h-3 w-3 text-teal-700" aria-label="Pinned" />}
                            {latest ? formatRelativeTime(latest.timestamp) : ''}
                          </span>
                        </div>

                        <p
                          className={`text-[13px] truncate mt-0.5 leading-snug ${
                            peerTyping ? 'text-teal-700 font-medium' : 'text-slate-600'
                          }`}
                        >
                          {peerTyping
                            ? 'typing...'
                            : `${latest?.direction === 'outgoing' ? 'You: ' : ''}${previewText}`}
                        </p>

                        <div className="flex items-center gap-1.5 mt-1.5 text-[11px] text-slate-500 truncate">
                          <span className={thread.channel === 'chat' ? 'text-teal-800 font-medium' : 'font-medium'}>
                            {thread.channel === 'chat' ? 'Chat' : 'SMS'}
                          </span>
                          {peerOnline && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-teal-700 font-medium">Online</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className={thread.category === 'spam' ? 'text-rose-700 font-medium' : ''}>
                            {getCategoryLabel(thread.category, customGroups)}
                          </span>
                          {latest?.meta?.otpCode && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono font-medium text-slate-800 tabular-nums">
                                {latest.meta.otpCode}
                              </span>
                            </>
                          )}
                          {latest?.meta?.amount && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono font-medium text-slate-800 tabular-nums">
                                {latest.meta.amount}
                              </span>
                            </>
                          )}
                          {threadScheduledCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 font-medium tabular-nums">
                                {threadScheduledCount} scheduled
                              </span>
                            </>
                          )}
                          {thread.unreadCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-teal-800 tabular-nums">
                                {thread.unreadCount} new
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  </div>
                );
              })}
            {filteredThreads.length > visibleThreads.length && (
              <div className="p-3 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleThreadCount((prev) => prev + 100)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 transition-colors cursor-pointer"
                >
                  Show more conversations ({filteredThreads.length - visibleThreads.length} remaining)
                </button>
              </div>
            )}
            </>
          )}
        </div>

        {/* Sticky Bulk Selection Action Bar */}
        {bulkMode && (
          <div className="border-t border-slate-200 bg-slate-900 text-white px-3 py-2.5 flex items-center justify-between gap-2 shrink-0 pb-16 md:pb-2.5">
            <span className="text-xs font-semibold tabular-nums shrink-0">
              {selectedBulkIds.length} selected
            </span>
            <div className="flex items-center gap-1 overflow-x-auto slim-scroll">
              <button
                type="button"
                disabled={selectedBulkIds.length === 0}
                onClick={() => handleBulkRun('read')}
                className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-40 text-[11px] font-medium cursor-pointer whitespace-nowrap"
              >
                Read
              </button>
              <button
                type="button"
                disabled={selectedBulkIds.length === 0}
                onClick={() => handleBulkRun('unread')}
                className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-40 text-[11px] font-medium cursor-pointer whitespace-nowrap"
              >
                Unread
              </button>
              <button
                type="button"
                disabled={selectedBulkIds.length === 0}
                onClick={() => handleBulkRun('archive')}
                className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-40 text-[11px] font-medium cursor-pointer whitespace-nowrap"
              >
                Archive
              </button>
              <button
                type="button"
                disabled={selectedBulkIds.length === 0}
                onClick={() => handleBulkRun('delete')}
                className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Column 3: Active Conversation Pane */}
      <main
        aria-label="Conversation detail"
        className={`${
          mobileShowDetail ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col min-w-0 min-h-0 bg-[#f8f9fb] pb-14 md:pb-0`}
      >
        {!activeThread ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <h2 className="text-lg font-semibold text-slate-900">Select a conversation</h2>
            <p className="text-sm text-slate-500 mt-1 max-w-sm">
              Every incoming SMS and live internet chat is sorted automatically into OTP, Family, Friends, Others, Banks, Company &amp; Promo, or Spam.
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <div className="bg-white border-b border-slate-200 px-4 lg:px-5 py-3 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onChangeMobileShowDetail(false)}
                  aria-label="Back to conversation list"
                  className="md:hidden h-9 w-9 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <Avatar name={activeThread.senderName} category={activeThread.category} src={activeThread.avatarUrl} size="sm" />
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 truncate flex items-center gap-1.5">
                    <span className="truncate">{activeThread.senderName}</span>
                    {activeThread.pinned && <Pin className="h-3 w-3 text-teal-700 shrink-0" aria-hidden="true" />}
                  </h2>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
                    {isActivePeerTyping ? (
                      <span className="text-teal-700 font-medium">typing...</span>
                    ) : isActivePeerOnline ? (
                      <span className="text-teal-700 font-medium">Online on Postline</span>
                    ) : (
                      <span className="font-mono">{activeThread.senderHandle}</span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{activeThread.channel === 'chat' ? 'Internet chat' : 'Carrier SMS'}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {(activeThread.category === 'family' ||
                  activeThread.category === 'friends' ||
                  (activeThread.category !== 'spam' &&
                    activeThread.category !== 'otp' &&
                    isValidPhoneNumber(activeThread.senderHandle))) && (
                  <>
                    <button
                      type="button"
                      onClick={() => onStartCall(activeThread, 'audio')}
                      aria-label={`Audio call ${activeThread.senderName}`}
                      title={`Audio call ${activeThread.senderName}`}
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-teal-50 hover:text-teal-800 transition-colors cursor-pointer"
                    >
                      <Phone className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(activeThread, 'video')}
                      aria-label={`Video call ${activeThread.senderName}`}
                      title={`Video call ${activeThread.senderName}`}
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-teal-50 hover:text-teal-800 transition-colors cursor-pointer"
                    >
                      <Video className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                )}

                {isActivePeerE2ee && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenSafetyNumber({
                        name: activeThread.senderName,
                        phone: activeThread.senderHandle,
                        peerPublicKeyJwk: activePeer?.publicKeyJwk ?? null,
                      })
                    }
                    aria-label={`Verify encryption safety number with ${activeThread.senderName}`}
                    title="End-to-end encryption & safety number"
                    className="h-8 w-8 flex items-center justify-center rounded-lg text-teal-700 bg-teal-50 hover:bg-teal-100 transition-colors cursor-pointer"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onTogglePinThread(activeThread.id)}
                  aria-label={activeThread.pinned ? 'Unpin conversation' : 'Pin conversation'}
                  title={activeThread.pinned ? 'Unpin' : 'Pin to top'}
                  className={`h-8 w-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                    activeThread.pinned
                      ? 'text-teal-700 bg-teal-50'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                  }`}
                >
                  {activeThread.pinned ? <PinOff className="h-4 w-4" aria-hidden="true" /> : <Pin className="h-4 w-4" aria-hidden="true" />}
                </button>

                <button
                  type="button"
                  onClick={() => onToggleUnreadThread(activeThread.id)}
                  aria-label={activeThread.unreadCount > 0 ? 'Mark as read' : 'Mark as unread'}
                  title={activeThread.unreadCount > 0 ? 'Mark read' : 'Mark unread'}
                  className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer"
                >
                  {activeThread.unreadCount > 0 ? (
                    <MailOpen className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Mail className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onToggleMuteThread(activeThread.id)}
                  aria-label={activeThread.muted ? 'Unmute notifications' : 'Mute notifications'}
                  title={activeThread.muted ? 'Unmute' : 'Mute'}
                  className={`hidden sm:flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                    activeThread.muted
                      ? 'text-amber-700 bg-amber-50'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                  }`}
                >
                  {activeThread.muted ? <BellOff className="h-4 w-4" aria-hidden="true" /> : <Bell className="h-4 w-4" aria-hidden="true" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onToggleArchiveThread(activeThread.id);
                    if (!activeThread.archived) onChangeMobileShowDetail(false);
                  }}
                  aria-label={activeThread.archived ? 'Unarchive conversation' : 'Archive conversation'}
                  title={activeThread.archived ? 'Unarchive' : 'Archive'}
                  className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer"
                >
                  {activeThread.archived ? (
                    <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Archive className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>

                {activeThread.category === 'friends' && (
                  <button
                    type="button"
                    onClick={() => onMoveCategory(activeThread.id, 'family')}
                    title="Move permanently to Family"
                    aria-label="Move to Family"
                    className="hidden sm:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200/80 text-xs font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>To Family</span>
                  </button>
                )}

                <label htmlFor="move-category-select" className="sr-only">
                  Move sender to category
                </label>
                <select
                  id="move-category-select"
                  value={activeThread.category}
                  onChange={(e) => onMoveCategory(activeThread.id, e.target.value as MessageCategory)}
                  className="hidden sm:block max-w-[148px] px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700 cursor-pointer truncate"
                >
                  {getAllCategoryIds(customGroups).map((cat) => (
                    <option key={cat} value={cat}>
                      Group: {getCategoryLabel(cat, customGroups)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    setMoveGroupTarget({
                      thread: activeThread,
                      messageText: latestActiveIncoming?.text ?? '',
                      initialScope: 'similar',
                    })
                  }
                  aria-label="Move similar messages to a group"
                  title="Move similar messages to a group"
                  className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-teal-50 hover:text-teal-800 transition-colors cursor-pointer"
                >
                  <FolderInput className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteThread(activeThread.id);
                    onChangeMobileShowDetail(false);
                  }}
                  aria-label={`Delete conversation with ${activeThread.senderName}`}
                  className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>

                {/* Mobile More Actions menu (Move to group, Mute, Archive, Delete) */}
                <div className="relative sm:hidden">
                  <button
                    type="button"
                    onClick={() => setShowThreadMenu((prev) => !prev)}
                    aria-label="More conversation options"
                    aria-expanded={showThreadMenu}
                    className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <MoreVertical className="h-4 w-4" aria-hidden="true" />
                  </button>
                  {showThreadMenu && (
                    <>
                      <div
                        className="fixed inset-0 z-30"
                        onClick={() => setShowThreadMenu(false)}
                        aria-hidden="true"
                      />
                      <div
                        role="menu"
                        className="absolute right-0 top-10 z-40 w-56 rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 text-sm"
                      >
                        {activeThread.category === 'friends' && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setShowThreadMenu(false);
                              onMoveCategory(activeThread.id, 'family');
                            }}
                            className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-teal-800 hover:bg-teal-50/70 font-medium cursor-pointer"
                          >
                            <Users className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
                            <span>Move to Family (permanent)</span>
                          </button>
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setShowThreadMenu(false);
                            setMoveGroupTarget({
                              thread: activeThread,
                              messageText: latestActiveIncoming?.text ?? '',
                              initialScope: 'similar',
                            });
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-slate-800 hover:bg-slate-50 cursor-pointer"
                        >
                          <FolderInput className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
                          <span>Move to group…</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setShowThreadMenu(false);
                            onToggleUnreadThread(activeThread.id);
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-slate-800 hover:bg-slate-50 cursor-pointer"
                        >
                          {activeThread.unreadCount > 0 ? (
                            <MailOpen className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
                          ) : (
                            <Mail className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
                          )}
                          <span>{activeThread.unreadCount > 0 ? 'Mark as read' : 'Mark as unread'}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setShowThreadMenu(false);
                            onToggleMuteThread(activeThread.id);
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-slate-800 hover:bg-slate-50 cursor-pointer"
                        >
                          {activeThread.muted ? (
                            <Bell className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
                          ) : (
                            <BellOff className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
                          )}
                          <span>{activeThread.muted ? 'Unmute notifications' : 'Mute notifications'}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setShowThreadMenu(false);
                            onToggleArchiveThread(activeThread.id);
                            if (!activeThread.archived) onChangeMobileShowDetail(false);
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-slate-800 hover:bg-slate-50 cursor-pointer"
                        >
                          {activeThread.archived ? (
                            <ArchiveRestore className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
                          ) : (
                            <Archive className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
                          )}
                          <span>{activeThread.archived ? 'Unarchive conversation' : 'Archive conversation'}</span>
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setShowThreadMenu(false);
                            onDeleteThread(activeThread.id);
                            onChangeMobileShowDetail(false);
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Delete conversation</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Smart Contextual Banner (OTP / Bank / Spam) */}
            {activeThread.category === 'otp' && latestActiveIncoming?.meta?.otpCode && (
              <div className="bg-teal-50 border-b border-teal-200 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <KeyRound className="h-4 w-4 text-teal-800 shrink-0" aria-hidden="true" />
                  <div className="text-sm text-teal-950">
                    <span className="font-mono text-base font-bold tracking-wider tabular-nums mr-2">
                      {latestActiveIncoming.meta.otpCode}
                    </span>
                    <span
                      className={`text-xs ${
                        getOtpExpiryStatus(
                          latestActiveIncoming.timestamp,
                          latestActiveIncoming.meta.otpExpiresInMinutes
                        ).state === 'expired'
                          ? 'text-rose-600 font-semibold'
                          : 'text-teal-800'
                      }`}
                    >
                      {
                        getOtpExpiryStatus(
                          latestActiveIncoming.timestamp,
                          latestActiveIncoming.meta.otpExpiresInMinutes
                        ).label
                      }
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyOtp(latestActiveIncoming.meta!.otpCode!)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedCode === latestActiveIncoming.meta.otpCode ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy code
                    </>
                  )}
                </button>
              </div>
            )}

            {activeThread.category === 'bank' && latestActiveIncoming?.meta?.amount && (
              <div className="bg-white border-b border-slate-200 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <Landmark className="h-4 w-4 text-slate-600 shrink-0" aria-hidden="true" />
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {latestActiveIncoming.meta.transactionType === 'credit' ? '+' : '-'}
                      {latestActiveIncoming.meta.amount}
                    </span>
                    <span className="text-xs text-slate-500">
                      {latestActiveIncoming.meta.transactionType === 'credit' ? 'Credit deposit' : 'Card / account debit'}
                      {latestActiveIncoming.meta.merchant ? ` · ${latestActiveIncoming.meta.merchant}` : ''}
                      {latestActiveIncoming.meta.accountLast4 ? ` · •••• ${latestActiveIncoming.meta.accountLast4}` : ''}
                    </span>
                  </div>
                </div>
                <span className="text-xs text-slate-500">Parsed locally</span>
              </div>
            )}

            {activeThread.category === 'spam' && (
              <div className="bg-rose-50 border-b border-rose-200 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 text-xs text-rose-900">
                  <ShieldAlert className="h-4 w-4 text-rose-700 shrink-0" aria-hidden="true" />
                  <span>
                    Links and replies quarantined. {latestActiveIncoming?.meta?.reason ?? 'Suspected phishing message.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onMoveCategory(activeThread.id, 'friends')}
                  className="text-xs font-semibold text-rose-800 underline underline-offset-2 hover:text-rose-950 cursor-pointer whitespace-nowrap"
                >
                  Not spam
                </button>
              </div>
            )}

            {/* Smart Travel, Flight & Delivery Tracking Card */}
            {activeTravelCard && (
              <div className="bg-slate-50 border-b border-slate-200 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
                    {activeTravelCard.kind === 'flight' ? (
                      <Plane className="h-4 w-4" aria-hidden="true" />
                    ) : activeTravelCard.kind === 'train' ? (
                      <TrainFront className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Package className="h-4 w-4" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm">
                      {activeTravelCard.code && (
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {activeTravelCard.code}
                        </span>
                      )}
                      {activeTravelCard.route && (
                        <span className="font-semibold text-teal-800">{activeTravelCard.route}</span>
                      )}
                      {activeTravelCard.pnr && (
                        <span className="text-xs font-mono text-slate-600 tabular-nums">
                          PNR {activeTravelCard.pnr}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600">
                      {activeTravelCard.carrier && <span>{activeTravelCard.carrier}</span>}
                      {activeTravelCard.time && (
                        <span className="font-mono tabular-nums">{activeTravelCard.time}</span>
                      )}
                      {activeTravelCard.gateOrPlatform && (
                        <span className="font-medium text-slate-800">{activeTravelCard.gateOrPlatform}</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {activeTravelCard.status && (
                    <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-xs font-semibold text-teal-800 capitalize">
                      {activeTravelCard.status}
                    </span>
                  )}
                  {(activeTravelCard.pnr || activeTravelCard.code) && (
                    <button
                      type="button"
                      onClick={() => handleCopyOtp(activeTravelCard.pnr || activeTravelCard.code!)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {copiedCode === (activeTravelCard.pnr || activeTravelCard.code) ? (
                        <>
                          <Check className="h-3 w-3" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          {activeTravelCard.pnr ? 'Copy PNR' : 'Copy ID'}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Local Catch-Up Summary Strip */}
            {activeCatchUpSummary && (
              <div className="bg-white border-b border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => setSummaryExpanded((prev) => !prev)}
                  aria-expanded={summaryExpanded}
                  className="w-full px-4 lg:px-6 py-2 flex items-center justify-between gap-2 text-xs text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium truncate">
                    <Sparkles className="h-3.5 w-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                    <span>Catch-up summary</span>
                    <span className="text-slate-400 font-mono tabular-nums">
                      · {activeCatchUpSummary.messageCount} messages
                    </span>
                  </span>
                  {summaryExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  )}
                </button>
                {summaryExpanded && (
                  <div className="px-4 lg:px-6 pb-3 pt-0.5 space-y-1.5 text-xs text-slate-600">
                    <ul className="list-disc pl-4 space-y-1">
                      {activeCatchUpSummary.highlights.map((item, idx) => (
                        <li key={idx} className="leading-snug">{item}</li>
                      ))}
                    </ul>
                    {activeCatchUpSummary.latestQuestion && (
                      <div className="rounded-md bg-teal-50 border border-teal-200 px-2.5 py-1.5 text-teal-900">
                        <span className="font-semibold">Latest question: </span>
                        {activeCatchUpSummary.latestQuestion}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Message History */}
            <div className="flex-1 overflow-y-auto slim-scroll px-4 lg:px-6 py-5 space-y-4">
              {hiddenOlderMessageCount > 0 && (
                <div className="flex justify-center pb-1">
                  <button
                    type="button"
                    onClick={() => setVisibleMessageCount((prev) => prev + 120)}
                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-teal-800 bg-white border border-slate-200 hover:bg-teal-50 transition-colors cursor-pointer"
                  >
                    Load older messages ({hiddenOlderMessageCount.toLocaleString()} earlier)
                  </button>
                </div>
              )}
              {visibleMessages.map((msg) => {
                const isOut = msg.direction === 'outgoing';
                const suspiciousLinks = !isOut ? detectSuspiciousLinks(msg.text) : [];
                const pickerOpen = reactPickerMsgId === msg.id;
                const actionsOpen = pickerOpen || selectedMsgId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={`group flex flex-col ${isOut ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`flex items-end gap-1.5 max-w-full ${
                        isOut ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      <div
                        onClick={() =>
                          setSelectedMsgId((prev) => (prev === msg.id ? null : msg.id))
                        }
                        className={`max-w-[82%] sm:max-w-[520px] rounded-2xl px-4 py-2.5 text-sm leading-relaxed cursor-pointer sm:cursor-default ${
                          isOut
                            ? msg.channel === 'chat'
                              ? 'bg-teal-700 text-white rounded-br-sm'
                              : 'bg-slate-800 text-white rounded-br-sm'
                            : 'bg-white text-slate-900 border border-slate-200 rounded-bl-sm'
                        }`}
                      >
                        {msg.replyTo && (
                          <div
                            className={`mb-2 px-2.5 py-1.5 rounded-lg border-l-2 text-xs ${
                              isOut
                                ? 'bg-black/15 border-white/60 text-white/90'
                                : 'bg-slate-50 border-teal-700 text-slate-600'
                            }`}
                          >
                            <div className="font-semibold text-[11px]">{msg.replyTo.senderName}</div>
                            <div className="truncate">{msg.replyTo.text}</div>
                          </div>
                        )}

                        {msg.attachment?.type === 'image' && (
                          <button
                            type="button"
                            onClick={() => setLightboxImage(msg.attachment!)}
                            className="block mb-2 rounded-xl overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                            aria-label="Open attached photo"
                          >
                            <img
                              src={msg.attachment.url}
                              alt={msg.attachment.name || 'Attached photo'}
                              className="max-h-60 w-auto object-cover rounded-xl"
                            />
                          </button>
                        )}

                        {msg.attachment?.type === 'audio' && (
                          <div className="mb-1.5 min-w-[210px] space-y-1">
                            <audio
                              controls
                              src={msg.attachment.url}
                              className="w-full h-9"
                              aria-label="Voice note playback"
                            />
                            {msg.attachment.durationSec !== undefined && (
                              <div
                                className={`text-[11px] font-mono tabular-nums ${
                                  isOut ? 'text-white/75' : 'text-slate-500'
                                }`}
                              >
                                Voice note · {formatVoiceDuration(msg.attachment.durationSec)}
                              </div>
                            )}
                            {msg.attachment.transcript && (
                              <p
                                className={`mt-1 text-xs leading-snug italic border-l-2 pl-2 ${
                                  isOut
                                    ? 'border-white/50 text-white/90'
                                    : 'border-teal-600 text-slate-600'
                                }`}
                              >
                                “{msg.attachment.transcript}”
                              </p>
                            )}
                          </div>
                        )}

                        {msg.attachment?.type === 'file' && (
                          <a
                            href={msg.attachment.url}
                            download={msg.attachment.name || 'attachment'}
                            className={`mb-2 flex items-center gap-2.5 px-3 py-2 rounded-xl border ${
                              isOut
                                ? 'bg-black/15 border-white/25 text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-900'
                            }`}
                          >
                            <FileText className="h-5 w-5 shrink-0" aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold truncate">
                                {msg.attachment.name || 'Shared file'}
                              </div>
                              {msg.attachment.sizeBytes !== undefined && (
                                <div className="text-[11px] opacity-75 font-mono">
                                  {formatFileSize(msg.attachment.sizeBytes)}
                                </div>
                              )}
                            </div>
                            <Download className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
                          </a>
                        )}

                        {msg.attachment?.type === 'location' && (
                          <a
                            href={extractSafePreviewUrl(msg.attachment.url) ?? '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`mb-2 flex items-center gap-2.5 px-3 py-2 rounded-xl border ${
                              isOut
                                ? 'bg-black/15 border-white/25 text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-900'
                            }`}
                          >
                            <MapPin className={`h-5 w-5 shrink-0 ${isOut ? 'text-rose-200' : 'text-rose-600'}`} aria-hidden="true" />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold">Shared location</div>
                              <div className="text-[11px] opacity-80 font-mono truncate">
                                {msg.attachment.name || 'Open in Maps'}
                              </div>
                            </div>
                          </a>
                        )}

                        {msg.attachment?.type === 'contact' && (
                          <div
                            className={`mb-2 flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border ${
                              isOut
                                ? 'bg-black/15 border-white/25 text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-900'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <UserSquare2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold truncate">
                                  {msg.attachment.contactName || 'Contact card'}
                                </div>
                                {msg.attachment.contactPhone && (
                                  <div className="text-[11px] opacity-80 font-mono truncate">
                                    {msg.attachment.contactPhone}
                                  </div>
                                )}
                              </div>
                            </div>
                            <a
                              href={msg.attachment.url}
                              download={`${(msg.attachment.contactName || 'contact').replace(/[^a-z0-9-_ ]/gi, '')}.vcf`}
                              className={`text-[11px] font-semibold underline underline-offset-2 shrink-0 ${
                                isOut ? 'text-white' : 'text-teal-700'
                              }`}
                            >
                              Save
                            </a>
                          </div>
                        )}

                        {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}

                        {(() => {
                          if (!linkPreviewsEnabled || suspiciousLinks.length > 0 || activeThread.category === 'spam' || activeThread.category === 'otp') {
                            return null;
                          }
                          if (
                            linkPreviewsContactsOnly &&
                            activeThread.category !== 'family' &&
                            activeThread.category !== 'friends' &&
                            !isOut
                          ) {
                            return null;
                          }
                          const firstUrl = extractFirstUrl(msg.text);
                          return firstUrl ? <LinkPreviewCard url={firstUrl} isOutgoing={isOut} /> : null;
                        })()}

                        {suspiciousLinks.length > 0 && (
                          <div className="mt-2 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-xs text-amber-900 flex items-start gap-1.5">
                            <ShieldAlert className="h-3.5 w-3.5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>
                              Suspicious link detected ({suspiciousLinks[0]}). Avoid entering passwords or banking info.
                            </span>
                          </div>
                        )}

                        <div
                          className={`flex items-center justify-end gap-1.5 mt-1 text-[11px] font-mono tabular-nums ${
                            isOut ? 'text-white/75' : 'text-slate-400'
                          }`}
                        >
                          {msg.starred && (
                            <Star
                              className={`h-3 w-3 ${isOut ? 'text-amber-300 fill-amber-300' : 'text-amber-500 fill-amber-500'}`}
                              aria-label="Starred"
                            />
                          )}
                          {msg.e2ee && (
                            <Lock
                              className={`h-3 w-3 ${isOut ? 'text-teal-200' : 'text-teal-700'}`}
                              aria-label="End-to-end encrypted"
                            />
                          )}
                          {(() => {
                            const badge = msg.channel === 'sms' ? getSimBadge(msg.simSubscriptionId, msg.simSlot) : null;
                            return badge ? (
                              <>
                                <span>{badge}</span>
                                <span aria-hidden="true">·</span>
                              </>
                            ) : null;
                          })()}
                          <span>{msg.channel === 'chat' ? 'Chat' : 'SMS'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatMessageTime(msg.timestamp)}</span>
                          {isOut &&
                            (msg.status === 'read' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-teal-200" aria-label="Read" />
                            ) : msg.status === 'delivered' ? (
                              <CheckCheck className="h-3.5 w-3.5" aria-label="Delivered" />
                            ) : (
                              <Check className="h-3.5 w-3.5" aria-label="Sent" />
                            ))}
                        </div>
                      </div>

                      {/* Subtle per-message quick actions (hover on desktop, tap bubble on mobile) */}
                      <div
                        className={`flex flex-wrap items-center gap-0.5 max-w-[140px] sm:max-w-none transition-opacity ${
                          actionsOpen
                            ? 'opacity-100'
                            : 'opacity-0 pointer-events-none sm:pointer-events-auto group-hover:opacity-100 focus-within:opacity-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setReactPickerMsgId(pickerOpen ? null : msg.id)}
                          aria-label="Add reaction"
                          title="React"
                          className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                        >
                          <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startReplyTo(msg)}
                          aria-label="Reply to message"
                          title="Reply"
                          className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                        >
                          <Reply className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyMessageText(msg)}
                          aria-label="Copy message"
                          title="Copy"
                          className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMsgId(null);
                            setForwardTarget({ message: msg, senderName: isOut ? 'You' : activeThread.senderName });
                          }}
                          aria-label="Forward message"
                          title="Forward"
                          className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:text-teal-700 hover:bg-teal-50 cursor-pointer"
                        >
                          <Forward className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleStarMessage(activeThread.id, msg.id)}
                          aria-label={msg.starred ? 'Unstar message' : 'Star message'}
                          title={msg.starred ? 'Unstar' : 'Star'}
                          className={`h-7 w-7 flex items-center justify-center rounded-md cursor-pointer ${
                            msg.starred
                              ? 'text-amber-500 hover:bg-amber-50'
                              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/70'
                          }`}
                        >
                          <Star className={`h-3.5 w-3.5 ${msg.starred ? 'fill-amber-500' : ''}`} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMsgId(null);
                            setMoveGroupTarget({
                              thread: activeThread,
                              messageText: msg.text,
                              initialScope: msg.text.trim() ? 'similar' : 'sender',
                            });
                          }}
                          aria-label="Move messages like this to a group"
                          title="Move to group"
                          className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:text-teal-700 hover:bg-teal-50 cursor-pointer"
                        >
                          <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMsgId(null);
                            setInfoTarget({ message: msg, thread: activeThread });
                          }}
                          aria-label="Message info"
                          title="Info"
                          className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                        >
                          <Info className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMsgId(null);
                            onDeleteSingleMessage(activeThread.id, msg.id);
                          }}
                          aria-label="Delete message"
                          title="Delete"
                          className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Reaction picker bar */}
                    {pickerOpen && (
                      <div
                        role="group"
                        aria-label="Quick reactions"
                        className="mt-1 inline-flex items-center gap-0.5 bg-white border border-slate-200 rounded-full px-1.5 py-1 shadow-sm"
                      >
                        {QUICK_REACTION_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              onToggleReaction(activeThread.id, msg.id, emoji);
                              setReactPickerMsgId(null);
                            }}
                            aria-label={`React ${emoji}`}
                            className="h-7 w-7 rounded-full hover:bg-slate-100 text-sm flex items-center justify-center cursor-pointer"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Reactions summary row */}
                    {msg.reactions && msg.reactions.length > 0 && (
                      <div className={`flex flex-wrap items-center gap-1 mt-1 ${isOut ? 'justify-end' : 'justify-start'}`}>
                        {msg.reactions.map((r) => {
                          const mine = r.by.includes(currentActorId);
                          return (
                            <button
                              key={r.emoji}
                              type="button"
                              onClick={() => onToggleReaction(activeThread.id, msg.id, r.emoji)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border transition-colors cursor-pointer ${
                                mine
                                  ? 'bg-teal-50 border-teal-300 text-teal-900 font-semibold'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span>{r.emoji}</span>
                              <span className="font-mono text-[11px] tabular-nums">{r.by.length}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {isActivePeerTyping && (
                <div className="flex justify-start">
                  <div className="rounded-2xl rounded-bl-sm bg-white border border-slate-200 px-3.5 py-2 text-xs text-slate-500">
                    {activeThread.senderName} is typing...
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Scheduled Messages Strip */}
            {activeScheduled.length > 0 && (
              <div className="bg-amber-50 border-t border-amber-200 px-4 lg:px-6 py-2 space-y-1.5 shrink-0">
                {activeScheduled.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 text-xs text-amber-950">
                    <div className="flex items-center gap-2 min-w-0">
                      <Clock className="h-3.5 w-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                      <span className="truncate font-medium">“{item.text}”</span>
                      <span className="text-amber-800 whitespace-nowrap font-mono tabular-nums">
                        {formatMessageTime(item.sendAt)} · {item.channel.toUpperCase()}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSendScheduledNow(item.id)}
                        className="font-semibold text-teal-800 hover:underline cursor-pointer"
                      >
                        Send now
                      </button>
                      <button
                        type="button"
                        onClick={() => onCancelScheduled(item.id)}
                        aria-label="Cancel scheduled message"
                        className="text-rose-700 hover:underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Reply Composer */}
            <form onSubmit={handleSend} className="bg-white border-t border-slate-200 p-3 lg:px-6 lg:py-3.5 shrink-0 relative">
              {replyingTo && (
                <div className="mb-2 flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border-l-2 border-teal-700 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-teal-800">Replying to {replyingTo.senderName}: </span>
                    <span className="text-slate-600 truncate">{replyingTo.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingTo(null)}
                    aria-label="Cancel reply"
                    className="h-5 w-5 flex items-center justify-center rounded text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Local Smart Reply Suggestions */}
              {smartReplies.length > 0 && !replyText.trim() && !voiceRecorder.isRecording && (
                <div
                  role="group"
                  aria-label="Smart replies"
                  className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-0.5 slim-scroll"
                >
                  {smartReplies.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => setReplyText(suggestion)}
                      className="px-3 py-1 rounded-full border border-teal-200 bg-teal-50/70 hover:bg-teal-100 text-teal-900 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}

              {pendingAttachment && (
                <div className="mb-2 flex items-center gap-2.5 p-2 rounded-lg bg-slate-50 border border-slate-200 w-fit max-w-full">
                  {pendingAttachment.type === 'image' ? (
                    <img
                      src={pendingAttachment.url}
                      alt="Attachment preview"
                      className="h-12 w-12 rounded-md object-cover shrink-0"
                    />
                  ) : pendingAttachment.type === 'file' ? (
                    <FileText className="h-5 w-5 text-indigo-700 shrink-0" aria-hidden="true" />
                  ) : pendingAttachment.type === 'location' ? (
                    <MapPin className="h-5 w-5 text-rose-600 shrink-0" aria-hidden="true" />
                  ) : (
                    <UserSquare2 className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
                  )}
                  <span className="text-xs text-slate-700 max-w-[200px] truncate">
                    {formatAttachmentSummary(pendingAttachment)}
                    {pendingAttachment.sizeBytes ? ` (${formatFileSize(pendingAttachment.sizeBytes)})` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPendingAttachment(null)}
                    aria-label="Remove attachment"
                    className="h-6 w-6 flex items-center justify-center rounded text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {voiceRecorder.error && (
                <div className="mb-2 flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  <span>{voiceRecorder.error}</span>
                  <button
                    type="button"
                    onClick={voiceRecorder.clearError}
                    aria-label="Dismiss error"
                    className="text-rose-700 font-semibold cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-1 text-xs flex-wrap">
                  <span className="text-slate-500 mr-1">Send via</span>
                  <button
                    type="button"
                    onClick={() => setReplyChannel('chat')}
                    aria-pressed={replyChannel === 'chat'}
                    className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                      replyChannel === 'chat' ? 'bg-teal-50 text-teal-800' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setReplyChannel('sms')}
                    aria-pressed={replyChannel === 'sms'}
                    className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                      replyChannel === 'sms' ? 'bg-slate-200 text-slate-900' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    SMS
                  </button>
                  {replyChannel === 'sms' && activeSims.length > 1 && (
                    <select
                      aria-label="Select SIM card for SMS"
                      value={selectedSimId ?? ''}
                      onChange={(e) => setSelectedSimId(e.target.value ? Number(e.target.value) : null)}
                      className="ml-1 px-1.5 py-0.5 rounded-md border border-slate-300 bg-white text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      {activeSims.map((sim) => (
                        <option key={sim.subscriptionId} value={sim.subscriptionId}>
                          SIM {sim.slotIndex + 1} · {sim.carrierName || sim.displayName}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <span className="hidden sm:inline text-[11px] text-slate-400 truncate">
                  {replyChannel === 'chat'
                    ? isActivePeerOnline
                      ? isActivePeerE2ee
                        ? `E2EE live delivery${privacySettings.incognitoRead ? ' · incognito read on' : ''}`
                        : `Live internet delivery${privacySettings.incognitoRead ? ' · incognito read on' : ' · typing & read receipts on'}`
                      : 'Internet chat (peer offline — saved locally)'
                    : 'Carrier SMS (Android default SMS bridge)'}
                </span>
              </div>

              {/* Expanded Attachment & Quick Responses Sheet */}
              <AttachmentSheet
                open={showAttachmentSheet}
                quickResponses={quickResponses}
                showQuickResponses={showQuickResponses}
                onToggleQuickResponses={setShowQuickResponses}
                onAction={handleAttachmentAction}
                onSelectQuickResponse={(text) => {
                  setReplyText(replyText ? `${replyText} ${text}` : text);
                  setShowAttachmentSheet(false);
                  setShowQuickResponses(false);
                }}
                onClose={() => {
                  setShowAttachmentSheet(false);
                  setShowQuickResponses(false);
                }}
              />

              {/* Schedule popover */}
              {showScheduleMenu && (
                <div
                  role="dialog"
                  aria-label="Schedule message"
                  className="mb-2 flex flex-wrap items-center gap-1.5 p-2 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <span className="text-xs font-medium text-slate-600 mr-1">Send later:</span>
                  {SCHEDULE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSchedulePreset(preset.id)}
                      className="px-2.5 py-1 rounded-md bg-white border border-slate-300 hover:bg-teal-50 hover:border-teal-300 text-xs font-medium text-slate-800 cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowScheduleMenu(false)}
                    aria-label="Close schedule options"
                    className="ml-auto text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePickImage}
                  className="hidden"
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePickImage}
                  className="hidden"
                />
                <input
                  ref={docInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,.txt,.csv,.zip,.json,application/pdf,text/plain"
                  onChange={handlePickDocument}
                  className="hidden"
                />

                {voiceRecorder.isRecording ? (
                  <div className="flex-1 flex flex-col gap-1 px-3.5 py-2 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-900 min-w-0">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium flex items-center gap-2">
                        <Mic className="h-4 w-4 text-rose-600 shrink-0" aria-hidden="true" />
                        <span>
                          Recording voice note ·{' '}
                          <span className="font-mono tabular-nums">{formatVoiceDuration(voiceRecorder.elapsedSec)}</span>
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={voiceRecorder.cancelRecording}
                        className="text-xs font-semibold text-rose-700 hover:underline cursor-pointer shrink-0"
                      >
                        Cancel
                      </button>
                    </div>
                    {voiceRecorder.liveTranscript && (
                      <p className="text-xs text-rose-800/90 italic truncate">
                        “{voiceRecorder.liveTranscript}”
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAttachmentSheet((prev) => !prev);
                        setShowQuickResponses(false);
                        setShowScheduleMenu(false);
                      }}
                      aria-label="Open attachments and quick responses"
                      aria-expanded={showAttachmentSheet}
                      title="Attach or quick reply"
                      className={`h-10 w-10 flex items-center justify-center rounded-lg border transition-colors cursor-pointer shrink-0 ${
                        showAttachmentSheet
                          ? 'bg-teal-50 border-teal-300 text-teal-800'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-teal-800'
                      }`}
                    >
                      <Paperclip className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      placeholder={`Message ${activeThread.senderName}...`}
                      aria-label={`Reply to ${activeThread.senderName}`}
                      className="flex-1 min-w-0 px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
                    />
                    <button
                      type="button"
                      disabled={!replyText.trim()}
                      onClick={() => setShowScheduleMenu((prev) => !prev)}
                      aria-label="Schedule message"
                      title="Send later"
                      className="h-10 w-10 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-teal-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
                    >
                      <Clock className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                )}

                {!replyText.trim() && !pendingAttachment ? (
                  <button
                    type="button"
                    onClick={() => void handleToggleVoiceNote()}
                    aria-label={voiceRecorder.isRecording ? 'Stop and send voice note' : 'Record voice note'}
                    title={voiceRecorder.isRecording ? 'Stop and send voice note' : 'Record voice note'}
                    className={`inline-flex items-center justify-center gap-1.5 px-3.5 h-10 rounded-lg text-white text-sm font-semibold transition-colors cursor-pointer shrink-0 ${
                      voiceRecorder.isRecording ? 'bg-rose-600 hover:bg-rose-700' : 'bg-teal-700 hover:bg-teal-800'
                    }`}
                  >
                    {voiceRecorder.isRecording ? (
                      <>
                        <Square className="h-3.5 w-3.5 fill-white" aria-hidden="true" />
                        <span className="hidden sm:inline">Send</span>
                      </>
                    ) : (
                      <Mic className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 px-4 h-10 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Send</span>
                  </button>
                )}
              </div>
            </form>
          </>
        )}
      </main>

      {/* Lightbox Preview */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label="Close preview"
            className="absolute top-4 right-4 h-10 w-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <img
            src={lightboxImage.url}
            alt={lightboxImage.name || 'Full size preview'}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-[92vw] rounded-xl object-contain"
          />
        </div>
      )}

      <MoveToGroupModal
        open={moveGroupTarget !== null}
        thread={moveGroupTarget?.thread ?? null}
        threads={threads}
        customGroups={customGroups}
        messageText={moveGroupTarget?.messageText ?? ''}
        initialScope={moveGroupTarget?.initialScope ?? 'similar'}
        onClose={() => setMoveGroupTarget(null)}
        onMoveSender={onMoveCategory}
        onOpenManageGroups={onOpenManageGroups}
        onCreateKeywordRule={(pattern, category) => {
          onAddRule({
            label: `Group “${pattern}” in ${getCategoryLabel(category, customGroups)}`,
            matchType: 'keyword',
            pattern,
            targetCategory: category,
            enabled: true,
          });
        }}
      />

      <ForwardMessageModal
        open={forwardTarget !== null}
        message={forwardTarget?.message ?? null}
        sourceSenderName={forwardTarget?.senderName}
        threads={threads}
        onClose={() => setForwardTarget(null)}
        onForwardToThread={onForwardToThread}
        onForwardToPhone={onForwardToPhone}
      />

      <MessageInfoModal
        open={infoTarget !== null}
        message={infoTarget?.message ?? null}
        thread={infoTarget?.thread ?? null}
        activeSims={activeSims}
        customGroups={customGroups}
        onClose={() => setInfoTarget(null)}
      />

      {/* Quick Contact Card Picker */}
      {showContactSharePicker && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Share a contact card"
          onClick={() => setShowContactSharePicker(false)}
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm max-h-[75vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Share contact card</h3>
              <button
                type="button"
                onClick={() => setShowContactSharePicker(false)}
                aria-label="Close contact share picker"
                className="h-7 w-7 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto slim-scroll divide-y divide-slate-100">
              {shareableContacts.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No saved phone contacts found yet.
                </div>
              ) : (
                shareableContacts.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      const vcard = buildVCardText(c.name, c.phone);
                      setPendingAttachment({
                        type: 'contact',
                        url: `data:text/vcard;charset=utf-8,${encodeURIComponent(vcard)}`,
                        contactName: c.name,
                        contactPhone: c.phone,
                      });
                      setShowContactSharePicker(false);
                    }}
                    className="w-full px-4 py-3 text-left hover:bg-teal-50/60 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">{c.name}</div>
                      <div className="text-xs font-mono text-slate-500 truncate">{c.phone}</div>
                    </div>
                    <span className="text-xs font-semibold text-teal-700 shrink-0">Attach</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {/* Mobile / Tablet floating Group Drop Dock (appears while dragging a conversation) */}
      {isDraggingThread && (
        <div className="lg:hidden fixed inset-x-0 bottom-20 z-[60] flex justify-center px-3 pointer-events-none">
          <div
            data-drop-dock="true"
            aria-label="Drop on a group folder"
            className={`w-full max-w-md rounded-2xl bg-white/95 backdrop-blur-md border border-teal-200/90 shadow-2xl px-3 py-2.5 drop-dock-enter pointer-events-auto transition-opacity duration-150 ${
              dragState?.phase === 'absorbing' || dragState?.phase === 'canceling' ? 'opacity-0' : 'opacity-100'
            }`}
          >
            {(() => {
              const allDropGroups = [
                ...CATEGORY_ITEMS.filter((c) => c.id !== 'all'),
                ...customCategoryItems,
              ];
              return (
                <>
                  <div className="text-[11px] font-semibold text-slate-500 text-center mb-2 truncate">
                    {dragState?.hoveredCategory
                      ? dragState.hoveredCategory === dragState.thread.category
                        ? `Already in ${getCategoryLabel(dragState.hoveredCategory, customGroups)}`
                        : `Release to auto-group sender in ${getCategoryLabel(dragState.hoveredCategory, customGroups)}`
                      : `Drop onto any group (${allDropGroups.length}) · Auto-groups sender`}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 max-h-[38vh] overflow-y-auto slim-scroll">
                    {allDropGroups.map((item) => {
                      const Icon = item.icon;
                      const isHovered = isActivelyDragging && dragState?.hoveredCategory === item.id;
                      const isCurrent = dragState?.thread.category === item.id;
                      return (
                        <div
                          key={`dock-${item.id}`}
                          data-drop-category={item.id}
                          data-drop-hovered={isHovered ? 'true' : 'false'}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-transform duration-150 max-w-full ${
                            isHovered
                              ? isCurrent
                                ? 'bg-slate-200 border-slate-300 text-slate-600'
                                : 'bg-teal-700 border-teal-700 text-white scale-105 shadow-md shadow-teal-900/20'
                              : isCurrent
                              ? 'bg-slate-50 border-slate-200 text-slate-400'
                              : 'bg-teal-50/60 border-teal-200/80 text-teal-900'
                          }`}
                        >
                          <Icon
                            className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                              isHovered && !isCurrent ? 'scale-110' : ''
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate max-w-[116px]">{item.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Fluid floating preview card following cursor / finger during drag */}
      {dragState && (
        <div
          ref={floatingCardRef}
          aria-hidden="true"
          className={`fixed top-0 left-0 z-[70] pointer-events-none w-64 rounded-2xl bg-white/95 backdrop-blur-md border px-3.5 py-2.5 shadow-2xl shadow-slate-900/20 will-change-transform ${
            dragState.hoveredCategory && dragState.hoveredCategory !== dragState.thread.category
              ? 'border-teal-500 ring-2 ring-teal-500/25'
              : 'border-slate-200'
          } ${
            dragState.phase === 'absorbing'
              ? 'transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]'
              : dragState.phase === 'canceling'
              ? 'transition-[transform,opacity] duration-200 ease-out'
              : 'drag-card-lift'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Avatar
              name={dragState.thread.senderName}
              category={dragState.thread.category}
              src={dragState.thread.avatarUrl}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {dragState.thread.senderName}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {dragState.hoveredCategory
                  ? dragState.hoveredCategory === dragState.thread.category
                    ? `Already in ${getCategoryLabel(dragState.hoveredCategory, customGroups)}`
                    : `Move to ${getCategoryLabel(dragState.hoveredCategory, customGroups)}`
                  : getLatestMessage(dragState.thread)?.text || 'Drag to a group folder'}
              </div>
            </div>
            {dragState.hoveredCategory && dragState.hoveredCategory !== dragState.thread.category && (
              <FolderInput className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
            )}
          </div>
        </div>
      )}

      <SpendingInsightsModal
        open={showSpendingInsights}
        threads={threads}
        onClose={() => setShowSpendingInsights(false)}
      />
    </div>
  );
}
