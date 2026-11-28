# Lorito · Módulo B (voz, IA, feedback y proxy) — notas de Claude Code

Rama `feat/voice-ai`. Rutas del módulo: `js/speech/**`, `js/ai/**`, `js/feedback/**`, `worker/**`, `tests/feedback/**` y `tests/ai/**`. No se modificó `CONTRACTS.md` ni archivos de A o C.

## Cómo probar

```sh
node --test tests/feedback/*.test.js tests/ai/*.test.js
```

Resultado en Node.js 22.23: 61 pruebas, 61 pasan. Se repitió con un `config.js` temporal en la raíz igual al de v1 en CONTRACTS.md (61/61) y con la suite de A (`node --test tests/core`, 39/39). El arnés vive en `tests/ai/_stubs/`:

- `register.js` registra un hook de resolución (`node:module.register`). Por eso las pruebas importan los módulos con `await import()` después de cargarlo.
- El hook usa `_stubs/config.js` solo si la raíz no tiene `config.js`. Cuando C lo publique, las pruebas usarán el archivo real. Las pruebas cambian `CONFIG.proxyUrl` en memoria, así que necesitan que `CONFIG` no esté congelado.
- `cloudflare:workers` se resuelve a un doble mínimo de `DurableObject` porque solo existe dentro de workerd.
- Las pruebas del Worker usan `node:sqlite` (Node ≥ 22.5) para el Durable Object. En versiones anteriores se omiten y quedan marcadas como skip.

Verificación adicional del Worker con `wrangler dev` (workerd real, Durable Object SQLite y rate limiting locales): health 200, preflight 204 con CORS, origen ajeno 403, cuerpo inválido 400, tres llamadas permitidas con `USER_DAILY_LIMIT=3` y después 429 `quota_user`, otro `clientId` sí pasa. La clave ficticia produjo 502 `upstream`, y el log solo registró `{"event":"upstream_error","status":400,"kind":"bad_key"}`. `wrangler deploy --dry-run` empaqueta los imports relativos de `js/ai` y `js/feedback` (25 KiB).

**Pendiente:** cargar los módulos en Chromium (sin build) con el `config.js` real. No lo hice porque requería crear `config.js` en la raíz, que es de C. Lo haré cuando C lo publique, o lo verá el QA de integración.

## Decisiones (lo que el contrato no define)

### Compartido
- `js/feedback/filter.js` es el filtro compartido (banco, cliente y Worker). Tiene dos listas:
  - `HARD_DENYLIST`: insultos identitarios, regionales, de género y orientación, discapacidad, cuerpo, religión, sexo, violencia e insultos personales fuertes. Si aparece en `reply`, `reply_es` o en las correcciones, la respuesta entera se trata como `blocked`.
  - `ROAST_DENYLIST`: términos que pueden ser válidos en el material de práctica («negro» como color, «chino» como idioma) pero no en un roast. Un roast que incumple esta lista se vuelve `null`. También se descarta si pasa de 200 caracteres.
- `detectDistress()` busca en el último mensaje del usuario señales de tristeza, frustración, autolesión o la petición de parar (es/en/pt). Ante la duda, prefiere suprimir el roast. «stop» solo cuenta al inicio del mensaje o en frases como «please stop», para no saltar con «bus stop».
- `js/ai/gemini.js` contiene `buildGeminiBody`, el esquema de respuesta, el parseo tolerante, la validación (`sanitizeReply`) y la clasificación de errores. No usa el DOM. `chat.js` reexporta `buildGeminiBody` y el Worker lo importa directamente, para no arrastrar `state.js` al bundle.

### Razonamiento de Gemini
No pude leer ai.google.dev desde este entorno. Lo verifiqué con los tipos de `@google/genai` 3.6.1, que incluyen `thinkingLevel` (`MINIMAL`…`XHIGH`) y `thinkingBudget`. Los modelos `gemini-2.5*` usan `thinkingBudget: 0`. Gemini 3.x y los alias `-latest` usan `thinkingLevel: "MINIMAL"`. Si el modelo responde 400 por el campo de razonamiento, cliente y Worker reintentan una vez sin `thinkingConfig`. Conviene confirmar en AI Studio a qué modelo apunta hoy `gemini-flash-lite-latest`.

