import { isoWeekId, todayLocal } from "./dates.js";
import { getState } from "./state.js";
import { isValidCode } from "./friends.js";

const config = import("../../config.js").then(module => module.CONFIG?.firebase).catch(() => null);

function snapshot() {
  const state = getState();
  const weekId = isoWeekId(todayLocal());
  const { profile, xp, friends, inventory } = state;
  const me = { code: profile.friendCode, name: profile.name, weekly: xp.weekId === weekId ? xp.weekly : 0, me: true };
  const rows = friends.filter(friend => friend.code !== me.code && isValidCode(friend.code))
    .map(({ code, name, weekly, weekId: friendWeek }) => ({ code, name, weekly: friendWeek === weekId ? weekly : 0, me: false }));
  return { weekId, me, rows, equipped: inventory.equipped };
}

/** Combina puntuaciones locales y, si están disponibles, puntuaciones en línea. */
export async function getLeaderboard() {
  const { weekId, me, rows } = snapshot();
  let online = false;
  const settings = await config;
  if (settings) {
    try {
      const { readScores } = await import("./leaderboard-firebase.js");
      const scores = await readScores(settings, weekId, rows.map(row => row.code));
      for (const row of rows) {
        const score = scores.get(row.code);
        if (score) {
          row.name = score.name;
          row.weekly = score.weekly;
        }
      }
      online = true;
    } catch {
      // La tabla local sigue disponible.
    }
  }
  return { online, rows: [me, ...rows].sort((a, b) => b.weekly - a.weekly) };
}

/** Publica la puntuación local si Firebase está configurado y accesible. */
export async function publishMyScore() {
  const settings = await config;
  if (!settings) return;
  const { weekId, me, equipped } = snapshot();
  try {
    const { writeScore } = await import("./leaderboard-firebase.js");
    await writeScore(settings, weekId, me, equipped);
  } catch {
    // La puntuación local queda disponible para un intento posterior.
  }
}
