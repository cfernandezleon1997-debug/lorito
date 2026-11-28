# Lorito · Módulo B (voz, IA, feedback y proxy) — notas de Claude Code

Rama `feat/voice-ai`, PR #4 (en revisión; ronda 3 completa, incluido el punto 1b). Rutas del módulo: `js/speech/**`, `js/ai/**`, `js/feedback/**`, `worker/**`, `tests/feedback/**` y `tests/ai/**`. No se modificó `CONTRACTS.md` ni archivos de A o C.

## Autorización puntual de la dirección (punto 1b, PR #4)
El encargo limita los imports de A a `js/core/storage.js`, `js/core/dates.js` y `js/core/state.js`. Para cerrar el punto 1b en v1, la dirección autorizó la opción (a): **solo `js/ai/chat.js` importa `bus` de `../core/events.js`, y únicamente para observar el consentimiento** con los eventos públicos de A (`settings:changed` y `state:changed`). No emite eventos ni importa nada más de `events.js`. Ningún otro archivo de B usa el bus.

## Cómo probar

```sh
node --test tests/feedback/*.test.js tests/ai/*.test.js
```

El arnés vive en `tests/ai/_stubs/`:

- `register.js` registra un hook de resolución (`node:module.register`). Por eso las pruebas importan los módulos con `await import()` después de cargarlo.
- El hook usa `_stubs/config.js` solo si la raíz no tiene `config.js`. Con el `config.js` de C ya en `main`, las pruebas usan el archivo real. Cambian `CONFIG.proxyUrl` en memoria, lo que funciona porque el `CONFIG` de C no está congelado.
- `cloudflare:workers` se resuelve a un doble mínimo de `DurableObject` porque solo existe dentro de workerd.
- Las pruebas del Worker usan `node:sqlite` (Node ≥ 22.5) para el Durable Object. En versiones anteriores se omiten y quedan marcadas como skip. Para desplegar con wrangler 4.169.0 hace falta Node ≥ 22.12.0.

## Evidencia

### Ronda 3, punto 1b — commit `2694f31`, con el `config.js` real de `main` (3574e4f, idéntico en la rama)
Node 22.23.5:
- `node --test tests/core` → **39/39**.
- `node --test tests/feedback/*.test.js tests/ai/*.test.js` → **76/76**, 0 omitidas.
- Carga sin build en Chromium (Playwright headless, `python3 -m http.server`): `js/ai/chat.js` carga con su nuevo import de `events.js` sin errores de consola. Con el `CONFIG` real (`proxyUrl` vacío) responde `disabled`.

Implementación:
- Un único par de listeners por módulo (`bus.on("settings:changed")` y `bus.on("state:changed")`), registrado al cargar `chat.js`. Crear o reiniciar sesiones no añade suscripciones.
- Cada envío que sale con persona sincera crea una marca `{ revoked }` en un conjunto compartido por todas las sesiones. La marca se borra al terminar el envío, con éxito o con error.
- Ante cualquiera de esos eventos, si la persona sincera deja de valer (`sincereMode` apagado o `ageConfirmed18` perdido mediante `update()`/`resetAll()`), se marcan como revocados todos los envíos sinceros en vuelo.
- Reactivar el modo no desmarca nada. Esa respuesta sale con `roast_es: null` y mood amable (`sad` si hay correcciones, `happy` si no). Los envíos nuevos con el consentimiento vigente sí pueden recibir roast.
- Historial y cuota se conservan: la respuesta válida entra al historial y consume un turno local como cualquier otra.

Regresiones nuevas en `tests/ai/chat.test.js`. Las dos primeras fallan con el `chat.js` anterior:
1. Envío sincero con fetch diferido, `setSincereMode` apagado y reactivado, y luego se libera la respuesta. Sale con `roast_es: null` y `mood: "sad"`, entra al historial y la cuota sube a 1. El envío siguiente recibe el roast (`smug`) y la cuota sube a 2.
2. Dos sesiones sinceras en vuelo; se pierde y se recupera `ageConfirmed18` con `update()`. Las dos respuestas salen sin roast, y un envío nuevo vuelve a recibirlo.
3. Crear y reiniciar 50 sesiones, con envíos incluidos, no llama a `bus.on`.

