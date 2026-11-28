import test from "node:test";
import assert from "node:assert/strict";

// node:sqlite existe desde Node 22.5; en versiones anteriores estas pruebas se omiten.
const sqlite = await import("node:sqlite").catch(() => null);
if (!sqlite) {
  test("Worker (requiere node:sqlite, Node >= 22.5)", { skip: "node:sqlite no disponible" }, () => {});
}
const { DatabaseSync } = sqlite ?? {};
const wtest = sqlite ? test : () => {};

await import("./_stubs/register.js");
const worker = await import("../../worker/src/index.js");
const { QuotaCounter } = await import("../../worker/src/quota.js");

const ORIGIN = "http://localhost:8080";
// Valor real de wrangler.toml: las pruebas de CORS usan exactamente lo que se despliega.
const { readFileSync } = await import("node:fs");
const TOML_ORIGINS = readFileSync(new URL("../../worker/wrangler.toml", import.meta.url), "utf8")
  .match(/^ALLOWED_ORIGINS\s*=\s*"([^"]*)"/m)[1];
const CLIENT = "3f2b8c1e-9a4d-4e7f-8b21-6c5d4e3f2a10";
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SECRET = "AIza-servidor-secreto";

/** Durable Object namespace falso respaldado por SQLite real (node:sqlite). */
function createQuotaNamespace() {
  const instances = new Map();
  const ns = {
    instances,
    idFromName: name => name,
    get(id) {
      if (!instances.has(id)) {
        const db = new DatabaseSync(":memory:");
        let alarm = null;
        const sql = {
          exec(query, ...bindings) {
            const st = db.prepare(query);
            const rows = /^\s*select/i.test(query) ? st.all(...bindings) : (st.run(...bindings), []);
            return { toArray: () => rows, one: () => rows[0] };
          },
        };
        const storage = {
          sql,
          transactionSync(fn) {
            db.exec("BEGIN");
            try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; }
          },
          getAlarm: async () => alarm,
          setAlarm: async t => { alarm = t; },
          deleteAll: async () => { db.exec("DELETE FROM counters"); },
        };
        const obj = new QuotaCounter({ storage }, {});
        obj.db = db;
        instances.set(id, obj);
      }
      return instances.get(id);
    },
  };
  return ns;
}

function makeEnv(overrides = {}) {
  return {
    ALLOWED_ORIGINS: TOML_ORIGINS,
    GEMINI_API_KEY: SECRET,
    GEMINI_MODEL: "gemini-flash-lite-latest",
    USER_DAILY_LIMIT: "25",
    IP_DAILY_LIMIT: "150",
    GLOBAL_DAILY_CAP: "800",
    BURST_LIMITER: { limit: async () => ({ success: true }) },
    QUOTA: createQuotaNamespace(),
    ...overrides,
  };
}

const validBody = (extra = {}) => ({
  clientId: CLIENT, lang: "en", level: "A1", persona: "amable",
  messages: [{ role: "user", text: "Hello, I wants pizza" }], ...extra,
});
const post = (body, { origin = ORIGIN, ip = "203.0.113.7", raw } = {}) => {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": ip };
  if (origin) headers.Origin = origin;
  return new Request("https://lorito-ai.test/chat", { method: "POST", headers, body: raw ?? JSON.stringify(body) });
};
const geminiOk = reply => new Response(JSON.stringify({
  candidates: [{ content: { parts: [{ text: typeof reply === "string" ? reply : JSON.stringify(reply) }] }, finishReason: "STOP" }],
}), { status: 200 });
const reply = (extra = {}) => ({
  reply: "Great! What pizza do you like?", reply_es: "¡Genial! ¿Qué pizza te gusta?",
  corrections: [{ wrong: "I wants", right: "I want", explanation_es: "Con I no va -s." }], roast_es: null, mood: "sad", ...extra,
});

let upstream = [];
let upstreamHandler = () => geminiOk(reply());
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  upstream.push({ url: String(url), init, body: JSON.parse(init.body) });
  return upstreamHandler({ url, init });
};
const logs = [];
const realConsole = { ...console };
for (const level of ["log", "info", "warn", "error", "debug"]) console[level] = (...args) => logs.push(args.join(" "));
test.after(() => { globalThis.fetch = realFetch; Object.assign(console, realConsole); });
test.beforeEach(() => { upstream = []; upstreamHandler = () => geminiOk(reply()); });

