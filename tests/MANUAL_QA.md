# Lorito — Manual QA Checklist (Integración final A + B + C)

## Entorno de pruebas ejecutadas

- **Commit probado (código)**: `bdd8001` en rama `feat/ui-v1` (incluye merge normal de `origin/main` `4219594` con Módulo A + Módulo B reales; `js/ui/dev-mocks.js` y `?mock=1` retirados).
- **URL probada (subruta)**: `http://127.0.0.1:8083/lorito/` (y `8082/lorito/` en el recorrido completo EN+PT).
- **Navegador / Dispositivo**: Chromium headless (Linux x86_64), viewports `390×844` (móvil) y `1280×800` (escritorio).
- **Runtime de pruebas automatizadas**: Node.js `v24.22.1`.
- **Errores de consola / excepciones no capturadas**: `0` en todos los flujos verificados.

## Capturas verificadas (`390×844`, módulos A + B + C reales)

- [Inicio — Pico, meta diaria y botón Continuar](../assets/qa/inicio.png)
- [Lección — calificación verde (`✓`) y rojo subrayado (`✗`)](../assets/qa/leccion-verde-rojo.png)
- [Charla — aviso de privacidad, cuota y aviso sin servidor](../assets/qa/charla.png)
- [Tienda — 12 accesorios y vista previa en vivo de Pico](../assets/qa/tienda.png)
- [Podio semanal — Amigos agregados por enlace y Picos vestidos](../assets/qa/podio.png)

---

## Checklist de verificación

### Flujos principales (A + B + C reales bajo `/lorito/`)
- [x] **Redirección inicial y Onboarding (`#/bienvenida`)**: Sin `onboardingDone` redirige a `#/bienvenida`; flujo completo (`Valeria` → Inglés → `viaje` → A1 → `10 min` → `#/inicio`).
- [x] **Inicio (`#/inicio`)**: Pico, anillo `0/10 min`, botón `"▶ Continuar: Hola y adiós"`, tarjetas Charla, Tarjetas SRS y Juego rápido ([captura](../assets/qa/inicio.png)).
- [x] **Ruta (`#/ruta`)**: 3 unidades de `loadCourse` (`A1`, `A1`, `A2` bloqueada), selector `EN` / `PT`, desbloqueo secuencial y estrellas.
- [x] **Lección completa en inglés (`en-u1-l1`)**: 10/10 pasos cubriendo los 5 tipos (`listen_repeat`, `speak_translate`, `choice`, `match`, `dialogue`) → `#/resultado` (`99%`, estrellas, `+25 🪙`, `+15 XP`, racha `1`).
- [x] **Lección completa en portugués (`pt-u1-l1`)**: Cambio a `🇧🇷 PT` desde barra superior y 10/10 pasos cubriendo los 5 tipos → `#/resultado` (`100%`, estrellas, `+25 🪙`, `+15 XP`).
- [x] **Calificación verde / rojo (daltonismo)**: `"Hello world"` frente a `"Hello, Maya!"` pintó chip verde `✓ Hello,` y chip rojo `✗ Maya!` con subrayado ondulado + `"Entendí: Hello world · Precisión: 50%"` + feedback real de Módulo B ([captura](../assets/qa/leccion-verde-rojo.png)).
- [x] **Modo teclado ("No puedo hablar ahora")**: Probado de inicio a fin en `en-u1-l1`, `pt-u1-l1` y `en-u1-l2`.
- [x] **Permiso de micrófono denegado (`not-allowed`) y salida a teclado en la UI**:
  - Verificado en arnés DOM contra `js/ui/screens/leccion.js` + `js/speech/stt.js` + `js/core/grading.js` + `js/feedback/feedback.js` reales simulando `SpeechRecognition.onerror({ error: "not-allowed" })`: muestra `"Permiso de micrófono denegado"`, guía paso a paso del navegador y botón `"⌨️ Continuar escribiendo con teclado"`, que abre el input de texto y califica `"Hello world"` con chips `✓`/`✗`.
  - Verificado además clic real en `"Tocar para hablar"` en Chromium headless bajo `/lorito/`: el error de red de `SpeechRecognition` muestra el aviso claro y permite cambiar a teclado con `"⌨️ No puedo hablar ahora"`.
  - *(Nota: el diálogo nativo de permisos del sistema operativo queda pendiente para la prueba de humo en dispositivo real.)*

