import { Capacitor, registerPlugin } from '@capacitor/core';
import type { NativeCallLogEntry, CallLogPermissionStatus } from '../types';

interface PostlineCallsNativePlugin {
  getPermissionStatus(): Promise<CallLogPermissionStatus>;
  requestCallLogPermissions(): Promise<CallLogPermissionStatus>;
  readCallLog(options?: { limit?: number }): Promise<{ calls: NativeCallLogEntry[] }>;
}

const PostlineCalls = registerPlugin<PostlineCallsNativePlugin>('PostlineCalls');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function getCallLogPermissionStatus(): Promise<CallLogPermissionStatus | null> {
  if (!isNativeAndroid()) return null;
  return PostlineCalls.getPermissionStatus();
}

export async function requestCallLogPermissions(): Promise<CallLogPermissionStatus | null> {
  if (!isNativeAndroid()) return null;
  return PostlineCalls.requestCallLogPermissions();
}

export async function readNativeCallLog(limit = 200): Promise<NativeCallLogEntry[]> {
  if (!isNativeAndroid()) return [];
  const res = await PostlineCalls.readCallLog({ limit });
  return res.calls ?? [];
}