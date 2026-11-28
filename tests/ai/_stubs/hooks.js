import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const realConfig = new URL("../../../config.js", import.meta.url);
const stubConfig = new URL("./config.js", import.meta.url).href;
const stubWorkers = new URL("./cloudflare-workers.js", import.meta.url).href;

/** Hook de resolución de módulos para node:test. */
export async function resolve(specifier, context, next) {
  if (specifier === "cloudflare:workers") return { url: stubWorkers, shortCircuit: true };
  if (/^\.{1,2}\//.test(specifier) && context.parentURL) {
    const target = new URL(specifier, context.parentURL).href;
    if (target === realConfig.href && !existsSync(fileURLToPath(realConfig))) {
      return { url: stubConfig, shortCircuit: true };
    }
  }
  return next(specifier, context);
}
