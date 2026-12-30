import { useState, type FormEvent } from 'react';
import {
  ChevronDown,
  CreditCard,
  Headphones,
  HelpCircle,
  Loader2,
  MessageCircle,
  Package,
  Truck,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { createSupportTicket } from '../services/marketplaceService';
import type { AppRoute } from '../types';

interface FloatingSupportWidgetProps {
  navigate: (next: AppRoute) => void;
}

const FAQS = [
  {
    q: 'How is my order tracked?',
    a: 'Open My Orders in your Customer Dashboard to watch live delivery milestones synchronized with our delivery partner network.',
  },
  {
    q: 'When can I cancel an order?',
    a: 'Orders in Pending Payment or Confirmed status (before pickup) can be cancelled directly from your order card with an instant reason.',
  },
  {
    q: 'How do refunds work for prepaid orders?',
    a: 'Eligible prepaid order cancellations initiate a refund through our payment provider. Refund status updates only after the provider confirms settlement.',
  },
  {
    q: 'How do I contact a farmer directly?',
    a: 'Click the Contact Farmer button on any product detail or order card to open a private in-app chat thread.',
  },
];

export function FloatingSupportWidget({ navigate }: FloatingSupportWidgetProps) {
  const { t } = useTranslation();
  const { firebaseUser, profile } = useAuth();
  const { pushToast } = useMarketplace();
  const [open, setOpen] = useState(false);
  const [activeView, setActiveView] = useState<'menu' | 'faq' | 'ticket'>('menu');
  const [category, setCategory] = useState<'order' | 'payment' | 'delivery' | 'general'>('order');
  const [subject, setSubject] = useState('');
  const [orderId, setOrderId] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdTicketCode, setCreatedTicketCode] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const openTicketFor = (cat: 'order' | 'payment' | 'delivery' | 'general', presetSubject: string) => {
    setCategory(cat);
    setSubject(presetSubject);
    setCreatedTicketCode(null);
    setActiveView('ticket');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      setOpen(false);
      navigate({ page: 'login' });
      return;
    }
    if (subject.trim().length < 3 || message.trim().length < 5) {
      pushToast('Please provide a clear subject and description.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const code = `SUP-${Date.now().toString(36).toUpperCase().slice(-6)}`;
      await createSupportTicket(
        firebaseUser.uid,
        profile?.fullName || firebaseUser.displayName || 'Customer',
        subject.trim(),
        message.trim(),
        { category, orderId: orderId.trim() || undefined, ticketCode: code }
      );
      setCreatedTicketCode(code);
      setMessage('');
      setOrderId('');
      pushToast(`Support ticket ${code} submitted.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not submit ticket.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={t('support')}
        className="btn-press fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-forest-900 hover:bg-forest-800 text-white text-xs font-bold shadow-xl border border-leaf-400/40 cursor-pointer"
      >
        {open ? <X className="w-4 h-4" /> : <Headphones className="w-4 h-4 text-leaf-400" />}
        <span className="hidden sm:inline">{t('support')}</span>
      </button>

      {open && (
        <div
          className="fixed bottom-20 right-5 z-50 w-[340px] sm:w-[376px] max-w-[calc(100vw-2.5rem)] max-h-[75vh] bg-white border border-border-hairline rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label={t('support')}
        >
          <div className="px-4 py-3.5 bg-forest-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Headphones className="w-4 h-4 text-leaf-400" />
              <span className="font-display text-sm font-bold">{t('support')}</span>
            </div>
            <div className="flex items-center gap-2">
              {activeView !== 'menu' && (
                <button
                  type="button"
                  onClick={() => setActiveView('menu')}
                  className="text-[11px] font-semibold text-mint-100 hover:underline cursor-pointer"
                >
                  {t('back')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close support"
                className="p-1 rounded-lg hover:bg-forest-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-4 overflow-y-auto space-y-3">
            {activeView === 'menu' && (
              <div className="space-y-2.5">
                <p className="text-xs text-charcoal-500">
                  How can Uzhavan Harvest help you today?
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    navigate(
                      firebaseUser
                        ? { page: 'customer', tab: 'messages' }
                        : { page: 'login' }
                    );
                  }}
                  className="w-full p-3 rounded-xl border border-border-hairline hover:border-leaf-500 bg-fresh-50/60 flex items-center gap-3 text-left cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4 text-forest-900 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-forest-900">{t('contactFarmer')}</p>
                    <p className="text-[11px] text-charcoal-500">Message farm sellers securely</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => openTicketFor('order', 'Order Support Request')}
                  className="w-full p-3 rounded-xl border border-border-hairline hover:border-leaf-500 flex items-center gap-3 text-left cursor-pointer"
                >
                  <Package className="w-4 h-4 text-harvest-600 shrink-0" />
                  <p className="text-xs font-semibold text-charcoal-900">{t('supportOrder')}</p>
                </button>
                <button
                  type="button"
                  onClick={() => openTicketFor('payment', 'Payment / Refund Support')}
                  className="w-full p-3 rounded-xl border border-border-hairline hover:border-leaf-500 flex items-center gap-3 text-left cursor-pointer"
                >
                  <CreditCard className="w-4 h-4 text-harvest-600 shrink-0" />
                  <p className="text-xs font-semibold text-charcoal-900">{t('supportPayment')}</p>
                </button>
                <button
                  type="button"
                  onClick={() => openTicketFor('delivery', 'Delivery Issue Support')}
                  className="w-full p-3 rounded-xl border border-border-hairline hover:border-leaf-500 flex items-center gap-3 text-left cursor-pointer"
                >
                  <Truck className="w-4 h-4 text-fresh-600 shrink-0" />
                  <p className="text-xs font-semibold text-charcoal-900">{t('supportDelivery')}</p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('faq')}
                  className="w-full p-3 rounded-xl border border-border-hairline hover:border-leaf-500 flex items-center gap-3 text-left cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4 text-forest-900 shrink-0" />
                  <p className="text-xs font-semibold text-charcoal-900">{t('supportFaq')}</p>
                </button>
                <button
                  type="button"
                  onClick={() => openTicketFor('general', '')}
                  className="btn-press w-full py-2.5 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer mt-1"
                >
                  {t('submitTicket')}
                </button>
              </div>
            )}

            {activeView === 'faq' && (
              <div className="space-y-2">
                {FAQS.map((item, idx) => (
                  <div
                    key={item.q}
                    className="border border-border-hairline rounded-xl overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-xs font-semibold text-charcoal-900 cursor-pointer"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                          openFaq === idx ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {openFaq === idx && (
                      <p className="px-3.5 pb-3 text-[11px] text-charcoal-500 leading-relaxed">
                        {item.a}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {activeView === 'ticket' && (
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
                {createdTicketCode && (
                  <div className="p-3 rounded-xl bg-fresh-50 border border-leaf-500/40 text-xs text-forest-900">
                    Ticket <strong>{createdTicketCode}</strong> created (Status: <strong>Open</strong>). View replies in your dashboard.
                  </div>
                )}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-charcoal-700">Category</label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as 'order' | 'payment' | 'delivery' | 'general')
                    }
                    className="w-full px-3 py-2 rounded-lg border border-border-hairline text-xs"
                  >
                    <option value="order">{t('supportOrder')}</option>
                    <option value="payment">{t('supportPayment')}</option>
                    <option value="delivery">{t('supportDelivery')}</option>
                    <option value="general">General Inquiry</option>
                  </select>
                </div>
                <input
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Subject"
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline text-xs"
                />
                <input
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  placeholder="Order ID (optional)"
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline text-xs"
                />
                <textarea
                  required
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe your question or issue..."
                  className="w-full px-3 py-2 rounded-lg border border-border-hairline text-xs"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-press w-full py-2.5 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {firebaseUser ? t('submitTicket') : t('signIn')}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
