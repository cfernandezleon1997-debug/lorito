/**
 * Punto único de acceso a las dependencias reales de Módulo A, Módulo B y CONFIG.
 * Todos los imports son ES2022 nativos relativos con extensión ".js".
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
import * as tts from "../speech/tts.js";
import * as stt from "../speech/stt.js";
import * as chat from "../ai/chat.js";
import * as feedback from "../feedback/feedback.js";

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
  tts,
  stt,
  chat,
  feedback,
};

export async function initDeps() {
  return deps;
}
