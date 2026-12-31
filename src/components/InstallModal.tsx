import { X, Download, Smartphone, Monitor, Check } from 'lucide-react';
import { InstallQRCode } from './InstallQRCode';

interface InstallModalProps {
  open: boolean;
  onClose: () => void;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onTriggerInstall: () => void;
}

export function InstallModal({
  open,
  onClose,
  isInstallable,
  isInstalled,
  isIOS,
  onTriggerInstall,
}: InstallModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="install-modal-title" className="text-lg font-semibold text-slate-900">
              Install Postline
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Works on Android, iOS, and Windows from one app
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install dialog"
            className="h-9 w-9 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto slim-scroll">
          <InstallQRCode compact />

          {isInstalled && (
            <div className="flex items-center gap-3 p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-sm">
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Postline is already installed on this device.</span>
            </div>
          )}

          {isInstallable && !isInstalled && (
            <button
              type="button"
              onClick={async () => {
                await onTriggerInstall();
                onClose();
              }}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Install directly now
            </button>
          )}

          <div className="divide-y divide-slate-200">
            <div className="py-3.5 first:pt-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Smartphone className="h-4 w-4 text-teal-700" aria-hidden="true" />
                <span>Android (Chrome / Edge)</span>
              </div>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                Open the browser menu and tap <strong>Install app</strong> or <strong>Add to Home screen</strong>. For reading real carrier SMS, Phase 3 packages this UI as a Default SMS Android app.
              </p>
            </div>

            <div className="py-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Smartphone className="h-4 w-4 text-teal-700" aria-hidden="true" />
                <span>iPhone &amp; iPad (Safari){isIOS ? ' — detected' : ''}</span>
              </div>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                Tap the <strong>Share</strong> icon in Safari, scroll down, and choose <strong>Add to Home Screen</strong>. Unknown SMS filtering arrives natively via Apple’s Filter Extension in Phase 4.
              </p>
            </div>

            <div className="py-3.5 last:pb-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Monitor className="h-4 w-4 text-teal-700" aria-hidden="true" />
                <span>Windows Desktop (Edge / Chrome)</span>
              </div>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                Click the install icon in the right side of the address bar, or open the browser menu and select <strong>Install Postline</strong> to pin it to your taskbar and Start menu.
              </p>
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
