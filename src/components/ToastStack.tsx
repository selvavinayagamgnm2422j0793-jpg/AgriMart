import { CheckCircle2, Info, AlertCircle, X } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';

export function ToastStack() {
  const { toasts, dismissToast } = useMarketplace();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100%-2.5rem)]"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const Icon =
          t.tone === 'error' ? AlertCircle : t.tone === 'info' ? Info : CheckCircle2;
        const accent =
          t.tone === 'error'
            ? 'bg-red-700 text-white'
            : t.tone === 'info'
              ? 'bg-charcoal-900 text-white'
              : 'bg-forest-900 text-white';

        return (
          <div
            key={t.id}
            className={`flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg text-sm font-medium transition-all ${accent}`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="flex-1 leading-snug">{t.title}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
