/**
 * Estado transitorio en memoria de la sesión de UI (resultados de lección,
 * redirección pendiente y registro de días activos para el calendario).
 */

const ACTIVITY_KEY = "activityDays";
const MAX_STORED_DAYS = 90;

let lastLessonResult = null;
let pendingRouteAfterOnboarding = null;

export function setLastLessonResult(result) {
  lastLessonResult = result ? { ...result } : null;
}

export function getLastLessonResult() {
  return lastLessonResult;
}

export function setPendingRoute(hash) {
  pendingRouteAfterOnboarding = hash || null;
}

export function consumePendingRoute() {
  const route = pendingRouteAfterOnboarding;
  pendingRouteAfterOnboarding = null;
  return route;
}

/**
 * Registra una fecha local "YYYY-MM-DD" en el historial local de días activos
 * (sin modificar UserState ni CONTRACTS.md).
 */
export function recordActivityDay(storage, dateStr) {
  if (!storage || !dateStr) return;
  const saved = storage.get(ACTIVITY_KEY, []);
  const set = new Set(Array.isArray(saved) ? saved : []);
  set.add(dateStr);
  const sorted = [...set].sort().slice(-MAX_STORED_DAYS);
  storage.set(ACTIVITY_KEY, sorted);
}

/**
 * Combina fechas de actividad registradas, fechas de lecciones completadas,
 * último día de racha y meta diaria del día.
 */
export function getActiveDateSet(storage, userState) {
  const set = new Set();
  const saved = storage?.get(ACTIVITY_KEY, []);
  if (Array.isArray(saved)) {
    for (const d of saved) if (typeof d === "string") set.add(d);
  }
  for (const lang of ["en", "pt"]) {
    const map = userState?.progress?.[lang] ?? {};
    for (const entry of Object.values(map)) {
      if (entry?.completedAt) set.add(entry.completedAt);
    }
  }
  if (userState?.streak?.lastActiveDate) set.add(userState.streak.lastActiveDate);
  if (userState?.dailyGoal?.date && userState?.dailyGoal?.minutes > 0) {
    set.add(userState.dailyGoal.date);
  }
  return set;
}
