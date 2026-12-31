import { Capacitor, registerPlugin } from '@capacitor/core';
import type { NativeCallLogEntry, CallLogPermissionStatus } from '../types';

interface PostlineCallsNativePlugin {
  getPermissionStatus(): Promise<CallLogPermissionStatus>;
  requestCallLogPermissions(): Promise<CallLogPermissionStatus>;
  readCallLog(options?: { limit?: number }): Promise<{ calls: NativeCallLogEntry[] }>;
}

const PostlineCalls = registerPlugin<PostlineCallsNativePlugin>('PostlineCalls');

const VALID_CALL_TYPES = new Set<NativeCallLogEntry['type']>([
  'incoming',
  'outgoing',
  'missed',
  'rejected',
  'blocked',
  'voicemail',
  'unknown',
]);

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function isCallLogPluginAvailable(): boolean {
  if (!isNativeAndroid()) return false;
  try {
    return Capacitor.isPluginAvailable('PostlineCalls');
  } catch {
    return false;
  }
}

export async function getCallLogPermissionStatus(): Promise<CallLogPermissionStatus | null> {
  if (!isCallLogPluginAvailable()) return null;
  return PostlineCalls.getPermissionStatus();
}

export async function requestCallLogPermissions(): Promise<CallLogPermissionStatus | null> {
  if (!isCallLogPluginAvailable()) return null;
  return PostlineCalls.requestCallLogPermissions();
}

function normalizeCallLogEntry(raw: Partial<NativeCallLogEntry> | null | undefined, index: number): NativeCallLogEntry {
  const num = typeof raw?.number === 'string' && raw.number.trim() ? raw.number.trim() : 'Unknown';
  const rawType = typeof raw?.type === 'string' ? raw.type : 'unknown';
  const type: NativeCallLogEntry['type'] = VALID_CALL_TYPES.has(rawType as NativeCallLogEntry['type'])
    ? (rawType as NativeCallLogEntry['type'])
    : 'unknown';
  const ts = typeof raw?.timestamp === 'number' && Number.isFinite(raw.timestamp) && raw.timestamp > 0
    ? raw.timestamp
    : Date.now();
  const duration = typeof raw?.duration === 'number' && Number.isFinite(raw.duration) && raw.duration >= 0
    ? raw.duration
    : 0;
  return {
    id: raw?.id != null && String(raw.id).trim() ? String(raw.id) : `call-${index}-${ts}`,
    number: num,
    contactName: typeof raw?.contactName === 'string' && raw.contactName.trim() ? raw.contactName.trim() : undefined,
    timestamp: ts,
    duration,
    type,
    isNew: Boolean(raw?.isNew),
  };
}

export async function readNativeCallLog(limit = 200): Promise<NativeCallLogEntry[]> {
  if (!isCallLogPluginAvailable()) return [];
  const res = await PostlineCalls.readCallLog({ limit });
  if (!res || !Array.isArray(res.calls)) return [];
  return res.calls.map((entry, idx) => normalizeCallLogEntry(entry, idx));
}