import { NativeModules } from "react-native";
import { definitionFor, shlokaFor, type Language, type Verse } from "./SQLite";

const WidgetModule = (
  NativeModules as Record<string, unknown>
).DailyGitaWidget as
  | {
      updateWidget: (shloka: string, reference: string) => Promise<void>;
      requestPin: () => Promise<boolean>;
      getInstallerPackage: () => Promise<string | null>;
    }
  | undefined;

export function isWidgetAvailable(): boolean {
  return !!WidgetModule;
}

/** Push the currently displayed verse to the home-screen widget (best-effort). */
export async function pushVerseToWidget(
  verse: Verse,
  language: Language,
): Promise<void> {
  try {
    if (!WidgetModule) return;
    // English shows Latin transliteration so it's visibly English;
    // Sanskrit Devanagari looks identical to Hindi.
    const raw =
      language === "en"
        ? verse.engShloka || verse.sanskritShloka
        : shlokaFor(verse, language);
    const shloka = raw.replace(/\s+/g, " ").trim();
    const def = definitionFor(verse, language).replace(/\s+/g, " ").trim();
    const text =
      shloka.length > 0 ? shloka : def.length > 0 ? def : "Daily Gita";
    const reference = `Chapter ${verse.chapter} · Verse ${verse.verse}`;
    await WidgetModule.updateWidget(text, reference);
  } catch (e) {
    console.log("[widget] update failed", e);
  }
}

export async function requestWidgetPin(): Promise<boolean | null> {
  try {
    if (!WidgetModule) return null;
    return await WidgetModule.requestPin();
  } catch (e) {
    console.log("[widget] pin request failed", e);
    return null;
  }
}

/** Installer package name, or null when unknown. See WidgetModule native. */
export async function getInstallerPackage(): Promise<string | null> {
  try {
    if (!WidgetModule) return null;
    return await WidgetModule.getInstallerPackage();
  } catch (e) {
    console.log("[widget] installer lookup failed", e);
    return null;
  }
}
