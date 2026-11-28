/**
 * Pantalla #/charla — Conversación con Pico (IA), selector de tema, voz/teclado,
 * TTS de respuestas, "Ver en español", correcciones, roast_es con Pico smug (solo con +18 activo),
 * contador de cuota diaria según CONFIG.dailyAiLimit, aviso de privacidad y manejo de errores.
 */
import { clear, el, isSincereActive, langFlag, langLabel, showToast } from "../dom.js";
import { deps } from "../deps.js";
import { mountMascot } from "../mascot.js";
import {
  createAudioControls,
  createMicIcon,
  createSincereQuickOffButton,
  createSttUnsupportedNotice,
} from "../components.js";

const TOPICS = [
  { id: "libre", label: "🌴 Libre" },
  { id: "pedir comida", label: "🍽️ Pedir comida" },
  { id: "aeropuerto", label: "✈️ Aeropuerto" },
  { id: "entrevista de trabajo", label: "💼 Entrevista" },
  { id: "conocer a alguien", label: "👋 Conocer a alguien" },
  { id: "compras", label: "🛍️ Compras" },
];

const ERROR_TEXT = {
  quota_user: "Llegaste a tu límite diario de mensajes con Pico. Vuelve mañana o repasa tus tarjetas.",
  quota_global: "Pico tiene demasiados alumnos charlando hoy. Intenta mañana o usa tu propia clave en Ajustes.",
  network: "Sin conexión o error de red al hablar con Pico. Revisa tu internet e intenta otra vez.",
  blocked: "Esa respuesta fue bloqueada por el filtro de seguridad. Reformula tu mensaje de forma cotidiana.",
  bad_key: "Tu clave de Gemini no es válida o está vacía. Revísala en Ajustes.",
  disabled: "La charla con IA está desactivada o no tiene servidor configurado. Configúrala en Ajustes.",
  too_long: "Tu mensaje es demasiado largo. Acórtalo e intenta de nuevo.",
};

let activeCleanup = null;

export function destroy() {
  if (typeof activeCleanup === "function") activeCleanup();
  activeCleanup = null;
}

