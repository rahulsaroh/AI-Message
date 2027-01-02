import type { MessageThread } from '../types';

export type InboxSearchFilter = 'all' | 'unread' | 'starred' | 'otp' | 'media' | 'links';

const URL_TEST_RE = /https?:\/\/[^\s)]+|www\.[^\s)]+/i;

export function threadMatchesSearchFilter(
  thread: MessageThread,
  filter: InboxSearchFilter
): boolean {
  if (filter === 'all') return true;
  if (filter === 'unread') return thread.unreadCount > 0;
  if (filter === 'starred') return thread.messages.some((m) => Boolean(m.starred));
  if (filter === 'otp') {
    return (
      thread.category === 'otp' ||
      thread.messages.some((m) => Boolean(m.meta?.otpCode))
    );
  }
  if (filter === 'media') {
    return thread.messages.some((m) => Boolean(m.attachment));
  }
  if (filter === 'links') {
    return thread.messages.some((m) => URL_TEST_RE.test(m.text));
  }
  return true;
}

export function extractOtpFromText(text: string): string | undefined {
  if (!text) return undefined;
  const hasContext = /\b(otp|code|verification|passcode|pin|login|sign[- ]?in|one[- ]?time)\b/i.test(text);
  if (!hasContext) return undefined;
  const match = text.match(/\b(\d{4,8})\b/);
  return match?.[1];
}

export interface OtpExpiryStatus {
  state: 'active' | 'expiring' | 'expired';
  label: string;
}

export function getOtpExpiryStatus(
  timestamp: number,
  expiresInMinutes = 10,
  now: number = Date.now()
): OtpExpiryStatus {
  const safeMinutes = Math.max(1, expiresInMinutes);
  const expiresAt = timestamp + safeMinutes * 60 * 1000;
  const remainingMs = expiresAt - now;
  if (remainingMs <= 0) {
    return { state: 'expired', label: 'Expired' };
  }
  const remainingMin = Math.ceil(remainingMs / 60_000);
  if (remainingMin <= 2) {
    return { state: 'expiring', label: `Expires in ${remainingMin} min` };
  }
  return { state: 'active', label: `Expires in ${remainingMin} min` };
}