### Charla con IA (`#/charla`) y revocación en vuelo (Módulo B real)
- [x] **Charla con `proxy` (URL vacía en v1)**: Muestra mensaje en español de `js/ai/chat.js` (`disabled`) + botón `"Ir a Ajustes"` y aviso fijo `"No compartas datos personales"` ([captura](../assets/qa/charla.png)).
- [x] **Charla con clave propia (`ownKey`)**: Con clave vacía devuelve `bad_key` en `#/ajustes`; en arnés con Gemini simulado envía `x-goog-api-key` en header y nunca en URL.
- [x] **Charla apagada (`off`)**: Devuelve `disabled` sin tocar la red.
- [x] **Cuota agotada (`quota_user`)**: Verificado con `js/ai/chat.js` real al alcanzar `CONFIG.dailyAiLimit = 20`.
- [x] **Revocación en vuelo con Módulo B real**: `state.setSincereMode(false)` durante envío sincero diferido suprime `roast_es` a `null` y cambia `mood` fuera de `smug`; también probado reinicio/cambio de tema con envío pendiente y salida durante dictado.
- [ ] **Charla contra Gemini y Worker desplegado en producción**: Pendiente desplegar `worker/` con `GEMINI_API_KEY` y configurar `CONFIG.proxyUrl`.

### Modo Sin Filtro (+18) (`#/sin-filtro`)
- [x] **Bloqueado sin edad / menor de edad**: Año `2012` rechazado; año de cumpleaños `18` muestra casilla adicional obligatoria.
- [x] **Activación, roasts reales (`phrases.es.json`) y apagado inmediato**: Año `1996` activa `confirmAge18()` + `setSincereMode(true)` con Pico `smug` (lentes oscuros + gorra al revés). En `en-u1-l2`, fallo mostró roast peruano real y `"Sin Filtro: ON · Apagar"` lo retiró de inmediato.

### Tienda, Amigos, Juegos, Tarjetas, Perfil y Ajustes
- [x] **Tienda (`#/tienda`)**: 12 ítems agrupados por ranura; compra y equipamiento reflejado en vivo en Pico ([captura](../assets/qa/tienda.png)).
- [x] **Amigos por enlace (`#/amigos?add=...`)**: Confirmación antes de `addFriend`, podio semanal top 3 con Picos vestidos y etiqueta `"Sin conexión"` ([captura](../assets/qa/podio.png)).
- [x] **Juegos (`#/juegos`), Tarjetas (`#/tarjetas`) y Perfil (`#/perfil`)**: Bloqueo `< 8` palabras y desbloqueo `>= 8`, `+2 🪙` una vez al completar tarjetas, `1/15 EN` + `1/15 PT` y calendario de 30 días.
- [x] **Importación/Exportación JSON (`#/ajustes`)**: Validación anidada estricta (`js/ui/backup.js`): `friends: [null]` rechazado sin tocar estado; respaldo válido limpia `ownApiKey` y reinicia `+18`.
- [x] **Router resiliente (`js/router.js`)**: Carga retrasada de `en-u1-l1.json` navegando a `#/perfil` no altera `#/perfil`; `#/leccion/en/%ZZ` muestra `"Dirección no válida"` con 0 errores.
- [ ] **Racha al cambiar fecha del sistema manualmente**: Cubierto por pruebas unitarias de Módulo A (`tests/core/state.test.js`); pendiente verificación manual cambiando reloj del dispositivo.