### Ronda 3 (segunda revisión del PR #4) — código probado en `30e7f64`, con el `config.js` real de `main` (3574e4f)
Node 22.23.5:
- `node --test tests/core` → **39/39**.
- `node --test tests/feedback/*.test.js tests/ai/*.test.js` → **73/73**, 0 omitidas.
- `npx wrangler deploy --dry-run` (wrangler 4.169.0) empaqueta sin errores.
- `wrangler dev` (workerd real) con el `wrangler.toml` desplegable, preflight `OPTIONS /chat`:
  - 204 para `http://localhost:8080` y para `https://cfernandezleon1997-debug.github.io`.
  - 403 para `http://localhost:8080/`, `https://cfernandezleon1997-debug.github.io/` y `https://cfernandezleon1997-debug.github.io/lorito/`.

Cambios y regresiones:
1. **Parar desde que se recibe:** `send()` evalúa la petición de parar o el malestar al recibir el mensaje, no al salir de la cola. La respuesta anterior que aún estaba en camino sale con `roast_es: null` y mood amable. Regresión con fetch diferido para «Please stop», «No quiero que sigas» y «Por favor, pode parar?»: falla con el código anterior y pasa con el nuevo.
   - **1b. Apagar y reactivar el modo sincero antes de que llegue la respuesta: resuelto en `2694f31`** con la autorización puntual de la dirección (ver arriba). Contexto original: El cliente no puede detectarlo con lo que tiene permitido importar. Al resolverse la respuesta, `getState()` vuelve a mostrar el modo activo y la edad confirmada, y el estado no guarda rastro del apagado intermedio. Detectarlo requiere suscribirse a `settings:changed` en `js/core/events.js` (API pública de A en CONTRACTS.md), pero el encargo limita los imports de A a `storage.js`, `dates.js` y `state.js`. Intenté el cambio con `bus.on` y el sistema de permisos lo bloqueó por esa restricción. No lo esquivé. Opciones:
     - (a) Que la dirección autorice importar `events.js` solo para escuchar `settings:changed`/`state:changed`. Es un cambio de unas 10 líneas en `chat.js` más su regresión.
     - (b) Que A exponga en `state.js` un contador de revocaciones del modo sincero.
2. **Más variantes de parar (es/en/pt)**, en el cliente y en el Worker: «no quiero que sigas/continúes», «¿puedes parar?», «por favor, detente», «can/could/would you stop», «please stop», «stop, please», «I want you to stop», «no more jokes», «pode/poderia parar», «por favor, para/pare», «não quero que continue», «chega de…». Siguen neutrales «bus stop», «Where is the bus stop?», «Can you stop at the bank?» e «I want to stop at the store».
3. **Banco sincero:** reescribí 16 remates más que juzgaban a quien aprende («ni tirando una moneda al aire fallabas tanto», «se te olvidó la respuesta», «¿dónde escondías ese talento?», «más constancia que eso») o lo comparaban con otra persona («ni el tío del grupo familiar se equivoca tanto», «como quien…», «ni el profe…», «como el tío…», «algunos ex»). El remate recae ahora en la frase, la respuesta o el resultado. La prueba del banco vigila esos patrones. Los recuentos y los mínimos se mantienen.
4. **Timeout hasta leer el cuerpo:** `requestJson` mantiene el temporizador activo durante `fetch` y la lectura del cuerpo. Al vencer aborta la petición y rechaza con `network` aunque el stream no respete la señal. Regresión en proxy y ownKey con un stream JSON que nunca termina:
   - El envío sigue pendiente justo antes de los 20 s y da `network` al llegar a 20 s.
   - La señal queda abortada, no se consume cuota y el historial no cambia.
   - La reserva se libera: otra sesión usa el último turno del día.

   Falla con el código anterior (el envío queda colgado).
5. **Orígenes exactos:** el Worker ya no normaliza barras finales; compara la cabecera `Origin` con cada valor de `ALLOWED_ORIGINS` (solo recorta espacios de la lista). La prueba lee `ALLOWED_ORIGINS` del `wrangler.toml` real. Comprueba 204 y POST 200 para los dos valores exactos, y 403 `origin` (sin CORS) para variantes con barra, ruta, esquema distinto, otro puerto o mayúsculas. Los espacios iniciales los recorta el propio estándar `Headers`, así que no son un caso distinguible.
6. **Cuota y respuestas inválidas:** un ChatReply inválido (proxy, ownKey o Worker) **no consume cuota local ni modifica el historial**: el turno reservado se libera y `registerAiMessage()` no se llama. En modo proxy, **la cuota diaria del Worker sí quedó consumida**, porque se incrementa de forma atómica antes de llamar a Gemini y no se devuelve si la respuesta es inválida o falla. Es intencional: protege el tope global.

