import { resolveInstallQrUrl } from './installUrl';
import type { CallMode } from '../types';

export function formatCallDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function buildCallRoomId(seed: string): string {
  const slug = seed
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const base = slug.length >= 2 ? slug : 'call';
  return `postline-${base}`;
}

export function generateRandomRoomId(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let part = '';
  for (let i = 0; i < 8; i++) {
    part += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `postline-${part.slice(0, 4)}-${part.slice(4)}`;
}

export function extractRoomIdFromInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const param = parsed.searchParams.get('call');
    if (param) {
      const cleaned = param.toLowerCase().replace(/[^a-z0-9-_]/g, '');
      return cleaned.length >= 3 ? cleaned : null;
    }
  } catch {
    // Treat as raw room code
  }
  const cleaned = trimmed.toLowerCase().replace(/[^a-z0-9-_]/g, '');
  return cleaned.length >= 3 && cleaned.length <= 64 ? cleaned : null;
}

export function parseCallDeepLink(search: string): { roomId: string; mode: CallMode } | null {
  const params = new URLSearchParams(search);
  const rawRoom = params.get('call');
  if (!rawRoom) return null;
  const roomId = rawRoom.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
  if (roomId.length < 3 || roomId.length > 64) return null;
  const mode: CallMode = params.get('mode') === 'audio' ? 'audio' : 'video';
  return { roomId, mode };
}

export function buildCallInviteUrl(roomId: string, mode: CallMode, currentOrigin?: string): string {
  const base = resolveInstallQrUrl(currentOrigin);
  return `${base}/?call=${encodeURIComponent(roomId)}&mode=${mode}`;
}

export interface CallServerUrlOptions {
  configuredUrl?: string;
  origin?: string;
  isNative?: boolean;
}

export function resolveCallApiBaseUrl(options: CallServerUrlOptions = {}): string {
  const configured = options.configuredUrl?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
      if (parsed.protocol === 'ws:' || parsed.protocol === 'wss:') {
        const httpProto = parsed.protocol === 'wss:' ? 'https:' : 'http:';
        return `${httpProto}//${parsed.host}`;
      }
    } catch {
      // Ignore invalid override and fall back safely
    }
  }

  const origin = options.origin?.trim();
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      const isNativeOrigin =
        Boolean(options.isNative) ||
        parsed.protocol === 'capacitor:' ||
        parsed.protocol === 'ionic:' ||
        parsed.protocol === 'file:' ||
        (Boolean(options.isNative) && (host === 'localhost' || host === '127.0.0.1'));
      if (isNativeOrigin) {
        return resolveInstallQrUrl(undefined);
      }
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // Fall through to default shared server URL
    }
  }

  return resolveInstallQrUrl(undefined);
}

export function resolveCallWebSocketUrl(options: CallServerUrlOptions = {}): string {
  const base = resolveCallApiBaseUrl(options);
  try {
    const parsed = new URL(base);
    const wsProtocol = parsed.protocol === 'http:' ? 'ws:' : 'wss:';
    return `${wsProtocol}//${parsed.host}/ws/calls`;
  } catch {
    const fallback = resolveInstallQrUrl(undefined);
    return `${fallback.replace(/^http/, 'ws')}/ws/calls`;
  }
}

export interface CameraDeviceOption {
  deviceId: string;
  label: string;
}

export function formatCameraLabel(label: string, index: number): string {
  const cleaned = label.trim().replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '');
  if (!cleaned) return `Camera ${index + 1}`;
  if (/front|user|selfie/i.test(cleaned)) {
    return cleaned.length > 34 ? `Front camera (${index + 1})` : cleaned;
  }
  if (/ultra[\s-]*wide/i.test(cleaned)) return 'Ultra-wide camera';
  if (/telephoto|zoom/i.test(cleaned)) return 'Telephoto camera';
  if (/back|rear|environment/i.test(cleaned)) {
    return cleaned.length > 34 ? `Back camera (${index + 1})` : cleaned;
  }
  return cleaned;
}

export function getNextCameraDevice(
  devices: CameraDeviceOption[],
  currentDeviceId: string | null
): CameraDeviceOption | null {
  if (devices.length === 0) return null;
  if (devices.length === 1) return devices[0];
  const currentIdx = devices.findIndex((d) => d.deviceId === currentDeviceId);
  if (currentIdx === -1) return devices[1];
  return devices[(currentIdx + 1) % devices.length];
}

export function clampRange(value: number, min: number, max: number, step?: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  if (!step || step <= 0) return clamped;
  const rounded = Math.round((clamped - min) / step) * step + min;
  return Number(Math.min(max, Math.max(min, rounded)).toFixed(3));
}

