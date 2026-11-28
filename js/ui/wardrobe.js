/**
 * Accesorios SVG de Pico (12 ítems fijos según CONTRACTS.md).
 * Coordenadas diseñadas para viewBox="0 0 200 200".
 * Chullo y poncho con diseño geométrico andino genérico.
 */

export const WARDROBE_SLOTS = Object.freeze({
  head: "Cabeza",
  eyes: "Ojos",
  neck: "Cuello",
  body: "Cuerpo",
});

/** @type {Record<string, { slot: "head"|"eyes"|"neck"|"body", svg: string }>} */
export const WARDROBE_ITEMS = Object.freeze({
  // --- HEAD ---
  "hat-chullo": {
    slot: "head",
    svg: `
      <g class="acc acc-chullo">
        <!-- Orejeras -->
        <path d="M58 58 L46 92 Q50 100 58 94 L66 64 Z" fill="#C92A37" stroke="#1B1B1F" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M142 58 L154 92 Q150 100 142 94 L134 64 Z" fill="#C92A37" stroke="#1B1B1F" stroke-width="2.5" stroke-linejoin="round"/>
        <!-- Cuerdas y borlas -->
        <line x1="52" y1="95" x2="50" y2="108" stroke="#FFC93C" stroke-width="3" stroke-linecap="round"/>
        <circle cx="50" cy="110" r="4" fill="#1D4ED8"/>
        <line x1="148" y1="95" x2="150" y2="108" stroke="#FFC93C" stroke-width="3" stroke-linecap="round"/>
        <circle cx="150" cy="110" r="4" fill="#1D4ED8"/>
        <!-- Copa del chullo -->
        <path d="M56 60 Q58 24 100 20 Q142 24 144 60 Z" fill="#0F3D3E" stroke="#1B1B1F" stroke-width="2.5" stroke-linejoin="round"/>
        <!-- Franja geométrica andina (rombos y zig-zag) -->
        <rect x="59" y="44" width="82" height="14" rx="3" fill="#E63946"/>
        <polyline points="62,51 70,46 78,55 86,46 94,55 102,46 110,55 118,46 126,55 134,46 138,51" fill="none" stroke="#FFC93C" stroke-width="2.6" stroke-linejoin="round"/>
        <!-- Rombos superiores -->
        <polygon points="82,34 88,29 94,34 88,39" fill="#FFC93C"/>
        <polygon points="100,32 106,27 112,32 106,37" fill="#FFF8EC"/>
        <polygon points="118,34 124,29 130,34 124,39" fill="#FFC93C"/>
        <!-- Pompón superior -->
        <circle cx="100" cy="17" r="8" fill="#FFC93C" stroke="#1B1B1F" stroke-width="2.5"/>
      </g>
    `,
  },

  "hat-cap-back": {
    slot: "head",
    svg: `
      <g class="acc acc-cap-back">
        <!-- Visera hacia atrás -->
        <path d="M132 45 L164 49 Q168 56 158 60 L128 56 Z" fill="#1B1B1F" stroke="#1B1B1F" stroke-width="2.2" stroke-linejoin="round"/>
        <!-- Corona de la gorra -->
        <path d="M58 55 Q60 22 100 22 Q138 22 140 55 Z" fill="#1D4ED8" stroke="#1B1B1F" stroke-width="2.5" stroke-linejoin="round"/>
        <!-- Ajuste trasero -->
        <rect x="116" y="46" width="18" height="7" rx="3" fill="#FFF8EC" stroke="#1B1B1F" stroke-width="1.8"/>
        <!-- Botón y detalle -->
        <circle cx="99" cy="21" r="4" fill="#FFC93C" stroke="#1B1B1F" stroke-width="2"/>
        <path d="M74 44 L86 34 L98 44" fill="none" stroke="#FFC93C" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
    `,
  },

  "hat-crown": {
    slot: "head",
    svg: `
      <g class="acc acc-crown">
        <path d="M66 52 L60 22 L82 36 L100 14 L118 36 L140 22 L134 52 Z" fill="#FFC93C" stroke="#1B1B1F" stroke-width="2.5" stroke-linejoin="round"/>
        <rect x="66" y="46" width="68" height="8" rx="3" fill="#E6A817" stroke="#1B1B1F" stroke-width="2"/>
        <circle cx="100" cy="36" r="4.5" fill="#E63946"/>
        <circle cx="78" cy="40" r="3.5" fill="#1D4ED8"/>
        <circle cx="122" cy="40" r="3.5" fill="#1D4ED8"/>
      </g>
    `,
  },

  "hat-straw": {
    slot: "head",
    svg: `
      <g class="acc acc-straw">
        <!-- Ala del sombrero -->
        <ellipse cx="100" cy="52" rx="58" ry="11" fill="#F2C879" stroke="#1B1B1F" stroke-width="2.5"/>
        <!-- Copa -->
        <path d="M68 50 Q72 22 100 22 Q128 22 132 50 Z" fill="#F6D592" stroke="#1B1B1F" stroke-width="2.5"/>
        <!-- Cinta tropical -->
        <path d="M69 44 Q100 50 131 44 L132 50 Q100 56 68 50 Z" fill="#0F3D3E"/>
        <circle cx="126" cy="46" r="5" fill="#E63946"/>
      </g>
    `,
  },

  // --- EYES ---
  "eyes-sunglasses": {
    slot: "eyes",
    svg: `
      <g class="acc acc-sunglasses">
        <rect x="62" y="66" width="32" height="20" rx="6" fill="#1B1B1F" stroke="#FFC93C" stroke-width="2.2"/>
        <rect x="106" y="66" width="32" height="20" rx="6" fill="#1B1B1F" stroke="#FFC93C" stroke-width="2.2"/>
        <line x1="94" y1="74" x2="106" y2="74" stroke="#FFC93C" stroke-width="3"/>
        <line x1="68" y1="71" x2="77" y2="81" stroke="rgba(255,255,255,0.45)" stroke-width="2.5" stroke-linecap="round"/>
        <line x1="112" y1="71" x2="121" y2="81" stroke="rgba(255,255,255,0.45)" stroke-width="2.5" stroke-linecap="round"/>
      </g>
    `,
  },

  "eyes-round": {
    slot: "eyes",
    svg: `
      <g class="acc acc-round">
        <circle cx="78" cy="76" r="14" fill="rgba(255,248,236,0.28)" stroke="#0F3D3E" stroke-width="3.2"/>
        <circle cx="122" cy="76" r="14" fill="rgba(255,248,236,0.28)" stroke="#0F3D3E" stroke-width="3.2"/>
        <path d="M92 75 Q100 71 108 75" fill="none" stroke="#0F3D3E" stroke-width="3"/>
      </g>
    `,
  },

  "eyes-star": {
    slot: "eyes",
    svg: `
      <g class="acc acc-star">
        <polygon points="78,60 83,70 94,71 86,79 88,90 78,84 68,90 70,79 62,71 73,70" fill="#FFC93C" fill-opacity="0.88" stroke="#1B1B1F" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="122,60 127,70 138,71 130,79 132,90 122,84 112,90 114,79 106,71 117,70" fill="#FFC93C" fill-opacity="0.88" stroke="#1B1B1F" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="92" y1="75" x2="108" y2="75" stroke="#1B1B1F" stroke-width="2.6"/>
      </g>
    `,
  },

  // --- NECK ---
  "neck-scarf": {
    slot: "neck",
    svg: `
      <g class="acc acc-scarf">
        <path d="M68 112 Q100 126 132 112 L134 126 Q100 140 66 126 Z" fill="#1D4ED8" stroke="#1B1B1F" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M112 122 L126 120 L132 152 L114 150 Z" fill="#1D4ED8" stroke="#1B1B1F" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="76" y1="120" x2="124" y2="120" stroke="#FFC93C" stroke-width="3" stroke-dasharray="6 4"/>
        <line x1="115" y1="142" x2="129" y2="144" stroke="#FFC93C" stroke-width="3"/>
      </g>
    `,
  },

  "neck-bowtie": {
    slot: "neck",
    svg: `
      <g class="acc acc-bowtie">
        <polygon points="100,124 78,113 78,135" fill="#0F3D3E" stroke="#1B1B1F" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="100,124 122,113 122,135" fill="#0F3D3E" stroke="#1B1B1F" stroke-width="2.2" stroke-linejoin="round"/>
        <circle cx="100" cy="124" r="6" fill="#FFC93C" stroke="#1B1B1F" stroke-width="2.2"/>
      </g>
    `,
  },

  "neck-medal": {
    slot: "neck",
    svg: `
      <g class="acc acc-medal">
        <path d="M78 110 L96 138 L104 138 L122 110" fill="none" stroke="#1D4ED8" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="100" cy="146" r="12" fill="#FFC93C" stroke="#1B1B1F" stroke-width="2.4"/>
        <polygon points="100,138 102.5,143 108,143.5 104,147 105,152.5 100,149.8 95,152.5 96,147 92,143.5 97.5,143" fill="#FFF8EC"/>
      </g>
    `,
  },

  // --- BODY ---
  "body-poncho": {
    slot: "body",
    svg: `
      <g class="acc acc-poncho">
        <path d="M62 122 Q100 132 138 122 L152 164 Q100 182 48 164 Z" fill="#0F3D3E" stroke="#1B1B1F" stroke-width="2.5" stroke-linejoin="round"/>
        <!-- Franjas geométricas andinas -->
        <path d="M56 146 Q100 160 144 146" fill="none" stroke="#E63946" stroke-width="9"/>
        <polyline points="58,148 68,143 78,153 88,144 98,155 108,144 118,153 128,143 138,150" fill="none" stroke="#FFC93C" stroke-width="2.6" stroke-linejoin="round"/>
        <!-- Flecos inferiores -->
        <line x1="60" y1="167" x2="60" y2="174" stroke="#FFC93C" stroke-width="3" stroke-linecap="round"/>
        <line x1="76" y1="171" x2="76" y2="178" stroke="#FFC93C" stroke-width="3" stroke-linecap="round"/>
        <line x1="92" y1="173" x2="92" y2="180" stroke="#FFC93C" stroke-width="3" stroke-linecap="round"/>
        <line x1="108" y1="173" x2="108" y2="180" stroke="#FFC93C" stroke-width="3" stroke-linecap="round"/>
        <line x1="124" y1="171" x2="124" y2="178" stroke="#FFC93C" stroke-width="3" stroke-linecap="round"/>
        <line x1="140" y1="167" x2="140" y2="174" stroke="#FFC93C" stroke-width="3" stroke-linecap="round"/>
      </g>
    `,
  },

  "body-jersey": {
    slot: "body",
    svg: `
      <g class="acc acc-jersey">
        <path d="M66 122 Q100 134 134 122 L140 166 Q100 176 60 166 Z" fill="#FFF8EC" stroke="#1B1B1F" stroke-width="2.5" stroke-linejoin="round"/>
        <!-- Franja diagonal roja -->
        <path d="M72 124 L134 156 L132 167 L66 135 Z" fill="#E63946"/>
        <text x="100" y="156" text-anchor="middle" font-size="16" font-weight="900" fill="#1B1B1F" font-family="ui-rounded, system-ui, sans-serif">10</text>
      </g>
    `,
  },
});

/**
 * Devuelve el fragmento SVG del accesorio indicado o cadena vacía.
 * @param {string|null|undefined} itemId
 * @returns {string}
 */
export function getAccessorySvg(itemId) {
  if (!itemId || !Object.hasOwn(WARDROBE_ITEMS, itemId)) return "";
  return WARDROBE_ITEMS[itemId].svg;
}

/**
 * Genera un pequeño SVG de vista previa centrado para un ítem de la tienda.
 * @param {string} itemId
 * @returns {string}
 */
export function renderAccessoryPreviewSvg(itemId) {
  const item = WARDROBE_ITEMS[itemId];
  if (!item) return "";
  const viewBoxes = {
    head: "38 6 136 112",
    eyes: "52 50 96 54",
    neck: "60 100 80 68",
    body: "40 112 120 76",
  };
  const vb = viewBoxes[item.slot] ?? "0 0 200 200";
  return `<svg viewBox="${vb}" class="shop-preview-svg" aria-hidden="true">${item.svg}</svg>`;
}
