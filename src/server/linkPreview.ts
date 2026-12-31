import dns from 'node:dns/promises';
import net from 'node:net';

export interface LinkPreviewData {
  url: string;
  hostname: string;
  title: string;
  description?: string;
  image?: string;
  siteName?: string;
}

const PREVIEW_CACHE_TTL_MS = 15 * 60 * 1000;
const PREVIEW_CACHE_MAX = 200;
const MAX_HTML_BYTES = 256 * 1024;
const FETCH_TIMEOUT_MS = 4000;

const previewCache = new Map<string, { data: LinkPreviewData; expiresAt: number }>();

export function isBlockedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (!normalized) return true;

  if (normalized.startsWith('::ffff:')) {
    const v4Part = normalized.slice(7);
    if (net.isIPv4(v4Part)) return isBlockedIp(v4Part);
  }

  const family = net.isIP(normalized);
  if (family === 4) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (family === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true;
    }
    if (normalized.startsWith('ff')) return true;
    return false;
  }

  return true;
}

export function validatePreviewUrlFormat(rawUrl: string): URL | null {
  if (!rawUrl || rawUrl.length > 2048) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes('.')) return null;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    return null;
  }
  if (net.isIP(host) !== 0 && isBlockedIp(host)) return null;
  return parsed;
}

async function ensurePublicHost(url: URL): Promise<boolean> {
  const host = url.hostname;
  if (net.isIP(host) !== 0) {
    return !isBlockedIp(host);
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (records.length === 0) return false;
    return records.every((rec) => !isBlockedIp(rec.address));
  } catch {
    return false;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaContent(html: string, keys: string[]): string | undefined {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const reA = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']{1,600})["'][^>]*>`, 'i');
    const matchA = html.match(reA);
    if (matchA?.[1]) return decodeHtmlEntities(matchA[1]);

    const reB = new RegExp(`<meta[^>]+content=["']([^"']{1,600})["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`, 'i');
    const matchB = html.match(reB);
    if (matchB?.[1]) return decodeHtmlEntities(matchB[1]);
  }
  return undefined;
}

export function parseLinkPreviewHtml(html: string, finalUrl: string): LinkPreviewData {
  const parsedUrl = new URL(finalUrl);
  const headSlice = html.slice(0, 64 * 1024);
  const ogTitle = extractMetaContent(headSlice, ['og:title', 'twitter:title']);
  const titleTagMatch = headSlice.match(/<title[^>]*>([^<]{1,300})<\/title>/i);
  const rawTitle = ogTitle || (titleTagMatch?.[1] ? decodeHtmlEntities(titleTagMatch[1]) : '');
  const title = (rawTitle || parsedUrl.hostname).slice(0, 160);

  const description = extractMetaContent(headSlice, ['og:description', 'twitter:description', 'description'])?.slice(0, 260);
  const siteName = extractMetaContent(headSlice, ['og:site_name'])?.slice(0, 80);

  let image: string | undefined;
  const rawImage = extractMetaContent(headSlice, ['og:image', 'twitter:image']);
  if (rawImage) {
    try {
      const resolved = new URL(rawImage, finalUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        image = resolved.toString();
      }
    } catch {
      image = undefined;
    }
  }

  return {
    url: finalUrl,
    hostname: parsedUrl.hostname.replace(/^www\./i, ''),
    title,
    ...(description ? { description } : {}),
    ...(image ? { image } : {}),
    ...(siteName ? { siteName } : {}),
  };
}

async function readBodyWithCap(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    return (await response.text()).slice(0, maxBytes);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        const remaining = maxBytes - total;
        const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
        chunks.push(slice);
        total += slice.byteLength;
        if (total >= maxBytes) break;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

export async function fetchLinkPreview(
  rawUrl: string
): Promise<{ ok: true; data: LinkPreviewData } | { ok: false; status: number; error: string }> {
  const initialUrl = validatePreviewUrlFormat(rawUrl);
  if (!initialUrl) {
    return { ok: false, status: 400, error: 'Invalid or disallowed URL' };
  }

  const cacheKey = initialUrl.toString();
  const cached = previewCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ok: true, data: cached.data };
  }

  let currentUrl = initialUrl;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    for (let hop = 0; hop < 3; hop++) {
      const isPublic = await ensurePublicHost(currentUrl);
      if (!isPublic) {
        return { ok: false, status: 400, error: 'URL host is not allowed' };
      }

      const response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'PostlineLinkPreview/1.0 (+https://postline.app)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return { ok: false, status: 502, error: 'Redirect missing location' };
        }
        const nextUrl = validatePreviewUrlFormat(new URL(location, currentUrl).toString());
        if (!nextUrl) {
          return { ok: false, status: 400, error: 'Redirect target is not allowed' };
        }
        currentUrl = nextUrl;
        continue;
      }

      if (!response.ok) {
        return { ok: false, status: 502, error: 'Target site returned an error' };
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('text/html') && !contentType.toLowerCase().includes('application/xhtml+xml')) {
        return { ok: false, status: 415, error: 'URL does not point to an HTML page' };
      }

      const html = await readBodyWithCap(response, MAX_HTML_BYTES);
      const data = parseLinkPreviewHtml(html, currentUrl.toString());

      if (previewCache.size >= PREVIEW_CACHE_MAX) {
        const firstKey = previewCache.keys().next().value;
        if (firstKey) previewCache.delete(firstKey);
      }
      previewCache.set(cacheKey, { data, expiresAt: Date.now() + PREVIEW_CACHE_TTL_MS });

      return { ok: true, data };
    }

    return { ok: false, status: 502, error: 'Too many redirects' };
  } catch {
    return { ok: false, status: 504, error: 'Preview request timed out or failed' };
  } finally {
    clearTimeout(timer);
  }
}
