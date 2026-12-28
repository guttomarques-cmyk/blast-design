// The build replaces these two literals using the complete static asset inventory.
const CACHE_NAME = "blast-design-pwa-dev";
const CORE_ASSETS = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];
const STATIC_PATHS = new Set(CORE_ASSETS);
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS)));
});
// Activate early only on explicit user request, and only when there is no
// other open application window that could contain unsaved data.
self.addEventListener("message", event => {
  if (event.data?.type !== "BD_APPLY_UPDATE" || event.source?.type !== "window" || !event.source.id) return;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({type:"window",includeUncontrolled:true});
    if (!clients.some(client => client.id === event.source.id) || clients.some(client => client.id !== event.source.id)) {
      event.source.postMessage({type:"BD_UPDATE_BLOCKED"});
      return;
    }
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith("blast-design-pwa-") && key !== CACHE_NAME).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  // Explicit aliases for public documents only; no API or query-string caching.
  const aliases = {"/biblioteca.html":"/biblioteca","/planos.html":"/planos","/fragmentacao.html":"/fragmentacao"};
  const canonical = aliases[url.pathname];
  const staticPath = canonical && STATIC_PATHS.has(canonical) ? canonical : url.pathname;
  // Only public build assets are eligible; API, requests with credentials in
  // query strings, and unrelated paths are never cached or redirected.
  if (request.method !== "GET" || url.origin !== self.location.origin || url.search ||
      !STATIC_PATHS.has(staticPath) || request.headers.has("Authorization") ||
      request.headers.has("Range")) return;
  const cacheKey = staticPath === url.pathname ? request : staticPath;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Fingerprinted build assets are immutable and remain consistent with the
    // active service worker's app shell. The next build installs separately.
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type !== "opaque" && !response.redirected &&
          !/\b(?:private|no-store)\b/i.test(response.headers.get("Cache-Control") || "")) {
        try { await cache.put(cacheKey, response.clone()); } catch {}
      }
      return response;
    } catch (error) {
      if (request.mode === "navigate") return new Response(
        "BLAST DESIGN indisponível offline. Conecte-se à internet para continuar.",
        {status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
      throw error;
    }
  })());
});
