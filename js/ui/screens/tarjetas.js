/**
 * Pantalla #/tarjetas — Repaso espaciado (SRS Leitner).
 * Audio, decir en voz alta o voltear, "La sabía"/"No la sabía" -> srs.review,
 * +2 monedas con addCoins una sola vez al terminar la sesión. Maneja lista vacía.
 */
import { clear, el, langFlag, langLabel, showToast } from "../dom.js";
import { deps } from "../deps.js";
import { mountMascot } from "../mascot.js";
import { createAudioControls, createMicIcon, createWordResultsView } from "../components.js";

let unsubSettings = null;

export function destroy() {
  deps.stt?.abort();
  deps.tts?.stop();
  if (typeof unsubSettings === "function") unsubSettings();
  unsubSettings = null;
}

export async function render(container) {
  destroy();

  const st = deps.state.getState();
  const lang = st.settings.targetLang;
  const queue = deps.srs.dueCards(lang);

  unsubSettings = deps.bus.on("settings:changed", () => {
    render(container);
  });

  clear(container);

  if (queue.length === 0) {
    const mascotEl = el("div", { style: { display: "flex", justifyContent: "center" } });
    mountMascot(mascotEl, { mood: "happy", equipped: st.inventory.equipped, size: 120 });
    container.append(
      el(
        "section",
        { class: "card stack", style: { textAlign: "center" } },
        mascotEl,
        el("h1", {}, "¡Tarjetas al día!"),
        el("p", { class: "muted" }, `No tienes tarjetas vencidas en ${langLabel(lang)} por hoy. Completa lecciones en la Ruta para sumar nuevas palabras.`),
        el("a", { class: "btn btn--primary btn--block", href: "#/ruta" }, "Ir a la Ruta"),
        el("a", { class: "btn btn--outline btn--block", href: "#/inicio" }, "Volver al Inicio")
      )
    );
    return;
  }

  let idx = 0;
  let flipped = false;
  let knownCount = 0;
  let rewarded = false;
  let speechResult = null;

  function answerCard(knew) {
    deps.stt.abort();
    deps.tts.stop();
    const card = queue[idx];
    deps.srs.review(card.cardId, knew);
    if (knew) knownCount++;
    idx++;
    flipped = false;
    speechResult = null;
    paint();
  }

  function paint() {
    clear(container);
    if (idx >= queue.length) {
      if (!rewarded) {
        rewarded = true;
        deps.state.addCoins(2, "flashcards");
      }
      const mascotEl = el("div", { style: { display: "flex", justifyContent: "center" } });
      mountMascot(mascotEl, { mood: "happy", equipped: deps.state.getState().inventory.equipped, size: 120 });
      container.append(
        el(
          "section",
          { class: "card stack", style: { textAlign: "center" } },
          mascotEl,
          el("h1", {}, "¡Repaso completado!"),
          el("p", { class: "muted" }, `Repasaste ${queue.length} tarjetas (${knownCount} recordadas).`),
          el("div", { class: "badge badge--sun", style: { alignSelf: "center", fontSize: "1.05rem", padding: "8px 16px" } }, "+2 🪙 monedas ganadas"),
          el("a", { class: "btn btn--primary btn--block", href: "#/inicio" }, "Volver al Inicio")
        )
      );
      return;
    }

    const card = queue[idx];
    const pct = Math.round((idx / queue.length) * 100);

    const cardBox = el(
      "div",
      { class: "flashcard" },
      el("span", { class: "badge badge--sun" }, `Caja ${card.box}/5 · ${langFlag(lang)}`),
      el("h2", { style: { fontSize: "1.6rem", marginBottom: "0" } }, card.front),
      createAudioControls(card.front, lang, { compact: true }),
      flipped
        ? el("div", { class: "card card--warm", style: { width: "100%" } }, el("strong", { style: { fontSize: "1.2rem" } }, card.back))
        : el(
            "button",
            {
              type: "button",
              class: "btn btn--outline",
              onClick: () => {
                flipped = true;
                paint();
              },
            },
            "🔄 Voltear para ver significado"
          )
    );

    const speakZone = el("div", { class: "stack-sm", style: { alignItems: "center" } });
    if (speechResult) {
      speakZone.append(
        createWordResultsView(speechResult.words, lang),
        el("p", { class: "muted small" }, `Entendí: ${speechResult.bestHeard || "(nada)"} · ${speechResult.score}%`)
      );
    }
    if (deps.stt.isSTTSupported() && !flipped) {
      const micBtn = el(
        "button",
        {
          type: "button",
          class: "btn btn--secondary",
          onClick: async () => {
            try {
              const res = await deps.stt.listen({ lang, maxMs: 6000 });
              speechResult = deps.grading.gradeUtterance([card.front], [res.transcript, ...(res.alternatives ?? [])], lang);
              flipped = true;
              paint();
            } catch (err) {
              showToast(err?.message || "No se pudo escuchar. Voltea la tarjeta para repasar.");
            }
          },
        },
        createMicIcon(20),
        "Decir en voz alta"
      );
      speakZone.append(micBtn);
    }

    const reviewButtons = el(
      "div",
      { class: "row", style: { width: "100%" } },
      el("button", { type: "button", class: "btn btn--danger", style: { flex: "1" }, onClick: () => answerCard(false) }, "✗ No la sabía"),
      el("button", { type: "button", class: "btn btn--secondary", style: { flex: "1" }, onClick: () => answerCard(true) }, "✓ La sabía")
    );

    container.append(
      el(
        "section",
        { class: "stack" },
        el(
          "div",
          { class: "row-between" },
          el("h1", { style: { fontSize: "1.25rem", marginBottom: "0" } }, "Repaso de tarjetas"),
          el("span", { class: "badge badge--accent" }, `${idx + 1}/${queue.length}`)
        ),
        el(
          "div",
          {
            class: "progress-bar",
            role: "progressbar",
            "aria-label": "Progreso del repaso de tarjetas",
            "aria-valuemin": 0,
            "aria-valuemax": 100,
            "aria-valuenow": pct,
          },
          el("div", { class: "progress-bar__fill", style: { width: `${pct}%` } })
        ),
        cardBox,
        speakZone,
        flipped ? reviewButtons : el("p", { class: "muted small", style: { textAlign: "center" } }, "Di la palabra o voltea la tarjeta para calificarla.")
      )
    );
  }

  paint();
}
