import * as Speech from "expo-speech";

/**
 * Resolve the saved TTS voice for the given language tag ("en" | "hi" | "te").
 * Returns undefined for the system default. A saved id is only honored
 * when it still exists AND matches the requested language — otherwise it
 * is cleared, so a voice picked for a previous language (or an
 * uninstalled voice) can never be paired with the wrong language.
 * Validation happens at use time, closing both the legacy-install gap
 * (language switched before this code existed) and any read/write race.
 */
export async function resolveVoiceId(
  getSetting: (key: string) => Promise<string | null>,
  setSetting: (key: string, value: string) => Promise<void>,
  langTag: string,
): Promise<string | undefined> {
  const saved = await getSetting("tts_voice");
  if (!saved) return undefined;
  let voices: Speech.Voice[] = [];
  try {
    voices = await Speech.getAvailableVoicesAsync();
  } catch {
    return undefined;
  }
  const match = voices.find((v: Speech.Voice): boolean => v.identifier === saved);
  if (match && match.language.toLowerCase().startsWith(langTag)) {
    return saved;
  }
  await setSetting("tts_voice", "");
  return undefined;
}
