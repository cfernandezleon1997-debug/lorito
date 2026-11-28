/**
 * Pantallas #/juegos y #/juegos/:tipo — Rayo (match 60 s), Oído fino (listen),
 * Arma la frase (order + decirla). Solo vocabulario de lecciones completadas (mín. 8).
 * Otorga 1–5 monedas con addCoins una sola vez al terminar la partida.
 */
import { clear, el, langFlag, langLabel, showToast } from "../dom.js";
import { deps } from "../deps.js";
import { createAudioControls, createMicIcon, createSttUnsupportedNotice, createWordResultsView } from "../components.js";

let activeCleanup = null;
let unsubSettings = null;

export function destroy() {
  deps.stt?.abort();
  deps.tts?.stop();
  if (typeof activeCleanup === "function") activeCleanup();
  activeCleanup = null;
  if (typeof unsubSettings === "function") unsubSettings();
  unsubSettings = null;
}

async function loadCompletedVocab(lang) {
  const st = deps.state.getState();
  const prog = st.progress[lang] ?? {};
  const completedIds = Object.entries(prog)
    .filter(([, rec]) => (rec?.stars ?? 0) > 0)
    .map(([lessonId]) => lessonId);

  const lessons = await Promise.all(
    completedIds.map((lessonId) => deps.content.getLesson(lang, lessonId).catch(() => null))
  );
  const byId = new Map();
  for (const lesson of lessons) {
    if (!lesson?.vocab) continue;
    for (const v of lesson.vocab) {
      if (v?.id && !byId.has(v.id)) byId.set(v.id, v);
    }
  }
  return [...byId.values()];
}

function calcCoins(ratio) {
  return Math.max(1, Math.min(5, Math.round(1 + ratio * 4)));
}

