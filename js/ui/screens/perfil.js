/**
 * Pantalla #/perfil — Nombre, racha y mejor racha, XP, lecciones por idioma,
 * calendario de 30 días y accesos a Tienda, Amigos y Ajustes.
 */
import { clear, el } from "../dom.js";
import { deps } from "../deps.js";
import { mountMascot } from "../mascot.js";
import { getActiveDateSet } from "../session.js";

export async function render(container) {
  const st = deps.state.getState();
  const today = deps.dates.todayLocal();
  const activeDates = getActiveDateSet(deps.storage, st);

  const enCompleted = Object.values(st.progress.en ?? {}).filter((p) => (p?.stars ?? 0) > 0).length;
  const ptCompleted = Object.values(st.progress.pt ?? {}).filter((p) => (p?.stars ?? 0) > 0).length;

  clear(container);

  const mascotEl = el("div");
  mountMascot(mascotEl, {
    mood: "happy",
    equipped: st.inventory.equipped,
    size: 96,
  });

  const profileHeader = el(
    "section",
    { class: "card card--highlight row" },
    mascotEl,
    el(
      "div",
      { class: "stack-sm", style: { flex: "1" } },
      el("h1", { style: { color: "var(--text-on-dark)", marginBottom: "0" } }, st.profile.name || "Viajero"),
      el("span", { class: "small", style: { opacity: "0.9" } }, `Código: ${st.profile.friendCode} · Nivel ${st.settings.level}`),
      el("span", { class: "badge badge--sun", style: { alignSelf: "flex-start" } }, `🪙 ${st.coins} monedas`)
    )
  );

  const statsCard = el(
    "section",
    { class: "stats-grid", "aria-label": "Estadísticas principales" },
    el("div", { class: "stat-box" }, el("strong", {}, `${st.streak.current} 🔥`), el("span", { class: "muted small" }, "Racha actual")),
    el("div", { class: "stat-box" }, el("strong", {}, `${st.streak.best} 🏆`), el("span", { class: "muted small" }, "Mejor racha")),
    el("div", { class: "stat-box" }, el("strong", {}, `${st.xp.total}`), el("span", { class: "muted small" }, "XP total"))
  );

  const lessonsCard = el(
    "section",
    { class: "card stack-sm" },
    el("h2", {}, "Lecciones completadas"),
    el(
      "div",
      { class: "row-between" },
      el("span", {}, "🇺🇸 Inglés (EE. UU.)"),
      el("strong", {}, `${enCompleted} / 15`)
    ),
    el(
      "div",
      {
        class: "progress-bar",
        role: "progressbar",
        "aria-label": "Progreso en inglés",
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": Math.round((enCompleted / 15) * 100),
      },
      el("div", { class: "progress-bar__fill", style: { width: `${Math.round((enCompleted / 15) * 100)}%` } })
    ),
    el(
      "div",
      { class: "row-between", style: { marginTop: "6px" } },
      el("span", {}, "🇧🇷 Portugués (Brasil)"),
      el("strong", {}, `${ptCompleted} / 15`)
    ),
    el(
      "div",
      {
        class: "progress-bar",
        role: "progressbar",
        "aria-label": "Progreso en portugués",
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": Math.round((ptCompleted / 15) * 100),
      },
      el("div", { class: "progress-bar__fill", style: { width: `${Math.round((ptCompleted / 15) * 100)}%` } })
    )
  );

  // Calendario de últimos 30 días
  const calGrid = el("div", { class: "calendar-30", role: "grid", "aria-label": "Calendario de actividad de los últimos 30 días" });
  for (let offset = -29; offset <= 0; offset++) {
    const dayStr = deps.dates.addDays(today, offset);
    const dayNum = Number(dayStr.slice(8, 10));
    const active = activeDates.has(dayStr);
    const isToday = dayStr === today;
    calGrid.append(
      el(
        "div",
        {
          class: `cal-day ${active ? "cal-day--active" : ""} ${isToday ? "cal-day--today" : ""}`,
          title: `${dayStr}${active ? " · Practicado" : ""}`,
          "aria-label": `${dayStr}${active ? ", practicado" : ", sin práctica"}`,
        },
        String(dayNum)
      )
    );
  }

  const calCard = el(
    "section",
    { class: "card stack-sm" },
    el("div", { class: "row-between" }, el("h2", { style: { marginBottom: "0" } }, "Últimos 30 días"), el("span", { class: "muted small" }, `🧊 Protectores: ${st.streak.freezes}`)),
    calGrid
  );

  const navCards = el(
    "section",
    { class: "stack-sm" },
    el("a", { class: "btn btn--secondary btn--block", href: "#/tienda" }, "🛍️ Tienda y vestuario de Pico"),
    el("a", { class: "btn btn--outline btn--block", href: "#/amigos" }, "🏆 Amigos y podio semanal"),
    el("a", { class: "btn btn--outline btn--block", href: "#/ajustes" }, "⚙️ Ajustes y privacidad")
  );

  container.append(profileHeader, statsCard, lessonsCard, calCard, navCards);
}
