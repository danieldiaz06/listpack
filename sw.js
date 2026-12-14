const V = "listpack-v11";
const CORE = ["./", "index.html", "app.html", "css/styles.css", "css/cuenta.css", "js/native.js", "js/cuenta.js", "js/app.js", "fonts/big-shoulders-latin-wght-normal.woff2", "fonts/hanken-grotesk-latin-wght-normal.woff2", "vendor/supabase/supabase.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-180.png", "icons/icon-192.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.pathname.startsWith("/api/")) return;
  if (u.origin === location.origin) {
    // Red primero: así cada publicación se ve al momento; la caché solo se usa sin conexión.
    e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || Response.error())));
  }
});