### chat.js
- El historial guarda como máximo 12 entradas. El cuerpo enviado lleva como máximo 12, incluido el mensaje nuevo, y empieza siempre por `user` (se descarta una entrada `model` inicial si queda suelta).
- Texto vacío o de más de 300 caracteres → `too_long`. El contrato no tiene un código para texto vacío.
- La cuota local se comprueba con `canUseAi()` antes de enviar. `registerAiMessage()` se llama una vez por respuesta válida, también si llega después de un `reset()`, porque ya consumió cuota del servidor.
- `reset()`: la respuesta en vuelo se entrega sin roast y no entra al historial. Los envíos encolados antes del reset que aún no salieron se rechazan con `disabled` («La charla se reinició antes de enviar este mensaje»). **Propuesta:** el contrato no tiene un código para esto; si la dirección lo prefiere, se puede añadir `aborted`.
- Si `sincereMode` se apaga (o deja de valer la edad) mientras hay una respuesta en vuelo, se quita el roast y el mood pasa a `sad` o `happy`. Si `aiMode` cambia en vuelo, esa respuesta se entrega y el siguiente envío usa el modo nuevo.
- Proxy: 429 → `quota_user` salvo `{code:"quota_global"}`; 400 → `too_long`; 403 → `network`; 502 `blocked` → `blocked`; otros estados, transporte o JSON inválido → `network`. Tiempo límite de 20 s.
- ownKey: clave vacía, 401, 403 o 400 con `API_KEY_INVALID` o un mensaje sobre la clave → `bad_key`. 429 → `quota_user` con un mensaje sobre la cuota de la clave propia. Un 400 por largo → `too_long`. 400 `FAILED_PRECONDITION` (región) → `network` con explicación. `promptFeedback.blockReason` o `finishReason` en SAFETY/PROHIBITED_CONTENT/BLOCKLIST/SPII/RECITATION → `blocked`. La clave solo viaja en `x-goog-api-key`. El módulo no escribe logs.
- `clientId` es un UUID v4 de `crypto.randomUUID()` (o `getRandomValues`) persistido en `storage` bajo `clientId`. `resetAll()` de A lo borra junto con todo lo demás.

### feedback.js
- El banco se carga con top-level await (fetch en el navegador, `fs` en Node). Si falla, usa un banco mínimo de respaldo y `getFeedback` nunca lanza.
- Bolsa por `modo:evento` en `storage["feedbackBags"]`: `{ v: hash del banco, left: [índices], last }`. Si el banco cambia, la bolsa se rehace. Se toma la primera frase elegible de la bolsa. Las frases pendientes con variables se conservan para llamadas que las traigan. Al rehacer la bolsa se evita repetir la última frase.
- El modo sincero ignora `vars.nombre` y su banco no usa `{nombre}`. Las variables se limpian (sin llaves ni saltos de línea, 40 caracteres como máximo).
- Moods: correct, perfect_lesson y comeback → `happy`; streak_lost → `shock`; wrong, near, silence y bad_lesson → `sad` (amable) o `smug` (sincero); ai_error → `sad` (amable) o `shock` (sincero), porque el error es de la máquina. Un evento desconocido devuelve una frase genérica con `happy`.
- Recuentos del banco: sincero → wrong 65, near 26, silence 25, correct 31, perfect_lesson 20, bad_lesson 20, streak_lost 20, comeback 20, ai_error 10; amable → wrong 25, correct 25, near 11 y 10 en el resto. Releí todo el banco como revisión editorial y cambié una frase que aludía a la boca. Las frases evitan concordancias de género con quien aprende («tranqui», «crack», «te quedaste en modo estatua»).

