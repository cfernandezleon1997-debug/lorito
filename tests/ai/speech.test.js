import test from "node:test";
import assert from "node:assert/strict";

await import("./_stubs/register.js");
const { FakeUtterance, createFakeSynth, createFakeRecognitionClass } = await import("./_stubs/web-speech.js");
const tts = await import("../../js/speech/tts.js");
const stt = await import("../../js/speech/stt.js");
const { resetAll, setSettings } = await import("../../js/core/state.js");

const voice = (name, lang, localService = true, voiceURI = name) => ({ name, lang, localService, voiceURI, default: false });
const flush = () => new Promise(r => setImmediate(r));

function installSynth(voices) {
  const synth = createFakeSynth(voices);
  globalThis.speechSynthesis = synth;
  globalThis.SpeechSynthesisUtterance = FakeUtterance;
  return synth;
}
function uninstall() {
  delete globalThis.speechSynthesis;
  delete globalThis.SpeechSynthesisUtterance;
  delete globalThis.SpeechRecognition;
  delete globalThis.webkitSpeechRecognition;
}
test.afterEach(() => { tts.stop(); stt.abort(); uninstall(); });

// ---------- TTS ----------

test("sin API: no soportado y speak resuelve sin colgarse", async () => {
  uninstall();
  assert.equal(tts.isTTSSupported(), false);
  assert.deepEqual(tts.listVoices("en"), []);
  await tts.initTTS();
  await tts.speak("Hello", { lang: "en" });
});

test("listVoices filtra por idioma y ordena región preferida, locales y calidad", () => {
  installSynth([
    voice("Joana", "pt-PT"), voice("Google português do Brasil", "pt-BR", false),
    voice("Luciana", "pt-BR"), voice("Luciana (Mejorada)", "pt_BR"), voice("Samantha", "en-US"),
    voice("Paulina", "es-MX"), voice("Mónica", "es-ES"), voice("Español latino", "es-419"),
  ]);
  assert.deepEqual(tts.listVoices("pt").map(v => v.name), ["Luciana (Mejorada)", "Luciana", "Google português do Brasil", "Joana"]);
  assert.deepEqual(tts.listVoices("es").map(v => v.name), ["Español latino", "Paulina", "Mónica"]);
  assert.deepEqual(tts.listVoices("en").map(v => v.name), ["Samantha"]);
});

test("initTTS espera voiceschanged o 1,5 s como máximo", async t => {
  const synth = installSynth([]);
  let done = false;
  const p = tts.initTTS().then(() => { done = true; });
  await flush();
  assert.equal(done, false);
  synth.voices = [voice("Samantha", "en-US")];
  synth.fire("voiceschanged");
  await p;
  assert.equal(done, true);

  t.mock.timers.enable({ apis: ["setTimeout"] });
  installSynth([]);
  let late = false;
  const p2 = tts.initTTS().then(() => { late = true; });
  t.mock.timers.tick(1499);
  await flush();
  assert.equal(late, false);
  t.mock.timers.tick(1);
  await p2;
  assert.equal(late, true);
});

test("speak usa settings (voz y velocidad), parte textos largos y resuelve al terminar", async () => {
  resetAll();
  const synth = installSynth([voice("Samantha", "en-US"), voice("Daniel", "en-GB", true, "uri-daniel")]);
  setSettings({ ttsRate: 1.2, voiceURI: { en: "uri-daniel" } });
  const long = "This is the first sentence. ".repeat(4) + "word ".repeat(60) + "End!";
  let resolved = false;
  const p = tts.speak(long, { lang: "en" }).then(() => { resolved = true; });
  const chunks = tts.splitText(long);
  assert.ok(chunks.length > 4);
  assert.ok(chunks.every(c => c.length <= tts.MAX_CHUNK_CHARS));
  for (let i = 0; i < chunks.length; i++) {
    await flush();
    assert.equal(synth.spoken.length, i + 1, "fragmentos secuenciales");
    const u = synth.spoken[i];
    assert.equal(u.text, chunks[i]);
    assert.equal(u.rate, 1.2);
    assert.equal(u.voice.voiceURI, "uri-daniel");
    assert.equal(u.lang, "en-GB");
    assert.equal(resolved, false);
    synth.finishCurrent();
  }
  await p;
  assert.equal(resolved, true);

  // Opciones explícitas mandan sobre settings; es usa es-419 sin voz.
  installSynth([]).voices = [];
  const p2 = tts.speak("Hola", { lang: "es", rate: 0.7 });
  const s2 = globalThis.speechSynthesis;
  assert.equal(s2.spoken[0].lang, "es-419");
  assert.equal(s2.spoken[0].rate, 0.7);
  s2.finishCurrent();
  await p2;
});

test("speak resuelve ante error y por tiempo límite de seguridad", async t => {
  const synth = installSynth([voice("Samantha", "en-US")]);
  const p = tts.speak("Hello there. How are you?", { lang: "en" });
  synth.spoken[0].onerror({ error: "synthesis-failed" });
  await p;
  assert.equal(synth.spoken.length, 1, "no sigue con los demás fragmentos");

  t.mock.timers.enable({ apis: ["setTimeout"] });
  const synth2 = installSynth([voice("Samantha", "en-US")]);
  let done = false;
  const p2 = tts.speak("Hello", { lang: "en", rate: 1 }).then(() => { done = true; });
  t.mock.timers.tick(tts.chunkTimeoutMs("Hello", 1) - 1);
  await flush();
  assert.equal(done, false);
  t.mock.timers.tick(1);
  await p2;
  assert.ok(synth2.cancelled >= 1);
  assert.ok(tts.chunkTimeoutMs("x".repeat(100), 0.5) > tts.chunkTimeoutMs("x".repeat(100), 1), "proporcional al largo y la velocidad");
});

