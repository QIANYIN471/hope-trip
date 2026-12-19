// 好碰遊基本離線：快取 app shell 與靜態資源；雲端資料仍需網路，不快取 API/Auth。
const CACHE = "hope-trip-v2-20261219";
const CORE = ["/", "/manifest.webmanifest", "/logo.png", "/icon.png", "/illustrations/home-hero.webp", "/illustrations/auth-welcome.webp", "/illustrations/community-hero.webp"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;
  event.respondWith(
    fetch(event.request).then((response) => {
      if (response.ok && (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/illustrations/") || /\.(png|webp|ico|webmanifest)$/.test(url.pathname))) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
      }
      return response;
    }).catch(() => caches.match(event.request).then((hit) => hit || (event.request.mode === "navigate" ? caches.match("/") : Response.error())))
  );
});
