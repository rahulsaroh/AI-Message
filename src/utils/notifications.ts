import {
  getNativeNotificationStatus,
  isNativeAndroid,
  requestNativeNotificationPermission,
  showNativeMessageNotification,
} from '../native/smsBridge';

export type NotificationSupportState = 'granted' | 'denied' | 'default' | 'unsupported';

export function getNotificationPermissionState(): NotificationSupportState {
  if (isNativeAndroid()) {
    return 'default';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function getNotificationPermissionStateAsync(): Promise<NotificationSupportState> {
  if (isNativeAndroid()) {
    const nativeStatus = await getNativeNotificationStatus();
    if (nativeStatus) {
      return nativeStatus.state;
    }
    return 'default';
  }
  return getNotificationPermissionState();
}

export async function requestNotificationPermission(): Promise<NotificationSupportState> {
  if (isNativeAndroid()) {
    const nativeStatus = await requestNativeNotificationPermission();
    return nativeStatus?.state ?? 'denied';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showBackgroundNotification(
  title: string,
  body: string,
  tag?: string,
  onClick?: () => void
): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  try {
    const n = new Notification(title, {
      body,
      tag,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
    });
    n.onclick = () => {
      window.focus();
      onClick?.();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function showIncomingSystemNotification(options: {
  senderName: string;
  senderHandle: string;
  body: string;
  channel: 'sms' | 'chat';
  tag?: string;
  timestamp?: number;
  skipDedup?: boolean;
  onClick?: () => void;
}): Promise<boolean> {
  if (isNativeAndroid()) {
    return showNativeMessageNotification({
      senderName: options.senderName,
      senderHandle: options.senderHandle,
      body: options.body,
      channel: options.channel,
      timestamp: options.timestamp,
      skipDedup: options.skipDedup,
    });
  }
  const label = options.channel === 'chat' ? 'Chat' : 'SMS';
  return showBackgroundNotification(
    `${options.senderName} · ${label}`,
    options.body,
    options.tag,
    options.onClick
  );
}

let sharedAudioCtx: AudioContext | null = null;

export function playMessageChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
    const ctx = sharedAudioCtx;
    const now = ctx.currentTime;

    const notes = [
      { freq: 660, start: now, duration: 0.14, gain: 0.08 },
      { freq: 880, start: now + 0.1, duration: 0.2, gain: 0.06 },
    ];
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, note.start);
      gainNode.gain.setValueAtTime(0.0001, note.start);
      gainNode.gain.exponentialRampToValueAtTime(note.gain, note.start + 0.015);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, note.start + note.duration);
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(note.start);
      osc.stop(note.start + note.duration + 0.02);
    }
  } catch {
    // Browser autoplay policies may block sound before user interaction
  }
}
