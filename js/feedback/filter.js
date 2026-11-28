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

const compile = list => new RegExp(`(^|[^a-z0-9ñ])(?:${list.join("|")})(?=$|[^a-z0-9ñ])`, "u");
const HARD_RE = compile(HARD_DENYLIST);
const ROAST_RE = compile([...HARD_DENYLIST, ...ROAST_DENYLIST]);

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
  // English
  "\\bsad\\b", "depressed", "anxious", "i feel (bad|awful|terrible|stupid|useless)", "i give up",
  "kill myself", "hurt myself", "want to die", "^ *stop\\b", "stop (it|please|joking|roasting|the jokes|that)", "please stop", "that's enough", "^ *enough\\b",
  "crying", "frustrated", "you hurt", "that hurts",
  // Português
  "tristeza", "deprimid", "nao aguento", "chega", "\\bpare\\b", "para com isso", "quero parar",
  "me sinto mal", "chorando", "quero morrer", "me matar",
];
const DISTRESS_RE = new RegExp(DISTRESS_PATTERNS.join("|"), "u");

/**
 * Detecta señales de malestar o petición de parar en el último mensaje del usuario.
 * Prefiere los falsos positivos: ante la duda Pico deja el roast y responde con amabilidad.
 * @param {string} text
 * @returns {boolean}
 */
export function detectDistress(text) {
  return DISTRESS_RE.test(normalizeForFilter(text));
}
