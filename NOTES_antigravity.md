# Notas de Ingeniería — Módulo C (Antigravity)

## Estado del PR (borrador)

Este PR se abre en **borrador (`draft`)** porque el **Módulo B (`feat/voice-ai`, PR #4)** aún no ha sido incorporado a `main`.

- El PR inicial #5 (`config.js` v1) ya fue incorporado a `main` (`3574e4f`) y esta rama `feat/ui-v1` parte limpiamente de ese commit.
- El Módulo A (`js/core/**` y `content/**`) ya está integrado de forma real en esta rama y sus 39 pruebas pasan con `node --test tests/core`.
- Mientras Módulo B no esté en `main`, se incluye el cargador dinámico `js/ui/deps.js` y los dobles `js/ui/dev-mocks.js` (activables con `?mock=1`), estrictamente encapsulados dentro de rutas del Módulo C.
- **Antes de marcar el PR final como listo**:
  1. Actualizar `feat/ui-v1` con `main` tras el merge de PR #4 (Módulo B).
  2. Eliminar `js/ui/dev-mocks.js` y la bifurcación `?mock=1` en `js/ui/deps.js`.
  3. Ejecutar QA integral en navegador con Módulo A + Módulo B reales (incluyendo lección `pt`, charla en los 3 modos, offline real del SW y Lighthouse Accesibilidad).

---

## Decisiones de diseño e implementación (Módulo C)

1. **Rutas relativas en toda la PWA**: `index.html`, `manifest.webmanifest`, `sw.js` y todos los imports ES2022 usan rutas relativas (`./` / `../`) con extensión `.js`, permitiendo despliegue tanto en `/` como en subruta (`/lorito/`).
2. **Calendario de 30 días sin alterar `UserState`**: `CONTRACTS.md` no incluye un arreglo histórico de 30 días en `UserState`. Para mostrar el calendario en `#/perfil` sin tocar `js/core/state.js` ni el contrato, `js/ui/session.js` combina las fechas `completedAt` de `progress.en`/`progress.pt`, `streak.lastActiveDate`, `dailyGoal.date` y un registro auxiliar en `storage` bajo la clave `"activityDays"` (prefijada `lorito:v1:activityDays`).
3. **Resolución de variantes habladas (`listen_repeat` y `dialogue`)**: Al inspeccionar los JSON reales de `content/en/lessons/en-u1-l1.json`, se observó que `step.accept` contiene solo las variantes alternativas (p. ej. `["Hi, Maya!"]`) sin repetir `step.text` (`"Hello, Maya!"`). Por ello, `leccion.js` construye `expected = [text, ...(accept ?? [])]` para aceptar tanto el modelo principal como todas las variantes.
4. **Accesibilidad y seguridad**:
   - Todo texto proveniente del usuario, transcripción STT, nombres de amigos o respuestas de IA se inserta mediante `textContent` (`js/ui/dom.js`), sin `innerHTML`.
   - Los chips de calificación combinan color con símbolos e indicadores visuales (`✓` para `ok`, `~` y borde discontinuo para `near`, `✗` y subrayado ondulado para `miss`) y pronuncian la palabra al tocarla.
   - El Modo Sin Filtro incluye botón de apagado inmediato en `#/leccion` y `#/charla` que llama `setSincereMode(false)` y elimina cualquier bocadillo de roast visible.
   - Al exportar JSON en `#/ajustes`, se elimina `ownApiKey`; al importar, se valida `version === 1` y forma del objeto, se limpia cualquier `ownApiKey` importada y se reinician `ageConfirmed18`, `ageConfirmedAt` y `sincereMode` para exigir consentimiento vigente.
5. **Service Worker (`sw.js`)**: precachea el shell, CSS, iconos, módulos A/B/C, `phrases.es.json`, `shop.json`, `course.json` y las 30 lecciones concretas. Usa `cache-first` para estáticos del mismo origen y `network-only` para proxy, Gemini (`generativelanguage.googleapis.com`), `*.workers.dev`, `/chat`, `/health` y cualquier origen externo. Registra con alcance `./` y muestra banner de actualización con `SKIP_WAITING` + recarga en `controllerchange`.

---

## Observaciones para otros módulos (sin editar sus archivos)

### 1. Módulo A — `js/core/leaderboard.js`: atuendos (`equipped`) en `getLeaderboard()`
- **Referencia a `CONTRACTS.md`**: línea 104 (`getLeaderboard(): Promise<{ online: boolean, rows: [{code, name, weekly, me: boolean}] }>`).
- **Observación**: `publishMyScore()` en `js/core/leaderboard.js` ya envía `equipped` a Firestore (`writeScore(settings, weekId, me, equipped)`), pero `getLeaderboard()` solo retorna `{ code, name, weekly, me }` sin el campo `equipped`.
- **Impacto**: En el podio semanal (`#/amigos`), los amigos muestran a Pico con su apariencia predeterminada (`DEFAULT_EQUIPPED`) aunque hayan equipado accesorios en línea (la fila propia `row.me` sí muestra `state.inventory.equipped`). Esto ya está previsto por la especificación de C ("Usa una apariencia predeterminada si la fila no trae un atuendo"), por lo que no es bloqueante para v1.
- **Propuesta de mejora (si dirección decide ampliarlo en v1.1/v2)**: exponer `equipped?: { head, eyes, neck, body }` opcional en cada fila de `getLeaderboard()` cuando `readScores` lo devuelva; `amigos.js` ya lee `row.equipped ?? (row.me ? st.inventory.equipped : DEFAULT_EQUIPPED)` y lo reflejará automáticamente.

---

## Bugs detectados y corregidos durante QA propio y revisión preliminar de PR #6

1. **`#/sin-filtro` y `#/charla`**: llamadas a `Element.prototype.append()` con arreglos o `null` producían `[object HTMLLabelElement]...` y un nodo de texto literal `"null"`. Corregido usando `append` solo con nodos válidos y re-verificado en navegador (`0` errores).
2. **Contraste de `.badge--sun` sobre `.card--highlight` (`#/perfil`, `#/inicio`, `#/tienda`)**: texto oscuro sobre fondo translúcido en tarjeta verde selva. Corregido en `css/components.css` usando fondo sólido `--amarillo-sol` con texto `--tinta`.
3. **Charla con respuesta pendiente (`js/ui/screens/charla.js`)**: al reiniciar charla, cambiar tema o ajustes con `send()` en vuelo, `sending` podía quedar en `true` y un error tardío podía alterar la nueva sesión. Corregido con contador de generación `sessionGen`, reinicio de `sending`/`listening` + `stt.abort()`/`tts.stop()` en `ensureSession()` y guardas de generación en `try`/`catch`/dictado.
4. **Router con cargas asíncronas obsoletas y rutas malformadas (`js/router.js` y pantallas asíncronas)**: cada navegación monta ahora un host DOM aislado y cada pantalla asíncrona verifica `container.isConnected` tras sus `await`, evitando que una respuesta tardía (p. ej. `en-u1-l1.json`) sobrescriba la pantalla vigente o ejecute limpieza sobre otra instancia. Además, `decodeURIComponent` está protegido con `try/catch` para mostrar una salida controlada ante escapes inválidos como `#/leccion/en/%ZZ`.
5. **Registro del Service Worker tras `await` (`js/app.js` y `sw.js`)**: `registerServiceWorker()` ahora registra de inmediato si `document.readyState === "complete"` (y solo espera `load` si aún no ocurrió). `sw.js` (`lorito-static-v2`) separa `REQUIRED_PRECACHE_ASSETS` (precache estricto que aborta la instalación si falla cualquier recurso requerido) de `PENDING_MODULE_B_ASSETS` (que se moverán a obligatorios al integrarse PR #4).
6. **Validación anidada en importación JSON (`js/ui/backup.js` y `js/ui/screens/ajustes.js`)**: se validan todas las estructuras anidadas (`friends`, `progress`, `inventory`, `flashcards`, `xp`, `streak`, `aiUsage`, `dailyGoal`, `profile`, `settings`), rechazando entradas corruptas como `friends: [null]` sin modificar el estado y limpiando `ownApiKey` + consentimiento `+18` al importar respaldos válidos.
