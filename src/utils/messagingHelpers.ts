import type {
  AppSettings,
  MessageCategory,
  MessageReaction,
  MessageThread,
  RetentionWindow,
  ScheduledMessage,
} from '../types';

export const QUICK_REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '🙏'] as const;

export const DEFAULT_OTP_MAX_AGE_MS = 15 * 60 * 1000;

export const RETENTION_WINDOW_MS: Record<RetentionWindow, number | null> = {
  off: null,
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '3d': 3 * 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '15d': 15 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

export const RETENTION_WINDOW_LABELS: Record<RetentionWindow, string> = {
  off: 'Never',
  '15m': '15 minutes',
  '1h': '1 hour',
  '24h': '1 day',
  '3d': '3 days',
  '7d': '7 days',
  '15d': '15 days',
  '30d': '30 days',
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  otpAutoDelete: '24h',
  promoAutoDelete: 'off',
  spamAutoDelete: 'off',
  groupAutoDelete: {
    otp: '24h',
    family: 'off',
    friends: 'off',
    others: 'off',
    bank: 'off',
    promo: 'off',
    spam: 'off',
  },
  trashEnabled: true,
  trashRetentionDays: 30,
  stripImageLocation: true,
  linkPreviewsEnabled: true,
  linkPreviewsContactsOnly: true,
  deleteFromCarrierSms: false,
  defaultSimId: null,
  mutedSimIds: [],
  uiScale: 1,
  pinchZoomEnabled: true,
  messagePopupsEnabled: true,
  messageSoundEnabled: true,
  themeMode: 'light',
};

export function getGroupRetentionWindow(
  settings: AppSettings,
  category: MessageCategory
): RetentionWindow {
  const configured = settings.groupAutoDelete?.[category];
  if (configured && configured in RETENTION_WINDOW_MS) {
    return configured;
  }
  if (category === 'otp') return settings.otpAutoDelete ?? 'off';
  if (category === 'promo') return settings.promoAutoDelete ?? 'off';
  if (category === 'spam') return settings.spamAutoDelete ?? 'off';
  return 'off';
}

export function setGroupRetentionWindow(
  settings: AppSettings,
  category: MessageCategory,
  window: RetentionWindow
): AppSettings {
  return {
    ...settings,
    groupAutoDelete: {
      ...(settings.groupAutoDelete ?? {}),
      [category]: window,
    },
    ...(category === 'otp' ? { otpAutoDelete: window } : {}),
    ...(category === 'promo' ? { promoAutoDelete: window } : {}),
    ...(category === 'spam' ? { spamAutoDelete: window } : {}),
  };
}

export interface BankTransactionItem {
  id: string;
  threadId: string;
  senderName: string;
  transactionType: 'debit' | 'credit';
  amountValue: number;
  amountLabel: string;
  currency: string;
  merchant?: string;
  accountLast4?: string;
  timestamp: number;
}

export interface BankCurrencyTotals {
  currency: string;
  totalCredit: number;
  totalDebit: number;
  netFlow: number;
  transactionCount: number;
}

export interface BankPassbookSummary {
  totalCredit: number;
  totalDebit: number;
  netFlow: number;
  currency: string;
  transactionCount: number;
  byCurrency: BankCurrencyTotals[];
  transactions: BankTransactionItem[];
}

export function parseCurrencyAmount(raw: string): { value: number; currency: string } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const currencyMatch = trimmed.match(/^(₹|\$|£|€|INR|USD|EUR|GBP|Rs\.?)/i);
  const symbol = currencyMatch ? currencyMatch[1].replace('.', '').toUpperCase() : '$';
  const currencyMap: Record<string, string> = {
    INR: '₹',
    RS: '₹',
    USD: '$',
    EUR: '€',
    GBP: '£',
  };
  const currency = currencyMap[symbol] ?? symbol;
  const numeric = Number(trimmed.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return { value: numeric, currency };
}

export function formatCurrency(value: number, currency = '$'): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString(undefined, {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${value < 0 ? '-' : ''}${currency}${formatted}`;
}

export function extractBankSummary(threads: MessageThread[]): BankPassbookSummary {
  const transactions: BankTransactionItem[] = [];
  const currencyMap = new Map<string, BankCurrencyTotals>();

  for (const thread of threads) {
    if (thread.category !== 'bank' || thread.archived) continue;
    for (const msg of thread.messages) {
      if (msg.direction !== 'incoming' || !msg.meta?.amount || !msg.meta.transactionType) continue;
      const parsed = parseCurrencyAmount(msg.meta.amount);
      if (!parsed) continue;

      let bucket = currencyMap.get(parsed.currency);
      if (!bucket) {
        bucket = {
          currency: parsed.currency,
          totalCredit: 0,
          totalDebit: 0,
          netFlow: 0,
          transactionCount: 0,
        };
        currencyMap.set(parsed.currency, bucket);
      }

      if (msg.meta.transactionType === 'credit') {
        bucket.totalCredit += parsed.value;
      } else {
        bucket.totalDebit += parsed.value;
      }
      bucket.netFlow = bucket.totalCredit - bucket.totalDebit;
      bucket.transactionCount += 1;

      transactions.push({
        id: msg.id,
        threadId: thread.id,
        senderName: thread.senderName,
        transactionType: msg.meta.transactionType,
        amountValue: parsed.value,
        amountLabel: formatCurrency(parsed.value, parsed.currency),
        currency: parsed.currency,
        merchant: msg.meta.merchant,
        accountLast4: msg.meta.accountLast4,
        timestamp: msg.timestamp,
      });
    }
  }

  transactions.sort((a, b) => b.timestamp - a.timestamp);
  const byCurrency = Array.from(currencyMap.values()).sort(
    (a, b) => b.transactionCount - a.transactionCount
  );
  const primary = byCurrency[0];

  return {
    totalCredit: primary?.totalCredit ?? 0,
    totalDebit: primary?.totalDebit ?? 0,
    netFlow: primary?.netFlow ?? 0,
    currency: primary?.currency ?? '$',
    transactionCount: transactions.length,
    byCurrency,
    transactions,
  };
}

const SHORTENER_DOMAINS = [
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'cutt.ly',
  'rb.gy',
  'shorturl.at',
];

const URGENT_PHISHING_RE = /\b(verify|suspended|kyc|claim|prize|winner|urgent|click here|locked|reward)\b/i;

export function detectSuspiciousLinks(text: string): string[] {
  if (!text) return [];
  const urlMatches = text.match(/https?:\/\/[^\s)]+|www\.[^\s)]+/gi) ?? [];
  const flagged: string[] = [];

  for (const rawUrl of urlMatches) {
    const lower = rawUrl.toLowerCase();
    const isShortened = SHORTENER_DOMAINS.some((domain) => lower.includes(`//${domain}/`) || lower.startsWith(`www.${domain}/`));
    const isIpUrl = /^https?:\/\/\d{1,3}(?:\.\d{1,3}){3}/.test(lower);
    const isInsecureLogin = lower.startsWith('http://') && /(login|verify|bank|secure|kyc|account|pay)/i.test(lower);
    const isSuspiciousTld = /\.(xyz|top|click|zip|mov|icu|buzz|loan)\b/i.test(lower);
    const isUrgentWithLink = URGENT_PHISHING_RE.test(text);

    if (isShortened || isIpUrl || isInsecureLogin || isSuspiciousTld || isUrgentWithLink) {
      flagged.push(rawUrl);
    }
  }

  return Array.from(new Set(flagged));
}

export function countExpiredOtpMessages(
  threads: MessageThread[],
  maxAgeMs: number = DEFAULT_OTP_MAX_AGE_MS,
  now: number = Date.now()
): number {
  let count = 0;
  for (const thread of threads) {
    if (thread.category !== 'otp') continue;
    for (const msg of thread.messages) {
      if (msg.direction === 'incoming' && now - msg.timestamp >= maxAgeMs) {
        count += 1;
      }
    }
  }
  return count;
}

export function countMessagesOlderThan(
  threads: MessageThread[],
  category: MessageCategory,
  window: RetentionWindow,
  now: number = Date.now()
): number {
  const maxAgeMs = RETENTION_WINDOW_MS[window];
  if (maxAgeMs === null) return 0;
  let count = 0;
  for (const thread of threads) {
    if (thread.category !== category) continue;
    for (const msg of thread.messages) {
      if (msg.direction === 'incoming' && !msg.starred && now - msg.timestamp >= maxAgeMs) {
        count += 1;
      }
    }
  }
  return count;
}

export function applyRetentionSettings(
  threads: MessageThread[],
  settings: AppSettings,
  now: number = Date.now()
): {
  threads: MessageThread[];
  removedOtp: number;
  removedPromo: number;
  removedSpam: number;
  removedByCategory: Record<string, number>;
  totalRemoved: number;
} {
  let removedOtp = 0;
  let removedPromo = 0;
  let removedSpam = 0;
  let totalRemoved = 0;
  const removedByCategory: Record<string, number> = {};
  const nextThreads: MessageThread[] = [];

  for (const thread of threads) {
    const window = getGroupRetentionWindow(settings, thread.category);
    const maxAgeMs = RETENTION_WINDOW_MS[window];
    if (maxAgeMs === null) {
      nextThreads.push(thread);
      continue;
    }
    const kept = thread.messages.filter((msg) => {
      if (msg.direction === 'incoming' && !msg.starred && now - msg.timestamp >= maxAgeMs) {
        totalRemoved += 1;
        removedByCategory[thread.category] = (removedByCategory[thread.category] ?? 0) + 1;
        if (thread.category === 'otp') removedOtp += 1;
        else if (thread.category === 'promo') removedPromo += 1;
        else if (thread.category === 'spam') removedSpam += 1;
        return false;
      }
      return true;
    });
    if (kept.length > 0) {
      nextThreads.push({
        ...thread,
        unreadCount: Math.min(thread.unreadCount, kept.length),
        messages: kept,
      });
    }
  }

  return {
    threads: totalRemoved > 0 ? nextThreads : threads,
    removedOtp,
    removedPromo,
    removedSpam,
    removedByCategory,
    totalRemoved,
  };
}

export function pruneExpiredOtps(
  threads: MessageThread[],
  maxAgeMs: number = DEFAULT_OTP_MAX_AGE_MS,
  now: number = Date.now()
): { threads: MessageThread[]; removedCount: number } {
  let removedCount = 0;
  const nextThreads: MessageThread[] = [];

  for (const thread of threads) {
    if (thread.category !== 'otp') {
      nextThreads.push(thread);
      continue;
    }
    const kept = thread.messages.filter((msg) => {
      if (msg.direction === 'incoming' && !msg.starred && now - msg.timestamp >= maxAgeMs) {
        removedCount += 1;
        return false;
      }
      return true;
    });
    if (kept.length > 0) {
      nextThreads.push({
        ...thread,
        unreadCount: Math.min(thread.unreadCount, kept.length),
        messages: kept,
      });
    }
  }

  return { threads: nextThreads, removedCount };
}

export function toggleReaction(
  existing: MessageReaction[] | undefined,
  emoji: string,
  actorId: string
): MessageReaction[] {
  const list = existing ? existing.map((r) => ({ emoji: r.emoji, by: [...r.by] })) : [];
  const idx = list.findIndex((r) => r.emoji === emoji);

  if (idx === -1) {
    list.push({ emoji, by: [actorId] });
    return list;
  }

  const entry = list[idx];
  const hasReacted = entry.by.includes(actorId);
  if (hasReacted) {
    entry.by = entry.by.filter((id) => id !== actorId);
    if (entry.by.length === 0) {
      list.splice(idx, 1);
    }
  } else {
    entry.by.push(actorId);
  }
  return list;
}

export function getDueScheduledMessages(
  scheduled: ScheduledMessage[],
  now: number = Date.now()
): { due: ScheduledMessage[]; remaining: ScheduledMessage[] } {
  const due: ScheduledMessage[] = [];
  const remaining: ScheduledMessage[] = [];
  for (const item of scheduled) {
    if (item.sendAt <= now) {
      due.push(item);
    } else {
      remaining.push(item);
    }
  }
  due.sort((a, b) => a.sendAt - b.sendAt);
  remaining.sort((a, b) => a.sendAt - b.sendAt);
  return { due, remaining };
}

export type SchedulePreset = '1m' | '10m' | '1h' | 'tomorrow9';

export function getScheduledPresetTimestamp(preset: SchedulePreset, now: number = Date.now()): number {
  if (preset === '1m') return now + 60 * 1000;
  if (preset === '10m') return now + 10 * 60 * 1000;
  if (preset === '1h') return now + 60 * 60 * 1000;
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

export function sortThreadsPinnedFirst(threads: MessageThread[]): MessageThread[] {
  return [...threads].sort((a, b) => {
    const aPin = a.pinned ? 1 : 0;
    const bPin = b.pinned ? 1 : 0;
    if (aPin !== bPin) return bPin - aPin;
    const at = a.messages[a.messages.length - 1]?.timestamp ?? 0;
    const bt = b.messages[b.messages.length - 1]?.timestamp ?? 0;
    return bt - at;
  });
}

export function formatVoiceDuration(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
