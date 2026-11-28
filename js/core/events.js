const listeners = new Map();

/** Bus de eventos síncrono. Cada suscripción devuelve su función de baja. */
export const bus = {
  on(evt, fn) {
    const subscribers = listeners.get(evt) ?? new Set();
    const subscription = payload => fn(payload);
    subscribers.add(subscription);
    listeners.set(evt, subscribers);
    return () => {
      subscribers.delete(subscription);
      if (!subscribers.size && listeners.get(evt) === subscribers) listeners.delete(evt);
    };
  },
  emit(evt, payload) {
    for (const fn of [...(listeners.get(evt) ?? [])]) {
      try {
        const result = fn(payload);
        if (result && typeof result.then === "function") Promise.resolve(result).catch(console.error);
      } catch (error) {
        console.error(error);
      }
    }
  },
};
