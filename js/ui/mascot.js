/**
 * Mascota Pico — Guacamayo rojo con alas azul y amarillo en SVG inline.
 * Contrato: mountMascot(el, { mood, equipped, size }) y setMood(mood).
 * Moods: happy, listening, sad, smug, shock, sleep.
 * En smug siempre lleva lentes oscuros y gorra al revés propios del modo.
 */
import { getAccessorySvg } from "./wardrobe.js";

export const VALID_MOODS = Object.freeze(["happy", "listening", "sad", "smug", "shock", "sleep"]);
export const DEFAULT_EQUIPPED = Object.freeze({ head: null, eyes: null, neck: null, body: null });

const SMUG_EYES_SVG = `
  <g class="acc acc-smug-glasses">
    <path d="M60 66 H95 V80 Q95 88 86 88 H69 Q60 88 60 80 Z" fill="#141418" stroke="#FFC93C" stroke-width="2.4"/>
    <path d="M105 66 H140 V80 Q140 88 131 88 H114 Q105 88 105 80 Z" fill="#141418" stroke="#FFC93C" stroke-width="2.4"/>
    <line x1="95" y1="72" x2="105" y2="72" stroke="#FFC93C" stroke-width="3.2"/>
    <line x1="66" y1="71" x2="78" y2="83" stroke="rgba(255,255,255,0.55)" stroke-width="2.5" stroke-linecap="round"/>
    <line x1="111" y1="71" x2="123" y2="83" stroke="rgba(255,255,255,0.55)" stroke-width="2.5" stroke-linecap="round"/>
  </g>
`;

const SMUG_CAP_SVG = `
  <g class="acc acc-smug-cap">
    <path d="M132 45 L167 49 Q170 57 159 61 L128 56 Z" fill="#141418" stroke="#FFC93C" stroke-width="2" stroke-linejoin="round"/>
    <path d="M57 55 Q60 20 100 20 Q139 20 141 55 Z" fill="#24192E" stroke="#FFC93C" stroke-width="2.4" stroke-linejoin="round"/>
    <rect x="115" y="46" width="18" height="7" rx="3" fill="#FFC93C"/>
    <circle cx="100" cy="19" r="4" fill="#E63946"/>
  </g>
`;

let activeController = null;

function normalizeMood(mood) {
  return VALID_MOODS.includes(mood) ? mood : "happy";
}

function normalizeEquipped(equipped) {
  return {
    head: equipped?.head ?? null,
    eyes: equipped?.eyes ?? null,
    neck: equipped?.neck ?? null,
    body: equipped?.body ?? null,
  };
}

