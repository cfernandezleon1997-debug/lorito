const dayMs = 86_400_000;

function calendarDate(dateStr) {
  return new Date(dateStr + "T00:00:00Z");
}

/** Devuelve la fecha civil actual del dispositivo. */
export function todayLocal() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Suma días de calendario a una fecha civil. */
export function addDays(dateStr, n) {
  const date = calendarDate(dateStr);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

/** Calcula a menos b en días de calendario, incluso alrededor de cambios de hora. */
export function diffDays(a, b) {
  return (calendarDate(a) - calendarDate(b)) / dayMs;
}

/** Identifica la semana ISO-8601 correspondiente a la fecha civil. */
export function isoWeekId(dateStr) {
  const date = calendarDate(dateStr);
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const year = date.getUTCFullYear();
  const first = calendarDate(`${year}-01-01`);
  const week = Math.floor((date - first) / dayMs / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}
