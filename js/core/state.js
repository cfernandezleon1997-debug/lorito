import { bus } from "./events.js";
import { storage } from "./storage.js";
import { diffDays, isoWeekId, todayLocal } from "./dates.js";
import { generateFriendCode } from "./friend-code.js";
import { addCards } from "./srs.js";
import { getShop, getShopItem } from "./content-files.js";

const configPromise = import("../../config.js").then(module => module.CONFIG).catch(() => null);
const [config] = await Promise.all([configPromise, getShop().catch(() => [])]);

function defaults() {
  const today = todayLocal();
  return {
    version: 1,
    onboardingDone: false,
    profile: { name: "", friendCode: generateFriendCode(), createdAt: today, ageConfirmed18: false, ageConfirmedAt: null },
    settings: {
      targetLang: "en", level: "A1", goal: "conversar", dailyMinutes: 5, sincereMode: false, ttsRate: 0.9,
      voiceURI: { en: null, pt: null }, aiMode: "proxy", ownApiKey: "", soundOn: true,
    },
    progress: { en: {}, pt: {} },
    xp: { total: 0, weekId: isoWeekId(today), weekly: 0 },
    coins: 50,
    streak: { current: 0, best: 0, lastActiveDate: null, freezes: 0 },
    inventory: { owned: [], equipped: { head: null, eyes: null, neck: null, body: null } },
    friends: [],
    flashcards: {},
    aiUsage: { date: null, count: 0 },
    dailyGoal: { date: null, minutes: 0 },
  };
}

function merge(base, saved) {
  if (saved === undefined) return base;
  if (base === null || typeof base !== "object" || Array.isArray(base)) return saved;
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return base;
  return {
    ...saved,
    ...Object.fromEntries(Object.entries(base).map(([key, value]) => [key, merge(value, saved[key])])),
  };
}

let state = merge(defaults(), storage.get("state"));
storage.set("state", state);

/** Devuelve una copia profunda de UserState. */
export function getState() {
  return structuredClone(state);
}

function commit(mutator, key) {
  const draft = getState();
  mutator(draft);
  const delta = draft.coins - state.coins;
  state = draft;
  storage.set("state", state);
  bus.emit("state:changed", { key });
  if (delta) bus.emit("coins:changed", { coins: draft.coins, delta });
}

/** Aplica un cambio síncrono, lo persiste y emite state:changed. */
export function update(mutator) {
  commit(mutator, "all");
}

/** Borra los datos de Lorito y restablece un perfil nuevo. */
export function resetAll() {
  storage.clearAll();
  commit(draft => {
    for (const key of Object.keys(draft)) delete draft[key];
    Object.assign(draft, defaults());
  }, "all");
}

/** Actualiza los ajustes, incluidos los campos parciales de voiceURI. */
export function setSettings(partial) {
  commit(draft => {
    const settings = merge(draft.settings, partial);
    if (!draft.profile.ageConfirmed18) settings.sincereMode = false;
    draft.settings = settings;
  }, "settings");
  bus.emit("settings:changed", { settings: getState().settings });
}

/** Registra la confirmación de mayoría de edad. */
export function confirmAge18() {
  commit(({ profile }) => {
    profile.ageConfirmed18 = true;
    profile.ageConfirmedAt = todayLocal();
  }, "profile");
}

/** Activa o desactiva el modo sincero según la confirmación de edad. */
export function setSincereMode(on) {
  if (on && !state.profile.ageConfirmed18) return { ok: false, reason: "age_required" };
  setSettings({ sincereMode: on });
  return { ok: true };
}

