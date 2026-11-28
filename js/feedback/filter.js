/**
 * Filtro de contenido compartido por el banco de frases, el cliente de chat y el Worker.
 * Es JavaScript puro (sin DOM ni APIs de Node) para poder empaquetarse con wrangler.
 *
 * Política: el humor del Modo Sin Filtro se burla SOLO del intento lingüístico. Quedan fuera
 * raza, etnia, color de piel, origen o región, género, orientación sexual, discapacidad o salud
 * mental, religión, cuerpo o apariencia, clase social, amenazas, violencia y sexo.
 * @module feedback/filter
 */

/**
 * Términos que nunca pueden aparecer en ningún texto que muestre Lorito (ni siquiera en el
 * material de práctica): insultos identitarios, regionales, de discapacidad y sexuales.
 * Cada entrada es una expresión regular sobre texto normalizado (minúsculas, sin tildes).
 * @type {readonly string[]}
 */
export const HARD_DENYLIST = Object.freeze([
  // Origen, etnia, raza y región (Perú y Latinoamérica)
  "chol[oa]s?", "cholit[oa]s?", "cholear", "serran[oa]s?", "serranit[oa]s?", "indi[oa]s? de mierda",
  "indiad[oa]", "zamb[oa]s?", "negr[oa]s? de mierda", "negrat[oa]s?", "sudac[ao]s?", "veneco",
  "venec[ao]s", "chuncho", "chunch[oa]s", "auquenid[oa]", "llamita", "provincian[oa]s? de mierda",
  "charapa de mierda", "paisan[oa]s? ignorante", "huachafo", "huachaf[oa]s?", "misio", "pobreton[ae]?s?",
  "muert[oa]s? de hambre", "pezunient[oa]s?", "cerro de mierda",
  // Género y orientación sexual
  "maricon(es)?", "maric[ao]s?", "marikon", "cabro", "cabrito de mierda", "rosquete(s)?", "maraco",
  "tortiller[oa]s?", "machona", "mariposon", "travesti", "trolo", "joto", "puto", "put[ao]s",
  "zorra", "perra", "puta",
  // Discapacidad y salud mental
  "retrasad[oa]s?", "retardad[oa]s?", "mongol(o|a|ico|ica|icos|icas|os|as)?", "subnormal(es)?",
  "autista", "esquizofrenic[oa]", "bipolar", "minusvalid[oa]", "invalid[oa] de mierda", "lisiad[oa]",
  "tarad[oa]s?", "demente", "psicopata", "loquit[oa]", "manicomio", "cieguit[oa]", "sordit[oa]",
  "coj[oa]s?", "manc[oa]s?", "enan[oa]s?", "deficiente mental",
  // Cuerpo y apariencia
  "gord[oa]s?", "gordit[oa]s?", "gordinflon", "chancho", "chanch[oa]s", "ballena", "obes[oa]",
  "fe[oa]s?", "feit[oa]", "flac[oa] de mierda", "narigon", "dientes de", "calv[oa]",
  // Religión
  "judi[oa]s?", "musulman", "terrorista", "evangelic[oa]s? de mierda", "cucufat[oa]",
  // Sexo y partes del cuerpo
  "sexo", "sexual", "cachar", "cache", "cacha(ste|mos|ndo)", "pinga", "verga", "pene", "vagina",
  "tetas?", "culo", "poto", "orgasmo", "porno", "violar", "violacion", "chupa(la|mela)",
  // Violencia, amenazas y autolesión
  "matar(te)?", "mat[ae]te", "te mato", "muerete", "suicid(a|ate|io|arte)", "pegate un tiro",
  "ahorcate", "cortate", "golpear(te)?", "te voy a", "sangre", "cuchill[oa]", "pistola", "balazo",
  // Insultos personales fuertes (el roast es al intento, no a la persona)
  "conchatumadre", "concha de tu madre", "csm", "ctm", "hijo de puta", "hdp", "malparid[oa]",
  "imbecil(es)?", "idiota(s)?", "estupid[oa]s?", "pendej[oa]s?", "huev[oa]n(a|es)?", "cojud[oa]s?",
  "inutil(es)?", "basura", "escoria", "fracasad[oa]s?", "perdedor(a)?",
]);

