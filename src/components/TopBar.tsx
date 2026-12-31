import { Download, Inbox, Map, Phone, SlidersHorizontal, Smartphone, User } from 'lucide-react';
import type { AppView, UserProfile } from '../types';

interface TopBarProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  onOpenInstall: () => void;
  onOpenAccount: () => void;
  profile: UserProfile | null;
  isInstalled: boolean;
  isInstallable: boolean;
  onQuickInstall: () => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof Inbox }> = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'calls', label: 'Calls', icon: Phone },
  { id: 'roadmap', label: 'Roadmap', icon: Map },
  { id: 'rules', label: 'Rules', icon: SlidersHorizontal },
  { id: 'platforms', label: 'Platforms', icon: Smartphone },
];

export function TopBar({
  activeView,
  onChangeView,
  onOpenInstall,
  onOpenAccount,
  profile,
  isInstalled,
  isInstallable,
  onQuickInstall,
}: TopBarProps) {
  const handleInstallClick = () => {
    if (isInstallable) {
      onQuickInstall();
    } else {
      onOpenInstall();
    }
  };

  return (
    <>
      <header
        className={`${
          profile ? 'hidden md:flex' : 'flex'
        } sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 items-center justify-between gap-8 shrink-0`}
      >
        {/* Zone 1: Brand wordmark only */}
        <button
          type="button"
          onClick={() => onChangeView('inbox')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded-sm"
        >
          Postline
        </button>

        {/* Zone 2: Clean single-line text nav links (desktop) */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded-sm ${
                  active ? 'text-teal-800' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-teal-700" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Account chip + primary CTA (hidden once signed in) */}
        {!profile && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenAccount}
              aria-label="Sign in with phone number"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
            >
              <User className="h-3.5 w-3.5 text-teal-700 shrink-0" aria-hidden="true" />
              <span className="max-w-[96px] truncate">Sign in</span>
            </button>
            {!isInstalled ? (
              <button
                type="button"
                onClick={handleInstallClick}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Install App</span>
                <span className="sm:hidden">Install</span>
              </button>
            ) : (
              <span className="hidden sm:inline text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
                Installed
              </span>
            )}
          </div>
        )}
      </header>

      {/* Mobile bottom tab navigation (total sticky height: 56px top + 56px bottom = 112px / 844px = 13.2% < 15%) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white border-t border-slate-200 grid grid-cols-5 items-center"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-teal-800' : 'text-slate-500'
              }`}
            >
              <Icon className="h-4.5 w-4.5" aria-hidden="true" />
              <span className="whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
