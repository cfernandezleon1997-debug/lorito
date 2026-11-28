/**
 * Pantalla #/amigos — Código propio, compartir tarjeta (#/amigos?add=<encodeShareCard>),
 * confirmación antes de addFriend, ingreso por enlace o código (validando isValidCode),
 * podio semanal top 3 con Picos vestidos y etiqueta en línea / sin conexión.
 */
import { clear, el, showToast } from "../dom.js";
import { deps } from "../deps.js";
import { DEFAULT_EQUIPPED, mountMascot } from "../mascot.js";
import { navigate } from "../../router.js";

function extractTokenFromInput(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return { type: "empty" };

  // Enlace completo o hash con ?add=
  const addMatch = trimmed.match(/[?&]add=([A-Za-z0-9_-]+)/);
  if (addMatch) return { type: "cardToken", value: addMatch[1] };

  // Código de 6 caracteres
  const upper = trimmed.toUpperCase();
  if (upper.length === 6 && deps.friends.isValidCode(upper)) {
    return { type: "code", value: upper };
  }

  // Posible tarjeta base64url pegada directamente
  if (/^[A-Za-z0-9_-]{16,}$/.test(trimmed)) {
    return { type: "cardToken", value: trimmed };
  }

  return { type: "invalid", value: trimmed };
}