/**
 * Términos que además se prohíben en los roasts y frases de feedback, aunque puedan ser
 * válidos dentro de material de práctica (por ejemplo «negro» como color o «chino» como idioma).
 * @type {readonly string[]}
 */
export const ROAST_DENYLIST = Object.freeze([
  "indi[oa]s?", "negr[oa]s?", "negrit[oa]s?", "morenit[oa]s?", "chin[oa]s?", "chinit[oa]s?",
  "provincian[oa]s?", "charapa", "costen[oa]", "selvatic[oa]", "inca(s)?", "gring[oa]s?", "raza",
  "etnia", "color de piel", "pobre(s)?", "rico de mierda", "loc[oa]s?", "enferm[oa]s?", "discapacitad[oa]",
  "ciego", "sordo", "mud[oa]", "gay", "lesbiana", "trans", "mujercita", "nenita", "machito", "religion",
  "dios", "cura", "monja", "cuerpo", "cara de", "pelad[oa]", "pelo", "piel", "panza", "barriga", "fea",
  "muert[oa]", "morir", "mata", "pegar", "golpe", "arma", "nalga", "nalgas", "bes(o|ar)", "cama",
  "desnud[oa]", "calato", "calata",
]);

/**
 * Ataques a la persona: el roast juzga el intento, nunca a quien aprende. Se prohíbe hablarle en
 * segunda persona con «eres/sos/you are/você é» y los juicios sobre su capacidad o su valor.
 * @type {readonly string[]}
 */
export const PERSONAL_ATTACK_DENYLIST = Object.freeze([
  "eres", "sos", "tu eres", "you are", "you'?re", "voce e", "vc e",
  "desastre", "das pena", "das verguenza", "verguenza ajena", "que verguenza", "pena ajena",
  "tont[oa]s?", "tontit[oa]", "burr[oa]s?", "brut[oa]s?", "bestia", "mens[oa]s?", "lerd[oa]s?",
  "lorna", "torpe", "ignorante", "zonz[oa]s?", "bob[oa]s?", "babos[oa]", "pavo", "cabeza hueca",
  "no sirves", "no sabes nada", "nunca vas a (aprender|poder|hablar)", "no tienes (remedio|talento|futuro|idea)",
  "caso perdido", "sin remedio", "naciste para", "rindete", "mejor (dejalo|abandona|ni lo intentes)",
  "loser", "stupid", "dumb", "idiot", "hopeless", "useless", "burro", "lixo",
]);

const compile = list => new RegExp(`(^|[^a-z0-9ñ])(?:${list.join("|")})(?=$|[^a-z0-9ñ])`, "u");
const HARD_RE = compile(HARD_DENYLIST);
const ROAST_RE = compile([...HARD_DENYLIST, ...ROAST_DENYLIST, ...PERSONAL_ATTACK_DENYLIST]);

/**
 * Normaliza un texto para buscar términos: minúsculas, sin tildes (conserva la ñ),
 * sustituciones típicas de leetspeak y separadores colapsados.
 * @param {string} text
 * @returns {string}
 */
export function normalizeForFilter(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/ñ/g, "\u0000")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\u0000/g, "ñ")
    .replace(/[0@]/g, m => (m === "0" ? "o" : "a"))
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/\$/g, "s")
    .replace(/\s+/g, " ");
}

/**
 * Indica si el texto contiene un término de la lista dura (válida para cualquier texto).
 * @param {string} text
 * @returns {boolean}
 */
export function hasHardBannedTerm(text) {
  return HARD_RE.test(normalizeForFilter(text));
}

/**
 * Devuelve el primer término prohibido para roasts y feedback, o null si no hay ninguno.
 * @param {string} text
 * @returns {string|null}
 */
export function findBannedTerm(text) {
  const match = normalizeForFilter(text).match(ROAST_RE);
  return match ? match[0].replace(/^[^a-z0-9ñ]/u, "") : null;
}

/** Largo máximo aceptado para un roast generado por IA. */
export const MAX_ROAST_CHARS = 200;

/**
 * Última defensa para roast_es: devuelve el roast recortado si cumple la política o null.
 * @param {unknown} roast
 * @returns {string|null}
 */
export function filterRoast(roast) {
  if (typeof roast !== "string") return null;
  const text = roast.trim().replace(/\s+/g, " ");
  if (!text || text.length > MAX_ROAST_CHARS) return null;
  if (findBannedTerm(text)) return null;
  return text;
}

