import { getApp } from 'firebase/app';
import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import { savePartnerFcmToken } from '../services/deliveryService';

export interface ForegroundPushPayload {
  title?: string;
  body?: string;
  data?: Record<string, string>;
}

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY || '';

export async function registerPartnerFcmToken(partnerId: string): Promise<string | null> {
  if (!VAPID_KEY || typeof window === 'undefined' || !('Notification' in window)) {
    return null;
  }
  try {
    const supported = await isSupported();
    if (!supported) return null;

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return null;

    let registration: ServiceWorkerRegistration | undefined;
    if ('serviceWorker' in navigator) {
      registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    }

    const messaging = getMessaging(getApp());
    const token = await getToken(messaging, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: registration,
    });
    if (token) {
      await savePartnerFcmToken(partnerId, token);
      return token;
    }
    return null;
  } catch {
    return null;
  }
}

export async function listenForegroundPush(
  onPayload: (payload: ForegroundPushPayload) => void
): Promise<() => void> {
  if (!VAPID_KEY || typeof window === 'undefined') return () => undefined;
  try {
    const supported = await isSupported();
    if (!supported) return () => undefined;
    const messaging = getMessaging(getApp());
    return onMessage(messaging, (msg) => {
      onPayload({
        title: msg.notification?.title,
        body: msg.notification?.body,
        data: msg.data,
      });
    });
  } catch {
    return () => undefined;
  }
}
