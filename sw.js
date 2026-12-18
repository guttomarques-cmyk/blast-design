const CACHE_NAME = "blast-design-pwa-v4";
const CORE_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/icons/icon-192.svg",
  "/icons/icon-512.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(CORE_ASSETS))
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request);
      if (response && response.ok && (request.mode === "navigate" || url.pathname.startsWith("/src/") || url.pathname.startsWith("/assets/") || url.pathname === "/" || url.pathname.endsWith(".css") || url.pathname.endsWith(".js") || url.pathname.endsWith(".svg") || url.pathname.endsWith(".webmanifest"))) {
        cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await cache.match(request);
      if (cached) return cached;
      if (request.mode === "navigate") {
        // Nunca renderizar o shell autenticado do aplicativo dentro de um iframe.
        if (request.destination === "iframe") {
          return new Response("Módulo indisponível offline. Reconecte-se à internet e tente novamente.", {status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
        }
        return (await cache.match("/")) || new Response("BLAST DESIGN indisponível offline. Conecte-se à internet para continuar.", {status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
      }
      throw error;
    }
  })());
});
