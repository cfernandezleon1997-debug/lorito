/**
 * Proxy de IA de Lorito (Cloudflare Workers, plan Free).
 * POST /chat → Gemini con la clave del secreto GEMINI_API_KEY. GET /health. OPTIONS (CORS).
 * Nunca registra el contenido de los mensajes.
 * @module worker
 */
import { GEMINI_BASE_URL, buildGeminiBody, classifyGeminiError, extractGeminiText, parseJsonLoose, sanitizeReply } from "../../js/ai/gemini.js";
import { MAX_TOPIC_CHARS } from "../../js/ai/personas.js";

export { QuotaCounter } from "./quota.js";

const MAX_MESSAGES = 12;
const MAX_USER_CHARS = 300;
const MAX_MODEL_CHARS = 1500;
const MAX_BODY_BYTES = 32_768;
const UPSTREAM_TIMEOUT_MS = 20_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Lista de orígenes permitidos desde ALLOWED_ORIGINS (separados por comas). Solo se recortan
 * espacios: la comparación con la cabecera Origin es exacta (sin normalizar barras ni rutas).
 */
export function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS ?? "").split(",").map(s => s.trim()).filter(Boolean);
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(status, data, origin) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (origin) Object.assign(headers, corsHeaders(origin));
  else headers.Vary = "Origin";
  return new Response(JSON.stringify(data), { status, headers });
}

/** Día civil en hora del Pacífico ("YYYY-MM-DD"), que es cuando se reinicia la cuota de Gemini. */
export function pacificDay(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}

/** SHA-256 en hexadecimal. */
export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Lee el cuerpo como UTF-8 contando BYTES y corta la lectura en cuanto supera maxBytes.
 * Devuelve null si el cuerpo falta, excede el tope o no es UTF-8 válido.
 * @param {Request} request
 * @param {number} maxBytes
 * @returns {Promise<string|null>}
 */
export async function readBodyLimited(request, maxBytes) {
  const declared = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

const validText = (t, max) => typeof t === "string" && t.trim().length > 0 && t.length <= max;

/**
 * Valida el cuerpo de POST /chat. Devuelve el cuerpo normalizado o null.
 * @param {any} body
 */
export function validateChatBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { clientId, lang, level, persona, topic, messages } = body;
  if (typeof clientId !== "string" || !UUID_RE.test(clientId)) return null;
  if (lang !== "en" && lang !== "pt") return null;
  if (level !== "A1" && level !== "A2") return null;
  if (persona !== "amable" && persona !== "sincero") return null;
  if (topic !== undefined && topic !== null &&
      (typeof topic !== "string" || topic.length > MAX_TOPIC_CHARS || /[\u0000-\u001f\u007f]/.test(topic))) return null;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > MAX_MESSAGES) return null;
  for (const m of messages) {
    if (!m || typeof m !== "object") return null;
    if (m.role === "user" ? !validText(m.text, MAX_USER_CHARS) : m.role !== "model" || !validText(m.text, MAX_MODEL_CHARS)) return null;
  }
  if (messages.at(-1).role !== "user") return null;
  return {
    clientId: clientId.toLowerCase(), lang, level, persona,
    topic: typeof topic === "string" && topic.trim() ? topic.trim() : undefined,
    messages: messages.map(m => ({ role: m.role, text: m.text.trim() })),
  };
}

const intVar = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

async function callGemini(env, request) {
  const model = String(env.GEMINI_MODEL ?? "").trim();
  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
  const call = async thinking => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY ?? "" },
        body: JSON.stringify(buildGeminiBody({ ...request, model, thinking })),
        signal: controller.signal,
      });
      let data = null;
      try { data = await response.json(); } catch { /* cuerpo no JSON */ }
      return { response, data };
    } finally {
      clearTimeout(timer);
    }
  };
  let result = await call(true);
  if (!result.response.ok && classifyGeminiError(result.response.status, result.data) === "thinking") {
    result = await call(false);
  }
  return result;
}

/**
 * Maneja una petición. Exportado para pruebas.
 * @param {Request} request
 * @param {object} env
 * @returns {Promise<Response>}
 */
export async function handleRequest(request, env) {
  const url = new URL(request.url);
  const originHeader = request.headers.get("Origin");
  const origin = originHeader && allowedOrigins(env).includes(originHeader) ? originHeader : null;

  if (url.pathname === "/health") {
    if (request.method === "OPTIONS") return origin ? new Response(null, { status: 204, headers: corsHeaders(origin) }) : json(403, { code: "origin" });
    if (request.method !== "GET") return json(405, { code: "method" }, origin);
    return json(200, { ok: true }, origin);
  }
  if (url.pathname !== "/chat") return json(404, { code: "not_found" }, origin);
  if (!origin) return json(403, { code: "origin" });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (request.method !== "POST") return json(405, { code: "method" }, origin);

  // v1 solo define un 400: cualquier cuerpo inválido se informa como too_long.
  const raw = await readBodyLimited(request, MAX_BODY_BYTES);
  if (!raw) return json(400, { code: "too_long" }, origin);
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return json(400, { code: "too_long" }, origin); }
  const body = validateChatBody(parsed);
  if (!body) return json(400, { code: "too_long" }, origin);

  // Ráfaga: 5 peticiones por minuto por clientId.
  if (env.BURST_LIMITER) {
    const { success } = await env.BURST_LIMITER.limit({ key: body.clientId });
    if (!success) return json(429, { code: "quota_user" }, origin);
  }

  // Cuotas diarias (cliente, IP hasheada y global) en una operación atómica del Durable Object.
  const day = pacificDay();
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const quota = await env.QUOTA.get(env.QUOTA.idFromName(day)).consume({
    clientKey: body.clientId,
    ipKey: await sha256Hex(`${day}:${ip}`),
    limits: {
      user: intVar(env.USER_DAILY_LIMIT, 25),
      ip: intVar(env.IP_DAILY_LIMIT, 150),
      global: intVar(env.GLOBAL_DAILY_CAP, 800),
    },
  });
  if (!quota.ok) return json(429, { code: quota.code }, origin);

  let upstream;
  try {
    upstream = await callGemini(env, body);
  } catch {
    return json(502, { code: "upstream" }, origin);
  }
  const { response, data } = upstream;
  if (!response.ok) {
    const kind = classifyGeminiError(response.status, data);
    // Solo se registra el estado, nunca el contenido.
    console.warn(JSON.stringify({ event: "upstream_error", status: response.status, kind }));
    return json(502, { code: kind === "blocked" ? "blocked" : "upstream" }, origin);
  }
  const extracted = extractGeminiText(data);
  if (extracted.blocked) return json(502, { code: "blocked" }, origin);
  const result = sanitizeReply(parseJsonLoose(extracted.text), {
    persona: body.persona,
    userTexts: body.messages.filter(m => m.role === "user").map(m => m.text),
  });
  if (!result.ok) return json(502, { code: result.reason === "blocked" ? "blocked" : "upstream" }, origin);
  return json(200, result.reply, origin);
}

export default {
  /** @param {Request} request @param {object} env */
  fetch(request, env) {
    return handleRequest(request, env).catch(() => json(502, { code: "upstream" }));
  },
};
