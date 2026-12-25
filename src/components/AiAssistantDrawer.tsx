import { useState, type FormEvent } from 'react';
import { Loader2, MessageSquare, Send, X } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { SafeImage } from './SafeImage';

interface AiAssistantDrawerProps {
  onOpenProduct: (productId: string) => void;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  recommendedIds?: string[];
}

export function AiAssistantDrawer({ onOpenProduct }: AiAssistantDrawerProps) {
  const { assistantOpen, setAssistantOpen, products, categories } = useMarketplace();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      text: 'Ask me about fresh produce, organic staples, regional Indian farms, or meal-prep bundles. Every product recommendation comes directly from AgriMart’s live Firestore catalog.',
    },
  ]);

  if (!assistantOpen) return null;

  const sendMessage = async (e?: FormEvent, preset?: string) => {
    if (e) e.preventDefault();
    const message = (preset || input).trim();
    if (!message || loading) return;

    setInput('');
    setError('');
    const nextTurns: ChatTurn[] = [...turns, { role: 'user', text: message }];
    setTurns(nextTurns);
    setLoading(true);

    try {
      const catalogSnapshot = products.slice(0, 50).map((p) => ({
        id: p.id,
        name: p.name,
        categoryName: p.categoryName,
        storeName: p.storeName,
        price: p.price,
        unit: p.unit,
        stock: p.stock,
        organic: p.organic,
        state: p.state,
        district: p.district,
      }));

      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          history: turns.slice(-6).map((t) => ({ role: t.role, text: t.text })),
          catalog: catalogSnapshot,
          categories: categories.filter((c) => c.active).map((c) => c.name),
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        recommendedIds?: string[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Could not reach the shopping assistant.');
      }
      setTurns([
        ...nextTurns,
        {
          role: 'assistant',
          text: data.reply || 'I could not generate a response right now.',
          recommendedIds: data.recommendedIds || [],
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assistant error.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const quickPrompts = [
    'Suggest organic staples under ₹500',
    'What fruits are in stock right now?',
    'Recommend ingredients for a South Indian pantry',
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
      <div
        className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="AgriMart Shopping Assistant"
      >
        <div className="px-5 py-4 bg-forest-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="w-5 h-5 text-harvest-400" />
            <div>
              <h2 className="font-display text-base font-bold leading-tight">
                Shopping Assistant
              </h2>
              <p className="text-xs text-white/75">
                Grounded in {products.length} live marketplace listings
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAssistantOpen(false)}
            className="w-9 h-9 rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer"
            aria-label="Close assistant"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {turns.map((turn, i) => (
            <div key={i} className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[88%] rounded-xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-line ${
                  turn.role === 'user'
                    ? 'bg-forest-900 text-white'
                    : 'bg-canvas-50 text-charcoal-900 border border-border-hairline'
                }`}
              >
                {turn.text}
              </div>

              {turn.recommendedIds && turn.recommendedIds.length > 0 && (
                <div className="mt-2 space-y-2 w-full max-w-[88%]">
                  {turn.recommendedIds.map((pid) => {
                    const p = products.find((item) => item.id === pid);
                    if (!p) return null;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setAssistantOpen(false);
                          onOpenProduct(p.id);
                        }}
                        className="w-full flex items-center gap-3 p-2 rounded-lg border border-border-hairline bg-white hover:border-fresh-600 text-left cursor-pointer transition-colors"
                      >
                        <SafeImage
                          src={p.images[0]}
                          alt={p.name}
                          className="w-12 h-12 rounded-md object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-charcoal-900 truncate">
                            {p.name}
                          </p>
                          <p className="text-xs text-charcoal-500 truncate">
                            {p.storeName} · <span className="font-semibold text-forest-900 tabular-nums">₹{p.price}/{p.unit}</span>
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-charcoal-500 px-1">
              <Loader2 className="w-4 h-4 animate-spin" />
              Checking live farm catalog...
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          {turns.length === 1 && (
            <div className="pt-2 space-y-2">
              <p className="text-xs font-medium text-charcoal-500">Try asking:</p>
              {quickPrompts.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendMessage(undefined, q)}
                  className="block w-full text-left px-3.5 py-2 rounded-lg border border-border-hairline text-xs text-charcoal-700 hover:bg-fresh-50 hover:border-fresh-600 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={(e) => void sendMessage(e)} className="p-4 border-t border-border-hairline flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about fresh produce, farms, or prices..."
            className="flex-1 px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm focus:outline-none focus:border-fresh-600"
            maxLength={500}
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="px-4 py-2.5 rounded-lg bg-forest-900 text-white hover:bg-forest-800 disabled:opacity-40 cursor-pointer flex items-center justify-center"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
