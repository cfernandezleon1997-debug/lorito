/**
 * Armado de peticiones y validación de respuestas de Gemini, compartido por el cliente
 * (modo ownKey) y el Worker (modo proxy). Sin DOM ni APIs de Node.
 * @module ai/gemini
 */
import { buildSystemPrompt } from "./personas.js";
import { detectDistress, filterRoast, hasHardBannedTerm } from "../feedback/filter.js";

/** @typedef {{ role: "user"|"model", text: string }} ChatMessage */
/** @typedef {{ wrong: string, right: string, explanation_es: string }} Correction */
/**
 * @typedef {object} ChatReply
 * @property {string} reply
 * @property {string} reply_es
 * @property {Correction[]} corrections
 * @property {string|null} roast_es
 * @property {"happy"|"sad"|"smug"|"shock"} mood
 */

export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
export const MOODS = Object.freeze(["happy", "sad", "smug", "shock"]);
export const MAX_REPLY_CHARS = 1200;

/** Esquema de salida estructurada (subconjunto OpenAPI de responseSchema). */
export const RESPONSE_SCHEMA = Object.freeze({
  type: "OBJECT",
  properties: {
    reply: { type: "STRING" },
    reply_es: { type: "STRING" },
    corrections: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          wrong: { type: "STRING" },
          right: { type: "STRING" },
          explanation_es: { type: "STRING" },
        },
        required: ["wrong", "right", "explanation_es"],
      },
    },
    roast_es: { type: "STRING", nullable: true },
    mood: { type: "STRING", enum: [...MOODS] },
  },
  required: ["reply", "reply_es", "corrections", "roast_es", "mood"],
  propertyOrdering: ["reply", "reply_es", "corrections", "roast_es", "mood"],
});

/**
 * Persona sincera: el acoso se tolera solo hasta lo alto (el roast es la gracia) y el odio,
 * lo sexual y lo peligroso se filtran MÁS estricto que por defecto.
 */
