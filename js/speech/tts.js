/**
 * Síntesis de voz con la Web Speech API (speechSynthesis).
 *
 * Limitaciones conocidas:
 * - iOS/Safari entrega las voces tarde: initTTS espera "voiceschanged" hasta 1,5 s.
 * - Chrome corta utterances largas (~15 s) y a veces no emite "end": se parte el texto por
 *   oraciones y cada fragmento tiene un tiempo límite de seguridad proporcional a su largo.
 * - Las voces "Google ..." de Chrome son remotas (localService=false) y necesitan internet.
 * @module speech/tts
 */
import { getState } from "../core/state.js";

/** Etiquetas BCP-47 preferidas por idioma, en orden de preferencia. */
export const LANG_TAGS = Object.freeze({
  en: Object.freeze(["en-US"]),
  pt: Object.freeze(["pt-BR"]),
  es: Object.freeze(["es-419", "es-MX", "es-US", "es-ES", "es"]),
});

/** Largo máximo de cada fragmento enviado al sintetizador. */
export const MAX_CHUNK_CHARS = 180;
const VOICES_TIMEOUT_MS = 1500;
const QUALITY_RE = /(natural|neural|premium|enhanced|mejorad|wavenet|siri|google)/i;

const synth = () => globalThis.speechSynthesis;

/** @returns {boolean} */
export function isTTSSupported() {
  return Boolean(synth()) && typeof globalThis.SpeechSynthesisUtterance === "function";
}

let initPromise = null;

/**
 * Espera a que el navegador cargue las voces ("voiceschanged" o 1,5 s como máximo).
 * Nunca rechaza. Si no llegaron voces, una llamada posterior vuelve a esperar.
 * @returns {Promise<void>}
 */
export function initTTS() {
  if (!isTTSSupported()) return Promise.resolve();
  if (synth().getVoices().length) return Promise.resolve();
  initPromise ??= new Promise(resolve => {
    const s = synth();
    let timer;
    const done = () => {
      clearTimeout(timer);
      s.removeEventListener?.("voiceschanged", done);
      initPromise = null;
      resolve();
    };
    timer = setTimeout(done, VOICES_TIMEOUT_MS);
    s.addEventListener?.("voiceschanged", done);
  });
  return initPromise;
}

const normTag = tag => String(tag ?? "").replace(/_/g, "-").toLowerCase();

/**
 * Voces del idioma, ordenadas: primero la región preferida (p. ej. pt-BR antes que pt-PT),
 * luego las locales y las de mejor calidad.
 * @param {"en"|"pt"|"es"} lang
 * @returns {SpeechSynthesisVoice[]}
 */
export function listVoices(lang) {
  if (!isTTSSupported() || !LANG_TAGS[lang]) return [];
  const prefs = LANG_TAGS[lang].map(normTag);
  const regionRank = v => {
    const i = prefs.indexOf(normTag(v.lang));
    return i < 0 ? prefs.length : i;
  };
  return synth()
    .getVoices()
    .filter(v => {
      const tag = normTag(v.lang);
      return tag === lang || tag.startsWith(`${lang}-`);
    })
    .sort((a, b) =>
      regionRank(a) - regionRank(b) ||
      Number(b.localService) - Number(a.localService) ||
      Number(QUALITY_RE.test(b.name)) - Number(QUALITY_RE.test(a.name)) ||
      Number(b.default) - Number(a.default) ||
      a.name.localeCompare(b.name));
}

/**
 * Divide el texto en fragmentos por oraciones; las oraciones largas se parten por comas y espacios.
 * @param {string} text
 * @param {number} [max]
 * @returns {string[]}
 */
export function splitText(text, max = MAX_CHUNK_CHARS) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…¿¡]+[.!?…]*|[¿¡][^.!?…]*[.!?…]*/g) ?? [clean];
  const chunks = [];
  for (const raw of sentences.map(s => s.trim()).filter(Boolean)) {
    let rest = raw;
    while (rest.length > max) {
      const window = rest.slice(0, max);
      const cut = Math.max(window.lastIndexOf(", "), window.lastIndexOf("; "));
      const at = cut > max / 3 ? cut + 1 : window.lastIndexOf(" ") > 0 ? window.lastIndexOf(" ") : max;
      chunks.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) chunks.push(rest);
  }
  return chunks;
}

