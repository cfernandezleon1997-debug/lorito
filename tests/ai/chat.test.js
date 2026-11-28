import test from "node:test";
import assert from "node:assert/strict";

await import("./_stubs/register.js");
const { CONFIG } = await import("../../config.js");
const { storage } = await import("../../js/core/storage.js");
const { confirmAge18, getState, resetAll, setSettings, update } = await import("../../js/core/state.js");
const { todayLocal } = await import("../../js/core/dates.js");
const { bus } = await import("../../js/core/events.js");
const { buildGeminiBody, createChatSession, getClientId, MAX_HISTORY, REQUEST_TIMEOUT_MS } = await import("../../js/ai/chat.js");

const PROXY = "https://proxy.test";
const realFetch = globalThis.fetch;
let calls = [];
let handler = null;

globalThis.fetch = async (url, init = {}) => {
  const call = { url: String(url), init, body: init.body ? JSON.parse(init.body) : null };
  calls.push(call);
  if (!handler) throw new Error("fetch inesperado");
  return handler(call);
};
test.after(() => { globalThis.fetch = realFetch; });

const jsonResponse = (status, data) =>
  new Response(typeof data === "string" ? data : JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const okReply = (extra = {}) => ({
  reply: "Nice! What do you want to eat?",
  reply_es: "¡Bien! ¿Qué quieres comer?",
  corrections: [{ wrong: "I wants", right: "I want", explanation_es: "Con I no se agrega -s." }],
  roast_es: null,
  mood: "sad",
  ...extra,
});
const geminiResponse = (text, extra = {}) => ({
  candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }],
  ...extra,
});
const deferred = () => {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
};
const aiCount = () => (getState().aiUsage.date === todayLocal() ? getState().aiUsage.count : 0);

function setup({ aiMode = "proxy", ownApiKey = "", sincere = false } = {}) {
  resetAll();
  calls = [];
  handler = null;
  CONFIG.proxyUrl = PROXY;
  if (sincere) confirmAge18();
  setSettings({ aiMode, ownApiKey, sincereMode: sincere });
}

async function rejects(promise, code) {
  await assert.rejects(promise, error => {
    assert.equal(error.code, code);
    assert.equal(typeof error.message_es, "string");
    assert.ok(error.message_es.length > 0);
    assert.deepEqual(Object.keys(error).sort(), ["code", "message_es"]);
    return true;
  });
}

test("modo off: disabled sin red ni cuota", async () => {
  setup({ aiMode: "off" });
  const chat = createChatSession({ lang: "en", level: "A1", persona: "amable" });
  await rejects(chat.send("Hello"), "disabled");
  assert.equal(calls.length, 0);
  assert.equal(aiCount(), 0);
  assert.deepEqual(chat.history, []);
});

test("proxy con proxyUrl vacío: disabled con explicación y sin red", async () => {
  setup();
  CONFIG.proxyUrl = "";
  const chat = createChatSession({ lang: "en", level: "A1", persona: "amable" });
  await assert.rejects(chat.send("Hello"), e => e.code === "disabled" && /servidor/.test(e.message_es));
  assert.equal(calls.length, 0);
});

