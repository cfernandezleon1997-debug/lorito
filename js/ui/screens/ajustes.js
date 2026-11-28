/**
 * Pantalla #/ajustes — Idioma, nivel, meta, voz/velocidad con prueba, sonido,
 * modo IA (proxy / ownKey password + probar con aviso de cuota / off),
 * Modo Sin Filtro (+18), exportar/importar JSON seguro (sin ownApiKey y
 * reiniciando consentimiento Sin Filtro al importar), borrar todo con doble confirmación.
 */
import { clear, el, isSincereActive, showToast } from "../dom.js";
import { deps } from "../deps.js";
import { navigate } from "../../router.js";

function validateImportedState(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return "El archivo no es un objeto JSON válido.";
  if (data.version !== 1) return "Versión de respaldo incompatible (se requiere version: 1).";
  if (typeof data.onboardingDone !== "boolean") return "Falta el campo onboardingDone.";
  if (!data.profile || typeof data.profile !== "object" || typeof data.profile.friendCode !== "string") {
    return "Estructura de perfil inválida.";
  }
  if (!data.settings || typeof data.settings !== "object") return "Estructura de ajustes inválida.";
  if (!data.progress || typeof data.progress !== "object" || !data.progress.en || !data.progress.pt) {
    return "Estructura de progreso inválida.";
  }
  if (!data.xp || typeof data.xp.total !== "number") return "Estructura de XP inválida.";
  if (typeof data.coins !== "number" || !Number.isFinite(data.coins)) return "Saldo de monedas inválido.";
  if (!data.streak || typeof data.streak.current !== "number") return "Estructura de racha inválida.";
  if (!data.inventory || !Array.isArray(data.inventory.owned) || !data.inventory.equipped) {
    return "Estructura de inventario inválida.";
  }
  if (!Array.isArray(data.friends)) return "Lista de amigos inválida.";
  return null;
}

export function destroy() {
  deps.tts?.stop();
}

