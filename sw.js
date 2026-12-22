const CACHE_NAME = "ourlight-online-v35";
const ASSETS = [
  "/3d.html?embed=1&v=35",
  "/manifest.json?v=35",
  "/apple-touch-icon.png?v=35",
  "/icon-192.png?v=35",
  "/icon-512.png?v=35",
  "/icon-maskable-512.png?v=35",
  "/favicon.ico?v=35"
];
self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_NAME).then(c => Promise.allSettled(ASSETS.map(u => c.add(u)))));
});
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if (u.pathname.startsWith("/api/")) return;
  const isDoc = e.request.mode === "navigate" || u.pathname === "/" || u.pathname.endsWith(".html");
  if (isDoc) {
    e.respondWith(
      fetch(e.request, { cache: "no-store" }).then(r => {
        if (r && r.ok) {
          const cp = r.clone();
          caches.open(CACHE_NAME).then(c => c.put(e.request, cp)).catch(() => {});
        }
        return r;
      }).catch(() => caches.match(e.request).then(m => m || (u.pathname.endsWith("3d.html") ? caches.match("/3d.html?embed=1&v=35") : (caches.match("/index.html") || caches.match("/")))))
    );
    return;
  }
  e.respondWith(
    fetch(e.request).then(r => {
      if (r && r.ok && u.origin === location.origin) {
        const cp = r.clone();
        caches.open(CACHE_NAME).then(c => c.put(e.request, cp)).catch(() => {});
      }
      return r;
    }).catch(() => caches.match(e.request))
  );
});
