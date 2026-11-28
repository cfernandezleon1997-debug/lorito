/**
 * Dobles de desarrollo del Módulo B (tts, stt, chat, feedback) según CONTRACTS.md.
 * SOLO activo cuando se abre la app con ?mock=1 mientras B no esté en main.
 * Se eliminará al integrar Módulo B real.
 */
import { CONFIG } from "../../config.js";

/**
 * Permite controlar el comportamiento de los mocks en pruebas manuales/automatizadas:
 * window.__loritoMock = { sttSupported: true, nextStt: "Hello, Maya!", nextSttError: null, nextChatError: null }
 */
function getMockConfig() {
  globalThis.__loritoMock ??= {
    sttSupported: true,
    ttsSupported: true,
    nextStt: null,
    nextSttError: null,
    nextChatError: null,
  };
  return globalThis.__loritoMock;
}

const MOCK_VOICES = [
  { voiceURI: "mock-en-us", name: "Samantha (Mock EN)", lang: "en-US", localService: true },
  { voiceURI: "mock-pt-br", name: "Luciana (Mock PT)", lang: "pt-BR", localService: true },
  { voiceURI: "mock-es-pe", name: "Camila (Mock ES)", lang: "es-419", localService: true },
];

export const mockTts = {
  isTTSSupported() {
    return getMockConfig().ttsSupported !== false;
  },
  async initTTS() {},
  listVoices(lang) {
    const prefix = lang === "pt" ? "pt" : lang === "es" ? "es" : "en";
    return MOCK_VOICES.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  },
  async speak(text, { lang = "en", rate = 0.9 } = {}) {
    if (!this.isTTSSupported()) return;
    await new Promise((r) => setTimeout(r, Math.min(350, Math.max(80, Math.round((text?.length || 10) * 6 / (rate || 1))))));
  },
  stop() {},
};

let activeTimer = null;
let activeReject = null;

export const mockStt = {
  isSTTSupported() {
    return getMockConfig().sttSupported !== false;
  },
  listen({ lang = "en", maxMs = 8000, onInterim } = {}) {
    const cfg = getMockConfig();
    if (!this.isSTTSupported()) {
      return Promise.reject({ code: "unsupported", message: "Tu navegador no reconoce voz." });
    }
    this.abort();
    return new Promise((resolve, reject) => {
      activeReject = reject;
      if (cfg.nextSttError) {
        const code = cfg.nextSttError;
        cfg.nextSttError = null;
        activeTimer = setTimeout(() => {
          activeReject = null;
          reject({ code, message: `Error simulado: ${code}` });
        }, 250);
        return;
      }

      const defaultPhrase = lang === "pt" ? "Oi, tudo bem?" : "Hello, Maya!";
      const phrase = cfg.nextStt ?? defaultPhrase;
      cfg.nextStt = null;

      if (typeof onInterim === "function") {
        setTimeout(() => {
          if (activeReject) onInterim(phrase.split(" ").slice(0, 1).join(" ") + "…");
        }, 180);
      }

      activeTimer = setTimeout(() => {
        activeReject = null;
        resolve({
          transcript: phrase,
          alternatives: [phrase],
          confidence: 0.92,
        });
      }, Math.min(600, maxMs));
    });
  },
  abort() {
    if (activeTimer) clearTimeout(activeTimer);
    activeTimer = null;
    if (activeReject) {
      const rej = activeReject;
      activeReject = null;
      rej({ code: "aborted", message: "Escucha detenida." });
    }
  },
};

const BANK = {
  amable: {
    correct: [
      "¡Excelente pronunciación! Lo dijiste clarísimo.",
      "¡Muy bien, {nombre}! Sigue así.",
      "¡Perfecto! Cada vez te sale más natural.",
    ],
    near: [
      "¡Casi perfecto! Revisa un poquito «{palabra}».",
      "Muy bien, te faltó casi nada para clavarla.",
    ],
    wrong: [
      "Buen intento. Escucha «{palabra}» despacio y repite.",
      "No pasa nada, así se aprende. ¡Vamos una vez más!",
    ],
    silence: [
      "No te escuché bien. Acércate al micrófono e intenta otra vez.",
      "Se quedó calladito. Toca el micrófono y habla fuerte y claro.",
    ],
    perfect_lesson: [
      "¡Lección brillante, {nombre}! Pico está orgulloso de ti.",
      "¡Tres estrellas merecidas! Dominaste esta lección.",
    ],
    bad_lesson: [
      "Tranquilo, {nombre}, repetir es parte del proceso. ¡Tú puedes!",
      "Esta costó un poco, pero en la siguiente la rompes.",
    ],
    streak_lost: ["Se reinició la racha, pero hoy empezamos una nueva con fuerza."],
    comeback: ["¡Qué alegría verte de vuelta, {nombre}!"],
    ai_error: ["Pico tuvo un pequeño hipo de conexión. Intenta de nuevo en un momento."],
  },
  sincero: {
    correct: [
      "Milagro en la selva, te salió bien. No te acostumbres.",
      "Mira nomás, sí podías hablar decente. Sigue antes de que se te olvide.",
    ],
    near: [
      "Casi, causa, pero «{palabra}» sonó medio chueca. Afina eso.",
      "Pasaste raspando como en examen de lunes. Métele ganas.",
    ],
    wrong: [
      "Asu mare, «{palabra}» te salió más torcida que combi en hora punta. Repite, pe.",
      "Te equivocaste con tanta seguridad que casi te creo. Otra vez, causa.",
      "Eso no fue práctica, fue un audio de WhatsApp a 2x. Despacio, pe.",
    ],
    silence: [
      "¿Hablaste o solo pensaste la respuesta? Acércate al micro, causa.",
      "Ni el grillo de la selva te escuchó. ¡Habla fuerte, pe!",
    ],
    perfect_lesson: [
      "Asu, te luciste. Hoy no te roasteo… por ahora.",
      "Tres estrellas limpias. Parece que sí estabas prestando atención, carajo.",
    ],
    bad_lesson: [
      "Qué roche esa puntuación, causa. Repite la lección que tú das para más.",
      "Ni con suerte llegaste a 50. Dale otra vuelta sin miedo, pe.",
    ],
    streak_lost: ["Dejaste morir la racha como planta sin agua. ¡A recuperarla hoy!"],
    comeback: ["Apareciste por fin. Ya pensaba que te habías mudado de planeta."],
    ai_error: ["Se cayó la señal como Wi-Fi en sótano. Prueba de nuevo en un toque."],
  },
};

