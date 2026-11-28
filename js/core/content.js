import { getState } from "./state.js";

import { getShop, loadJson } from "./content-files.js";

function checkLang(lang) {
  if (lang !== "en" && lang !== "pt") throw new RangeError("Idioma no disponible");
}

/** Carga el índice del curso. */
export async function loadCourse(lang) {
  checkLang(lang);
  return loadJson(new URL(`../../content/${lang}/course.json`, import.meta.url));
}

/** Carga una lección por su identificador. */
export async function getLesson(lang, lessonId) {
  checkLang(lang);
  if (!new RegExp(`^${lang}-u[1-3]-l[1-5]$`).test(lessonId)) {
    throw new RangeError("Lección no disponible");
  }
  return loadJson(new URL(`../../content/${lang}/lessons/${lessonId}.json`, import.meta.url));
}

/** Busca la primera lección pendiente entre las unidades abiertas. */
export async function nextLesson(lang) {
  const course = await loadCourse(lang);
  const { settings, progress } = getState();
  const a1Complete = course.units.filter(unit => unit.level === "A1")
    .every(unit => unit.lessons.every(lesson => progress[lang][lesson.id]?.stars > 0));
  for (const unit of course.units) {
    if (unit.level === "A2" && settings.level !== "A2" && !a1Complete) continue;
    const lesson = unit.lessons.find(({ id }) => !(progress[lang][id]?.stars > 0));
    if (lesson) return { unitId: unit.id, lessonId: lesson.id };
  }
  return null;
}

/** Carga el catálogo de la tienda. */
export { getShop };