test("stop cancela la cola y liquida todas las promesas, incluidos los fragmentos sin reproducir", async () => {
  const synth = installSynth([voice("Samantha", "en-US")]);
  const p = tts.speak("One. Two. Three. Four.", { lang: "en" });
  assert.equal(synth.spoken.length, 1);
  tts.stop();
  await p;
  await flush();
  assert.equal(synth.spoken.length, 1, "los fragmentos pendientes no se reproducen");
  assert.ok(synth.cancelled >= 1);

  // Un speak nuevo corta el anterior y su promesa se liquida.
  const first = tts.speak("First text.", { lang: "en" });
  const second = tts.speak("Second text.", { lang: "en" });
  await first;
  synth.finishCurrent();
  await second;
});

// ---------- STT ----------

test("sin API: unsupported con {code, message}", async () => {
  uninstall();
  assert.equal(stt.isSTTSupported(), false);
  await assert.rejects(stt.listen({ lang: "en" }), e => e.code === "unsupported" && typeof e.message === "string");
});

test("listen configura el reconocedor y resuelve con transcript, alternativas y confianza", async () => {
  const Rec = createFakeRecognitionClass();
  globalThis.webkitSpeechRecognition = Rec;
  assert.equal(stt.isSTTSupported(), true);
  const interims = [];
  const p = stt.listen({ lang: "pt", onInterim: t => interims.push(t) });
  const rec = Rec.instances.at(-1);
  assert.equal(rec.lang, "pt-BR");
  assert.equal(rec.interimResults, true);
  assert.equal(rec.maxAlternatives, 5);
  assert.equal(rec.continuous, false);
  assert.equal(rec.started, true);
  rec.emit([{ final: false, alts: [["Olá", 0]] }]);
  rec.emit([{ final: true, alts: [["Olá tudo bem", 0.91], ["Olá tudo bom", 0.5], ["Olá tudo bem", 0.4], ["alô tudo bem", 0.3], ["", 0]] }]);
  const result = await p;
  assert.deepEqual(result, { transcript: "Olá tudo bem", alternatives: ["Olá tudo bem", "Olá tudo bom", "alô tudo bem"], confidence: 0.91 });
  assert.deepEqual(interims, ["Olá"]);
  assert.equal(rec.onresult, null, "libera la sesión");
  rec.emit([{ final: true, alts: [["tarde", 1]] }]);
});

test("mapea los errores del navegador a los códigos del contrato", async () => {
  const Rec = createFakeRecognitionClass();
  globalThis.SpeechRecognition = Rec;
  const map = {
    "not-allowed": "not-allowed", "service-not-allowed": "not-allowed", "no-speech": "no-speech",
    network: "network", aborted: "aborted", "audio-capture": "not-allowed",
  };
  for (const [browser, code] of Object.entries(map)) {
    const p = stt.listen({ lang: "en" });
    const rec = Rec.instances.at(-1);
    rec.onerror({ error: browser });
    await assert.rejects(p, e => e.code === code && typeof e.message === "string" && Object.keys(e).length === 2);
    assert.equal(rec.aborted, true);
  }
  const p = stt.listen({ lang: "en" });
  Rec.instances.at(-1).onend();
  await assert.rejects(p, e => e.code === "no-speech");
  const p2 = stt.listen({ lang: "en" });
  const rec2 = Rec.instances.at(-1);
  rec2.emit([{ final: false, alts: [["hello wor", 0]] }]);
  rec2.onend();
  assert.deepEqual(await p2, { transcript: "hello wor", alternatives: ["hello wor"], confidence: 0 });
});

test("timeout propio con maxMs (8000 por defecto) libera la escucha", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const Rec = createFakeRecognitionClass();
  globalThis.SpeechRecognition = Rec;
  const p = stt.listen({ lang: "en" });
  const rec = Rec.instances.at(-1);
  t.mock.timers.tick(7999);
  t.mock.timers.tick(1);
  await assert.rejects(p, e => e.code === "timeout");
  assert.equal(rec.aborted, true);
  rec.onerror?.({ error: "aborted" });
  const p2 = stt.listen({ lang: "en", maxMs: 1000 });
  t.mock.timers.tick(1000);
  await assert.rejects(p2, e => e.code === "timeout");
});

test("abort() y una nueva escucha cancelan la anterior; eventos tardíos se ignoran", async () => {
  const Rec = createFakeRecognitionClass();
  globalThis.SpeechRecognition = Rec;
  const p1 = stt.listen({ lang: "en" });
  const r1 = Rec.instances.at(-1);
  const p2 = stt.listen({ lang: "en" });
  await assert.rejects(p1, e => e.code === "aborted");
  assert.equal(r1.aborted, true);
  const r2 = Rec.instances.at(-1);
  stt.abort();
  await assert.rejects(p2, e => e.code === "aborted");
  assert.equal(r2.aborted, true);
  stt.abort();
  r2.emit?.([{ final: true, alts: [["late", 1]] }]);

  class Throwing extends Rec { start() { throw Object.assign(new Error("x"), { name: "NotAllowedError" }); } }
  globalThis.SpeechRecognition = Throwing;
  await assert.rejects(stt.listen({ lang: "en" }), e => e.code === "not-allowed");
});

test("onInterim que lanza no rompe la escucha", async () => {
  const Rec = createFakeRecognitionClass();
  globalThis.SpeechRecognition = Rec;
  const p = stt.listen({ lang: "en", onInterim: () => { throw new Error("ui"); } });
  const rec = Rec.instances.at(-1);
  rec.emit([{ final: false, alts: [["hel", 0]] }]);
  rec.emit([{ final: true, alts: [["hello", 0.8]] }]);
  assert.equal((await p).transcript, "hello");
});
