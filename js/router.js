/**
 * Router por hash de Lorito (#/...).
 * Soporta parámetros (:lang, :id, :tipo), query string (?add=...),
 * redirección a #/bienvenida si onboardingDone es false e invocación de destroy().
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

/** Parsea el hash actual en { path, query }. */
export function parseHash(rawHash = location.hash) {
  const cleaned = (rawHash || "").replace(/^#/, "");
  const qIndex = cleaned.indexOf("?");
  const rawPath = qIndex >= 0 ? cleaned.slice(0, qIndex) : cleaned;
  const rawQuery = qIndex >= 0 ? cleaned.slice(qIndex + 1) : "";
  const path = rawPath ? (rawPath.startsWith("/") ? rawPath : `/${rawPath}`) : "/inicio";
  return { path, query: new URLSearchParams(rawQuery) };
}

function matchRoute(path) {
  for (const route of ROUTES) {
    const match = route.pattern.exec(path);
    if (!match) continue;
    const params = {};
    if (route.keys) {
      route.keys.forEach((key, index) => {
        params[key] = decodeURIComponent(match[index + 1] ?? "");
      });
    }
    return { route, params };
  }
  return null;
}

/**
 * Inicializa el router y lo enlaza al contenedor principal.
 * @param {{ container: HTMLElement, onRouteChange?: (info: { name: string, hideChrome: boolean, hideNav: boolean, study: boolean }) => void }} options
 */
export function startRouter({ container, onRouteChange }) {
  async function handleRoute() {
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
    if (!matched) {
      navigate(state.onboardingDone ? "#/inicio" : "#/bienvenida");
      return;
    }

    if (typeof currentDestroy === "function") {
      try {
        currentDestroy();
      } catch (err) {
        console.error("Error en destroy() de pantalla:", err);
      }
      currentDestroy = null;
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

    clear(container);

    try {
      const screenMod = await route.loader();
      if (seq !== renderSeq) return;
      const maybeCleanup = await screenMod.render(container, { ...params, query });
      if (seq !== renderSeq) {
        if (typeof screenMod.destroy === "function") screenMod.destroy();
        else if (typeof maybeCleanup === "function") maybeCleanup();
        return;
      }
      currentDestroy = typeof screenMod.destroy === "function"
        ? screenMod.destroy
        : (typeof maybeCleanup === "function" ? maybeCleanup : null);
      container.scrollTop = 0;
      window.scrollTo(0, 0);
    } catch (err) {
      if (seq !== renderSeq) return;
      console.error("Error al renderizar pantalla:", err);
      clear(container);
      const box = document.createElement("div");
      box.className = "card notice--error stack";
      const h = document.createElement("h2");
      h.textContent = "No pudimos abrir esta pantalla";
      const p = document.createElement("p");
      p.textContent = err?.message || "Ocurrió un error inesperado.";
      const a = document.createElement("a");
      a.className = "btn btn--primary";
      a.href = "#/inicio";
      a.textContent = "Volver al inicio";
      box.append(h, p, a);
      container.appendChild(box);
    }
  }

  window.addEventListener("hashchange", handleRoute);
  handleRoute();

  return () => {
    window.removeEventListener("hashchange", handleRoute);
    if (typeof currentDestroy === "function") currentDestroy();
    currentDestroy = null;
  };
}

export function getCurrentRouteName() {
  return currentRoute;
}
