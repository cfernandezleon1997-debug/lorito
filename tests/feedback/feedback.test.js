import test from "node:test";
import assert from "node:assert/strict";
import { storage } from "../../js/core/storage.js";
import { BAGS_KEY, BANK, EVENTS, getFeedback, moodFor } from "../../js/feedback/feedback.js";

test.beforeEach(() => storage.remove(BAGS_KEY));

test("no repite frases hasta agotar la bolsa y luego vuelve a empezar", () => {
  const list = BANK.sincero.wrong;
  const plain = list.filter(t => !/\{\w+\}/.test(t));
  const seen = new Set();
  for (let i = 0; i < plain.length; i++) {
    const { text } = getFeedback({ sincere: true, event: "wrong" });
    assert.ok(!seen.has(text), `repetida antes de agotar: ${text}`);
    seen.add(text);
  }
  assert.deepEqual([...seen].sort(), [...plain].sort());
  const next = getFeedback({ sincere: true, event: "wrong" }).text;
  assert.ok(plain.includes(next));
});

test("la bolsa se persiste en storage bajo feedbackBags por modo y evento", () => {
  getFeedback({ sincere: false, event: "correct" });
  getFeedback({ sincere: true, event: "near" });
  const bags = storage.get(BAGS_KEY, null);
  assert.ok(bags["amable:correct"] && bags["sincero:near"]);
  assert.equal(bags["amable:correct"].left.length, BANK.amable.correct.length - 1);
});

test("las frases con variables quedan pendientes para llamadas compatibles", () => {
  const list = BANK.amable.wrong;
  const withVar = list.filter(t => t.includes("{palabra}") && !t.includes("{nombre}"));
  const plain = list.filter(t => !/\{\w+\}/.test(t));
  for (let i = 0; i < plain.length; i++) getFeedback({ sincere: false, event: "wrong" });
  const seen = new Set();
  for (let i = 0; i < withVar.length; i++) {
    const { text } = getFeedback({ sincere: false, event: "wrong", vars: { palabra: "ship" } });
    assert.ok(text.includes("ship"), text);
    assert.ok(!seen.has(text));
    seen.add(text);
  }
});

test("sustituye {palabra} y {nombre}; sin variable elige frase sin placeholder", () => {
  for (let i = 0; i < 80; i++) {
    const a = getFeedback({ sincere: false, event: "correct", vars: { palabra: "hello", nombre: "Ana" } }).text;
    assert.ok(!/[{}]/.test(a), a);
    const b = getFeedback({ sincere: false, event: "correct" }).text;
    assert.ok(!/[{}]/.test(b) && b.length > 0, b);
  }
});

test("en modo sincero se omite el nombre", () => {
  for (let i = 0; i < 100; i++) {
    for (const event of EVENTS) {
      const { text } = getFeedback({ sincere: true, event, vars: { nombre: "Zoila", palabra: "ship" } });
      assert.ok(!text.includes("Zoila"), text);
    }
  }
});

test("mood correcto por modo y evento", () => {
  const cases = [
    [false, "correct", "happy"], [true, "correct", "happy"], [false, "perfect_lesson", "happy"], [true, "perfect_lesson", "happy"],
    [false, "wrong", "sad"], [false, "near", "sad"], [false, "silence", "sad"], [false, "bad_lesson", "sad"],
    [true, "wrong", "smug"], [true, "near", "smug"], [true, "silence", "smug"], [true, "bad_lesson", "smug"],
    [false, "streak_lost", "shock"], [true, "streak_lost", "shock"], [false, "comeback", "happy"], [true, "ai_error", "smug"], [false, "ai_error", "sad"],
  ];
  for (const [sincere, event, mood] of cases) {
    assert.equal(getFeedback({ sincere, event }).mood, mood, `${sincere} ${event}`);
    assert.equal(moodFor(sincere, event), mood);
  }
});

test("evento desconocido no lanza y devuelve texto", () => {
  const result = getFeedback({ sincere: true, event: "nope" });
  assert.equal(typeof result.text, "string");
  assert.ok(result.text.length > 0);
});

test("una bolsa corrupta en storage se descarta sin fallar", () => {
  storage.set(BAGS_KEY, { "sincero:wrong": { v: "x", left: ["a", -1, 999] } });
  assert.ok(getFeedback({ sincere: true, event: "wrong" }).text.length > 0);
  storage.set(BAGS_KEY, "basura");
  assert.ok(getFeedback({ sincere: true, event: "wrong" }).text.length > 0);
});
