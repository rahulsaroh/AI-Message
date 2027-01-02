import { classifyMessage } from './classifier';
import type { ClassificationRule, MessageCategory, MessageThread } from '../types';

export function formatRelativeTime(timestamp: number, now: number = Date.now()): string {
  const diffMs = Math.max(0, now - timestamp);
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return new Date(timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) {
    return new Date(timestamp).toLocaleDateString([], { weekday: 'short' });
  }
  return new Date(timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatMessageTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function getLatestMessage(thread: MessageThread) {
  return thread.messages[thread.messages.length - 1];
}

export function reclassifyThreads(
  threads: MessageThread[],
  rules: ClassificationRule[],
  savedContactKeys?: Set<string>
): MessageThread[] {
  return threads.map((thread) => {
    const latestIncoming = [...thread.messages].reverse().find((m) => m.direction === 'incoming') ?? getLatestMessage(thread);
    if (!latestIncoming) return thread;
    const digits = thread.senderHandle.replace(/\D/g, '');
    const key = digits.length >= 10 ? digits.slice(-10) : thread.senderHandle.trim().toLowerCase();
    const isSavedContact =
      thread.isSavedContact === true ||
      thread.relationship === 'family' ||
      thread.relationship === 'friend' ||
      Boolean(savedContactKeys && savedContactKeys.has(key));
    const result = classifyMessage({
      senderName: thread.senderName,
      senderHandle: thread.senderHandle,
      text: latestIncoming.text,
      relationship: thread.relationship,
      isSavedContact,
      customRules: rules,
    });
    const updatedMessages = thread.messages.map((msg) => {
      if (msg.direction !== 'incoming') return msg;
      const msgResult = classifyMessage({
        senderName: thread.senderName,
        senderHandle: thread.senderHandle,
        text: msg.text,
        relationship: thread.relationship,
        isSavedContact,
        customRules: rules,
      });
      return { ...msg, meta: msgResult.meta };
    });
    return {
      ...thread,
      isSavedContact: thread.isSavedContact ?? (savedContactKeys?.has(key) ? true : undefined),
      category: result.category,
      categoryLockedByRule: Boolean(result.meta.matchedRuleId),
      classificationReason: result.meta.reason,
      messages: updatedMessages,
    };
  });
}

export function countUnreadByCategory(threads: MessageThread[]): Record<string, number> {
  const counts: Record<string, number> = {
    all: 0,
    otp: 0,
    family: 0,
    friends: 0,
    others: 0,
    bank: 0,
    promo: 0,
    spam: 0,
  };
  for (const thread of threads) {
    if (thread.archived) continue;
    counts.all += thread.category === 'spam' ? 0 : 1;
    counts[thread.category] = (counts[thread.category] ?? 0) + 1;
  }
  return counts;
}