export async function render(container) {
  destroy();

  let topic = "libre";
  let session = null;
  let sessionParamsKey = "";
  let sessionGen = 0;
  let messages = []; // { role: "user"|"model", text, reply_es?, corrections?, roast_es?, mood? }
  let sending = false;
  let listening = false;
  let disposed = false;

  const isAlive = () => !disposed && container.isConnected;

  function getSessionParams() {
    const st = deps.state.getState();
    return {
      lang: st.settings.targetLang,
      level: st.settings.level,
      persona: isSincereActive(st) ? "sincero" : "amable",
      topic,
    };
  }

  function ensureSession(forceReset = false) {
    const params = getSessionParams();
    const key = `${params.lang}|${params.level}|${params.persona}|${params.topic}`;
    if (forceReset || !session || key !== sessionParamsKey) {
      sessionGen++;
      sending = false;
      listening = false;
      deps.stt?.abort();
      deps.tts?.stop();
      if (session) session.reset();
      session = deps.chat.createChatSession(params);
      sessionParamsKey = key;
      messages = [];
    }
    return params;
  }

  function getRemainingQuota() {
    const st = deps.state.getState();
    const today = deps.dates.todayLocal();
    const used = st.aiUsage.date === today ? st.aiUsage.count : 0;
    return Math.max(0, (deps.CONFIG.dailyAiLimit ?? 20) - used);
  }

  function hideAllRoastsInDom() {
    for (const node of container.querySelectorAll("[data-roast-bubble]")) {
      node.remove();
    }
  }

  function paint() {
    if (!isAlive()) return;
    const params = ensureSession(false);
    const paintGen = sessionGen;
    const st = deps.state.getState();
    const sincereNow = isSincereActive(st);
    const remaining = getRemainingQuota();

    clear(container);

    const root = el("section", { class: "stack" });

    // Cabecera de Charla
    const mascotEl = el("div");
    const lastModel = [...messages].reverse().find((m) => m.role === "model");
    const initialMood = lastModel?.roast_es && sincereNow ? "smug" : (lastModel?.mood || "happy");
    const mascotCtrl = mountMascot(mascotEl, {
      mood: initialMood,
      equipped: st.inventory.equipped,
      size: 68,
    });

    const headerCard = el(
      "div",
      { class: "card stack-sm" },
      el(
        "div",
        { class: "row-between" },
        el(
          "div",
          { class: "row" },
          mascotEl,
          el(
            "div",
            {},
            el("h1", { style: { fontSize: "1.2rem", marginBottom: "2px" } }, "Charla con Pico"),
            el("span", { class: "muted small" }, `${langFlag(params.lang)} ${langLabel(params.lang)} · ${params.level}`)
          )
        ),
        el("span", { class: "badge badge--sun", "aria-label": `${remaining} mensajes restantes hoy` }, `${remaining}/${deps.CONFIG.dailyAiLimit} hoy`)
      ),
      el("div", { class: "notice notice--warn small", role: "note" }, "🔒 No compartas datos personales (teléfonos, direcciones, contraseñas o documentos)."),
      sincereNow
        ? createSincereQuickOffButton(() => {
            hideAllRoastsInDom();
            messages = messages.map((m) => ({ ...m, roast_es: null }));
            ensureSession(true);
            mascotCtrl.setMood("happy");
            showToast("Modo Sin Filtro apagado");
            paint();
          })
        : null
    );

    // Selector de tema
    const topicBar = el(
      "div",
      { class: "topic-pills", role: "tablist", "aria-label": "Tema de conversación" },
      ...TOPICS.map((t) =>
        el(
          "button",
          {
            type: "button",
            role: "tab",
            "aria-selected": String(topic === t.id),
            class: `topic-pill ${topic === t.id ? "topic-pill--active" : ""}`,
            onClick: () => {
              if (topic === t.id) return;
              topic = t.id;
              ensureSession(true);
              paint();
            },
          },
          t.label
        )
      )
    );

    // Área de burbujas
    const feed = el("div", { class: "chat-feed", role: "log", "aria-live": "polite", "aria-label": "Mensajes de la charla" });

    if (messages.length === 0) {
      feed.append(
        el(
          "div",
          { class: "card card--warm small muted", style: { textAlign: "center" } },
          `Tema actual: ${topic}. Saluda a Pico en ${params.lang === "pt" ? "portugués" : "inglés"} usando voz o teclado.`
        )
      );
    }

    for (const msg of messages) {
      if (msg.role === "user") {
        feed.append(
          el("div", { class: "chat-msg chat-msg--user" }, el("div", { class: "chat-bubble" }, msg.text))
        );
      } else {
        const esBox = el("p", { class: "muted small", hidden: true, style: { margin: "6px 0 0" } }, msg.reply_es || "");
        const toggleEsBtn = msg.reply_es
          ? el(
              "button",
              {
                type: "button",
                class: "btn btn--ghost btn--sm",
                onClick: () => {
                  esBox.hidden = !esBox.hidden;
                  toggleEsBtn.textContent = esBox.hidden ? "👁️ Ver en español" : "🙈 Ocultar español";
                },
              },
              "👁️ Ver en español"
            )
          : null;

        const bubble = el(
          "div",
          { class: "chat-bubble stack-sm" },
          el("div", {}, msg.text),
          esBox,
          el("div", { class: "row" }, createAudioControls(msg.text, params.lang, { compact: true }), toggleEsBtn)
        );

        const wrap = el("div", { class: "chat-msg chat-msg--model" }, bubble);

        if (Array.isArray(msg.corrections) && msg.corrections.length > 0) {
          for (const corr of msg.corrections) {
            wrap.append(
              el(
                "div",
                { class: "correction-item" },
                el("del", {}, corr.wrong),
                " → ",
                el("strong", {}, corr.right),
                corr.explanation_es ? el("div", { class: "muted small" }, corr.explanation_es) : null
              )
            );
          }
        }

        // Mostrar roast_es SOLO si sigue activo el consentimiento +18 y el modo
        if (msg.roast_es && isSincereActive(deps.state.getState())) {
          const roastMiniMascot = el("div");
          mountMascot(roastMiniMascot, { mood: "smug", equipped: st.inventory.equipped, size: 48 });
          wrap.append(
            el(
              "div",
              {
                class: "speech-bubble speech-bubble--roast row",
                dataset: { roastBubble: "1" },
                role: "status",
              },
              roastMiniMascot,
              el("span", { style: { flex: "1" } }, msg.roast_es)
            )
          );
        }

        feed.append(wrap);
      }
    }

    const errorRegion = el("div", { class: "stack-sm", "aria-live": "polite" });

    // Compositor (voz + teclado)
    const maxChars = deps.CONFIG.maxUserChars ?? 300;
    const input = el("input", {
      type: "text",
      class: "input",
      maxlength: maxChars,
      placeholder: params.lang === "pt" ? "Escribe en portugués…" : "Escribe en inglés…",
      "aria-label": "Escribe tu mensaje para Pico",
      disabled: sending,
    });
    const submitBtn = el("button", { type: "submit", class: "btn btn--primary", disabled: sending }, sending ? "…" : "Enviar");
    let micBtn = null;

    const charCounter = el("span", { class: "muted small" }, `0/${maxChars}`);
    input.addEventListener("input", () => {
      charCounter.textContent = `${input.value.length}/${maxChars}`;
    });

    function syncComposerDisabled(isBusy) {
      input.disabled = isBusy;
      submitBtn.disabled = isBusy;
      submitBtn.textContent = isBusy ? "…" : "Enviar";
      if (micBtn) micBtn.disabled = isBusy;
    }

    async function sendUserText(rawText) {
      const text = rawText.trim();
      if (!text || sending || !isAlive() || paintGen !== sessionGen) return;
      if (text.length > maxChars) {
        clear(errorRegion);
        errorRegion.append(el("div", { class: "notice notice--error" }, ERROR_TEXT.too_long));
        return;
      }

      clear(errorRegion);
      sending = true;
      syncComposerDisabled(true);
      const activeSession = session;
      const myGen = sessionGen;

      try {
        const reply = await activeSession.send(text);
        if (!isAlive() || myGen !== sessionGen || activeSession !== session) return;
        const latestState = deps.state.getState();
        const safeRoast = isSincereActive(latestState) ? (reply.roast_es || null) : null;

        messages.push({ role: "user", text });
        messages.push({
          role: "model",
          text: reply.reply ?? "",
          reply_es: reply.reply_es ?? "",
          corrections: Array.isArray(reply.corrections) ? reply.corrections : [],
          roast_es: safeRoast,
          mood: safeRoast ? "smug" : (reply.mood || "happy"),
        });

        sending = false;
        paint();

        if (isAlive() && myGen === sessionGen && latestState.settings.soundOn && deps.tts.isTTSSupported() && reply.reply) {
          deps.tts.speak(reply.reply, { lang: params.lang }).catch(() => {});
        }
      } catch (err) {
        if (!isAlive() || myGen !== sessionGen || activeSession !== session) return;
        sending = false;
        syncComposerDisabled(false);
        clear(errorRegion);
        const code = err?.code;
        const msg = err?.message_es || ERROR_TEXT[code] || "No pudimos conectar con Pico. Intenta de nuevo.";
        const needsSettings = code === "disabled" || code === "bad_key";
        errorRegion.append(
          el(
            "div",
            { class: "notice notice--error stack-sm" },
            el("span", {}, msg),
            needsSettings ? el("a", { class: "btn btn--outline btn--sm", href: "#/ajustes" }, "Ir a Ajustes") : null
          )
        );
        mascotCtrl.setMood("sad");
      }
    }

    if (deps.stt.isSTTSupported()) {
      micBtn = el(
        "button",
        {
          type: "button",
          class: "btn btn--secondary",
          "aria-label": "Dictar mensaje por voz",
          disabled: sending,
          onClick: async () => {
            if (listening || sending || !isAlive() || paintGen !== sessionGen) return;
            const myGen = sessionGen;
            listening = true;
            deps.tts.stop();
            clear(errorRegion);
            mascotCtrl.setMood("listening");
            try {
              const res = await deps.stt.listen({
                lang: params.lang,
                maxMs: 8000,
                onInterim: (partial) => {
                  if (!isAlive() || myGen !== sessionGen) return;
                  input.value = partial.slice(0, maxChars);
                  charCounter.textContent = `${input.value.length}/${maxChars}`;
                },
              });
              if (!isAlive() || myGen !== sessionGen) return;
              listening = false;
              if (res?.transcript) {
                input.value = "";
                charCounter.textContent = `0/${maxChars}`;
                await sendUserText(res.transcript);
              }
            } catch (err) {
              if (!isAlive() || myGen !== sessionGen || err?.code === "aborted") return;
              const errMsg = err?.code === "not-allowed"
                ? "Permiso de micrófono denegado. Puedes escribir tu mensaje abajo."
                : (err?.message || "No se pudo escuchar el micrófono.");
              errorRegion.append(el("div", { class: "notice notice--warn small" }, errMsg));
            } finally {
              if (myGen === sessionGen) listening = false;
            }
          },
        },
        createMicIcon(22)
      );
    }

    const form = el(
      "form",
      {
        class: "stack-sm",
        onSubmit: (e) => {
          e.preventDefault();
          const val = input.value;
          input.value = "";
          charCounter.textContent = `0/${maxChars}`;
          sendUserText(val);
        },
      },
      el("div", { class: "chat-composer" }, micBtn, input, submitBtn),
      el(
        "div",
        { class: "row-between" },
        charCounter,
        el(
          "button",
          {
            type: "button",
            class: "btn btn--ghost btn--sm",
            onClick: () => {
              ensureSession(true);
              paint();
            },
          },
          "↻ Reiniciar charla"
        )
      )
    );

    root.append(headerCard, topicBar);
    if (!deps.stt.isSTTSupported()) {
      root.append(createSttUnsupportedNotice());
    }
    root.append(feed, errorRegion, form);

    container.append(root);
    feed.scrollTop = feed.scrollHeight;
  }

  const unsubSettings = deps.bus.on("settings:changed", () => {
    if (!isAlive()) return;
    const prevKey = sessionParamsKey;
    ensureSession(false);
    if (prevKey !== sessionParamsKey) {
      paint();
    }
  });

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    sessionGen++;
    sending = false;
    listening = false;
    deps.stt?.abort();
    deps.tts?.stop();
    unsubSettings();
    if (activeCleanup === cleanup) activeCleanup = null;
  };
  activeCleanup = cleanup;

  paint();
  return cleanup;
}