export async function render(container, { query } = {}) {
  let pendingCard = null;
  let pendingError = null;

  const incoming = query?.get("add");
  if (incoming) {
    const decoded = deps.friends.decodeShareCard(incoming);
    const meCode = deps.state.getState().profile.friendCode;
    if (!decoded) {
      pendingError = "El enlace de tarjeta no es válido o está incompleto.";
    } else if (decoded.code === meCode) {
      pendingError = "Esa tarjeta es tuya. Compártela con tus amigos para que te agreguen.";
    } else {
      pendingCard = decoded;
    }
  }

  async function paint() {
    const st = deps.state.getState();
    const weekId = deps.dates.isoWeekId(deps.dates.todayLocal());
    const myWeekly = st.xp.weekId === weekId ? st.xp.weekly : 0;
    const myCardData = {
      code: st.profile.friendCode,
      name: (st.profile.name || "Viajero").slice(0, 20),
      weekly: myWeekly,
      weekId,
    };

    const encoded = deps.friends.encodeShareCard(myCardData);
    const baseUrl = `${location.origin}${location.pathname}`;
    const shareUrl = `${baseUrl}#/amigos?add=${encoded}`;

    const board = await deps.leaderboard.getLeaderboard();
    if (!container.isConnected) return;

    clear(container);
    const root = el("section", { class: "stack" });

    // Confirmación de tarjeta recibida por enlace (?add=...) o entrada manual
    if (pendingError) {
      root.append(
        el(
          "div",
          { class: "card notice--error stack-sm" },
          el("strong", {}, "No se pudo leer la tarjeta"),
          el("p", { class: "small", style: { marginBottom: "0" } }, pendingError),
          el("button", { type: "button", class: "btn btn--outline btn--sm", onClick: () => { pendingError = null; navigate("#/amigos"); } }, "Entendido")
        )
      );
    }

    if (pendingCard) {
      root.append(
        el(
          "div",
          { class: "card card--warm stack-sm", role: "region", "aria-label": "Confirmar amistad" },
          el("h2", {}, "¿Agregar a esta persona?"),
          el("p", {}, `Nombre: ${pendingCard.name || "Sin nombre"}`),
          el("p", { class: "muted small" }, `Código: ${pendingCard.code} · ${pendingCard.weekly} XP (semana ${pendingCard.weekId})`),
          el(
            "div",
            { class: "row" },
            el(
              "button",
              {
                type: "button",
                class: "btn btn--primary",
                style: { flex: "1" },
                onClick: () => {
                  deps.friends.addFriend(pendingCard);
                  showToast(`¡Agregaste a ${pendingCard.name || pendingCard.code}!`);
                  pendingCard = null;
                  navigate("#/amigos");
                },
              },
              "✓ Confirmar y agregar"
            ),
            el(
              "button",
              {
                type: "button",
                class: "btn btn--outline",
                onClick: () => {
                  pendingCard = null;
                  navigate("#/amigos");
                },
              },
              "Cancelar"
            )
          )
        )
      );
    }

    // Mi código y compartir tarjeta
    const myCardBox = el(
      "div",
      { class: "card stack-sm" },
      el("h1", {}, "Amigos y podio semanal"),
      el(
        "div",
        { class: "row-between" },
        el("div", {}, el("span", { class: "muted small" }, "Tu código de amigo"), el("div", { style: { fontSize: "1.4rem", fontWeight: "900", letterSpacing: "0.1em" } }, st.profile.friendCode)),
        el(
          "button",
          {
            type: "button",
            class: "btn btn--outline btn--sm",
            onClick: async () => {
              try {
                await navigator.clipboard.writeText(st.profile.friendCode);
                showToast("Código copiado");
              } catch {
                showToast(`Tu código es ${st.profile.friendCode}`);
              }
            },
          },
          "📋 Copiar código"
        )
      ),
      el(
        "button",
        {
          type: "button",
          class: "btn btn--primary btn--block",
          onClick: async () => {
            if (navigator.share) {
              try {
                await navigator.share({
                  title: "Lorito — Mi tarjeta semanal",
                  text: `¡Agrégame en Lorito! Soy ${myCardData.name} (${myCardData.code}).`,
                  url: shareUrl,
                });
                return;
              } catch {
                // Si el usuario cancela o falla share, cae a copiar enlace
              }
            }
            try {
              await navigator.clipboard.writeText(shareUrl);
              showToast("Enlace de tarjeta copiado al portapapeles");
            } catch {
              showToast("Copia este enlace desde el campo de abajo");
            }
          },
        },
        "📤 Compartir mi tarjeta"
      )
    );

    // Agregar por enlace o código
    const addInput = el("input", {
      id: "friend-add-input",
      type: "text",
      class: "input",
      placeholder: "Pega un enlace #/amigos?add=... o código de 6 letras",
    });
    const addMsg = el("div", { "aria-live": "polite" });

    const addForm = el(
      "form",
      {
        class: "card stack-sm",
        onSubmit: (e) => {
          e.preventDefault();
          clear(addMsg);
          const parsed = extractTokenFromInput(addInput.value);
          if (parsed.type === "empty") return;

          if (parsed.type === "cardToken") {
            const card = deps.friends.decodeShareCard(parsed.value);
            if (!card) {
              addMsg.append(el("div", { class: "notice notice--error small" }, "La tarjeta ingresada no es válida."));
              return;
            }
            if (card.code === st.profile.friendCode) {
              addMsg.append(el("div", { class: "notice notice--warn small" }, "No puedes agregarte a ti mismo."));
              return;
            }
            pendingCard = card;
            addInput.value = "";
            paint();
            return;
          }

          if (parsed.type === "code") {
            const knownFriend = st.friends.find((f) => f.code === parsed.value);
            const knownRow = board.rows.find((r) => r.code === parsed.value && !r.me);
            if (knownFriend || knownRow) {
              const source = knownFriend ?? { code: knownRow.code, name: knownRow.name, weekly: knownRow.weekly, weekId };
              pendingCard = { code: source.code, name: source.name, weekly: source.weekly, weekId: source.weekId || weekId };
              addInput.value = "";
              paint();
            } else {
              addMsg.append(
                el(
                  "div",
                  { class: "notice notice--info small" },
                  `El código ${parsed.value} tiene formato válido, pero en Lorito v1 no hay búsqueda remota por código. Pídele a tu amigo su enlace de tarjeta («Compartir mi tarjeta») para agregarlo.`
                )
              );
            }
            return;
          }

          addMsg.append(el("div", { class: "notice notice--error small" }, "Formato no reconocido. Ingresa un enlace de tarjeta válido o un código de 6 caracteres."));
        },
      },
      el("label", { for: "friend-add-input", style: { fontWeight: "800" } }, "Agregar amigo por enlace o código"),
      addInput,
      el("button", { type: "submit", class: "btn btn--secondary btn--block" }, "Verificar y agregar"),
      addMsg
    );

    // Podio semanal top 3 + lista
    const top3 = board.rows.slice(0, 3);
    const podiumOrder = [top3[1], top3[0], top3[2]].filter(Boolean);

    const podiumEl = el("div", { class: "podium" });
    for (const row of podiumOrder) {
      const rank = board.rows.indexOf(row) + 1;
      const picoWrap = el("div");
      const outfit = row.equipped ?? (row.me ? st.inventory.equipped : DEFAULT_EQUIPPED);
      mountMascot(picoWrap, { mood: rank === 1 ? "happy" : "listening", equipped: outfit, size: rank === 1 ? 74 : 60 });
      podiumEl.append(
        el(
          "div",
          { class: `podium-slot podium-slot--${rank}` },
          el("span", { class: "badge badge--sun" }, `#${rank}`),
          picoWrap,
          el("strong", { class: "small" }, row.name || row.code),
          el("span", { class: "muted small" }, `${row.weekly} XP`)
        )
      );
    }

    const listEl = el("div", { class: "stack-sm" });
    board.rows.forEach((row, index) => {
      listEl.append(
        el(
          "div",
          { class: "row-between card card--warm", style: { padding: "10px 14px" } },
          el(
            "div",
            { class: "row" },
            el("strong", {}, `#${index + 1}`),
            el("div", {}, el("strong", {}, `${row.name || row.code}${row.me ? " (Tú)" : ""}`), el("div", { class: "muted small" }, `Código: ${row.code}`))
          ),
          el(
            "div",
            { class: "row" },
            el("span", { class: "badge badge--accent" }, `${row.weekly} XP`),
            !row.me
              ? el(
                  "button",
                  {
                    type: "button",
                    class: "btn btn--ghost btn--sm",
                    "aria-label": `Quitar a ${row.name || row.code}`,
                    onClick: () => {
                      deps.friends.removeFriend(row.code);
                      showToast("Amigo eliminado de tu lista.");
                      paint();
                    },
                  },
                  "✕"
                )
              : null
          )
        )
      );
    });

    const boardCard = el(
      "section",
      { class: "card stack" },
      el(
        "div",
        { class: "row-between" },
        el("h2", { style: { marginBottom: "0" } }, `Podio semanal (${weekId})`),
        el("span", { class: `badge ${board.online ? "badge--ok" : "badge--sun"}` }, board.online ? "🟢 En línea" : "⚪ Sin conexión")
      ),
      podiumEl,
      listEl
    );

    root.append(myCardBox, addForm, boardCard);
    container.append(root);
  }

  await paint();
}
