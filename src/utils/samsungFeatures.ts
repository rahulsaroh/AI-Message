import type { MessageAttachment, MessageCategory, QuickResponse, TrashEntry } from '../types';

export const DEFAULT_QUICK_RESPONSES: QuickResponse[] = [
  { id: 'qr-on-way', title: 'On my way', text: "I'm on my way! Be there shortly." },
  { id: 'qr-call-later', title: 'Call you later', text: "I can't talk right now. I'll call you back soon." },
  { id: 'qr-thanks', title: 'Thanks!', text: 'Thank you so much! Really appreciate it.' },
  { id: 'qr-got-it', title: 'Got it', text: 'Got it, thanks for letting me know.' },
  { id: 'qr-busy', title: 'In a meeting', text: "I'm in a meeting right now — please text me if it's urgent." },
];

export const MAX_FILE_ATTACHMENT_BYTES = 4 * 1024 * 1024;

export function buildSmartReplies(
  latestIncomingText: string | undefined,
  category?: MessageCategory
): string[] {
  if (!latestIncomingText || category === 'spam' || category === 'otp') {
    return [];
  }
  const text = latestIncomingText.trim();
  if (!text) return [];
  const lower = text.toLowerCase();

  if (/\b(call|ring|talk)\b/.test(lower) && /\?/.test(text)) {
    return ['Sure, calling now', 'Give me 10 min', 'Can you text instead?'];
  }
  if (/\b(where are you|eta|reached|arrived|on your way|coming)\b/.test(lower)) {
    return ['On my way!', 'Almost there', 'Running 10 min late'];
  }
  if (/\b(dinner|lunch|coffee|meet|movie|plan|tomorrow|tonight|weekend)\b/.test(lower)) {
    return ['Sounds great!', "I'm in!", 'Let me check and confirm'];
  }
  if (/\b(thank|thanks|thx|appreciate)\b/.test(lower)) {
    return ["You're welcome!", 'Anytime!', 'Happy to help'];
  }
  if (/\b(how are you|how's it going|what's up|sup|wyd)\b/.test(lower)) {
    return ['Doing great, thanks!', 'All good here, you?', 'Pretty busy today'];
  }
  if (/\b(ok|okay|noted|received|confirmed|booked|delivered|shipped)\b/.test(lower)) {
    return ['Thanks!', 'Got it', 'Perfect'];
  }
  if (/\b(sorry|my bad|apologies|missed)\b/.test(lower)) {
    return ['No worries at all', "It's okay!", 'All good'];
  }
  if (/\b(send|share|photo|pic|file|document|location|address)\b/.test(lower)) {
    return ['Sending shortly', 'Sure, one moment', 'Will share later'];
  }
  if (text.endsWith('?')) {
    return ['Yes, sounds good', 'Not sure yet', "I'll get back to you"];
  }
  return [];
}

export function extractFirstUrl(text: string): string | null {
  if (!text) return null;
  const match = text.match(/https?:\/\/[^\s<>)"']+/i);
  if (!match) return null;
  const candidate = match[0].replace(/[.,;:!?]+$/, '');
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function pruneExpiredTrash(
  entries: TrashEntry[],
  retentionDays: number,
  now: number = Date.now()
): TrashEntry[] {
  const maxAgeMs = Math.max(1, retentionDays) * 24 * 60 * 60 * 1000;
  return entries.filter((entry) => now - entry.deletedAt < maxAgeMs);
}

export function getTrashDaysRemaining(
  deletedAt: number,
  retentionDays: number,
  now: number = Date.now()
): number {
  const expiresAt = deletedAt + Math.max(1, retentionDays) * 24 * 60 * 60 * 1000;
  return Math.max(0, Math.ceil((expiresAt - now) / (24 * 60 * 60 * 1000)));
}

export function formatFileSize(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(/\.0$/, '')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
}

export function buildVCardText(name: string, phone: string): string {
  const safeName = (name || phone || 'Contact').replace(/[\r\n;]/g, ' ').replace(/\s+/g, ' ').trim();
  const safePhone = (phone || '').replace(/[\r\n]/g, '').trim();
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${safeName}`,
    `TEL;TYPE=CELL:${safePhone}`,
    'END:VCARD',
  ].join('\n');
}

export function buildMapsLink(latitude: number, longitude: number): string {
  const lat = Number(latitude.toFixed(6));
  const lng = Number(longitude.toFixed(6));
  return `https://maps.google.com/?q=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function formatAttachmentSummary(attachment?: MessageAttachment): string {
  if (!attachment) return '';
  switch (attachment.type) {
    case 'image':
      return 'Photo';
    case 'audio':
      return 'Voice note';
    case 'file':
      return attachment.name ? `File: ${attachment.name}` : 'File';
    case 'location':
      return 'Shared location';
    case 'contact':
      return attachment.contactName ? `Contact: ${attachment.contactName}` : 'Contact card';
    default:
      return 'Attachment';
  }
}

export interface GroupableContact {
  id: string;
  name: string;
  phone: string;
}

export function groupContactsByInitial<T extends GroupableContact>(
  contacts: T[]
): Array<{ letter: string; items: T[] }> {
  const sorted = [...contacts].sort((a, b) =>
    (a.name || a.phone).localeCompare(b.name || b.phone, undefined, { sensitivity: 'base' })
  );
  const buckets = new Map<string, T[]>();
  for (const contact of sorted) {
    const label = (contact.name || contact.phone || '').trim();
    const first = label.charAt(0).toUpperCase();
    const letter = /[A-Z]/.test(first) ? first : '#';
    const list = buckets.get(letter);
    if (list) {
      list.push(contact);
    } else {
      buckets.set(letter, [contact]);
    }
  }
  return Array.from(buckets.entries())
    .sort(([a], [b]) => {
      if (a === '#') return 1;
      if (b === '#') return -1;
      return a.localeCompare(b);
    })
    .map(([letter, items]) => ({ letter, items }));
}

export async function processImageAttachment(
  file: File,
  options: { stripMetadata: boolean }
): Promise<MessageAttachment | null> {
  if (!file.type.startsWith('image/')) return null;

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataStr = typeof reader.result === 'string' ? reader.result : '';
      if (!dataStr) {
        resolve(null);
        return;
      }
      if (!options.stripMetadata && file.size <= 700 * 1024) {
        resolve({
          type: 'image',
          url: dataStr,
          name: file.name,
          sizeBytes: file.size,
          mimeType: file.type || 'image/jpeg',
        });
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxSide = 960;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outUrl = canvas.toDataURL('image/jpeg', 0.78);
        resolve({
          type: 'image',
          url: outUrl,
          name: file.name,
          mimeType: 'image/jpeg',
        });
      };
      img.onerror = () => resolve(null);
      img.src = dataStr;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export async function readFileAsAttachment(file: File): Promise<
  | { ok: true; attachment: MessageAttachment }
  | { ok: false; error: string }
> {
  if (file.size > MAX_FILE_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: `File is too large (${formatFileSize(file.size)}). Max size is 4 MB.`,
    };
  }
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : '';
      if (!url) {
        resolve({ ok: false, error: 'Could not read selected file.' });
        return;
      }
      resolve({
        ok: true,
        attachment: {
          type: 'file',
          url,
          name: file.name,
          sizeBytes: file.size,
          mimeType: file.type || 'application/octet-stream',
        },
      });
    };
    reader.onerror = () => resolve({ ok: false, error: 'Failed to read file.' });
    reader.readAsDataURL(file);
  });
}

export function extractSafePreviewUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
