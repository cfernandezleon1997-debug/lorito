/**
 * Pantalla #/ruta — Camino vertical con unidades y lecciones de loadCourse(lang),
 * estados bloqueado, disponible y estrellas derivados del progreso.
 */
import { clear, el, langFlag } from "../dom.js";
import { deps } from "../deps.js";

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
    const course = await deps.content.loadCourse(lang);
    if (disposed || !container.isConnected) return;
    const prog = st.progress[lang] ?? {};

    const a1Complete = course.units
      .filter((u) => u.level === "A1")
      .every((u) => u.lessons.every((l) => (prog[l.id]?.stars ?? 0) > 0));

    clear(container);

    const langSwitcher = el(
      "div",
      { class: "lang-tabs", role: "tablist", "aria-label": "Idioma del curso" },
      ...["en", "pt"].map((code) =>
        el(
          "button",
          {
            type: "button",
            role: "tab",
            "aria-selected": String(lang === code),
            class: `btn ${lang === code ? "btn--secondary" : "btn--outline"}`,
            onClick: () => {
              if (lang !== code) deps.state.setSettings({ targetLang: code });
            },
          },
          `${langFlag(code)} ${code === "pt" ? "Portugués" : "Inglés"}`
        )
      )
    );

    const root = el(
      "section",
      { class: "stack" },
      el("h1", {}, `Ruta · ${course.title}`),
      langSwitcher
    );

    let prevLessonDone = true;

    for (const unit of course.units) {
      const unitUnlocked = unit.level !== "A2" || st.settings.level === "A2" || a1Complete;
      // Si el usuario eligió A2 directamente, la unidad A2 arranca desbloqueada en su primera lección.
      let unitChainOpen = unit.level === "A2" && st.settings.level === "A2" ? true : prevLessonDone;

      const unitSection = el("div", { class: "unit-card" });
      unitSection.append(
        el(
          "div",
          { class: `unit-header ${unitUnlocked ? "" : "unit-header--locked"}` },
          el("div", { class: "row-between" }, el("strong", {}, `${unit.title}`), el("span", { class: "badge badge--sun" }, unitUnlocked ? unit.level : `🔒 ${unit.level}`)),
          el("p", { class: "small", style: { opacity: "0.9", margin: "4px 0 0" } }, unit.description)
        )
      );

      const list = el("div", { class: "path-list" });
      unit.lessons.forEach((lesson, idx) => {
        const record = prog[lesson.id];
        const stars = record?.stars ?? 0;
        const done = stars > 0;
        const available = unitUnlocked && (done || unitChainOpen);

        const starsText = done ? "★".repeat(stars) + "☆".repeat(3 - stars) : available ? "Disponible" : "Bloqueada";

        if (available) {
          list.append(
            el(
              "a",
              {
                class: `path-node ${done ? "path-node--done" : "path-node--available"}`,
                href: `#/leccion/${lang}/${lesson.id}`,
                "aria-label": `${lesson.title}, ${done ? `${stars} de 3 estrellas` : "disponible"}`,
              },
              el("div", { class: "path-node__circle", "aria-hidden": "true" }, done ? "✓" : String(idx + 1)),
              el(
                "div",
                { style: { flex: "1" } },
                el("strong", {}, lesson.title),
                el("div", { class: "muted small" }, lesson.goal),
                el("div", { class: "small", style: { fontWeight: "800", color: done ? "var(--ok-text)" : "var(--primary)" } }, starsText)
              )
            )
          );
        } else {
          list.append(
            el(
              "div",
              { class: "path-node path-node--locked", "aria-disabled": "true" },
              el("div", { class: "path-node__circle", "aria-hidden": "true" }, "🔒"),
              el(
                "div",
                { style: { flex: "1" } },
                el("strong", {}, lesson.title),
                el("div", { class: "muted small" }, unitUnlocked ? "Completa la lección anterior para abrirla" : "Completa A1 o cambia tu nivel a A2 en Ajustes")
              )
            )
          );
        }

        unitChainOpen = done;
        prevLessonDone = done;
      });

      unitSection.append(list);
      root.append(unitSection);
    }

    container.append(root);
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
