const englishExpansions = new Map([
  ["I’m", "I am"], ["you’re", "you are"], ["he’s", "he is"], ["she’s", "she is"],
  ["it’s", "it is"], ["we’re", "we are"], ["they’re", "they are"],
  ["don’t", "do not"], ["doesn’t", "does not"], ["can’t", "can not"], ["won’t", "will not"],
  ["isn’t", "is not"], ["aren’t", "are not"], ["what’s", "what is"], ["where’s", "where is"],
  ["let’s", "let us"], ["I’d", "I would"], ["I’ll", "I will"], ["I’ve", "I have"],
  ["cannot", "can not"],
].map(([key, value]) => [key.toLowerCase().replaceAll("’", "'"), value.toLowerCase()]));
const portugueseExpansions = new Map([
  ["pra", "para"], ["tá", "está"], ["ta", "está"], ["tô", "estou"], ["to", "estou"],
  ["cê", "você"], ["ce", "você"],
]);
const numbers = {
  en: ["zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen",
    "twenty thirty forty fifty sixty seventy eighty ninety", "one hundred", " "],
  pt: ["zero um dois três quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezesseis dezessete dezoito dezenove",
    "vinte trinta quarenta cinquenta sessenta setenta oitenta noventa", "cem", " e "],
};
const stripMarks = value => value.normalize("NFD").replace(/\p{M}/gu, "");

function numberWords(value, lang) {
  const [small, tens, hundred, join] = numbers[lang];
  if (value === 100) return hundred;
  if (value < 20) return small.split(" ")[value];
  const ten = tens.split(" ")[Math.floor(value / 10) - 2];
  return value % 10 ? ten + join + small.split(" ")[value % 10] : ten;
}

function tokenize(text, lang) {
  const expansions = lang === "pt" ? portugueseExpansions : englishExpansions;
  return [...text.matchAll(/\S+/gu)].flatMap(([original], source) => {
    const words = original.normalize("NFC").toLowerCase().replace(/[’‘]/gu, "'")
      .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? [];
    return words.flatMap(word => {
      let normalized = expansions.get(word) ?? word.replaceAll("'", "");
      if (/^\d+$/.test(word) && Number(word) <= 100) normalized = numberWords(Number(word), lang);
      return normalized.split(" ").map(token => ({ token, original, source }));
    });
  });
}

/** Normaliza las palabras para comparar una frase hablada. */
export function normalize(text, lang) {
  return tokenize(text, lang).map(({ token }) => token);
}

function similarity(a, b) {
  if (a === b) return 1;
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + Number(a[i - 1] !== b[j - 1]));
    }
    previous = row;
  }
  return 1 - previous[b.length] / Math.max(a.length, b.length);
}

function align(expected, heard) {
  const a = expected.map(({ token }) => stripMarks(token));
  const b = heard.map(stripMarks);
  const columns = b.length + 1;
  const table = Array.from({ length: a.length + 1 }, () => Array(columns));
  table[0][0] = { cost: 0 };
  for (let i = 1; i <= a.length; i++) table[i][0] = { cost: i, move: "omit" };
  for (let j = 1; j <= b.length; j++) table[0][j] = { cost: j, move: "extra" };
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const sim = similarity(a[i - 1], b[j - 1]);
      const pair = { cost: table[i - 1][j - 1].cost + 1 - sim, move: "pair", sim };
      const omit = { cost: table[i - 1][j].cost + 1, move: "omit" };
      const extra = { cost: table[i][j - 1].cost + 1, move: "extra" };
      table[i][j] = [pair, omit, extra].reduce((best, option) => option.cost < best.cost - 1e-9 ? option : best);
    }
  }
  const aligned = [];
  let extras = 0;
  let i = a.length;
  let j = b.length;
  while (i || j) {
    const { move, sim } = table[i][j];
    if (move === "extra") {
      extras++;
      j--;
      continue;
    }
    i--;
    const status = sim === 1 ? "ok" : sim >= 0.75 ? "near" : "miss";
    aligned.push({ ...expected[i], status, heard: move === "pair" ? heard[--j] : null });
  }
  return { aligned: aligned.reverse(), extras };
}

function gradePair(bestExpected, bestHeard, lang) {
  const expected = tokenize(bestExpected, lang);
  const { aligned, extras } = align(expected, normalize(bestHeard, lang));
  const weights = { ok: 1, near: 0.7, miss: 0 };
  const credit = aligned.reduce((total, word) => total + weights[word.status], 0);
  const score = expected.length ? Math.max(0, Math.round(100 * credit / expected.length) - Math.min(20, 5 * extras)) : 0;
  const bySource = new Map();
  for (const { source, original, status, heard } of aligned) {
    const word = bySource.get(source) ?? { text: original, status: "ok", heard: [] };
    if (weights[status] < weights[word.status]) word.status = status;
    if (heard !== null) word.heard.push(heard);
    bySource.set(source, word);
  }
  const words = [...bySource.values()].map(word => ({ ...word, heard: word.heard.join(" ") || null }));
  return { words, score, passed: score >= 70, bestExpected, bestHeard };
}

/** Alinea cada combinación de alternativas y devuelve la de mayor puntuación. */
export function gradeUtterance(expected, heard, lang) {
  const expectedOptions = typeof expected === "string" ? [expected] : expected.length ? expected : [""];
  const heardOptions = typeof heard === "string" ? [heard] : heard.length ? heard : [""];
  let best;
  for (const target of expectedOptions) {
    for (const attempt of heardOptions) {
      const result = gradePair(target, attempt, lang);
      if (!best || result.score > best.score) best = result;
    }
  }
  return best;
}
