/**
 * Pantalla #/leccion/:lang/:id — Motor de lecciones con los 5 tipos de Step:
 * listen_repeat, speak_translate, choice, match, dialogue.
 * Cumple calificación por palabras, feedback con Modo Sin Filtro, teclado,
 * manejo de errores STT, máx. 3 intentos + "Saltar por ahora", y completeLesson una sola vez.
 */
import { clear, el, isSincereActive, showToast, STT_UNSUPPORTED_MSG } from "../dom.js";
import { deps } from "../deps.js";
import { mountMascot } from "../mascot.js";
import {
  createAudioControls,
  createFeedbackBubble,
  createMicIcon,
  createSincereQuickOffButton,
  createSttUnsupportedNotice,
  createWordResultsView,
} from "../components.js";
import { setLastLessonResult } from "../session.js";
import { navigate } from "../../router.js";

let activeDestroy = null;

export function destroy() {
  deps.stt?.abort();
  deps.tts?.stop();
  if (typeof activeDestroy === "function") activeDestroy();
  activeDestroy = null;
}

function buildExpectedList(text, accept) {
  const list = [];
  if (typeof text === "string" && text.trim()) list.push(text.trim());
  if (Array.isArray(accept)) {
    for (const item of accept) {
      if (typeof item === "string" && item.trim() && !list.includes(item.trim())) {
        list.push(item.trim());
      }
    }
  }
  return list.length ? list : [""];
}

