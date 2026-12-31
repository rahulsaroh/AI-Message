import type { BlockedNumberEntry, MessageThread, OnlineUser } from '../types';

export interface CallerRiskResult {
  level: 'safe' | 'unknown' | 'spam';
  label: string;
  reason: string;
}

function onlyDigits(input: string | null | undefined): string {
  return String(input ?? '').replace(/\D/g, '');
}

export function evaluateCallerRisk(
  rawPhone: string | null | undefined,
  blockedList: BlockedNumberEntry[] = [],
  threads: MessageThread[] = [],
  onlineUsers: OnlineUser[] = []
): CallerRiskResult {
  const digits = onlyDigits(rawPhone);
  if (!digits) {
    return { level: 'unknown', label: 'Unknown caller', reason: 'No phone number provided.' };
  }

  const safeBlocked = Array.isArray(blockedList) ? blockedList : [];
  const safeThreads = Array.isArray(threads) ? threads : [];
  const safeOnline = Array.isArray(onlineUsers) ? onlineUsers : [];

  const blocked = safeBlocked.find((b) => b && b.phoneDigits === digits);
  if (blocked) {
    return {
      level: 'spam',
      label: blocked.reason === 'spam' ? 'Flagged spam' : 'Blocked number',
      reason: blocked.label || 'Previously blocked or reported as spam.',
    };
  }

  const spamThread = safeThreads.find(
    (t) => t && t.category === 'spam' && onlyDigits(t.senderHandle) === digits
  );
  if (spamThread) {
    return {
      level: 'spam',
      label: 'Suspected spam',
      reason: spamThread.classificationReason || 'Number previously sent phishing or scam SMS.',
    };
  }

  const trustedThread = safeThreads.find(
    (t) =>
      t &&
      (t.category === 'family' || t.category === 'friends' || t.category === 'bank') &&
      onlyDigits(t.senderHandle) === digits
  );
  if (trustedThread) {
    return {
      level: 'safe',
      label: 'Saved contact',
      reason: `Matched ${trustedThread.senderName} in ${trustedThread.category}.`,
    };
  }

  const onlinePeer = safeOnline.find((u) => u && u.phoneDigits === digits);
  if (onlinePeer) {
    return {
      level: 'unknown',
      label: 'Postline user',
      reason: `Registered as ${onlinePeer.displayName} (not yet in your saved threads).`,
    };
  }

  return {
    level: 'unknown',
    label: 'Unknown caller',
    reason: 'Number is not in your saved conversations or block list.',
  };
}
