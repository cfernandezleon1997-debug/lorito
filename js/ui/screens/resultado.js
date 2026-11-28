/**
 * Pantalla #/resultado — Estrellas animadas, monedas, XP, racha, palabras rojas,
 * frase perfect_lesson / bad_lesson y botones Siguiente / Repetir / Inicio.
 */
import { clear, el, isSincereActive } from "../dom.js";
import { deps } from "../deps.js";
import { mountMascot } from "../mascot.js";
import { createFeedbackBubble } from "../components.js";
import { getLastLessonResult } from "../session.js";

export function destroy() {
  deps.tts?.stop();
}

export async function render(container) {
  clear(container);
  const result = getLastLessonResult();

  if (!result) {
    const empty = el(
      "section",
      { class: "card stack", style: { textAlign: "center" } },
      el("h1", {}, "Sin resultado reciente"),
      el("p", { class: "muted" }, "Completa una lección para ver tus estrellas, monedas y palabras por reforzar."),
      el("a", { class: "btn btn--primary btn--block", href: "#/inicio" }, "Volver al Inicio")
    );
    container.append(empty);
    return;
  }

  const st = deps.state.getState();
  const sincere = isSincereActive(st);
  const event = result.scorePct >= 90
    ? "perfect_lesson"
    : result.scorePct < 50
      ? "bad_lesson"
      : "correct";

  const fb = deps.feedback.getFeedback({
    sincere,
    event,
    vars: { nombre: st.profile.name || undefined },
  });

  const next = await deps.content.nextLesson(result.lang).catch(() => null);
  if (!container.isConnected) return;

  const mascotEl = el("div", { style: { display: "flex", justifyContent: "center" } });
  mountMascot(mascotEl, {
    mood: fb.mood,
    equipped: st.inventory.equipped,
    size: 132,
  });

  const starsRow = el(
    "div",
    { class: "stars-row", role: "img", "aria-label": `${result.stars} de 3 estrellas` },
    ...[1, 2, 3].map((n) =>
      el(
        "span",
        {
          class: n <= result.stars ? "star-pop" : "",
          style: { color: n <= result.stars ? "var(--amarillo-sol)" : "var(--border-strong)" },
        },
        n <= result.stars ? "★" : "☆"
      )
    )
  );

  const stats = el(
    "div",
    { class: "stats-grid" },
    el("div", { class: "stat-box" }, el("strong", {}, `+${result.coinsEarned} 🪙`), el("span", { class: "muted small" }, "Monedas")),
    el("div", { class: "stat-box" }, el("strong", {}, `+${result.xpEarned} XP`), el("span", { class: "muted small" }, "Experiencia")),
    el(
      "div",
      { class: "stat-box" },
      el("strong", {}, `${result.streak?.current ?? st.streak.current} 🔥`),
      el("span", { class: "muted small" }, result.streak?.extended ? "¡Racha extendida!" : "Racha")
    )
  );

  const bubble = createFeedbackBubble({
    text: fb.text,
    variant: sincere && event === "bad_lesson" ? "roast" : result.stars > 0 ? "ok" : "miss",
  });

  const summaryCard = el(
    "section",
    { class: "card stack", style: { textAlign: "center" } },
    mascotEl,
    starsRow,
    el("h1", {}, result.stars > 0 ? `¡${result.lessonTitle} completada!` : `${result.lessonTitle}: ${result.scorePct}%`),
    el("p", { class: "muted" }, result.stars > 0 ? `Puntuación final: ${result.scorePct}%` : "Necesitas al menos 50% para ganar estrellas y completar la lección."),
    bubble,
    stats
  );

  const root = el("div", { class: "stack" }, summaryCard);

  if (Array.isArray(result.missedWords) && result.missedWords.length > 0) {
    const redCard = el(
      "section",
      { class: "card stack-sm" },
      el("h2", {}, "Palabras para afinar"),
      el("p", { class: "muted small" }, "Toca una palabra para escuchar su pronunciación:"),
      el(
        "div",
        { class: "word-results" },
        ...result.missedWords.map((word) =>
          el(
            "button",
            {
              type: "button",
              class: "word-chip word-chip--miss",
              onClick: () => {
                deps.tts.stop();
                deps.tts.speak(word, { lang: result.lang }).catch(() => {});
              },
            },
            el("span", { "aria-hidden": "true" }, "✗"),
            el("span", {}, word)
          )
        )
      )
    );
    root.append(redCard);
  }

  const buttons = el(
    "div",
    { class: "stack-sm" },
    next
      ? el("a", { class: "btn btn--primary btn--block", href: `#/leccion/${result.lang}/${next.lessonId}` }, "Siguiente lección →")
      : el("a", { class: "btn btn--sun btn--block", href: "#/ruta" }, "Ver toda la Ruta"),
    el("a", { class: "btn btn--secondary btn--block", href: `#/leccion/${result.lang}/${result.lessonId}` }, "↻ Repetir esta lección"),
    el("a", { class: "btn btn--outline btn--block", href: "#/inicio" }, "Ir al Inicio")
  );

  root.append(buttons);
  container.append(root);
}
