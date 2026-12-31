import { classifyMessage } from '../utils/classifier';
import type { ChatMessage, ClassificationRule, MessageThread } from '../types';

export interface NativeSmsRecord {
  id: string;
  threadId?: string;
  address: string;
  contactName?: string;
  body: string;
  timestamp: number;
  direction: 'incoming' | 'outgoing';
  read?: boolean;
}

export function normalizeHandleKey(address: string): string {
  const trimmed = address.trim().toLowerCase();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return trimmed;
}

export function mapNativeSmsToThreads(
  records: NativeSmsRecord[],
  rules: ClassificationRule[] = []
): MessageThread[] {
  const groups = new Map<string, NativeSmsRecord[]>();

  for (const rec of records) {
    if (!rec.address) continue;
    const key = rec.threadId ? `thread:${rec.threadId}` : normalizeHandleKey(rec.address);
    const list = groups.get(key) ?? [];
    list.push(rec);
    groups.set(key, list);
  }

  const threads: MessageThread[] = [];
  for (const [key, list] of groups.entries()) {
    // Sort chronologically inside the thread
    const sorted = [...list].sort((a, b) => a.timestamp - b.timestamp);
    const firstWithName = sorted.find((m) => m.contactName && m.contactName.trim().length > 0);
    const latest = sorted[sorted.length - 1];
    const senderHandle = latest.address;
    const senderName = firstWithName?.contactName?.trim() || senderHandle;

    const messages: ChatMessage[] = sorted.map((m) => {
      if (m.direction === 'outgoing') {
        return {
          id: `sms-${m.id}`,
          text: m.body,
          timestamp: m.timestamp,
          direction: 'outgoing',
          channel: 'sms',
          status: 'delivered',
        };
      }
      const cls = classifyMessage({
        senderName,
        senderHandle,
        text: m.body,
        customRules: rules,
      });
      return {
        id: `sms-${m.id}`,
        text: m.body,
        timestamp: m.timestamp,
        direction: 'incoming',
        channel: 'sms',
        meta: cls.meta,
      };
    });

    const latestIncoming = [...messages].reverse().find((m) => m.direction === 'incoming') ?? messages[messages.length - 1];
    const threadCls = classifyMessage({
      senderName,
      senderHandle,
      text: latestIncoming.text,
      customRules: rules,
    });

    const unreadCount = sorted.filter((m) => m.direction === 'incoming' && m.read === false).length;

    threads.push({
      id: `native-${key}`,
      senderName,
      senderHandle,
      channel: 'sms',
      category: threadCls.category,
      categoryLockedByRule: Boolean(threadCls.meta.matchedRuleId),
      classificationReason: threadCls.meta.reason,
      unreadCount,
      messages,
    });
  }

  return threads.sort((a, b) => {
    const at = a.messages[a.messages.length - 1]?.timestamp ?? 0;
    const bt = b.messages[b.messages.length - 1]?.timestamp ?? 0;
    return bt - at;
  });
}

export function isDuplicateIncomingSms(
  existingThreads: MessageThread[],
  incoming: NativeSmsRecord
): boolean {
  const key = normalizeHandleKey(incoming.address);
  for (const t of existingThreads) {
    if (normalizeHandleKey(t.senderHandle) !== key) continue;
    for (let i = t.messages.length - 1; i >= Math.max(0, t.messages.length - 6); i--) {
      const m = t.messages[i];
      if (
        m.direction === 'incoming' &&
        m.text === incoming.body &&
        Math.abs(m.timestamp - incoming.timestamp) < 15000
      ) {
        return true;
      }
    }
  }
  return false;
}