function buildPicoMarkup(size, mood) {
  return `
    <svg class="pico-svg pico-anim" viewBox="0 0 200 200" width="${size}" height="${size}"
      data-mood="${mood}" role="img" aria-label="Pico, el guacamayo de Lorito">
      <!-- Cola larga detrás del cuerpo -->
      <g class="pico-tail">
        <path d="M88 164 L80 196 Q90 198 96 184 L100 166 Z" fill="#1D4ED8" stroke="#1B1B1F" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M100 166 L104 196 Q114 198 118 184 L112 164 Z" fill="#E63946" stroke="#1B1B1F" stroke-width="2.4" stroke-linejoin="round"/>
      </g>

      <!-- Alas (azul y amarillo) -->
      <g id="wings" class="pico-wings">
        <!-- Ala izquierda -->
        <path d="M58 108 Q30 120 34 154 Q46 168 66 154 Z" fill="#1D4ED8" stroke="#1B1B1F" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M56 112 Q40 122 42 140 Q52 144 62 134 Z" fill="#FFC93C"/>
        <!-- Ala derecha -->
        <path d="M142 108 Q170 120 166 154 Q154 168 134 154 Z" fill="#1D4ED8" stroke="#1B1B1F" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M144 112 Q160 122 158 140 Q148 144 138 134 Z" fill="#FFC93C"/>
      </g>

      <!-- Cuerpo y cabeza roja -->
      <g id="body" class="pico-body">
        <!-- Patitas -->
        <path d="M82 168 L78 182 M82 178 L72 183 M82 178 L88 184" stroke="#FFC93C" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M118 168 L122 182 M118 178 L112 184 M118 178 L128 183" stroke="#FFC93C" stroke-width="4.5" stroke-linecap="round"/>
        <!-- Torso y cabeza redondeada -->
        <path d="M58 84 Q56 36 100 36 Q144 36 142 84 Q148 134 134 162 Q100 176 66 162 Q52 134 58 84 Z"
          fill="#E63946" stroke="#1B1B1F" stroke-width="2.8" stroke-linejoin="round"/>
        <!-- Cresta pequeña -->
        <path d="M90 38 Q95 22 104 34 Q112 22 114 38" fill="#E63946" stroke="#1B1B1F" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Panza suave -->
        <ellipse cx="100" cy="138" rx="26" ry="22" fill="#F25C66" opacity="0.55"/>
        <!-- Parches faciales crema típicos del guacamayo -->
        <ellipse cx="77" cy="79" rx="18" ry="15" fill="#FFF8EC"/>
        <ellipse cx="123" cy="79" rx="18" ry="15" fill="#FFF8EC"/>
      </g>

      <!-- Ranura de cuerpo (poncho / camiseta) -->
      <g data-slot="body"></g>

      <!-- Ranura de cuello (bufanda / corbatín / medalla) -->
      <g data-slot="neck"></g>

      <!-- Ojos por estado de ánimo -->
      <g id="eyes" class="pico-eyes">
        <!-- happy -->
        <g class="pico-eye-state pico-eye-happy">
          <circle cx="78" cy="77" r="7.5" fill="#1B1B1F"/>
          <circle cx="80.5" cy="74.5" r="2.6" fill="#FFFFFF"/>
          <circle cx="122" cy="77" r="7.5" fill="#1B1B1F"/>
          <circle cx="124.5" cy="74.5" r="2.6" fill="#FFFFFF"/>
          <circle cx="66" cy="88" r="3.8" fill="#FF8FA3" opacity="0.7"/>
          <circle cx="134" cy="88" r="3.8" fill="#FF8FA3" opacity="0.7"/>
        </g>
        <!-- listening -->
        <g class="pico-eye-state pico-eye-listening">
          <circle cx="78" cy="76" r="8.2" fill="#1B1B1F"/>
          <circle cx="81" cy="73" r="3" fill="#FFFFFF"/>
          <circle cx="122" cy="76" r="8.2" fill="#1B1B1F"/>
          <circle cx="125" cy="73" r="3" fill="#FFFFFF"/>
          <path d="M67 64 Q78 59 88 64" fill="none" stroke="#1B1B1F" stroke-width="2.4" stroke-linecap="round"/>
          <path d="M112 64 Q122 59 133 64" fill="none" stroke="#1B1B1F" stroke-width="2.4" stroke-linecap="round"/>
        </g>
        <!-- sad -->
        <g class="pico-eye-state pico-eye-sad">
          <circle cx="78" cy="80" r="6.5" fill="#1B1B1F"/>
          <circle cx="76" cy="78" r="2.2" fill="#FFFFFF"/>
          <circle cx="122" cy="80" r="6.5" fill="#1B1B1F"/>
          <circle cx="120" cy="78" r="2.2" fill="#FFFFFF"/>
          <path d="M67 70 L88 65" stroke="#1B1B1F" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M133 70 L112 65" stroke="#1B1B1F" stroke-width="2.6" stroke-linecap="round"/>
        </g>
        <!-- smug -->
        <g class="pico-eye-state pico-eye-smug">
          <circle cx="78" cy="79" r="6" fill="#1B1B1F"/>
          <circle cx="122" cy="79" r="6" fill="#1B1B1F"/>
          <line x1="68" y1="73" x2="88" y2="75" stroke="#1B1B1F" stroke-width="3" stroke-linecap="round"/>
          <line x1="112" y1="75" x2="132" y2="73" stroke="#1B1B1F" stroke-width="3" stroke-linecap="round"/>
        </g>
        <!-- shock -->
        <g class="pico-eye-state pico-eye-shock">
          <circle cx="78" cy="77" r="10" fill="#FFFFFF" stroke="#1B1B1F" stroke-width="2.4"/>
          <circle cx="78" cy="77" r="4" fill="#1B1B1F"/>
          <circle cx="122" cy="77" r="10" fill="#FFFFFF" stroke="#1B1B1F" stroke-width="2.4"/>
          <circle cx="122" cy="77" r="4" fill="#1B1B1F"/>
        </g>
        <!-- sleep -->
        <g class="pico-eye-state pico-eye-sleep">
          <path d="M68 78 Q78 86 88 78" fill="none" stroke="#1B1B1F" stroke-width="3" stroke-linecap="round"/>
          <path d="M112 78 Q122 86 132 78" fill="none" stroke="#1B1B1F" stroke-width="3" stroke-linecap="round"/>
        </g>
      </g>

      <!-- Pico (beak) -->
      <g id="beak" class="pico-beak">
        <!-- Parte inferior -->
        <path d="M89 96 Q100 114 111 96 Z" fill="#1B1B1F"/>
        <!-- Parte superior curva -->
        <path d="M86 86 Q100 76 114 86 Q116 102 100 107 Q84 102 86 86 Z"
          fill="#FFC93C" stroke="#1B1B1F" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M92 88 Q100 84 108 88" fill="none" stroke="#FFF8EC" stroke-width="2" stroke-linecap="round" opacity="0.8"/>
      </g>

      <!-- Ranura de ojos (lentes) -->
      <g data-slot="eyes"></g>

      <!-- Ranura de cabeza (sombreros / gorras) -->
      <g data-slot="head"></g>

      <!-- Zzz de sueño -->
      <g class="pico-zzz" aria-hidden="true">
        <text x="148" y="42" font-size="18" font-weight="900" fill="#1D4ED8" font-family="ui-rounded, system-ui, sans-serif">z</text>
        <text x="160" y="28" font-size="22" font-weight="900" fill="#0F3D3E" font-family="ui-rounded, system-ui, sans-serif">Z</text>
      </g>
    </svg>
  `;
}

