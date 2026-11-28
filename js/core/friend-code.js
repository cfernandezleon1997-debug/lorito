const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Genera un código aleatorio de seis caracteres. */
export function generateFriendCode() {
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

/** Verifica la forma y el alfabeto de un código de amistad. */
export function isValidCode(code) {
  return typeof code === "string" && code.length === 6 && [...code].every(char => alphabet.includes(char));
}