/** Registra el resultado y concede XP, monedas, tarjetas y actividad de racha. */
export function completeLesson(lang, lessonId, scorePct, vocab = []) {
  const stars = scorePct >= 90 ? 3 : scorePct >= 70 ? 2 : scorePct >= 50 ? 1 : 0;
  const previous = state.progress[lang][lessonId];
  const firstTime = stars > 0 && !previous;
  const coinsEarned = Math.max(0, stars - (previous?.stars ?? 0)) * 5 + (firstTime ? 10 : 0);
  const xpEarned = Math.round(scorePct / 10) + 5;
  if (stars) {
    commit(draft => {
      draft.progress[lang][lessonId] = {
        stars: Math.max(stars, previous?.stars ?? 0),
        bestScore: Math.max(scorePct, previous?.bestScore ?? 0),
        completedAt: previous?.completedAt ?? todayLocal(),
      };
      draft.coins += coinsEarned;
    }, "progress");
  }
  addXp(xpEarned);
  addCards(lang, vocab);
  const streak = touchStreak();
  bus.emit("lesson:completed", { lang, lessonId, scorePct, stars });
  return { stars, coinsEarned, xpEarned, firstTime, streak };
}

/** Añade minutos al objetivo del día local. */
export function addMinutes(min) {
  if (!Number.isFinite(min) || min <= 0) return;
  const date = todayLocal();
  commit(draft => {
    const previous = draft.dailyGoal.date === date ? draft.dailyGoal.minutes : 0;
    draft.dailyGoal = { date, minutes: previous + min };
  }, "dailyGoal");
}

/** Añade monedas al saldo. */
export function addCoins(n, reason) {
  if (!Number.isInteger(n) || n <= 0) return;
  commit(draft => { draft.coins += n; }, "coins");
}

/** Descuenta monedas si hay saldo suficiente. */
export function spendCoins(n) {
  if (!Number.isInteger(n) || n < 0 || n > state.coins) return false;
  if (n > 0) commit(draft => { draft.coins -= n; }, "coins");
  return true;
}

/** Actualiza la racha para la fecha local dada. */
export function touchStreak(today = todayLocal()) {
  const previous = state.streak;
  if (today === previous.lastActiveDate) return { current: previous.current, extended: false };
  const gap = previous.lastActiveDate ? diffDays(today, previous.lastActiveDate) : Infinity;
  const usesFreeze = gap === 2 && previous.freezes > 0;
  const current = gap === 1 || usesFreeze ? previous.current + 1 : 1;
  const extended = current > 1;
  commit(({ streak }) => {
    streak.current = current;
    streak.best = Math.max(streak.best, current);
    streak.lastActiveDate = today;
    streak.freezes = Math.min(2, streak.freezes - Number(usesFreeze) + Number(current % 7 === 0));
  }, "streak");
  const result = { current, extended };
  bus.emit("streak:changed", result);
  return result;
}

/** Compra un artículo del catálogo en una sola actualización. */
export function buyItem(itemId) {
  const item = getShopItem(itemId);
  if (!item) return { ok: false, reason: "unknown" };
  if (state.inventory.owned.includes(itemId)) return { ok: false, reason: "owned" };
  if (state.coins < item.price) return { ok: false, reason: "coins" };
  commit(draft => {
    draft.coins -= item.price;
    draft.inventory.owned.push(itemId);
  }, "inventory");
  return { ok: true };
}

/** Equipa un artículo propio en su ranura o retira el artículo actual. */
export function equipItem(itemId, slot) {
  if (!Object.hasOwn(state.inventory.equipped, slot)) return;
  if (itemId !== null && (!state.inventory.owned.includes(itemId) || getShopItem(itemId)?.slot !== slot)) return;
  commit(({ inventory }) => { inventory.equipped[slot] = itemId; }, "inventory");
}

/** Indica si queda cuota de IA durante el día local. */
export function canUseAi() {
  const count = state.aiUsage.date === todayLocal() ? state.aiUsage.count : 0;
  return count < (config?.dailyAiLimit ?? 20);
}

/** Registra un mensaje de IA en el contador local. */
export function registerAiMessage() {
  const date = todayLocal();
  commit(draft => {
    const previous = draft.aiUsage.date === date ? draft.aiUsage.count : 0;
    draft.aiUsage = { date, count: previous + 1 };
  }, "aiUsage");
}

/** Suma XP total y semanal, abriendo la semana ISO cuando corresponda. */
export function addXp(n) {
  const weekId = isoWeekId(todayLocal());
  commit(({ xp }) => {
    xp.total += n;
    xp.weekly = xp.weekId === weekId ? xp.weekly + n : n;
    xp.weekId = weekId;
  }, "xp");
}
