/**
 * Pantalla #/bienvenida — Onboarding (~2 min).
 * Flujo: nombre -> idioma -> motivo -> nivel (mini-test 2 choice + 2 listen_repeat si no es "nada")
 * -> minutos diarios -> prueba de micrófono -> guarda profile/onboardingDone y settings -> #/inicio.
 */
import { clear, el, showToast, STT_UNSUPPORTED_MSG } from "../dom.js";
import { deps } from "../deps.js";
import { mountMascot } from "../mascot.js";
import { createAudioControls, createMicIcon, createWordResultsView } from "../components.js";
import { consumePendingRoute } from "../session.js";
import { navigate } from "../../router.js";

const GOALS = [
  { id: "viaje", label: "✈️ Viajar sin trabarme" },
  { id: "trabajo", label: "💼 Crecer en el trabajo" },
  { id: "estudios", label: "🎓 Estudios y exámenes" },
  { id: "conversar", label: "💬 Conversar con confianza" },
  { id: "diversion", label: "🎶 Diversión y cultura" },
];

const PLACEMENT_ITEMS = {
  en: [
    {
      type: "choice",
      question: "¿Cuál es la mejor respuesta a «How have you been?»",
      options: ["I've been great, thanks!", "I am twenty years.", "Tomorrow morning."],
      correct: 0,
    },
    {
      type: "choice",
      question: "Elige la frase correcta para hablar de un plan:",
      options: ["I going to travel next week.", "I'm going to travel next week.", "I am go travel next week."],
      correct: 1,
    },
    {
      type: "listen_repeat",
      text: "Could I have the menu, please?",
      translation: "¿Me podría dar el menú, por favor?",
      accept: ["Can I have the menu, please?"],
    },
    {
      type: "listen_repeat",
      text: "Where is the boarding gate?",
      translation: "¿Dónde está la puerta de embarque?",
      accept: [],
    },
  ],
  pt: [
    {
      type: "choice",
      question: "¿Cómo pides la cuenta con cortesía en Brasil?",
      options: ["A conta, por favor.", "Muito prazer hoje.", "Onde fica o trem?"],
      correct: 0,
    },
    {
      type: "choice",
      question: "Elige la forma correcta para hablar de un plan:",
      options: ["Eu vou viajar no fim de semana.", "Eu ir viajar amanhã.", "Eu viajar ontem."],
      correct: 0,
    },
    {
      type: "listen_repeat",
      text: "Eu gostaria de um café com leite.",
      translation: "Me gustaría un café con leche.",
      accept: ["Queria um café com leite."],
    },
    {
      type: "listen_repeat",
      text: "Onde fica a estação de metrô?",
      translation: "¿Dónde queda la estación de metro?",
      accept: [],
    },
  ],
};

let activeCleanup = null;

export function destroy() {
  deps.stt?.abort();
  deps.tts?.stop();
  if (typeof activeCleanup === "function") activeCleanup();
  activeCleanup = null;
}