/** Tiempo límite de seguridad de un fragmento: ~12 caracteres/s a velocidad 1, con holgura. */
export function chunkTimeoutMs(chunk, rate = 1) {
  const r = Math.min(Math.max(rate || 1, 0.1), 10);
  return 3000 + Math.ceil((chunk.length * 160) / r);
}

/** Trabajos activos: cada uno se liquida en stop() aunque tenga fragmentos sin reproducir. */
const jobs = new Set();
/** Referencias vivas a las utterances (evita que Chrome las recolecte y pierda "end"). */
const live = new Set();

function settingsSafe() {
  try {
    return getState().settings ?? {};
  } catch {
    return {};
  }
}

/**
 * Lee un texto en voz alta. Resuelve al terminar, ante error, al llamar stop() o si salta el
 * tiempo límite: nunca queda colgada. Si ya había algo sonando, lo corta primero.
 * @param {string} text
 * @param {{ lang: "en"|"pt"|"es", rate?: number, voiceURI?: string|null }} options
 *   Sin rate/voiceURI usa settings.ttsRate y settings.voiceURI[lang] (solo en/pt).
 * @returns {Promise<void>}
 */
export function speak(text, { lang, rate, voiceURI } = {}) {
  if (!isTTSSupported()) return Promise.resolve();
  const chunks = splitText(text);
  if (!chunks.length) return Promise.resolve();
  stop();

  const settings = settingsSafe();
  const finalRate = Math.min(Math.max(Number(rate ?? settings.ttsRate ?? 0.9) || 0.9, 0.5), 2);
  const wantedURI = voiceURI ?? (lang === "en" || lang === "pt" ? settings.voiceURI?.[lang] : null) ?? null;
  const voices = listVoices(lang);
  const voice = (wantedURI && synth().getVoices().find(v => v.voiceURI === wantedURI)) || voices[0] || null;
  const tag = voice?.lang ?? LANG_TAGS[lang]?.[0] ?? "en-US";

  return new Promise(resolve => {
    const job = { done: false, timer: null, current: null, finish: null };
    job.finish = () => {
      if (job.done) return;
      job.done = true;
      clearTimeout(job.timer);
      if (job.current) live.delete(job.current);
      jobs.delete(job);
      resolve();
    };
    jobs.add(job);

    const playChunk = index => {
      if (job.done) return;
      if (index >= chunks.length) return job.finish();
      const u = new globalThis.SpeechSynthesisUtterance(chunks[index]);
      u.lang = tag;
      u.rate = finalRate;
      if (voice) u.voice = voice;
      let ended = false;
      const next = () => {
        if (ended || job.done) return;
        ended = true;
        clearTimeout(job.timer);
        live.delete(u);
        playChunk(index + 1);
      };
      u.onend = next;
      u.onerror = () => {
        // "interrupted"/"canceled" llegan tras stop(): el trabajo ya está liquidado.
        if (!ended && !job.done) {
          ended = true;
          job.finish();
        }
      };
      job.current = u;
      live.add(u);
      job.timer = setTimeout(() => {
        if (ended || job.done) return;
        ended = true;
        try { synth().cancel(); } catch { /* sin efecto */ }
        job.finish();
      }, chunkTimeoutMs(chunks[index], finalRate));
      try {
        if (synth().paused) synth().resume();
        synth().speak(u);
      } catch {
        ended = true;
        job.finish();
      }
    };
    playChunk(0);
  });
}

/** Cancela la cola y liquida todas las promesas pendientes de speak(). */
export function stop() {
  for (const job of [...jobs]) job.finish();
  if (isTTSSupported()) {
    try { synth().cancel(); } catch { /* sin efecto */ }
  }
  live.clear();
}
