/**
 * Configuración global de Lorito (v1).
 * Fuente de verdad: CONTRACTS.md.
 * Dominio de producción previsto (GitHub Pages): https://cfernandezleon1997-debug.github.io/lorito/
 */
export const CONFIG = {
  appName: "Lorito",
  proxyUrl: "", // ej. "https://lorito-ai.<sub>.workers.dev"
  geminiModel: "gemini-flash-lite-latest", // copiar ID exacto desde AI Studio
  dailyAiLimit: 20,
  maxUserChars: 300,
  firebase: null // o { apiKey, authDomain, projectId, appId }
};