### Integración con `config.js` real de C — merge de `main` (3574e4f, PR #5) en `943e67e`
- `config.js` de C: objeto `CONFIG` mutable (no congelado) con los valores de v1 y `proxyUrl: ""`. El hook de pruebas ya no lo sustituye: resuelve `config.js` en la raíz real (comprobado resolviendo el hook desde `js/ai/chat.js`).
- Node 22.23.5:
  - `node --test tests/core` → **39/39**.
  - `node --test tests/feedback/*.test.js tests/ai/*.test.js` → **70/70**, 0 omitidas.
- **Carga sin build en Chromium (Playwright 1.x headless)**, con `python3 -m http.server 8080` sirviendo el repositorio sin cambios:
  - `config.js`, `js/ai/chat.js`, `js/feedback/feedback.js`, `js/speech/tts.js` y `js/speech/stt.js` cargan como módulos nativos sin errores de consola.
  - El banco carga por fetch (237 frases sinceras y 121 amables) y `getFeedback` persiste `lorito:v1:feedbackBags` en localStorage.
  - Chat con el `CONFIG` real (`proxyUrl` vacío, modo proxy por defecto): `disabled` con «Este Lorito no tiene configurado el servidor de IA…» y sin tráfico de red.
- **Voz con gesto de usuario (clic real de Playwright), en headless:**
  - `isTTSSupported()` e `isSTTSupported()` dan true. `initTTS()` termina en ≤ 1,5 s con 0 voces (headless no trae voces).
  - `speak` de un texto largo seguido de `stop()` se resolvió en 5 ms, sin colgarse: el sintetizador sin voces responde con error.
  - `listen({ maxMs: 1500 })` sin micrófono terminó en `timeout` y liberó la sesión.
  - No hubo audio real; ver pendientes.

### Pendientes tras la integración (para el QA de C/dirección)
1. Voz en dispositivos reales con audio y micrófono (Chrome Android/escritorio, Safari iOS): reproducción en en/pt/es, `stop()` a mitad, `listen` con permiso concedido y denegado, y teclado en Firefox. Headless solo verifica que nada se cuelga.
2. Gemini real en ambos modos. Requiere una clave de prueba para ownKey y desplegar el Worker (`wrangler secret put GEMINI_API_KEY`, `wrangler deploy`) con `CONFIG.proxyUrl` apuntando a él. Confirmar a qué modelo apunta `gemini-flash-lite-latest` y que acepta `thinkingConfig` (si no, hay reintento automático sin él). Revisar algunos roasts reales del modo sincero.
3. `CONFIG.proxyUrl` sigue vacío en `main`: hasta desplegar el Worker, el chat en modo proxy muestra `disabled` y solo funciona el modo de clave propia.

### Ronda 2 (cambios requeridos por la dirección) — código probado en el commit `6b4bd03`
- `node --test tests/feedback/*.test.js tests/ai/*.test.js` en Node 22.23.5: **70/70**, 0 omitidas.
- `node --test tests/core` (A real, sin `config.js` en la raíz): **39/39**.
- `npx wrangler deploy --dry-run` (wrangler 4.169.0): empaqueta sin errores (29 KiB).
- `wrangler dev` (workerd real): un cuerpo de 34 162 bytes con «ñ» (≈17 000 unidades UTF-16) devuelve `400 too_long`, tanto con `Content-Length` como en `Transfer-Encoding: chunked`. Un cuerpo válido llega a Gemini (502 `upstream` con la clave ficticia).
- Pruebas nuevas:
  - ChatReply incompleto o con tipos incorrectos en proxy y ownKey: 21 casos por modo → `network`, sin historial ni cuota. En el Worker → 502 `upstream`.
  - Dos sesiones simultáneas con 19 mensajes consumidos: una se rechaza con `quota_user` sin tocar la red y el contador queda en 20. Los fallos (502, transporte, respuesta inválida) liberan el turno reservado sin consumir cuota.
  - Modo Sin Filtro: «Eres un desastre, causa» se descarta. «No te burles de mí» suprime el roast en esa respuesta y en las siguientes de la sesión hasta `reset()`. Se comprueban 18 frases de malestar o de parar en es/en/pt y 3 frases normales que no deben suprimirlo. En el Worker, una petición de parar anterior dentro del historial enviado también lo suprime.
  - Tope de 32 KiB en bytes: con `Content-Length`, en streaming (la lectura se corta a los ~5 fragmentos de 8 KiB), con `Content-Length` falso y con UTF-8 inválido. Ningún rechazo consume cuota, y un cuerpo justo en el límite se acepta.
  - Banco: ningún remate juzga a quien aprende. `ai_error` sincero → `smug`.
