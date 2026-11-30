import { NativeModules } from "react-native";
import { definitionFor, shlokaFor, type Language, type Verse } from "./SQLite";

const WidgetModule = (
  NativeModules as Record<string, unknown>
).DailyGitaWidget as
  | {
      updateWidget: (
        shloka: string,
        reference: string,
        chapter: number,
        verse: number,
      ) => Promise<void>;
      requestPin: () => Promise<boolean>;
      getInstallerPackage: () => Promise<string | null | undefined>;
      getPrimaryAbi: () => Promise<string | null>;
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
    await WidgetModule.updateWidget(
      text,
      reference,
      verse.chapter,
      verse.verse,
    );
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

/**
 * Installer package name (e.g. "com.android.vending"), null when the
 * platform reports none (typical adb sideload), undefined when the lookup
 * itself fails. Callers must NOT treat failure as sideload.
 */
export async function getInstallerPackage(): Promise<string | null | undefined> {
  try {
    if (!WidgetModule) return undefined;
    return (await WidgetModule.getInstallerPackage()) ?? null;
  } catch (e) {
    console.log("[widget] installer lookup failed", e);
    return undefined;
  }
}

/**
 * Primary CPU ABI of this device (e.g. "arm64-v8a"), used to pick the
 * matching per-ABI update APK. Null in Expo Go / on failure.
 */
export async function getPrimaryAbi(): Promise<string | null> {
  try {
    if (!WidgetModule) return null;
    return (await WidgetModule.getPrimaryAbi()) ?? null;
  } catch (e) {
    console.log("[widget] ABI lookup failed", e);
    return null;
  }
}
