export const DEFAULT_SHARED_APP_URL =
  'https://ais-pre-dlhru7hb35bz2zzcsk4v3l-560452687797.asia-east1.run.app';

export function resolveInstallQrUrl(currentOrigin?: string): string {
  if (!currentOrigin) return DEFAULT_SHARED_APP_URL;
  try {
    const parsed = new URL(currentOrigin);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1') {
      return DEFAULT_SHARED_APP_URL;
    }
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // Fall back to the shared HTTPS URL
  }
  return DEFAULT_SHARED_APP_URL;
}

export function validateQrTargetUrl(raw: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Enter a valid http:// or https:// link.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, normalized: trimmed, error: 'Use an http:// or https:// URL.' };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, normalized: trimmed, error: 'Enter a valid URL starting with https:// or http://.' };
  }
}
