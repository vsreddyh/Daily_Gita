import Constants from "expo-constants";
import * as Application from "expo-application";

/**
 * Single source of truth for the app version, used for BOTH display and
 * update comparison so the two can never disagree. Prefers the bundled
 * Expo config (correct in Expo Go, dev, and release builds — the native
 * build version reports the *host* version under Expo Go); falls back to
 * the native build version, then "?" when neither is available.
 *
 * Release checklist (all must move together): app.json `version`,
 * android versionName/versionCode, v* git tag. versionCode MUST
 * strictly increase or Android blocks the sideload as same-version.
 */
export function appVersion(): string {
  return (
    Constants.expoConfig?.version ??
    Application.nativeApplicationVersion ??
    "?"
  );
}

export const APP_VERSION: string = appVersion();

/** Native build number (Android versionCode); null when unknown. */
export function appBuildNumber(): number | null {
  const raw =
    Application.nativeBuildVersion ??
    Constants.expoConfig?.android?.versionCode;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export const APP_BUILD_NUMBER: number | null = appBuildNumber();
