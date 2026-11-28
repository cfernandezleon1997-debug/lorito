// Arnés de pruebas de B: registra la resolución de dobles antes de importar módulos reales.
// Solo redirige lo que falta en el repositorio: config.js (de C) mientras no exista y
// "cloudflare:workers" (solo existe dentro del runtime de Workers).
import { register } from "node:module";

register("./hooks.js", import.meta.url);
