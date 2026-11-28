/**
 * Service Worker de Lorito (PWA con rutas relativas para soportar subruta, ej. /lorito/).
 * Estrategia:
 * - Precache estricto de shell, módulos, cursos y recursos requeridos antes de activar.
 * - Cache-first para estáticos versionados del mismo origen.
 * - Network-only para proxy de IA, Gemini API y peticiones cross-origin o no-GET.
 */
const CACHE_PREFIX = "lorito-static-";
const CACHE_VERSION = "v2";
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

const LESSON_IDS = (lang) => [
  `${lang}-u1-l1`, `${lang}-u1-l2`, `${lang}-u1-l3`, `${lang}-u1-l4`, `${lang}-u1-l5`,
  `${lang}-u2-l1`, `${lang}-u2-l2`, `${lang}-u2-l3`, `${lang}-u2-l4`, `${lang}-u2-l5`,
  `${lang}-u3-l1`, `${lang}-u3-l2`, `${lang}-u3-l3`, `${lang}-u3-l4`, `${lang}-u3-l5`,
];

// Recursos obligatorios: todos deben descargarse con HTTP 2xx antes de activar esta versión.
const REQUIRED_PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./config.js",
  "./manifest.webmanifest",
  "./assets/favicon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/icon-maskable-512.png",
  "./css/tokens.css",
  "./css/base.css",
  "./css/components.css",
  "./css/screens.css",
  "./css/mascot.css",
  "./js/app.js",
  "./js/router.js",
  "./js/ui/backup.js",
  "./js/ui/deps.js",
  "./js/ui/dom.js",
  "./js/ui/session.js",
  "./js/ui/wardrobe.js",
  "./js/ui/mascot.js",
  "./js/ui/components.js",
  "./js/ui/screens/bienvenida.js",
  "./js/ui/screens/inicio.js",
  "./js/ui/screens/ruta.js",
  "./js/ui/screens/leccion.js",
  "./js/ui/screens/resultado.js",
  "./js/ui/screens/charla.js",
  "./js/ui/screens/juegos.js",
  "./js/ui/screens/tarjetas.js",
  "./js/ui/screens/tienda.js",
  "./js/ui/screens/amigos.js",
  "./js/ui/screens/perfil.js",
  "./js/ui/screens/ajustes.js",
  "./js/ui/screens/sin-filtro.js",
  "./js/core/events.js",
  "./js/core/storage.js",
  "./js/core/dates.js",
  "./js/core/friend-code.js",
  "./js/core/content-files.js",
  "./js/core/srs.js",
  "./js/core/state.js",
  "./js/core/grading.js",
  "./js/core/games.js",
  "./js/core/content.js",
  "./js/core/friends.js",
  "./js/core/leaderboard.js",
  "./js/core/leaderboard-firebase.js",
  "./content/shop.json",
  "./content/en/course.json",
  "./content/pt/course.json",
  ...LESSON_IDS("en").map((id) => `./content/en/lessons/${id}.json`),
  ...LESSON_IDS("pt").map((id) => `./content/pt/lessons/${id}.json`),
];

// Pendientes de integración de Módulo B (PR #4): al unirse B en main, mover a REQUIRED_PRECACHE_ASSETS.
const PENDING_MODULE_B_ASSETS = [
  "./js/speech/tts.js",
  "./js/speech/stt.js",
  "./js/ai/personas.js",
  "./js/ai/gemini.js",
  "./js/ai/chat.js",
  "./js/feedback/filter.js",
  "./js/feedback/feedback.js",
  "./js/feedback/phrases.es.json",
];

function isNetworkOnlyRequest(request) {
  if (request.method !== "GET") return true;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return true;
  if (url.hostname === "generativelanguage.googleapis.com") return true;
  if (url.hostname.endsWith(".workers.dev")) return true;
  if (url.pathname.endsWith("/chat") || url.pathname.endsWith("/health")) return true;
  return false;
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const scope = self.registration.scope;

    // Todos los recursos requeridos deben estar disponibles (HTTP 2xx) para instalar.
    await Promise.all(
      REQUIRED_PRECACHE_ASSETS.map(async (relPath) => {
        const url = new URL(relPath, scope).href;
        const response = await fetch(new Request(url, { cache: "reload" }));
        if (!response.ok) {
          throw new Error(`Precache fallido (${response.status}): ${relPath}`);
        }
        await cache.put(url, response);
      })
    );

    // Precache best-effort para archivos de Módulo B mientras no estén en main.
    await Promise.all(
      PENDING_MODULE_B_ASSETS.map(async (relPath) => {
        const url = new URL(relPath, scope).href;
        try {
          const response = await fetch(new Request(url, { cache: "reload" }));
          if (response.ok) await cache.put(url, response);
        } catch {
          // Módulo B aún no presente en esta rama borrador.
        }
      })
    );
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (isNetworkOnlyRequest(request)) {
    event.respondWith(fetch(request));
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const url = new URL(request.url);

    // Ignorar query strings como ?mock=1 al resolver estáticos locales precacheados
    const cleanUrl = `${url.origin}${url.pathname}`;
    const cached = await cache.match(request) || await cache.match(cleanUrl);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        cache.put(cleanUrl, response.clone()).catch(() => {});
      }
      return response;
    } catch (err) {
      if (request.mode === "navigate") {
        const fallback = await cache.match(new URL("./index.html", self.registration.scope).href);
        if (fallback) return fallback;
      }
      throw err;
    }
  })());
});
