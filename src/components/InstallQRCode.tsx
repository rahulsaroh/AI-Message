import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Pencil, RotateCcw } from 'lucide-react';
import { DEFAULT_SHARED_APP_URL, resolveInstallQrUrl, validateQrTargetUrl } from '../utils/installUrl';

interface InstallQRCodeProps {
  compact?: boolean;
}

export function InstallQRCode({ compact = false }: InstallQRCodeProps) {
  const defaultUrl = useMemo(() => {
    if (typeof window === 'undefined') return DEFAULT_SHARED_APP_URL;
    return resolveInstallQrUrl(window.location.origin);
  }, []);

  const [targetUrl, setTargetUrl] = useState(defaultUrl);
  const [draftUrl, setDraftUrl] = useState(defaultUrl);
  const [editing, setEditing] = useState(false);
  const [urlError, setUrlError] = useState('');
  const [dataUrl, setDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setQrError('');
    QRCode.toDataURL(targetUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: compact ? 360 : 480,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setQrError('Could not generate QR code for this link.');
      });
    return () => {
      active = false;
    };
  }, [targetUrl, compact]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
    } catch {
      // Clipboard fallback
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = 'postline-install-qr.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSaveCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateQrTargetUrl(draftUrl);
    if (!check.valid) {
      setUrlError(check.error ?? 'Invalid URL');
      return;
    }
    setTargetUrl(check.normalized);
    setEditing(false);
    setUrlError('');
  };

  const imgSize = compact ? 'h-40 w-40' : 'h-48 w-48';

  return (
    <div
      className={`rounded-xl bg-slate-50 border border-slate-200 ${
        compact ? 'p-4' : 'p-6'
      } flex flex-col sm:flex-row items-center gap-5`}
    >
      {/* Crisp white quiet zone around scannable QR code */}
      <div className="shrink-0 rounded-xl bg-white border border-slate-200 p-2.5 flex items-center justify-center">
        {qrError ? (
          <div className={`${imgSize} flex items-center justify-center text-xs text-rose-700 text-center p-2`}>
            {qrError}
          </div>
        ) : dataUrl ? (
          <img
            src={dataUrl}
            alt={`QR code to open and install Postline at ${targetUrl}`}
            className={`${imgSize} block`}
          />
        ) : (
          <div className={`${imgSize} bg-slate-100 rounded-md`} aria-label="Generating QR code" />
        )}
      </div>

      <div className="flex-1 min-w-0 w-full space-y-3 text-center sm:text-left">
        <div>
          <h3 className={compact ? 'text-sm font-semibold text-slate-900' : 'text-base font-bold text-slate-900'}>
            Scan to open &amp; install on your phone
          </h3>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Point your Android or iPhone camera at this code, open the link, then tap{' '}
            <strong className="font-semibold text-slate-800">Install App</strong> or{' '}
            <strong className="font-semibold text-slate-800">Add to Home Screen</strong>.
          </p>
        </div>

        {!editing ? (
          <div className="space-y-2.5">
            <div className="text-[11px] font-mono text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2 break-all text-left">
              {targetUrl}
            </div>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 transition-colors whitespace-nowrap cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Copied link
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy link
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                disabled={!dataUrl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Save QR PNG
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftUrl(targetUrl);
                  setUrlError('');
                  setEditing(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
                Edit URL
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveCustomUrl} className="space-y-2 text-left">
            <label htmlFor="qr-url-input" className="block text-xs font-medium text-slate-700">
              Custom install link (e.g. your deployed or LAN address)
            </label>
            <input
              id="qr-url-input"
              type="url"
              value={draftUrl}
              onChange={(e) => {
                setDraftUrl(e.target.value);
                setUrlError('');
              }}
              placeholder="https://..."
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
            {urlError && <p className="text-xs font-medium text-rose-700">{urlError}</p>}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 cursor-pointer"
              >
                Update QR
              </button>
              <button
                type="button"
                onClick={() => {
                  setTargetUrl(defaultUrl);
                  setDraftUrl(defaultUrl);
                  setEditing(false);
                  setUrlError('');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Default
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setUrlError('');
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
