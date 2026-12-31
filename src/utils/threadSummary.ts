import type { MessageThread } from '../types';
import { extractTravelDeliveryDetails } from './travelParser';

export interface ThreadCatchUpSummary {
  messageCount: number;
  incomingCount: number;
  highlights: string[];
  latestQuestion?: string;
}

export function buildCatchUpSummary(thread: MessageThread): ThreadCatchUpSummary | null {
  if (thread.messages.length < 3) return null;

  const incoming = thread.messages.filter((m) => m.direction === 'incoming');
  const highlights: string[] = [];
  let latestQuestion: string | undefined;

  const otpCodes = new Set<string>();
  const amounts = new Set<string>();
  const travelCodes = new Set<string>();

  for (const msg of incoming) {
    if (msg.meta?.otpCode) otpCodes.add(msg.meta.otpCode);
    if (msg.meta?.amount) amounts.add(msg.meta.amount);
    const travel = extractTravelDeliveryDetails(msg.text, thread.senderName);
    if (travel?.code) travelCodes.add(travel.code);
    if (travel?.pnr) travelCodes.add(`PNR ${travel.pnr}`);
    if (msg.text.includes('?') && msg.text.trim().length <= 140) {
      latestQuestion = msg.text.trim();
    }
  }

  if (otpCodes.size > 0) {
    highlights.push(`Verification code${otpCodes.size > 1 ? 's' : ''}: ${Array.from(otpCodes).join(', ')}`);
  }
  if (amounts.size > 0) {
    highlights.push(`Amount${amounts.size > 1 ? 's' : ''}: ${Array.from(amounts).slice(-2).join(', ')}`);
  }
  if (travelCodes.size > 0) {
    highlights.push(`Travel / tracking: ${Array.from(travelCodes).join(' · ')}`);
  }

  const latest = incoming[incoming.length - 1];
  if (latest && latest.text.trim()) {
    const trimmed = latest.text.trim();
    const snippet = trimmed.length > 96 ? `${trimmed.slice(0, 93)}...` : trimmed;
    highlights.push(`Latest: “${snippet}”`);
  }

  return {
    messageCount: thread.messages.length,
    incomingCount: incoming.length,
    highlights: highlights.slice(0, 3),
    latestQuestion,
  };
}
