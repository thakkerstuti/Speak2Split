/**
 * Buddy's voice, using the phone's built-in text-to-speech (free, offline).
 * Wrapped so a build without the native module simply stays silent.
 */
let Speech: typeof import("expo-speech") | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Speech = require("expo-speech");
} catch {
  Speech = null;
}

/** Emojis and symbols read badly aloud. */
const forSpeech = (text: string) =>
  text
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
    .replace(/₹\s?/g, "rupees ")
    .replace(/\s+/g, " ")
    .trim();

export function speak(text: string, handlers: { onStart?: () => void; onDone?: () => void } = {}) {
  if (!Speech) return handlers.onDone?.();
  try {
    Speech.stop();
    Speech.speak(forSpeech(text), {
      language: "en-IN",
      pitch: 1.1,
      rate: 1.0,
      onStart: handlers.onStart,
      onDone: handlers.onDone,
      onStopped: handlers.onDone,
      onError: () => handlers.onDone?.(),
    });
  } catch {
    handlers.onDone?.();
  }
}

export function stopSpeaking() {
  try {
    Speech?.stop();
  } catch {
    /* ignore */
  }
}
