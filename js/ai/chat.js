/**
 * Charla con Pico. El modo sale de settings.aiMode en cada envío:
 * - "off": rechaza con "disabled" sin tocar la red.
 * - "proxy": POST `${CONFIG.proxyUrl}/chat` (Cloudflare Worker de worker/).
 * - "ownKey": llama directamente a Gemini con la clave del usuario en el header x-goog-api-key.
 * La clave nunca va en la URL, al proxy ni a logs (este módulo no escribe logs).
 * @module ai/chat
 */
import { CONFIG } from "../../config.js";
import { storage } from "../core/storage.js";
import { canUseAi, getState, registerAiMessage } from "../core/state.js";
import { todayLocal } from "../core/dates.js";
// Autorización puntual de la dirección (PR #4, punto 1b): bus solo para observar el consentimiento.
import { bus } from "../core/events.js";
import {
  GEMINI_BASE_URL, buildGeminiBody, classifyGeminiError, extractGeminiText, parseJsonLoose,
  sanitizeReply, shouldSuppressRoast, withoutRoast,
} from "./gemini.js";

export { buildGeminiBody } from "./gemini.js";

/** @typedef {import("./gemini.js").ChatReply} ChatReply */
/** @typedef {import("./gemini.js").ChatMessage} ChatMessage */
/**
 * @typedef {object} ChatError
 * @property {"quota_user"|"quota_global"|"network"|"blocked"|"bad_key"|"disabled"|"too_long"} code
 * @property {string} message_es
 */
/**
 * @typedef {object} ChatSession
 * @property {(userText: string) => Promise<ChatReply>} send
 * @property {ChatMessage[]} history Copia de solo lectura del historial (máx. 12 entradas).
 * @property {() => void} reset
 */

/** Máximo de entradas {role, text} en el historial y en el cuerpo enviado. */
export const MAX_HISTORY = 12;
/** Tiempo máximo de espera de una respuesta. */
export const REQUEST_TIMEOUT_MS = 20_000;

const MESSAGES = Object.freeze({
  disabled_off: "La charla con IA está desactivada. Puedes activarla en Ajustes.",
  disabled_proxy: "Este Lorito no tiene configurado el servidor de IA. Usa tu propia clave de Gemini en Ajustes o desactiva la IA.",
  disabled_reset: "La charla se reinició antes de enviar este mensaje.",
  too_long: max => `Tu mensaje debe tener entre 1 y ${max} caracteres.`,
  too_long_provider: "El mensaje es demasiado largo para la IA. Prueba con algo más corto.",
  quota_local: limit => `Ya usaste tus ${limit} mensajes con Pico de hoy. Vuelve mañana.`,
  quota_user: "Llegaste al límite de mensajes por ahora. Espera un momento o vuelve mañana.",
  quota_own: "Tu clave de Gemini alcanzó su límite de uso. Espera un momento y vuelve a intentarlo.",
  quota_global: "Pico atendió a muchísima gente hoy y se quedó sin mensajes. Vuelve mañana.",
  network: "No pude conectarme con Pico. Revisa tu internet e inténtalo de nuevo.",
  invalid: "Pico respondió algo que no entendí. Inténtalo de nuevo.",
  region: "Gemini no está disponible con tu clave desde esta región. Prueba el modo servidor.",
  blocked: "Ese mensaje no se puede responder. Prueba con otro tema.",
  bad_key: "Tu clave de Gemini no es válida o falta. Revísala en Ajustes.",
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * @param {ChatError["code"]} code
 * @param {string} message_es
 * @returns {ChatError}
 */
function chatError(code, message_es) {
  return { code, message_es };
}

/** Genera un UUID v4 con crypto.randomUUID o getRandomValues. */
function randomUUID() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Devuelve el identificador anónimo del dispositivo, persistido en storage bajo "clientId".
 * @returns {string}
 */
export function getClientId() {
  const saved = storage.get("clientId", null);
  if (typeof saved === "string" && UUID_RE.test(saved)) return saved;
  const id = randomUUID();
  storage.set("clientId", id);
  return id;
}

/**
 * fetch + lectura del cuerpo JSON bajo UN mismo tiempo límite: el temporizador sigue activo
 * hasta terminar de leer el cuerpo. Al vencer aborta la petición y rechaza con "network",
 * aunque el stream nunca termine ni respete la señal. Un cuerpo que no es JSON da data = null.
 * @returns {Promise<{ response: Response, data: any }>}
 */
async function requestJson(url, init) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(chatError("network", MESSAGES.network));
    }, REQUEST_TIMEOUT_MS);
  });
  const work = (async () => {
    let response;
    try {
      response = await fetch(url, { ...init, signal: controller.signal });
    } catch {
      throw chatError("network", MESSAGES.network);
    }
    let data = null;
    try {
      data = JSON.parse(await response.text());
    } catch {
      data = null;
    }
    return { response, data };
  })();
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
    work.catch(() => {});
  }
}

