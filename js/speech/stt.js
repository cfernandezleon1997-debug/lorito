/**
 * Reconocimiento de voz con SpeechRecognition / webkitSpeechRecognition.
 *
 * Requisitos y limitaciones:
 * - listen() debe llamarse desde un gesto del usuario (toque o clic) y en un contexto seguro
 *   (HTTPS o http://localhost); si no, el navegador responde "not-allowed".
 * - Chrome (escritorio y Android) envía el audio a servidores de Google: necesita internet
 *   y falla con "network" sin conexión.
 * - Safari (iOS/macOS) usa webkitSpeechRecognition; a veces termina sin marcar el resultado
 *   como final, por eso el último resultado parcial se acepta al terminar.
 * - Firefox no lo soporta: isSTTSupported() devuelve false y la UI pasa a teclado.
 * @module speech/stt
 */

/** @typedef {"unsupported"|"not-allowed"|"no-speech"|"network"|"aborted"|"timeout"} STTErrorCode */
/** @typedef {{ code: STTErrorCode, message: string }} STTError */
/** @typedef {{ transcript: string, alternatives: string[], confidence: number }} STTResult */

export const STT_LANG_TAGS = Object.freeze({ en: "en-US", pt: "pt-BR" });
export const DEFAULT_MAX_MS = 8000;

const MESSAGES = Object.freeze({
  unsupported: "Tu navegador no reconoce voz. Puedes responder con el teclado.",
  "not-allowed": "No tengo permiso para usar el micrófono. Actívalo en los ajustes del navegador.",
  "no-speech": "No escuché nada. Intenta hablar más cerca del micrófono.",
  network: "El reconocimiento de voz necesita internet. Revisa tu conexión.",
  aborted: "Se detuvo la escucha.",
  timeout: "Se acabó el tiempo para responder.",
});

const ERROR_MAP = Object.freeze({
  "not-allowed": "not-allowed",
  "service-not-allowed": "not-allowed",
  "audio-capture": "not-allowed",
  "no-speech": "no-speech",
  network: "network",
  aborted: "aborted",
  "language-not-supported": "unsupported",
});

const getCtor = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition || null;

/** @returns {boolean} */
export function isSTTSupported() {
  return typeof getCtor() === "function";
}

/**
 * @param {STTErrorCode} code
 * @returns {STTError}
 */
function sttError(code) {
  return { code, message: MESSAGES[code] };
}

/** Sesión activa: { recognition, timer, settle(kind, value) }. Solo hay una a la vez. */
let active = null;

/**
 * Escucha una frase. Si había otra escucha activa, se aborta (su promesa rechaza "aborted").
 * @param {{ lang: "en"|"pt", maxMs?: number, onInterim?: (text: string) => void }} options
 * @returns {Promise<STTResult>} Rechaza con {code, message} (ver STTErrorCode).
 */
export function listen({ lang, maxMs = DEFAULT_MAX_MS, onInterim } = {}) {
  const Ctor = getCtor();
  if (!Ctor) return Promise.reject(sttError("unsupported"));
  abort();

  return new Promise((resolve, reject) => {
    let recognition;
    try {
      recognition = new Ctor();
    } catch {
      reject(sttError("unsupported"));
      return;
    }
    let interim = "";
    const session = { recognition, timer: null, settled: false };

    const detach = () => {
      recognition.onresult = recognition.onerror = recognition.onend = recognition.onnomatch = null;
    };
    session.settle = (ok, value, stopMode) => {
      if (session.settled) return;
      session.settled = true;
      clearTimeout(session.timer);
      detach();
      if (active === session) active = null;
      try {
        if (stopMode === "abort") recognition.abort();
        else if (stopMode === "stop") recognition.stop();
      } catch { /* ya terminada */ }
      ok ? resolve(value) : reject(value);
    };

    recognition.lang = STT_LANG_TAGS[lang] ?? STT_LANG_TAGS.en;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;
    recognition.continuous = false;

    recognition.onresult = event => {
      if (session.settled) return;
      const results = event.results ?? [];
      let partial = "";
      for (let i = event.resultIndex ?? 0; i < results.length; i++) {
        const result = results[i];
        if (result.isFinal) {
          const alternatives = [];
          for (let j = 0; j < result.length; j++) {
            const t = String(result[j]?.transcript ?? "").trim();
            if (t && !alternatives.includes(t)) alternatives.push(t);
          }
          if (!alternatives.length) continue;
          const confidence = Number(result[0]?.confidence);
          session.settle(true, {
            transcript: alternatives[0],
            alternatives,
            confidence: Number.isFinite(confidence) ? confidence : 0,
          }, "stop");
          return;
        }
        partial += result[0]?.transcript ?? "";
      }
      interim = partial.trim() || interim;
      if (interim && typeof onInterim === "function") {
        try { onInterim(interim); } catch { /* el callback de la UI no rompe la escucha */ }
      }
    };
    recognition.onerror = event => {
      session.settle(false, sttError(ERROR_MAP[event?.error] ?? "network"), "abort");
    };
    recognition.onnomatch = () => {
      session.settle(false, sttError("no-speech"), "abort");
    };
    recognition.onend = () => {
      if (interim) session.settle(true, { transcript: interim, alternatives: [interim], confidence: 0 });
      else session.settle(false, sttError("no-speech"));
    };

    const limit = Number.isFinite(maxMs) && maxMs > 0 ? maxMs : DEFAULT_MAX_MS;
    session.timer = setTimeout(() => session.settle(false, sttError("timeout"), "abort"), limit);
    active = session;
    try {
      recognition.start();
    } catch (error) {
      const code = error?.name === "NotAllowedError" ? "not-allowed" : "aborted";
      session.settle(false, sttError(code), "abort");
    }
  });
}

/** Detiene la escucha activa: su promesa rechaza con "aborted" y se libera el micrófono. */
export function abort() {
  active?.settle(false, sttError("aborted"), "abort");
}
