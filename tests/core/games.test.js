import test from "node:test";
import assert from "node:assert/strict";
import { buildListenRound, buildMatchRound, buildOrderRound } from "../../js/core/games.js";

const vocab = [
  ["en-v-water", "water", "agua"], ["en-v-juice", "juice", "jugo"],
  ["en-v-tea", "tea", "té"], ["en-v-coffee", "coffee", "café"],
  ["en-v-coffee-duplicate", "coffee", "café"], ["pt-v-leite", "leite", "leche"],
].map(([id, term, translation]) => ({ id, term, translation }));
const rng = () => 0;

test("rondas de pares y de orden reproducibles con un RNG fijo", () => {
  const match = buildMatchRound(vocab, 2, rng);
  assert.deepEqual(match.pairs, vocab.slice(1, 3));
  assert.deepEqual(match.shuffledTranslations, ["té", "jugo"]);
  assert.deepEqual(buildOrderRound("  A big city  ", rng), {
    answer: ["A", "big", "city"], tokens: ["big", "city", "A"],
  });
});

test("las opciones de audio son únicas y del mismo idioma", () => {
  const rounds = buildListenRound(vocab, 6, rng);
  assert.equal(rounds.length, 6);
  for (const { audioText, options, correctIndex } of rounds) {
    assert.equal(options[correctIndex], vocab.find(word => word.term === audioText).translation);
    assert.equal(options.length, new Set(options).size);
    if (audioText === "leite") assert.deepEqual(options, ["leche"]);
    else assert.equal(options.includes("leche"), false);
  }
  assert.deepEqual(buildListenRound([], 4, rng), []);
});
