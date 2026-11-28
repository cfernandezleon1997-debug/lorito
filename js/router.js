/**
 * Router por hash de Lorito (#/...).
 * Soporta parámetros (:lang, :id, :tipo), query string (?add=...),
 * redirección a #/bienvenida si onboardingDone es false, aislamiento de contenedor
 * ante renders asíncronos obsoletos, manejo seguro de escapes URI inválidos e
 * invocación de destroy() al salir.
 */
import { clear } from "./ui/dom.js";
import { deps } from "./ui/deps.js";
import { setPendingRoute } from "./ui/session.js";

const ROUTES = [
  { name: "bienvenida", pattern: /^\/bienvenida$/, loader: () => import("./ui/screens/bienvenida.js"), hideChrome: true },
  { name: "inicio", pattern: /^\/inicio$/, loader: () => import("./ui/screens/inicio.js") },
  { name: "ruta", pattern: /^\/ruta$/, loader: () => import("./ui/screens/ruta.js") },
  { name: "leccion", pattern: /^\/leccion\/([^/]+)\/([^/]+)$/, keys: ["lang", "id"], loader: () => import("./ui/screens/leccion.js"), hideNav: true, study: true },
  { name: "resultado", pattern: /^\/resultado$/, loader: () => import("./ui/screens/resultado.js"), hideNav: true },
  { name: "charla", pattern: /^\/charla$/, loader: () => import("./ui/screens/charla.js"), study: true },
  { name: "juegos", pattern: /^\/juegos$/, loader: () => import("./ui/screens/juegos.js") },
  { name: "juegos", pattern: /^\/juegos\/([^/]+)$/, keys: ["tipo"], loader: () => import("./ui/screens/juegos.js"), study: true },
  { name: "tarjetas", pattern: /^\/tarjetas$/, loader: () => import("./ui/screens/tarjetas.js"), study: true },
  { name: "tienda", pattern: /^\/tienda$/, loader: () => import("./ui/screens/tienda.js") },
  { name: "amigos", pattern: /^\/amigos$/, loader: () => import("./ui/screens/amigos.js") },
  { name: "perfil", pattern: /^\/perfil$/, loader: () => import("./ui/screens/perfil.js") },
  { name: "ajustes", pattern: /^\/ajustes$/, loader: () => import("./ui/screens/ajustes.js") },
  { name: "sin-filtro", pattern: /^\/sin-filtro$/, loader: () => import("./ui/screens/sin-filtro.js"), hideNav: true },
];

let currentDestroy = null;
let currentRoute = null;
let renderSeq = 0;

/** Navega a una ruta hash (ej. "#/inicio"). */
export function navigate(hash) {
  const normalized = hash.startsWith("#") ? hash : `#${hash}`;
  if (location.hash === normalized) {
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    location.hash = normalized;
  }
}

