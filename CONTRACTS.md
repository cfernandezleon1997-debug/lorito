# Lorito — CONTRACTS.md (v1)
Reglas: ES modules nativos, sin dependencias npm en el front, sin build.
Imports relativos con extensión ".js". Fechas locales "YYYY-MM-DD" del dispositivo.
Idiomas: Lang = "en" | "pt". Textos de UI en español neutro latino.
Nadie modifica archivos de otro dueño (A=core/content, B=speech/ai/feedback/worker, C=ui/app/css/pwa).

## config.js (C)
export const CONFIG = {
  appName: "Lorito",
  proxyUrl: "",                 // ej. "https://lorito-ai.<sub>.workers.dev"
  geminiModel: "gemini-flash-lite-latest", // copiar ID exacto desde AI Studio
  dailyAiLimit: 20,
  maxUserChars: 300,
  firebase: null                // o { apiKey, authDomain, projectId, appId }
};

## js/core/events.js (A)
export const bus = { on(evt, fn) => off, emit(evt, payload) }
Eventos: "state:changed" {key} | "coins:changed" {coins, delta} |
"streak:changed" {current, extended} | "lesson:completed" {lang, lessonId, scorePct, stars} |
"settings:changed" {settings}

## js/core/storage.js (A)
export const storage = { get(key, fallback), set(key, value), remove(key), clearAll() }
Prefijo "lorito:v1:". JSON. Nunca lanza (try/catch; si falla, memoria).

## js/core/dates.js (A)
todayLocal(): string; addDays(dateStr, n): string; diffDays(a, b): number; isoWeekId(dateStr): "2026-W48"

## js/core/state.js (A)
UserState = {
  version: 1, onboardingDone: false,
  profile: { name: "", friendCode: "ABC234", createdAt, ageConfirmed18: false, ageConfirmedAt: null },
  settings: { targetLang: "en", level: "A1", goal: "viaje"|"trabajo"|"estudios"|"conversar"|"diversion",
              dailyMinutes: 5|10|15|20, sincereMode: false, ttsRate: 0.9,
              voiceURI: { en: null, pt: null }, aiMode: "proxy"|"ownKey"|"off", ownApiKey: "", soundOn: true },
  progress: { en: { [lessonId]: { stars, bestScore, completedAt } }, pt: {} },
  xp: { total: 0, weekId: "2026-W48", weekly: 0 },
  coins: 50,
  streak: { current: 0, best: 0, lastActiveDate: null, freezes: 0 },
  inventory: { owned: [], equipped: { head: null, eyes: null, neck: null, body: null } },
  friends: [ { code, name, weekly, weekId, updatedAt } ],
  flashcards: { [cardId]: { lang, front, back, box: 1..5, due } },
  aiUsage: { date: null, count: 0 },
  dailyGoal: { date: null, minutes: 0 }
}
export function getState(): UserState            // copia profunda
export function update(mutator: (draft) => void)  // guarda y emite "state:changed"
export function resetAll()
export function setSettings(partial)             // emite "settings:changed"
export function confirmAge18()                   // ageConfirmed18=true + fecha
export function setSincereMode(on: boolean): { ok, reason? }  // reason "age_required"
export function completeLesson(lang, lessonId, scorePct, vocab[]) =>
  { stars, coinsEarned, xpEarned, firstTime, streak: { current, extended } }
  // estrellas: >=90 →3, >=70 →2, >=50 →1, <50 →0 (no completa)
  // monedas: stars*5 + (firstTime ? 10 : 0); xp: round(scorePct/10) + 5
  // añade vocab como flashcards (srs.addCards) y llama touchStreak()
export function addMinutes(min)                  // meta diaria
export function addCoins(n, reason) ; export function spendCoins(n): boolean
export function touchStreak(today?) => { current, extended }
  // mismo día: igual; ayer: +1; hueco de 1 día con freezes>0: consume 1 y +1; si no: 1
export function buyItem(itemId) => { ok, reason?: "owned"|"coins"|"unknown" }
export function equipItem(itemId | null, slot)
export function canUseAi(): boolean ; export function registerAiMessage()
export function addXp(n)  // reinicia weekly si cambió isoWeekId

## js/core/grading.js (A)
WordResult = { text: string, status: "ok"|"near"|"miss", heard: string|null }
export function normalize(text, lang): string[]
export function gradeUtterance(expected: string|string[], heard: string|string[], lang) =>
  { words: WordResult[], score: 0..100, passed: boolean, bestExpected: string, bestHeard: string }
// "ok"=verde, "near"=verde claro (similitud >=0.75), "miss"=rojo. passed = score >= 70.

