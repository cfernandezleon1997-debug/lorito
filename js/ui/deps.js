/**
 * Cargador dinámico de dependencias de Módulo A y Módulo B.
 * Si se abre con ?mock=1, carga js/ui/dev-mocks.js ANTES de intentar importar
 * archivos de Módulo B (evita imports estáticos de módulos aún no integrados).
 * En integración final (con A y B en main), dev-mocks.js y ?mock=1 se eliminan.
 */
import { CONFIG } from "../../config.js";
import * as events from "../core/events.js";
import * as storageMod from "../core/storage.js";
import * as dates from "../core/dates.js";
import * as state from "../core/state.js";
import * as grading from "../core/grading.js";
import * as srs from "../core/srs.js";
import * as games from "../core/games.js";
import * as content from "../core/content.js";
import * as friends from "../core/friends.js";
import * as leaderboard from "../core/leaderboard.js";

/** @type {any} */
export const deps = {
  CONFIG,
  bus: events.bus,
  storage: storageMod.storage,
  dates,
  state,
  grading,
  srs,
  games,
  content,
  friends,
  leaderboard,
  tts: null,
  stt: null,
  chat: null,
  feedback: null,
  usingMocks: false,
};

let initialized = false;

export async function initDeps() {
  if (initialized) return deps;

  const params = new URLSearchParams(globalThis.location?.search ?? "");
  const wantMock = params.get("mock") === "1";

  if (wantMock) {
    const mocks = await import("./dev-mocks.js");
    deps.tts = mocks.mockTts;
    deps.stt = mocks.mockStt;
    deps.feedback = mocks.mockFeedback;
    deps.chat = mocks.createMockChatModule(state);
    deps.usingMocks = true;
    initialized = true;
    return deps;
  }

  try {
    const [tts, stt, chat, feedback] = await Promise.all([
      import("../speech/tts.js"),
      import("../speech/stt.js"),
      import("../ai/chat.js"),
      import("../feedback/feedback.js"),
    ]);
    deps.tts = tts;
    deps.stt = stt;
    deps.chat = chat;
    deps.feedback = feedback;
    deps.usingMocks = false;
    initialized = true;
    return deps;
  } catch (err) {
    throw new Error(
      `No se pudieron cargar los módulos de voz/IA/feedback (Módulo B). Si pruebas antes de integrar B en main, abre la app con ?mock=1. Detalle: ${err?.message ?? err}`
    );
  }
}
