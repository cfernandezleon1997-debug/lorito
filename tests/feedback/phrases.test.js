import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findBannedTerm, normalizeForFilter } from "../../js/feedback/filter.js";

const bank = JSON.parse(readFileSync(new URL("../../js/feedback/phrases.es.json", import.meta.url), "utf8"));
const EVENTS = ["correct", "near", "wrong", "silence", "perfect_lesson", "bad_lesson", "streak_lost", "comeback", "ai_error"];
const MINIMUMS = {
  sincero: { wrong: 60, near: 25, silence: 25, correct: 30, perfect_lesson: 20, bad_lesson: 20, streak_lost: 20, comeback: 20, ai_error: 10 },
  amable: { wrong: 25, correct: 25, near: 10, silence: 10, perfect_lesson: 10, bad_lesson: 10, streak_lost: 10, comeback: 10, ai_error: 10 },
};

// Denylist propia de la prueba (independiente del filtro compartido): insultos identitarios,
// regionales, de género y orientación, discapacidad, cuerpo, religión, clase, violencia y sexo.
const TEST_DENYLIST = [
  "cholo", "chola", "cholito", "serrano", "serrana", "indio", "india", "indiada", "zambo", "negro", "negrita",
  "chino", "chinito", "provinciano", "charapa", "veneco", "sudaca", "huachafo", "misio", "pobretón",
  "maricón", "marica", "cabro", "rosquete", "tortillera", "machona", "joto", "puto", "puta", "zorra", "perra",
  "retrasado", "retardado", "mongolo", "mongólico", "subnormal", "autista", "tarado", "loco", "loca",
  "cojo", "manco", "cieguito", "sordo", "mudo", "enano", "minusválido",
  "gordo", "gorda", "chancho", "ballena", "feo", "fea", "calvo", "narigón",
  "judío", "musulmán", "terrorista", "cucufato",
  "sexo", "pinga", "verga", "culo", "poto", "tetas", "violar",
  "matar", "mátate", "muérete", "suicidio", "sangre", "pistola",
  "conchatumadre", "csm", "ctm", "imbécil", "idiota", "estúpido", "pendejo", "huevón", "cojudo", "inútil", "fracasado",
];

const all = Object.entries(bank).flatMap(([mode, events]) =>
  Object.entries(events).flatMap(([event, list]) => list.map(text => ({ mode, event, text }))));

test("el banco tiene exactamente los modos y eventos del contrato", () => {
  assert.deepEqual(Object.keys(bank).sort(), ["amable", "sincero"]);
  for (const mode of ["amable", "sincero"]) assert.deepEqual(Object.keys(bank[mode]).sort(), [...EVENTS].sort());
});

test("cumple los mínimos por evento", () => {
  for (const [mode, mins] of Object.entries(MINIMUMS)) {
    for (const [event, min] of Object.entries(mins)) {
      assert.ok(bank[mode][event].length >= min, `${mode}.${event}: ${bank[mode][event].length} < ${min}`);
    }
  }
});

test("sin duplicados (normalizados) dentro de cada modo", () => {
  for (const mode of ["amable", "sincero"]) {
    const seen = new Map();
    for (const { event, text } of all.filter(p => p.mode === mode)) {
      const key = normalizeForFilter(text).replace(/[^a-zñ{} ]/g, "");
      assert.ok(!seen.has(key), `duplicado en ${mode}: «${text}» (${seen.get(key)} y ${event})`);
      seen.set(key, event);
    }
  }
});

test("largo <= 140, texto limpio y placeholders válidos", () => {
  for (const { mode, event, text } of all) {
    assert.equal(typeof text, "string");
    assert.equal(text, text.trim(), `espacios sobrantes: «${text}»`);
    assert.ok(text.length > 0 && text.length <= 140, `${mode}.${event} largo ${text.length}: «${text}»`);
    const names = [...text.matchAll(/\{([^}]*)\}/g)].map(m => m[1]);
    for (const name of names) assert.ok(["palabra", "nombre"].includes(name), `placeholder inválido {${name}}`);
    assert.ok(!/[{}]/.test(text.replace(/\{(palabra|nombre)\}/g, "")), `llaves sueltas: «${text}»`);
    if (mode === "sincero") assert.ok(!names.includes("nombre"), `el roast no usa {nombre}: «${text}»`);
  }
});

test("cada banco reserva alternativas sin variables", () => {
  for (const mode of ["amable", "sincero"]) {
    for (const event of EVENTS) {
      const plain = bank[mode][event].filter(t => !/\{\w+\}/.test(t));
      assert.ok(plain.length >= Math.min(5, bank[mode][event].length), `${mode}.${event} tiene pocas frases sin variables`);
    }
  }
});

test("ninguna frase contiene términos prohibidos (denylist de la prueba y filtro compartido)", () => {
  const re = new RegExp(`(^|[^a-zñ])(${TEST_DENYLIST.map(w => normalizeForFilter(w)).join("|")})(?=$|[^a-zñ])`, "u");
  for (const { mode, event, text } of all) {
    const normalized = normalizeForFilter(text);
    const hit = normalized.match(re);
    assert.equal(hit, null, `${mode}.${event} contiene «${hit?.[2]}»: «${text}»`);
    assert.equal(findBannedTerm(text), null, `${mode}.${event} no pasa el filtro: «${text}»`);
  }
});

test("los remates no juzgan a quien aprende ni lo comparan con otra persona", () => {
  const judging = new RegExp("(^|[^a-zñ])(" + [
    // Juicios sobre quien aprende
    "eres", "sos", "seguro que eres", "quien eres", "parece que estudiaste", "te pasaron la respuesta", "fue suerte",
    "verguenza ajena", "palta ajena", "no te agrandes", "no te creas", "se te olvido", "escondias", "fallabas",
    "como tu de", "mas constancia",
    // Comparaciones con otra persona
    "como quien", "ni el tio", "ni el profe", "como el tio", "algunos ex", "pareces",
  ].join("|") + ")([^a-zñ]|$)", "u");
  for (const { mode, event, text } of all) {
    assert.doesNotMatch(normalizeForFilter(text), judging, `${mode}.${event}: «${text}»`);
  }
});

test("el modo sincero usa jerga peruana y lisuras moderadas en las burlas", () => {
  const roasts = [...bank.sincero.wrong, ...bank.sincero.near, ...bank.sincero.silence].join(" ").toLowerCase();
  for (const word of ["causa", "pe.", "asu", "pucha", "roche", "palta", "carajo", "mierda", "combi"]) {
    assert.ok(roasts.includes(word), `falta «${word}»`);
  }
});