const bagCursor = new Map();

export const mockFeedback = {
  getFeedback({ sincere = false, event = "correct", vars = {} } = {}) {
    const mode = sincere ? "sincero" : "amable";
    const pool = BANK[mode][event] ?? BANK[mode].correct;
    const key = `${mode}:${event}`;
    const idx = (bagCursor.get(key) ?? 0) % pool.length;
    bagCursor.set(key, idx + 1);

    let chosen = pool[idx];
    const hasPalabra = Boolean(vars?.palabra);
    const hasNombre = Boolean(vars?.nombre);
    if ((chosen.includes("{palabra}") && !hasPalabra) || (chosen.includes("{nombre}") && !hasNombre)) {
      chosen = pool.find((p) => !p.includes("{palabra}") && !p.includes("{nombre}")) ?? chosen;
    }
    const text = chosen
      .replaceAll("{palabra}", vars?.palabra ?? "")
      .replaceAll("{nombre}", vars?.nombre ?? "");

    let mood = "happy";
    if (event === "streak_lost") mood = "shock";
    else if (event === "wrong" || event === "silence" || event === "bad_lesson" || event === "ai_error") {
      mood = sincere ? "smug" : "sad";
    } else if (event === "near") {
      mood = sincere ? "smug" : "happy";
    }
    return { text, mood };
  },
};

export function createMockChatModule(stateApi) {
  return {
    createChatSession({ lang = "en", level = "A1", persona = "amable", topic = "libre" } = {}) {
      let history = [];
      let generation = 0;

      return {
        get history() {
          return history.map((m) => ({ ...m }));
        },
        reset() {
          generation++;
          history = [];
        },
        async send(userText) {
          const text = String(userText ?? "").trim();
          const st = stateApi.getState();
          const cfg = getMockConfig();
          const myGen = generation;

          if (cfg.nextChatError) {
            const code = cfg.nextChatError;
            cfg.nextChatError = null;
            throw { code, message_es: `Error simulado de chat (${code}).` };
          }
          if (st.settings.aiMode === "off") {
            throw { code: "disabled", message_es: "La charla con IA está desactivada en Ajustes." };
          }
          if (st.settings.aiMode === "ownKey" && !st.settings.ownApiKey?.trim()) {
            throw { code: "bad_key", message_es: "Ingresa tu clave de Gemini en Ajustes para usar este modo." };
          }
          if (text.length > CONFIG.maxUserChars) {
            throw { code: "too_long", message_es: `El mensaje supera el límite de ${CONFIG.maxUserChars} caracteres.` };
          }
          if (!stateApi.canUseAi()) {
            throw { code: "quota_user", message_es: "Alcanzaste tu límite diario de mensajes con Pico. Vuelve mañana." };
          }

          await new Promise((r) => setTimeout(r, 320));

          const latestState = stateApi.getState();
          const allowSincere = persona === "sincero" && latestState.settings.sincereMode && latestState.profile.ageConfirmed18;
          const isPt = lang === "pt";
          const hasMistake = /\b(i is|i are|eu é|no have|he go)\b/i.test(text);

          const reply = isPt
            ? `Legal! Sobre "${topic}", você disse "${text}". O que você gostaria de praticar agora?`
            : `Nice! About "${topic}", you said "${text}". What would you like to practice next?`;
          const reply_es = `¡Genial! Sobre "${topic}", dijiste "${text}". ¿Qué te gustaría practicar ahora?`;

          const corrections = hasMistake
            ? [{ wrong: text, right: isPt ? "Eu estou bem." : "I am fine.", explanation_es: "Ajusta la conjugación del verbo principal." }]
            : [];

          const roast_es = allowSincere
            ? (hasMistake
                ? "Asu mare, esa gramática vino en mototaxi sin frenos. Corrige eso, causa."
                : "Bueno, esta vez no me diste material para roastearte. Qué aburrido, pe.")
            : null;

          if (myGen !== generation) {
            return { reply, reply_es, corrections, roast_es: null, mood: "happy" };
          }

          history = [...history, { role: "user", text }, { role: "model", text: reply }].slice(-12);
          stateApi.registerAiMessage();

          return {
            reply,
            reply_es,
            corrections,
            roast_es,
            mood: roast_es ? "smug" : "happy",
          };
        },
      };
    },
  };
}
