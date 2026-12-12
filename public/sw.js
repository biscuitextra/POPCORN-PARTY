// Minimal service worker so the app can be installed like a desktop app (PWA).
// It does not cache anything: a watch party needs to be online anyway.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
