import test from "node:test";
import assert from "node:assert/strict";
import { addFriend, decodeShareCard, encodeShareCard, generateFriendCode, isValidCode, removeFriend } from "../../js/core/friends.js";
import { isoWeekId, todayLocal } from "../../js/core/dates.js";
import { getLeaderboard, publishMyScore } from "../../js/core/leaderboard.js";
import { addXp, getState, resetAll } from "../../js/core/state.js";

const card = { code: "ABC234", name: "José Ñahui", weekly: 30, weekId: isoWeekId(todayLocal()) };

test("códigos y tarjetas base64url con Unicode", () => {
  assert.equal(isValidCode(generateFriendCode()), true);
  assert.equal(isValidCode("ABCO01"), false);
  assert.equal(isValidCode("abc234"), false);
  const encoded = encodeShareCard(card);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeShareCard(encoded), card);
  assert.equal(decodeShareCard("!!!"), null);
  assert.equal(decodeShareCard("YWJj"), null);
  assert.equal(decodeShareCard(btoa(JSON.stringify({ ...card, name: "Ana", weekly: -1 }))), null);
});

test("actualiza tarjetas recientes y ordena la tabla local de la semana actual", async () => {
  resetAll();
  addXp(20);
  addFriend({ ...card, updatedAt: "2026-01-02T00:00:00Z" });
  addFriend({ ...card, weekly: 1, updatedAt: "2026-01-01T00:00:00Z" });
  addFriend({ ...card, code: "XYZ987", weekId: "2020-W01" });
  addFriend({ ...card, weekly: 40, updatedAt: "2026-01-03T00:00:00Z" });
  addFriend({ ...card, code: getState().profile.friendCode });
  const board = await getLeaderboard();
  assert.equal(board.online, false);
  assert.deepEqual(board.rows.map(row => [row.weekly, row.me]), [[40, false], [20, true], [0, false]]);
  await publishMyScore();
  removeFriend(card.code);
  assert.equal(getState().friends.length, 1);
});
