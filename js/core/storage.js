const prefix = "lorito:v1:";
const memory = new Map();
let memoryOnly = false;

function useStorage(operation) {
  if (memoryOnly) return;
  try {
    const backend = globalThis.localStorage;
    if (backend) return operation(backend);
  } catch {
    memoryOnly = true;
  }
}

/** Almacenamiento JSON de Lorito con respaldo en memoria. */
export const storage = {
  get(key, fallback) {
    try {
      const fullKey = prefix + key;
      const raw = useStorage(backend => backend.getItem(fullKey)) ?? memory.get(fullKey);
      return raw === undefined ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      const fullKey = prefix + key;
      const raw = JSON.stringify(value);
      if (raw === undefined) return;
      memory.set(fullKey, raw);
      useStorage(backend => backend.setItem(fullKey, raw));
    } catch {
      // El valor previo sigue disponible cuando falla la serialización.
    }
  },
  remove(key) {
    try {
      const fullKey = prefix + key;
      memory.delete(fullKey);
      useStorage(backend => backend.removeItem(fullKey));
    } catch {
      // Un identificador inválido no afecta el almacenamiento.
    }
  },
  clearAll() {
    memory.clear();
    useStorage(backend => {
      for (let i = backend.length - 1; i >= 0; i--) {
        const key = backend.key(i);
        if (key?.startsWith(prefix)) backend.removeItem(key);
      }
    });
  },
};
