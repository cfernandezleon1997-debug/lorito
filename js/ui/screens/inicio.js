/**
 * Pantalla #/inicio — Portada diaria con Pico, anillo de meta diaria,
 * botón "Continuar: {lección}" y tarjetas de Charla, Tarjetas SRS y Juego rápido.
 */
import { clear, el, langFlag, langLabel } from "../dom.js";
import { deps } from "../deps.js";
import { mountMascot } from "../mascot.js";
import { createDailyGoalRing } from "../components.js";

let unsubscribe = null;

export function destroy() {
  if (typeof unsubscribe === "function") unsubscribe();
  unsubscribe = null;
}

export async function render(container) {
  let disposed = false;

  async function paint() {
    if (disposed || !container.isConnected) return;
    const st = deps.state.getState();
    const lang = st.settings.targetLang;
    const today = deps.dates.todayLocal();
    const practicedToday = st.streak.lastActiveDate === today || (st.dailyGoal.date === today && st.dailyGoal.minutes > 0);
    const todayMinutes = st.dailyGoal.date === today ? st.dailyGoal.minutes : 0;

    const [course, next] = await Promise.all([
      deps.content.loadCourse(lang).catch(() => null),
      deps.content.nextLesson(lang).catch(() => null),
    ]);
    if (disposed || !container.isConnected) return;

    let nextTitle = null;
    if (next && course) {
      for (const u of course.units) {
        const found = u.lessons.find((l) => l.id === next.lessonId);
        if (found) {
          nextTitle = found.title;
          break;
        }
      }
    }

    const dueCount = deps.srs.dueCards(lang).length;

    clear(container);

    const mascotEl = el("div");
    mountMascot(mascotEl, {
      mood: practicedToday ? "happy" : "sleep",
      equipped: st.inventory.equipped,
      size: 112,
    });

    const greeting = practicedToday
      ? `¡Buen ritmo, ${st.profile.name || "viajero"}!`
      : `Pico sigue durmiendo… ¡despiértalo practicando hoy!`;

    const heroCard = el(
      "section",
      { class: "card card--highlight stack" },
      el(
        "div",
        { class: "home-hero" },
        mascotEl,
        el(
          "div",
          { class: "stack-sm", style: { flex: "1" } },
          el("span", { class: "badge badge--sun" }, `${langFlag(lang)} ${langLabel(lang)} · ${st.settings.level}`),
          el("h1", { style: { color: "var(--text-on-dark)", marginBottom: "0" } }, `Hola, ${st.profile.name || "amigo"}`),
          el("p", { class: "small", style: { opacity: "0.9", marginBottom: "0" } }, greeting)
        ),
        createDailyGoalRing(todayMinutes, st.settings.dailyMinutes)
      ),
      next
        ? el(
            "a",
            { class: "btn btn--primary btn--block", href: `#/leccion/${lang}/${next.lessonId}` },
            `▶ Continuar: ${nextTitle ?? next.lessonId}`
          )
        : el(
            "a",
            { class: "btn btn--sun btn--block", href: "#/ruta" },
            "🏆 ¡Curso completado! Repasar en la Ruta"
          )
    );

    const actions = el(
      "section",
      { class: "action-grid", "aria-label": "Actividades rápidas" },
      el(
        "a",
        { class: "action-card", href: "#/charla" },
        el(
          "div",
          { class: "row" },
          el("div", { class: "action-card__icon", "aria-hidden": "true" }, "💬"),
          el("div", {}, el("h2", { style: { marginBottom: "2px" } }, "Charla con Pico"), el("p", { class: "muted small", style: { marginBottom: "0" } }, "Practica conversación libre con correcciones"))
        ),
        el("span", { "aria-hidden": "true" }, "→")
      ),
      el(
        "a",
        { class: "action-card", href: "#/tarjetas" },
        el(
          "div",
          { class: "row" },
          el("div", { class: "action-card__icon", "aria-hidden": "true" }, "🗂️"),
          el(
            "div",
            {},
            el("h2", { style: { marginBottom: "2px" } }, `Repasar ${dueCount} ${dueCount === 1 ? "tarjeta" : "tarjetas"}`),
            el("p", { class: "muted small", style: { marginBottom: "0" } }, dueCount > 0 ? "Repaso espaciado +2 monedas" : "Al día por hoy")
          )
        ),
        el("span", { class: "badge badge--sun" }, String(dueCount))
      ),
      el(
        "a",
        { class: "action-card", href: "#/juegos" },
        el(
          "div",
          { class: "row" },
          el("div", { class: "action-card__icon", "aria-hidden": "true" }, "⚡"),
          el("div", {}, el("h2", { style: { marginBottom: "2px" } }, "Juego rápido"), el("p", { class: "muted small", style: { marginBottom: "0" } }, "Rayo 60 s, Oído fino y Arma la frase"))
        ),
        el("span", { "aria-hidden": "true" }, "→")
      )
    );

    const extras = el(
      "section",
      { class: "row", style: { justifyContent: "space-between" } },
      el("a", { class: "btn btn--outline", style: { flex: "1" }, href: "#/tienda" }, "🛍️ Tienda de Pico"),
      el("a", { class: "btn btn--outline", style: { flex: "1" }, href: "#/amigos" }, "🏆 Amigos y podio")
    );

    container.append(heroCard, actions, extras);
  }

  const unsub = deps.bus.on("settings:changed", () => {
    paint();
  });
  const cleanup = () => {
    disposed = true;
    unsub();
    if (unsubscribe === cleanup) unsubscribe = null;
  };
  unsubscribe = cleanup;

  await paint();
  return cleanup;
}
