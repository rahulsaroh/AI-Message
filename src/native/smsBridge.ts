import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type { NativeSmsRecord } from './smsMapper';

export interface SmsPermissionStatus {
  sms: 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale';
  contacts: 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale';
  isDefaultSmsApp: boolean;
}

interface PostlineSmsNativePlugin {
  getPermissionStatus(): Promise<SmsPermissionStatus>;
  requestSmsPermissions(): Promise<SmsPermissionStatus>;
  isDefaultSmsApp(): Promise<{ isDefault: boolean }>;
  requestDefaultSmsRole(): Promise<{ isDefault: boolean }>;
  readInbox(options?: { limit?: number }): Promise<{ messages: NativeSmsRecord[] }>;
  sendSms(options: { phoneNumber: string; text: string }): Promise<{ sent: boolean }>;
  addListener(
    eventName: 'smsReceived',
    listenerFunc: (sms: NativeSmsRecord) => void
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

export async function requestDefaultSmsRole(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  const res = await PostlineSms.requestDefaultSmsRole();
  return res.isDefault;
}

export async function readNativeSmsInbox(limit = 200): Promise<NativeSmsRecord[]> {
  if (!isNativeAndroid()) return [];
  const res = await PostlineSms.readInbox({ limit });
  return res.messages ?? [];
}

export async function sendNativeSms(phoneNumber: string, text: string): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  const res = await PostlineSms.sendSms({ phoneNumber, text });
  return res.sent;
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
