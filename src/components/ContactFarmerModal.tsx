import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, MessageCircle, Send, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  buildThreadId,
  markThreadMessagesRead,
  sendFarmerMessage,
  subscribeThreadMessages,
} from '../services/messageService';
import type { FarmerMessage } from '../types';

interface ContactFarmerModalProps {
  open: boolean;
  onClose: () => void;
  farmerId: string;
  farmerName: string;
  productId?: string;
  productName?: string;
  orderId?: string;
  onRequireLogin: () => void;
}

export function ContactFarmerModal({
  open,
  onClose,
  farmerId,
  farmerName,
  productId,
  productName,
  orderId,
  onRequireLogin,
}: ContactFarmerModalProps) {
  const { firebaseUser, profile } = useAuth();
  const { pushToast } = useMarketplace();
  const [messages, setMessages] = useState<FarmerMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const threadId = firebaseUser
    ? buildThreadId(firebaseUser.uid, farmerId, productId || orderId)
    : '';

  useEffect(() => {
    if (!open || !firebaseUser || !threadId) return;
    const unsub = subscribeThreadMessages(
      threadId,
      (list) => {
        setMessages(list);
        void markThreadMessagesRead(list, 'customer');
      },
      { field: 'customerId', uid: firebaseUser.uid }
    );
    return () => unsub();
  }, [open, firebaseUser, threadId]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length]);

  if (!open) return null;

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      onRequireLogin();
      return;
    }
    if (!text.trim()) return;
    setSending(true);
    try {
      await sendFarmerMessage({
        threadId,
        customerId: firebaseUser.uid,
        customerName: profile?.fullName || firebaseUser.displayName || 'Customer',
        farmerId,
        farmerName,
        productId,
        productName,
        orderId,
        senderId: firebaseUser.uid,
        senderRole: 'customer',
        text,
      });
      setText('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to send message.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Chat with ${farmerName}`}
    >
      <div className="bg-white border border-border-hairline rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[82vh] overflow-hidden">
        <div className="px-5 py-4 bg-forest-900 text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold truncate flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-leaf-400 shrink-0" />
              {farmerName}
            </h3>
            <p className="text-[11px] text-mint-100 truncate">
              {productName
                ? `Regarding: ${productName}`
                : orderId
                  ? `Order: ${orderId}`
                  : 'Secure in-app conversation'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-forest-800 flex items-center justify-center cursor-pointer"
            aria-label="Close chat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2 bg-fresh-50 border-b border-border-hairline text-[11px] text-forest-900 flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-leaf-600 shrink-0" />
          Private phone numbers and emails are kept hidden. Messages are encrypted via Firebase.
        </div>

        {!firebaseUser ? (
          <div className="p-8 text-center space-y-4">
            <p className="text-sm text-charcoal-700">
              Please sign in to message <strong>{farmerName}</strong> directly.
            </p>
            <button
              type="button"
              onClick={onRequireLogin}
              className="btn-press px-5 py-2.5 rounded-xl bg-forest-900 text-white text-xs font-semibold cursor-pointer"
            >
              Sign in to Message
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-earth-50/40 min-h-[240px]">
              {messages.length === 0 ? (
                <div className="text-center py-10 text-xs text-charcoal-500">
                  Start the conversation — ask about harvest freshness, bulk pricing, or pickup timing.
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = m.senderId === firebaseUser.uid;
                  const timeText = m.createdAt?.seconds
                    ? new Date(m.createdAt.seconds * 1000).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Sending...';
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed ${
                          isMine
                            ? 'bg-forest-900 text-white rounded-br-sm'
                            : 'bg-white border border-border-hairline text-charcoal-900 rounded-bl-sm'
                        }`}
                      >
                        <p>{m.text}</p>
                      </div>
                      <span className="text-[10px] text-charcoal-500 mt-1 px-1 tabular-nums">
                        {timeText}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={(e) => void handleSend(e)}
              className="p-3 border-t border-border-hairline bg-white flex items-center gap-2"
            >
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={1200}
                placeholder="Write a message to the farmer..."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-border-hairline text-sm focus:outline-none focus:border-forest-900"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                className="btn-press inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-45"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                Send
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
