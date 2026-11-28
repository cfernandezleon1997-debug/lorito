# Notas de Ingeniería — Módulo C (Antigravity)

## Estado de integración final (A + B + C)

- **PR inicial #5 (`config.js` v1)**: incorporado a `main` (`3574e4f`).
- **Módulo B (PR #4)**: incorporado a `main` (`4219594`) e integrado en `feat/ui-v1` mediante merge normal (sin force-push).
- **Retirada de mocks**: se eliminaron `js/ui/dev-mocks.js`, toda bifurcación `?mock=1` y las referencias temporales en `js/ui/deps.js`, `js/app.js`, `sw.js` y `README.md`.
- **Commit probado**: `bdd8001` (`115/115` pruebas automatizadas A+B en verde, `89/89` recursos precacheados en `sw.js` `lorito-static-v4`, skip-link, accesibilidad Bienvenida/contraste `5.65:1`, flujo `not-allowed` → teclado y 5 capturas bajo `/lorito/` en Chromium con `0` errores de consola).

---

## Decisiones de diseño e implementación (Módulo C)

1. **Rutas relativas en toda la PWA**: `index.html`, `manifest.webmanifest`, `sw.js` y todos los imports ES2022 usan rutas relativas (`./` / `../`) con extensión `.js`, verificadas sirviendo la aplicación bajo la subruta `/lorito/`.
2. **Calendario de 30 días sin alterar `UserState`**: `CONTRACTS.md` no define un arreglo histórico de 30 días dentro de `UserState`. Para mostrar el calendario en `#/perfil` sin modificar `js/core/state.js` ni el contrato, `js/ui/session.js` combina `completedAt` de `progress.en`/`progress.pt`, `streak.lastActiveDate`, `dailyGoal.date` y una lista auxiliar en `storage` bajo la clave `"activityDays"` (`lorito:v1:activityDays`).
3. **Variantes habladas (`listen_repeat` y `dialogue`)**: en los JSON reales de Módulo A (p. ej. `content/en/lessons/en-u1-l1.json`), `step.accept` contiene variantes adicionales sin repetir `step.text`. Por ello `leccion.js` construye `expected = [text, ...(accept ?? [])]`.
4. **Accesibilidad y seguridad**:
   - Todo texto de usuario, transcripción STT, nombres de amigos y respuestas de IA se inserta mediante `textContent` (`js/ui/dom.js`), sin `innerHTML`.
   - Chips de calificación accesibles para daltonismo (`✓` verde para `ok`, `~` + borde discontinuo para `near`, `✗` + subrayado ondulado rojo para `miss`) y pronunciación TTS al tocar cada palabra.
   - Modo Sin Filtro incluye apagado inmediato en `#/leccion` y `#/charla` (`setSincereMode(false)`), eliminando roasts visibles y coordinando la revocación en vuelo de `js/ai/chat.js`.
   - `js/ui/backup.js` valida estrictamente todas las entradas anidadas de respaldos JSON (`friends`, `progress`, `inventory`, `flashcards`, `xp`, `streak`, `aiUsage`, `dailyGoal`, `profile`, `settings`), rechaza archivos corruptos sin alterar estado, omite `ownApiKey` al exportar y limpia `ownApiKey` + consentimiento `+18` al importar.
5. **Service Worker (`sw.js`, caché `lorito-static-v3`)**: precache obligatorio de los 89 recursos del repositorio (shell, CSS, iconos, módulos A/B/C, `phrases.es.json`, `shop.json`, cursos y las 30 lecciones). Usa `cache-first` para estáticos versionados del mismo origen y `network-only` para proxy, Gemini (`generativelanguage.googleapis.com`), `*.workers.dev`, `/chat`, `/health` y cualquier origen externo. `js/app.js` registra con alcance `./` tanto si `load` ya ocurrió como si sigue pendiente, limpia cachés antiguos `lorito-static-*` y ofrece banner con `SKIP_WAITING` + recarga en `controllerchange`.

---

## Observaciones para otros módulos (sin editar sus archivos)

### 1. Módulo A — `js/core/leaderboard.js`: campo `equipped` en `getLeaderboard()`
- **Referencia a `CONTRACTS.md`**: línea 104 (`getLeaderboard(): Promise<{ online: boolean, rows: [{code, name, weekly, me: boolean}] }>`).
- **Observación**: `publishMyScore()` ya escribe `equipped` en Firestore, pero `getLeaderboard()` solo retorna `{ code, name, weekly, me }`.
- **Impacto**: En `#/amigos`, la fila propia (`row.me`) muestra `inventory.equipped` y las demás filas usan `DEFAULT_EQUIPPED` tal como indica la especificación de C (no bloqueante para v1).
- **Propuesta (v1.1/v2)**: incluir opcionalmente `equipped?` en las filas devueltas por `getLeaderboard()`; `amigos.js` ya lee `row.equipped ?? (row.me ? st.inventory.equipped : DEFAULT_EQUIPPED)`.

---

## Bugs detectados y corregidos durante QA y revisión de PR #6

1. **`#/sin-filtro` y `#/charla`**: uso de `Element.prototype.append()` con arreglos o `null` corregido; `0` nodos corruptos.
2. **Contraste de `.badge--sun` sobre `.card--highlight`**: cambiado a fondo sólido `--amarillo-sol` con texto `--tinta`.
3. **Charla con respuesta pendiente (`charla.js`)**: `sessionGen` reinicia `sending`/`listening`, aborta STT y detiene TTS al reiniciar, cambiar tema o cambiar ajustes, evitando que respuestas/errores tardíos bloqueen o alteren la nueva sesión.
4. **Router con renders asíncronos obsoletos y escapes inválidos (`router.js` y pantallas asíncronas)**: host DOM aislado por navegación, comprobación de `container.isConnected` tras cada `await` y `try/catch` en `decodeURIComponent` para mostrar salida controlada ante rutas como `#/leccion/en/%ZZ`.
5. **Registro del Service Worker tras `await` (`app.js`)**: ejecuta `register("./sw.js", { scope: "./" })` inmediatamente si `document.readyState === "complete"`.
6. **Validación anidada en importación JSON (`backup.js` + `ajustes.js`)**: rechaza entradas corruptas como `friends: [null]` sin tocar el estado y exige renovar `+18` tras importar.
7. **Skip-link (`index.html`, `app.js`, `router.js`)**: `#skip-link` intercepta `click` con `preventDefault()`, mueve el foco a `#app-main` sin cambiar `location.hash` y conserva la ruta activa (verificado en `#/ajustes` con `Tab` → `Enter` → `Tab` hacia `#set-lang`).
8. **Accesibilidad Lighthouse (`tokens.css`, `components.css`, `bienvenida.js`, `leccion.js`, `tarjetas.js`, `perfil.js`)**: `aria-label` añadido a todos los `role="progressbar"` y contraste de `--primary` subido de `4,17:1` a `5,65:1` (`#C91F2E` sobre `#FFFFFF`). En `leccion.js`, el error `not-allowed` ofrece además un botón directo `"⌨️ Continuar escribiendo con teclado"`.
