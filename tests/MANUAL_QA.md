# Lorito — Manual QA Checklist (Integración final A + B + C)

## Entorno de pruebas ejecutadas

- **Commit probado (código)**: `58f5ab5` en rama `feat/ui-v1` (incluye merge de `origin/main` `4219594` con Módulo A + Módulo B reales; `js/ui/dev-mocks.js` y `?mock=1` retirados).
- **URL probada (subruta)**: `http://127.0.0.1:8082/lorito/` (servidor HTTP local sirviendo la raíz del repositorio bajo `/lorito/`).
- **Navegador / Dispositivo**: Chromium headless (Linux x86_64), viewports `390×844` (móvil) y `1280×800` (escritorio).
- **Runtime de pruebas automatizadas**: Node.js `v24.22.1`.
- **Errores de consola / excepciones no capturadas**: `0` en todo el recorrido bajo `/lorito/`.
- **Capturas verificadas (móvil `390×844`, A + B reales)**: Inicio (`sleep` + anillo `0/10`), Lección con palabras verde/rojo (`✓ Hello,` / `✗ Maya!` subrayado), Charla (`proxy` sin servidor configurado + aviso de privacidad), Tienda (12 ítems + compra/equipamiento de Chullo andino), y Podio semanal (Mateo `#1` + Valeria `#2` con Picos vestidos).

---

## Checklist de verificación

### Flujos principales (A + B + C reales bajo `/lorito/`)
- [x] **Redirección inicial y Onboarding (`#/bienvenida`)**: Sin `onboardingDone` redirige a `#/bienvenida`; flujo completo (`Valeria` → Inglés → `viaje` → A1 → `10 min` → `#/inicio`).
- [x] **Inicio (`#/inicio`)**: Pico en mood `sleep` antes de practicar hoy, anillo `0/10 min`, botón `"▶ Continuar: Hola y adiós"`, tarjetas Charla, Tarjetas SRS y Juego rápido.
- [x] **Ruta (`#/ruta`)**: 3 unidades de `loadCourse` (`A1`, `A1`, `A2` bloqueada), selector `EN` / `PT`, desbloqueo secuencial y estrellas.
- [x] **Lección completa en inglés (`en-u1-l1`)**: 10/10 pasos cubriendo los 5 tipos (`listen_repeat`, `speak_translate`, `choice`, `match`, `dialogue`) → `#/resultado` (`99%`, estrellas, `+25 🪙`, `+15 XP`, racha `1`).
- [x] **Lección completa en portugués (`pt-u1-l1`)**: Cambio a `🇧🇷 PT` desde barra superior y 10/10 pasos cubriendo los 5 tipos → `#/resultado` (`100%`, estrellas, `+25 🪙`, `+15 XP`).
- [x] **Calificación verde / rojo (daltonismo)**: `"Hello world"` frente a `"Hello, Maya!"` pintó chip verde `✓ Hello,` y chip rojo `✗ Maya!` con subrayado ondulado + `"Entendí: Hello world · Precisión: 50%"` + feedback real de Módulo B (`"Ánimo, Valeria. Un intento más y lo logras."`).
- [x] **Modo teclado ("No puedo hablar ahora")**: Probado de inicio a fin en `en-u1-l1`, `pt-u1-l1` y `en-u1-l2`.
- [ ] **Permiso de micrófono denegado (`not-allowed`) en dispositivo con micrófono real**: Manejo implementado en `leccion.js`/`bienvenida.js` y validado en pruebas unitarias de Módulo B (`tests/ai/speech.test.js`); pendiente prueba con diálogo nativo de permiso en navegador físico.

### Charla con IA (`#/charla`) y revocación en vuelo (Módulo B real)
- [x] **Charla con `proxy` (URL vacía en v1)**: Muestra mensaje en español de `js/ai/chat.js` (`disabled`: `"Este Lorito no tiene configurado el servidor de IA..."`) + enlace a Ajustes; sin peticiones de red.
- [x] **Charla con clave propia (`ownKey`)**: Con clave vacía devuelve `bad_key` en `#/ajustes` (`"Tu clave de Gemini no es válida o falta..."`); con respuesta Gemini simulada en arnés de integración usa encabezado `x-goog-api-key` y nunca la URL.
- [x] **Charla apagada (`off`)**: Devuelve `disabled` (`"La charla con IA está desactivada..."`) sin tocar la red.
- [x] **Cuota agotada (`quota_user`)**: Verificado con `js/ai/chat.js` real al alcanzar `CONFIG.dailyAiLimit = 20` (rechaza con `code: "quota_user"` sin llamada de red).
- [x] **Revocación en vuelo con Módulo B real**: Verificado con `js/ai/chat.js` real + `state.setSincereMode(false)` durante un envío sincero diferido (`roast_es` suprimido a `null` y `mood` deja de ser `smug`), además de apagado inmediato en UI (`#/leccion` y `#/charla`) y reinicio/cambio de tema con respuesta pendiente (`charla.js`).
- [ ] **Charla contra Gemini y Worker desplegado en producción**: Pendiente desplegar `worker/` con `GEMINI_API_KEY` y configurar `CONFIG.proxyUrl` (o probar en navegador con clave real de AI Studio).

### Modo Sin Filtro (+18) (`#/sin-filtro`)
- [x] **Bloqueado sin edad / menor de edad**: Año `2012` rechazado con mensaje claro; año de cumpleaños `18` exige casilla adicional de cumpleaños pasado.
- [x] **Activación y roasts reales de Módulo B (`phrases.es.json`)**: Año `1996` + casillas activa `confirmAge18()` + `setSincereMode(true)` y Pico cambia a `smug` (lentes oscuros + gorra al revés). En `en-u1-l2`, fallo `"xyz"` mostró roast peruano real de `phrases.es.json` (`"Tu respuesta y la correcta no se conocen ni de vista. Preséntalas, causa."`).
- [x] **Apagado inmediato**: Botón `"Sin Filtro: ON · Apagar"` llama `setSincereMode(false)`, elimina el roast visible y devuelve a Pico a modo amable.

