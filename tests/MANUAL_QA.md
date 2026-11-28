# Lorito — Manual QA Checklist (Módulo C)

## Entorno de pruebas ejecutadas

- **Rama**: `feat/ui-v1` (sobre `origin/main` `3574e4f` — contiene Módulo A completo + `config.js` v1; Módulo B PR #4 aún abierto en `feat/voice-ai`).
- **Modo de ejecución verificado**: Módulo A real (`js/core/**`, `content/**`) + dobles temporales de Módulo B (`?mock=1` en `js/ui/dev-mocks.js`).
- **Servidor local**: `python3 -m http.server 8080 --bind 127.0.0.1`.
- **Navegador / Dispositivo**: Chromium headless embebido (Linux x86_64), viewports `390x844` (móvil) y `1280x800` (escritorio).
- **Errores de consola / excepciones no capturadas**: `0` en todos los flujos verificados.
- **Limitación actual**: El QA final con Módulo B real (`js/speech`, `js/ai`, `js/feedback`), prueba offline de SW tras integración completa, dispositivos físicos Android/iPhone y auditoría Lighthouse queda pendiente hasta la incorporación de PR #4 en `main` y la retirada de `dev-mocks.js`.

---

## Checklist de verificación

### Flujos principales
- [x] **Redirección inicial y Onboarding (`#/bienvenida`)**: Sin `onboardingDone` redirige automáticamente a `#/bienvenida`; flujo completo nombre → idioma → motivo → nivel A1 → minutos diarios → prueba micrófono → guarda `profile.name`, `onboardingDone` y `settings` → redirige a `#/inicio`.
- [x] **Inicio (`#/inicio`)**: Pico en mood `sleep` antes de practicar hoy, anillo `0/10 min`, botón `"Continuar: Hola y adiós"` resuelto vía `content.nextLesson`, tarjetas de Charla, Tarjetas SRS y Juego rápido.
- [x] **Ruta (`#/ruta`)**: 3 unidades de `loadCourse("en")` (`A1`, `A1`, `A2` bloqueada), desbloqueo secuencial y estrellas por progreso.
- [x] **Lección completa en inglés (`en-u1-l1` y `en-u1-l2`)**: Los 5 tipos de paso (`listen_repeat`, `speak_translate`, `choice`, `match`, `dialogue`) probados hasta `#/resultado` con estrellas, monedas (`+25`), XP (`+15`) y racha (`1`).
- [ ] **Lección completa en portugués (`pt`)**: Pendiente ejecutar recorrido completo en navegador tras integrar Módulo B real (curso y lecciones `pt` validados en esquema por `node --test tests/core`).
- [x] **Calificación verde / rojo (accesible para daltonismo)**: Respuesta parcial `"Hello world"` ante `"Hello, Maya!"` pintó chip verde `✓ Hello,` y chip rojo `✗ Maya!` con subrayado ondulado + `"Entendí: Hello world · Precisión: 50%"`.
- [x] **Modo teclado ("No puedo hablar ahora")**: Cambio fluido desde micrófono a input de texto calificado con `grading.gradeUtterance`.
- [ ] **Permiso de micrófono denegado (`not-allowed`)**: Flujo implementado en `js/ui/screens/leccion.js` y `bienvenida.js`; pendiente verificar con `SpeechRecognition` real denegado en navegador con micrófono físico (el entorno headless no expone `page.evaluate` ni diálogo nativo de permiso).

### Charla con IA (`#/charla`)
- [x] **Charla con mocks (flujo UI completo)**: Selector de 6 temas, aviso fijo `"No compartas datos personales"`, contador `20/20` → `19/20`, burbujas seguras sin HTML, toggle `"Ver en español"`, corrección tachado → correcto + explicación.
- [ ] **Charla con proxy real (`aiMode: "proxy"`)**: Pendiente integrar Módulo B real y desplegar Worker con `CONFIG.proxyUrl`.
- [ ] **Charla con clave propia real (`aiMode: "ownKey"`)**: Pendiente integrar Módulo B real y probar con API key de Gemini.
- [ ] **Charla apagada (`aiMode: "off"`) y cuota agotada (`quota_user` / `quota_global`)**: Manejo de errores implementado en `charla.js`; pendiente validar con `js/ai/chat.js` real.

### Modo Sin Filtro (+18) (`#/sin-filtro`)
- [x] **Bloqueado sin confirmación de edad**: Intentar activar el interruptor en `#/ajustes` redirige a `#/sin-filtro`; ingresar año menor de edad (`2012`) bloquea la activación con mensaje claro.
- [x] **Confirmación de cumpleaños al cumplir 18 este año**: Ingresar `2008` (año actual `2026`) muestra dinámicamente la casilla obligatoria `"Confirmo que ya pasó mi cumpleaños este año"`.
- [x] **Activación válida (+18)**: Confirmar mayoría de edad (`1995`) + aceptar lenguaje vulgar llama a `confirmAge18()` y `setSincereMode(true)` y cambia a Pico a mood `smug` con lentes oscuros y gorra al revés propios del modo.
- [x] **Roast y apagado inmediato**: En `#/charla` apareció `roast_es` en bocadillo aparte con Pico `smug`; pulsar `"Sin Filtro: ON · Apagar"` llamó `setSincereMode(false)` y eliminó inmediatamente el bocadillo de roast.

### Juegos, Tarjetas, Tienda, Amigos, Perfil y Ajustes
- [x] **Juegos (`#/juegos`)**: Con 1 lección (`6/8` palabras) bloquea correctamente; tras completar 2 lecciones (`12` palabras) desbloquea `Rayo`, `Oído fino` y `Arma la frase`. Partida completa de `Oído fino` (`6/6`) otorgó `+5 🪙` una sola vez.
- [x] **Tarjetas (`#/tarjetas`)**: Repaso completo de 6 tarjetas vencidas con `srs.review` otorgó `+2 🪙` una sola vez; manejo de lista vacía verificado.
- [x] **Tienda (`#/tienda`)**: Los 12 ítems de `getShop()` agrupados en Cabeza, Ojos, Cuello y Cuerpo; compra y equipamiento de `"Corbatín"` (`-30 🪙`) reflejado en vivo en Pico.
- [x] **Amigos por enlace (`#/amigos?add=...`)**: Decodificación con `decodeShareCard`, confirmación explícita antes de `addFriend`, podio semanal top 3 con Picos vestidos y etiqueta `"Sin conexión"`.
- [x] **Perfil (`#/perfil`) y Ajustes (`#/ajustes`)**: Calendario de 30 días, contadores de lecciones por idioma, selector de modo IA y botón de exportación JSON verificados.
- [ ] **Racha al cambiar fecha del sistema**: Cubierto por pruebas unitarias de Módulo A (`tests/core/state.test.js`); pendiente prueba manual cambiando reloj del dispositivo.

### PWA, Offline, Diseño Responsivo y Accesibilidad
- [x] **Vista móvil (`390x844`) y escritorio (`1280x800`)**: Contenedor centrado de `480px` sin desbordamiento horizontal, controles táctiles `>= 48px`, alto contraste en badges sobre fondos oscuros.
- [x] **Criterios estáticos PWA**: `<link rel="manifest" href="./manifest.webmanifest">`, `manifest.webmanifest` (HTTP 200, `display: "standalone"`, `start_url: "./"`, `scope: "./"`, iconos `192`, `512` y `maskable`), y `sw.js` (HTTP 200) con rutas relativas para soportar subruta `/lorito/`.
- [ ] **Offline (lección sin red)**: Pendiente verificar en modo offline real del navegador tras integrar todos los archivos de Módulo B precacheados en `sw.js`.
- [ ] **Instalación PWA en Android (Chrome) e iPhone (Safari)**: No ejecutable en entorno Linux headless; pendiente prueba en dispositivos físicos.
- [ ] **Lighthouse Accesibilidad ≥ 90 (e informe PWA)**: `lighthouse` CLI no está instalado en este entorno; pendiente ejecutar en Chrome DevTools / CI tras integración final.

### Correcciones verificadas de la revisión preliminar de PR #6 (bajo `/lorito/?mock=1`)
- [x] **Charla (`#/charla`) — reinicio / cambio de tema con envío pendiente y salida en dictado**: Pulsar `↻ Reiniciar charla` o cambiar de tema con una respuesta en vuelo deja la nueva sesión lista para enviar (compositor habilitado), descarta respuestas/errores tardíos de la sesión previa y salir durante dictado STT o TTS no deja errores de consola.
- [x] **Router (`js/router.js`) — render asíncrono obsoleto y escapes URI inválidos**: Retrasando `en-u1-l1.json` 1,5 s y navegando de `#/leccion/en/en-u1-l1` a `#/perfil` en < 300 ms, `#/perfil` permanece intacto tras llegar la respuesta tardía; navegar a `#/leccion/en/%ZZ` muestra vista de error controlada (`Dirección no válida`) con 0 errores no capturados.
- [x] **Registro del Service Worker (`js/app.js`)**: Soporta tanto `document.readyState === "complete"` (cuando `load` ya ocurrió durante los `await` del arranque) como el evento `load` pendiente; `sw.js` (`lorito-static-v2`) exige HTTP 2xx en todos los recursos obligatorios antes de activar.
- [x] **Importación JSON con validación anidada (`js/ui/backup.js` + `#/ajustes`)**: Un respaldo con `friends: [null]` es rechazado sin alterar el estado ni romper `#/amigos`; un respaldo válido importa el progreso, limpia `ownApiKey` y reinicia el consentimiento `+18` (`sincereMode: false`, `ageConfirmed18: false`).

---

## Matriz de compatibilidad observada

| Navegador / Entorno | Red | STT | TTS | Resultado / Notas |
| --- | --- | --- | --- | --- |
| Chromium headless (Linux, `390x844` y `1280x800`) | Local (`127.0.0.1:8080`, `?mock=1`) | Mockeado | Mockeado | Todos los flujos UI principales OK, `0` errores de consola. |
| Chrome Android / Escritorio (real) | En línea / Offline | Pendiente QA con B | Pendiente QA con B | Pendiente integración de PR #4 (`feat/voice-ai`). |
| Safari iOS (real) | En línea / Offline | Pendiente QA con B | Pendiente QA con B | Pendiente dispositivo físico iOS. |
| Firefox (real) | En línea | No soportado (`unsupported`) | Pendiente QA con B | La UI pasa automáticamente a modo teclado con el aviso estándar. |

## Pruebas automatizadas ejecutadas

- `node --test tests/core`: **39 / 39 en verde** (con `config.js` v1 real).
- `node --check` sobre `config.js`, `sw.js`, `js/app.js`, `js/router.js`, `js/ui/*.js` y `js/ui/screens/*.js`: **0 errores de sintaxis**.