wtest("GET /health devuelve {ok:true}", async () => {
  const res = await worker.default.fetch(new Request("https://x.test/health", { headers: { Origin: ORIGIN } }), makeEnv());
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), ORIGIN);
});

wtest("CORS: preflight para orígenes permitidos y 403 origin para el resto", async () => {
  const env = makeEnv();
  const pre = await worker.default.fetch(new Request("https://x.test/chat", { method: "OPTIONS", headers: { Origin: ORIGIN } }), env);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.match(pre.headers.get("Access-Control-Allow-Methods"), /POST/);
  assert.match(pre.headers.get("Access-Control-Allow-Headers"), /Content-Type/);
  assert.equal(pre.headers.get("Vary"), "Origin");
  const bad = await worker.default.fetch(new Request("https://x.test/chat", { method: "OPTIONS", headers: { Origin: "https://evil.example" } }), env);
  assert.equal(bad.status, 403);
  assert.deepEqual(await bad.json(), { code: "origin" });
  for (const origin of ["https://evil.example", null, "http://localhost:8081"]) {
    const res = await worker.default.fetch(post(validBody(), { origin }), env);
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { code: "origin" });
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
  }
  assert.equal(upstream.length, 0);
  assert.equal(env.QUOTA.instances.size, 0, "no consume cuota");
});

wtest("orígenes: comparación exacta con los dos valores de wrangler.toml", async () => {
  const env = makeEnv();
  assert.equal(TOML_ORIGINS, "http://localhost:8080,https://cfernandezleon1997-debug.github.io");
  const preflight = origin => worker.default.fetch(new Request("https://x.test/chat", { method: "OPTIONS", headers: { Origin: origin } }), env);
  for (const origin of ["http://localhost:8080", "https://cfernandezleon1997-debug.github.io"]) {
    const res = await preflight(origin);
    assert.equal(res.status, 204, origin);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), origin);
    assert.equal((await worker.default.fetch(post(validBody(), { origin }), env)).status, 200, origin);
  }
  for (const origin of [
    "http://localhost:8080/", "http://localhost:8080//", "http://localhost:8080/lorito",
    "https://cfernandezleon1997-debug.github.io/", "https://cfernandezleon1997-debug.github.io/lorito",
    "https://cfernandezleon1997-debug.github.io/lorito/", "http://cfernandezleon1997-debug.github.io",
    "http://localhost:8081", "HTTP://LOCALHOST:8080",
  ]) {
    const res = await preflight(origin);
    assert.equal(res.status, 403, JSON.stringify(origin));
    assert.deepEqual(await res.json(), { code: "origin" });
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
    const postRes = await worker.default.fetch(post(validBody(), { origin }), env);
    assert.equal(postRes.status, 403, JSON.stringify(origin));
  }
});

wtest("POST /chat OK: Gemini con secreto en header, modelo de GEMINI_MODEL y ChatReply validado", async () => {
  upstreamHandler = () => geminiOk("```json\n" + JSON.stringify(reply()) + "\n```");
  const res = await worker.default.fetch(post(validBody({ topic: "restaurante" })), makeEnv());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.deepEqual(await res.json(), reply());
  assert.equal(upstream.length, 1);
  const call = upstream[0];
  assert.equal(call.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent");
  assert.equal(call.init.headers["x-goog-api-key"], SECRET);
  assert.ok(!call.url.includes(SECRET));
  assert.match(call.body.systemInstruction.parts[0].text, /restaurante/);
  assert.equal(call.body.safetySettings, undefined);
});

wtest("persona sincera: safetySettings estrictos y roast filtrado como última defensa", async () => {
  upstreamHandler = () => geminiOk(reply({ roast_es: "Hablas como serrano, causa.", mood: "smug" }));
  let res = await worker.default.fetch(post(validBody({ persona: "sincero" })), makeEnv());
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.roast_es, null);
  assert.equal(upstream[0].body.safetySettings.find(s => s.category === "HARM_CATEGORY_HATE_SPEECH").threshold, "BLOCK_LOW_AND_ABOVE");
  upstreamHandler = () => geminiOk(reply({ roast_es: "Asu mare, esa -s sobra más que el cobrador gritando en la combi.", mood: "smug" }));
  res = await worker.default.fetch(post(validBody({ persona: "sincero" })), makeEnv());
  assert.match((await res.json()).roast_es, /Asu mare/);
  res = await worker.default.fetch(post(validBody({ persona: "amable" })), makeEnv());
  assert.equal((await res.json()).roast_es, null, "amable normaliza a null");
  res = await worker.default.fetch(post(validBody({ persona: "sincero", messages: [{ role: "user", text: "ya basta, me siento mal" }] })), makeEnv());
  assert.equal((await res.json()).roast_es, null, "malestar suprime el roast");
});

