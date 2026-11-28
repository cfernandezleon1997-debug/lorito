const cache = new Map();
let shopItems;

/** Lee y almacena en caché un archivo JSON de contenido. */
export function loadJson(url) {
  if (!cache.has(url.href)) {
    const pending = (async () => {
      if (url.protocol === "file:" && globalThis.process?.versions?.node) {
        const { readFile } = await import("node:fs/promises");
        return JSON.parse(await readFile(url, "utf8"));
      }
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Contenido no disponible (${response.status}): ${url.pathname}`);
      return response.json();
    })().catch(error => {
      cache.delete(url.href);
      throw error;
    });
    cache.set(url.href, pending);
  }
  return cache.get(url.href);
}

/** Carga el catálogo compartido por el contenido y el estado. */
export async function getShop() {
  const items = await loadJson(new URL("../../content/shop.json", import.meta.url));
  shopItems ??= new Map(items.map(item => [item.id, { ...item }]));
  return items;
}

/** Busca un artículo en el catálogo ya cargado. */
export function getShopItem(itemId) {
  return shopItems?.get(itemId);
}
