/**
 * Componentes compartidos de la interfaz de Lorito.
 */
import { el, STT_UNSUPPORTED_MSG } from "./dom.js";
import { deps } from "./deps.js";

/**
 * Renderiza el bocadillo de feedback de Pico con aria-live="polite".
 */
export function createFeedbackBubble({ text = "", variant = "default" } = {}) {
  const cls = ["speech-bubble"];
  if (variant === "roast") cls.push("speech-bubble--roast");
  else if (variant === "ok") cls.push("speech-bubble--ok");
  else if (variant === "miss") cls.push("speech-bubble--miss");
  return el("div", { class: cls.join(" "), role: "status", "aria-live": "polite" }, text);
}

/**
 * Renderiza la lista de palabras calificadas con accesibilidad para daltonismo:
 * - ok: verde + ✓
 * - near: verde claro + ~ (borde discontinuo)
 * - miss: rojo + ✗ + subrayado ondulado
 * Tocar cualquier palabra la pronuncia con TTS.
 */
export function createWordResultsView(words, lang) {
  const wrap = el("div", { class: "word-results", role: "group", "aria-label": "Resultado palabra por palabra" });
  const symbols = { ok: "✓", near: "~", miss: "✗" };
  const statusLabels = { ok: "correcta", near: "cercana", miss: "por mejorar" };

  for (const word of words ?? []) {
    const status = word.status === "ok" || word.status === "near" ? word.status : "miss";
    const btn = el(
      "button",
      {
        type: "button",
        class: `word-chip word-chip--${status}`,
        "aria-label": `${word.text}, ${statusLabels[status]}. Toca para escuchar.`,
        onClick: () => {
          deps.tts.stop();
          deps.tts.speak(word.text, { lang }).catch(() => {});
        },
      },
      el("span", { "aria-hidden": "true" }, symbols[status]),
      el("span", {}, word.text)
    );
    wrap.appendChild(btn);
  }
  return wrap;
}

/**
 * Botón accesible para apagar inmediatamente el Modo Sin Filtro en Lección o Charla.
 */
export function createSincereQuickOffButton(onDisable) {
  return el(
    "button",
    {
      type: "button",
      class: "sincere-pill",
      "aria-label": "Apagar Modo Sin Filtro ahora",
      title: "Apagar Modo Sin Filtro",
      onClick: () => {
        deps.state.setSincereMode(false);
        if (typeof onDisable === "function") onDisable();
      },
    },
    el("span", { "aria-hidden": "true" }, "🔥"),
    el("span", {}, "Sin Filtro: ON · Apagar")
  );
}

/**
 * Banner cuando el reconocimiento de voz no es compatible con el navegador.
 */
export function createSttUnsupportedNotice() {
  return el(
    "div",
    { class: "notice notice--info", role: "note" },
    STT_UNSUPPORTED_MSG
  );
}

/**
 * Anillo SVG de meta diaria de minutos.
 */
export function createDailyGoalRing(minutes, target) {
  const safeTarget = Math.max(1, target || 5);
  const done = Math.max(0, minutes || 0);
  const ratio = Math.min(1, done / safeTarget);
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - ratio);

  const wrap = el("div", { class: "goal-ring-wrap", role: "img", "aria-label": `Meta diaria: ${Math.floor(done)} de ${safeTarget} minutos` });
  wrap.innerHTML = `
    <svg viewBox="0 0 96 96" aria-hidden="true">
      <circle cx="48" cy="48" r="${radius}" fill="none" stroke="rgba(255,248,236,0.22)" stroke-width="10"/>
      <circle cx="48" cy="48" r="${radius}" fill="none" stroke="#FFC93C" stroke-width="10"
        stroke-linecap="round" stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"/>
    </svg>
  `;
  wrap.appendChild(
    el(
      "div",
      { class: "goal-ring-label" },
      el("span", {}, `${Math.floor(done)}/${safeTarget}`),
      el("span", { style: { fontSize: "0.7rem", opacity: "0.85" } }, "min")
    )
  );
  return wrap;
}

/**
 * Ícono SVG de micrófono para botones de voz.
 */
export function createMicIcon(size = 32) {
  const span = el("span", { "aria-hidden": "true", style: { display: "inline-flex" } });
  span.innerHTML = `
    <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
      <rect x="9" y="2" width="6" height="12" rx="3"/>
      <path d="M5 10a7 7 0 0 0 14 0"/>
      <line x1="12" y1="19" x2="12" y2="22"/>
      <line x1="8" y1="22" x2="16" y2="22"/>
    </svg>
  `;
  return span;
}

/**
 * Botones estándar de escuchar y escuchar lento (rate 0.6) usando tts.speak.
 */
export function createAudioControls(text, lang, { compact = false } = {}) {
  const supported = deps.tts.isTTSSupported();
  const row = el("div", { class: "row" });

  const playNormal = el(
    "button",
    {
      type: "button",
      class: compact ? "btn btn--outline btn--sm" : "btn btn--secondary btn--sm",
      disabled: !supported,
      "aria-label": `Escuchar: ${text}`,
      onClick: () => {
        deps.tts.stop();
        deps.tts.speak(text, { lang }).catch(() => {});
      },
    },
    "🔊 Escuchar"
  );

  const playSlow = el(
    "button",
    {
      type: "button",
      class: "btn btn--outline btn--sm",
      disabled: !supported,
      "aria-label": `Escuchar lento: ${text}`,
      onClick: () => {
        deps.tts.stop();
        deps.tts.speak(text, { lang, rate: 0.6 }).catch(() => {});
      },
    },
    "🐢 Lento"
  );

  row.append(playNormal, playSlow);
  return row;
}