export async function render(container, { tipo } = {}) {
  const st = deps.state.getState();
  const lang = st.settings.targetLang;
  const vocab = await loadCompletedVocab(lang);
  if (!container.isConnected) return;

  let disposed = false;
  let localTimerCleanup = null;
  const unsub = deps.bus.on("settings:changed", () => {
    if (!disposed && container.isConnected) render(container, { tipo });
  });
  const cleanup = () => {
    disposed = true;
    deps.stt?.abort();
    deps.tts?.stop();
    if (typeof localTimerCleanup === "function") localTimerCleanup();
    localTimerCleanup = null;
    unsub();
    if (unsubSettings === cleanup) unsubSettings = null;
  };
  unsubSettings = cleanup;

  clear(container);

  if (vocab.length < 8) {
    container.append(
      el(
        "section",
        { class: "card stack", style: { textAlign: "center" } },
        el("h1", {}, "Juegos rápidos"),
        el("span", { class: "badge badge--sun", style: { alignSelf: "center" } }, `${vocab.length}/8 palabras desbloqueadas (${langFlag(lang)})`),
        el("p", { class: "muted" }, "Los juegos usan solo vocabulario de tus lecciones completadas. Completa al menos 2 lecciones (mínimo 8 palabras) para jugar."),
        el("a", { class: "btn btn--primary btn--block", href: "#/ruta" }, "Ir a la Ruta")
      )
    );
    return cleanup;
  }

  if (!tipo) {
    container.append(
      el(
        "section",
        { class: "stack" },
        el("h1", {}, `Juegos · ${langFlag(lang)} ${langLabel(lang)}`),
        el("p", { class: "muted" }, `Tienes ${vocab.length} palabras desbloqueadas. Gana de 1 a 5 monedas por partida.`),
        el(
          "a",
          { class: "action-card", href: "#/juegos/rayo" },
          el("div", { class: "row" }, el("div", { class: "action-card__icon" }, "⚡"), el("div", {}, el("h2", { style: { marginBottom: "2px" } }, "Rayo (60 s)"), el("p", { class: "muted small", style: { marginBottom: "0" } }, "Empareja palabras contra reloj"))),
          el("span", {}, "→")
        ),
        el(
          "a",
          { class: "action-card", href: "#/juegos/oido" },
          el("div", { class: "row" }, el("div", { class: "action-card__icon" }, "🎧"), el("div", {}, el("h2", { style: { marginBottom: "2px" } }, "Oído fino"), el("p", { class: "muted small", style: { marginBottom: "0" } }, "Escucha y elige el significado correcto"))),
          el("span", {}, "→")
        ),
        el(
          "a",
          { class: "action-card", href: "#/juegos/frase" },
          el("div", { class: "row" }, el("div", { class: "action-card__icon" }, "🧩"), el("div", {}, el("h2", { style: { marginBottom: "2px" } }, "Arma la frase"), el("p", { class: "muted small", style: { marginBottom: "0" } }, "Ordena las palabras y dila en voz alta"))),
          el("span", {}, "→")
        )
      )
    );
    return cleanup;
  }

  let rewarded = false;
  function showGameFinished(title, subtitle, ratio) {
    const coins = calcCoins(ratio);
    if (!rewarded) {
      rewarded = true;
      deps.state.addCoins(coins, `game:${tipo}`);
    }
    clear(container);
    container.append(
      el(
        "section",
        { class: "card stack", style: { textAlign: "center" } },
        el("h1", {}, title),
        el("p", { class: "muted" }, subtitle),
        el("div", { class: "badge badge--sun", style: { alignSelf: "center", fontSize: "1.1rem", padding: "8px 16px" } }, `+${coins} 🪙 monedas ganadas`),
        el("a", { class: "btn btn--primary btn--block", href: `#/juegos/${tipo}`, onClick: (e) => { e.preventDefault(); render(container, { tipo }); } }, "↻ Jugar otra vez"),
        el("a", { class: "btn btn--outline btn--block", href: "#/juegos" }, "Todos los juegos")
      )
    );
  }

  if (tipo === "rayo") {
    let timeLeft = 60;
    let score = 0;
    let mistakes = 0;
    let round = deps.games.buildMatchRound(vocab, Math.min(5, vocab.length));
    let selectedId = null;
    const matched = new Set();

    const timerId = setInterval(() => {
      timeLeft--;
      const tEl = container.querySelector("#rayo-timer");
      if (tEl) tEl.textContent = `⏱️ ${timeLeft}s`;
      if (timeLeft <= 0) {
        clearInterval(timerId);
        const ratio = Math.min(1, score / 10);
        showGameFinished("⚡ ¡Tiempo en Rayo!", `Acertaste ${score} pares con ${mistakes} fallos.`, ratio);
      }
    }, 1000);

    localTimerCleanup = () => clearInterval(timerId);
    activeCleanup = localTimerCleanup;

    function paintRayo() {
      clear(container);
      const cols = el("div", { class: "match-columns" });
      const leftCol = el("div", { class: "stack-sm" });
      const rightCol = el("div", { class: "stack-sm" });

      for (const pair of round.pairs) {
        const done = matched.has(pair.id);
        leftCol.append(
          el(
            "button",
            {
              type: "button",
              class: `option-btn ${done ? "option-btn--ok" : selectedId === pair.id ? "option-btn--selected" : ""}`,
              disabled: done,
              onClick: () => {
                selectedId = pair.id;
                paintRayo();
              },
            },
            done ? `✓ ${pair.term}` : pair.term
          )
        );
      }

      for (const trans of round.shuffledTranslations) {
        const owner = round.pairs.find((p) => p.translation === trans);
        const done = owner && matched.has(owner.id);
        rightCol.append(
          el(
            "button",
            {
              type: "button",
              class: `option-btn ${done ? "option-btn--ok" : ""}`,
              disabled: done,
              onClick: () => {
                if (!selectedId) return;
                const selPair = round.pairs.find((p) => p.id === selectedId);
                if (selPair && selPair.translation === trans) {
                  matched.add(selPair.id);
                  score++;
                  selectedId = null;
                  if (matched.size === round.pairs.length) {
                    matched.clear();
                    round = deps.games.buildMatchRound(vocab, Math.min(5, vocab.length));
                  }
                } else {
                  mistakes++;
                  selectedId = null;
                  showToast("No coincide, ¡intenta otro par!");
                }
                paintRayo();
              },
            },
            done ? `✓ ${trans}` : trans
          )
        );
      }

      cols.append(leftCol, rightCol);
      container.append(
        el(
          "section",
          { class: "card stack" },
          el(
            "div",
            { class: "row-between" },
            el("a", { class: "btn btn--ghost btn--sm", href: "#/juegos" }, "← Salir"),
            el("span", { id: "rayo-timer", class: "badge badge--miss" }, `⏱️ ${timeLeft}s`),
            el("span", { class: "badge badge--ok" }, `✓ ${score}`)
          ),
          el("h1", { style: { fontSize: "1.2rem" } }, "⚡ Rayo — Empareja rápido"),
          cols,
          el(
            "button",
            {
              type: "button",
              class: "btn btn--outline btn--sm",
              onClick: () => {
                clearInterval(timerId);
                showGameFinished("⚡ Partida terminada", `Acertaste ${score} pares.`, Math.min(1, score / 10));
              },
            },
            "Terminar ahora"
          )
        )
      );
    }

    paintRayo();
  } else if (tipo === "oido") {
    const questions = deps.games.buildListenRound(vocab, Math.min(6, vocab.length));
    let qIdx = 0;
    let hits = 0;

    function paintOido() {
      clear(container);
      if (qIdx >= questions.length) {
        showGameFinished("🎧 ¡Oído fino completado!", `Acertaste ${hits} de ${questions.length}.`, hits / Math.max(1, questions.length));
        return;
      }
      const q = questions[qIdx];
      let answered = false;
      const nextBtn = el(
        "button",
        {
          type: "button",
          class: "btn btn--primary btn--block",
          hidden: true,
          onClick: () => {
            qIdx++;
            paintOido();
          },
        },
        qIdx + 1 < questions.length ? "Siguiente →" : "Ver recompensa"
      );

      const opts = el("div", { class: "option-grid" });
      q.options.forEach((opt, idx) => {
        const btn = el(
          "button",
          {
            type: "button",
            class: "option-btn",
            onClick: () => {
              if (answered) return;
              answered = true;
              const ok = idx === q.correctIndex;
              if (ok) hits++;
              btn.classList.add(ok ? "option-btn--ok" : "option-btn--miss");
              if (!ok && opts.children[q.correctIndex]) {
                opts.children[q.correctIndex].classList.add("option-btn--ok");
              }
              nextBtn.hidden = false;
            },
          },
          opt
        );
        opts.append(btn);
      });

      if (st.settings.soundOn && deps.tts.isTTSSupported()) {
        deps.tts.speak(q.audioText, { lang }).catch(() => {});
      }

      container.append(
        el(
          "section",
          { class: "card stack" },
          el(
            "div",
            { class: "row-between" },
            el("a", { class: "btn btn--ghost btn--sm", href: "#/juegos" }, "← Salir"),
            el("span", { class: "badge badge--accent" }, `${qIdx + 1}/${questions.length}`),
            el("span", { class: "badge badge--ok" }, `✓ ${hits}`)
          ),
          el("h1", { style: { fontSize: "1.2rem" } }, "🎧 Escucha y elige el significado"),
          createAudioControls(q.audioText, lang),
          opts,
          nextBtn
        )
      );
    }

    paintOido();
  } else if (tipo === "frase") {
    const withExamples = vocab.filter((v) => typeof v.example === "string" && v.example.trim().split(/\s+/).length >= 2);
    const pool = (withExamples.length >= 3 ? withExamples : vocab).slice(0, 4);
    let idx = 0;
    let hits = 0;
    let keyboardMode = !deps.stt.isSTTSupported();

    function paintFrase() {
      clear(container);
      if (idx >= pool.length) {
        showGameFinished("🧩 ¡Arma la frase completado!", `Completaste ${hits} de ${pool.length} frases.`, hits / Math.max(1, pool.length));
        return;
      }
      const item = pool[idx];
      const sentence = item.example || item.term;
      const round = deps.games.buildOrderRound(sentence);
      const available = round.tokens.map((tok, i) => ({ id: i, tok }));
      const chosen = [];
      let orderSolved = false;
      let spokenDone = false;

      const dropEl = el("div", { class: "sentence-drop", "aria-label": "Frase armada" });
      const bankEl = el("div", { class: "token-bank", "aria-label": "Palabras disponibles" });
      const statusEl = el("div", { class: "stack-sm", "aria-live": "polite" });
      const speakSection = el("div", { class: "stack-sm", hidden: true });
      const nextBtn = el(
        "button",
        {
          type: "button",
          class: "btn btn--primary btn--block",
          hidden: true,
          onClick: () => {
            idx++;
            paintFrase();
          },
        },
        idx + 1 < pool.length ? "Siguiente frase →" : "Ver recompensa"
      );

      function paintTokens() {
        clear(dropEl);
        clear(bankEl);
        for (const entry of chosen) {
          dropEl.append(
            el(
              "button",
              {
                type: "button",
                class: "token-chip",
                disabled: orderSolved,
                onClick: () => {
                  const pos = chosen.indexOf(entry);
                  if (pos >= 0) chosen.splice(pos, 1);
                  available.push(entry);
                  paintTokens();
                },
              },
              entry.tok
            )
          );
        }
        for (const entry of available) {
          bankEl.append(
            el(
              "button",
              {
                type: "button",
                class: "token-chip",
                disabled: orderSolved,
                onClick: () => {
                  const pos = available.indexOf(entry);
                  if (pos >= 0) available.splice(pos, 1);
                  chosen.push(entry);
                  paintTokens();
                },
              },
              entry.tok
            )
          );
        }
      }

      const checkOrderBtn = el(
        "button",
        {
          type: "button",
          class: "btn btn--secondary btn--block",
          onClick: () => {
            const built = chosen.map((c) => c.tok).join(" ");
            const target = round.answer.join(" ");
            if (built === target) {
              orderSolved = true;
              checkOrderBtn.hidden = true;
              clear(statusEl);
              statusEl.append(el("div", { class: "speech-bubble speech-bubble--ok" }, "¡Orden perfecto! Ahora dilo en voz alta:"));
              speakSection.hidden = false;
              paintSpeakStep();
            } else {
              clear(statusEl);
              statusEl.append(el("div", { class: "speech-bubble speech-bubble--miss" }, "Ese orden no coincide. Toca las palabras para ajustarlas."));
            }
          },
        },
        "Comprobar orden"
      );

      function gradeSpoken(heardList) {
        if (spokenDone) return;
        const graded = deps.grading.gradeUtterance([sentence], heardList, lang);
        clear(statusEl);
        statusEl.append(
          createWordResultsView(graded.words, lang),
          el("p", { class: "muted small" }, `Entendí: ${graded.bestHeard || "(nada)"} · ${graded.score}%`)
        );
        if (graded.passed) {
          spokenDone = true;
          hits++;
          nextBtn.hidden = false;
        } else {
          nextBtn.hidden = false; // Permite avanzar tras intento en juego
        }
      }

      function paintSpeakStep() {
        clear(speakSection);
        speakSection.append(createAudioControls(sentence, lang, { compact: true }));
        if (!deps.stt.isSTTSupported() || keyboardMode) {
          if (!deps.stt.isSTTSupported()) speakSection.append(createSttUnsupportedNotice());
          const inp = el("input", { type: "text", class: "input", placeholder: "Escribe la frase armada…" });
          speakSection.append(
            el(
              "form",
              {
                class: "stack-sm",
                onSubmit: (e) => {
                  e.preventDefault();
                  if (inp.value.trim()) gradeSpoken([inp.value.trim()]);
                },
              },
              inp,
              el("button", { type: "submit", class: "btn btn--secondary btn--block" }, "Comprobar")
            )
          );
        } else {
          const micBtn = el(
            "button",
            {
              type: "button",
              class: "mic-btn",
              "aria-label": "Decir la frase armada",
              onClick: async () => {
                micBtn.classList.add("mic-btn--listening");
                try {
                  const res = await deps.stt.listen({ lang, maxMs: 8000 });
                  gradeSpoken([res.transcript, ...(res.alternatives ?? [])]);
                } catch (err) {
                  if (err?.code === "unsupported") {
                    keyboardMode = true;
                    paintSpeakStep();
                  } else {
                    showToast(err?.message || "No se pudo escuchar. Puedes escribirla.");
                  }
                } finally {
                  micBtn.classList.remove("mic-btn--listening");
                }
              },
            },
            createMicIcon(30)
          );
          speakSection.append(
            el("div", { class: "mic-zone" }, micBtn),
            el("button", { type: "button", class: "btn btn--ghost btn--sm", onClick: () => { keyboardMode = true; paintSpeakStep(); } }, "⌨️ Escribir en su lugar")
          );
        }
      }

      paintTokens();

      container.append(
        el(
          "section",
          { class: "card stack" },
          el(
            "div",
            { class: "row-between" },
            el("a", { class: "btn btn--ghost btn--sm", href: "#/juegos" }, "← Salir"),
            el("span", { class: "badge badge--accent" }, `${idx + 1}/${pool.length}`)
          ),
          el("h1", { style: { fontSize: "1.2rem" } }, "🧩 Arma la frase y dila"),
          el("p", { class: "muted small" }, `Palabra clave: «${item.term}» (${item.translation})`),
          dropEl,
          bankEl,
          checkOrderBtn,
          statusEl,
          speakSection,
          nextBtn
        )
      );
    }

    paintFrase();
  } else {
    container.append(
      el("div", { class: "card stack" }, el("h1", {}, "Juego no encontrado"), el("a", { class: "btn btn--primary", href: "#/juegos" }, "Volver a Juegos"))
    );
  }
  return cleanup;
}
