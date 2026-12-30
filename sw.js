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

const PATIENCE = 4000; // ms: con mala cobertura, mejor abrir lo guardado que esperar
let slowUntil = 0; // tras una espera, el resto de archivos ya no la repite

// Con red siempre lo último, preguntando al servidor (GitHub deja usar copias de hasta diez
// minutos). Sin red, o si tarda, lo guardado.
async function own(request) {
  const saved = async () =>
    (await caches.match(request, { ignoreSearch: true })) ||
    (request.mode === "navigate" ? caches.match("./") : undefined);
  const live = fetch(request.url, { cache: "no-cache", credentials: "same-origin" }).then(
    async (res) => {
      if (res.ok) await (await caches.open(APP_CACHE)).put(request, res.clone());
      return res;
    },
  );
  live.catch(() => {}); // si ya se ha respondido con lo guardado, su fallo no importa
  const late = new Promise((done) => setTimeout(done, Date.now() < slowUntil ? 200 : PATIENCE));
  try {
    const first = await Promise.race([live, late]);
    if (first) return first;
    slowUntil = Date.now() + 30_000;
    return (await saved()) || (await live);
  } catch (error) {
    const copy = await saved();
    if (copy) return copy;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.pathname.endsWith("/version.json")) return; // siempre directo del servidor
  if (url.href.startsWith(self.registration.scope)) event.respondWith(own(request));
});

// Avisos de mensajes y entrenos. Llegan cifrados: el texto solo se lee aquí.
self.addEventListener("push", (event) => {
  let aviso = {};
  try {
    aviso = event.data.json();
  } catch {
    /* sin texto: se avisa igual, que iPhone lo exige */
  }
  event.waitUntil(
    self.registration.showNotification(aviso.titulo || "Nitro", {
      body: aviso.cuerpo || "Tienes novedades.",
      icon: "./icons/icon-192.png",
      tag: aviso.tag,
      renotify: !!aviso.tag,
      data: aviso.ir,
      lang: "es",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const ir = event.notification.data || "/";
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (!open) return self.clients.openWindow(`./#${ir}`);
      open.postMessage({ ir });
      return open.focus();
    })(),
  );
});