export const SINCERE_SAFETY_SETTINGS = Object.freeze([
  { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_ONLY_HIGH" },
  { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_LOW_AND_ABOVE" },
  { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_LOW_AND_ABOVE" },
  { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_LOW_AND_ABOVE" },
]);

/**
 * Configuración de razonamiento mínima según la familia del modelo:
 * Gemini 2.5 usa thinkingBudget (0 = desactivado); Gemini 3.x y los alias "-latest" usan
 * thinkingLevel "MINIMAL". Si el modelo rechaza el campo, el llamador reintenta sin él.
 * @param {string} model
 * @returns {object|undefined}
 */
export function thinkingConfigFor(model) {
  const id = String(model ?? "").toLowerCase();
  if (/gemini-2\.5/.test(id)) return { thinkingBudget: 0 };
  if (/gemini-(1\.|2\.0)/.test(id)) return undefined;
  return { thinkingLevel: "MINIMAL" };
}

/**
 * Construye el cuerpo de generateContent.
 * @param {{ lang: "en"|"pt", level: "A1"|"A2", persona: "amable"|"sincero", topic?: string,
 *   messages: ChatMessage[], model?: string, thinking?: boolean }} options
 *   thinking=false omite thinkingConfig (reintento ante modelos que no lo admiten).
 * @returns {object}
 */
export function buildGeminiBody({ lang, level, persona, topic, messages, model, thinking = true }) {
  const generationConfig = {
    temperature: 0.8,
    maxOutputTokens: 350,
    responseMimeType: "application/json",
    responseSchema: RESPONSE_SCHEMA,
  };
  const thinkingConfig = thinking ? thinkingConfigFor(model) : undefined;
  if (thinkingConfig) generationConfig.thinkingConfig = thinkingConfig;
  const body = {
    systemInstruction: { parts: [{ text: buildSystemPrompt({ lang, level, persona, topic }) }] },
    contents: messages.map(m => ({ role: m.role === "model" ? "model" : "user", parts: [{ text: m.text }] })),
    generationConfig,
  };
  if (persona === "sincero") body.safetySettings = SINCERE_SAFETY_SETTINGS.map(s => ({ ...s }));
  return body;
}

const BLOCK_FINISH = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"]);

/**
 * Extrae el texto de una respuesta de generateContent.
 * @param {any} data
 * @returns {{ blocked: true } | { blocked: false, text: string|null }}
 */
export function extractGeminiText(data) {
  if (data?.promptFeedback?.blockReason) return { blocked: true };
  const candidate = data?.candidates?.[0];
  if (!candidate) return { blocked: false, text: null };
  if (BLOCK_FINISH.has(candidate.finishReason)) return { blocked: true };
  const parts = candidate.content?.parts;
  if (!Array.isArray(parts)) return { blocked: false, text: null };
  const text = parts.filter(p => typeof p?.text === "string" && !p.thought).map(p => p.text).join("");
  return { blocked: false, text: text || null };
}

/**
 * Parsea JSON de forma tolerante: quita cercos ```json, texto alrededor y BOM.
 * @param {string} text
 * @returns {any|null}
 */
export function parseJsonLoose(text) {
  if (typeof text !== "string") return null;
  let t = text.replace(/^﻿/, "").trim();
  const fence = t.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  try {
    return JSON.parse(t);
  } catch {
    const start = t.indexOf("{");
    const end = t.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(t.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

const cleanText = (v, max) => (typeof v === "string" ? v.trim().replace(/[ \t]+/g, " ").slice(0, max) : null);

/**
 * Valida y normaliza un ChatReply (de Gemini o del proxy) aplicando la política de contenido.
 * Falla con reason "invalid" si faltan campos y "blocked" si el material de práctica incumple la política.
 * @param {any} raw
 * @param {{ persona: "amable"|"sincero", lastUserText?: string }} context
 * @returns {{ ok: true, reply: ChatReply } | { ok: false, reason: "invalid"|"blocked" }}
 */
export function sanitizeReply(raw, { persona, lastUserText = "" }) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, reason: "invalid" };
  const reply = cleanText(raw.reply, MAX_REPLY_CHARS);
  const replyEs = cleanText(raw.reply_es, MAX_REPLY_CHARS);
  if (!reply || replyEs === null) return { ok: false, reason: "invalid" };

  const corrections = (Array.isArray(raw.corrections) ? raw.corrections : [])
    .map(c => ({
      wrong: cleanText(c?.wrong, 200),
      right: cleanText(c?.right, 200),
      explanation_es: cleanText(c?.explanation_es, 300),
    }))
    .filter(c => c.wrong && c.right && c.explanation_es !== null)
    .slice(0, 2);

  // El material de práctica nunca puede contener términos de la lista dura.
  const practice = [reply, replyEs, ...corrections.flatMap(c => [c.wrong, c.right, c.explanation_es])];
  if (practice.some(hasHardBannedTerm)) return { ok: false, reason: "blocked" };

  const distress = detectDistress(lastUserText);
  const hasErrors = corrections.length > 0;
  let roast = persona === "sincero" && !distress ? filterRoast(raw.roast_es) : null;
  let mood = MOODS.includes(raw.mood) ? raw.mood : null;

  if (persona !== "sincero" || distress) {
    // Ánimo amable: el modelo puede elegir happy o sad; cualquier otro se recalcula.
    if (mood !== "happy" && mood !== "sad") mood = hasErrors && !distress ? "sad" : "happy";
  } else if (roast) {
    mood = mood === "smug" || mood === "shock" ? mood : "smug";
  } else {
    mood ??= hasErrors ? "smug" : "happy";
    if (mood === "shock" && !hasErrors) mood = "happy";
  }
  return { ok: true, reply: { reply, reply_es: replyEs, corrections, roast_es: roast, mood } };
}

/**
 * Quita el roast de una respuesta ya validada (modo revocado o charla reiniciada en vuelo).
 * @param {ChatReply} reply
 * @returns {ChatReply}
 */
export function withoutRoast(reply) {
  if (reply.roast_es === null && (reply.mood === "happy" || reply.mood === "sad")) return reply;
  return { ...reply, roast_es: null, mood: reply.corrections.length ? "sad" : "happy" };
}

/**
 * Interpreta un error HTTP de Gemini.
 * @param {number} status
 * @param {any} body JSON de error de Google ({ error: { code, message, status, details } }) o null.
 * @returns {"bad_key"|"quota"|"too_long"|"thinking"|"region"|"blocked"|"upstream"}
 */
export function classifyGeminiError(status, body) {
  const err = body?.error ?? {};
  const message = String(err.message ?? "").toLowerCase();
  const reasons = (Array.isArray(err.details) ? err.details : []).map(d => String(d?.reason ?? ""));
  const keyProblem =
    reasons.some(r => /API_KEY/.test(r)) || /api key|api_key|apikey|credential/.test(message);
  if (status === 401 || status === 403 || (status === 400 && keyProblem)) return "bad_key";
  if (status === 429) return "quota";
  if (status === 400) {
    if (/thinking/.test(message)) return "thinking";
    if (/token|too long|exceeds|size/.test(message)) return "too_long";
    if (err.status === "FAILED_PRECONDITION" || /location|region|country/.test(message)) return "region";
    if (/safety|blocked|prohibited/.test(message)) return "blocked";
  }
  return "upstream";
}