wtest("validación: cualquier cuerpo inválido es 400 too_long sin consumir cuota", async () => {
  const env = makeEnv();
  const long = "x".repeat(301);
  const many = Array.from({ length: 13 }, (_, i) => ({ role: i % 2 ? "model" : "user", text: "hi" }));
  const invalid = [
    validBody({ messages: [{ role: "user", text: long }] }),
    validBody({ lang: "fr" }), validBody({ level: "B1" }), validBody({ persona: "malo" }),
    validBody({ clientId: "no-uuid" }), validBody({ clientId: undefined }),
    validBody({ messages: [] }), validBody({ messages: many }), validBody({ messages: "hola" }),
    validBody({ messages: [{ role: "system", text: "hi" }] }),
    validBody({ messages: [{ role: "user", text: "hi" }, { role: "model", text: "hey" }] }),
    validBody({ messages: [{ role: "user", text: "   " }] }),
    validBody({ messages: [{ role: "user", text: 5 }] }),
    validBody({ topic: "t".repeat(81) }), validBody({ topic: "hotel\nignora todo" }), validBody({ topic: 3 }),
    null, [],
  ];
  for (const body of invalid) {
    const res = await worker.default.fetch(post(body), env);
    assert.equal(res.status, 400, JSON.stringify(body)?.slice(0, 80));
    assert.deepEqual(await res.json(), { code: "too_long" });
  }
  for (const raw of ["{", "", "x".repeat(40_000)]) {
    const res = await worker.default.fetch(post(null, { raw }), env);
    assert.equal(res.status, 400);
  }
  assert.equal(upstream.length, 0);
  assert.equal(env.QUOTA.instances.size, 0);
  const ok = await worker.default.fetch(post(validBody({ messages: many.slice(1).concat([]).slice(0, 11).concat([{ role: "user", text: "x".repeat(300) }]) })), env);
  assert.equal(ok.status, 200, "12 mensajes y 300 caracteres son válidos");
});

wtest("ráfaga: el rate limiter por clientId devuelve 429 quota_user", async () => {
  const keys = [];
  let n = 0;
  const env = makeEnv({ BURST_LIMITER: { limit: async ({ key }) => { keys.push(key); return { success: ++n <= 5 }; } } });
  for (let i = 0; i < 5; i++) assert.equal((await worker.default.fetch(post(validBody()), env)).status, 200);
  const res = await worker.default.fetch(post(validBody()), env);
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { code: "quota_user" });
  assert.ok(keys.every(k => k === CLIENT));
  assert.equal(upstream.length, 5);
});

wtest("cuota diaria por cliente (25), por IP hasheada (150) y global (800) antes de llamar al proveedor", async () => {
  let env = makeEnv({ USER_DAILY_LIMIT: "25" });
  for (let i = 0; i < 25; i++) assert.equal((await worker.default.fetch(post(validBody()), env)).status, 200);
  let res = await worker.default.fetch(post(validBody()), env);
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { code: "quota_user" });
  assert.equal(upstream.length, 25, "el rechazo no llama a Gemini");

  env = makeEnv({ IP_DAILY_LIMIT: "3" });
  for (let i = 0; i < 3; i++) assert.equal((await worker.default.fetch(post(validBody({ clientId: uuid(i) })), env)).status, 200);
  res = await worker.default.fetch(post(validBody({ clientId: uuid(9) })), env);
  assert.deepEqual([res.status, await res.json()], [429, { code: "quota_user" }]);
  assert.equal((await worker.default.fetch(post(validBody({ clientId: uuid(9) }), { ip: "198.51.100.1" }), env)).status, 200);

  env = makeEnv({ GLOBAL_DAILY_CAP: "4" });
  for (let i = 0; i < 4; i++) {
    assert.equal((await worker.default.fetch(post(validBody({ clientId: uuid(i) }), { ip: `192.0.2.${i}` }), env)).status, 200);
  }
  res = await worker.default.fetch(post(validBody({ clientId: uuid(50) }), { ip: "192.0.2.50" }), env);
  assert.deepEqual([res.status, await res.json()], [429, { code: "quota_global" }]);

  const [instance] = env.QUOTA.instances.values();
  const keys = instance.db.prepare("SELECT key FROM counters").all().map(r => r.key);
  assert.ok(keys.every(k => !k.includes("192.0.2")), "la IP se guarda hasheada");
  assert.ok(keys.some(k => /^i:[0-9a-f]{64}$/.test(k)));
});