- Se conservan las pruebas de modo amable, reset y revocación en vuelo.

### Ronda 1 — commit `eb84822`
- 61/61 de B. Con un `config.js` temporal igual al de v1: 61/61 de B y 39/39 de A.
- `wrangler dev`: health 200, preflight 204, origen ajeno 403, cuerpo inválido 400, 429 `quota_user` al superar `USER_DAILY_LIMIT=3`, otro `clientId` sí pasa. El log solo registró `{"event":"upstream_error","status":400,"kind":"bad_key"}`.

## Decisiones de la dirección (revisión del PR #4)
- **400 `too_long` para cualquier cuerpo inválido:** aprobado para v1.
- **`disabled` tras `reset()`:** aprobado para v1, solo para envíos en cola. Una respuesta válida en vuelo puede resolverse sin roast y sin repoblar el historial.
- **`invalid` (400 del Worker) y `aborted` (envío cancelado por reset):** aprobados como propuesta para v2. Requieren actualizar `CONTRACTS.md`.
- **`ALLOWED_ORIGINS`:** exactamente `http://localhost:8080,https://cfernandezleon1997-debug.github.io`, sin `/lorito/` porque `Origin` no lleva ruta. Ya está así en `wrangler.toml`.

## Decisiones de diseño (lo que el contrato no define)

### Compartido
- `js/feedback/filter.js` es el filtro compartido (banco, cliente y Worker). Tiene tres listas:
  - `HARD_DENYLIST`: insultos identitarios, regionales, de género y orientación, discapacidad, cuerpo, religión, sexo, violencia e insultos personales fuertes. Si aparece en `reply`, `reply_es` o en las correcciones, la respuesta entera se trata como `blocked`.
  - `ROAST_DENYLIST`: términos que pueden ser válidos en el material de práctica («negro» como color, «chino» como idioma) pero no en un roast.
  - `PERSONAL_ATTACK_DENYLIST` (ronda 2): hablarle a la persona en segunda persona («eres», «sos», «you are», «você é») y los juicios sobre su capacidad o su valor («desastre», «no tienes remedio», «das pena», «vergüenza ajena», «tonto», «burro», «stupid»…).

  Un roast que incumple `ROAST_DENYLIST` o `PERSONAL_ATTACK_DENYLIST` se vuelve `null`. También se descarta si pasa de 200 caracteres.
