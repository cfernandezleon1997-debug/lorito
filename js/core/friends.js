import { getState, update } from "./state.js";

import { isValidCode } from "./friend-code.js";

/** Genera un código aleatorio de seis caracteres. */
export { generateFriendCode } from "./friend-code.js";

/** Verifica la forma y el alfabeto de un código de amistad. */
export { isValidCode };

function validate(card) {
  if (!card || !isValidCode(card.code) || typeof card.name !== "string" || card.name.length > 20
    || !Number.isInteger(card.weekly) || card.weekly < 0 || card.weekly > 100000
    || typeof card.weekId !== "string" || !/^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(card.weekId)) return null;
  const { code, name, weekly, weekId } = card;
  return { code, name, weekly, weekId };
}

/** Codifica una tarjeta de amistad válida como base64url sin relleno. */
export function encodeShareCard(card) {
  const valid = validate(card);
  if (!valid) throw new TypeError("Tarjeta de amistad inválida");
  const bytes = new TextEncoder().encode(JSON.stringify(valid));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Lee una tarjeta de amistad y devuelve null si es inválida. */
export function decodeShareCard(str) {
  if (typeof str !== "string" || str.length > 512 || !/^[\w-]+$/.test(str)) return null;
  try {
    const bytes = Uint8Array.from(atob(str.replaceAll("-", "+").replaceAll("_", "/")), char => char.charCodeAt(0));
    return validate(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } catch {
    return null;
  }
}

/** Guarda una tarjeta nueva o actualiza la información más reciente de un amigo. */
export function addFriend(card) {
  const valid = validate(card);
  if (!valid) return;
  const { profile, friends } = getState();
  if (valid.code === profile.friendCode) return;
  const previous = friends.find(friend => friend.code === valid.code);
  const updatedAt = card.updatedAt ?? new Date().toISOString();
  const timestamp = Date.parse(updatedAt);
  if (!Number.isFinite(timestamp) || (previous && (
    valid.weekId < previous.weekId
    || (card.updatedAt === undefined && valid.weekId === previous.weekId && valid.weekly < previous.weekly)
    || (valid.weekId === previous.weekId && timestamp <= Date.parse(previous.updatedAt))
  ))) return;
  update(draft => {
    const entry = { ...valid, updatedAt };
    const index = draft.friends.findIndex(friend => friend.code === valid.code);
    if (index < 0) draft.friends.push(entry);
    else draft.friends[index] = entry;
  });
}

/** Elimina el amigo identificado por el código. */
export function removeFriend(code) {
  update(draft => {
    draft.friends = draft.friends.filter(friend => friend.code !== code);
  });
}