### Tienda, Amigos, Juegos, Tarjetas, Perfil y Ajustes
- [x] **Tienda (`#/tienda`)**: 12 ítems de `getShop()` agrupados en Cabeza, Ojos, Cuello y Cuerpo; compra y equipamiento de `"Chullo andino"` (`-70 🪙`) reflejado en vivo en Pico.
- [x] **Amigos por enlace (`#/amigos?add=...`)**: Confirmación antes de `addFriend`, podio semanal con Mateo (`#1`, `120 XP`) y Valeria (`#2`) con Picos vestidos y etiqueta `"Sin conexión"`.
- [x] **Juegos (`#/juegos`), Tarjetas (`#/tarjetas`) y Perfil (`#/perfil`)**: Bloqueo `< 8` palabras y desbloqueo `>= 8`, `+2 🪙` una sola vez al repasar 6 tarjetas vencidas, `1/15 EN` + `1/15 PT` y calendario de 30 días en Perfil.
- [x] **Importación/Exportación JSON (`#/ajustes`)**: Validación anidada estricta (`js/ui/backup.js`): `friends: [null]` rechazado sin alterar estado; respaldo válido limpia `ownApiKey` y reinicia consentimiento `+18`.
- [x] **Router resiliente (`js/router.js`)**: Retraso de 1,5 s en `en-u1-l1.json` navegando a `#/perfil` no sobreescribe `#/perfil`; `#/leccion/en/%ZZ` muestra vista controlada `"Dirección no válida"` con 0 errores.
- [ ] **Racha al cambiar fecha del sistema manualmente**: Cubierto por pruebas unitarias de Módulo A (`tests/core/state.test.js`); pendiente prueba cambiando fecha del SO en dispositivo físico.

### PWA, Offline, Actualización SW, Teclado y Accesibilidad
- [x] **Registro SW y precache obligatorio bajo `/lorito/`**: Registro de servidor en Chromium confirmó `GET /lorito/sw.js 200` en la primera visita y descarga HTTP `200` de todos los recursos precacheados (incluidos `phrases.es.json`, `en-u3-l5.json`, `pt-u3-l5.json`), sin ningún `404`.
- [x] **Offline (lección EN/PT sin red), actualización SW y tráfico IA fuera de caché**: Verificado contra el `sw.js` real (`lorito-static-v3`) sirviendo desde `/lorito/`: `89/89` recursos precacheados; `activate` elimina `lorito-static-v1` y `lorito-static-v2` y ejecuta `clients.claim()`; `SKIP_WAITING` dispara `skipWaiting()`; peticiones `POST /chat`, `GET /health` y `generativelanguage.googleapis.com` pasan estrictamente por `network-only` sin entrar al caché; `index.html`, `app.js`, `chat.js`, `phrases.es.json`, `en-u1-l1.json` y `pt-u1-l1.json` responden `200` completamente offline.
- [x] **Criterios estáticos PWA**: `manifest.webmanifest` (`name: "Lorito"`, `lang: "es"`, `display: "standalone"`, `start_url: "./"`, `scope: "./"`, iconos `192`, `512` y `maskable`), `sw.js` relativo y tema `#0F3D3E`.
- [x] **Teclado, foco y diseño móvil/escritorio**: Navegación por `Tab` con foco visible comprobada en `#/inicio`; contenedor `480 px` centrado en `1280×800` sin desbordamiento horizontal; botones `>= 48 px`.
- [ ] **Instalación PWA en Android (Chrome) e iPhone (Safari)**: No ejecutable en contenedor Linux headless; pendiente prueba en dispositivos físicos.
- [ ] **Lighthouse Accesibilidad ≥ 90 (e informe PWA)**: `lighthouse` CLI no está instalado en este entorno; pendiente ejecutar en Chrome DevTools sobre GitHub Pages o servidor local.

---

## Matriz de compatibilidad

| Entorno / Navegador | Red | STT | TTS | Resultado / Limitaciones |
| --- | --- | --- | --- | --- |
| Chromium headless (Linux, `390×844` y `1280×800`) | Local `/lorito/` | Presente (sin mic físico → modo teclado probado) | Presente (0 voces en headless; `initTTS` resuelve sin colgar) | Flujo completo A+B+C en verde (`0` errores de consola); SW registrado y precacheado. |
| Node.js `v24.22.1` | Local / simulada | Dobles en `tests/ai/speech.test.js` | Dobles en `tests/ai/speech.test.js` | `115/115` pruebas unitarias (39 A + 76 B) + pruebas de integración SW/offline/AI-no-cache/revocación en verde. |
| Chrome Android / Safari iOS / Firefox (físicos) | En línea / Offline | Pendiente dispositivo físico | Pendiente dispositivo físico | Pendiente verificación de audio real, permiso mic y diálogo de instalación PWA. |

## Pruebas automatizadas ejecutadas en `58f5ab5`

- `node --test tests/core tests/feedback/*.test.js tests/ai/*.test.js`: **115 / 115 en verde** (`0` fallos, `0` omitidas).
- `node --check` sobre todos los módulos JS de C y `sw.js`: **0 errores**.
- Verificación de integridad de `REQUIRED_PRECACHE_ASSETS` en `sw.js`: **88 archivos + `./` = 89 entradas verificadas, 0 faltantes**.
