/**
 * Punto de entrada de Lorito (Módulo C).
 * - Inicializa dependencias y TTS.
 * - Monta barra superior y navegación inferior.
 * - Suscribe a coins:changed, streak:changed, settings:changed y lesson:completed.
 * - Acumula minutos de estudio con addMinutes solo en pantallas activas y visibles.
 * - Registra el Service Worker con alcance relativo y gestiona actualizaciones.
 */
import { initDeps, deps } from "./ui/deps.js";
import { startRouter } from "./router.js";
import { clear, el, langFlag, langShort, showToast } from "./ui/dom.js";
import { recordActivityDay } from "./ui/session.js";

const headerEl = document.getElementById("app-header");
const navEl = document.getElementById("app-nav");
const mainEl = document.getElementById("app-main");
const hdrStreak = document.getElementById("hdr-streak");
const hdrCoins = document.getElementById("hdr-coins");
const hdrLang = document.getElementById("hdr-lang");
const swBanner = document.getElementById("sw-update-banner");
const swUpdateBtn = document.getElementById("sw-update-btn");

let studyActive = false;
let studyStartTs = null;
let studyInterval = null;

function flushStudyMinutes() {
  if (!studyStartTs) return;
  const now = Date.now();
  const elapsedMin = (now - studyStartTs) / 60000;
  studyStartTs = studyActive && document.visibilityState === "visible" ? now : null;
  if (elapsedMin >= 0.05) {
    deps.state.addMinutes(Number(elapsedMin.toFixed(2)));
    recordActivityDay(deps.storage, deps.dates.todayLocal());
  }
}

function syncStudyTimer() {
  const shouldTrack = studyActive && document.visibilityState === "visible";
  if (shouldTrack && !studyStartTs) {
    studyStartTs = Date.now();
    if (!studyInterval) {
      studyInterval = setInterval(flushStudyMinutes, 30_000);
    }
  } else if (!shouldTrack && studyStartTs) {
    flushStudyMinutes();
    if (studyInterval) {
      clearInterval(studyInterval);
      studyInterval = null;
    }
  }
}

function updateHeader() {
  const st = deps.state.getState();
  const lang = st.settings.targetLang;
  if (hdrStreak) {
    hdrStreak.textContent = `🔥 ${st.streak.current}`;
    hdrStreak.setAttribute("aria-label", `Racha actual: ${st.streak.current} días`);
  }
  if (hdrCoins) {
    hdrCoins.textContent = `🪙 ${st.coins}`;
    hdrCoins.setAttribute("aria-label", `Monedas: ${st.coins}`);
  }
  if (hdrLang) {
    hdrLang.textContent = `${langFlag(lang)} ${langShort(lang)}`;
    hdrLang.setAttribute("aria-label", `Idioma actual: ${lang === "pt" ? "Portugués" : "Inglés"}. Toca para cambiar.`);
  }
}

function updateNavActive(routeName) {
  if (!navEl) return;
  const links = navEl.querySelectorAll(".nav-item");
  for (const link of links) {
    if (link.dataset.route === routeName) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });

  function showUpdateBanner(waitingWorker) {
    if (!swBanner || !swUpdateBtn || !waitingWorker) return;
    swBanner.hidden = false;
    swUpdateBtn.onclick = () => {
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
    };
  }

  const doRegister = () => {
    navigator.serviceWorker.register("./sw.js", { scope: "./" })
      .then((reg) => {
        if (reg.waiting) showUpdateBanner(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              showUpdateBanner(installing);
            }
          });
        });
      })
      .catch(() => {
        // El registro puede fallar en entornos no seguros; la app sigue operando.
      });
  };

  if (document.readyState === "complete") {
    doRegister();
  } else {
    window.addEventListener("load", doRegister, { once: true });
  }
}

async function bootstrap() {
  try {
    await initDeps();
  } catch (err) {
    clear(mainEl);
    mainEl.appendChild(
      el(
        "div",
        { class: "card notice--error stack" },
        el("h1", {}, "Faltan módulos por integrar"),
        el("p", {}, err.message),
        el(
          "a",
          { class: "btn btn--primary", href: "?mock=1#/bienvenida" },
          "Abrir con mocks de desarrollo (?mock=1)"
        )
      )
    );
    return;
  }

  await deps.tts.initTTS().catch(() => {});

  // Consultar meta diaria para la fecha local actual al iniciar
  const st = deps.state.getState();
  const today = deps.dates.todayLocal();
  if (st.dailyGoal.date === today && st.dailyGoal.minutes > 0) {
    recordActivityDay(deps.storage, today);
  }

  updateHeader();

  if (hdrLang) {
    hdrLang.addEventListener("click", () => {
      const current = deps.state.getState().settings.targetLang;
      const next = current === "en" ? "pt" : "en";
      deps.state.setSettings({ targetLang: next });
      showToast(next === "pt" ? "Cambiado a Portugués de Brasil 🇧🇷" : "Cambiado a Inglés 🇺🇸");
    });
  }

  deps.bus.on("coins:changed", updateHeader);
  deps.bus.on("streak:changed", updateHeader);
  deps.bus.on("settings:changed", updateHeader);
  deps.bus.on("lesson:completed", () => {
    recordActivityDay(deps.storage, deps.dates.todayLocal());
    updateHeader();
    deps.leaderboard.publishMyScore().catch(() => {});
  });

  document.addEventListener("visibilitychange", syncStudyTimer);
  window.addEventListener("pagehide", flushStudyMinutes);

  startRouter({
    container: mainEl,
    onRouteChange({ name, hideChrome, hideNav, study }) {
      if (headerEl) headerEl.hidden = hideChrome;
      if (navEl) navEl.hidden = hideNav;
      mainEl.classList.toggle("app-main--no-nav", hideNav);
      updateNavActive(name);
      updateHeader();

      if (studyActive && !study) {
        flushStudyMinutes();
      }
      studyActive = study;
      syncStudyTimer();
    },
  });

  registerServiceWorker();
}

bootstrap();