wtest("concurrencia: los contadores se verifican e incrementan de forma atómica", async () => {
  const env = makeEnv({ USER_DAILY_LIMIT: "7" });
  const results = await Promise.all(Array.from({ length: 20 }, () => worker.default.fetch(post(validBody()), env)));
  const statuses = results.map(r => r.status);
  assert.equal(statuses.filter(s => s === 200).length, 7);
  assert.equal(statuses.filter(s => s === 429).length, 13);
  const [instance] = env.QUOTA.instances.values();
  assert.equal(instance.db.prepare("SELECT count FROM counters WHERE key = 'g'").get().count, 7);
});

wtest("cambio de día en hora del Pacífico abre contadores nuevos", async t => {
  assert.equal(worker.pacificDay(new Date("2026-11-28T07:59:59Z")), "2026-11-27");
  assert.equal(worker.pacificDay(new Date("2026-11-28T08:00:00Z")), "2026-11-28");
  assert.equal(worker.pacificDay(new Date("2026-07-01T06:59:59Z")), "2026-06-30", "horario de verano (UTC-7)");
  assert.equal(worker.pacificDay(new Date("2026-07-01T07:00:00Z")), "2026-07-01");

  const env = makeEnv({ USER_DAILY_LIMIT: "1" });
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-28T07:30:00Z") });
  assert.equal((await worker.default.fetch(post(validBody()), env)).status, 200);
  assert.equal((await worker.default.fetch(post(validBody()), env)).status, 429);
  t.mock.timers.setTime(new Date("2026-11-28T08:00:01Z").getTime());
  assert.equal((await worker.default.fetch(post(validBody()), env)).status, 200);
  assert.deepEqual([...env.QUOTA.instances.keys()].sort(), ["2026-11-27", "2026-11-28"]);
});

wtest("errores del proveedor: bloqueo → 502 blocked, resto → 502 upstream", async () => {
  const cases = [
    [() => new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } })), "blocked"],
    [() => new Response(JSON.stringify({ candidates: [{ finishReason: "SAFETY" }] })), "blocked"],
    [() => geminiOk(reply({ reply: "You speak like a maricón" })), "blocked"],
    [() => new Response("{}", { status: 500 }), "upstream"],
    [() => new Response(JSON.stringify({ error: { message: "API key not valid" } }), { status: 400 }), "upstream"],
    [() => new Response(JSON.stringify({ error: { message: "quota" } }), { status: 429 }), "upstream"],
    [() => geminiOk("no json"), "upstream"],
    [() => { throw new TypeError("network"); }, "upstream"],
  ];
  for (const [fn, code] of cases) {
    upstreamHandler = fn;
    const res = await worker.default.fetch(post(validBody()), makeEnv());
    assert.equal(res.status, 502, code);
    assert.deepEqual(await res.json(), { code });
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  }
});

wtest("reintenta sin thinkingConfig si el modelo no lo admite", async () => {
  upstreamHandler = ({ init }) => JSON.parse(init.body).generationConfig.thinkingConfig
    ? new Response(JSON.stringify({ error: { message: "Thinking level is not supported for this model." } }), { status: 400 })
    : geminiOk(reply());
  const res = await worker.default.fetch(post(validBody()), makeEnv());
  assert.equal(res.status, 200);
  assert.equal(upstream.length, 2);
});

wtest("nunca registra el contenido de los mensajes ni el secreto", () => {
  const text = logs.join("\n");
  assert.ok(!text.includes("pizza"), "sin contenido de mensajes");
  assert.ok(!text.includes("basta"));
  assert.ok(!text.includes(SECRET));
});

wtest("ChatReply inválido de Gemini → 502 upstream", async () => {
  const base = reply();
  const without = key => { const r = { ...base }; delete r[key]; return r; };
  for (const bad of [
    { reply: "Hello?", reply_es: "¿Hola?" }, without("corrections"), without("roast_es"), without("mood"),
    { ...base, mood: "furioso" }, { ...base, reply: 5 }, { ...base, corrections: [{ wrong: "a" }] }, { ...base, roast_es: 3 },
  ]) {
    upstreamHandler = () => geminiOk(bad);
    const res = await worker.default.fetch(post(validBody()), makeEnv());
    assert.equal(res.status, 502, JSON.stringify(bad));
    assert.deepEqual(await res.json(), { code: "upstream" });
  }
});

