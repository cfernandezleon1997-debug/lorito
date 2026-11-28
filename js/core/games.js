function shuffle(values, rng) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Selecciona pares de vocabulario y baraja sus traducciones. */
export function buildMatchRound(vocab, n = 5, rng = Math.random) {
  const pairs = shuffle(vocab, rng).slice(0, Math.max(0, n)).map(({ id, term, translation }) => ({ id, term, translation }));
  return { pairs, shuffledTranslations: shuffle(pairs.map(pair => pair.translation), rng) };
}

/** Prepara preguntas de audio con hasta tres traducciones distractoras. */
export function buildListenRound(vocab, n = 4, rng = Math.random) {
  const unique = [...new Map(vocab.map(entry => [entry.id, entry])).values()];
  return shuffle(unique, rng).slice(0, Math.max(0, n)).map(({ id, term, translation }) => {
    const lang = id.split("-v-")[0];
    const distractors = [...new Set(unique
      .filter(entry => entry.id.startsWith(lang + "-v-") && entry.translation !== translation)
      .map(entry => entry.translation))];
    const options = shuffle([translation, ...shuffle(distractors, rng).slice(0, 3)], rng);
    return { audioText: term, options, correctIndex: options.indexOf(translation) };
  });
}

/** Devuelve las palabras de la frase en orden original y barajado. */
export function buildOrderRound(sentence, rng = Math.random) {
  const answer = sentence.trim().match(/\S+/g) ?? [];
  return { answer, tokens: shuffle(answer, rng) };
}