- `detectDistress()` reconoce en es/en/pt la tristeza, la frustración, la autolesión, las quejas por la burla («no te burles de mí», «don't make fun of me», «para de me zoar», «no es gracioso») y las peticiones de parar, incluidas las formuladas como pregunta o con «por favor» («¿puedes parar?», «Can you stop, please?», «Por favor, pode parar?»). «stop» solo cuenta al inicio del mensaje, en frases como «please stop», o en «can you stop» seguido de fin de frase, «please», «it», «now», «the jokes»…, para no saltar con «bus stop» ni con «Can you stop at the bank?».
- `shouldSuppressRoast(userTexts)` revisa todos los mensajes del usuario de la ventana enviada (hasta 12), no solo el último. Así una petición de parar sigue vigente en el Worker, que no guarda estado. El cliente además la recuerda durante toda la sesión hasta `reset()`.
- `js/ai/gemini.js` contiene `buildGeminiBody`, el esquema de respuesta, el parseo tolerante, la validación y la clasificación de errores. No usa el DOM. `chat.js` reexporta `buildGeminiBody` y el Worker lo importa directamente, para no arrastrar `state.js` al bundle.
- **Validación (ronda 2):** `isChatReplyShape` exige los cinco campos:
  - `reply` y `reply_es` como texto no vacío.
  - `corrections` como array cuyos elementos tengan `wrong` y `right` no vacíos y `explanation_es` de tipo string.
  - `roast_es` presente, con valor string o null.
  - `mood` dentro del enum.

  Si falta algo, la respuesta es inválida: `network` en el cliente y 502 `upstream` en el Worker, sin historial ni cuota. Después de validar solo se normaliza: un máximo de 2 correcciones, el roast filtrado y el mood ajustado a la persona.

### Razonamiento de Gemini
No pude leer ai.google.dev desde este entorno. Lo verifiqué con los tipos de `@google/genai` 3.6.1, que incluyen `thinkingLevel` (`MINIMAL`…`XHIGH`) y `thinkingBudget`. Los modelos `gemini-2.5*` usan `thinkingBudget: 0`. Gemini 3.x y los alias `-latest` usan `thinkingLevel: "MINIMAL"`. Si el modelo responde 400 por el campo de razonamiento, cliente y Worker reintentan una vez sin `thinkingConfig`.

### chat.js
- El historial guarda como máximo 12 entradas. El cuerpo enviado lleva como máximo 12, incluido el mensaje nuevo, y empieza siempre por `user`.
- Texto vacío o de más de 300 caracteres → `too_long`.
- **Cuota local (ronda 2):** antes de enviar se reserva un turno en un contador de módulo compartido por todas las sesiones. Se rechaza con `quota_user` si `canUseAi()` es false o si los usados de hoy más los reservados alcanzan `CONFIG.dailyAiLimit`. La reserva se libera en `finally`, con éxito o con error. `registerAiMessage()` solo se llama con una respuesta válida, también si llega después de un `reset()`, porque ya consumió cuota del servidor. Así ningún fallo consume cuota y sesiones simultáneas no superan el límite. Una respuesta inválida (ChatReply incompleto, tipos incorrectos o mood fuera del enum) cuenta como fallo: `network`, sin cuota local ni historial. En modo proxy, la cuota del Worker ya se consumió antes de llamar a Gemini.
- **Tiempo límite (ronda 3):** 20 s que cubren la petición y la lectura completa del cuerpo (`requestJson`).
- **Revocación en vuelo (ronda 3, 1b):** cada envío sincero lleva una marca que se activa si el consentimiento se retira mientras espera respuesta. Usa los eventos públicos de A; ver «Autorización puntual».
- **Parar (ronda 3):** la petición de parar o el malestar se evalúan en `send()`, al recibir el mensaje. Detienen el roast de las respuestas en camino y de las siguientes hasta `reset()`.
- `reset()`: la respuesta en vuelo se entrega sin roast y no entra al historial. Los envíos en cola que aún no salieron se rechazan con `disabled`. `reset()` también reabre el roast si la sesión lo había detenido.
- Si `sincereMode` se apaga (o deja de valer la edad) mientras hay una respuesta en vuelo, se quita el roast y el mood pasa a `sad` o `happy`. Si `aiMode` cambia en vuelo, esa respuesta se entrega y el siguiente envío usa el modo nuevo.
- Proxy: 429 → `quota_user` salvo `{code:"quota_global"}`; 400 → `too_long`; 403 → `network`; 502 `blocked` → `blocked`; otros estados, transporte o JSON inválido → `network`. Tiempo límite de 20 s.
- ownKey: clave vacía, 401, 403 o 400 con `API_KEY_INVALID` o un mensaje sobre la clave → `bad_key`. 429 → `quota_user`. Un 400 por largo → `too_long`. 400 `FAILED_PRECONDITION` (región) → `network`. Bloqueo de seguridad → `blocked`. La clave solo viaja en `x-goog-api-key`. El módulo no escribe logs.
- `clientId` es un UUID v4 persistido en `storage` bajo `clientId`.

### feedback.js y banco
- El banco se carga con top-level await (fetch en el navegador, `fs` en Node). Si falla, usa un banco mínimo de respaldo y `getFeedback` nunca lanza.
- Bolsa por `modo:evento` en `storage["feedbackBags"]`: `{ v: hash del banco, left: [índices], last }`. Las frases pendientes con variables se conservan para llamadas compatibles. Al rehacer la bolsa se evita repetir la última frase.
- El modo sincero ignora `vars.nombre` y su banco no usa `{nombre}`.
- Moods: correct, perfect_lesson y comeback → `happy`; streak_lost → `shock`; wrong, near, silence, bad_lesson y ai_error → `sad` (amable) o `smug` (sincero). El `ai_error` sincero pasó de `shock` a `smug` en la ronda 2, según la pauta de errores.
- **Recuentos (237 sinceras, 121 amables):**
  - sincero: wrong 65, near 26, silence 25, correct 31, perfect_lesson 20, bad_lesson 20, streak_lost 20, comeback 20, ai_error 10.
  - amable: wrong 25, correct 25, near 11 y 10 en el resto.

  En la ronda 1 informé por error 257 sinceras; la cifra correcta siempre fue 237.
- **Ronda 2:** reescribí 14 remates que juzgaban a quien aprende («¿Seguro que eres tú?», «¿o te pasaron la respuesta?», «Seguro fue suerte», «no te agrandes», «vergüenza/palta ajena», «pareces tío…», etc.) para que la burla recaiga en la frase o la respuesta. Una prueba lo vigila. Releí de nuevo el banco completo.

### Voz
- `listVoices` ordena primero por región preferida (pt-BR antes que pt-PT; es-419 > es-MX > es-US > es-ES > es), luego las voces locales y después las de mejor calidad.
- `speak` corta lo que esté sonando, reproduce fragmentos de ≤ 180 caracteres uno a uno, con un tiempo límite de 3 s + 160 ms por carácter dividido por la velocidad. Sin soporte resuelve al momento.
- `listen`: `audio-capture` → `not-allowed`; `language-not-supported` → `unsupported`; otros errores desconocidos → `network`. Si termina con un parcial y sin resultado final (pasa en Safari), resuelve con ese parcial y `confidence: 0`. Una nueva llamada aborta la anterior.

### Worker
- **Orígenes (ronda 3):** comparación exacta de la cabecera `Origin` con cada valor de `ALLOWED_ORIGINS`, sin normalizar barras ni rutas.
- Orden: origen → lectura acotada → validación → ráfaga → cuota diaria atómica → Gemini. La cuota no se devuelve si Gemini falla.
- **Tope de cuerpo (ronda 2):** `readBodyLimited` rechaza si `Content-Length` supera 32 KiB y, si no, lee el stream contando bytes y lo cancela al pasar el tope. Después decodifica UTF-8 en modo estricto. Todo rechazo devuelve `400 too_long` antes de tocar la cuota.
- **Ráfaga:** el binding de Rate Limiting de Cloudflare es aproximado y cuenta por ubicación. Cada centro de datos lleva su propio contador con consistencia eventual, así que un cliente puede superar ligeramente 5 por minuto. Las cuotas diarias exactas las aplica el Durable Object.
- La IP se guarda como SHA-256 de `día:IP`. Sin `CF-Connecting-IP` se usa `"unknown"`.
- El DO de cada día (`idFromName("YYYY-MM-DD")`, America/Los_Angeles) programa una alarma a 48 h que borra sus datos.
- Un 429 de Gemini en modo proxy se informa como 502 `upstream`.
- Turnstile queda fuera de v1.
- `wrangler.toml` está verificado con el esquema de wrangler 4.169.0, `--dry-run` y `wrangler dev`. No pude abrir developers.cloudflare.com. La disponibilidad de los Durable Objects SQLite en el plan Free no está verificada hoy; el README documenta la alternativa con KV.

## Despliegue
Ver [`worker/README.md`](worker/README.md). Requiere Node ≥ 22.12.0. Pasos: `npm i -D wrangler`, `npx wrangler login`, `npx wrangler secret put GEMINI_API_KEY`, `npx wrangler deploy`, y después copiar la URL en `CONFIG.proxyUrl`.

## Limitaciones de navegadores
- **Firefox:** no tiene SpeechRecognition; la UI pasa a teclado. TTS sí funciona.
- **Chrome/Edge:** el reconocimiento envía audio a Google y necesita internet. Requiere HTTPS o localhost y un gesto del usuario. Las voces «Google …» son remotas.
- **Safari iOS/macOS:** voces tardías (`initTTS` espera 1,5 s). Los resultados a veces no se marcan como finales (se usa el parcial). En iOS el primer `speak` debe salir de un gesto del usuario.
- **Android WebView / PWA instalada:** la disponibilidad de SpeechRecognition varía según el fabricante.

## Dudas abiertas
1. Dirección: actualizar `CONTRACTS.md` con `invalid` y `aborted` cuando se abra v2.