### Accesibilidad, Teclado, Movimiento Reducido y PWA
- [x] **Enlace «Ir al contenido principal» (`#skip-link`)**: Comprobado en `#/ajustes` en Chromium: `Tab` enfoca `#skip-link`, `Enter` mantiene `#/ajustes` y mueve el foco a `#app-main`, y el siguiente `Tab` enfoca `#set-lang` dentro del contenido de Ajustes (sin saltar a `#/inicio`).
- [x] **Barras de progreso con nombre accesible**: `aria-label` añadido a todos los `role="progressbar"` en `bienvenida.js`, `leccion.js`, `tarjetas.js` y `perfil.js` (verificado en DOM en Bienvenida y Lección).
- [x] **Contraste WCAG AA (≥ 4,5:1) en botón primario «Continuar» y botones de peligro**: `--primary` ajustado a `#C91F2E` sobre `#FFFFFF` (**5,65:1**, frente al `4,17:1` previo; hover `#A81724` = **7,47:1**; modo oscuro hover `#DF2B3A` = **4,62:1**), manteniendo `--rojo-guacamayo: #E63946` en `css/tokens.css`.
- [x] **Foco visible y regiones dinámicas (`aria-live`)**: `:focus-visible` visible en todos los controles; bocadillo de feedback (`.speech-bubble`) y región de toasts (`#toast-region`) verificados con `aria-live="polite"`; botones táctiles `>= 48 px`.
- [x] **Movimiento reducido (`prefers-reduced-motion`)**: Regla `@media (prefers-reduced-motion: reduce)` verificada en `css/base.css` (desactiva animaciones y transiciones; nota: `page.emulateMedia` no está disponible en el sandbox webview para alternarla dinámicamente).
- [x] **Registro SW, precache obligatorio (`lorito-static-v4`), offline, actualización y tráfico IA fuera de caché**:
  - Logs de servidor en Chromium bajo `/lorito/` confirmaron `GET /lorito/sw.js 200` en primera visita y descarga HTTP `200` de los recursos precacheados sin `404`.
  - Verificación de `sw.js` en arnés contra `/lorito/`: `89/89` entradas precacheadas, limpieza de cachés antiguos (`lorito-static-v1`/`v2`), `SKIP_WAITING`, tráfico IA/proxy (`POST /chat`, `GET /health`, `generativelanguage.googleapis.com`) estrictamente `network-only` sin entrar al caché, y lecciones `en-u1-l1` + `pt-u1-l1` servidas 100 % offline.
- [x] **Criterios estáticos PWA y diseño responsivo**: `manifest.webmanifest` (`name: "Lorito"`, `lang: "es"`, `display: "standalone"`, `start_url: "./"`, `scope: "./"`, iconos `192`, `512` y `maskable`), móvil `390×844` y escritorio `1280×800` centrado `480 px` sin desbordamiento horizontal.
- [x] **Lighthouse Accesibilidad ≥ 90 (informe adjunto del SHA `bdd8001`)**: Ejecutado **Lighthouse 13.6.0** sobre `http://127.0.0.1:8084/lorito/` (resuelto en `#/bienvenida`) con Google Chrome headless: **Accesibilidad `100 / 100`**, `0` auditorías fallidas (coincide con la revisión independiente de dirección). Informe adjunto en [assets/qa/lighthouse-bienvenida.json](../assets/qa/lighthouse-bienvenida.json). Nota: Lighthouse 13 retiró la categoría legada `pwa`; los criterios PWA (manifest, iconos 192/512/maskable, SW relativo, precache y offline) están verificados en los puntos anteriores.
- [ ] **Instalación PWA en Android (Chrome) e iPhone (Safari)**: No existen dispositivos físicos Android/iPhone en este entorno. Queda registrado como **pendiente para la prueba de humo tras publicar en GitHub Pages**, a cargo del usuario.

---

## Pruebas automatizadas ejecutadas en `bdd8001`

- `node --test tests/core tests/feedback/*.test.js tests/ai/*.test.js`: **115 / 115 en verde** (`39` A + `76` B, `0` fallos, `0` omitidas).
- `node --check` sobre todos los módulos JS de C y `sw.js`: **0 errores**.
- Prueba DOM de `not-allowed` → `"⌨️ Continuar escribiendo con teclado"` → calificación verde/rojo en `leccion.js` + `stt.js` reales: **en verde**.
- Verificación de integridad de `REQUIRED_PRECACHE_ASSETS` en `sw.js`: **89/89 entradas verificadas, 0 faltantes**.
