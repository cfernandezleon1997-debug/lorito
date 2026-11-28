/**
 * Utilidades seguras de manipulación del DOM (nunca inyecta HTML no confiable).
 */

/**
 * Crea un elemento DOM con atributos, eventos y nodos hijos seguros.
 * @param {string} tag
 * @param {Record<string, any>} [attrs]
 * @param {...(Node|string|number|null|undefined|false)} children
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class" || key === "className") {
      node.className = String(value);
    } else if (key === "dataset" && typeof value === "object") {
      for (const [dk, dv] of Object.entries(value)) {
        if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
      }
    } else if (key === "style" && typeof value === "object") {
      Object.assign(node.style, value);
    } else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === "checked" || key === "disabled" || key === "value" || key === "selected" || key === "hidden") {
      node[key] = value;
    } else if (value === true) {
      node.setAttribute(key, "");
    } else {
      node.setAttribute(key, String(value));
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/** Limpia todos los hijos de un contenedor. */
export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

let toastTimer = null;

/** Muestra una notificación breve accesible en la parte inferior. */
export function showToast(message, durationMs = 3000) {
  const region = document.getElementById("toast-region");
  if (!region) return;
  clear(region);
  region.appendChild(el("div", { class: "toast", role: "status" }, message));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => clear(region), durationMs);
}

export function langFlag(lang) {
  return lang === "pt" ? "🇧🇷" : "🇺🇸";
}

export function langLabel(lang) {
  return lang === "pt" ? "Portugués (Brasil)" : "Inglés (EE. UU.)";
}

export function langShort(lang) {
  return lang === "pt" ? "PT" : "EN";
}

/** Calcula si el Modo Sin Filtro está realmente activo según contrato. */
export function isSincereActive(userState) {
  return Boolean(userState?.settings?.sincereMode && userState?.profile?.ageConfirmed18);
}

/** Mensaje estándar cuando el navegador no soporta STT. */
export const STT_UNSUPPORTED_MSG =
  "Aquí puedes practicar escribiendo. Si quieres usar el micrófono, prueba con un navegador compatible";
