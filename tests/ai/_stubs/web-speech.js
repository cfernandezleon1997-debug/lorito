// Dobles de speechSynthesis y SpeechRecognition para probar tts.js y stt.js en Node.

export class FakeUtterance {
  constructor(text) {
    this.text = text;
    this.onend = null;
    this.onerror = null;
  }
}

/** speechSynthesis falso: registra lo que se habla; las pruebas deciden cuándo termina. */
export function createFakeSynth(voices = []) {
  const listeners = new Map();
  const synth = {
    spoken: [],
    cancelled: 0,
    paused: false,
    voices,
    getVoices: () => synth.voices,
    speak(u) { synth.spoken.push(u); },
    cancel() {
      synth.cancelled += 1;
      const current = synth.spoken.at(-1);
      current?.onerror?.({ error: "interrupted" });
    },
    resume() {},
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
    fire(type) { listeners.get(type)?.(); },
    /** Termina la utterance en curso. */
    finishCurrent() { synth.spoken.at(-1)?.onend?.({}); },
  };
  return synth;
}

/** SpeechRecognition falso controlable. */
export function createFakeRecognitionClass() {
  const instances = [];
  class FakeRecognition {
    constructor() {
      this.started = false;
      this.stopped = false;
      this.aborted = false;
      instances.push(this);
    }
    start() { this.started = true; }
    stop() { this.stopped = true; }
    abort() { this.aborted = true; }
    /** Emite resultados: lista de { final, alts: [[text, confidence]] }. */
    emit(results) {
      const list = results.map(r => {
        const alts = r.alts.map(([transcript, confidence]) => ({ transcript, confidence }));
        return Object.assign(alts, { isFinal: Boolean(r.final) });
      });
      this.onresult?.({ resultIndex: 0, results: list });
    }
  }
  FakeRecognition.instances = instances;
  return FakeRecognition;
}
