import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type { NativeSmsRecord } from './smsMapper';
import type { SimSubscription } from '../types';

export interface SmsPermissionStatus {
  sms: 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale';
  contacts: 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale';
  isDefaultSmsApp: boolean;
}

export interface DeviceContact {
  id: string;
  name: string;
  phone: string;
}

export interface SmsInboxPage {
  messages: NativeSmsRecord[];
  total: number;
  offset: number;
  hasMore: boolean;
}

interface PostlineSmsNativePlugin {
  getPermissionStatus(): Promise<SmsPermissionStatus>;
  requestSmsPermissions(): Promise<SmsPermissionStatus>;
  requestContactsPermission(): Promise<{ granted: boolean }>;
  readContacts(): Promise<{ contacts: DeviceContact[] }>;
  getSimSubscriptions(): Promise<{ sims: SimSubscription[] }>;
  isDefaultSmsApp(): Promise<{ isDefault: boolean }>;
  requestDefaultSmsRole(): Promise<{ isDefault: boolean }>;
  readInbox(options?: { limit?: number; offset?: number }): Promise<SmsInboxPage>;
  sendSms(options: { phoneNumber: string; text: string; subscriptionId?: number }): Promise<{ sent: boolean }>;
  deleteSmsThread(options: { address: string }): Promise<{ deleted: number }>;
  deleteSmsMessage(options: { id: string }): Promise<{ deleted: number }>;
  getNotificationPermissionStatus(): Promise<{
    state: 'granted' | 'denied' | 'default';
    enabledInSystem: boolean;
  }>;
  requestNotificationPermission(): Promise<{
    state: 'granted' | 'denied' | 'default';
    enabledInSystem: boolean;
  }>;
  showMessageNotification(options: {
    senderName: string;
    senderHandle: string;
    body: string;
    channel: 'sms' | 'chat';
    timestamp?: number;
    skipDedup?: boolean;
  }): Promise<{ shown: boolean }>;
  clearNotification(options: { senderHandle: string }): Promise<void>;
  setActiveConversation(options: { senderHandle?: string | null; visible: boolean }): Promise<void>;
  consumePendingNotificationTap(): Promise<{ senderHandle?: string; channel?: 'sms' | 'chat' }>;
  addListener(
    eventName: 'smsReceived',
    listenerFunc: (sms: NativeSmsRecord) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'smsInboxChanged',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'notificationTapped',
    listenerFunc: (payload: { senderHandle: string; channel: 'sms' | 'chat' }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'notificationMarkedRead',
    listenerFunc: (payload: { senderHandle: string; channel: 'sms' | 'chat' }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'notificationInlineReply',
    listenerFunc: (payload: { senderHandle: string; channel: 'sms' | 'chat'; text: string }) => void
  ): Promise<PluginListenerHandle>;
}

const PostlineSms = registerPlugin<PostlineSmsNativePlugin>('PostlineSms');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function getSmsPermissionStatus(): Promise<SmsPermissionStatus | null> {
  if (!isNativeAndroid()) return null;
  return PostlineSms.getPermissionStatus();
}

export async function requestSmsPermissions(): Promise<SmsPermissionStatus | null> {
  if (!isNativeAndroid()) return null;
  return PostlineSms.requestSmsPermissions();
}

export async function requestContactsPermission(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  const res = await PostlineSms.requestContactsPermission();
  return Boolean(res.granted);
}

export async function readNativeContacts(): Promise<DeviceContact[]> {
  if (!isNativeAndroid()) return [];
  const res = await PostlineSms.readContacts();
  return res.contacts ?? [];
}

export async function getActiveSims(): Promise<SimSubscription[]> {
  if (!isNativeAndroid() || !Capacitor.isPluginAvailable('PostlineSms')) return [];
  try {
    const res = await PostlineSms.getSimSubscriptions();
    return Array.isArray(res?.sims) ? res.sims : [];
  } catch {
    return [];
  }
}

export async function requestDefaultSmsRole(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  const res = await PostlineSms.requestDefaultSmsRole();
  return res.isDefault;
}

export async function readNativeSmsInboxPage(options?: {
  limit?: number;
  offset?: number;
}): Promise<SmsInboxPage> {
  if (!isNativeAndroid()) {
    return { messages: [], total: 0, offset: 0, hasMore: false };
  }
  const res = await PostlineSms.readInbox({
    limit: options?.limit ?? 500,
    offset: options?.offset ?? 0,
  });
  const messages = res.messages ?? [];
  const offset = typeof res.offset === 'number' ? res.offset : (options?.offset ?? 0);
  const total = typeof res.total === 'number' ? res.total : offset + messages.length;
  const hasMore = typeof res.hasMore === 'boolean' ? res.hasMore : false;
  return { messages, total, offset, hasMore };
}

export async function readNativeSmsInbox(limit = 250): Promise<NativeSmsRecord[]> {
  const page = await readNativeSmsInboxPage({ limit, offset: 0 });
  return page.messages;
}

export async function readAllNativeSmsInbox(options?: {
  batchSize?: number;
  onProgress?: (loaded: number, total: number) => void;
}): Promise<NativeSmsRecord[]> {
  if (!isNativeAndroid()) return [];
  const batchSize = options?.batchSize ?? 500;
  const allMessages: NativeSmsRecord[] = [];
  let offset = 0;

  while (true) {
    const page = await readNativeSmsInboxPage({ limit: batchSize, offset });
    if (page.messages.length === 0) break;
    allMessages.push(...page.messages);
    offset += page.messages.length;
    options?.onProgress?.(allMessages.length, Math.max(page.total, allMessages.length));
    if (!page.hasMore) break;
  }

  return allMessages;
}

export async function sendNativeSms(
  phoneNumber: string,
  text: string,
  subscriptionId?: number | null
): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  const res = await PostlineSms.sendSms({
    phoneNumber,
    text,
    ...(typeof subscriptionId === 'number' ? { subscriptionId } : {}),
  });
  return res.sent;
}

export async function deleteNativeSmsThread(address: string): Promise<number> {
  if (!isNativeAndroid() || !address.trim()) return 0;
  try {
    const res = await PostlineSms.deleteSmsThread({ address: address.trim() });
    return typeof res?.deleted === 'number' ? res.deleted : 0;
  } catch {
    return 0;
  }
}

export async function deleteNativeSmsMessage(messageId: string): Promise<number> {
  if (!isNativeAndroid() || !messageId.startsWith('sms-')) return 0;
  const rawId = messageId.slice(4).trim();
  if (!/^\d+$/.test(rawId)) return 0;
  try {
    const res = await PostlineSms.deleteSmsMessage({ id: rawId });
    return typeof res?.deleted === 'number' ? res.deleted : 0;
  } catch {
    return 0;
  }
}

export async function listenForIncomingSms(
  onReceive: (sms: NativeSmsRecord) => void
): Promise<() => void> {
  if (!isNativeAndroid()) return () => {};
  const handle = await PostlineSms.addListener('smsReceived', onReceive);
  return () => {
    void handle.remove();
  };
}

export async function listenForSmsInboxChanges(
  onChange: () => void
): Promise<() => void> {
  if (!isNativeAndroid()) return () => {};
  const handle = await PostlineSms.addListener('smsInboxChanged', onChange);
  return () => {
    void handle.remove();
  };
}

export async function getNativeNotificationStatus(): Promise<{
  state: 'granted' | 'denied' | 'default';
  enabledInSystem: boolean;
} | null> {
  if (!isNativeAndroid() || !Capacitor.isPluginAvailable('PostlineSms')) return null;
  try {
    return await PostlineSms.getNotificationPermissionStatus();
  } catch {
    return null;
  }
}

export async function requestNativeNotificationPermission(): Promise<{
  state: 'granted' | 'denied' | 'default';
  enabledInSystem: boolean;
} | null> {
  if (!isNativeAndroid() || !Capacitor.isPluginAvailable('PostlineSms')) return null;
  try {
    return await PostlineSms.requestNotificationPermission();
  } catch {
    return null;
  }
}

export async function showNativeMessageNotification(options: {
  senderName: string;
  senderHandle: string;
  body: string;
  channel: 'sms' | 'chat';
  timestamp?: number;
  skipDedup?: boolean;
}): Promise<boolean> {
  if (!isNativeAndroid() || !Capacitor.isPluginAvailable('PostlineSms')) return false;
  try {
    const res = await PostlineSms.showMessageNotification(options);
    return Boolean(res?.shown);
  } catch {
    return false;
  }
}

export async function clearNativeNotification(senderHandle: string): Promise<void> {
  if (!isNativeAndroid() || !senderHandle.trim() || !Capacitor.isPluginAvailable('PostlineSms')) return;
  try {
    await PostlineSms.clearNotification({ senderHandle: senderHandle.trim() });
  } catch {
    // Ignore on older APK builds without this method
  }
}

export async function setNativeActiveConversation(
  senderHandle: string | null,
  visible: boolean
): Promise<void> {
  if (!isNativeAndroid() || !Capacitor.isPluginAvailable('PostlineSms')) return;
  try {
    await PostlineSms.setActiveConversation({ senderHandle, visible });
  } catch {
    // Ignore on older APK builds without this method
  }
}

export async function consumePendingNotificationTap(): Promise<{
  senderHandle?: string;
  channel?: 'sms' | 'chat';
} | null> {
  if (!isNativeAndroid() || !Capacitor.isPluginAvailable('PostlineSms')) return null;
  try {
    const res = await PostlineSms.consumePendingNotificationTap();
    return res?.senderHandle ? res : null;
  } catch {
    return null;
  }
}

export async function listenForNotificationTaps(
  onTap: (payload: { senderHandle: string; channel: 'sms' | 'chat' }) => void
): Promise<() => void> {
  if (!isNativeAndroid() || !Capacitor.isPluginAvailable('PostlineSms')) return () => {};
  try {
    const handle = await PostlineSms.addListener('notificationTapped', onTap);
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}

export async function listenForNotificationMarkRead(
  onMarkRead: (payload: { senderHandle: string; channel: 'sms' | 'chat' }) => void
): Promise<() => void> {
  if (!isNativeAndroid() || !Capacitor.isPluginAvailable('PostlineSms')) return () => {};
  try {
    const handle = await PostlineSms.addListener('notificationMarkedRead', onMarkRead);
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}

export async function listenForNotificationInlineReply(
  onReply: (payload: { senderHandle: string; channel: 'sms' | 'chat'; text: string }) => void
): Promise<() => void> {
  if (!isNativeAndroid() || !Capacitor.isPluginAvailable('PostlineSms')) return () => {};
  try {
    const handle = await PostlineSms.addListener('notificationInlineReply', onReply);
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}
