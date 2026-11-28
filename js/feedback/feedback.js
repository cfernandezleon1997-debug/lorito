/**
 * Frases de feedback de Pico (modo amable y Modo Sin Filtro) con "bolsa barajada" persistida.
 * El banco se carga una vez con top-level await (fetch en el navegador, fs en Node).
 * @module feedback/feedback
 */
import { storage } from "../core/storage.js";

/** @typedef {"correct"|"near"|"wrong"|"silence"|"perfect_lesson"|"bad_lesson"|"streak_lost"|"comeback"|"ai_error"} FeedbackEvent */
/** @typedef {"happy"|"sad"|"smug"|"shock"} Mood */
/** @typedef {{ palabra?: string, nombre?: string }} FeedbackVars */

/** Eventos del contrato. */
export const EVENTS = Object.freeze([
  "correct", "near", "wrong", "silence", "perfect_lesson", "bad_lesson", "streak_lost", "comeback", "ai_error",
]);
/** Variables admitidas en las plantillas. */
export const PLACEHOLDERS = Object.freeze(["palabra", "nombre"]);
export const BAGS_KEY = "feedbackBags";
const MAX_VAR_CHARS = 40;

const FALLBACK_BANK = Object.freeze({
  amable: Object.fromEntries(EVENTS.map(e => [e, ["¡Sigamos practicando juntos!"]])),
  sincero: Object.fromEntries(EVENTS.map(e => [e, ["Bueno, causa, sigamos que esto no se aprende solo."]])),
});

async function loadBank() {
  const url = new URL("./phrases.es.json", import.meta.url);
  try {
    if (url.protocol === "file:" && globalThis.process?.versions?.node) {
      const { readFile } = await import("node:fs/promises");
      return JSON.parse(await readFile(url, "utf8"));
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error(String(response.status));
    return await response.json();
  } catch {
    return FALLBACK_BANK;
  }
}

/** Banco cargado: { amable: { evento: string[] }, sincero: { evento: string[] } }. */
export const BANK = await loadBank();

/**
 * Lista las variables de una plantilla.
 * @param {string} phrase
 * @returns {string[]}
 */
export function placeholdersOf(phrase) {
  return [...phrase.matchAll(/\{(\w+)\}/g)].map(m => m[1]);
}

/** Hash corto (FNV-1a) para detectar cambios del banco y reiniciar bolsas obsoletas. */
function hashList(list) {
  let h = 0x811c9dc5;
  for (const ch of list.join("\u0001")) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

function shuffled(n) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function cleanVar(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[{}\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_VAR_CHARS);
}

/**
 * Ánimo de Pico para el evento.
 * @param {boolean} sincere
 * @param {FeedbackEvent} event
 * @returns {Mood}
 */
export function moodFor(sincere, event) {
  switch (event) {
    case "correct":
    case "perfect_lesson":
    case "comeback":
      return "happy";
    case "streak_lost":
      return "shock";
    case "ai_error":
      return sincere ? "shock" : "sad";
    default: // wrong, near, silence, bad_lesson
      return sincere ? "smug" : "sad";
  }
}

/**
 * Devuelve una frase de feedback sin repetir hasta agotar las elegibles del banco.
 * En modo sincero se ignora {nombre}: el chiste se centra en el intento, no en la persona.
 * @param {{ sincere: boolean, event: FeedbackEvent, vars?: FeedbackVars }} options
 * @returns {{ text: string, mood: Mood }}
 */
export function getFeedback({ sincere, event, vars = {} }) {
  const mode = sincere ? "sincero" : "amable";
  const validEvent = EVENTS.includes(event) ? event : null;
  const list = (validEvent && BANK?.[mode]?.[validEvent]) || FALLBACK_BANK[mode][validEvent ?? "correct"];
  const mood = moodFor(Boolean(sincere), validEvent ?? "correct");

  const available = {};
  for (const name of PLACEHOLDERS) {
    if (name === "nombre" && sincere) continue;
    const value = cleanVar(vars?.[name]);
    if (value) available[name] = value;
  }
  const eligible = i => placeholdersOf(list[i]).every(name => name in available);

  // Bolsa por modo+evento: índices pendientes en orden barajado.
  const bagKey = `${mode}:${validEvent ?? "correct"}`;
  const bags = storage.get(BAGS_KEY, {});
  const signature = hashList(list);
  let bag = bags?.[bagKey];
  let left = bag?.v === signature && Array.isArray(bag.left)
    ? bag.left.filter(i => Number.isInteger(i) && i >= 0 && i < list.length)
    : shuffled(list.length);
  const last = bag?.v === signature ? bag.last : undefined;

  let pos = left.findIndex(eligible);
  if (pos < 0) {
    // Sin elegibles pendientes: nueva bolsa completa, evitando repetir la última frase.
    left = shuffled(list.length);
    pos = left.findIndex(i => eligible(i) && i !== last);
    if (pos < 0) pos = left.findIndex(eligible);
  }

  let text;
  let picked = -1;
  if (pos < 0) {
    text = "";
  } else {
    picked = left[pos];
    left = [...left.slice(0, pos), ...left.slice(pos + 1)];
    // Selecciona primero, sustituye después.
    text = list[picked].replace(/\{(\w+)\}/g, (_, name) => available[name] ?? "");
  }
  storage.set(BAGS_KEY, { ...(bags && typeof bags === "object" ? bags : {}), [bagKey]: { v: signature, left, last: picked } });
  if (!text) text = FALLBACK_BANK[mode].correct[0];
  return { text, mood };
}