export async function render(container) {
  const initial = deps.state.getState();
  const draft = {
    name: initial.profile.name || "",
    targetLang: initial.settings.targetLang || "en",
    goal: initial.settings.goal || "conversar",
    level: initial.settings.level || "A1",
    dailyMinutes: initial.settings.dailyMinutes || 10,
    wantsPlacement: false,
  };

  let step = 0; // 0: nombre, 1: idioma, 2: motivo, 3: nivel, 4: mini-test (opcional), 5: minutos, 6: microfono
  let placementIdx = 0;
  let placementHits = 0;
  let placementAnswered = false;
  let listening = false;
  let micTested = false;
  let lastMicResult = null;
  let keyboardFallback = !deps.stt.isSTTSupported();

  activeCleanup = () => {
    listening = false;
  };

  function getProgressPct() {
    const total = draft.wantsPlacement ? 7 : 6;
    const visual = !draft.wantsPlacement && step >= 5 ? step - 1 : step;
    return Math.round(((visual + 1) / total) * 100);
  }

  function finishOnboarding() {
    const cleanName = (draft.name || "Viajero").trim().slice(0, 20) || "Viajero";
    deps.state.update((st) => {
      st.profile.name = cleanName;
      st.onboardingDone = true;
    });
    deps.state.setSettings({
      targetLang: draft.targetLang,
      goal: draft.goal,
      level: draft.level,
      dailyMinutes: draft.dailyMinutes,
    });
    showToast(`¡Bienvenido a Lorito, ${cleanName}!`);
    const pending = consumePendingRoute();
    navigate(pending || "#/inicio");
  }

  function paint() {
    clear(container);
    deps.stt.abort();
    deps.tts.stop();
    listening = false;

    const root = el("section", { class: "stack" });
    const progress = el(
      "div",
      {
        class: "progress-bar",
        role: "progressbar",
        "aria-label": "Progreso del cuestionario de bienvenida",
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": getProgressPct(),
      },
      el("div", { class: "progress-bar__fill", style: { width: `${getProgressPct()}%` } })
    );

    const mascotBox = el("div", { style: { display: "flex", justifyContent: "center" } });
    const mascot = mountMascot(mascotBox, { mood: step === 6 ? "listening" : "happy", size: 116 });

    root.append(progress, mascotBox);

    if (step === 0) {
      const nameInput = el("input", {
        id: "ob-name",
        type: "text",
        class: "input",
        maxlength: 20,
        placeholder: "Ej. Camila, Diego…",
        value: draft.name,
        autocomplete: "given-name",
      });
      const form = el(
        "form",
        {
          class: "card stack",
          onSubmit: (e) => {
            e.preventDefault();
            const val = nameInput.value.trim();
            if (!val) {
              showToast("Escribe tu nombre para que Pico te salude.");
              nameInput.focus();
              return;
            }
            draft.name = val.slice(0, 20);
            step = 1;
            paint();
          },
        },
        el("h1", {}, "¡Hola! Soy Pico 🦜"),
        el("p", { class: "muted" }, "En Lorito vas a aprender inglés o portugués hablando sin miedo. ¿Cómo te llamas?"),
        el("div", { class: "field" }, el("label", { for: "ob-name" }, "Tu nombre o apodo"), nameInput),
        el("button", { type: "submit", class: "btn btn--primary btn--block" }, "Continuar")
      );
      root.append(form);
    } else if (step === 1) {
      const card = el(
        "div",
        { class: "card stack" },
        el("h1", {}, `Mucho gusto, ${draft.name}`),
        el("p", { class: "muted" }, "¿Qué idioma quieres practicar primero? (Luego puedes cambiar en cualquier momento)."),
        ...[
          { id: "en", label: "🇺🇸 Inglés (Estados Unidos)", desc: "Viajes, trabajo y conversación diaria" },
          { id: "pt", label: "🇧🇷 Portugués (Brasil)", desc: "Brasileño natural para viajar y charlar" },
        ].map((opt) =>
          el(
            "button",
            {
              type: "button",
              class: `option-btn ${draft.targetLang === opt.id ? "option-btn--selected" : ""}`,
              onClick: () => {
                draft.targetLang = opt.id;
                step = 2;
                paint();
              },
            },
            el("span", {}, el("strong", {}, opt.label), el("div", { class: "muted small" }, opt.desc)),
            el("span", { "aria-hidden": "true" }, "→")
          )
        ),
        el("button", { type: "button", class: "btn btn--ghost", onClick: () => { step = 0; paint(); } }, "← Atrás")
      );
      root.append(card);
    } else if (step === 2) {
      const card = el(
        "div",
        { class: "card stack" },
        el("h1", {}, "¿Cuál es tu motivo principal?"),
        el("p", { class: "muted" }, "Así adaptamos tu experiencia desde el día uno."),
        ...GOALS.map((g) =>
          el(
            "button",
            {
              type: "button",
              class: `option-btn ${draft.goal === g.id ? "option-btn--selected" : ""}`,
              onClick: () => {
                draft.goal = g.id;
                step = 3;
                paint();
              },
            },
            el("span", {}, g.label),
            el("span", { "aria-hidden": "true" }, "→")
          )
        ),
        el("button", { type: "button", class: "btn btn--ghost", onClick: () => { step = 1; paint(); } }, "← Atrás")
      );
      root.append(card);
    } else if (step === 3) {
      const card = el(
        "div",
        { class: "card stack" },
        el("h1", {}, "¿Cuál es tu nivel actual?"),
        el("p", { class: "muted" }, "Si ya tienes base, te hacemos un mini-test de 4 preguntas (2 de opción y 2 habladas) para ver si abrimos A2."),
        el(
          "button",
          {
            type: "button",
            class: "option-btn",
            onClick: () => {
              draft.wantsPlacement = false;
              draft.level = "A1";
              step = 5;
              paint();
            },
          },
          el("span", {}, el("strong", {}, "🌱 Nada o casi nada"), el("div", { class: "muted small" }, "Empezar desde nivel A1")),
          el("span", { "aria-hidden": "true" }, "→")
        ),
        el(
          "button",
          {
            type: "button",
            class: "option-btn",
            onClick: () => {
              draft.wantsPlacement = true;
              placementIdx = 0;
              placementHits = 0;
              placementAnswered = false;
              step = 4;
              paint();
            },
          },
          el("span", {}, el("strong", {}, "🚀 Ya sé algo"), el("div", { class: "muted small" }, "Hacer mini-test rápido (4 retos)")),
          el("span", { "aria-hidden": "true" }, "→")
        ),
        el("button", { type: "button", class: "btn btn--ghost", onClick: () => { step = 2; paint(); } }, "← Atrás")
      );
      root.append(card);
    } else if (step === 4) {
      const items = PLACEMENT_ITEMS[draft.targetLang] ?? PLACEMENT_ITEMS.en;
      const item = items[placementIdx];
      const card = el("div", { class: "card stack" });
      card.append(
        el("div", { class: "row-between" }, el("span", { class: "badge badge--accent" }, `Mini-test ${placementIdx + 1}/${items.length}`), el("span", { class: "muted small" }, `Aciertos: ${placementHits}`))
      );

      const feedbackArea = el("div", { class: "stack-sm", "aria-live": "polite" });

      const advanceBtn = el(
        "button",
        {
          type: "button",
          class: "btn btn--primary btn--block",
          hidden: true,
          onClick: () => {
            if (placementIdx + 1 < items.length) {
              placementIdx++;
              placementAnswered = false;
              paint();
            } else {
              draft.level = placementHits >= 3 ? "A2" : "A1";
              showToast(`Nivel sugerido: ${draft.level} (${placementHits}/4 aciertos)`);
              step = 5;
              paint();
            }
          },
        },
        placementIdx + 1 < items.length ? "Siguiente reto" : "Ver mi nivel"
      );

      if (item.type === "choice") {
        card.append(el("h2", {}, item.question));
        const optsWrap = el("div", { class: "option-grid" });
        item.options.forEach((opt, idx) => {
          const btn = el(
            "button",
            {
              type: "button",
              class: "option-btn",
              onClick: () => {
                if (placementAnswered) return;
                placementAnswered = true;
                const ok = idx === item.correct;
                if (ok) placementHits++;
                btn.classList.add(ok ? "option-btn--ok" : "option-btn--miss");
                mascot.setMood(ok ? "happy" : "sad");
                feedbackArea.append(
                  el("div", { class: `speech-bubble ${ok ? "speech-bubble--ok" : "speech-bubble--miss"}` }, ok ? "¡Correcto!" : `La respuesta era: ${item.options[item.correct]}`)
                );
                advanceBtn.hidden = false;
              },
            },
            opt
          );
          optsWrap.append(btn);
        });
        card.append(optsWrap, feedbackArea, advanceBtn);
      } else {
        card.append(
          el("h2", {}, "Escucha y repite en voz alta"),
          el("div", { class: "card card--warm stack-sm" }, el("strong", { style: { fontSize: "1.1rem" } }, item.text), el("span", { class: "muted small" }, item.translation)),
          createAudioControls(item.text, draft.targetLang)
        );

        const expected = [item.text, ...(item.accept ?? [])];
        const evaluate = (heardList) => {
          if (placementAnswered) return;
          placementAnswered = true;
          const res = deps.grading.gradeUtterance(expected, heardList, draft.targetLang);
          if (res.passed) placementHits++;
          mascot.setMood(res.passed ? "happy" : "sad");
          clear(feedbackArea);
          feedbackArea.append(
            createWordResultsView(res.words, draft.targetLang),
            el("p", { class: "muted small" }, `Entendí: ${res.bestHeard || "(nada)"} · ${res.score}%`)
          );
          advanceBtn.hidden = false;
        };

        if (deps.stt.isSTTSupported() && !keyboardFallback) {
          const interimEl = el("p", { class: "muted small", style: { textAlign: "center" } }, "Toca el micrófono y di la frase.");
          const micBtn = el(
            "button",
            {
              type: "button",
              class: "mic-btn",
              "aria-label": "Grabar respuesta del mini-test",
              onClick: async () => {
                if (listening || placementAnswered) return;
                listening = true;
                micBtn.classList.add("mic-btn--listening");
                mascot.setMood("listening");
                interimEl.textContent = "Escuchando…";
                try {
                  const res = await deps.stt.listen({
                    lang: draft.targetLang,
                    maxMs: 8000,
                    onInterim: (t) => { interimEl.textContent = t; },
                  });
                  evaluate([res.transcript, ...(res.alternatives ?? [])]);
                } catch (err) {
                  if (err?.code === "unsupported") {
                    keyboardFallback = true;
                    paint();
                    return;
                  }
                  interimEl.textContent = err?.message || "No se pudo escuchar. Puedes usar el teclado.";
                } finally {
                  listening = false;
                  micBtn.classList.remove("mic-btn--listening");
                }
              },
            },
            createMicIcon(32)
          );
          card.append(
            el("div", { class: "mic-zone" }, micBtn, interimEl),
            el("button", { type: "button", class: "btn btn--ghost btn--sm", onClick: () => { keyboardFallback = true; paint(); } }, "No puedo hablar ahora (escribir)")
          );
        } else {
          const txt = el("input", { type: "text", class: "input", placeholder: "Escribe la frase en el idioma meta…" });
          const form = el(
            "form",
            {
              class: "stack-sm",
              onSubmit: (e) => {
                e.preventDefault();
                if (!txt.value.trim()) return;
                evaluate([txt.value.trim()]);
              },
            },
            !deps.stt.isSTTSupported() ? el("div", { class: "notice notice--info small" }, STT_UNSUPPORTED_MSG) : null,
            txt,
            el("button", { type: "submit", class: "btn btn--secondary" }, "Comprobar")
          );
          card.append(form);
        }
        card.append(feedbackArea, advanceBtn);
      }

      root.append(card);
    } else if (step === 5) {
      const card = el(
        "div",
        { class: "card stack" },
        el("h1", {}, "¿Cuántos minutos al día?"),
        draft.wantsPlacement
          ? el("div", { class: "notice notice--info" }, `Resultado del mini-test: empezarás en nivel ${draft.level}.`)
          : null,
        el("p", { class: "muted" }, "Con 5 a 10 minutos diarios ya mantienes tu racha viva."),
        ...[5, 10, 15, 20].map((min) =>
          el(
            "button",
            {
              type: "button",
              class: `option-btn ${draft.dailyMinutes === min ? "option-btn--selected" : ""}`,
              onClick: () => {
                draft.dailyMinutes = min;
                step = 6;
                paint();
              },
            },
            el("span", {}, `${min} minutos al día`),
            el("span", { class: "badge badge--sun" }, min === 5 ? "Suave" : min === 10 ? "Ideal" : min === 15 ? "Serio" : "Intenso")
          )
        ),
        el("button", { type: "button", class: "btn btn--ghost", onClick: () => { step = 3; paint(); } }, "← Atrás")
      );
      root.append(card);
    } else if (step === 6) {
      const testWord = draft.targetLang === "pt" ? "Olá!" : "Hello!";
      const sttOk = deps.stt.isSTTSupported();
      const card = el("div", { class: "card stack" });
      card.append(el("h1", {}, "Prueba tu micrófono"));

      if (sttOk) {
        const statusEl = el("div", { class: "stack-sm", "aria-live": "polite" });
        if (lastMicResult) {
          statusEl.append(
            createWordResultsView(lastMicResult.words, draft.targetLang),
            el("p", { class: "muted small" }, `Entendí: ${lastMicResult.bestHeard || "(nada)"}`)
          );
        }
        const interimEl = el("p", { class: "muted small", style: { textAlign: "center" } }, `Toca el micrófono y di «${testWord}»`);
        const micBtn = el(
          "button",
          {
            type: "button",
            class: "mic-btn",
            "aria-label": `Probar micrófono diciendo ${testWord}`,
            onClick: async () => {
              if (listening) return;
              listening = true;
              micBtn.classList.add("mic-btn--listening");
              mascot.setMood("listening");
              interimEl.textContent = "Escuchando…";
              try {
                const res = await deps.stt.listen({
                  lang: draft.targetLang,
                  maxMs: 6000,
                  onInterim: (t) => { interimEl.textContent = t; },
                });
                const graded = deps.grading.gradeUtterance([testWord, draft.targetLang === "pt" ? "Oi" : "Hi"], [res.transcript, ...(res.alternatives ?? [])], draft.targetLang);
                lastMicResult = graded;
                micTested = true;
                mascot.setMood(graded.passed ? "happy" : "sad");
                paint();
              } catch (err) {
                mascot.setMood("sad");
                clear(statusEl);
                const msg = err?.code === "not-allowed"
                  ? "No diste permiso al micrófono. Actívalo en el candado de la barra de direcciones o practica con el teclado."
                  : (err?.message || "No se pudo probar el micrófono ahora. Igual puedes empezar y usar teclado.");
                statusEl.append(el("div", { class: "notice notice--warn" }, msg));
              } finally {
                listening = false;
                micBtn.classList.remove("mic-btn--listening");
              }
            },
          },
          createMicIcon(32)
        );
        card.append(
          el("p", { class: "muted" }, `Di «${testWord}» en voz alta para comprobar que te escucho bien.`),
          createAudioControls(testWord, draft.targetLang, { compact: true }),
          el("div", { class: "mic-zone" }, micBtn, interimEl),
          statusEl
        );
      } else {
        card.append(
          el("div", { class: "notice notice--info" }, STT_UNSUPPORTED_MSG),
          el("p", { class: "muted small" }, "Para practicar hablando con micrófono, te recomendamos abrir Lorito en Google Chrome o Safari actualizado.")
        );
      }

      card.append(
        el("p", { class: "muted small" }, "Dato curioso: si tienes 18 años o más, después puedes activar el Modo Sin Filtro en Ajustes para que Pico te corrija con humor peruano picante."),
        el("button", { type: "button", class: "btn btn--primary btn--block", onClick: finishOnboarding }, micTested ? "¡Empezar a aprender!" : "Empezar ahora"),
        el("button", { type: "button", class: "btn btn--ghost", onClick: () => { step = 5; paint(); } }, "← Atrás")
      );
      root.append(card);
    }

    container.append(root);
  }

  paint();
}
