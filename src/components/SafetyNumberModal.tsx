import { useEffect, useState } from 'react';
import { Check, Copy, Lock, ShieldCheck, X } from 'lucide-react';
import { computeSafetyNumber } from '../utils/e2eeCrypto';

interface SafetyNumberModalProps {
  open: boolean;
  peerName: string;
  peerPhone: string;
  ownPublicKeyJwk: JsonWebKey | null;
  peerPublicKeyJwk: JsonWebKey | null;
  onClose: () => void;
}

export function SafetyNumberModal({
  open,
  peerName,
  peerPhone,
  ownPublicKeyJwk,
  peerPublicKeyJwk,
  onClose,
}: SafetyNumberModalProps) {
  const [safetyNumber, setSafetyNumber] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !ownPublicKeyJwk || !peerPublicKeyJwk) {
      setSafetyNumber('');
      return;
    }
    let active = true;
    void computeSafetyNumber(ownPublicKeyJwk, peerPublicKeyJwk).then((fp) => {
      if (active) setSafetyNumber(fp);
    });
    return () => {
      active = false;
    };
  }, [open, ownPublicKeyJwk, peerPublicKeyJwk]);

  if (!open) return null;

  const handleCopy = async () => {
    if (!safetyNumber) return;
    try {
      await navigator.clipboard.writeText(safetyNumber);
    } catch {
      // Clipboard fallback
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Encryption safety number for ${peerName}`}
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900">End-to-End Encryption</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close encryption modal"
            className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="text-sm text-slate-600 leading-relaxed">
            Live internet chats with <strong className="text-slate-900">{peerName}</strong>{' '}
            (<span className="font-mono text-xs">{peerPhone}</span>) are encrypted on-device using{' '}
            <strong className="text-slate-900">ECDH P-256 + HKDF-SHA256 + AES-GCM-256</strong>. The signaling server only relays ciphertext.
          </div>

          {safetyNumber ? (
            <div className="rounded-xl bg-teal-50 border border-teal-200 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold text-teal-900">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Safety Number
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 text-teal-800 hover:text-teal-950 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono text-base font-bold text-teal-950 tracking-wider tabular-nums text-center">
                {safetyNumber.split(' ').map((block, idx) => (
                  <span key={`${block}-${idx}`} className="bg-white/80 rounded-md py-1.5 border border-teal-200/70">
                    {block}
                  </span>
                ))}
              </div>
              <p className="text-[11px] text-teal-800">
                Compare these digits with {peerName} to confirm no intermediary swapped keys.
              </p>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
              Both devices must be signed in and online with Web Crypto support to derive a shared safety number.
            </div>
          )}

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Post-quantum note: Web browsers use ECDH P-256 today; hybrid ML-KEM-768 post-quantum key agreement is planned for the native libsignal/WASM phase.
          </p>
        </div>
      </div>
    </div>
  );
}