### Voz
- `listVoices` ordena primero por región preferida (pt-BR antes que pt-PT; es-419 > es-MX > es-US > es-ES > es), luego las voces locales y después las de mejor calidad (nombres con natural/neural/premium/enhanced/mejorada/Siri/Google). La región va primero porque una voz local de pt-PT sería peor opción que una remota de pt-BR.
- `speak` corta lo que esté sonando antes de empezar, reproduce los fragmentos uno a uno (≤ 180 caracteres por oraciones) y su tiempo límite es de 3 s + 160 ms por carácter, dividido por la velocidad. Sin soporte resuelve al momento. La velocidad se limita a 0,5–2.
- `listen`: `audio-capture` → `not-allowed` (sin micrófono); `language-not-supported` → `unsupported`; otros errores desconocidos → `network`. Si termina sin resultado final pero con un parcial (pasa en Safari), resuelve con ese parcial y `confidence: 0`. Una nueva llamada a `listen` aborta la anterior (`aborted`).

### Worker
- **Limitación de v1:** el contrato solo define un 400 (`too_long`), así que cualquier cuerpo inválido (JSON roto, enums, clientId, roles, más de 12 mensajes, texto vacío, tema de más de 80 caracteres o con caracteres de control, cuerpo de más de 32 KB) responde `400 {code:"too_long"}`. **Propuesta para v2:** `400 {code:"invalid"}`.
- `/chat` exige un `Origin` de `ALLOWED_ORIGINS`, incluido el preflight. `/health` responde a cualquiera y solo añade CORS para orígenes permitidos.
- Orden: origen → validación → ráfaga (rate limiting por clientId) → cuota diaria atómica en el DO → Gemini. La cuota no se devuelve si Gemini falla; es lo más simple y protege el tope global.
- La IP se guarda como SHA-256 de `día:IP` (sin IP en claro y sin correlación entre días). Sin `CF-Connecting-IP` (dev local) se usa `"unknown"`.
- El DO de cada día (`idFromName("YYYY-MM-DD")` en America/Los_Angeles) programa una alarma a 48 h que borra sus datos.
- Un 429 de Gemini en modo proxy se informa como 502 `upstream`. El contrato no prevé ese caso y el cliente lo muestra como `network`.
- Turnstile queda fuera de v1, como pide la dirección.
- `ALLOWED_ORIGINS` incluye `http://localhost:8080` y el dominio de GitHub Pages del repositorio. Ajústalo si la app se publica en otro dominio.
- Sintaxis de `wrangler.toml` verificada contra `config-schema.json` de wrangler 4.169.0 (`[[ratelimits]]` con `simple = { limit, period }`, `period` 10 o 60; `[[migrations]] new_sqlite_classes`), con `wrangler deploy --dry-run` y `wrangler dev`. No pude abrir developers.cloudflare.com desde este entorno. Que los Durable Objects con SQLite estén en el plan Free lo afirmo por lo que sé, sin verificarlo hoy; el README documenta la alternativa con KV.

## Despliegue
Ver [`worker/README.md`](worker/README.md): `npm i -D wrangler`, `npx wrangler login`, `npx wrangler secret put GEMINI_API_KEY`, `npx wrangler deploy`, y luego copiar la URL en `CONFIG.proxyUrl`.

## Limitaciones de navegadores
- **Firefox:** no tiene SpeechRecognition; la UI debe pasar a teclado (`isSTTSupported()` es false). TTS sí funciona.
- **Chrome/Edge:** el reconocimiento envía audio a servidores de Google y necesita internet (error `network` sin conexión). Requiere HTTPS o localhost y un gesto del usuario. Las voces «Google …» son remotas.
- **Safari iOS/macOS:** voces tardías (por eso `initTTS` espera 1,5 s). El reconocimiento a veces no marca resultados como finales (se usa el parcial). En iOS, `speechSynthesis.speak` debe dispararse desde un gesto del usuario la primera vez.
- **Android WebView / PWA instalada:** la disponibilidad de SpeechRecognition varía según el fabricante; la UI debe estar lista para el teclado.

## Dudas para la dirección y C
1. ¿Añadimos `aborted` a los errores de chat (envío cancelado por reset) e `invalid` al 400 del Worker en v2?
2. C: ¿`CONFIG` puede quedar como objeto mutable? Las pruebas de B cambian `proxyUrl` en memoria.
3. C: confirmar el dominio final de producción para `ALLOWED_ORIGINS`.
