/**
 * Pantalla #/sin-filtro — Consentimiento explícito +18 para Modo Sin Filtro.
 * - Advertencia exacta del contrato.
 * - Casilla "Tengo 18 años o más", año de nacimiento (validado localmente, NO persistido),
 *   confirmación de cumpleaños si cumple 18 este año, casilla "Acepto lenguaje vulgar".
 * - Llama confirmAge18(), luego setSincereMode(true), comprueba ok y respeta age_required.
 */
import { clear, el, isSincereActive, showToast } from "../dom.js";
import { deps } from "../deps.js";
import { mountMascot } from "../mascot.js";
import { navigate } from "../../router.js";

const WARNING_TEXT =
  "Pico te va a roastear con groserías y humor pesado cuando te equivoques. Se burla de tu pronunciación, no de ti. Puedes apagarlo cuando quieras.";

export async function render(container) {
  const currentYear = new Date().getFullYear();
  let is18Checked = false;
  let birthYearVal = "";
  let bdayPassedChecked = false;
  let acceptVulgarChecked = false;
  let errorText = "";
  let activated = isSincereActive(deps.state.getState());

  function paint() {
    const st = deps.state.getState();
    clear(container);

    const mascotEl = el("div", { style: { display: "flex", justifyContent: "center" } });
    const mascot = mountMascot(mascotEl, {
      mood: activated ? "smug" : "happy",
      equipped: st.inventory.equipped,
      size: 132,
    });

    const parsedYear = Number(birthYearVal);
    const turns18ThisYear = Number.isInteger(parsedYear) && currentYear - parsedYear === 18;

    const form = el("form", {
      class: "card stack",
      onSubmit: (e) => {
        e.preventDefault();
        errorText = "";

        if (!is18Checked) {
          errorText = "Debes confirmar que tienes 18 años o más.";
          paint();
          return;
        }
        if (!Number.isInteger(parsedYear) || parsedYear < 1900 || parsedYear > currentYear) {
          errorText = "Ingresa un año de nacimiento válido (4 dígitos).";
          paint();
          return;
        }
        const ageDiff = currentYear - parsedYear;
        if (ageDiff < 18) {
          errorText = "El Modo Sin Filtro está disponible únicamente para personas de 18 años o más.";
          paint();
          return;
        }
        if (ageDiff === 18 && !bdayPassedChecked) {
          errorText = "Como cumples 18 este año, debes confirmar que tu cumpleaños ya pasó.";
          paint();
          return;
        }
        if (!acceptVulgarChecked) {
          errorText = "Debes marcar «Acepto lenguaje vulgar» para activar este modo.";
          paint();
          return;
        }

        // Conservar SOLO los campos de confirmación del contrato (sin guardar año de nacimiento)
        deps.state.confirmAge18();
        const res = deps.state.setSincereMode(true);
        if (!res.ok) {
          errorText = res.reason === "age_required"
            ? "Se requiere confirmación de mayoría de edad para activar este modo."
            : "No se pudo activar el Modo Sin Filtro.";
          paint();
          return;
        }

        activated = true;
        mascot.setMood("smug");
        showToast("Modo Sin Filtro activado. ¡Prepárate, causa!");
        paint();
      },
    });

    const chk18 = el("input", {
      type: "checkbox",
      checked: is18Checked,
      onChange: () => { is18Checked = chk18.checked; },
    });

    const yearInput = el("input", {
      id: "sf-year",
      type: "number",
      class: "input",
      min: 1900,
      max: currentYear,
      placeholder: "Ej. 1998",
      value: birthYearVal,
      onInput: () => {
        const was18 = turns18ThisYear;
        birthYearVal = yearInput.value.trim();
        const now18 = Number.isInteger(Number(birthYearVal)) && currentYear - Number(birthYearVal) === 18;
        if (was18 !== now18) {
          bdayPassedChecked = false;
          paint();
          const elRef = container.querySelector("#sf-year");
          if (elRef) elRef.focus();
        }
      },
    });

    const chkBday = el("input", {
      type: "checkbox",
      checked: bdayPassedChecked,
      onChange: () => { bdayPassedChecked = chkBday.checked; },
    });

    const chkVulgar = el("input", {
      type: "checkbox",
      checked: acceptVulgarChecked,
      onChange: () => { acceptVulgarChecked = chkVulgar.checked; },
    });

    form.append(
      el("h1", {}, "Modo Sin Filtro (+18)"),
      el("div", { class: "notice notice--warn", role: "alert" }, WARNING_TEXT)
    );

    if (activated) {
      form.append(
        el(
          "div",
          { class: "stack-sm" },
          el("div", { class: "speech-bubble speech-bubble--roast" }, "Modo Sin Filtro activo. Ahora sí, a hablar sin miedo… y sin excusas."),
          el(
            "button",
            {
              type: "button",
              class: "btn btn--outline btn--block",
              onClick: () => {
                deps.state.setSincereMode(false);
                activated = false;
                showToast("Modo Sin Filtro apagado");
                paint();
              },
            },
            "Apagar Modo Sin Filtro"
          ),
          el("a", { class: "btn btn--primary btn--block", href: "#/inicio" }, "Volver al Inicio")
        )
      );
    } else {
      form.append(
        el("label", { class: "checkbox-row" }, chk18, el("span", {}, "Tengo 18 años o más")),
        el(
          "div",
          { class: "field" },
          el("label", { for: "sf-year" }, "Año de nacimiento (solo se valida aquí, no se guarda)"),
          yearInput
        )
      );
      if (turns18ThisYear) {
        form.append(
          el("label", { class: "checkbox-row" }, chkBday, el("span", {}, "Confirmo que ya pasó mi cumpleaños este año"))
        );
      }
      form.append(
        el("label", { class: "checkbox-row" }, chkVulgar, el("span", {}, "Acepto lenguaje vulgar"))
      );
      if (errorText) {
        form.append(el("div", { class: "notice notice--error small", role: "alert" }, errorText));
      }
      form.append(
        el("button", { type: "submit", class: "btn btn--primary btn--block" }, "Activar Modo Sin Filtro"),
        el("button", { type: "button", class: "btn btn--ghost btn--block", onClick: () => navigate("#/ajustes") }, "Cancelar y volver a Ajustes")
      );
    }

    container.append(el("section", { class: "stack" }, mascotEl, form));
  }

  paint();
}
