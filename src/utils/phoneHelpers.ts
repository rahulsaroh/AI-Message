export function normalizePhoneNumber(raw: string | null | undefined): string {
  const trimmed = String(raw ?? '').trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function extractPhoneDigits(raw: string | null | undefined): string {
  return String(raw ?? '').replace(/\D/g, '');
}

export function isValidPhoneNumber(raw: string | null | undefined): boolean {
  const digits = extractPhoneDigits(raw);
  return digits.length >= 7 && digits.length <= 15;
}

export function buildCallRoomFromPhone(raw: string | null | undefined): string {
  const digits = extractPhoneDigits(raw);
  const safe = digits.slice(-15) || 'call';
  return `postline-tel-${safe}`;
}

export function formatPhoneDisplay(raw: string | null | undefined): string {
  const text = String(raw ?? '');
  const normalized = normalizePhoneNumber(text);
  if (!normalized) return text.trim();
  return normalized;
}

export function buildCarrierSmsHref(raw: string | null | undefined, body?: string): string {
  const normalized = normalizePhoneNumber(raw);
  const base = `sms:${normalized}`;
  if (!body?.trim()) return base;
  return `${base}?body=${encodeURIComponent(body.trim())}`;
}
