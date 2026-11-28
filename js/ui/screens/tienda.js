/**
 * Pantalla #/tienda — 12 accesorios agrupados por ranura con vista previa en vivo de Pico.
 * Usa getShop(), buyItem() y equipItem() manejando todos los resultados del contrato.
 */
import { clear, el, showToast } from "../dom.js";
import { deps } from "../deps.js";
import { mountMascot } from "../mascot.js";
import { renderAccessoryPreviewSvg, WARDROBE_SLOTS } from "../wardrobe.js";

const SLOT_ORDER = ["head", "eyes", "neck", "body"];

export async function render(container) {
  const items = await deps.content.getShop();
  if (!container.isConnected) return;
  let previewOverride = null; // { slot, itemId } para probar antes de comprar

  function paint() {
    const st = deps.state.getState();
    const effectiveEquipped = {
      ...st.inventory.equipped,
      ...(previewOverride ? { [previewOverride.slot]: previewOverride.itemId } : {}),
    };

    clear(container);

    const mascotEl = el("div", { style: { display: "flex", justifyContent: "center" } });
    mountMascot(mascotEl, {
      mood: "happy",
      equipped: effectiveEquipped,
      size: 148,
    });

    const previewCard = el(
      "section",
      { class: "card card--highlight stack-sm", style: { textAlign: "center" } },
      el("div", { class: "row-between" }, el("h1", { style: { color: "var(--text-on-dark)", marginBottom: "0" } }, "Tienda de Pico"), el("span", { class: "badge badge--sun" }, `🪙 ${st.coins}`)),
      mascotEl,
      previewOverride
        ? el(
            "div",
            { class: "row", style: { justifyContent: "center" } },
            el("span", { class: "small" }, "Vista previa activa"),
            el("button", { type: "button", class: "btn btn--sun btn--sm", onClick: () => { previewOverride = null; paint(); } }, "Quitar vista previa")
          )
        : el("p", { class: "small", style: { opacity: "0.9", marginBottom: "0" } }, "Compra accesorios con tus monedas y viste a Pico como quieras.")
    );

    const root = el("div", { class: "stack" }, previewCard);

    for (const slot of SLOT_ORDER) {
      const slotItems = items.filter((it) => it.slot === slot);
      const equippedId = st.inventory.equipped[slot];

      const groupHeader = el(
        "div",
        { class: "row-between" },
        el("h2", { style: { marginBottom: "0" } }, WARDROBE_SLOTS[slot] ?? slot),
        equippedId
          ? el(
              "button",
              {
                type: "button",
                class: "btn btn--ghost btn--sm",
                onClick: () => {
                  deps.state.equipItem(null, slot);
                  previewOverride = null;
                  showToast(`Quitaste el accesorio de ${WARDROBE_SLOTS[slot].toLowerCase()}.`);
                  paint();
                },
              },
              "Quitar equipado"
            )
          : null
      );

      const grid = el("div", { class: "shop-grid" });

      for (const item of slotItems) {
        const owned = st.inventory.owned.includes(item.id);
        const equipped = equippedId === item.id;

        const svgWrap = el("div");
        svgWrap.innerHTML = renderAccessoryPreviewSvg(item.id);

        let actionBtn;
        if (equipped) {
          actionBtn = el(
            "button",
            {
              type: "button",
              class: "btn btn--outline btn--sm btn--block",
              onClick: () => {
                deps.state.equipItem(null, item.slot);
                previewOverride = null;
                paint();
              },
            },
            "✓ Equipado (quitar)"
          );
        } else if (owned) {
          actionBtn = el(
            "button",
            {
              type: "button",
              class: "btn btn--secondary btn--sm btn--block",
              onClick: () => {
                deps.state.equipItem(item.id, item.slot);
                previewOverride = null;
                showToast(`¡Pico ahora usa ${item.name}!`);
                paint();
              },
            },
            "Equipar"
          );
        } else {
          actionBtn = el(
            "button",
            {
              type: "button",
              class: "btn btn--primary btn--sm btn--block",
              onClick: () => {
                const res = deps.state.buyItem(item.id);
                if (res.ok) {
                  deps.state.equipItem(item.id, item.slot);
                  previewOverride = null;
                  showToast(`¡Compraste y equipaste ${item.name}!`);
                  paint();
                } else if (res.reason === "coins") {
                  showToast(`Te faltan ${item.price - st.coins} monedas para ${item.name}.`);
                } else if (res.reason === "owned") {
                  showToast("Ya tienes este accesorio.");
                  paint();
                } else {
                  showToast("No se pudo comprar este artículo.");
                }
              },
            },
            `Comprar · 🪙 ${item.price}`
          );
        }

        const previewBtn = !owned
          ? el(
              "button",
              {
                type: "button",
                class: "btn btn--ghost btn--sm btn--block",
                onClick: () => {
                  previewOverride = { slot: item.slot, itemId: item.id };
                  paint();
                },
              },
              "👁️ Probar"
            )
          : null;

        grid.append(
          el(
            "article",
            { class: `shop-item ${equipped ? "shop-item--equipped" : ""}` },
            svgWrap,
            el("strong", { class: "small" }, item.name),
            actionBtn,
            previewBtn
          )
        );
      }

      root.append(el("section", { class: "stack-sm" }, groupHeader, grid));
    }

    container.append(root);
  }

  paint();
}
