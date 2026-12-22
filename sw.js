// Immer zuerst die neueste Version aus dem Netz, ohne Internet die zuletzt geladene.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const c = r.clone(); e.waitUntil(caches.open('vr').then(k => k.put(u.pathname, c))); }
    return r;
  }).catch(() => caches.match(u.pathname).then(r => r || Response.error())));
});
