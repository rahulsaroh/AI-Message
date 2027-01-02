export type BuiltInCategory = 'otp' | 'family' | 'friends' | 'others' | 'bank' | 'promo' | 'spam';

export type CustomGroupId = `custom:${string}`;

export type MessageCategory = BuiltInCategory | CustomGroupId;

export interface CustomGroup {
  id: CustomGroupId;
  name: string;
  createdAt: number;
}

export type MessageChannel = 'sms' | 'chat';

export type AppView = 'inbox' | 'calls' | 'rules' | 'settings';

export type CallMode = 'audio' | 'video';

export interface UserProfile {
  phone: string;
  displayName: string;
}

export interface OnlineUser {
  phoneDigits: string;
  phone: string;
  displayName: string;
  socketCount: number;
  publicKeyJwk?: JsonWebKey;
}

export interface BlockedNumberEntry {
  phoneDigits: string;
  phone: string;
  label?: string;
  reason: 'spam' | 'blocked';
  addedAt: number;
}

export interface PrivacySettings {
  incognitoRead: boolean;
  autoBlockSpammers: boolean;
  lockedCategories: MessageCategory[];
  pinHash?: string;
  pinSalt?: string;
}

export type RetentionWindow = 'off' | '15m' | '1h' | '24h' | '3d' | '7d' | '15d' | '30d';

export type TrashRetentionDays = 7 | 14 | 30;

export interface SimSubscription {
  subscriptionId: number;
  slotIndex: number;
  displayName: string;
  carrierName: string;
  phoneNumber?: string;
}

export interface QuickResponse {
  id: string;
  title: string;
  text: string;
}

export type ThemeMode = 'light' | 'dark' | 'system';

export interface AppSettings {
  otpAutoDelete: RetentionWindow;
  promoAutoDelete: RetentionWindow;
  spamAutoDelete: RetentionWindow;
  groupAutoDelete: Record<string, RetentionWindow>;
  trashEnabled: boolean;
  trashRetentionDays: TrashRetentionDays;
  stripImageLocation: boolean;
  linkPreviewsEnabled: boolean;
  linkPreviewsContactsOnly: boolean;
  deleteFromCarrierSms: boolean;
  defaultSimId: number | null;
  mutedSimIds: number[];
  uiScale: number;
  pinchZoomEnabled: boolean;
  messagePopupsEnabled: boolean;
  messageSoundEnabled: boolean;
  themeMode: ThemeMode;
}

export interface IncomingCallInvite {
  callId: string;
  roomId: string;
  fromPhone: string;
  fromName: string;
  toPhone: string;
  mode: CallMode;
  createdAt: number;
}

export interface CallSessionTarget {
  roomId: string;
  peerName: string;
  peerPhone?: string;
  ringCallId?: string;
  threadId?: string;
  avatarUrl?: string;
  mode: CallMode;
}

export interface CallLogEntry {
  id: string;
  roomId: string;
  peerName: string;
  threadId?: string;
  avatarUrl?: string;
  mode: CallMode;
  direction: 'outgoing' | 'joined';
  status: 'connected' | 'unanswered';
  durationSec: number;
  timestamp: number;
}

export interface NativeCallLogEntry {
  id: string;
  number: string;
  contactName?: string;
  timestamp: number;
  duration: number;
  type: 'incoming' | 'outgoing' | 'missed' | 'rejected' | 'blocked' | 'voicemail' | 'unknown';
  isNew: boolean;
}

export interface CallLogPermissionStatus {
  callLog: 'granted' | 'denied' | 'prompt';
  contacts: 'granted' | 'denied' | 'prompt';
}

export type RoadmapStatus = 'planned' | 'in_progress' | 'done';

export type PlatformTag = 'Android' | 'iOS' | 'Windows' | 'Core';

export interface ClassificationMeta {
  otpCode?: string;
  otpExpiresInMinutes?: number;
  transactionType?: 'debit' | 'credit';
  amount?: string;
  accountLast4?: string;
  merchant?: string;
  spamSignals?: string[];
  reason: string;
  matchedRuleId?: string;
  confidence: 'high' | 'medium';
}

export interface MessageReaction {
  emoji: string;
  by: string[];
}

export interface MessageReplyRef {
  id: string;
  senderName: string;
  text: string;
}

export interface MessageAttachment {
  type: 'image' | 'audio' | 'file' | 'location' | 'contact';
  url: string;
  name?: string;
  sizeBytes?: number;
  durationSec?: number;
  mimeType?: string;
  transcript?: string;
  latitude?: number;
  longitude?: number;
  contactName?: string;
  contactPhone?: string;
}

export interface ScheduledMessage {
  id: string;
  threadId: string;
  text: string;
  channel: MessageChannel;
  sendAt: number;
  createdAt: number;
}

export interface EncryptedChatEnvelope {
  alg: 'ECDH-P256+AES-GCM-256';
  iv: string;
  ct: string;
  senderPublicKeyJwk: JsonWebKey;
}

export interface ChatMessage {
  id: string;
  clientId?: string;
  text: string;
  timestamp: number;
  direction: 'incoming' | 'outgoing';
  channel: MessageChannel;
  status?: 'sent' | 'delivered' | 'read';
  meta?: ClassificationMeta;
  replyTo?: MessageReplyRef;
  reactions?: MessageReaction[];
  starred?: boolean;
  attachment?: MessageAttachment;
  e2ee?: boolean;
  simSlot?: number;
  simSubscriptionId?: number;
  simCarrier?: string;
}

export interface MessageThread {
  id: string;
  senderName: string;
  senderHandle: string;
  channel: MessageChannel;
  category: MessageCategory;
  categoryLockedByRule?: boolean;
  classificationReason: string;
  avatarUrl?: string;
  isGroup?: boolean;
  relationship?: 'family' | 'friend';
  isSavedContact?: boolean;
  unreadCount: number;
  pinned?: boolean;
  muted?: boolean;
  archived?: boolean;
  simSlot?: number;
  simSubscriptionId?: number;
  simCarrier?: string;
  messages: ChatMessage[];
}

export interface TrashEntry {
  id: string;
  kind: 'thread' | 'message';
  deletedAt: number;
  thread: MessageThread;
  message?: ChatMessage;
  sourceThreadId?: string;
}

export interface ClassificationRule {
  id: string;
  label: string;
  matchType: 'sender' | 'keyword';
  pattern: string;
  targetCategory: MessageCategory;
  enabled: boolean;
  builtIn?: boolean;
}

export interface RoadmapMilestone {
  id: string;
  title: string;
  description: string;
  platforms: PlatformTag[];
  effort: string;
  techStack: string;
  defaultStatus: RoadmapStatus;
  caveat?: string;
}

export interface RoadmapPhase {
  id: string;
  index: string;
  title: string;
  timeframe: string;
  goal: string;
  deliverable: string;
  milestones: RoadmapMilestone[];
}
