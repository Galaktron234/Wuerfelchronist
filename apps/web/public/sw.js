// scripts/precache.mjs ersetzt beim Build Version und vollständige Assetliste.
// Ein Update aktiviert sich erst ohne alte App-Tabs: laufende Spielabende werden
// nicht mitten im Betrieb auf einen anderen Satz von JS-Dateien umgestellt.
const CACHE = 'wuerfelchronist-app-unbuilt';
const PRECACHE = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/icon.svg'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE.map((path) => new Request(path, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('wuerfelchronist-app-') && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Modelle für die Transkription cacht die Bibliothek selbst (Cache API); hier nicht doppelt.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/modelle/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // HTML und gehashte Assets stammen aus demselben, vollständig geladenen Build.
    const cached = await cache.match(e.request.mode === 'navigate' ? '/index.html' : e.request);
    if (cached) return cached;
    try {
      const response = await fetch(e.request);
      // Optionale Dateien (z. B. die tatsächlich benötigte ONNX-WASM-Variante)
      // werden erst bei Benutzung gespeichert; fehlende Dateien nie als HTML tarnen.
      if (response.ok) e.waitUntil(cache.put(e.request, response.clone()).catch(() => undefined));
      return response;
    } catch {
      return new Response('Offline: Datei ist noch nicht auf diesem Gerät verfügbar.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
