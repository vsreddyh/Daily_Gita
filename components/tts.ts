import * as Speech from "expo-speech";

/**
 * Resolve the saved TTS voice for the given language tag ("en" | "hi" | "te").
 * Returns undefined for the system default. A saved id is honored only when
 * it still exists AND matches the requested language; otherwise undefined
 * is returned.
 *
 * Persistence is deliberately conservative: the stored value is cleared
 * only when the engine actually returned voices and the id is absent from
 * the full unfiltered list (voice genuinely uninstalled). An id that is
 * present but for another language is left stored — a language change or
 * the Settings screen settles it — so a transient empty list or a
 * not-yet-loaded language can never delete the user's choice.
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
  const match = voices.find(
    (v: Speech.Voice): boolean => v.identifier === saved,
  );
  if (match && match.language.toLowerCase().startsWith(langTag)) {
    return saved;
  }
  if (match || voices.length === 0) {
    // Wrong language (settled elsewhere) or engine gave nothing:
    // fall back without destroying the stored choice.
    return undefined;
  }
  await setSetting("tts_voice", "");
  return undefined;
}

/** True when the stored voice id is absent from a complete engine list. */
export function isVoiceGone(
  voices: Speech.Voice[],
  saved: string | null,
): boolean {
  return (
    saved !== null &&
    voices.length > 0 &&
    !voices.some((v: Speech.Voice): boolean => v.identifier === saved)
  );
}
