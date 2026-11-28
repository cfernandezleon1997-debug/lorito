/**
 * Validación y sanitización estricta de exportación/importación JSON de UserState.
 * - Exportar: omite ownApiKey.
 * - Importar: valida versión, forma y TODAS las entradas anidadas (friends, progress,
 *   inventory, flashcards, xp, streak, aiUsage, dailyGoal, profile, settings).
 *   Un respaldo inválido es rechazado sin mutar estado; uno válido limpia ownApiKey
 *   y exige renovar el consentimiento +18 para Modo Sin Filtro.
 */
import { WARDROBE_ITEMS } from "./wardrobe.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEK_RE = /^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/;
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const LESSON_ID_RE = {
  en: /^en-u[1-3]-l[1-5]$/,
  pt: /^pt-u[1-3]-l[1-5]$/,
};
const VALID_GOALS = new Set(["viaje", "trabajo", "estudios", "conversar", "diversion"]);
const VALID_MINUTES = new Set([5, 10, 15, 20]);
const VALID_AI_MODES = new Set(["proxy", "ownKey", "off"]);
const VALID_SLOTS = ["head", "eyes", "neck", "body"];

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonNegInt(value) {
  return Number.isInteger(value) && value >= 0;
}

function isDateOrNull(value) {
  return value === null || (typeof value === "string" && DATE_RE.test(value));
}

function isStringOrNull(value) {
  return value === null || typeof value === "string";
}

/**
 * Prepara una copia segura del estado para exportar (sin ownApiKey).
 * @param {object} userState
 */
export function prepareExportState(userState) {
  const copy = structuredClone(userState);
  if (copy?.settings) {
    delete copy.settings.ownApiKey;
  }
  return copy;
}

/**
 * Valida estrictamente un respaldo JSON importado y devuelve un objeto UserState
 * sanitizado (ownApiKey="", sincereMode=false, ageConfirmed18=false, ageConfirmedAt=null),
 * o `{ ok: false, error }`.
 * @param {unknown} data
 * @param {{ isValidCode?: (code: string) => boolean }} [helpers]
 * @returns {{ ok: true, state: object } | { ok: false, error: string }}
 */