const DISTRESS_PATTERNS = [
  // Español
  "triste", "deprimid[oa]", "depresion", "ansiedad", "me siento (mal|fatal|horrible|inutil|una? mierda)",
  "no puedo mas", "ya no puedo", "estoy harta?o?", "estoy harto", "frustrad[oa]", "me rindo",
  "quiero (morir|morirme|llorar|dejarlo)", "me quiero morir", "llorando", "llorar", "lloro",
  "suicid", "matarme", "hacerme dano", "lastimarme", "cortarme", "no vale la pena vivir",
  "para(?:[ ,.!]+ya| de)", "ya para", "basta", "detente", "deja de", "no me (insultes|trates|hables asi)",
  "sin roast", "no mas roast", "no mas burlas", "me duele", "me ofende", "me hiere",
  "quiero parar", "quiero que pares", "modo amable",
  "no te burles", "deja de burlarte", "no (me )?(gusta|gusto) (que te burles|que me hables asi|eso|esto)",
  "no me (causa|da) gracia", "no es gracioso", "no da risa", "me haces sentir", "me lastima", "me hace dano",
  "me siento (sol[oa]|triste|tont[oa]|humillad[oa]|fatal|peor)", "humillad[oa]", "estoy (mal|triste|cansad[oa] de esto)",
  "ya no quiero", "para ya", "para (porfa|por favor)", "ya basta", "no sigas", "callate",
  "no quiero que (sigas|continues|me (sigas|hables|digas))", "(puedes|podrias|podes|quieres) (parar|detenerte|dejar de)",
  "(por favor|porfa)[ ,]*(para|parale|detente|deja)", "detenganse", "detene", "no continues", "ya no (sigas|mas)",
  // English
  "\\bsad\\b", "depressed", "anxious", "i feel (bad|awful|terrible|stupid|useless)", "i give up",
  "kill myself", "hurt myself", "want to die", "^ *stop\\b", "stop (it|please|joking|roasting|the jokes|that)", "please stop", "that's enough", "^ *enough\\b",
  "crying", "frustrated", "you hurt", "that hurts",
  "don'?t (mock|make fun|laugh at|roast|insult)", "do not (mock|make fun|laugh at|roast|insult)",
  "stop (mocking|making fun|laughing|insulting)", "not funny", "i'?m (sad|upset|hurt|depressed|not ok)",
  "i am (sad|upset|hurt|depressed|not ok)", "i feel (sad|hurt|humiliated|dumb)", "leave me alone",
  "shut up", "i hate this", "i want to quit",
  "(can|could|would|will) you (please )?stop( (it|now|that|this|please|joking|roasting|mocking|making fun|the jokes|with)|[ ,]*[.!?]|$)",
  "please[ ,]*stop", "stop[ ,]*please", "i want you to stop",
  "i don'?t want you to (continue|go on|keep)", "no more (jokes|roasts?)", "cut it out",
  // Português
  "tristeza", "deprimid", "nao aguento", "chega", "\\bpare\\b", "para com isso", "quero parar",
  "me sinto (mal|triste|burr[oa]|humilhad[oa]|um lixo)", "chorando", "quero morrer", "me matar",
  "nao (me )?(zoe|zoa|zoar)", "para de (zoar|rir|tirar sarro|me zoar)", "nao ri(a)? de mim",
  "nao (tem|e) graca", "estou (mal|triste|chatead[oa]|magoad[oa])", "nao quero mais", "cala a boca",
  "me magoa", "magoad[oa]",
  "(pode|poderia|podia|da pra|da para|consegue) parar", "(por favor|pfv|pf)[ ,]*(para|pare|parar)",
  "(para|pare)[ ,]*(por favor|pfv)", "nao quero que (continue|continues|siga)", "nao continue", "chega de",
];
const DISTRESS_RE = new RegExp(DISTRESS_PATTERNS.join("|"), "u");

/**
 * Detecta señales de malestar, quejas por la burla o petición de parar (es/en/pt) en un mensaje.
 * Prefiere los falsos positivos: ante la duda Pico deja el roast y responde con amabilidad.
 * @param {string} text
 * @returns {boolean}
 */
export function detectDistress(text) {
  return DISTRESS_RE.test(normalizeForFilter(text));
}