const userTextsOf = messages => messages.filter(m => m.role === "user").map(m => m.text);

function toReplyOrThrow(raw, persona, messages) {
  const result = sanitizeReply(raw, { persona, userTexts: userTextsOf(messages) });
  if (result.ok) return result.reply;
  if (result.reason === "blocked") throw chatError("blocked", MESSAGES.blocked);
  throw chatError("network", MESSAGES.invalid);
}

/**
 * Modo proxy: cuerpo del contrato del Worker.
 * @returns {Promise<ChatReply>}
 */
async function sendViaProxy({ lang, level, persona, topic, messages }) {
  const base = String(CONFIG.proxyUrl ?? "").trim().replace(/\/+$/, "");
  if (!base) throw chatError("disabled", MESSAGES.disabled_proxy);
  const body = { clientId: getClientId(), lang, level, persona, messages };
  if (topic) body.topic = topic;
  const { response, data } = await requestJson(`${base}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.ok) return toReplyOrThrow(data, persona, messages);
  switch (response.status) {
    case 429:
      if (data?.code === "quota_global") throw chatError("quota_global", MESSAGES.quota_global);
      throw chatError("quota_user", MESSAGES.quota_user);
    case 400:
      throw chatError("too_long", MESSAGES.too_long(CONFIG.maxUserChars ?? 300));
    case 502:
      if (data?.code === "blocked") throw chatError("blocked", MESSAGES.blocked);
      throw chatError("network", MESSAGES.network);
    default: // 403 origin y cualquier otro estado
      throw chatError("network", MESSAGES.network);
  }
}

/**
 * Modo ownKey: Gemini directo con la clave del usuario en el header.
 * @returns {Promise<ChatReply>}
 */
async function sendViaOwnKey({ lang, level, persona, topic, messages }, apiKey) {
  const key = typeof apiKey === "string" ? apiKey.trim() : "";
  if (!key) throw chatError("bad_key", MESSAGES.bad_key);
  const model = String(CONFIG.geminiModel ?? "").trim();
  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
  const call = thinking =>
    requestJson(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(buildGeminiBody({ lang, level, persona, topic, messages, model, thinking })),
    });

  let { response, data } = await call(true);
  if (!response.ok && classifyGeminiError(response.status, data) === "thinking") {
    ({ response, data } = await call(false));
  }
  if (!response.ok) {
    switch (classifyGeminiError(response.status, data)) {
      case "bad_key": throw chatError("bad_key", MESSAGES.bad_key);
      case "quota": throw chatError("quota_user", MESSAGES.quota_own);
      case "too_long": throw chatError("too_long", MESSAGES.too_long_provider);
      case "blocked": throw chatError("blocked", MESSAGES.blocked);
      case "region": throw chatError("network", MESSAGES.region);
      default: throw chatError("network", MESSAGES.network);
    }
  }
  const extracted = extractGeminiText(data);
  if (extracted.blocked) throw chatError("blocked", MESSAGES.blocked);
  return toReplyOrThrow(parseJsonLoose(extracted.text), persona, messages);
}

const CONTRACT_CODES = new Set(["quota_user", "quota_global", "network", "blocked", "bad_key", "disabled", "too_long"]);

function normalizeError(error) {
  if (error && CONTRACT_CODES.has(error.code) && typeof error.message_es === "string") {
    return chatError(error.code, error.message_es);
  }
  return chatError("network", MESSAGES.network);
}

/**
 * Turnos locales reservados por envíos en vuelo de TODAS las sesiones. La cuota del núcleo solo
 * se registra al recibir una respuesta válida; la reserva evita que sesiones simultáneas superen
 * CONFIG.dailyAiLimit y se libera siempre, con éxito o con error.
 */
let reservedTurns = 0;

function reserveLocalTurn() {
  const { aiUsage } = getState();
  const used = aiUsage?.date === todayLocal() ? aiUsage.count : 0;
  const limit = CONFIG.dailyAiLimit ?? 20;
  if (!canUseAi() || used + reservedTurns >= limit) {
    throw chatError("quota_user", MESSAGES.quota_local(limit));
  }
  reservedTurns += 1;
  let released = false;
  return () => {
    if (!released) {
      released = true;
      reservedTurns -= 1;
    }
  };
}

/**
 * Envíos sinceros en vuelo de TODAS las sesiones. Cada uno guarda si el consentimiento se revocó
 * mientras esperaba respuesta: apagar sincereMode o perder ageConfirmed18 lo marca, y reactivar
 * el modo después no lo desmarca. Así, reactivar solo habilita roasts en envíos nuevos.
 * @type {Set<{ revoked: boolean }>}
 */
const sincereInFlight = new Set();

function onConsentMaybeChanged() {
  if (!sincereInFlight.size || effectivePersona("sincero") === "sincero") return;
  for (const ticket of sincereInFlight) ticket.revoked = true;
}
// Un único par de listeners por módulo: crear o reiniciar sesiones no acumula suscripciones.
// "settings:changed" cubre sincereMode; "state:changed" cubre profile (confirmación +18),
// update() y resetAll().
bus.on("settings:changed", onConsentMaybeChanged);
bus.on("state:changed", onConsentMaybeChanged);

/** Persona efectiva: la sincera exige edad confirmada, modo activo y que la sesión la pida. */
function effectivePersona(requested) {
  const { profile, settings } = getState();
  return requested === "sincero" && profile.ageConfirmed18 === true && settings.sincereMode === true
    ? "sincero"
    : "amable";
}

/**
 * Crea una sesión de charla. Los envíos se serializan por sesión.
 * @param {{ lang: "en"|"pt", level: "A1"|"A2", persona: "amable"|"sincero", topic?: string }} options
 * @returns {ChatSession}
 */
export function createChatSession({ lang, level, persona, topic }) {
  /** @type {ChatMessage[]} */
  let history = [];
  let epoch = 0;
  let queue = Promise.resolve();
  let roastStopped = false;

  async function run(userText, sentEpoch) {
    if (sentEpoch !== epoch) throw chatError("disabled", MESSAGES.disabled_reset);
    const { settings } = getState();
    const mode = settings.aiMode;
    if (mode !== "proxy" && mode !== "ownKey") throw chatError("disabled", MESSAGES.disabled_off);
    if (mode === "proxy" && !String(CONFIG.proxyUrl ?? "").trim()) {
      throw chatError("disabled", MESSAGES.disabled_proxy);
    }
    const maxChars = CONFIG.maxUserChars ?? 300;
    const text = typeof userText === "string" ? userText.trim() : "";
    if (!text || text.length > maxChars) throw chatError("too_long", MESSAGES.too_long(maxChars));

    const release = reserveLocalTurn();
    let ticket = null;
    try {
      const sentPersona = effectivePersona(persona);
      if (sentPersona === "sincero") {
        ticket = { revoked: false };
        sincereInFlight.add(ticket);
      }
      let messages = [...history, { role: "user", text }].slice(-MAX_HISTORY);
      while (messages.length && messages[0].role !== "user") messages = messages.slice(1);
      const request = { lang, level, persona: sentPersona, topic, messages };

      let reply = mode === "proxy"
        ? await sendViaProxy(request)
        : await sendViaOwnKey(request, settings.ownApiKey);

      // Revocación en vuelo: charla reiniciada, persona sincera ya no vigente o petición de parar
      // recibida mientras esta respuesta estaba en camino.
      const stale = sentEpoch !== epoch;
      const revoked = ticket?.revoked === true || effectivePersona(persona) !== "sincero";
      if (stale || roastStopped || revoked) reply = withoutRoast(reply);

      registerAiMessage();
      if (!stale) {
        history = [...history, { role: "user", text }, { role: "model", text: reply.reply }].slice(-MAX_HISTORY);
      }
      return reply;
    } finally {
      if (ticket) sincereInFlight.delete(ticket);
      release();
    }
  }

  return {
    get history() {
      return history.map(entry => ({ ...entry }));
    },
    send(userText) {
      const sentEpoch = epoch;
      // La petición de parar o el malestar cuentan desde que se reciben, no al salir de la cola:
      // también quitan el roast de las respuestas que ya están en camino (hasta reset()).
      if (typeof userText === "string" && shouldSuppressRoast([userText.trim()])) roastStopped = true;
      const result = queue.then(() => run(userText, sentEpoch)).catch(error => {
        throw normalizeError(error);
      });
      queue = result.catch(() => {});
      return result;
    },
    reset() {
      epoch += 1;
      history = [];
      roastStopped = false;
    },
  };
}