export async function render(container) {
  let confirmResetStep = false;
  let testingAi = false;
  let aiTestMsg = "";

  function paint() {
    const st = deps.state.getState();
    const s = st.settings;
    const voicesEn = deps.tts.isTTSSupported() ? deps.tts.listVoices("en") : [];
    const voicesPt = deps.tts.isTTSSupported() ? deps.tts.listVoices("pt") : [];
    const sincereActive = isSincereActive(st);

    clear(container);
    const root = el("section", { class: "stack" }, el("h1", {}, "Ajustes"));

    // 1) Aprendizaje
    const langSel = el(
      "select",
      {
        id: "set-lang",
        class: "select",
        onChange: () => { deps.state.setSettings({ targetLang: langSel.value }); paint(); },
      },
      el("option", { value: "en", selected: s.targetLang === "en" }, "🇺🇸 Inglés (Estados Unidos)"),
      el("option", { value: "pt", selected: s.targetLang === "pt" }, "🇧🇷 Portugués (Brasil)")
    );

    const levelSel = el(
      "select",
      {
        id: "set-level",
        class: "select",
        onChange: () => { deps.state.setSettings({ level: levelSel.value }); showToast(`Nivel actualizado a ${levelSel.value}`); },
      },
      el("option", { value: "A1", selected: s.level === "A1" }, "A1 — Principiante"),
      el("option", { value: "A2", selected: s.level === "A2" }, "A2 — Básico intermedio")
    );

    const goalSel = el(
      "select",
      {
        id: "set-goal",
        class: "select",
        onChange: () => { deps.state.setSettings({ goal: goalSel.value }); },
      },
      ...[
        ["viaje", "Viaje"],
        ["trabajo", "Trabajo"],
        ["estudios", "Estudios"],
        ["conversar", "Conversar"],
        ["diversion", "Diversión"],
      ].map(([v, label]) => el("option", { value: v, selected: s.goal === v }, label))
    );

    const minSel = el(
      "select",
      {
        id: "set-min",
        class: "select",
        onChange: () => { deps.state.setSettings({ dailyMinutes: Number(minSel.value) }); },
      },
      ...[5, 10, 15, 20].map((m) => el("option", { value: String(m), selected: s.dailyMinutes === m }, `${m} minutos diarios`))
    );

    root.append(
      el(
        "div",
        { class: "card stack-sm" },
        el("h2", {}, "Aprendizaje"),
        el("div", { class: "field" }, el("label", { for: "set-lang" }, "Idioma actual"), langSel),
        el("div", { class: "field" }, el("label", { for: "set-level" }, "Nivel"), levelSel),
        el("div", { class: "field" }, el("label", { for: "set-goal" }, "Motivo"), goalSel),
        el("div", { class: "field" }, el("label", { for: "set-min" }, "Meta diaria"), minSel)
      )
    );

    // 2) Voz y sonido
    const voiceEnSel = el(
      "select",
      {
        id: "set-voice-en",
        class: "select",
        onChange: () => { deps.state.setSettings({ voiceURI: { en: voiceEnSel.value || null } }); },
      },
      el("option", { value: "", selected: !s.voiceURI?.en }, "Automática (EN)"),
      ...voicesEn.map((v) => el("option", { value: v.voiceURI, selected: s.voiceURI?.en === v.voiceURI }, `${v.name} (${v.lang})`))
    );

    const voicePtSel = el(
      "select",
      {
        id: "set-voice-pt",
        class: "select",
        onChange: () => { deps.state.setSettings({ voiceURI: { pt: voicePtSel.value || null } }); },
      },
      el("option", { value: "", selected: !s.voiceURI?.pt }, "Automática (PT)"),
      ...voicesPt.map((v) => el("option", { value: v.voiceURI, selected: s.voiceURI?.pt === v.voiceURI }, `${v.name} (${v.lang})`))
    );

    const rateLabel = el("span", { class: "badge badge--accent" }, `${Number(s.ttsRate).toFixed(1)}×`);
    const rateInput = el("input", {
      id: "set-rate",
      type: "range",
      min: "0.6",
      max: "1.2",
      step: "0.1",
      value: String(s.ttsRate ?? 0.9),
      style: { width: "100%", minHeight: "48px" },
      onInput: () => {
        const val = Number(rateInput.value);
        rateLabel.textContent = `${val.toFixed(1)}×`;
        deps.state.setSettings({ ttsRate: val });
      },
    });

    const soundCheck = el("input", {
      type: "checkbox",
      checked: Boolean(s.soundOn),
      onChange: () => { deps.state.setSettings({ soundOn: soundCheck.checked }); },
    });

    root.append(
      el(
        "div",
        { class: "card stack-sm" },
        el("h2", {}, "Voz y sonido"),
        !deps.tts.isTTSSupported()
          ? el("div", { class: "notice notice--warn small" }, "Este navegador no expone síntesis de voz (speechSynthesis).")
          : null,
        el("div", { class: "field" }, el("label", { for: "set-voice-en" }, "Voz en inglés"), voiceEnSel),
        el("div", { class: "field" }, el("label", { for: "set-voice-pt" }, "Voz en portugués"), voicePtSel),
        el("div", { class: "field" }, el("div", { class: "row-between" }, el("label", { for: "set-rate" }, "Velocidad de voz"), rateLabel), rateInput),
        el(
          "button",
          {
            type: "button",
            class: "btn btn--outline btn--sm",
            disabled: !deps.tts.isTTSSupported(),
            onClick: () => {
              const latest = deps.state.getState().settings;
              const sample = latest.targetLang === "pt"
                ? "Olá! Vamos praticar português juntos."
                : "Hello! Let's practice English together.";
              deps.tts.stop();
              deps.tts.speak(sample, {
                lang: latest.targetLang,
                rate: latest.ttsRate,
                voiceURI: latest.voiceURI?.[latest.targetLang] ?? undefined,
              }).catch(() => {});
            },
          },
          "🔊 Probar voz"
        ),
        el("label", { class: "checkbox-row" }, soundCheck, el("span", {}, "Reproducir audio automáticamente en lecciones y charla"))
      )
    );

    // 3) Modo IA
    const aiModeSel = el(
      "select",
      {
        id: "set-ai-mode",
        class: "select",
        onChange: () => {
          deps.state.setSettings({ aiMode: aiModeSel.value });
          aiTestMsg = "";
          paint();
        },
      },
      el("option", { value: "proxy", selected: s.aiMode === "proxy" }, "Servidor Lorito (proxy)"),
      el("option", { value: "ownKey", selected: s.aiMode === "ownKey" }, "Mi propia clave de Gemini"),
      el("option", { value: "off", selected: s.aiMode === "off" }, "Apagado (sin charla IA)")
    );

    const keyInput = el("input", {
      id: "set-own-key",
      type: "password",
      class: "input",
      placeholder: "AIza…",
      value: s.ownApiKey || "",
      autocomplete: "off",
      onChange: () => {
        deps.state.setSettings({ ownApiKey: keyInput.value.trim() });
      },
    });

    const aiTestBtn = el(
      "button",
      {
        type: "button",
        class: "btn btn--secondary btn--sm",
        disabled: testingAi || s.aiMode === "off",
        onClick: async () => {
          if (s.aiMode === "ownKey") {
            deps.state.setSettings({ ownApiKey: keyInput.value.trim() });
          }
          testingAi = true;
          aiTestMsg = "Probando conexión con IA…";
          paint();
          try {
            const testSession = deps.chat.createChatSession({
              lang: deps.state.getState().settings.targetLang,
              level: deps.state.getState().settings.level,
              persona: "amable",
              topic: "libre",
            });
            const res = await testSession.send("Hi");
            aiTestMsg = `✓ Conexión exitosa. Respuesta de prueba: «${(res.reply || "").slice(0, 80)}» (consumió 1 mensaje de tu cuota diaria).`;
          } catch (err) {
            aiTestMsg = `✗ Error (${err?.code || "desconocido"}): ${err?.message_es || "No se pudo conectar."}`;
          } finally {
            testingAi = false;
            paint();
          }
        },
      },
      testingAi ? "Probando…" : "🧪 Probar conexión IA"
    );

    root.append(
      el(
        "div",
        { class: "card stack-sm" },
        el("h2", {}, "Charla con IA (Gemini)"),
        el("div", { class: "field" }, el("label", { for: "set-ai-mode" }, "Modo de conexión"), aiModeSel),
        s.aiMode === "ownKey"
          ? el(
              "div",
              { class: "field" },
              el("label", { for: "set-own-key" }, "Tu clave de API de Gemini (se guarda solo en este dispositivo)"),
              keyInput
            )
          : null,
        el("p", { class: "muted small", style: { marginBottom: "0" } }, "Aviso: el botón «Probar conexión IA» usa ChatSession.send; si responde con éxito, consume 1 mensaje de tu cuota diaria."),
        aiTestBtn,
        aiTestMsg ? el("div", { class: "notice notice--info small", role: "status", "aria-live": "polite" }, aiTestMsg) : null
      )
    );

    // 4) Modo Sin Filtro (+18)
    const sincereCheck = el("input", {
      type: "checkbox",
      checked: sincereActive,
      onChange: () => {
        const latest = deps.state.getState();
        if (sincereCheck.checked && !latest.profile.ageConfirmed18) {
          sincereCheck.checked = false;
          navigate("#/sin-filtro");
          return;
        }
        const res = deps.state.setSincereMode(sincereCheck.checked);
        if (!res.ok) {
          sincereCheck.checked = false;
          navigate("#/sin-filtro");
          return;
        }
        showToast(sincereCheck.checked ? "Modo Sin Filtro activado" : "Modo Sin Filtro apagado");
        paint();
      },
    });

    root.append(
      el(
        "div",
        { class: "card stack-sm" },
        el("h2", {}, "Modo Sin Filtro (+18)"),
        el("p", { class: "muted small" }, "Humor peruano picante y groserías suaves sobre tu pronunciación. Solo para mayores de 18 años."),
        el("label", { class: "checkbox-row" }, sincereCheck, el("span", {}, sincereActive ? "Activado (toca para apagar)" : "Apagado (toca para activar)")),
        !st.profile.ageConfirmed18
          ? el("a", { class: "btn btn--outline btn--sm", href: "#/sin-filtro" }, "Configurar consentimiento +18 →")
          : null
      )
    );

    // 5) Exportar / Importar JSON y Borrar todo
    const fileInput = el("input", {
      type: "file",
      accept: "application/json,.json",
      class: "sr-only",
      id: "import-json-input",
      onChange: async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const errMsg = validateImportedState(parsed);
          if (errMsg) {
            showToast(`Importación rechazada: ${errMsg}`);
            fileInput.value = "";
            return;
          }
          // Limpiar credenciales importadas y exigir consentimiento actual para Sin Filtro
          deps.state.update((draft) => {
            draft.version = 1;
            draft.onboardingDone = Boolean(parsed.onboardingDone);
            draft.profile = {
              name: String(parsed.profile.name ?? "").slice(0, 20),
              friendCode: String(parsed.profile.friendCode),
              createdAt: parsed.profile.createdAt || draft.profile.createdAt,
              ageConfirmed18: false,
              ageConfirmedAt: null,
            };
            draft.settings = {
              targetLang: parsed.settings.targetLang === "pt" ? "pt" : "en",
              level: parsed.settings.level === "A2" ? "A2" : "A1",
              goal: ["viaje", "trabajo", "estudios", "conversar", "diversion"].includes(parsed.settings.goal)
                ? parsed.settings.goal
                : "conversar",
              dailyMinutes: [5, 10, 15, 20].includes(Number(parsed.settings.dailyMinutes))
                ? Number(parsed.settings.dailyMinutes)
                : 10,
              sincereMode: false,
              ttsRate: Number.isFinite(Number(parsed.settings.ttsRate)) ? Number(parsed.settings.ttsRate) : 0.9,
              voiceURI: {
                en: parsed.settings.voiceURI?.en ?? null,
                pt: parsed.settings.voiceURI?.pt ?? null,
              },
              aiMode: ["proxy", "ownKey", "off"].includes(parsed.settings.aiMode) ? parsed.settings.aiMode : "proxy",
              ownApiKey: "",
              soundOn: parsed.settings.soundOn !== false,
            };
            draft.progress = { en: parsed.progress.en || {}, pt: parsed.progress.pt || {} };
            draft.xp = {
              total: Number(parsed.xp.total) || 0,
              weekId: String(parsed.xp.weekId || draft.xp.weekId),
              weekly: Number(parsed.xp.weekly) || 0,
            };
            draft.coins = Math.max(0, Math.floor(parsed.coins));
            draft.streak = {
              current: Number(parsed.streak.current) || 0,
              best: Number(parsed.streak.best) || 0,
              lastActiveDate: parsed.streak.lastActiveDate ?? null,
              freezes: Number(parsed.streak.freezes) || 0,
            };
            draft.inventory = {
              owned: Array.isArray(parsed.inventory.owned) ? parsed.inventory.owned.filter((x) => typeof x === "string") : [],
              equipped: {
                head: parsed.inventory.equipped?.head ?? null,
                eyes: parsed.inventory.equipped?.eyes ?? null,
                neck: parsed.inventory.equipped?.neck ?? null,
                body: parsed.inventory.equipped?.body ?? null,
              },
            };
            draft.friends = parsed.friends;
            draft.flashcards = parsed.flashcards && typeof parsed.flashcards === "object" ? parsed.flashcards : {};
            draft.aiUsage = parsed.aiUsage && typeof parsed.aiUsage === "object" ? parsed.aiUsage : { date: null, count: 0 };
            draft.dailyGoal = parsed.dailyGoal && typeof parsed.dailyGoal === "object" ? parsed.dailyGoal : { date: null, minutes: 0 };
          });
          showToast("Progreso importado. Las claves y el permiso +18 se limpiaron por seguridad.");
          paint();
        } catch {
          showToast("No se pudo leer el archivo JSON.");
        } finally {
          fileInput.value = "";
        }
      },
    });

    const dataCard = el(
      "div",
      { class: "card stack-sm" },
      el("h2", {}, "Tus datos locales"),
      el("p", { class: "muted small" }, "Todo tu progreso se guarda en este dispositivo. Al exportar, nunca incluimos tu clave de API."),
      el(
        "div",
        { class: "row" },
        el(
          "button",
          {
            type: "button",
            class: "btn btn--outline",
            style: { flex: "1" },
            onClick: () => {
              const snapshot = deps.state.getState();
              // Omitir ownApiKey de la exportación
              if (snapshot.settings) delete snapshot.settings.ownApiKey;
              const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = el("a", { href: url, download: `lorito-respaldo-${deps.dates.todayLocal()}.json` });
              document.body.appendChild(a);
              a.click();
              a.remove();
              URL.revokeObjectURL(url);
              showToast("Respaldo exportado sin tu clave de API.");
            },
          },
          "⬇️ Exportar JSON"
        ),
        el(
          "label",
          { for: "import-json-input", class: "btn btn--outline", style: { flex: "1" } },
          "⬆️ Importar JSON"
        ),
        fileInput
      )
    );

    const resetCard = el(
      "div",
      { class: "card card--danger stack-sm" },
      el("h2", {}, "Zona de reinicio"),
      !confirmResetStep
        ? el(
            "button",
            {
              type: "button",
              class: "btn btn--danger btn--block",
              onClick: () => {
                confirmResetStep = true;
                paint();
              },
            },
            "🗑️ Borrar todo mi progreso"
          )
        : el(
            "div",
            { class: "stack-sm" },
            el("p", { class: "small", style: { fontWeight: "800" } }, "Segunda confirmación: ¿seguro que quieres borrar tu perfil, racha, monedas, tarjetas y amigos? Esta acción no se puede deshacer."),
            el(
              "div",
              { class: "row" },
              el(
                "button",
                {
                  type: "button",
                  class: "btn btn--danger",
                  style: { flex: "1" },
                  onClick: () => {
                    deps.state.resetAll();
                    showToast("Todos los datos de Lorito fueron borrados.");
                    navigate("#/bienvenida");
                  },
                },
                "Sí, borrar definitivamente"
              ),
              el(
                "button",
                {
                  type: "button",
                  class: "btn btn--outline",
                  onClick: () => {
                    confirmResetStep = false;
                    paint();
                  },
                },
                "Cancelar"
              )
            )
          )
    );

    root.append(dataCard, resetCard);
    container.append(root);
  }

  paint();
}