function applySlots(svg, mood, equipped) {
  const slots = {
    head: svg.querySelector('g[data-slot="head"]'),
    eyes: svg.querySelector('g[data-slot="eyes"]'),
    neck: svg.querySelector('g[data-slot="neck"]'),
    body: svg.querySelector('g[data-slot="body"]'),
  };
  if (slots.body) slots.body.innerHTML = getAccessorySvg(equipped.body);
  if (slots.neck) slots.neck.innerHTML = getAccessorySvg(equipped.neck);
  // En mood smug, Pico SIEMPRE lleva lentes oscuros y gorra al revés propios del modo.
  if (mood === "smug") {
    if (slots.eyes) slots.eyes.innerHTML = SMUG_EYES_SVG;
    if (slots.head) slots.head.innerHTML = SMUG_CAP_SVG;
  } else {
    if (slots.eyes) slots.eyes.innerHTML = getAccessorySvg(equipped.eyes);
    if (slots.head) slots.head.innerHTML = getAccessorySvg(equipped.head);
  }
}

/**
 * Monta a Pico en un contenedor DOM y devuelve controles para cambiar mood y atuendo.
 * @param {HTMLElement} el
 * @param {{ mood?: string, equipped?: {head?: string|null, eyes?: string|null, neck?: string|null, body?: string|null}, size?: number }} [options]
 */
export function mountMascot(el, { mood = "happy", equipped = DEFAULT_EQUIPPED, size = 140 } = {}) {
  if (!el) return null;
  let currentMood = normalizeMood(mood);
  let currentEquipped = normalizeEquipped(equipped);

  el.classList.add("mascot-wrap");
  el.innerHTML = buildPicoMarkup(size, currentMood);
  const svg = el.querySelector("svg");
  applySlots(svg, currentMood, currentEquipped);

  const controller = {
    el,
    svg,
    setMood(nextMood) {
      currentMood = normalizeMood(nextMood);
      svg.setAttribute("data-mood", currentMood);
      applySlots(svg, currentMood, currentEquipped);
      svg.classList.remove("pico-anim");
      // Forzar reflow para reiniciar animación CSS corta
      void svg.getBoundingClientRect();
      svg.classList.add("pico-anim");
    },
    setEquipped(nextEquipped) {
      currentEquipped = normalizeEquipped(nextEquipped);
      applySlots(svg, currentMood, currentEquipped);
    },
  };

  el._picoController = controller;
  activeController = controller;
  return controller;
}

/**
 * Cambia el estado de ánimo del último Pico montado (o del contenedor pasado).
 * @param {string} mood
 * @param {HTMLElement} [targetEl]
 */
export function setMood(mood, targetEl) {
  const controller = targetEl?._picoController ?? activeController;
  if (controller) controller.setMood(mood);
}