function shuffleArray(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export async function render(container, { lang, id }) {
  let lesson;
  try {
    lesson = await deps.content.getLesson(lang, id);
  } catch (err) {
    if (!container.isConnected) return;
    clear(container);
    container.append(
      el(
        "div",
        { class: "card notice--error stack" },
        el("h1", {}, "Lección no disponible"),
        el("p", {}, err?.message || "No encontramos esta lección."),
        el("a", { class: "btn btn--primary", href: "#/ruta" }, "Volver a la Ruta")
      )
    );
    return;
  }

  if (!container.isConnected) return;

  let stepIndex = 0;
  let completed = false;
  let disposed = false;
  let keyboardMode = !deps.stt.isSTTSupported();
  let listening = false;
  const promptScores = [];
  const missedWordsSet = new Set();

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    listening = false;
    deps.stt?.abort();
    deps.tts?.stop();
    if (activeDestroy === cleanup) activeDestroy = null;
  };
  activeDestroy = cleanup;

  function finishLesson() {
    if (completed || disposed) return;
    completed = true;
    deps.stt.abort();
    deps.tts.stop();

    const avg = promptScores.length
      ? Math.round(promptScores.reduce((sum, n) => sum + n, 0) / promptScores.length)
      : 0;
    const scorePct = Math.max(0, Math.min(100, avg));
    const reward = deps.state.completeLesson(lang, id, scorePct, lesson.vocab ?? []);

    setLastLessonResult({
      lang,
      lessonId: id,
      lessonTitle: lesson.title,
      scorePct,
      ...reward,
      missedWords: [...missedWordsSet],
    });
    navigate("#/resultado");
  }

  function nextStep() {
    deps.stt.abort();
    deps.tts.stop();
    if (stepIndex + 1 < lesson.steps.length) {
      stepIndex++;
      paintStep();
    } else {
      finishLesson();
    }
  }

  function paintStep() {
    if (disposed || !container.isConnected) return;
    clear(container);
    deps.stt.abort();
    deps.tts.stop();
    listening = false;

    const st = deps.state.getState();
    const step = lesson.steps[stepIndex];
    const pct = Math.round(((stepIndex) / Math.max(1, lesson.steps.length)) * 100);

    const root = el("section", { class: "stack" });

    // Barra superior de lección + botón apagar Sin Filtro
    const sincereSlot = el("div");
    let currentBubble = null;
    let mascotCtrl = null;

    function refreshSincereQuickOff() {
      clear(sincereSlot);
      const latest = deps.state.getState();
      if (isSincereActive(latest)) {
        sincereSlot.append(
          createSincereQuickOffButton(() => {
            refreshSincereQuickOff();
            if (currentBubble && currentBubble.classList.contains("speech-bubble--roast")) {
              currentBubble.textContent = "Modo Sin Filtro apagado. Seguimos en modo amable.";
              currentBubble.classList.remove("speech-bubble--roast");
            }
            mascotCtrl?.setMood("happy");
            showToast("Modo Sin Filtro apagado");
          })
        );
      }
    }
    refreshSincereQuickOff();

    const topBar = el(
      "div",
      { class: "lesson-topbar" },
      el("a", { class: "btn btn--ghost btn--sm", href: "#/ruta", "aria-label": "Salir de la lección" }, "✕"),
      el(
        "div",
        {
          class: "progress-bar",
          style: { flex: "1" },
          role: "progressbar",
          "aria-label": "Progreso de la lección",
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": pct,
        },
        el("div", { class: "progress-bar__fill", style: { width: `${pct}%` } })
      ),
      el("span", { class: "muted small", style: { fontWeight: "800" } }, `${stepIndex + 1}/${lesson.steps.length}`)
    );

    const mascotRow = el("div", { class: "row", style: { alignItems: "center" } });
    const mascotEl = el("div");
    mascotCtrl = mountMascot(mascotEl, { mood: "happy", equipped: st.inventory.equipped, size: 84 });
    currentBubble = createFeedbackBubble({ text: `${lesson.title} · ¡Tú puedes!` });
    currentBubble.style.flex = "1";
    mascotRow.append(mascotEl, currentBubble);

    root.append(topBar, sincereSlot, mascotRow);

    function applyFeedback(event, { palabra, passed, isRoastEligible = true } = {}) {
      const latest = deps.state.getState();
      const sincere = isSincereActive(latest) && isRoastEligible;
      const fb = deps.feedback.getFeedback({
        sincere,
        event,
        vars: { palabra, nombre: latest.profile.name || undefined },
      });
      currentBubble.textContent = fb.text;
      currentBubble.className = "speech-bubble";
      if (sincere && (event === "wrong" || event === "silence" || event === "near")) {
        currentBubble.classList.add("speech-bubble--roast");
      } else if (passed) {
        currentBubble.classList.add("speech-bubble--ok");
      } else {
        currentBubble.classList.add("speech-bubble--miss");
      }
      mascotCtrl.setMood(fb.mood);
    }

    // Helper reutilizable para turnos hablados (listen_repeat, speak_translate, dialogue user)
    function mountSpokenWidget(host, { expected, revealAfterFailText, onDone }) {
      let attempts = 0;
      let done = false;
      const resultBox = el("div", { class: "stack-sm" });
      const errBox = el("div", { class: "stack-sm", "aria-live": "polite" });
      const controlsBox = el("div", { class: "stack-sm" });
      const actionBox = el("div", { class: "stack-sm" });

      const continueBtn = el(
        "button",
        {
          type: "button",
          class: "btn btn--primary btn--block",
          hidden: true,
          onClick: () => onDone(),
        },
        "Continuar →"
      );

      const skipBtn = el(
        "button",
        {
          type: "button",
          class: "btn btn--outline btn--block",
          hidden: true,
          onClick: () => {
            if (done) return;
            done = true;
            promptScores.push(0);
            for (const word of deps.grading.normalize(expected[0] ?? "", lang)) {
              missedWordsSet.add(word);
            }
            onDone();
          },
        },
        "Saltar por ahora"
      );

      actionBox.append(continueBtn, skipBtn);

      function handleGrade(heardList) {
        if (done || disposed) return;
        const graded = deps.grading.gradeUtterance(expected, heardList, lang);
        clear(resultBox);
        clear(errBox);

        const missed = graded.words.filter((w) => w.status === "miss");
        const near = graded.words.filter((w) => w.status === "near");
        for (const w of missed) missedWordsSet.add(w.text);

        resultBox.append(
          createWordResultsView(graded.words, lang),
          el("p", { class: "muted small" }, `Entendí: ${graded.bestHeard || "(silencio)"} · Precisión: ${graded.score}%`),
          el("p", { class: "muted small" }, "Toca cualquier palabra para escuchar cómo suena.")
        );

        if (graded.passed) {
          done = true;
          promptScores.push(graded.score);
          const ev = graded.score >= 95 ? "correct" : "near";
          applyFeedback(ev, { palabra: near[0]?.text, passed: true });
          continueBtn.hidden = false;
          skipBtn.hidden = true;
          clear(controlsBox);
        } else {
          attempts++;
          applyFeedback("wrong", { palabra: missed[0]?.text || near[0]?.text, passed: false });
          if (attempts >= 3) {
            if (revealAfterFailText) {
              resultBox.append(
                el("div", { class: "notice notice--info" }, `Respuesta modelo: ${revealAfterFailText}`)
              );
            }
            skipBtn.hidden = false;
          }
        }
      }

      function paintInputMode() {
        if (done) return;
        clear(controlsBox);

        if (!deps.stt.isSTTSupported() || keyboardMode) {
          if (!deps.stt.isSTTSupported()) {
            controlsBox.append(createSttUnsupportedNotice());
          }
          const input = el("input", {
            type: "text",
            class: "input",
            placeholder: lang === "pt" ? "Escribe tu respuesta en portugués…" : "Escribe tu respuesta en inglés…",
            autocomplete: "off",
            autocorrect: "off",
            spellcheck: "false",
          });
          const form = el(
            "form",
            {
              class: "stack-sm",
              onSubmit: (e) => {
                e.preventDefault();
                const val = input.value.trim();
                if (!val) return;
                handleGrade([val]);
                input.value = "";
              },
            },
            input,
            el("button", { type: "submit", class: "btn btn--secondary btn--block" }, "Comprobar respuesta")
          );
          controlsBox.append(form);
          if (deps.stt.isSTTSupported()) {
            controlsBox.append(
              el(
                "button",
                {
                  type: "button",
                  class: "btn btn--ghost btn--sm",
                  onClick: () => {
                    keyboardMode = false;
                    paintInputMode();
                  },
                },
                "🎙️ Volver al micrófono"
              )
            );
          }
          return;
        }

        const wave = el("div", { class: "wave-bars", "aria-hidden": "true" }, el("span"), el("span"), el("span"), el("span"), el("span"));
        const interimEl = el("p", { class: "muted small", style: { textAlign: "center", minHeight: "1.4em" } }, "Toca el micrófono para hablar");
        const micBtn = el(
          "button",
          {
            type: "button",
            class: "mic-btn",
            "aria-label": "Tocar para hablar",
            onClick: async () => {
              if (done) return;
              if (listening) {
                deps.stt.abort();
                return;
              }
              deps.tts.stop();
              clear(errBox);
              listening = true;
              micBtn.classList.add("mic-btn--listening");
              wave.classList.add("wave-bars--active");
              mascotCtrl.setMood("listening");
              interimEl.textContent = "Escuchando… habla ahora";

              try {
                const sttRes = await deps.stt.listen({
                  lang,
                  maxMs: 8000,
                  onInterim: (partial) => {
                    interimEl.textContent = partial || "Escuchando…";
                  },
                });
                const candidates = [sttRes.transcript, ...(Array.isArray(sttRes.alternatives) ? sttRes.alternatives : [])].filter(Boolean);
                handleGrade(candidates);
              } catch (err) {
                const code = err?.code;
                if (code === "unsupported") {
                  keyboardMode = true;
                  paintInputMode();
                  return;
                }
                if (code === "no-speech") {
                  applyFeedback("silence", { passed: false });
                  errBox.append(el("div", { class: "notice notice--warn" }, "No escuché voz. Acércate al micrófono e intenta de nuevo."));
                } else if (code === "not-allowed") {
                  mascotCtrl.setMood("sad");
                  errBox.append(
                    el(
                      "div",
                      { class: "notice notice--error stack-sm" },
                      el("strong", {}, "Permiso de micrófono denegado"),
                      el("p", { class: "small", style: { marginBottom: "0" } }, "Para activarlo: toca el ícono de candado/ajustes junto a la URL del navegador → Permisos → Micrófono → Permitir, y recarga. También puedes practicar escribiendo."),
                      el(
                        "button",
                        {
                          type: "button",
                          class: "btn btn--secondary btn--sm",
                          onClick: () => {
                            keyboardMode = true;
                            paintInputMode();
                          },
                        },
                        "⌨️ Continuar escribiendo con teclado"
                      )
                    )
                  );
                } else if (code === "network") {
                  mascotCtrl.setMood("sad");
                  errBox.append(el("div", { class: "notice notice--warn" }, "El reconocimiento de voz requiere conexión a internet. Puedes continuar usando el teclado sin conexión."));
                } else if (code === "timeout") {
                  mascotCtrl.setMood("sad");
                  errBox.append(el("div", { class: "notice notice--warn" }, "Se acabó el tiempo de escucha. Toca el micrófono otra vez o usa el teclado."));
                } else if (code === "aborted") {
                  interimEl.textContent = "Escucha detenida. Toca para intentar otra vez.";
                } else {
                  errBox.append(el("div", { class: "notice notice--warn" }, err?.message || "No pudimos captar tu audio. Intenta de nuevo o escribe."));
                }
              } finally {
                listening = false;
                micBtn.classList.remove("mic-btn--listening");
                wave.classList.remove("wave-bars--active");
                if (!done) interimEl.textContent = "Toca el micrófono para hablar";
              }
            },
          },
          createMicIcon(34)
        );

        controlsBox.append(
          el("div", { class: "mic-zone" }, micBtn, wave, interimEl),
          el(
            "button",
            {
              type: "button",
              class: "btn btn--ghost btn--block",
              onClick: () => {
                deps.stt.abort();
                keyboardMode = true;
                paintInputMode();
              },
            },
            "⌨️ No puedo hablar ahora"
          )
        );
      }

      host.append(resultBox, errBox, controlsBox, actionBox);
      paintInputMode();
    }

    const card = el("div", { class: "card stack" });

    if (step.type === "listen_repeat") {
      currentBubble.textContent = "Escucha con atención y repite en voz alta.";
      card.append(
        el("span", { class: "badge badge--accent" }, "Escucha y repite"),
        el("div", { class: "card card--warm stack-sm" }, el("strong", { style: { fontSize: "1.25rem" } }, step.text), el("span", { class: "muted" }, step.translation)),
        createAudioControls(step.text, lang)
      );
      if (st.settings.soundOn && deps.tts.isTTSSupported()) {
        deps.tts.speak(step.text, { lang }).catch(() => {});
      }
      mountSpokenWidget(card, {
        expected: buildExpectedList(step.text, step.accept),
        revealAfterFailText: step.text,
        onDone: nextStep,
      });
    } else if (step.type === "speak_translate") {
      currentBubble.textContent = "Tu turno: dilo en el idioma que estás aprendiendo.";
      card.append(
        el("span", { class: "badge badge--sun" }, "Traduce hablando"),
        el("div", { class: "card card--warm stack-sm" }, el("strong", { style: { fontSize: "1.2rem" } }, step.prompt))
      );
      // Mostrar hint si existe, SIN revelar step.answers antes del intento
      if (step.hint) {
        const hintEl = el("p", { class: "muted small", hidden: true }, `Pista: ${step.hint}`);
        const hintBtn = el(
          "button",
          {
            type: "button",
            class: "btn btn--outline btn--sm",
            onClick: () => {
              hintEl.hidden = !hintEl.hidden;
              hintBtn.textContent = hintEl.hidden ? "💡 Ver pista" : "💡 Ocultar pista";
            },
          },
          "💡 Ver pista"
        );
        card.append(hintBtn, hintEl);
      }
      mountSpokenWidget(card, {
        expected: Array.isArray(step.answers) && step.answers.length ? step.answers : [""],
        revealAfterFailText: step.answers?.[0],
        onDone: nextStep,
      });
    } else if (step.type === "choice") {
      currentBubble.textContent = "Elige la respuesta correcta.";
      card.append(el("span", { class: "badge badge--accent" }, "Elige la opción"), el("h2", {}, step.question));
      if (step.audio) {
        card.append(createAudioControls(step.audio, lang));
        if (st.settings.soundOn && deps.tts.isTTSSupported()) {
          deps.tts.speak(step.audio, { lang }).catch(() => {});
        }
      }
      let answered = false;
      const continueBtn = el("button", { type: "button", class: "btn btn--primary btn--block", hidden: true, onClick: nextStep }, "Continuar →");
      const opts = el("div", { class: "option-grid" });
      step.options.forEach((opt, idx) => {
        const btn = el(
          "button",
          {
            type: "button",
            class: "option-btn",
            onClick: () => {
              if (answered) return;
              answered = true;
              const ok = idx === step.correct;
              promptScores.push(ok ? 100 : 0);
              btn.classList.add(ok ? "option-btn--ok" : "option-btn--miss");
              if (!ok) {
                const rightBtn = opts.children[step.correct];
                if (rightBtn) rightBtn.classList.add("option-btn--ok");
                if (step.audio) missedWordsSet.add(step.audio);
              }
              applyFeedback(ok ? "correct" : "wrong", { palabra: step.audio || step.options[step.correct], passed: ok });
              continueBtn.hidden = false;
            },
          },
          opt
        );
        opts.append(btn);
      });
      card.append(opts, continueBtn);
    } else if (step.type === "match") {
      currentBubble.textContent = "Une cada expresión con su traducción.";
      card.append(el("span", { class: "badge badge--sun" }, "Empareja"));

      const leftItems = step.pairs.map(([term, translation], i) => ({ id: i, term, translation }));
      const rightItems = shuffleArray(leftItems.map((p) => ({ id: p.id, translation: p.translation })));
      let selectedLeft = null;
      let mistakes = 0;
      const matchedIds = new Set();

      const continueBtn = el("button", { type: "button", class: "btn btn--primary btn--block", hidden: true, onClick: nextStep }, "Continuar →");
      const cols = el("div", { class: "match-columns" });
      const leftCol = el("div", { class: "stack-sm" });
      const rightCol = el("div", { class: "stack-sm" });

      function repaintMatch() {
        clear(leftCol);
        clear(rightCol);
        for (const item of leftItems) {
          const isDone = matchedIds.has(item.id);
          const isSel = selectedLeft === item.id;
          leftCol.append(
            el(
              "button",
              {
                type: "button",
                class: `option-btn ${isDone ? "option-btn--ok" : isSel ? "option-btn--selected" : ""}`,
                disabled: isDone,
                onClick: () => {
                  selectedLeft = item.id;
                  if (deps.tts.isTTSSupported()) {
                    deps.tts.stop();
                    deps.tts.speak(item.term, { lang }).catch(() => {});
                  }
                  repaintMatch();
                },
              },
              isDone ? `✓ ${item.term}` : item.term
            )
          );
        }
        for (const item of rightItems) {
          const isDone = matchedIds.has(item.id);
          rightCol.append(
            el(
              "button",
              {
                type: "button",
                class: `option-btn ${isDone ? "option-btn--ok" : ""}`,
                disabled: isDone,
                onClick: () => {
                  if (selectedLeft === null) return;
                  if (selectedLeft === item.id) {
                    matchedIds.add(item.id);
                    selectedLeft = null;
                    if (matchedIds.size === leftItems.length) {
                      const score = Math.max(40, 100 - mistakes * 20);
                      promptScores.push(score);
                      applyFeedback(mistakes === 0 ? "correct" : "near", { passed: true });
                      continueBtn.hidden = false;
                    } else {
                      mascotCtrl.setMood("happy");
                    }
                  } else {
                    mistakes++;
                    const wrongTerm = leftItems.find((x) => x.id === selectedLeft)?.term;
                    if (wrongTerm) missedWordsSet.add(wrongTerm);
                    selectedLeft = null;
                    applyFeedback("wrong", { palabra: wrongTerm, passed: false });
                  }
                  repaintMatch();
                },
              },
              isDone ? `✓ ${item.translation}` : item.translation
            )
          );
        }
      }

      cols.append(leftCol, rightCol);
      card.append(cols, continueBtn);
      repaintMatch();
    } else if (step.type === "dialogue") {
      card.append(el("span", { class: "badge badge--accent" }, "Mini-diálogo"));
      const logEl = el("div", { class: "dialogue-log" });
      const turnZone = el("div", { class: "stack" });
      card.append(logEl, turnZone);

      let lineIdx = 0;

      function runDialogueTurn() {
        if (disposed) return;
        clear(turnZone);
        if (lineIdx >= step.lines.length) {
          nextStep();
          return;
        }
        const line = step.lines[lineIdx];
        if (line.who === "tutor") {
          currentBubble.textContent = "Escucha lo que dice Pico:";
          const lineBox = el(
            "div",
            { class: "dialogue-line dialogue-line--tutor stack-sm" },
            el("strong", {}, `Pico: ${line.text}`),
            el("span", { class: "muted small" }, line.translation),
            createAudioControls(line.text, lang, { compact: true })
          );
          logEl.append(lineBox);
          if (st.settings.soundOn && deps.tts.isTTSSupported()) {
            deps.tts.speak(line.text, { lang }).catch(() => {});
          }
          const hasNextUser = step.lines[lineIdx + 1]?.who === "user";
          turnZone.append(
            el(
              "button",
              {
                type: "button",
                class: "btn btn--primary btn--block",
                onClick: () => {
                  lineIdx++;
                  runDialogueTurn();
                },
              },
              hasNextUser ? "Responder ahora →" : "Continuar →"
            )
          );
        } else {
          currentBubble.textContent = "Ahora es tu turno en el diálogo.";
          turnZone.append(
            el(
              "div",
              { class: "card card--warm stack-sm" },
              el("span", { class: "badge badge--sun" }, "Tu turno"),
              el("strong", { style: { fontSize: "1.1rem" } }, line.text),
              el("span", { class: "muted small" }, line.translation),
              createAudioControls(line.text, lang, { compact: true })
            )
          );
          mountSpokenWidget(turnZone, {
            expected: buildExpectedList(line.text, line.accept),
            revealAfterFailText: line.text,
            onDone: () => {
              logEl.append(
                el("div", { class: "dialogue-line dialogue-line--user" }, el("strong", {}, `Tú: ${line.text}`))
              );
              lineIdx++;
              runDialogueTurn();
            },
          });
        }
      }

      runDialogueTurn();
    }

    root.append(card);
    container.append(root);
  }

  paintStep();
  return cleanup;
}
