import test from "node:test";
import assert from "node:assert/strict";
import { bus } from "../../js/core/events.js";
import { storage } from "../../js/core/storage.js";
import { isoWeekId, todayLocal } from "../../js/core/dates.js";
import {
  addMinutes, addXp, buyItem, canUseAi, completeLesson, confirmAge18, equipItem, getState,
  registerAiMessage, resetAll, setSettings, setSincereMode, touchStreak, update,
} from "../../js/core/state.js";

test("recompensas iniciales y por mejora; los intentos fallidos no completan lecciones", () => {
  resetAll();
  const vocab = [{ id: "en-v-hello", term: "Hello", translation: "Hola" }];
  const events = [];
  const off = bus.on("lesson:completed", event => events.push(event));
  try {
    const first = completeLesson("en", "en-u1-l1", 54, vocab);
    assert.deepEqual(first, { stars: 1, coinsEarned: 15, xpEarned: 10, firstTime: true, streak: { current: 1, extended: false } });
    assert.equal(completeLesson("en", "en-u1-l1", 90, vocab).coinsEarned, 10);
    assert.equal(completeLesson("en", "en-u1-l1", 70, vocab).coinsEarned, 0);
    assert.equal(completeLesson("en", "en-u1-l2", 49, vocab).stars, 0);
    const state = getState();
    assert.equal(state.coins, 75);
    assert.equal(state.xp.total, 46);
    assert.equal(state.progress.en["en-u1-l1"].bestScore, 90);
    assert.equal(state.progress.en["en-u1-l1"].stars, 3);
    assert.equal(state.progress.en["en-u1-l2"], undefined);
    assert.equal(Object.keys(state.flashcards).length, 1);
    assert.deepEqual(events.at(-1), { lang: "en", lessonId: "en-u1-l2", scorePct: 49, stars: 0 });
  } finally {
    off();
  }
});

test("racha en el mismo día, al día siguiente y tras huecos con y sin freeze", () => {
  resetAll();
  touchStreak("2026-11-01");
  assert.deepEqual(touchStreak("2026-11-01"), { current: 1, extended: false });
  assert.deepEqual(touchStreak("2026-11-02"), { current: 2, extended: true });
  assert.equal(touchStreak("2026-11-04").current, 1);
  update(({ streak }) => { streak.freezes = 1; });
  assert.deepEqual(touchStreak("2026-11-06"), { current: 2, extended: true });
  assert.equal(getState().streak.freezes, 0);
  assert.equal(touchStreak("2026-11-09").current, 1);
  assert.equal(getState().streak.best, 2);
});

test("cada siete días aumenta los freezes con tope de dos", () => {
  resetAll();
  for (let day = 1; day <= 21; day++) touchStreak(`2026-11-${String(day).padStart(2, "0")}`);
  assert.equal(getState().streak.current, 21);
  assert.equal(getState().streak.freezes, 2);
});

test("el modo sincero exige mayoría de edad", () => {
  resetAll();
  assert.deepEqual(setSincereMode(true), { ok: false, reason: "age_required" });
  setSettings({ sincereMode: true });
  assert.equal(getState().settings.sincereMode, false);
  confirmAge18();
  assert.deepEqual(setSincereMode(true), { ok: true });
  assert.equal(getState().profile.ageConfirmedAt, todayLocal());
});

test("migra un estado antiguo sin perder campos ni entradas dinámicas", async () => {
  resetAll();
  storage.set("state", { coins: 12, profile: { name: "Luz", friendCode: "ABC234" },
    settings: { voiceURI: { pt: "voz" } }, progress: { en: { "en-u1-l1": { stars: 2 } } } });
  const migrated = (await import("../../js/core/state.js?migration")).getState();
  assert.equal(migrated.coins, 12);
  assert.equal(migrated.profile.name, "Luz");
  assert.equal(migrated.profile.friendCode, "ABC234");
  assert.equal(migrated.profile.ageConfirmed18, false);
  assert.deepEqual(migrated.settings.voiceURI, { en: null, pt: "voz" });
  assert.deepEqual(migrated.progress, { en: { "en-u1-l1": { stars: 2 } }, pt: {} });
  assert.equal(migrated.inventory.equipped.body, null);
});

test("reinicia contadores al cambiar de semana o día", () => {
  resetAll();
  update(draft => {
    draft.xp = { total: 28, weekly: 28, weekId: "2020-W01" };
    draft.dailyGoal = { date: "2020-01-01", minutes: 99 };
    draft.aiUsage = { date: "2020-01-01", count: 200 };
  });
  addXp(4);
  addMinutes(2);
  assert.deepEqual(getState().xp, { total: 32, weekly: 4, weekId: isoWeekId(todayLocal()) });
  assert.deepEqual(getState().dailyGoal, { date: todayLocal(), minutes: 2 });
  for (let i = 0; i < 20; i++) {
    assert.equal(canUseAi(), true);
    registerAiMessage();
  }
  assert.equal(canUseAi(), false);
});

test("compra y equipa únicamente objetos propios en la ranura correcta", () => {
  resetAll();
  assert.deepEqual(buyItem("hat-crown"), { ok: false, reason: "coins" });
  assert.deepEqual(buyItem("invalid"), { ok: false, reason: "unknown" });
  assert.deepEqual(buyItem("neck-bowtie"), { ok: true });
  assert.deepEqual(buyItem("neck-bowtie"), { ok: false, reason: "owned" });
  equipItem("neck-bowtie", "head");
  equipItem("neck-bowtie", "neck");
  assert.equal(getState().inventory.equipped.head, null);
  assert.equal(getState().inventory.equipped.neck, "neck-bowtie");
  assert.equal(getState().coins, 20);
});
