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
  subId?: number;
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
    const resolvedContactName = firstWithName?.contactName?.trim() || '';
    const isSavedContact =
      resolvedContactName.length > 0 &&
      normalizeHandleKey(resolvedContactName) !== normalizeHandleKey(senderHandle);
    const senderName = resolvedContactName || senderHandle;

    const messages: ChatMessage[] = sorted.map((m) => {
      const simField = typeof m.subId === 'number' && m.subId >= 0 ? { simSubscriptionId: m.subId } : {};
      if (m.direction === 'outgoing') {
        return {
          id: `sms-${m.id}`,
          text: m.body,
          timestamp: m.timestamp,
          direction: 'outgoing',
          channel: 'sms',
          status: 'delivered',
          ...simField,
        };
      }
      const cls = classifyMessage({
        senderName,
        senderHandle,
        text: m.body,
        isSavedContact,
        customRules: rules,
      });
      return {
        id: `sms-${m.id}`,
        text: m.body,
        timestamp: m.timestamp,
        direction: 'incoming',
        channel: 'sms',
        meta: cls.meta,
        ...simField,
      };
    });

    const latestIncoming = [...messages].reverse().find((m) => m.direction === 'incoming') ?? messages[messages.length - 1];
    const threadCls = classifyMessage({
      senderName,
      senderHandle,
      text: latestIncoming.text,
      isSavedContact,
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
      isSavedContact,
      unreadCount,
      ...(typeof latest.subId === 'number' && latest.subId >= 0 ? { simSubscriptionId: latest.subId } : {}),
      messages,
    });
  }

  return threads.sort((a, b) => {
    const at = a.messages[a.messages.length - 1]?.timestamp ?? 0;
    const bt = b.messages[b.messages.length - 1]?.timestamp ?? 0;
    return bt - at;
  });
}

export function mergeNativeSmsIntoThreads(
  existingThreads: MessageThread[],
  records: NativeSmsRecord[],
  rules: ClassificationRule[] = []
): { threads: MessageThread[]; addedCount: number } {
  const mappedIncoming = mapNativeSmsToThreads(records, rules);
  if (existingThreads.length === 0) {
    return {
      threads: mappedIncoming,
      addedCount: mappedIncoming.reduce((sum, t) => sum + t.messages.length, 0),
    };
  }

  const unreadRecordIds = new Set<string>();
  for (const rec of records) {
    if (rec.direction === 'incoming' && rec.read === false) {
      unreadRecordIds.add(`sms-${rec.id}`);
    }
  }

  const nextThreads = existingThreads.map((t) => ({
    ...t,
    messages: [...t.messages],
  }));
  const threadIndexByKey = new Map<string, number>();
  for (let i = 0; i < nextThreads.length; i++) {
    const key = normalizeHandleKey(nextThreads[i].senderHandle);
    if (!threadIndexByKey.has(key)) {
      threadIndexByKey.set(key, i);
    }
  }

  let addedCount = 0;

  for (const incomingThread of mappedIncoming) {
    const key = normalizeHandleKey(incomingThread.senderHandle);
    const existingIdx = threadIndexByKey.get(key);

    if (existingIdx === undefined) {
      threadIndexByKey.set(key, nextThreads.length);
      nextThreads.push(incomingThread);
      addedCount += incomingThread.messages.length;
      continue;
    }

    const existing = nextThreads[existingIdx];
    const previousLatestTs = existing.messages.reduce((max, m) => (m.timestamp > max ? m.timestamp : max), 0);
    const existingIds = new Set<string>();
    const existingTimesByContent = new Map<string, number[]>();
    for (const m of existing.messages) {
      existingIds.add(m.id);
      const contentKey = `${m.direction}|${m.text}`;
      const times = existingTimesByContent.get(contentKey);
      if (times) {
        times.push(m.timestamp);
      } else {
        existingTimesByContent.set(contentKey, [m.timestamp]);
      }
    }

    let addedInThread = 0;
    let addedUnreadIncoming = 0;
    let hasNewerIncoming = false;

    for (const msg of incomingThread.messages) {
      if (existingIds.has(msg.id)) continue;
      const contentKey = `${msg.direction}|${msg.text}`;
      const times = existingTimesByContent.get(contentKey);
      if (times && times.some((ts) => Math.abs(ts - msg.timestamp) < 15000)) {
        continue;
      }

      existing.messages.push(msg);
      existingIds.add(msg.id);
      if (times) {
        times.push(msg.timestamp);
      } else {
        existingTimesByContent.set(contentKey, [msg.timestamp]);
      }

      addedInThread += 1;
      addedCount += 1;

      if (msg.direction === 'incoming') {
        if (unreadRecordIds.has(msg.id)) {
          addedUnreadIncoming += 1;
        }
        if (msg.timestamp > previousLatestTs) {
          hasNewerIncoming = true;
        }
      }
    }

    if (addedInThread > 0) {
      existing.messages.sort((a, b) => a.timestamp - b.timestamp);
      if (addedUnreadIncoming > 0) {
        existing.unreadCount += addedUnreadIncoming;
      }
      if (hasNewerIncoming || addedUnreadIncoming > 0) {
        existing.archived = false;
      }
      if (incomingThread.senderName && existing.senderName === existing.senderHandle) {
        existing.senderName = incomingThread.senderName;
      }
      if (incomingThread.isSavedContact) {
        existing.isSavedContact = true;
      }
      const latestIncoming = [...existing.messages].reverse().find((m) => m.direction === 'incoming');
      if (latestIncoming && !existing.categoryLockedByRule && hasNewerIncoming) {
        const cls = classifyMessage({
          senderName: existing.senderName,
          senderHandle: existing.senderHandle,
          text: latestIncoming.text,
          relationship: existing.relationship,
          isSavedContact: existing.isSavedContact,
          customRules: rules,
        });
        existing.category = cls.category;
        existing.classificationReason = cls.meta.reason;
      }
    }
  }

  if (addedCount > 0) {
    nextThreads.sort((a, b) => {
      const at = a.messages[a.messages.length - 1]?.timestamp ?? 0;
      const bt = b.messages[b.messages.length - 1]?.timestamp ?? 0;
      return bt - at;
    });
  }

  return { threads: nextThreads, addedCount };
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
