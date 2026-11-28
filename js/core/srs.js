import { addDays, todayLocal } from "./dates.js";
import { getState, update } from "./state.js";

const intervals = [0, 1, 3, 7, 14];

/** Añade vocabulario nuevo a la primera caja. */
export function addCards(lang, vocab) {
  const due = todayLocal();
  update(({ flashcards }) => {
    for (const { id, term, translation } of vocab) {
      flashcards[`${lang}:${id}`] ??= { lang, front: term, back: translation, box: 1, due };
    }
  });
}

/** Lista las tarjetas vencidas del idioma con su cardId. */
export function dueCards(lang, today = todayLocal(), limit = 20) {
  return Object.entries(getState().flashcards)
    .filter(([, card]) => card.lang === lang && card.due <= today)
    .sort(([, a], [, b]) => a.due.localeCompare(b.due))
    .slice(0, Math.max(0, limit))
    .map(([cardId, card]) => ({ cardId, ...card }));
}

/** Mueve la tarjeta según la respuesta y calcula su próxima fecha. */
export function review(cardId, correct) {
  if (!Object.hasOwn(getState().flashcards, cardId)) return;
  update(({ flashcards }) => {
    const card = flashcards[cardId];
    card.box = correct ? Math.min(card.box + 1, intervals.length) : 1;
    card.due = addDays(todayLocal(), intervals[card.box - 1]);
  });
}
