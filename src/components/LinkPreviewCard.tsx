import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { extractSafePreviewUrl } from '../utils/samsungFeatures';

interface PreviewPayload {
  url: string;
  hostname: string;
  title: string;
  description?: string;
  image?: string;
  siteName?: string;
}

const clientPreviewCache = new Map<string, PreviewPayload | null>();

interface LinkPreviewCardProps {
  url: string;
  isOutgoing: boolean;
}

export function LinkPreviewCard({ url, isOutgoing }: LinkPreviewCardProps) {
  const safeUrl = extractSafePreviewUrl(url);
  const [data, setData] = useState<PreviewPayload | null>(() =>
    safeUrl ? clientPreviewCache.get(safeUrl) ?? null : null
  );

  useEffect(() => {
    if (!safeUrl) return;
    if (clientPreviewCache.has(safeUrl)) {
      setData(clientPreviewCache.get(safeUrl) ?? null);
      return;
    }
    let active = true;
    const controller = new AbortController();

    fetch(`/api/link-preview?url=${encodeURIComponent(safeUrl)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: PreviewPayload | null) => {
        if (!payload || !payload.title) {
          clientPreviewCache.set(safeUrl, null);
          return;
        }
        clientPreviewCache.set(safeUrl, payload);
        if (active) setData(payload);
      })
      .catch(() => {
        // Silent fallback on network/timeout/blocked errors
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [safeUrl]);

  if (!safeUrl || !data) return null;

  const safeHref = extractSafePreviewUrl(data.url) ?? safeUrl;
  const safeImg = data.image ? extractSafePreviewUrl(data.image) : null;

  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      className={`mt-2 block rounded-xl overflow-hidden border transition-opacity hover:opacity-95 ${
        isOutgoing
          ? 'bg-black/15 border-white/25 text-white'
          : 'bg-slate-50 border-slate-200 text-slate-900'
      }`}
    >
      {safeImg && (
        <img
          src={safeImg}
          alt={data.title}
          loading="lazy"
          className="w-full max-h-36 object-cover bg-slate-200"
        />
      )}
      <div className="px-3 py-2 space-y-0.5">
        <div
          className={`text-[11px] flex items-center gap-1 truncate ${
            isOutgoing ? 'text-white/75' : 'text-slate-500'
          }`}
        >
          <span className="truncate">{data.siteName || data.hostname}</span>
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
        </div>
        <div className="text-xs font-semibold line-clamp-2 leading-snug">{data.title}</div>
        {data.description && (
          <div
            className={`text-[11px] line-clamp-2 leading-snug ${
              isOutgoing ? 'text-white/80' : 'text-slate-600'
            }`}
          >
            {data.description}
          </div>
        )}
      </div>
    </a>
  );
}
