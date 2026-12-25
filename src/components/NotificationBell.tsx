import { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  markNotificationStatus,
  subscribeUserNotifications,
} from '../services/deliveryService';
import type { AppRoute, NotificationItem } from '../types';

interface NotificationBellProps {
  navigate: (next: AppRoute) => void;
}

export function NotificationBell({ navigate }: NotificationBellProps) {
  const { firebaseUser, role, isAdmin } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!firebaseUser) {
      setItems([]);
      return;
    }
    const unsub = subscribeUserNotifications(firebaseUser.uid, setItems);
    return () => unsub();
  }, [firebaseUser]);

  if (!firebaseUser) return null;

  const unreadCount = items.filter((n) => !n.read).length;

  const handleOpenItem = (n: NotificationItem) => {
    if (!n.read) {
      void markNotificationStatus(n.id, true, 'read');
    }
    setOpen(false);
    if (role === 'delivery') {
      navigate({ page: 'delivery', tab: n.type === 'delivery_request' ? 'requests' : 'notifications' });
    } else if (role === 'farmer') {
      navigate({ page: 'farmer', tab: 'notifications' });
    } else if (isAdmin) {
      navigate({ page: 'admin', tab: 'orders' });
    } else {
      navigate({ page: 'customer', tab: 'orders' });
    }
  };

  const markAllRead = () => {
    items
      .filter((n) => !n.read)
      .slice(0, 20)
      .forEach((n) => {
        void markNotificationStatus(n.id, true, 'read');
      });
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-forest-800 transition-colors cursor-pointer"
        aria-label={`Notifications (${unreadCount} unread)`}
      >
        <Bell className="w-5 h-5 text-white" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-harvest-500 text-forest-950 text-[10px] font-bold flex items-center justify-center tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white text-charcoal-900 border border-border-hairline rounded-xl shadow-xl z-50 overflow-hidden">
            <div className="px-4 py-3 bg-earth-50 border-b border-border-hairline flex items-center justify-between">
              <p className="text-xs font-bold text-forest-900">
                Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
              </p>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-forest-900 hover:underline cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark all read
                </button>
              )}
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-border-hairline">
              {items.length === 0 ? (
                <p className="p-5 text-xs text-center text-charcoal-500">No notifications yet.</p>
              ) : (
                items.slice(0, 15).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleOpenItem(n)}
                    className={`w-full text-left px-4 py-3 hover:bg-fresh-50/70 transition-colors cursor-pointer ${
                      !n.read ? 'bg-fresh-50/50' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-forest-900">{n.title}</p>
                      {!n.read && <span className="w-2 h-2 rounded-full bg-harvest-500 shrink-0 mt-1" />}
                    </div>
                    <p className="text-[11px] text-charcoal-700 mt-0.5 leading-snug">{n.message}</p>
                    {n.pickupLocation && (
                      <p className="text-[10px] text-charcoal-500 mt-1">
                        Pickup: {n.pickupLocation}
                        {typeof n.deliveryFee === 'number' ? ` · Fee ₹${n.deliveryFee}` : ''}
                      </p>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