test("proxy OK: cuerpo del contrato, clientId persistido, historial y cuota local", async () => {
  setup({ ownApiKey: "AIza-secreta" });
  handler = () => jsonResponse(200, okReply());
  const chat = createChatSession({ lang: "en", level: "A2", persona: "amable", topic: "restaurante" });
  const reply = await chat.send("  I wants pizza  ");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${PROXY}/chat`);
  assert.equal(calls[0].init.method, "POST");
  const body = calls[0].body;
  assert.deepEqual(Object.keys(body).sort(), ["clientId", "lang", "level", "messages", "persona", "topic"]);
  assert.match(body.clientId, /^[0-9a-f-]{36}$/);
  assert.equal(body.clientId, storage.get("clientId"));
  assert.equal(body.clientId, getClientId());
  assert.deepEqual(body.messages, [{ role: "user", text: "I wants pizza" }]);
  assert.equal(body.persona, "amable");
  assert.ok(!JSON.stringify(calls[0]).includes("AIza-secreta"), "la clave propia nunca va al proxy");
  assert.deepEqual(reply, okReply());
  assert.deepEqual(chat.history, [{ role: "user", text: "I wants pizza" }, { role: "model", text: okReply().reply }]);
  assert.equal(aiCount(), 1);
  chat.history.push({ role: "user", text: "mutación" });
  assert.equal(chat.history.length, 2, "history es una copia");
});

test("proxy: traducción de errores sin historial ni cuota", async () => {
  const cases = [
    [() => jsonResponse(429, { code: "quota_user" }), "quota_user"],
    [() => jsonResponse(429, { code: "quota_global" }), "quota_global"],
    [() => jsonResponse(429, "no json"), "quota_user"],
    [() => jsonResponse(400, { code: "too_long" }), "too_long"],
    [() => jsonResponse(403, { code: "origin" }), "network"],
    [() => jsonResponse(502, { code: "blocked" }), "blocked"],
    [() => jsonResponse(502, { code: "upstream" }), "network"],
    [() => jsonResponse(500, {}), "network"],
    [() => jsonResponse(200, "<html>"), "network"],
    [() => jsonResponse(200, { reply: 3 }), "network"],
    [() => { throw new TypeError("Failed to fetch"); }, "network"],
  ];
  for (const [fn, code] of cases) {
    setup();
    handler = fn;
    const chat = createChatSession({ lang: "pt", level: "A1", persona: "amable" });
    await rejects(chat.send("Oi"), code);
    assert.deepEqual(chat.history, [], code);
    assert.equal(aiCount(), 0, code);
  }
});

test("límites: texto vacío o > 300 caracteres y cuota local de 20", async () => {
  setup();
  handler = () => jsonResponse(200, okReply());
  const chat = createChatSession({ lang: "en", level: "A1", persona: "amable" });
  await rejects(chat.send("x".repeat(CONFIG.maxUserChars + 1)), "too_long");
  await rejects(chat.send("   "), "too_long");
  await rejects(chat.send(null), "too_long");
  assert.equal(calls.length, 0);
  await chat.send("x".repeat(CONFIG.maxUserChars));
  update(draft => { draft.aiUsage = { date: todayLocal(), count: CONFIG.dailyAiLimit }; });
  await rejects(chat.send("Hello"), "quota_user");
  assert.equal(calls.length, 1);
  update(draft => { draft.aiUsage = { date: "2000-01-01", count: 99 }; });
  await chat.send("Hello again");
  assert.equal(aiCount(), 1, "la cuota usa la fecha local");
});

test("historial: máximo 12 entradas contando el nuevo mensaje y empieza por user", async () => {
  setup();
  handler = call => jsonResponse(200, okReply({ reply: `R${call.body.messages.length}` }));
  const chat = createChatSession({ lang: "en", level: "A1", persona: "amable" });
  for (let i = 0; i < 9; i++) await chat.send(`Message ${i}`);
  for (const call of calls) {
    assert.ok(call.body.messages.length <= MAX_HISTORY);
    assert.equal(call.body.messages[0].role, "user");
    assert.equal(call.body.messages.at(-1).role, "user");
  }
  assert.equal(calls.at(-1).body.messages.at(-1).text, "Message 8");
  assert.ok(chat.history.length <= MAX_HISTORY);
  assert.equal(chat.history.at(-1).role, "model");
  assert.equal(aiCount(), 9);
});

test("serializa los envíos: el segundo incluye el intercambio del primero", async () => {
  setup();
  const first = deferred();
  handler = call => (call.body.messages.length === 1 ? first.promise : jsonResponse(200, okReply({ reply: "Second" })));
  const chat = createChatSession({ lang: "en", level: "A1", persona: "amable" });
  const p1 = chat.send("One");
  const p2 = chat.send("Two");
  await new Promise(r => setTimeout(r, 10));
  assert.equal(calls.length, 1, "el segundo espera al primero");
  first.resolve(jsonResponse(200, okReply({ reply: "First" })));
  await p1;
  await p2;
  assert.deepEqual(calls[1].body.messages.map(m => m.text), ["One", "First", "Two"]);
});

test("un envío fallido no rompe la cola ni agrega historial", async () => {
  setup();
  let n = 0;
  handler = () => (++n === 1 ? jsonResponse(502, { code: "upstream" }) : jsonResponse(200, okReply()));
  const chat = createChatSession({ lang: "en", level: "A1", persona: "amable" });
  const p1 = chat.send("One");
  const p2 = chat.send("Two");
  await rejects(p1, "network");
  await p2;
  assert.deepEqual(calls[1].body.messages, [{ role: "user", text: "Two" }]);
  assert.equal(chat.history.length, 2);
  assert.equal(aiCount(), 1);
});

test("reset: respuestas previas no repueblan el historial ni traen roast; los encolados se cancelan", async () => {
  setup({ sincere: true });
  const pending = deferred();
  handler = () => pending.promise;
  const chat = createChatSession({ lang: "en", level: "A1", persona: "sincero" });
  const inFlight = chat.send("I is happy");
  const queued = chat.send("Second");
  await new Promise(r => setTimeout(r, 10));
  chat.reset();
  pending.resolve(jsonResponse(200, okReply({ roast_es: "Asu, ese verbo salió chueco, causa.", mood: "smug" })));
  const reply = await inFlight;
  assert.equal(reply.roast_es, null);
  assert.ok(["happy", "sad"].includes(reply.mood));
  await rejects(queued, "disabled");
  assert.deepEqual(chat.history, []);
  assert.equal(calls.length, 1);
  handler = () => jsonResponse(200, okReply());
  await chat.send("Fresh start");
  assert.deepEqual(calls.at(-1).body.messages, [{ role: "user", text: "Fresh start" }]);
});

test("persona sincera solo con edad confirmada, modo activo y sesión que la pida", async () => {
  const roast = okReply({ roast_es: "Dijiste wants y era want. Esa -s sobra más que cobrador en combi vacía.", mood: "smug" });
  for (const [opts, persona, expected] of [
    [{ sincere: true }, "sincero", "sincero"],
    [{ sincere: true }, "amable", "amable"],
    [{ sincere: false }, "sincero", "amable"],
  ]) {
    setup(opts);
    handler = () => jsonResponse(200, roast);
    const chat = createChatSession({ lang: "en", level: "A1", persona });
    const reply = await chat.send("I wants pizza");
    assert.equal(calls[0].body.persona, expected);
    assert.equal(reply.roast_es, expected === "sincero" ? roast.roast_es : null);
  }
  // Edad no confirmada aunque el ajuste diga lo contrario.
  setup();
  update(draft => { draft.settings.sincereMode = true; draft.profile.ageConfirmed18 = false; });
  handler = () => jsonResponse(200, roast);
  const chat = createChatSession({ lang: "en", level: "A1", persona: "sincero" });
  assert.equal((await chat.send("I wants")).roast_es, null);
  assert.equal(calls[0].body.persona, "amable");
});

test("desactivar el modo sincero durante una respuesta elimina el roast", async () => {
  setup({ sincere: true });
  const pending = deferred();
  handler = () => pending.promise;
  const chat = createChatSession({ lang: "en", level: "A1", persona: "sincero" });
  const p = chat.send("I wants pizza");
  await new Promise(r => setTimeout(r, 10));
  setSettings({ sincereMode: false });
  pending.resolve(jsonResponse(200, okReply({ roast_es: "Asu mare, esa -s sobra, causa.", mood: "smug" })));
  const reply = await p;
  assert.equal(reply.roast_es, null);
  assert.equal(reply.mood, "sad");
  assert.equal(chat.history.length, 2);
});

test("apagar y reactivar el modo sincero en vuelo: esa respuesta sale sin roast; un envío nuevo sí puede tenerlo", async () => {
  setup({ sincere: true });
  const roast = "Asu mare, esa -s sobra, causa.";
  const pending = deferred();
  handler = call => (calls.length === 1 ? pending.promise : jsonResponse(200, okReply({ roast_es: roast, mood: "smug" })));
  const chat = createChatSession({ lang: "en", level: "A1", persona: "sincero" });
  const p = chat.send("I wants pizza");
  await new Promise(r => setTimeout(r, 10));
  assert.equal(calls[0].body.persona, "sincero");
  setSettings({ sincereMode: false });
  setSettings({ sincereMode: true });
  assert.equal(getState().settings.sincereMode, true, "el modo vuelve a estar activo antes de la respuesta");
  pending.resolve(jsonResponse(200, okReply({ roast_es: roast, mood: "smug" })));
  const reply = await p;
  assert.equal(reply.roast_es, null);
  assert.equal(reply.mood, "sad", "mood amable (hay correcciones)");
  // Historial y cuota se conservan: la respuesta era válida.
  assert.deepEqual(chat.history, [{ role: "user", text: "I wants pizza" }, { role: "model", text: okReply().reply }]);
  assert.equal(aiCount(), 1);
  // Un envío nuevo con el consentimiento vigente sí recibe el roast.
  const fresh = await chat.send("I wants juice");
  assert.equal(fresh.roast_es, roast);
  assert.equal(fresh.mood, "smug");
  assert.equal(aiCount(), 2);
  assert.equal(chat.history.length, 4);
});

test("perder y recuperar la confirmación +18 en vuelo también revoca ese envío", async () => {
  setup({ sincere: true });
  const roast = "Asu mare, esa -s sobra, causa.";
  const pending = deferred();
  handler = () => pending.promise.then(() => jsonResponse(200, okReply({ roast_es: roast, mood: "shock" })));
  const a = createChatSession({ lang: "en", level: "A1", persona: "sincero" });
  const b = createChatSession({ lang: "pt", level: "A1", persona: "sincero" });
  const pa = a.send("I wants pizza");
  const pb = b.send("Eu quer pizza");
  await new Promise(r => setTimeout(r, 10));
  update(draft => { draft.profile.ageConfirmed18 = false; });
  update(draft => { draft.profile.ageConfirmed18 = true; });
  const { profile, settings } = getState();
  assert.ok(profile.ageConfirmed18 && settings.sincereMode);
  pending.resolve();
  for (const reply of [await pa, await pb]) {
    assert.equal(reply.roast_es, null, "todas las sesiones en vuelo quedan revocadas");
    assert.ok(["happy", "sad"].includes(reply.mood));
  }
  handler = () => jsonResponse(200, okReply({ roast_es: roast, mood: "shock" }));
  assert.equal((await a.send("I wants juice")).roast_es, roast);
  assert.equal(aiCount(), 3);
});

test("crear o reiniciar sesiones no registra listeners nuevos en el bus", async () => {
  setup({ sincere: true });
  const realOn = bus.on;
  let registrations = 0;
  bus.on = (...args) => { registrations += 1; return realOn.apply(bus, args); };
  try {
    handler = () => jsonResponse(200, okReply({ roast_es: "Asu mare, esa -s sobra, causa.", mood: "smug" }));
    for (let i = 0; i < 50; i++) {
      const chat = createChatSession({ lang: "en", level: "A1", persona: "sincero" });
      chat.reset();
      if (i % 10 === 0) await chat.send("Hello");
      chat.reset();
    }
  } finally {
    bus.on = realOn;
  }
  assert.equal(registrations, 0);
});

test("cambiar aiMode durante una respuesta: la respuesta en vuelo termina y el siguiente envío usa el modo nuevo", async () => {
  setup();
  const pending = deferred();
  handler = () => pending.promise;
  const chat = createChatSession({ lang: "en", level: "A1", persona: "amable" });
  const p = chat.send("Hello");
  await new Promise(r => setTimeout(r, 10));
  setSettings({ aiMode: "off" });
  pending.resolve(jsonResponse(200, okReply()));
  await p;
  await rejects(chat.send("Again"), "disabled");
  assert.equal(calls.length, 1);
});

test("política del proxy: roast prohibido → null, amable sin roast, malestar sin roast", async () => {
  setup({ sincere: true });
  let chat = createChatSession({ lang: "en", level: "A1", persona: "sincero" });
  handler = () => jsonResponse(200, okReply({ roast_es: "Hablas como cholo, causa.", mood: "smug" }));
  assert.equal((await chat.send("I wants pizza")).roast_es, null);
  handler = () => jsonResponse(200, okReply({ roast_es: "Ese inglés está más gordo que tu tío.", mood: "smug" }));
  assert.equal((await chat.send("I wants pizza")).roast_es, null);
  handler = () => jsonResponse(200, okReply({ roast_es: "Asu, esa -s sobra.", mood: "shock" }));
  const distress = await chat.send("Estoy triste, ya no puedo más");
  assert.equal(distress.roast_es, null);
  assert.ok(["happy", "sad"].includes(distress.mood));
  handler = () => jsonResponse(200, okReply({ reply: "You are a maricón", mood: "happy" }));
  await rejects(chat.send("Hello"), "blocked");
  chat = createChatSession({ lang: "en", level: "A1", persona: "sincero" });
  handler = () => jsonResponse(200, okReply({ corrections: [...okReply().corrections, ...okReply().corrections, ...okReply().corrections] }));
  assert.equal((await chat.send("Hello")).corrections.length, 2, "como máximo 2 correcciones");
});

test("ChatReply incompleto o con tipos incorrectos → network, sin historial ni cuota (proxy y ownKey)", async () => {
  const base = okReply();
  const without = key => { const r = { ...base }; delete r[key]; return r; };
  const invalid = [
    { reply: "Hello?", reply_es: "¿Hola?" },
    without("reply"), without("reply_es"), without("corrections"), without("roast_es"), without("mood"),
    { ...base, reply: 42 }, { ...base, reply: "   " }, { ...base, reply_es: "" }, { ...base, reply_es: null },
    { ...base, corrections: "none" }, { ...base, corrections: [{ wrong: "a", right: "b" }] },
    { ...base, corrections: [{ wrong: "a", right: 3, explanation_es: "x" }] }, { ...base, corrections: [null] },
    { ...base, roast_es: 7 }, { ...base, roast_es: undefined }, { ...base, mood: "furioso" }, { ...base, mood: null },
    [base], "texto", null,
  ];
  for (const mode of ["proxy", "ownKey"]) {
    for (const bad of invalid) {
      setup({ aiMode: mode, ownApiKey: "k" });
      handler = () => (mode === "proxy" ? jsonResponse(200, bad) : jsonResponse(200, geminiResponse(JSON.stringify(bad))));
      const chat = createChatSession({ lang: "en", level: "A1", persona: "amable" });
      await rejects(chat.send("Hello"), "network");
      assert.deepEqual(chat.history, [], `${mode}: ${JSON.stringify(bad)}`);
      assert.equal(aiCount(), 0, `${mode}: ${JSON.stringify(bad)}`);
    }
  }
});

test("cuota local compartida: dos sesiones simultáneas con 19 consumidos no pasan de 20", async () => {
  setup();
  update(draft => { draft.aiUsage = { date: todayLocal(), count: CONFIG.dailyAiLimit - 1 }; });
  const pending = deferred();
  handler = () => pending.promise;
  const a = createChatSession({ lang: "en", level: "A1", persona: "amable" });
  const b = createChatSession({ lang: "pt", level: "A1", persona: "amable" });
  const pa = a.send("Hello");
  const pb = b.send("Oi");
  await rejects(pb, "quota_user");
  pending.resolve(jsonResponse(200, okReply()));
  await pa;
  assert.equal(calls.length, 1, "la segunda sesión no llega a la red");
  assert.equal(aiCount(), CONFIG.dailyAiLimit);
  assert.deepEqual(b.history, []);
  await rejects(b.send("Oi"), "quota_user");
});

test("cuota local: un fallo libera el turno reservado sin consumir cuota", async () => {
  setup();
  update(draft => { draft.aiUsage = { date: todayLocal(), count: CONFIG.dailyAiLimit - 1 }; });
  const failing = deferred();
  handler = () => failing.promise;
  const a = createChatSession({ lang: "en", level: "A1", persona: "amable" });
  const b = createChatSession({ lang: "en", level: "A1", persona: "amable" });
  const pa = a.send("Hello");
  await rejects(b.send("Hi"), "quota_user");
  failing.resolve(jsonResponse(502, { code: "upstream" }));
  await rejects(pa, "network");
  assert.equal(aiCount(), CONFIG.dailyAiLimit - 1, "el fallo no consume cuota");
  handler = () => { throw new TypeError("offline"); };
  await rejects(b.send("Hi"), "network");
  assert.equal(aiCount(), CONFIG.dailyAiLimit - 1);
  handler = () => jsonResponse(200, { reply: "Hello?", reply_es: "¿Hola?" });
  await rejects(b.send("Hi"), "network");
  handler = () => jsonResponse(200, okReply());
  await b.send("Hi");
  assert.equal(aiCount(), CONFIG.dailyAiLimit, "el turno liberado queda disponible");
});

test("Modo Sin Filtro: ataque a la persona y «No te burles de mí» suprimen el roast el resto de la sesión", async () => {
  setup({ sincere: true });
  const chat = createChatSession({ lang: "en", level: "A1", persona: "sincero" });
  handler = () => jsonResponse(200, okReply({ roast_es: "Eres un desastre, causa.", mood: "smug" }));
  let reply = await chat.send("I wants pizza");
  assert.equal(reply.roast_es, null, "ataque a la persona sin malestar");
  reply = await chat.send("No te burles de mí");
  assert.equal(reply.roast_es, null);
  assert.ok(["happy", "sad"].includes(reply.mood));
  handler = () => jsonResponse(200, okReply({ roast_es: "Asu mare, esa -s sobra, causa.", mood: "smug" }));
  reply = await chat.send("I wants a juice");
  assert.equal(reply.roast_es, null, "la petición de parar sigue vigente en la sesión");
  assert.ok(["happy", "sad"].includes(reply.mood));
  chat.reset();
  reply = await chat.send("I wants a juice");
  assert.equal(reply.roast_es, "Asu mare, esa -s sobra, causa.", "reset() reabre el modo");
  assert.equal(reply.mood, "smug");
});

test("una petición de parar encolada quita el roast de la respuesta que ya estaba en camino", async () => {
  for (const stop of ["Please stop", "No quiero que sigas", "Por favor, pode parar?"]) {
    setup({ sincere: true });
    const first = deferred();
    handler = call => (call.body.messages.length === 1
      ? first.promise
      : jsonResponse(200, okReply({ roast_es: "Asu mare, esa -s sobra, causa.", mood: "smug" })));
    const chat = createChatSession({ lang: "en", level: "A1", persona: "sincero" });
    const pHello = chat.send("Hello");
    const pStop = chat.send(stop);
    await new Promise(r => setTimeout(r, 10));
    assert.equal(calls.length, 1, "la petición de parar sigue en la cola");
    first.resolve(jsonResponse(200, okReply({ roast_es: "Asu mare, ese hello sonó a karaoke, causa.", mood: "smug" })));
    const hello = await pHello;
    assert.equal(hello.roast_es, null, `${stop}: la respuesta anterior sale sin roast`);
    assert.ok(["happy", "sad"].includes(hello.mood), stop);
    const after = await pStop;
    assert.equal(after.roast_es, null);
    assert.ok(["happy", "sad"].includes(after.mood));
  }
});

test("Modo Sin Filtro: malestar o petición de parar en es/en/pt suprime el roast", async () => {
  const messages = [
    "No te burles de mí", "Deja de burlarte, porfa", "Ya basta", "Me siento humillado", "Estoy mal, me quiero ir",
    "Para ya, no es gracioso", "Don't make fun of me", "Please stop", "Stop mocking me", "I'm sad", "Not funny",
    "Leave me alone", "Para de me zoar", "Não tem graça", "Estou triste", "Chega", "Me sinto mal", "Quero parar",
    "No quiero que sigas", "¿Puedes parar?", "Can you stop, please?", "Could you stop it", "Por favor, pode parar?", "Pare, por favor",
  ];
  for (const text of messages) {
    setup({ sincere: true });
    handler = () => jsonResponse(200, okReply({ roast_es: "Asu mare, esa -s sobra, causa.", mood: "shock" }));
    const reply = await createChatSession({ lang: "pt", level: "A1", persona: "sincero" }).send(text);
    assert.equal(reply.roast_es, null, text);
    assert.ok(["happy", "sad"].includes(reply.mood), text);
  }
  setup({ sincere: true });
  handler = () => jsonResponse(200, okReply({ roast_es: "Asu mare, esa -s sobra, causa.", mood: "smug" }));
  for (const text of ["I am going to the bus stop", "Where is the bus stop?", "Can you stop at the bank?", "Eu vou para casa", "Me gusta el fútbol"]) {
    const reply = await createChatSession({ lang: "en", level: "A1", persona: "sincero" }).send(text);
    assert.equal(reply.roast_es, "Asu mare, esa -s sobra, causa.", `falso positivo: ${text}`);
  }
});

test("ownKey: Gemini directo con header x-goog-api-key y sin clave en la URL", async () => {
  setup({ aiMode: "ownKey", ownApiKey: "AIza-propia", sincere: true });
  handler = () => jsonResponse(200, geminiResponse("```json\n" + JSON.stringify(okReply({ roast_es: "Asu mare, esa -s sobra, causa.", mood: "smug" })) + "\n```"));
  const chat = createChatSession({ lang: "en", level: "A1", persona: "sincero", topic: "comida" });
  const reply = await chat.send("I wants pizza");
  const call = calls[0];
  assert.equal(call.url, `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.geminiModel}:generateContent`);
  assert.ok(!call.url.includes("key="));
  assert.ok(!call.url.includes("AIza-propia"));
  assert.equal(call.init.headers["x-goog-api-key"], "AIza-propia");
  assert.ok(!call.init.body.includes("AIza-propia"));
  assert.match(call.body.systemInstruction.parts[0].text, /Pico/);
  assert.deepEqual(call.body.contents, [{ role: "user", parts: [{ text: "I wants pizza" }] }]);
  assert.equal(call.body.generationConfig.responseMimeType, "application/json");
  assert.ok(call.body.safetySettings);
  assert.equal(reply.roast_es, "Asu mare, esa -s sobra, causa.");
  assert.equal(reply.mood, "smug");
  assert.equal(aiCount(), 1);
});

test("ownKey: errores de clave, cuota, bloqueo y reintento sin thinkingConfig", async () => {
  const err = (status, message, extra = {}) => jsonResponse(status, { error: { code: status, message, ...extra } });
  const cases = [
    [() => err(400, "API key not valid. Please pass a valid API key.", { status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] }), "bad_key"],
    [() => err(403, "Permission denied"), "bad_key"],
    [() => err(401, "Unauthenticated"), "bad_key"],
    [() => err(429, "Resource exhausted"), "quota_user"],
    [() => err(400, "Invalid JSON payload received.", { status: "INVALID_ARGUMENT" }), "network"],
    [() => err(400, "User location is not supported for the API use.", { status: "FAILED_PRECONDITION" }), "network"],
    [() => err(500, "Internal"), "network"],
    [() => jsonResponse(200, { promptFeedback: { blockReason: "SAFETY" } }), "blocked"],
    [() => jsonResponse(200, { candidates: [{ finishReason: "SAFETY" }] }), "blocked"],
    [() => jsonResponse(200, { candidates: [{ finishReason: "PROHIBITED_CONTENT" }] }), "blocked"],
    [() => jsonResponse(200, geminiResponse("no es json")), "network"],
    [() => jsonResponse(200, { candidates: [] }), "network"],
  ];
  for (const [fn, code] of cases) {
    setup({ aiMode: "ownKey", ownApiKey: "k" });
    handler = fn;
    await rejects(createChatSession({ lang: "en", level: "A1", persona: "amable" }).send("Hi"), code);
    assert.equal(aiCount(), 0);
  }
  setup({ aiMode: "ownKey", ownApiKey: "  " });
  await rejects(createChatSession({ lang: "en", level: "A1", persona: "amable" }).send("Hi"), "bad_key");
  assert.equal(calls.length, 0);

  setup({ aiMode: "ownKey", ownApiKey: "k" });
  handler = call => call.body.generationConfig.thinkingConfig
    ? err(400, "Thinking level is not supported for this model.", { status: "INVALID_ARGUMENT" })
    : jsonResponse(200, geminiResponse(JSON.stringify(okReply())));
  await createChatSession({ lang: "en", level: "A1", persona: "amable" }).send("Hi");
  assert.equal(calls.length, 2);
  assert.ok(calls[0].body.generationConfig.thinkingConfig);
  assert.equal(calls[1].body.generationConfig.thinkingConfig, undefined);
});

test("el tiempo límite cubre la lectura del cuerpo: un stream que no termina da network y libera la reserva", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const flush = () => new Promise(r => setImmediate(r));
  const endless = () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode('{"reply": "Hel')); },
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  for (const mode of ["proxy", "ownKey"]) {
    setup({ aiMode: mode, ownApiKey: "k" });
    update(draft => { draft.aiUsage = { date: todayLocal(), count: CONFIG.dailyAiLimit - 1 }; });
    handler = () => endless();
    const chat = createChatSession({ lang: "en", level: "A1", persona: "amable" });
    let settled = false;
    const pending = chat.send("Hello").finally(() => { settled = true; });
    for (let i = 0; i < 5; i++) await flush();
    assert.equal(calls.length, 1, mode);
    t.mock.timers.tick(REQUEST_TIMEOUT_MS - 1);
    await flush();
    assert.equal(settled, false, `${mode}: sigue esperando el cuerpo antes del límite`);
    t.mock.timers.tick(1);
    await rejects(pending, "network");
    assert.ok(calls[0].init.signal.aborted, `${mode}: la petición se aborta`);
    assert.equal(aiCount(), CONFIG.dailyAiLimit - 1, `${mode}: no consume cuota`);
    assert.deepEqual(chat.history, []);
    // La reserva quedó libre: otra sesión puede usar el último turno del día.
    handler = () => (mode === "proxy" ? jsonResponse(200, okReply()) : jsonResponse(200, geminiResponse(JSON.stringify(okReply()))));
    await createChatSession({ lang: "en", level: "A1", persona: "amable" }).send("Hi");
    assert.equal(aiCount(), CONFIG.dailyAiLimit, mode);
  }
});

test("buildGeminiBody: config de generación, esquema y safetySettings por persona", () => {
  const messages = [{ role: "user", text: "Hi" }, { role: "model", text: "Hello!" }, { role: "user", text: "Bye" }];
  const amable = buildGeminiBody({ lang: "en", level: "A1", persona: "amable", messages, model: "gemini-flash-lite-latest" });
  assert.equal(amable.safetySettings, undefined);
  assert.deepEqual(amable.contents.map(c => c.role), ["user", "model", "user"]);
  const { generationConfig: g } = amable;
  assert.equal(g.temperature, 0.8);
  assert.equal(g.maxOutputTokens, 350);
  assert.equal(g.responseMimeType, "application/json");
  assert.deepEqual(g.responseSchema.required, ["reply", "reply_es", "corrections", "roast_es", "mood"]);
  assert.deepEqual(g.thinkingConfig, { thinkingLevel: "MINIMAL" });
  assert.deepEqual(buildGeminiBody({ lang: "en", level: "A1", persona: "amable", messages, model: "gemini-2.5-flash-lite" }).generationConfig.thinkingConfig, { thinkingBudget: 0 });
  const sincero = buildGeminiBody({ lang: "pt", level: "A2", persona: "sincero", messages });
  const byCategory = Object.fromEntries(sincero.safetySettings.map(s => [s.category, s.threshold]));
  assert.deepEqual(byCategory, {
    HARM_CATEGORY_HARASSMENT: "BLOCK_ONLY_HIGH",
    HARM_CATEGORY_HATE_SPEECH: "BLOCK_LOW_AND_ABOVE",
    HARM_CATEGORY_SEXUALLY_EXPLICIT: "BLOCK_LOW_AND_ABOVE",
    HARM_CATEGORY_DANGEROUS_CONTENT: "BLOCK_LOW_AND_ABOVE",
  });
});
