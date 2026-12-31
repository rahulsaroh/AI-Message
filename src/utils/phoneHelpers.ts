export function normalizePhoneNumber(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function extractPhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function isValidPhoneNumber(raw: string): boolean {
  const digits = extractPhoneDigits(raw);
  return digits.length >= 7 && digits.length <= 15;
}

export function buildCallRoomFromPhone(raw: string): string {
  const digits = extractPhoneDigits(raw);
  const safe = digits.slice(-15) || 'call';
  return `postline-tel-${safe}`;
}

export function formatPhoneDisplay(raw: string): string {
  const normalized = normalizePhoneNumber(raw);
  if (!normalized) return raw.trim();
  return normalized;
}

export function buildCarrierSmsHref(raw: string, body?: string): string {
  const normalized = normalizePhoneNumber(raw);
  const base = `sms:${normalized}`;
  if (!body?.trim()) return base;
  return `${base}?body=${encodeURIComponent(body.trim())}`;
}
