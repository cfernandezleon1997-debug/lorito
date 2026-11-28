import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { getLesson, getShop, loadCourse, nextLesson } from "../../js/core/content.js";
import { resetAll, setSettings, update } from "../../js/core/state.js";

const base = new URL("../../content/", import.meta.url);
const json = async path => JSON.parse(await readFile(new URL(path, base), "utf8"));
const spoken = new Set(["listen_repeat", "speak_translate", "dialogue"]);

function text(value) {
  assert.equal(typeof value, "string");
  assert.ok(value.trim());
}

function phrase(value, level) {
  text(value);
  assert.doesNotMatch(value, /\d/u);
  const words = value.trim().split(/\s+/u).length;
  assert.ok(words >= 2 && words <= (level === "A1" ? 8 : 12), value);
}

function choices(options, correct) {
  assert.ok(Array.isArray(options) && options.length >= 2);
  options.forEach(text);
  assert.equal(options.length, new Set(options).size);
  assert.ok(Number.isInteger(correct) && correct >= 0 && correct < options.length);
}

function alternatives(values, level, required = false) {
  if (values === undefined && !required) return;
  assert.ok(Array.isArray(values) && values.length > 0);
  values.forEach(value => phrase(value, level));
}

function validateStep(step, lesson, level) {
  switch (step.type) {
    case "listen_repeat":
      phrase(step.text, level);
      text(step.translation);
      alternatives(step.accept, level);
      break;
    case "speak_translate":
      text(step.prompt);
      alternatives(step.answers, level, true);
      if (step.hint !== undefined) text(step.hint);
      break;
    case "choice":
      text(step.question);
      choices(step.options, step.correct);
      if (step.audio !== undefined) text(step.audio);
      break;
    case "match":
      assert.ok(Array.isArray(step.pairs) && step.pairs.length >= 2);
      for (const pair of step.pairs) {
        assert.ok(Array.isArray(pair) && pair.length === 2);
        assert.ok(lesson.vocab.some(word => word.term === pair[0] && word.translation === pair[1]));
      }
      break;
    case "dialogue":
      assert.ok(Array.isArray(step.lines) && step.lines.length >= 4 && step.lines.length <= 6);
      for (const [index, line] of step.lines.entries()) {
        assert.equal(line.who, index % 2 ? "user" : "tutor");
        phrase(line.text, level);
        text(line.translation);
        alternatives(line.accept, level);
      }
      break;
    default:
      assert.fail(`Tipo de paso desconocido: ${step.type}`);
  }
}

for (const lang of ["en", "pt"]) {
  test(`el curso ${lang} coincide con sus quince lecciones e IDs únicos`, async () => {
    const course = await json(`${lang}/course.json`);
    assert.equal(course.lang, lang);
    text(course.title);
    assert.equal(course.units.length, 3);
    const indexed = [];
    const vocabIds = new Set();
    for (const [unitIndex, unit] of course.units.entries()) {
      assert.equal(unit.id, `${lang}-u${unitIndex + 1}`);
      assert.equal(unit.level, unitIndex === 2 ? "A2" : "A1");
      text(unit.title);
      text(unit.description);
      assert.equal(unit.lessons.length, 5);
      for (const [lessonIndex, summary] of unit.lessons.entries()) {
        assert.equal(summary.id, `${unit.id}-l${lessonIndex + 1}`);
        text(summary.title);
        text(summary.goal);
        indexed.push(`${summary.id}.json`);
        const lesson = await json(`${lang}/lessons/${summary.id}.json`);
        const { id, title, goal } = lesson;
        assert.deepEqual({ id, title, goal }, summary);
        assert.equal(lesson.unitId, unit.id);
        assert.equal(lesson.lang, lang);
        assert.ok(lesson.vocab.length >= 6 && lesson.vocab.length <= 10);
        for (const word of lesson.vocab) {
          assert.match(word.id, new RegExp(`^${lang}-v-[a-z]+(?:-[a-z]+)*$`));
          assert.equal(vocabIds.has(word.id), false, word.id);
          vocabIds.add(word.id);
          text(word.term);
          text(word.translation);
          phrase(word.example, unit.level);
        }
        assert.ok(lesson.steps.length >= 10 && lesson.steps.length <= 12);
        assert.ok(lesson.steps.filter(step => spoken.has(step.type)).length / lesson.steps.length >= 0.6);
        assert.ok(lesson.steps.some(step => step.type === "choice"));
        assert.ok(lesson.steps.some(step => step.type === "match"));
        assert.equal(lesson.steps.at(-1).type, "dialogue");
        lesson.steps.forEach(step => validateStep(step, lesson, unit.level));
      }
    }
    assert.deepEqual((await readdir(new URL(`${lang}/lessons/`, base))).sort(), indexed.sort());
  });
}

test("catálogo con sus doce IDs, ranuras y precios", async () => {
  const items = await getShop();
  assert.deepEqual(items, await json("shop.json"));
  const expected = {
    head: ["hat-chullo", "hat-cap-back", "hat-crown", "hat-straw"],
    eyes: ["eyes-sunglasses", "eyes-round", "eyes-star"],
    neck: ["neck-scarf", "neck-bowtie", "neck-medal"],
    body: ["body-poncho", "body-jersey"],
  };
  for (const [slot, ids] of Object.entries(expected)) {
    assert.deepEqual(items.filter(item => item.slot === slot).map(item => item.id).sort(), ids.sort());
  }
  assert.equal(items.length, 12);
  for (const { price, name } of items) {
    assert.ok(Number.isInteger(price) && price >= 30 && price <= 300);
    text(name);
  }
});

test("carga, cachea y selecciona la primera lección pendiente disponible", async () => {
  resetAll();
  const course = await loadCourse("en");
  const lesson = await getLesson("en", "en-u1-l1");
  assert.equal(await getLesson("en", "en-u1-l1"), lesson);
  assert.deepEqual(await nextLesson("en"), { unitId: "en-u1", lessonId: "en-u1-l1" });
  setSettings({ level: "A2" });
  assert.deepEqual(await nextLesson("en"), { unitId: "en-u1", lessonId: "en-u1-l1" });
  for (const unit of course.units) {
    update(({ progress }) => {
      for (const { id } of unit.lessons) progress.en[id] = { stars: 1, bestScore: 60, completedAt: "2026-11-27" };
    });
  }
  assert.equal(await nextLesson("en"), null);
  await assert.rejects(getLesson("en", "../pt/course"));
});
