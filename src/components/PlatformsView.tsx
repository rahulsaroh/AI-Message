import { Download, Monitor, Smartphone, Globe, ShieldCheck } from 'lucide-react';
import { InstallQRCode } from './InstallQRCode';

interface PlatformsViewProps {
  isInstallable: boolean;
  isInstalled: boolean;
  onQuickInstall: () => void;
  onOpenInstallModal: () => void;
}

const PLATFORMS = [
  {
    id: 'android',
    name: 'Android',
    icon: Smartphone,
    today: 'Installable PWA via Chrome or Edge, plus a packaged Capacitor 8 Android project in android/ with a real SMS plugin.',
    next: 'Open android/ in Android Studio (steps in ANDROID_SETUP.md) to run over USB debugging, read real carrier SMS, send replies, and test the Default SMS role.',
    stack: 'Capacitor 8 + Java PostlineSmsPlugin + Default SMS Role',
  },
  {
    id: 'windows',
    name: 'Windows',
    icon: Monitor,
    today: 'Installable desktop app window via Edge or Chrome with taskbar pinning.',
    next: 'Phase 3 ships a signed Tauri v2 desktop app (.msi / Microsoft Store) with startup tray icon, native notifications, and encrypted QR pairing to your phone.',
    stack: 'Tauri v2 + Windows Toast API + E2EE QR Sync',
  },
  {
    id: 'ios',
    name: 'iPhone & iPad (iOS)',
    icon: Smartphone,
    today: 'Installable to your Home Screen from Safari (Share → Add to Home Screen).',
    next: 'Because Apple blocks third-party apps from reading the system SMS inbox, Phase 4 pairs the full encrypted chat app with an iOS IdentityLookup Message Filter Extension for Apple Messages.',
    stack: 'Swift ILMessageFilterExtension + Shared Chat UI',
  },
  {
    id: 'web',
    name: 'Web & Offline PWA',
    icon: Globe,
    today: 'Works immediately in Chromium, Safari, and Firefox with offline Service Worker caching.',
    next: 'Acts as the instant zero-install entry point for new users, Chromebook devices, and Linux desktops — sharing the same codebase as every installed target.',
    stack: 'React + Vite PWA + Workbox + IndexedDB',
  },
];

export function PlatformsView({
  isInstallable,
  isInstalled,
  onQuickInstall,
  onOpenInstallModal,
}: PlatformsViewProps) {
  return (
    <div className="flex-1 overflow-y-auto slim-scroll bg-[#f6f7f9] pb-20 md:pb-12">
      <div className="max-w-5xl mx-auto px-4 lg:px-8 py-8 lg:py-10 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">
              Install Across Every Device
            </h1>
            <p className="text-sm sm:text-base text-slate-600 mt-2 leading-relaxed">
              Postline ships as an installable Progressive Web App today, with a clear native packaging path for Android SMS, Windows desktop sync, and iOS filtering.
            </p>
          </div>
          {!isInstalled ? (
            <button
              type="button"
              onClick={isInstallable ? onQuickInstall : onOpenInstallModal}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {isInstallable ? 'Install this app' : 'How to install'}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-800">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Running installed
            </span>
          )}
        </div>

        <InstallQRCode />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {PLATFORMS.map((p) => {
            const Icon = p.icon;
            return (
              <article key={p.id} className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </div>
                    <h2 className="text-lg font-bold text-slate-900">{p.name}</h2>
                  </div>

                  <div className="space-y-2.5 text-sm leading-relaxed">
                    <p className="text-slate-700">
                      <span className="font-semibold text-slate-900">Today: </span>
                      {p.today}
                    </p>
                    <p className="text-slate-600">
                      <span className="font-semibold text-slate-800">Native path: </span>
                      {p.next}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 text-xs font-mono text-slate-500">
                  {p.stack}
                </div>
              </article>
            );
          })}
        </div>

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-slate-900">
            Privacy-first sorting principle
          </h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed max-w-3xl">
            Because OTP codes and bank transaction SMS are highly sensitive, all auto-grouping rules and future on-device ML classifiers run locally inside the client. Only encrypted chat messages meant for another Postline user touch the relay server, and the server cannot decrypt them.
          </p>
        </section>
      </div>
    </div>
  );
}
