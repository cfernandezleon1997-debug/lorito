import test from "node:test";
import assert from "node:assert/strict";
import { addDays, todayLocal } from "../../js/core/dates.js";
import { getState, resetAll } from "../../js/core/state.js";
import { addCards, dueCards, review } from "../../js/core/srs.js";

test("las cajas de Leitner avanzan, se mantienen en cinco y reinician tras un fallo", () => {
  resetAll();
  const vocab = [{ id: "en-v-water", term: "water", translation: "agua" }];
  const cardId = "en:en-v-water";
  const today = todayLocal();
  addCards("en", vocab);
  assert.deepEqual(dueCards("en"), [{ cardId, lang: "en", front: "water", back: "agua", box: 1, due: today }]);
  for (const [index, interval] of [1, 3, 7, 14, 14].entries()) {
    review(cardId, true);
    assert.equal(getState().flashcards[cardId].box, Math.min(index + 2, 5));
    assert.equal(getState().flashcards[cardId].due, addDays(today, interval));
  }
  addCards("en", vocab);
  assert.equal(dueCards("en").length, 0);
  assert.equal(dueCards("en", addDays(today, 14), 1).length, 1);
  assert.equal(dueCards("pt", addDays(today, 14)).length, 0);
  review(cardId, false);
  assert.equal(dueCards("en")[0].box, 1);
  assert.equal(dueCards("en")[0].due, today);
});
