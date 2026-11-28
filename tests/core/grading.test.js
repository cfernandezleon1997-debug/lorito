import test from "node:test";
import assert from "node:assert/strict";
import { gradeUtterance, normalize } from "../../js/core/grading.js";

const cases = [
  ["exacto", "good morning", "good morning", "en", 100],
  ["puntuación y mayúsculas", "Good morning!", "GOOD, morning", "en", 100],
  ["contracción", "I’m here.", "I am here", "en", 100],
  ["negación", "I can't go", "I cannot go", "en", 100],
  ["contracción futura", "I’ll go", "I will go", "en", 100],
  ["número inglés", "21", "twenty one", "en", 100],
  ["número con guion", "twenty-one", "21", "en", 100],
  ["número portugués", "21", "vinte e um", "pt", 100],
  ["cien", "100", "cem", "pt", 100],
  ["cero", "0", "zero", "en", 100],
  ["omisión", "I like fresh fish", "I like fish", "en", 75],
  ["palabra cercana", "three", "tree", "en", 70],
  ["palabra incorrecta", "three", "fish", "en", 0],
  ["extras", "good morning", "well good morning then", "en", 90],
  ["límite de extras", "good morning", "so um well yes good morning then", "en", 80],
  ["diacríticos", "Você quer café?", "voce quer cafe", "pt", 100],
  ["formas coloquiales", "Você está aqui para mim", "Cê tá aqui pra mim", "pt", 100],
  ["alternativas", ["boa tarde", "bom dia"], ["boa noite", "bom dia"], "pt", 100],
  ["silencio", "good morning", "", "en", 0],
  ["ambas frases vacías", "", "", "en", 0],
];

for (const [label, expected, heard, lang, score] of cases) {
  test(label, () => {
    const result = gradeUtterance(expected, heard, lang);
    assert.equal(result.score, score);
    assert.equal(result.passed, score >= 70);
  });
}

test("conserva el texto original y ubica las omisiones", () => {
  const result = gradeUtterance("I like fresh Fish!", "I like fish", "en");
  assert.deepEqual(result.words.slice(2), [
    { text: "fresh", status: "miss", heard: null },
    { text: "Fish!", status: "ok", heard: "fish" },
  ]);
  assert.deepEqual(normalize("I’m 21.", "en"), ["i", "am", "twenty", "one"]);
  assert.deepEqual(gradeUtterance("I’m here.", "I am here", "en").words[0],
    { text: "I’m", status: "ok", heard: "i am" });
});
