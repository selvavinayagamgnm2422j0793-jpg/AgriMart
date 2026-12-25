/* Firebase Cloud Messaging Background Service Worker for Uzhavan Direct / AgriMart */
/* Uses public Firebase web app config only (never place secrets or Admin SDK keys here). */
importScripts('https://www.gstatic.com/firebasejs/11.0.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.0.2/firebase-messaging-compat.js');

firebase.initializeApp({
  projectId: 'tangential-yew-pdrm3',
  appId: '1:671336032842:web:2b528c9da8114bceb454b3',
  apiKey: 'AIzaSyDIv1SkppSNpZORFdoVSOzs_0OrjXOsYsE',
  authDomain: 'tangential-yew-pdrm3.firebaseapp.com',
  storageBucket: 'tangential-yew-pdrm3.firebasestorage.app',
  messagingSenderId: '671336032842',
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload?.notification?.title || 'Uzhavan Direct Delivery';
  const options = {
    body: payload?.notification?.body || 'You have a new delivery update.',
    data: payload?.data || {},
  };
  self.registration.showNotification(title, options);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/delivery/dashboard';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
