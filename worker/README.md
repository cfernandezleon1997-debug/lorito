# Lorito · proxy de IA (Cloudflare Worker)

Recibe la charla de la app, aplica CORS y cuotas, y llama a Gemini con la clave del proyecto.
La clave nunca llega al navegador. Contrato en [`CONTRACTS.md`](../CONTRACTS.md) (sección Worker).

| Ruta | Respuesta |
| --- | --- |
| `GET /health` | `200 {"ok":true}` |
| `OPTIONS /chat` | `204` con cabeceras CORS si el origen está en `ALLOWED_ORIGINS`; si no, `403 {"code":"origin"}` |
| `POST /chat` | `200` ChatReply · `400 {"code":"too_long"}` · `403 {"code":"origin"}` · `429 {"code":"quota_user"\|"quota_global"}` · `502 {"code":"blocked"\|"upstream"}` |

## Configuración (`wrangler.toml`)

- `ALLOWED_ORIGINS`: orígenes permitidos, separados por comas y comparados de forma exacta. Valor aprobado por la dirección: `http://localhost:8080,https://cfernandezleon1997-debug.github.io`. El origen de GitHub Pages no incluye la ruta `/lorito/`, porque la cabecera `Origin` nunca lleva ruta.
- `GEMINI_MODEL`: ID del modelo (por defecto `gemini-flash-lite-latest`). Cópialo de AI Studio.
- `USER_DAILY_LIMIT` (25 por `clientId`), `IP_DAILY_LIMIT` (150 por IP hasheada) y `GLOBAL_DAILY_CAP` (800 en total). El día corre en hora del Pacífico, igual que la cuota gratuita de Gemini.
- `BURST_LIMITER`: binding de Rate Limiting con 5 peticiones por minuto por `clientId`. Si tienes otro Worker con rate limiting, cambia `namespace_id` por un número único de tu cuenta.
  **Este límite es aproximado y se aplica por ubicación de Cloudflare:** cada centro de datos cuenta por separado y con consistencia eventual, así que un cliente puede pasar algo más de 5 por minuto, sobre todo si sus peticiones llegan por ubicaciones distintas. Solo frena ráfagas. Las cuotas diarias exactas son las del Durable Object.
- `QUOTA`: Durable Object `QuotaCounter` con almacenamiento SQLite (migración `new_sqlite_classes`). Hay una instancia por día; cada una borra sus datos dos días después.
- Secreto `GEMINI_API_KEY` (nunca va en el archivo).

## Despliegue

Necesitas **Node.js 22.12 o posterior** (lo exige wrangler 4.169.0, fijado en `package.json`) y una cuenta gratuita de Cloudflare. Desde la carpeta `worker/`:

```sh
npm i -D wrangler
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
npx wrangler deploy
```

`wrangler deploy` muestra la URL (`https://lorito-ai.<tu-subdominio>.workers.dev`). Cópiala, sin barra final, en `CONFIG.proxyUrl` de `config.js` (archivo del módulo C).

Para revisar la configuración sin publicar: `npx wrangler deploy --dry-run --outdir dist`.

## Desarrollo local

```sh
echo "GEMINI_API_KEY=tu-clave" > .dev.vars   # .dev.vars está en .gitignore
npx wrangler dev --port 8787
```

## Probar con curl

```sh
curl https://lorito-ai.<sub>.workers.dev/health

curl -i -X OPTIONS https://lorito-ai.<sub>.workers.dev/chat \
  -H "Origin: http://localhost:8080"

curl -X POST https://lorito-ai.<sub>.workers.dev/chat \
  -H "Origin: http://localhost:8080" -H "Content-Type: application/json" \
  -d '{"clientId":"3f2b8c1e-9a4d-4e7f-8b21-6c5d4e3f2a10","lang":"en","level":"A1","persona":"amable","topic":"restaurante","messages":[{"role":"user","text":"Hello, I wants a pizza"}]}'
```

Sin la cabecera `Origin` de un origen permitido, el Worker responde `403 {"code":"origin"}`. Un cuerpo de más de 32 KiB (medido en bytes UTF-8, con o sin `Content-Length`) o inválido responde `400 {"code":"too_long"}` antes de tocar la cuota. Una respuesta de Gemini que no cumpla el esquema completo de ChatReply responde `502 {"code":"upstream"}`. Esto frena el uso desde otras webs, pero no desde scripts que falsifiquen la cabecera: para eso están las cuotas.

## Logs

El Worker solo registra el estado HTTP y la categoría de error del proveedor. Nunca registra mensajes, respuestas, IP ni la clave. `observability` está activado para ver esos eventos en el panel.

## Alternativa si el Durable Object no estuviera disponible en el plan Free

Hoy los Durable Objects con SQLite están disponibles en el plan Free. Si eso cambiara, el reemplazo más simple es un contador aproximado en Workers KV. Requiere una decisión de la dirección porque KV no es atómico:

1. Crear el namespace: `npx wrangler kv namespace create QUOTA_KV` y añadir en `wrangler.toml`:
   ```toml
   [[kv_namespaces]]
   binding = "QUOTA_KV"
   id = "<id que imprime el comando>"
   ```
2. Sustituir la llamada a `env.QUOTA...consume()` por: leer `day:c:<clientId>`, `day:i:<ipHash>` y `day:g`; rechazar si alguno supera su límite; si no, escribir cada valor + 1 con `expirationTtl: 172800`.
3. Limitaciones: KV es eventualmente consistente (hasta ~60 s entre ubicaciones) y no tiene incrementos atómicos, así que peticiones simultáneas pueden superar los límites. El plan Free permite 1000 escrituras al día y cada mensaje usa 3, lo que deja unos 330 mensajes diarios. En ese caso conviene bajar `GLOBAL_DAILY_CAP` a 300.
