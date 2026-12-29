// Service worker de la versión de GitHub Pages: permite instalar la app y usarla sin conexión.
// Se registra como sw.js?v=<build>, así cada despliegue estrena caché y borra la anterior.
const VERSION = new URL(self.location.href).searchParams.get("v") || "dev";
const APP_CACHE = `notl-app-${VERSION}`;

const FILES = [
  "./",
  "./app.js",
  "./app.css",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

async function precache() {
  const cache = await caches.open(APP_CACHE);
  await cache.addAll(FILES.map((f) => new Request(f, { cache: "no-cache" })));
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("notl-") && ![APP_CACHE].includes(name)) {
          await caches.delete(name);
        }
      }
      await self.clients.claim();
    })(),
  );
});

// Con red siempre lo último; sin red, lo guardado.
async function own(request) {
  try {
    const res = await fetch(request);
    if (res.ok) (await caches.open(APP_CACHE)).put(request, res.clone());
    return res;
  } catch {
    return (await caches.match(request, { ignoreSearch: true })) || caches.match("./");
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.href.startsWith(self.registration.scope)) event.respondWith(own(request));
});