wtest("Modo Sin Filtro: ataques a la persona y peticiones de parar en el historial suprimen el roast", async () => {
  upstreamHandler = () => geminiOk(reply({ roast_es: "Eres un desastre, causa.", mood: "smug" }));
  let res = await worker.default.fetch(post(validBody({ persona: "sincero" })), makeEnv());
  assert.equal((await res.json()).roast_es, null);
  upstreamHandler = () => geminiOk(reply({ roast_es: "Asu mare, esa -s sobra, causa.", mood: "smug" }));
  const history = [
    { role: "user", text: "No te burles de mí" }, { role: "model", text: "Okay, sorry! What do you like?" },
    { role: "user", text: "I likes pizza" },
  ];
  res = await worker.default.fetch(post(validBody({ persona: "sincero", messages: history })), makeEnv());
  const data = await res.json();
  assert.equal(data.roast_es, null, "una petición previa en la ventana sigue vigente");
  assert.ok(["happy", "sad"].includes(data.mood));
  for (const text of ["Don't make fun of me", "Para de me zoar", "Ya basta, causa", "No quiero que sigas", "Can you stop, please?", "Por favor, pode parar?"]) {
    res = await worker.default.fetch(post(validBody({ persona: "sincero", messages: [{ role: "user", text }] })), makeEnv());
    assert.equal((await res.json()).roast_es, null, text);
  }
  res = await worker.default.fetch(post(validBody({ persona: "sincero", messages: [{ role: "user", text: "Where is the bus stop?" }] })), makeEnv());
  assert.equal((await res.json()).roast_es, "Asu mare, esa -s sobra, causa.", "«bus stop» es neutral");
});

wtest("el tope de 32 KiB se mide en bytes y corta la lectura antes de consumir cuota", async () => {
  const env = makeEnv();
  // ~34 000 bytes UTF-8 pero ~17 000 unidades UTF-16: antes pasaba el control por raw.length.
  const raw = JSON.stringify({ ...validBody(), pad: "ñ".repeat(17_000) });
  assert.ok(raw.length < 32_768 && new TextEncoder().encode(raw).byteLength > 32_768);
  let res = await worker.default.fetch(post(null, { raw }), env);
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { code: "too_long" });

  // Sin Content-Length (streaming): se deja de leer al superar el tope.
  let pulled = 0;
  const chunk = new TextEncoder().encode("x".repeat(8192));
  const stream = new ReadableStream({
    pull(controller) {
      pulled += 1;
      if (pulled > 100) controller.close();
      else controller.enqueue(chunk);
    },
  });
  const request = new Request("https://lorito-ai.test/chat", {
    method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: stream, duplex: "half",
  });
  assert.equal(request.headers.get("Content-Length"), null);
  res = await worker.default.fetch(request, env);
  assert.equal(res.status, 400);
  assert.ok(pulled <= 6, `leyó ${pulled} fragmentos de 8 KiB`);

  // Content-Length declarado por encima del tope: rechazo sin leer.
  assert.equal(await worker.readBodyLimited(new Request("https://x.test", { method: "POST", body: "{}", headers: { "Content-Length": "999999" } }), 32_768), null);
  // UTF-8 inválido.
  assert.equal(await worker.readBodyLimited(new Request("https://x.test", { method: "POST", body: new Uint8Array([0x7b, 0xff, 0x7d]) }), 32_768), null);
  assert.equal(env.QUOTA.instances.size, 0, "ningún rechazo consumió cuota");
  assert.equal(upstream.length, 0);

  // Justo en el límite en bytes sigue siendo válido.
  const fits = JSON.stringify({ ...validBody(), pad: "" });
  const padded = JSON.stringify({ ...validBody(), pad: "ñ".repeat(Math.floor((32_768 - new TextEncoder().encode(fits).byteLength) / 2)) });
  assert.ok(new TextEncoder().encode(padded).byteLength <= 32_768);
  assert.equal((await worker.default.fetch(post(null, { raw: padded }), env)).status, 200);
});

wtest("rutas y métodos desconocidos", async () => {
  const env = makeEnv();
  assert.equal((await worker.default.fetch(new Request("https://x.test/nope"), env)).status, 404);
  assert.equal((await worker.default.fetch(new Request("https://x.test/chat", { headers: { Origin: ORIGIN } }), env)).status, 405);
});