## js/core/srs.js (A) — Leitner, intervalos [0,1,3,7,14] días
addCards(lang, vocab[]) ; dueCards(lang, today?, limit=20): Card[] ; review(cardId, correct: boolean)

## js/core/games.js (A)
buildMatchRound(vocab[], n=5) => { pairs: [{id, term, translation}], shuffledTranslations: [] }
buildListenRound(vocab[], n=4) => [{ audioText, options: string[], correctIndex }]
buildOrderRound(sentence) => { tokens: string[] (barajadas), answer: string[] }

## js/core/content.js (A)
loadCourse(lang): Promise<Course> ; getLesson(lang, lessonId): Promise<Lesson>
nextLesson(lang): Promise<{unitId, lessonId}|null> ; getShop(): Promise<ShopItem[]>
Course = { lang, title, units: [ { id, level, title, description, lessons: [ {id, title, goal} ] } ] }
Lesson = { id, unitId, lang, title, goal, vocab: Vocab[], steps: Step[] }
Vocab = { id, term, translation, example }
Step =
 | { type: "listen_repeat", text, translation, accept?: string[] }
 | { type: "speak_translate", prompt, answers: string[], hint? }
 | { type: "choice", question, options: string[], correct: number, audio?: string }
 | { type: "dialogue", lines: [ { who: "tutor"|"user", text, translation, accept?: string[] } ] }
 | { type: "match", pairs: [ [term, translation] ] }
ShopItem = { id, name, slot: "head"|"eyes"|"neck"|"body", price }
IDs de tienda fijos: hat-chullo, hat-cap-back, hat-crown, hat-straw, eyes-sunglasses, eyes-round,
eyes-star, neck-scarf, neck-bowtie, neck-medal, body-poncho, body-jersey

## js/core/friends.js + leaderboard.js (A)
generateFriendCode(): string  // 6 chars de "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
isValidCode(code): boolean
encodeShareCard({code, name, weekly, weekId}): string   // base64url para "#/amigos?add=..."
decodeShareCard(str): {code, name, weekly, weekId} | null
addFriend(card) ; removeFriend(code)
export async function getLeaderboard(): Promise<{ online: boolean, rows: [{code, name, weekly, me: boolean}] }>
export async function publishMyScore(): Promise<void>  // no-op si CONFIG.firebase es null

## js/speech/tts.js (B)
isTTSSupported(): boolean ; initTTS(): Promise<void>
listVoices(lang: Lang|"es"): SpeechSynthesisVoice[]
speak(text, { lang, rate?, voiceURI? }): Promise<void>  // resuelve al terminar
stop()

## js/speech/stt.js (B)
isSTTSupported(): boolean
listen({ lang, maxMs = 8000, onInterim? }): Promise<{ transcript, alternatives: string[], confidence }>
  // rechaza con { code: "unsupported"|"not-allowed"|"no-speech"|"network"|"aborted"|"timeout", message }
abort()

## js/ai/chat.js (B)
createChatSession({ lang, level, persona: "amable"|"sincero", topic? }) => ChatSession
ChatSession.send(userText) => Promise<ChatReply>
ChatReply = { reply, reply_es, corrections: [ { wrong, right, explanation_es } ], roast_es: string|null, mood }
ChatSession.history: [ { role: "user"|"model", text } ] ; ChatSession.reset()
Errores: { code: "quota_user"|"quota_global"|"network"|"blocked"|"bad_key"|"disabled"|"too_long", message_es }

## js/feedback/feedback.js (B)
getFeedback({ sincere: boolean, event, vars? }) => { text, mood: "happy"|"sad"|"smug"|"shock" }
event = "correct"|"near"|"wrong"|"silence"|"perfect_lesson"|"bad_lesson"|"streak_lost"|"comeback"|"ai_error"
vars = { palabra?, nombre? } ; sin repetir hasta agotar el banco (bolsa barajada persistida)

## Worker (B)
POST /chat  body { clientId, lang, level, persona, topic?, messages: [{role, text}] }
200 => ChatReply ; 429 => { code: "quota_user"|"quota_global" } ; 400 => { code: "too_long" }
403 => { code: "origin" } ; 502 => { code: "blocked"|"upstream" }
GET /health => { ok: true }

## UI (C) — rutas hash
#/bienvenida #/inicio #/ruta #/leccion/:lang/:id #/resultado #/charla #/juegos #/juegos/:tipo
#/tarjetas #/tienda #/amigos #/perfil #/ajustes #/sin-filtro
export function mountMascot(el, { mood, equipped, size }) ; setMood(mood)  (js/ui/mascot.js)