/** Parsea el hash actual en { path, query }. Nunca lanza por escapes malformados. */
export function parseHash(rawHash = location.hash) {
  const cleaned = String(rawHash || "").replace(/^#/, "");
  const qIndex = cleaned.indexOf("?");
  const rawPath = qIndex >= 0 ? cleaned.slice(0, qIndex) : cleaned;
  const rawQuery = qIndex >= 0 ? cleaned.slice(qIndex + 1) : "";
  const path = rawPath ? (rawPath.startsWith("/") ? rawPath : `/${rawPath}`) : "/inicio";
  let query;
  try {
    query = new URLSearchParams(rawQuery);
  } catch {
    query = new URLSearchParams();
  }
  return { path, query };
}

function matchRoute(path) {
  for (const route of ROUTES) {
    const match = route.pattern.exec(path);
    if (!match) continue;
    const params = {};
    if (route.keys) {
      for (let index = 0; index < route.keys.length; index++) {
        const key = route.keys[index];
        try {
          params[key] = decodeURIComponent(match[index + 1] ?? "");
        } catch {
          return { invalidUri: true };
        }
      }
    }
    return { route, params };
  }
  return null;
}

function renderControlledError(host, title, message, ctaHref = "#/inicio", ctaLabel = "Volver al inicio") {
  clear(host);
  const box = document.createElement("div");
  box.className = "card notice--error stack";
  const h = document.createElement("h1");
  h.textContent = title;
  const p = document.createElement("p");
  p.textContent = message;
  const a = document.createElement("a");
  a.className = "btn btn--primary";
  a.href = ctaHref;
  a.textContent = ctaLabel;
  box.append(h, p, a);
  host.appendChild(box);
}

/**
 * Inicializa el router y lo enlaza al contenedor principal.
 * @param {{ container: HTMLElement, onRouteChange?: (info: { name: string, hideChrome: boolean, hideNav: boolean, study: boolean }) => void }} options
 */
export function startRouter({ container, onRouteChange }) {
  async function handleRoute() {
    if (location.hash === "#app-main") return;
    const seq = ++renderSeq;
    const { path, query } = parseHash();
    const state = deps.state.getState();

    if (!state.onboardingDone && path !== "/bienvenida") {
      if (path === "/amigos" && query.get("add")) {
        setPendingRoute(`#${path}?${query.toString()}`);
      }
      navigate("#/bienvenida");
      return;
    }

    const matched = matchRoute(path);

    if (typeof currentDestroy === "function") {
      const prevDestroy = currentDestroy;
      currentDestroy = null;
      try {
        prevDestroy();
      } catch (err) {
        console.error("Error en destroy() de pantalla:", err);
      }
    }

    if (matched?.invalidUri) {
      currentRoute = "error";
      if (typeof onRouteChange === "function") {
        onRouteChange({ name: "error", hideChrome: false, hideNav: false, study: false });
      }
      clear(container);
      const host = document.createElement("div");
      host.className = "stack";
      container.appendChild(host);
      renderControlledError(
        host,
        "Dirección no válida",
        "El enlace tiene caracteres mal codificados y no se puede abrir.",
        state.onboardingDone ? "#/inicio" : "#/bienvenida",
        state.onboardingDone ? "Volver al inicio" : "Ir a bienvenida"
      );
      return;
    }

    if (!matched) {
      navigate(state.onboardingDone ? "#/inicio" : "#/bienvenida");
      return;
    }

    const { route, params } = matched;
    currentRoute = route.name;

    if (typeof onRouteChange === "function") {
      onRouteChange({
        name: route.name,
        hideChrome: Boolean(route.hideChrome),
        hideNav: Boolean(route.hideChrome || route.hideNav),
        study: Boolean(route.study),
      });
    }

    // Cada activación recibe un host aislado: si llega otra navegación mientras un
    // render asíncrono sigue en curso, este host queda desconectado y nunca puede
    // limpiar ni sobrescribir la pantalla vigente.
    clear(container);
    const screenHost = document.createElement("div");
    screenHost.className = "stack";
    container.appendChild(screenHost);

    try {
      const screenMod = await route.loader();
      if (seq !== renderSeq || !screenHost.isConnected) return;

      const instanceCleanup = await screenMod.render(screenHost, { ...params, query });

      if (seq !== renderSeq || !screenHost.isConnected) {
        // Solo ejecuta limpieza de instancia (si existe); jamás invoca screenMod.destroy()
        // global para no afectar una pantalla nueva ya montada.
        if (typeof instanceCleanup === "function") {
          try {
            instanceCleanup();
          } catch (err) {
            console.error("Error en limpieza de render obsoleto:", err);
          }
        }
        return;
      }

      currentDestroy = typeof instanceCleanup === "function"
        ? instanceCleanup
        : (typeof screenMod.destroy === "function" ? screenMod.destroy : null);

      container.scrollTop = 0;
      window.scrollTo(0, 0);
    } catch (err) {
      if (seq !== renderSeq || !screenHost.isConnected) return;
      console.error("Error al renderizar pantalla:", err);
      renderControlledError(
        screenHost,
        "No pudimos abrir esta pantalla",
        err?.message || "Ocurrió un error inesperado."
      );
    }
  }

  window.addEventListener("hashchange", handleRoute);
  handleRoute();

  return () => {
    renderSeq++;
    window.removeEventListener("hashchange", handleRoute);
    if (typeof currentDestroy === "function") currentDestroy();
    currentDestroy = null;
  };
}

export function getCurrentRouteName() {
  return currentRoute;
}