export function validateAndSanitizeBackup(data, helpers = {}) {
  const checkCode = typeof helpers.isValidCode === "function"
    ? (c) => typeof c === "string" && helpers.isValidCode(c)
    : (c) => typeof c === "string" && CODE_RE.test(c);

  if (!isPlainObject(data)) return { ok: false, error: "El archivo no es un objeto JSON válido." };
  if (data.version !== 1) return { ok: false, error: "Versión de respaldo incompatible (se requiere version: 1)." };
  if (typeof data.onboardingDone !== "boolean") return { ok: false, error: "El campo onboardingDone debe ser booleano." };

  // profile
  if (!isPlainObject(data.profile)) return { ok: false, error: "Estructura de perfil inválida." };
  if (typeof data.profile.name !== "string" || data.profile.name.length > 20) {
    return { ok: false, error: "profile.name debe ser un texto de máximo 20 caracteres." };
  }
  if (!checkCode(data.profile.friendCode)) {
    return { ok: false, error: "profile.friendCode no tiene un código de amistad válido." };
  }
  if (!isDateOrNull(data.profile.createdAt)) {
    return { ok: false, error: "profile.createdAt debe ser una fecha YYYY-MM-DD o null." };
  }
  if (data.profile.ageConfirmed18 !== undefined && typeof data.profile.ageConfirmed18 !== "boolean") {
    return { ok: false, error: "profile.ageConfirmed18 debe ser booleano." };
  }
  if (data.profile.ageConfirmedAt !== undefined && !isDateOrNull(data.profile.ageConfirmedAt)) {
    return { ok: false, error: "profile.ageConfirmedAt debe ser YYYY-MM-DD o null." };
  }

  // settings
  if (!isPlainObject(data.settings)) return { ok: false, error: "Estructura de ajustes inválida." };
  const s = data.settings;
  if (s.targetLang !== "en" && s.targetLang !== "pt") return { ok: false, error: "settings.targetLang inválido." };
  if (s.level !== "A1" && s.level !== "A2") return { ok: false, error: "settings.level inválido." };
  if (!VALID_GOALS.has(s.goal)) return { ok: false, error: "settings.goal inválido." };
  if (!VALID_MINUTES.has(s.dailyMinutes)) return { ok: false, error: "settings.dailyMinutes inválido." };
  if (typeof s.sincereMode !== "boolean") return { ok: false, error: "settings.sincereMode debe ser booleano." };
  if (typeof s.ttsRate !== "number" || !Number.isFinite(s.ttsRate) || s.ttsRate < 0.4 || s.ttsRate > 2.0) {
    return { ok: false, error: "settings.ttsRate fuera de rango válido." };
  }
  if (!isPlainObject(s.voiceURI) || !isStringOrNull(s.voiceURI.en) || !isStringOrNull(s.voiceURI.pt)) {
    return { ok: false, error: "settings.voiceURI inválido." };
  }
  if (!VALID_AI_MODES.has(s.aiMode)) return { ok: false, error: "settings.aiMode inválido." };
  if (s.ownApiKey !== undefined && typeof s.ownApiKey !== "string") {
    return { ok: false, error: "settings.ownApiKey debe ser texto si está presente." };
  }
  if (typeof s.soundOn !== "boolean") return { ok: false, error: "settings.soundOn debe ser booleano." };

  // progress
  if (!isPlainObject(data.progress) || !isPlainObject(data.progress.en) || !isPlainObject(data.progress.pt)) {
    return { ok: false, error: "Estructura de progreso inválida." };
  }
  const cleanProgress = { en: {}, pt: {} };
  for (const lang of ["en", "pt"]) {
    for (const [lessonId, entry] of Object.entries(data.progress[lang])) {
      if (!LESSON_ID_RE[lang].test(lessonId)) {
        return { ok: false, error: `ID de lección inválido en progress.${lang}: ${lessonId}` };
      }
      if (!isPlainObject(entry)) {
        return { ok: false, error: `Entrada inválida en progress.${lang}.${lessonId}.` };
      }
      if (!Number.isInteger(entry.stars) || entry.stars < 0 || entry.stars > 3) {
        return { ok: false, error: `stars inválido en progress.${lang}.${lessonId}.` };
      }
      if (typeof entry.bestScore !== "number" || !Number.isFinite(entry.bestScore) || entry.bestScore < 0 || entry.bestScore > 100) {
        return { ok: false, error: `bestScore inválido en progress.${lang}.${lessonId}.` };
      }
      if (typeof entry.completedAt !== "string" || !DATE_RE.test(entry.completedAt)) {
        return { ok: false, error: `completedAt inválido en progress.${lang}.${lessonId}.` };
      }
      cleanProgress[lang][lessonId] = {
        stars: entry.stars,
        bestScore: entry.bestScore,
        completedAt: entry.completedAt,
      };
    }
  }

  // xp
  if (!isPlainObject(data.xp)) return { ok: false, error: "Estructura de XP inválida." };
  if (!isNonNegInt(data.xp.total) || !isNonNegInt(data.xp.weekly) || typeof data.xp.weekId !== "string" || !WEEK_RE.test(data.xp.weekId)) {
    return { ok: false, error: "Campos de xp inválidos." };
  }

  // coins
  if (!isNonNegInt(data.coins)) return { ok: false, error: "Saldo de monedas inválido." };

  // streak
  if (!isPlainObject(data.streak)) return { ok: false, error: "Estructura de racha inválida." };
  if (!isNonNegInt(data.streak.current) || !isNonNegInt(data.streak.best) || !isNonNegInt(data.streak.freezes) || data.streak.freezes > 2) {
    return { ok: false, error: "Contadores de racha inválidos." };
  }
  if (!isDateOrNull(data.streak.lastActiveDate)) {
    return { ok: false, error: "streak.lastActiveDate inválido." };
  }

  // inventory
  if (!isPlainObject(data.inventory) || !Array.isArray(data.inventory.owned) || !isPlainObject(data.inventory.equipped)) {
    return { ok: false, error: "Estructura de inventario inválida." };
  }
  const ownedSet = new Set();
  for (const itemId of data.inventory.owned) {
    if (typeof itemId !== "string" || !Object.hasOwn(WARDROBE_ITEMS, itemId)) {
      return { ok: false, error: "inventory.owned contiene un accesorio inválido." };
    }
    ownedSet.add(itemId);
  }
  const cleanEquipped = { head: null, eyes: null, neck: null, body: null };
  for (const slot of VALID_SLOTS) {
    const val = data.inventory.equipped[slot];
    if (val === null) continue;
    if (typeof val !== "string" || !Object.hasOwn(WARDROBE_ITEMS, val) || WARDROBE_ITEMS[val].slot !== slot || !ownedSet.has(val)) {
      return { ok: false, error: `inventory.equipped.${slot} inválido o no pertenece a los ítems adquiridos.` };
    }
    cleanEquipped[slot] = val;
  }

  // friends (rechaza [null], objetos incompletos, códigos inválidos, etc.)
  if (!Array.isArray(data.friends)) return { ok: false, error: "Lista de amigos inválida." };
  const cleanFriends = [];
  for (let i = 0; i < data.friends.length; i++) {
    const f = data.friends[i];
    if (!isPlainObject(f)) return { ok: false, error: `Entrada de amigo inválida en posición ${i}.` };
    if (!checkCode(f.code)) return { ok: false, error: `Código de amigo inválido en posición ${i}.` };
    if (typeof f.name !== "string" || f.name.length > 20) {
      return { ok: false, error: `Nombre de amigo inválido en posición ${i}.` };
    }
    if (!Number.isInteger(f.weekly) || f.weekly < 0 || f.weekly > 100000) {
      return { ok: false, error: `XP semanal de amigo inválido en posición ${i}.` };
    }
    if (typeof f.weekId !== "string" || !WEEK_RE.test(f.weekId)) {
      return { ok: false, error: `weekId de amigo inválido en posición ${i}.` };
    }
    if (typeof f.updatedAt !== "string" || !Number.isFinite(Date.parse(f.updatedAt))) {
      return { ok: false, error: `updatedAt de amigo inválido en posición ${i}.` };
    }
    cleanFriends.push({
      code: f.code,
      name: f.name,
      weekly: f.weekly,
      weekId: f.weekId,
      updatedAt: f.updatedAt,
    });
  }

  // flashcards
  if (!isPlainObject(data.flashcards)) return { ok: false, error: "Estructura de tarjetas inválida." };
  const cleanFlashcards = {};
  for (const [cardId, card] of Object.entries(data.flashcards)) {
    if (!cardId || cardId === "__proto__" || cardId === "constructor" || cardId === "prototype") {
      return { ok: false, error: "Identificador de tarjeta inválido." };
    }
    if (!isPlainObject(card)) return { ok: false, error: `Tarjeta inválida: ${cardId}.` };
    if (card.lang !== "en" && card.lang !== "pt") return { ok: false, error: `Idioma de tarjeta inválido: ${cardId}.` };
    if (typeof card.front !== "string" || !card.front.trim() || typeof card.back !== "string" || !card.back.trim()) {
      return { ok: false, error: `Contenido de tarjeta inválido: ${cardId}.` };
    }
    if (!Number.isInteger(card.box) || card.box < 1 || card.box > 5) {
      return { ok: false, error: `Caja Leitner inválida en tarjeta: ${cardId}.` };
    }
    if (typeof card.due !== "string" || !DATE_RE.test(card.due)) {
      return { ok: false, error: `Fecha due inválida en tarjeta: ${cardId}.` };
    }
    cleanFlashcards[cardId] = {
      lang: card.lang,
      front: card.front,
      back: card.back,
      box: card.box,
      due: card.due,
    };
  }

  // aiUsage
  if (!isPlainObject(data.aiUsage) || !isDateOrNull(data.aiUsage.date) || !isNonNegInt(data.aiUsage.count)) {
    return { ok: false, error: "Estructura de aiUsage inválida." };
  }

  // dailyGoal
  if (
    !isPlainObject(data.dailyGoal)
    || !isDateOrNull(data.dailyGoal.date)
    || typeof data.dailyGoal.minutes !== "number"
    || !Number.isFinite(data.dailyGoal.minutes)
    || data.dailyGoal.minutes < 0
  ) {
    return { ok: false, error: "Estructura de dailyGoal inválida." };
  }

  return {
    ok: true,
    state: {
      version: 1,
      onboardingDone: data.onboardingDone,
      profile: {
        name: data.profile.name,
        friendCode: data.profile.friendCode,
        createdAt: data.profile.createdAt,
        // Exige renovar el consentimiento +18 tras importar
        ageConfirmed18: false,
        ageConfirmedAt: null,
      },
      settings: {
        targetLang: s.targetLang,
        level: s.level,
        goal: s.goal,
        dailyMinutes: s.dailyMinutes,
        sincereMode: false,
        ttsRate: s.ttsRate,
        voiceURI: { en: s.voiceURI.en, pt: s.voiceURI.pt },
        aiMode: s.aiMode,
        // Limpia cualquier credencial importada
        ownApiKey: "",
        soundOn: s.soundOn,
      },
      progress: cleanProgress,
      xp: {
        total: data.xp.total,
        weekId: data.xp.weekId,
        weekly: data.xp.weekly,
      },
      coins: data.coins,
      streak: {
        current: data.streak.current,
        best: data.streak.best,
        lastActiveDate: data.streak.lastActiveDate,
        freezes: data.streak.freezes,
      },
      inventory: {
        owned: [...ownedSet],
        equipped: cleanEquipped,
      },
      friends: cleanFriends,
      flashcards: cleanFlashcards,
      aiUsage: {
        date: data.aiUsage.date,
        count: data.aiUsage.count,
      },
      dailyGoal: {
        date: data.dailyGoal.date,
        minutes: data.dailyGoal.minutes,
      },
    },
  };
}
